#!/usr/bin/env node
// TrueInk：命令行和本机服务都在这里。没有第三方依赖，Node 18 以上就能跑。
//   node trueink.mjs                                        打开首页：新建一篇，或者接着改以前的
//   node trueink.mjs open <论文> [--req <要求文件>]…        开一份，打开页面，打印任务号；加 --with claude|codex|anthropic|deepseek|openai|custom 就由页面用那个模型自己改，--with same 由对话里的 AI 改；加 --ai 是把像 AI 写的句子也改顺；--by 写对话里用的模型名
//   node trueink.mjs apply <任务号> <改动.json>             把 AI 的改动放进页面
//   node trueink.mjs status <任务号>                        看用户定了哪些
//   node trueink.mjs show [任务号]                          重新打开页面（不写就是最近一份）
//   node trueink.mjs log <任务号>                           把修改记录存成表格，放在论文旁边
//   node trueink.mjs where                                  论文存在哪个文件夹
//   node trueink.mjs stop                                   关掉本机服务
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { marks } from './docx.mjs';
import { sheet } from './sheet.mjs';
import { formatOf, readable, EXTS, WHY } from './formats.mjs';
import { decodeText } from './source.mjs';
import { openModels } from './models.mjs';
import { place, chosen, inside, movePlace, pickFolder, DEFAULT } from './place.mjs';
import { polish, askCheck, askPart, askWish, allIds } from './polish.mjs';

const SELF = fileURLToPath(import.meta.url), HERE = path.dirname(SELF), WEB = path.join(HERE, 'web');
const PORT = +(process.env.TRUEINK_PORT || 4188), HOST = '127.0.0.1', URL0 = `http://${HOST}:${PORT}`;
let HOME = place(), models = openModels(HOME); // 首页里能换地方
const { judge, scan, aiWords } = createRequire(import.meta.url)('./web/check.js');
const CODE = String(Math.max(...fs.readdirSync(HERE).filter(f => f.endsWith('.mjs')).map(f => fs.statSync(path.join(HERE, f)).mtimeMs)));
const die = m => { console.error(m); process.exit(1); };
const dirOf = job => { if (!/^[\w-]{1,40}$/.test(job || '')) throw new Error('任务号不对'); const d = path.join(HOME, job); if (!fs.existsSync(path.join(d, 'state.json'))) throw new Error('没有这个任务'); return d; };
const load = job => JSON.parse(fs.readFileSync(path.join(dirOf(job), 'state.json'), 'utf8'));
const store = (job, s, quiet) => { const f = path.join(HOME, job, 'state.json'); if (!quiet) s.rev = (s.rev || 0) + 1; s.edited = Date.now(); fs.writeFileSync(f + '.tmp', JSON.stringify(s)); fs.renameSync(f + '.tmp', f); };
// 修改记录：谁、什么时候、把哪句改成了什么。只往后加，不改旧的
const note = (job, rows) => rows.length && fs.appendFileSync(path.join(HOME, job, 'log.jsonl'), rows.map(r => JSON.stringify({ at: new Date().toISOString(), ...r }) + '\n').join(''));
const whoOf = (t, n) => n === t.o ? '你改回了原句' : /^你选的/.test(t.why) ? '你选的' : t.why === '你自己写的' ? '你自己写的' : '你确认的';
const sentence = (s, id) => { const [a, b] = String(id).split('-'); const p = s.paras[a]; return p?.type === 'p' ? p.s[b] : undefined; };

