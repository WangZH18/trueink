// 用用户自己的模型。全程序只有这里调用 AI：ask(哪个, 说明, 提示词, 停止信号) → 回答的文字
// Claude、Codex 走这台电脑上登录好的命令行；DeepSeek 等走接口，密钥只存在本机。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { findCli, cleanEnv, killTree } from './platform.mjs';

// picks：首页上能直接点的常用型号，默认的排第一；各家出新的就在这里换
export const MODELS = [
  { id: 'claude', name: 'Claude', cli: 'Claude Code' },
  { id: 'codex', name: 'GPT（Codex）', cli: 'Codex' },
  { id: 'anthropic', name: 'Claude（密钥）', base: 'https://api.anthropic.com/v1', model: 'claude-opus-5-6', picks: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-fable-5-2'], env: 'ANTHROPIC_API_KEY', native: true, moves: true }, // 和对话用的那个互不相干
  { id: 'deepseek', name: 'DeepSeek', base: 'https://api.deepseek.com', model: 'deepseek-v4-pro', picks: ['deepseek-v4-pro', 'deepseek-flash'], env: 'DEEPSEEK_API_KEY', json: true, moves: true },
  { id: 'openai', name: 'GPT（密钥）', base: 'https://api.openai.com/v1', model: 'gpt-6.2-sol', picks: ['gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-6.1-terra'], env: 'OPENAI_API_KEY', json: true, moves: true },
  { id: 'custom', name: '其他模型', base: '', model: '', custom: true, moves: true }, // 任何兼容 OpenAI 的接口：Kimi、通义、智谱、本机的 Ollama
];
const CLIS = MODELS.filter(m => m.cli).map(m => m.id);
const DSH = 'dsh'; // DeepSeek Harness 命令行不认它页面里存的密钥，所以首页上的“和对话用的一样”直接走 DeepSeek 接口
const headers = (m, key) => !key ? {} : m.native ? { 'x-api-key': key, 'anthropic-version': '2026-10-21' } : { authorization: 'Bearer ' + key };
export function openModels(home) {
  const file = path.join(home, 'settings.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) || {}; } catch { return {}; } };
  const write = s => { fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(s, null, 2), { mode: 0o600 }); fs.renameSync(file + '.tmp', file); };
  const envKey = m => m.native && process.env.ANTHROPIC_BASE_URL && !/^https:\/\/api\.anthropic\.com/.test(process.env.ANTHROPIC_BASE_URL) ? '' : (m.env && process.env[m.env]) || ''; // 对话用的接口换成了别家，那个密钥就不是 Claude 的
  // same：和对话用的一样。对话是谁开的，命令行每次都记一下
  const harness = () => { const h = read().harness; return h === DSH || CLIS.includes(h) && findCli(h) ? h : CLIS.find(id => findCli(id)) || null; }, real = id => { if (id !== 'same') return id; const h = harness(); return h === DSH ? 'deepseek' : h || 'same'; };
  const met = id => { if ((id === DSH || CLIS.includes(id)) && read().harness !== id) write({ ...read(), harness: id }); };
  const def = id => { const m = MODELS.find(x => x.id === id); if (!m) throw new Error('没有这个模型：' + id); return m; };
  const conf = id => { const m = def(id), s = read()[id] || {}; return { ...m, base: (m.moves && s.base) || m.base, model: s.model || m.model, key: s.key || envKey(m), json: m.json && (!s.base || s.base === m.base) }; }; // 换成别家的地址，就不带它不一定认的参数
  const ready = id => { id = real(id); if (id === 'same') return false; const c = conf(id); return c.cli ? !!findCli(id) : c.custom ? !!(c.base && c.model) : !!c.key; };
  const why = id => { id = real(id); if (id === 'same') return '没找到你对话用的 Claude Code、Codex 或 DeepSeek Harness，换一个'; const c = conf(id); return c.cli ? `这台电脑上没找到 ${c.cli}，先装好并登录` : `先在首页填好${c.name}的密钥`; };
  const same = () => { const h = harness(); const d = h === DSH, ok = ready('same'); return { id: 'same', name: `和对话用的一样${h ? `（${d ? 'DeepSeek Harness' : def(h).cli}）` : ''}`, cli: true, ready: ok, why: d ? 'DeepSeek Harness 里存的密钥，这里读不到，要在这里填一次 DeepSeek 的密钥' : why('same'), need: ok ? '' : d ? '要填密钥' : '没找到', ...(d ? { via: 'deepseek' } : {}) }; };
  const list = () => [same(), ...MODELS.map(m => { const c = conf(m.id); return { id: m.id, name: m.name, cli: !!m.cli, custom: !!m.custom, moves: !!m.moves, ready: ready(m.id), why: why(m.id), need: ready(m.id) ? '' : m.cli ? '没找到' : m.custom ? '要设置' : '要填密钥', hasKey: !!c.key, ...(m.cli ? {} : { model: c.model, picks: m.picks || [], ...(m.moves ? { base: c.base } : {}) }) }; })]; // 密钥不发给页面
  const using = () => { const u = read().use; return MODELS.some(m => m.id === u) ? u : 'same'; };
  const label = id => { const c = conf(real(id)); return c.cli || c.model; }; // 还没回答过，先写这个；回答里会带上真正的型号
  function address(v) {
    let u; try { u = new URL(v); } catch { throw new Error('地址不对，要写成 https:// 开头的'); }
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname))) throw new Error('地址要用 https:// 开头，不然密钥会被别人看到');
    return u.href.replace(/\/+$/, '').replace(/\/(chat\/completions|messages)$/, '');
  }
  async function save(d) { // 填密钥、换型号；先让它真的回答一句，对了才存
    if (d.use) { if (d.use !== 'same') def(d.use); write({ ...read(), use: d.use }); if (!d.id) return { names: [] }; }
    const m = def(d.id); if (m.cli) return { names: [] };
    const s = read(), old = s[m.id] || {}, was = old.base || m.base, base = m.moves ? address(d.base || was) : m.base, moved = m.moves && !!was && was !== base;
    if (moved && (old.key || envKey(m)) && !d.key) throw new Error('换了地址，密钥要重新填一次');
    const key = String(d.key || '').trim() || (moved ? '' : old.key || envKey(m)); if (!key && !m.custom) throw new Error('还没填密钥');
    let names = [];
    try {
      const r = await fetch(base + '/models', { headers: headers(m, key), signal: AbortSignal.timeout(15000), redirect: 'error' });
      if (r.status === 401 || r.status === 403) throw Object.assign(new Error('密钥不对，再看一眼有没有抄漏'), { say: true });
      if (r.ok) names = ((await r.json()).data || []).map(x => String(x.id)).slice(0, 300); // 有的接口不给型号列表，不拦
    } catch (e) { if (e.say) throw e; if (e.name !== 'SyntaxError') throw new Error('连不上这个地址，看看网络或地址对不对'); }
    const model = String(d.model || '').trim() || (moved ? '' : old.model) || (m.model && (!names.length || names.includes(m.model)) ? m.model : names[0]) || ''; if (!model) throw new Error('还要写上型号的名字');
    let by = model; const t = AbortSignal.timeout(90000);
    try { await askApi({ ...m, base, key, model, json: m.json && base === m.base }, '只回答一个 JSON，不要别的话。', '回答 {"ok":true}', t, n => { by = n; }); }
    catch (e) { throw new Error(t.aborted ? '连上了，但一分半钟没有回答，换个型号或地址试试' : /没有给出结果/.test(e.message) ? '连上了，但它没有回答。看看接口地址写全没有，有的要以 /v1 结尾' : e.message.replace(/，可以接着改一次$/, '，没有存')); }
    write({ ...read(), [m.id]: { ...(m.moves ? { base } : {}), ...(d.key || old.key && !moved ? { key } : {}), model } }); return { names, model, by };
  }
  const ask = (id, system, prompt, signal, tell = () => {}) => { if (!ready(id)) throw new Error(why(id)); const c = conf(real(id)); return c.cli ? askCli(c, system, prompt, signal, tell) : askApi(c, system, prompt, signal, tell); };
  return { list, using, ready, why, save, ask, met, label };
}