/* ---------- 开一份 ---------- */
const asState = v => ({ ...v, s: v.s.map(s => ({ o: s.o, n: s.o })) });
const original = (job, s) => { const e = s.ext || '.docx', f = path.join(HOME, job, 'original' + e), fmt = formatOf(f); return [fmt, fmt.open(fs.readFileSync(f), 'original' + e)]; };
const reqText = (buf, name) => { if (/\.(txt|md|markdown)$/i.test(name)) return decodeText(buf).text.replace(/^\uFEFF/, ''); if (!/\.docx$/i.test(name)) throw new Error('要求文件只收 .docx、.md 和 .txt，也可以直接把要求粘进来'); return readable(formatOf(name).open(buf, name).view); };
const PLAIN = /AIGC|朱雀|(降|去|除|像)\s*掉?\s*AI|AI\s*(率|检测|查重|腔|味|痕迹)/i; // 要求里提到这些，就把像 AI 写的句子也改顺
// file 是用户电脑上的论文；从首页拖进来的没有位置，就放在这一篇自己的文件夹里
function create({ buf, name, file = null, req = '', title = '', some = false, model = null, ai = false, by = '' }) {
  const fmt = formatOf(name), doc = fmt.open(buf, name);
  const job = new Date().toISOString().replace(/\D/g, '').slice(2, 14) + '-' + Math.random().toString(36).slice(2, 5), dir = path.join(HOME, job), ext = path.extname(name).toLowerCase();
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'original' + ext), buf); fs.writeFileSync(path.join(dir, 'requirements.txt'), req);
  title ||= doc.view.find(v => v.type === 'title')?.s.map(x => x.o).join('').replace(/⟦\d+⟧/g, '').slice(0, 80) || path.basename(name, path.extname(name));
  ai ||= PLAIN.test(req); const like = ai ? scan(doc.view) : new Map();
  store(job, { file: file || path.join(dir, name), name, title, ext, at: Date.now(), up: !file, model, by, ai, rules: [], format: {}, picking: some, waiting: !some, cells: 1, paras: doc.view.map(asState) });
  // 给 AI 看的：编号的句子。占位符是什么写在后面
  const lines = doc.view.flatMap(v => v.type === 'fixed' || v.type === 'blank' ? [] : v.s.map(s => v.type === 'p' ? `${s.id}\t${s.o}${like.has(s.id) ? `\t【${like.get(s.id).join('、')}】` : ''}${v.things.length ? '\t' + (s.o.match(/⟦(\d+)⟧/g) || []).map(m => { const t = v.things[m.slice(1, -1) - 1] || { kind: '公式' }; return `${m}=${t.kind}${t.label && t.kind !== '图' ? ':' + t.label : ''}`; }).join(' ') : ''}` : `（${{ title: '题目', head: '标题', ref: '参考文献', note: '图表名', cell: '表格' }[v.type]}，不改）\t${s.o}`));
  fs.writeFileSync(path.join(dir, 'sentences.txt'), lines.join('\n'));
  return { job, dir, count: doc.view.filter(v => v.type === 'p').reduce((n, v) => n + v.s.length, 0), req: !!req.trim() };
}

/* ---------- 放进 AI 的改动 ---------- */
// 占位符不对就退回；数字、语气、限制变了，就算 AI 说放心改，也转成提问
export function merge(state, input) {
  const back = [], asked = []; let done = 0;
  const fits = (s, to) => typeof to === 'string' && marks(to) === marks(s.o) && !/[\n\r\t]/.test(to);
  // again 是用户选了一段再改：在现在这一版上改，他定过的也能改；还等他定的不动
  for (const a of input.asks || []) {
    const s = sentence(state, a.id); if (!s) { back.push(`${a.id}：没有这一句`); continue; } if (input.again ? s.ask && !s.own : s.own) continue;
    const options = (a.options || []).slice(0, 4).map(o => ({ label: String(o.label || ''), to: String(o.to ?? ''), ...(Array.isArray(o.also) && o.also.length === 2 && o.also.every(x => typeof x === 'string' && x && !/[⟦⟧\n]/.test(x)) ? { also: o.also } : {}) })).filter(o => o.label && (fits(s, o.to) || (o.to === '' && !marks(s.o))));
    if (!a.q || !options.length) { back.push(`${a.id}：提问要有 q 和至少一个 options，占位符 ⟦⟧ 要和原句一样`); continue; }
    Object.assign(s, { n: input.again ? s.n : s.o, own: false, ask: { q: String(a.q), why: String(a.why || ''), ref: String(a.ref || '').trim(), hit: String(a.hit || '').trim(), options } }); asked.push(a.id);
  }
  for (const e of input.edits || []) {
    const s = sentence(state, e.id); if (!s) { back.push(`${e.id}：没有这一句，或者这一句不能改`); continue; }
    if (s.ask && !s.own) continue; if (s.own && !input.again) continue; // 用户定过的不覆盖
    const base = input.again ? s.n : s.o, drop = input.again && e.to === '' && !marks(s.o); // 选了一段说“多余的删掉”
    if (!drop && (!fits(s, e.to) || !e.to.trim())) { back.push(`${e.id}：占位符 ⟦⟧ 要一个不少、顺序不变，不能换行`); continue; }
    if (e.to === base) continue;
    const notes = drop ? [] : judge(base, e.to).notes; if (input.strict && notes.length && notes.every(n => /^套话/.test(n))) { back.push(`${e.id}：${notes[0].replace('，请核对', '')}。不要加，换个说法`); continue; } // 对话里的 AI 能自己重写，就不拿去问用户
    if (notes.length) { Object.assign(s, { n: base, own: false, ask: { q: '这样改，意思可能变了，用哪句？', why: notes.join('；'), options: [{ label: '用改后的', to: e.to }, ...(base === s.o ? [] : [{ label: '用刚才那句', to: base }])] } }); asked.push(e.id); }
    else { if (input.again) Object.assign(s, { was: base, own: true }); s.n = e.to; s.why = String(e.why || ''); delete s.ask; done++; }
  }
  if (Array.isArray(input.rules)) state.rules = input.rules.slice(0, 12).map(r => ({ text: String(r.text), kind: String(r.kind || 'other'), max: +r.max || null, look: String(r.look || '').slice(0, 60) }));
  if (!input.more) state.waiting = false;
  return { done, asked, back };
}