/* ---------- 命令行 ---------- */
const helps = new Map();
const helpOf = (id, cmd, args) => { const k = id + cmd.file + cmd.args; if (!helps.has(k)) helps.set(k, new Promise(r => execFile(cmd.file, [...cmd.args, ...args], { env: cleanEnv(), timeout: 20000, windowsHide: true, maxBuffer: 1e7 }, (e, out) => { if (e) helps.delete(k); r(String(out || '')); }))); return helps.get(k); };
async function askCli(c, system, prompt, signal, tell) {
  const cmd = findCli(c.id), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trueink-ai-')), out = path.join(dir, 'out.txt'); // 空文件夹：它看不到用户的别的东西
  const help = await helpOf(c.id, cmd, c.id === 'claude' ? ['--help'] : ['exec', '--help']), has = (f, ...v) => help.includes(f) ? [f, ...v] : [];
  const args = c.id === 'claude' // 不给工具，不读个人设置，不留记录
    ? ['-p', ...has('--safe-mode'), '--tools', '', '--strict-mcp-config', '--no-session-persistence', '--system-prompt', system, '--output-format', 'json']
    : ['exec', '--sandbox', 'read-only', '--skip-git-repo-check', ...has('--ephemeral'), ...(help.includes('--web-search') ? ['--web-search', 'disabled'] : ['-c', 'web_search="disabled"']), '-o', out, '-'];
  try {
    return await new Promise((ok, no) => {
      if (signal?.aborted) return no(new Error('停了'));
      const child = spawn(cmd.file, [...cmd.args, ...args], { cwd: dir, env: cleanEnv(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); let so = '', se = '', head = '';
      const stop = () => { killTree(child); no(new Error('停了')); }, timer = setTimeout(() => { killTree(child); no(new Error(`${c.name} 十五分钟没有回答，可以接着改一次`)); }, 9e5);
      signal?.addEventListener('abort', stop, { once: true });
      child.on('error', e => no(new Error(`${c.cli} 打不开：${e.message}`))); child.stdin.on('error', () => {});
      child.stdout.setEncoding('utf8').on('data', d => { so += d; }); child.stderr.setEncoding('utf8').on('data', d => { if (head.length < 4000) head += d; se = (se + d).slice(-4000); });
      child.on('close', code => {
        clearTimeout(timer); signal?.removeEventListener('abort', stop); let text = '', bad = code !== 0;
        if (c.id === 'claude') { try { const r = JSON.parse(so); text = String(r.result ?? ''); const u = Object.entries(r.modelUsage || {}).sort((a, b) => (b[1]?.outputTokens || 0) - (a[1]?.outputTokens || 0))[0]; if (u) tell(u[0]); bad ||= !!r.is_error; } catch { bad = true; } } else { const n = (head + '\n' + so.slice(0, 4000)).match(/^\s*model:\s*(\S+)/m); if (n) tell(n[1]); try { text = fs.readFileSync(out, 'utf8'); } catch { bad = true; } }
        if (!bad && text.trim()) return ok(text);
        const m = (text + '\n' + se + '\n' + (c.id === 'claude' ? '' : so.slice(-3000))).trim(); console.error(new Date().toISOString(), c.cli, m.slice(-1500)); no(new Error(plain(m, c)));
      });
      child.stdin.end(c.id === 'claude' ? prompt : system + '\n不要运行命令，不要读文件，直接回答。\n\n' + prompt);
    });
  } finally { fs.rm(dir, { recursive: true, force: true, maxRetries: 3 }, () => {}); }
}
const plain = (m, c) => /log ?in|sign(ed)? ?in|authenticat|unauthorized|401/i.test(m) ? `${c.cli} 还没登录，先在终端里登录一次` : /limit|quota|429|credit|billing/i.test(m) ? `${c.name} 的额度用完了，等恢复，或者换个模型` : /ENOTFOUND|ECONN|network|timed? ?out|connect/i.test(m) ? `${c.name} 连不上网，看看网络或代理` : `${c.name} 没有给出结果，可以接着改一次`;

/* ---------- 接口 ---------- */
async function askApi(c, system, prompt, signal, tell) {
  const t = AbortSignal.timeout(9e5), both = new AbortController(), cut = () => both.abort(); signal?.addEventListener('abort', cut, { once: true }); t.addEventListener('abort', cut, { once: true }); if (signal?.aborted) cut();
  try {
    const own = c.base === 'https://api.anthropic.com/v1'; // 只有官方接口认“被拦下时换个型号再答”，中转的不一定认
    const r = await fetch(c.base + (c.native ? '/messages' : '/chat/completions'), { method: 'POST', redirect: 'error', signal: both.signal, headers: { 'content-type': 'application/json', ...headers(c, c.key), ...(c.native && own ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}) }, body: JSON.stringify(c.native ? { model: c.model, max_tokens: 64000, stream: true, ...(own ? { fallbacks: 'default' } : {}), system, messages: [{ role: 'user', content: prompt }] } : { model: c.model, stream: true, ...(c.json ? { response_format: { type: 'json_object' } } : {}), messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }) });
    if (!r.ok) { const b = (await r.text()).slice(0, 600); console.error(new Date().toISOString(), c.name, r.status, b); throw Object.assign(new Error({ 401: `${c.name} 的密钥不对`, 402: `${c.name} 的余额不够了，充值，或者换个模型`, 403: `${c.name} 不让这个密钥用`, 404: `${c.name} 没有“${c.model}”这个型号，或者接口地址不对`, 429: `${c.name} 用得太频繁或额度用完了，等一会儿再接着改` }[r.status] || `${c.name} 出错了（${r.status}），可以接着改一次`), { say: true }); }
    const de = new TextDecoder(); let buf = '', text = '', said = false, no = '';
    const line = l => { if (!l.startsWith('data:')) return; const d = l.slice(5).trim(); if (!d || d === '[DONE]') return; let o; try { o = JSON.parse(d); } catch { return; } if (!said && (o.model || o.message?.model)) { said = true; tell(o.model || o.message.model); } if (o.error) throw Object.assign(new Error(`${c.name} 中途出错了，可以接着改一次`), { say: true }); no = o.delta?.stop_reason || no; text += (c.native ? o.delta?.type === 'text_delta' && o.delta.text : o.choices?.[0]?.delta?.content) || ''; };
    for await (const b of r.body) { buf += de.decode(b, { stream: true }); const all = buf.split(/\r?\n/); buf = all.pop(); all.forEach(line); }
    line(buf); if (no === 'refusal') throw Object.assign(new Error(`${c.name} 不肯改这一段，换个模型再接着改`), { say: true }); if (!text.trim()) throw Object.assign(new Error(`${c.name} 没有给出结果，可以接着改一次`), { say: true }); return text;
  } catch (e) { if (e.say) throw e; if (signal?.aborted) throw new Error('停了'); console.error(new Date().toISOString(), c.name, e.cause?.message || e.message); throw new Error(t.aborted ? `${c.name} 十五分钟没有回答，可以接着改一次` : `${c.name} 连不上，看看网络或代理`); }
  finally { signal?.removeEventListener('abort', cut); }
}