// 放进去，存好，记一笔
function putIn(job, input) {
  const s = load(job), was = new Map(s.paras.flatMap((p, a) => p.s.map((x, b) => [`${a}-${b}`, x.n]))), r = merge(s, input); if (input.after) input.after(s); store(job, s);
  note(job, s.paras.flatMap((p, a) => p.s.map((x, b) => [`${a}-${b}`, x])).filter(([k, x]) => x.n !== was.get(k)).map(([k, x]) => ({ id: k, who: input.again ? '你选了几句让 AI 改的' : 'AI 改的', from: was.get(k), to: x.n, why: x.why || '' }))); return r;
}

/* ---------- 存出来 ---------- */
// 放在原文旁边，从不覆盖；原来的文件夹不在了就放在这一篇自己的文件夹里
function beside(job, s, tail, body) {
  const dir = fs.existsSync(path.dirname(s.file)) ? path.dirname(s.file) : path.join(HOME, job), stem = path.basename(s.file, path.extname(s.file)), i0 = tail.lastIndexOf('.'); let file = path.join(dir, stem + tail);
  for (let i = 2; fs.existsSync(file); i++) file = path.join(dir, stem + tail.slice(0, i0) + i + tail.slice(i0));
  fs.writeFileSync(file, body, { flag: 'wx' }); if (s.up) { const n = load(job); (n.outs ||= []).push(path.basename(file)); store(job, n, true); }
  return { file, ...(s.up ? { download: `/api/${job}/file/${encodeURIComponent(path.basename(file))}` } : {}) };
}
function exportPaper(job) {
  const s = load(job); if (!EXTS.includes(s.ext || '.docx')) throw new Error(`现在只能存 Word、.md 和 .txt，这篇是 ${s.ext}。改动都还在：点“预览”，再点“复制全文”`); // 以前放进来的
  const [fmt, doc] = original(job, s);
  const edits = s.paras.flatMap((p, a) => p.type === 'p' ? p.s.map((x, b) => ({ id: `${a}-${b}`, to: x.n, o: x.o })).filter(x => x.to !== x.o) : []);
  const r = fmt.apply(doc, edits); return { ...beside(job, s, '_润色' + (s.ext || '.docx'), r.buffer), done: r.done.length, refused: r.refused };
}
function exportLog(job) { // 存成表格，Excel 能直接打开
  const s = load(job), f = path.join(HOME, job, 'log.jsonl'), rows = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [];
  const text = v => String(v ?? '').replace(/⟦\d+⟧/g, '〔公式或引用〕'), when = t => { const d = new Date(t), p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  return { count: rows.length, ...beside(job, s, '_修改记录.xlsx', sheet('修改记录', [19, 15, 52, 52, 30], [['时间', '谁改的', '改之前', '改之后', '理由'], ...rows.map(r => [when(r.at), r.who, text(r.from), text(r.to) || '（删掉）', text(r.why)])])) };
}

/* ---------- 页面自己改：用用户选的模型 ---------- */
const RUNS = new Map();
const pickOut = (r, part) => { const all = l => Array.isArray(l) ? l : [], mine = l => all(l).filter(x => part.has(x?.id)), edits = mine(r.edits), asks = mine(r.asks); return { edits, asks, lost: all(r.edits).length + all(r.asks).length - edits.length - asks.length }; }; // 只收这一批的；lost 是编号对不上的
const reqOf = job => { try { return fs.readFileSync(path.join(HOME, job, 'requirements.txt'), 'utf8'); } catch { return ''; } };
const tell = job => name => { const s = load(job); if (s.by !== name) { s.by = name; store(job, s); } }; // 真正回答的是哪个型号，写在页面上
function startRun(job, d = {}) {
  if (RUNS.has(job)) return;
  const s = load(job), id = d.model || s.model || models.using(), old = s.run; if (!models.ready(id)) throw new Error(models.why(id));
  const ids = new Set(allIds(s)), todo = Array.isArray(d.ids) ? d.ids.filter(k => ids.has(k)) : old?.todo?.length ? old.todo : [...ids].filter(k => { const x = sentence(s, k); return !x.own && !x.ask && x.n === x.o; });
  if (d.ids && !todo.length) throw new Error('先点要改的句子');
  const more = !d.ids && old?.todo?.length; s.run = { on: true, todo, total: more ? old.total : todo.length, done: more ? old.done : 0, miss: more ? old.miss || 0 : 0, read: !!old?.read || s.rules.length > 0, red: !!(s.ai && (d.ids ? s.picking : old?.red)) }; Object.assign(s, { model: id, by: models.label(id), picking: false, waiting: true }); store(job, s);
  const stop = new AbortController(); RUNS.set(job, stop);
  const save = f => { const n = load(job); f(n); store(job, n); }, end = error => { RUNS.delete(job); if (fs.existsSync(path.join(HOME, job))) save(n => { n.run.on = false; n.waiting = false; if (error) n.run.error = error; }); };
  polish({ load: () => load(job), save, req: reqOf(job), ask: (...a) => models.ask(id, ...a, tell(job)), signal: stop.signal, go: !!d.go,
    put: (r, part) => { const d = pickOut(r, part), back = putIn(job, { ...d, more: true, after: n => { n.run.todo = n.run.todo.filter(k => !part.has(k)); n.run.done = n.run.total - n.run.todo.length; } }).back.length; if (d.lost + back) save(n => { n.run.miss = (n.run.miss || 0) + d.lost + back; }); },
  }).then(() => end(), e => end(stop.signal.aborted ? '' : e.message)).catch(e => console.error(new Date().toISOString(), e));
}
// 用户选了几句：改完一次回给页面。没写要求就照平常润色，只是在问就只回答
async function partOf(job, { ids, text }) {
  if (RUNS.has(job)) throw new Error('正在改，等这一轮改完再选'); const s = load(job), id = s.model || models.using(), had = new Set(allIds(s)), want = (Array.isArray(ids) ? ids : []).map(String).filter(k => had.has(k)); if (!want.length) throw new Error('先选要改的句子'); if (!models.ready(id)) throw new Error(models.why(id));
  const stop = new AbortController(), changed = [], asked = []; let miss = 0; RUNS.set(job, stop);
  const put = (r, part) => { const d = pickOut(r, part), old = load(job), r2 = putIn(job, { ...d, more: true, again: true }), now = load(job); miss += d.lost + r2.back.length; asked.push(...r2.asked); for (const k of part) if (sentence(old, k).n !== sentence(now, k).n) changed.push(k); };
  try { return { say: await askPart({ s, ids: want, text: String(text || '').trim(), req: reqOf(job), ask: (...a) => models.ask(id, ...a, tell(job)), signal: stop.signal, put }), changed: want.filter(k => changed.includes(k)), asked, miss }; }
  finally { RUNS.delete(job); }
}
// 服务中途关过：没改完的标出来，让用户接着改
const fresh = (job, s) => { if (s.run?.on && !RUNS.has(job)) { s.run = { ...s.run, on: false, error: '上次改到一半断了' }; s.waiting = false; store(job, s); } return s; };
// 旧版把表格里的字全当成不能改的：照现在的认法重读一遍格子，表格外面一个字不动
function renew(job, s) {
  if (s.cells || (s.ext || '.docx') !== '.docx' || RUNS.has(job) || !s.paras.some(p => p.cell)) return s; let view = []; try { view = original(job, s)[1].view; } catch { /* 原件不在了，就照旧 */ }
  const had = new Set(allIds(s)); s.cells = 1; if (view.length === s.paras.length) s.paras = s.paras.map((p, i) => p.cell ? asState(view[i]) : p);
  const more = allIds(s).filter(k => !had.has(k)); if (more.length && !s.picking && !s.waiting) { const r = s.run || { on: false, todo: [], read: true }; s.run = { ...r, todo: [...r.todo, ...more], total: had.size + more.length, done: had.size - r.todo.length }; }
  store(job, s); return s;
}
function projects() {
  const all = (fs.existsSync(HOME) ? fs.readdirSync(HOME) : []).flatMap(job => { try { const s = fresh(job, load(job)), l = s.paras.flatMap(p => p.type === 'p' ? p.s : []); return [{ job, title: s.title || path.basename(s.file), name: s.name || path.basename(s.file), at: s.edited || s.at || 0, total: l.length, changed: l.filter(x => x.n !== x.o).length, asks: l.filter(x => x.ask && !x.own).length, picking: !!s.picking, waiting: !!s.waiting, run: s.run && { on: s.run.on, done: s.run.done, total: s.run.total, left: s.run.todo.length, error: s.run.error, quote: s.run.quote }, trashed: s.trashed }]; } catch { return []; } }).sort((a, b) => b.at - a.at);
  return { list: all.filter(x => !x.trashed), trash: all.filter(x => x.trashed) };
}

/* ---------- 本机服务 ---------- */
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.bmp': 'image/bmp', '.webp': 'image/webp' };
function serve() {
  const bodyOf = async (req, max) => { const l = []; let n = 0; for await (const c of req) { l.push(c); if ((n += c.length) > max) throw new Error('文件太大了'); } return JSON.parse(Buffer.concat(l).toString('utf8') || '{}'); };
  const page = (f, set) => fs.readFileSync(path.join(WEB, f), 'utf8').replace(/<link rel="stylesheet"[^>]*>\n?/, '').replace(/<script src="https:[^>]*><\/script>\n?/, '').replace(/<script src="(\w+\.js)"/g, '<script src="/web/$1"').replace('<script src="/web/check.js"', `<script>window.TRUEINK=${JSON.stringify(set)}</script>$&`); // 本机页面不连外网：去掉网页版用的字体和压缩库
  const send = (res, code, type, body) => { res.writeHead(code, { 'content-type': type + (/text|json/.test(type) ? '; charset=utf-8' : ''), ...(res.hasHeader('cache-control') ? {} : { 'cache-control': 'no-store' }), 'x-content-type-options': 'nosniff' }); res.end(body); };
  const json = (res, v, code = 200) => send(res, code, 'application/json', JSON.stringify(v));
  const ok = [`${HOST}:${PORT}`, `localhost:${PORT}`];
  const server = http.createServer(async (req, res) => {
    try {
      // 只认本机页面发来的请求，别的网站连不上
      if (!ok.includes(req.headers.host) || (req.headers.origin && !ok.some(h => req.headers.origin === 'http://' + h))) return json(res, { error: '只能在本机打开' }, 403);
      const u = new URL(req.url, URL0), seg = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      if (seg[0] === '__trueink') { if (seg[1] === 'stop' && req.method === 'POST') { for (const r of RUNS.values()) r.abort(); json(res, {}); server.close(); server.closeAllConnections?.(); setTimeout(() => process.exit(), 1500).unref(); return; } return json(res, { code: CODE }); }
      if (seg[0] === 'api') {
        const POST = req.method === 'POST';
        if (seg[1] === 'settings') return json(res, POST ? await models.save(await bodyOf(req, 1e5)) : { models: models.list(), use: models.using(), exts: EXTS, why: WHY, home: HOME, chosen: chosen() });
        if (seg[1] === 'pick' && POST) { const d = await pickFolder(); return json(res, { dir: d && inside(d) }); }
        if (seg[1] === 'place' && POST) { if (RUNS.size) throw new Error('正在改论文，等改完再换地方'); const r = movePlace((await bodyOf(req, 1e5)).dir); HOME = r.to; models = openModels(HOME); models.met(talk()); return json(res, r); }
        if (seg[1] === 'folder' && POST) { fs.mkdirSync(HOME, { recursive: true }); reveal(HOME); return json(res, {}); }
        if (seg[1] === 'projects') {
          if (!POST) return json(res, projects());
          const d = await bodyOf(req, 2.8e8), id = d.model || models.using(), pasted = typeof d.text === 'string', text = pasted ? d.text.trim() : ''; if (pasted && !text) throw new Error('先粘一段文字'); const name = pasted ? '粘贴的文字.txt' : path.basename(String(d.name || '').replace(/\\/g, '/')).replace(/[\x00-\x1f<>:"|?*]/g, '_'); if (!name) throw new Error('先选一篇论文'); formatOf(name); if (!models.ready(id)) throw new Error(models.why(id));
          const more = d.reqData ? reqText(Buffer.from(String(d.reqData), 'base64'), String(d.reqName)) : ''; let r; try { r = create({ buf: pasted ? Buffer.from(text) : Buffer.from(String(d.data || ''), 'base64'), name, title: pasted ? text.split('\n')[0].slice(0, 24) : '', req: [String(d.req || '').trim(), more.trim()].filter(Boolean).join('\n\n'), some: !!d.some, model: id }); } catch (e) { throw pasted ? new Error('这段看起来只有标题，要有完整的句子才能改') : e; }
          if (!d.some) startRun(r.job); return json(res, { job: r.job });
        }
        const job = seg[1], s = renew(job, fresh(job, load(job)));
        if (!seg[2]) return json(res, +u.searchParams.get('rev') === s.rev ? { rev: s.rev } : s);
        if (seg[2] === 'media') { const [fmt, doc] = original(job, s), m = fmt.media?.(doc, seg[3]), t = m && TYPE[path.extname(m.name).toLowerCase()]; if (t) res.setHeader('cache-control', 'private, max-age=3600'); return t ? send(res, 200, t, m.data) : send(res, 404, 'text/plain', ''); }
        if (seg[2] === 'file') { if (!s.outs?.includes(seg[3])) throw new Error('没有这个文件'); const b = fs.readFileSync(path.join(path.dirname(s.file), seg[3])); res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="trueink${path.extname(seg[3])}"; filename*=UTF-8''${encodeURIComponent(seg[3]).replace(/'/g, '%27')}`, 'cache-control': 'no-store' }); return res.end(b); }
        if (!POST) return json(res, { error: '不支持' }, 405);
        if (seg[2] === 'state') {
          const d = await bodyOf(req, 2e7), s = load(job), rows = [], old = d.rev !== s.rev; // 收完再读，免得盖掉 AI 刚放进来的；页面还没看到的改动：只收用户自己定过的
          for (const x of d.list) { const t = sentence(s, x.id); if (t && typeof x.n === 'string' && (!old || x.own)) { const was = t.n; t.n = x.n; t.why = String(x.why || ''); t.own = !!x.own; if (was !== t.n) { t.was = was; rows.push({ id: x.id, who: whoOf(t, t.n), from: was, to: t.n, why: t.why }); } } }
          if (Array.isArray(d.seen)) s.seen = d.seen.map(String).slice(0, 20); // 用户说核对过的要求
          note(job, rows); store(job, s, true); return json(res, {}); // 自己页面存的，不用再推回去
        }
        if (seg[2] === 'run') { startRun(job, await bodyOf(req, 2e6)); return json(res, {}); }
        if (seg[2] === 'stop') { RUNS.get(job)?.abort(); return json(res, {}); }
        if (seg[2] === 'part') return json(res, await partOf(job, await bodyOf(req, 2e5)));
        if (seg[2] === 'wish' || seg[2] === 'check') {
          const d = await bodyOf(req, 1e5), id = s.model || models.using(), text = String(d.text || '').trim(), ask = (...a) => models.ask(id, ...a, tell(job)), signal = AbortSignal.timeout(9e5); if (!text) throw new Error('先写想说的');
          if (seg[2] === 'check') { const rule = s.rules.find(r => r.text === text) || { text: text.slice(0, 200) }, say = await askCheck(ask, s, rule, signal), n = load(job); (n.help ||= {})[text.slice(0, 200)] = say; store(job, n, true); return json(res, { say }); }
          const r = await askWish(ask, s, String(d.id), text, reqOf(job), signal), n = load(job), x = sentence(n, d.id); x.talk = [...x.talk || [], { q: text.slice(0, 1000), a: r.say || (r.to ? '改好了，看下面。' : '这个我答不上来。') }].slice(-6); store(job, n, true); return json(res, r);
        }
        if (seg[2] === 'rename') { const t = String((await bodyOf(req, 1e4)).title || '').trim().slice(0, 80), n = load(job); if (t) { n.title = t; store(job, n); } return json(res, {}); }
        if (seg[2] === 'trash') { RUNS.get(job)?.abort(); s.trashed = Date.now(); store(job, s); return json(res, {}); }
        if (seg[2] === 'restore') { delete s.trashed; store(job, s); return json(res, {}); }
        if (seg[2] === 'purge') { if (!s.trashed) throw new Error('先放进回收站'); fs.rmSync(dirOf(job), { recursive: true, force: true }); return json(res, {}); }
        if (seg[2] === 'export') return json(res, exportPaper(job));
        if (seg[2] === 'log') return json(res, exportLog(job));
        return json(res, { error: '没有这个地址' }, 404);
      }
      if (seg[0] === 'web') { const f = path.join(WEB, path.basename(seg[1] || '')), t = TYPE[path.extname(f)]; return t && fs.existsSync(f) ? send(res, 200, t, fs.readFileSync(f)) : send(res, 404, 'text/plain', ''); }
      if (seg[0]) {
        dirOf(seg[0]); return send(res, 200, 'text/html', page('index.html', { job: seg[0] }));
      }
      send(res, 200, 'text/html', page('home.html'));
    } catch (e) { json(res, { error: e.message }, 400); }
  });
  server.on('error', e => die(e.code === 'EADDRINUSE' ? `端口 ${PORT} 被别的程序占了，可以换一个：TRUEINK_PORT=4199` : e.message)); server.listen(PORT, HOST);
}
const ping = async () => { try { return await (await fetch(URL0 + '/__trueink', { signal: AbortSignal.timeout(800) })).json(); } catch { return null; } };
const stop = async () => { try { await fetch(URL0 + '/__trueink/stop', { method: 'POST' }); } catch { /* 本来就没开 */ } };
async function ensure() {
  const p = await ping(); if (p?.code === CODE) return; if (p?.code) { await stop(); await new Promise(r => setTimeout(r, 300)); }
  if (!chosen()) { const t = path.join(HERE, '.try'); fs.writeFileSync(t, ''); fs.rmSync(t); } // 沙箱里也能写临时文件夹，先试一下程序文件夹，免得开起来却存不了
  const dir = chosen() ? HOME : os.tmpdir(), out = path.join(dir, chosen() ? 'server.log' : 'trueink-server.log'); fs.mkdirSync(dir, { recursive: true }); const log = fs.openSync(out, 'a'); // 还没选放哪，就先不往用户文件夹里写
  spawn(process.execPath, [SELF, 'run'], { detached: true, windowsHide: true, stdio: ['ignore', log, log] }).unref();
  for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 150)); if ((await ping())?.code === CODE) return; }
  throw new Error('本机服务没开起来，原因在 ' + out);
}
const reveal = dir => { if (process.env.TRUEINK_NO_BROWSER) return; spawn(process.platform === 'win32' ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open', [dir], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); };
function browse(url) {
  if (process.env.TRUEINK_NO_BROWSER) return;
  const [c, a] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(c, a, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
}

const talk = () => process.env.DSH_SHELL ? 'dsh' : process.env.CLAUDECODE ? 'claude' : Object.keys(process.env).some(k => /^CODEX_(SANDBOX|THREAD_ID|CI)/.test(k)) ? 'codex' : ''; // 从谁的对话里打开的
const ASK = `先问用户一句：论文、修改记录和密钥放在电脑的哪个文件夹？没想法就用 ${DEFAULT}。\n他说了以后运行 node "${path.join(HERE, 'install.mjs')}" --data "<文件夹>"（用默认的就写 --data default），再接着来。只问这一次。`;
async function main([cmd, ...args]) {
  if (cmd !== 'run' && cmd !== 'where' && chosen()) models.met(talk());
  if (!cmd) { await ensure(); browse(URL0); return console.log(`首页 ${URL0}`); }
  if (cmd === 'run') return serve();
  if (cmd === 'where') return console.log(chosen() ? HOME : ASK);
  if (cmd === 'stop') { await stop(); return console.log('已关掉'); }
  if (cmd === 'open') {
    const reqs = [], rest = []; let id = models.using(), by = '', ai = false; for (let i = 0; i < args.length; i++) args[i] === '--req' ? reqs.push(args[++i]) : args[i] === '--with' ? id = args[++i] : args[i] === '--by' ? by = args[++i] || '' : args[i] === '--ai' ? ai = true : rest.push(args[i]);
    if (id === 'same') id = null; // 和对话一样，就由对话里的 AI 自己改
    if (!rest[0]) die('要写论文的路径'); if (!chosen()) die(ASK); if (id && !models.ready(id)) die(models.why(id));
    const file = path.resolve(rest[0]); if (!fs.existsSync(file)) die('找不到文件：' + file);
    const r = create({ buf: fs.readFileSync(file), name: path.basename(file), file, model: id, by: String(by).slice(0, 60), ai, req: reqs.map(f => reqText(fs.readFileSync(path.resolve(f)), f)).join('\n\n') }); await ensure();
    if (id) { const x = await (await fetch(`${URL0}/api/${r.job}/run`, { method: 'POST', body: '{}' })).json(); if (x.error) die(x.error); }
    browse(`${URL0}/${r.job}`);
    return console.log(`${id ? `页面会用 ${models.label(id)} 自己改，不用你改` : '你来改'}\n任务号 ${r.job}\n页面 ${URL0}/${r.job}\n句子 ${path.join(r.dir, 'sentences.txt')}（正文 ${r.count} 句）\n要求 ${r.req ? path.join(r.dir, 'requirements.txt') : '没有给'}`);
  }
  if (cmd === 'apply') {
    const input = JSON.parse(fs.readFileSync(args[1], 'utf8').replace(/^\uFEFF/, '')), r = putIn(args[0], { ...input, strict: true }), s = load(args[0]), mine = new Set((input.edits || []).map(e => String(e.id)));
    const left = s.ai ? [...mine].map(id => [id, sentence(s, id)]).filter(([, x]) => x && x.n !== x.o).map(([id, x]) => [id, aiWords(x.n)]).filter(x => x[1].length) : [];
    return console.log(`直接改好 ${r.done} 句，等用户定 ${r.asked.length} 处${r.back.length ? `\n退回 ${r.back.length} 句，改对后再 apply 一次：\n${r.back.join('\n')}` : ''}${left.length ? `\n还有 ${left.length} 句带着 AI 常用词，再改一次，改顺了 apply：\n${left.map(([id, w]) => `${id}：${w.map(([x, fix]) => `${x}（${fix}）`).join('；')}`).join('\n')}` : ''}`);
  }
  if (cmd === 'status') { const l = load(args[0]).paras.flatMap(p => p.type === 'p' ? p.s : []), w = l.filter(s => s.ask && !s.own); return console.log(`共 ${l.length} 句，改了 ${l.filter(s => s.n !== s.o).length} 句，还有 ${w.length} 处等用户定${w.map(s => '\n- ' + s.ask.q).join('')}`); }
  if (cmd === 'log') { const r = exportLog(args[0]); return console.log(`共 ${r.count} 条，存到 ${r.file}`); }
  if (cmd === 'show') { const job = args[0] || fs.readdirSync(HOME).filter(d => fs.existsSync(path.join(HOME, d, 'state.json'))).sort().pop(); dirOf(job); await ensure(); browse(`${URL0}/${job}`); return console.log(`${URL0}/${job}`); }
  die('用法：（不写就打开首页）| open <论文> [--req 要求]… [--with 模型] | apply <任务号> <改动.json> | status <任务号> | show [任务号] | log <任务号> | where | stop');
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === SELF) main(process.argv.slice(2)).catch(e => die(['EACCES', 'EPERM', 'EROFS'].includes(e.code) ? `写不进 ${e.path || HOME}。你要是在沙箱里，沙箱里开不起来，申请到沙箱外把同一条命令再跑一次\n${e.message}` : e.message));
