// 工作台：一篇一个项目、自己的模型、断了能接着改、回收站。模型全是假的，不联网，不花额度。
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openDocx } from '../docx.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trueink-desk-')), PORT = 4900 + process.pid % 500, HOME = path.join(tmp, 'home');
const url = `http://127.0.0.1:${PORT}`, seen = path.join(tmp, 'seen.txt'), mode = path.join(tmp, 'mode.txt'), setMode = m => fs.writeFileSync(mode, m); setMode('ok');
// 假模型：看懂提示词里的编号，把“现在”改成“目前”；第 19 段提问
const brain = `const reply = p => {
  if (p.includes('只提取')) return JSON.stringify(p.includes('禁止使用 AI') ? { polish: 'no', quote: '禁止使用 AI 润色', rules: [] } : { polish: 'unknown', rules: [{ text: '不用第一人称', kind: 'person' }] });
  if (p.includes('只改这一句')) return '好的：{"to":"改短了。"}';
  const list = [...p.split('<句子>')[1].matchAll(/^(\\d+-\\d+)\\t([^\\t\\n]*)/gm)];
  return '\`\`\`json\\n' + JSON.stringify({ edits: [...list.filter(x => x[2].includes('现在')).map(x => ({ id: x[1], to: x[2].replace('现在', '目前'), why: '书面语' })), { id: '999-0', to: '乱写的编号' }], asks: list.filter(x => x[1] === '19-0').map(x => ({ id: x[1], q: '怎么来的？', options: [{ label: '食堂给的', to: x[2] + '由食堂提供。' }] })) }) + '\\n\`\`\`';
};`;
const cliFake = kind => { const f = path.join(tmp, kind + '.cjs'); fs.writeFileSync(f, `const fs = require('fs'); ${brain}
const a = process.argv.slice(2); if (a.includes('--help')) { console.log('--safe-mode --ephemeral --skip-git-repo-check --sandbox --output-last-message'); process.exit(0); }
let p = ''; process.stdin.on('data', d => p += d).on('end', () => { fs.appendFileSync(${JSON.stringify(seen)}, JSON.stringify({ kind: '${kind}', a, nested: !!(process.env.CLAUDECODE || process.env.CODEX_SANDBOX), cwd: process.cwd() }) + '\\n');
  const m = fs.readFileSync(${JSON.stringify(mode)}, 'utf8'); if (m === 'login') { console.error('Not logged in. Please run /login'); process.exit(1); } if (m === 'hang') return setTimeout(() => {}, 60000);
  const r = reply(p); if ('${kind}' === 'claude') console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: r })); else fs.writeFileSync(a[a.indexOf('-o') + 1], r); });`); return f; };
const calls = []; const { reply } = new Function(brain + 'return { reply }')();
const api = http.createServer(async (q, r) => {
  let b = ''; for await (const c of q) b += c; const key = q.headers.authorization, d = b ? JSON.parse(b) : null; calls.push({ url: q.url, key, d });
  if (key !== 'Bearer sk-good') { r.writeHead(401); return r.end('{"error":{"message":"bad key"}}'); }
  if (q.url === '/v1/models') return r.end(JSON.stringify({ data: [{ id: 'm-1' }, { id: 'm-2' }] }));
  if (fs.readFileSync(mode, 'utf8') === 'broke') { r.writeHead(402); return r.end('{}'); }
  const t = reply(d.messages.at(-1).content); r.writeHead(200, { 'content-type': 'text/event-stream' }); r.write(': keep-alive\n\n');
  for (let i = 0; i < t.length; i += 7) r.write('data: ' + JSON.stringify({ choices: [{ delta: { content: t.slice(i, i + 7) } }] }) + '\n\n'); r.end('data: [DONE]\n\n');
}).listen(0, '127.0.0.1'); await new Promise(r => api.once('listening', r)); const base = `http://127.0.0.1:${api.address().port}/v1`;
const env = { ...process.env, TRUEINK_HOME: HOME, TRUEINK_PORT: String(PORT), TRUEINK_NO_BROWSER: '1', TRUEINK_CLAUDE: cliFake('claude'), TRUEINK_CODEX: cliFake('codex'), CLAUDECODE: '1', CODEX_SANDBOX: 'x' };
for (const k of ['DEEPSEEK_API_KEY', 'OPENAI_API_KEY']) delete env[k];
// 用 spawnSync 会卡住同进程里的假接口，但命令行只开服务、不等模型，所以没事
const cli = (...a) => execFileSync(process.execPath, [path.join(APP, 'trueink.mjs'), ...a], { env, encoding: 'utf8' });
const step = async (name, f) => { try { await f(); console.log('✓ ' + name); } catch (e) { console.log(`✗ ${name}\n  ${e.stack}`); try { cli('stop'); } catch {} process.exit(1); } };
const get = async p => (await fetch(url + p).catch(() => fetch(url + p))).json(), post = async (p, b = {}) => (await fetch(url + p, { method: 'POST', body: JSON.stringify(b) })).json();
const until = async (job, f) => { for (let i = 0; i < 100; i++) { const s = await get('/api/' + job); if (f(s)) return s; await new Promise(r => setTimeout(r, 60)); } throw new Error('等不到：' + JSON.stringify((await get('/api/' + job)).run)); };
const settled = job => until(job, s => !s.run?.on && !s.waiting || s.run?.error || s.run?.quote), data = fs.readFileSync(path.join(HERE, 'fixture.docx')).toString('base64');
const make = async (more = {}) => { const r = await post('/api/projects', { name: '我的 论文.docx', data, ...more }); assert.ok(r.job, r.error); return r.job; };
let a;

await step('不带参数就打开首页', async () => { assert.match(cli(), /127\.0\.0\.1/); assert.match(await (await fetch(url)).text(), /<title>TrueInk/); assert.deepEqual((await get('/api/projects')).list, []); });
await step('首页新建一篇，自己的 Claude 来改，改动直接出现', async () => {
  a = await make({ model: 'claude', req: '不用第一人称' }); const s = await settled(a);
  assert.match(s.paras[3].s[0].n, /^目前/); assert.equal(s.paras[19].s[0].ask.q, '怎么来的？'); assert.equal(s.rules[0].kind, 'person'); assert.equal(s.run.todo.length, 0); assert.equal(s.run.total, s.run.done);
});
await step('调用 Claude 时不给它任何工具，也不当成嵌套会话', () => { const x = JSON.parse(fs.readFileSync(seen, 'utf8').split('\n')[0]); assert.equal(x.a[x.a.indexOf('--tools') + 1], ''); assert.ok(x.a.includes('--no-session-persistence')); assert.equal(x.nested, false); assert.ok(!x.cwd.startsWith(APP)); });
await step('换成 GPT（Codex）也行，只读，不留记录', async () => { const j = await make({ model: 'codex' }); assert.match((await settled(j)).paras[3].s[0].n, /^目前/); const x = JSON.parse(fs.readFileSync(seen, 'utf8').trim().split('\n').pop()); assert.equal(x.kind, 'codex'); assert.equal(x.a[x.a.indexOf('--sandbox') + 1], 'read-only'); assert.ok(x.a.includes('--ephemeral')); });
await step('填密钥：错的当场告诉你，对的存在本机，不再发回页面', async () => {
  assert.match((await post('/api/settings', { id: 'custom', base, key: 'sk-bad' })).error, /密钥/);
  const r = await post('/api/settings', { id: 'custom', base, key: 'sk-good' }); assert.deepEqual(r.names, ['m-1', 'm-2']);
  await post('/api/settings', { id: 'custom', base, model: 'm-2' }); const t = JSON.stringify(await get('/api/settings')); assert.ok(!t.includes('sk-good')); assert.match(t, /m-2/);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(HOME, 'settings.json')).mode & 0o77, 0);
});
await step('换了地址要重新填密钥，不会把旧密钥发给新地址', async () => { const n = calls.length; assert.ok((await post('/api/settings', { id: 'custom', base: base.replace('127.0.0.1', 'localhost'), model: 'x' })).error); assert.ok(calls.slice(n).every(c => !c.key)); });
await step('DeepSeek 这类接口：边收边拼，用你选的型号', async () => { const j = await make({ model: 'custom' }); assert.match((await settled(j)).paras[3].s[0].n, /^目前/); assert.equal(calls.at(-1).d.model, 'm-2'); });
await step('余额不够：说清楚，换个模型接着改', async () => { setMode('broke'); const j = await make({ model: 'custom' }); let s = await settled(j); assert.match(s.run.error, /余额/); assert.ok(s.run.todo.length); setMode('ok'); await post(`/api/${j}/run`, { model: 'claude' }); s = await until(j, x => !x.run.on && !x.run.error); assert.match(s.paras[3].s[0].n, /^目前/); });
await step('没登录：告诉你去登录', async () => { setMode('login'); const j = await make({ model: 'claude' }); assert.match((await settled(j)).run.error, /登录/); setMode('ok'); });
await step('学校写了不能用 AI：先问一次，照你说的做', async () => { const j = await make({ model: 'claude', req: '禁止使用 AI 润色' }); const s = await settled(j); assert.equal(s.run.quote, '禁止使用 AI 润色'); assert.equal(s.paras[3].s[0].n, s.paras[3].s[0].o); await post(`/api/${j}/run`, { go: true }); assert.match((await until(j, x => !x.run.on && !x.run.quote)).paras[3].s[0].n, /^目前/); });
await step('只改几句：没划到的不动', async () => { const j = await make({ model: 'claude', some: true }); let s = await get('/api/' + j); assert.equal(s.picking, true); await post(`/api/${j}/run`, { ids: ['19-0'] }); s = await until(j, x => x.run && !x.run.on && !x.waiting); assert.equal(s.picking, false); assert.equal(s.paras[3].s[0].n, s.paras[3].s[0].o); assert.ok(s.paras[19].s[0].ask); });
await step('单独改一句：你说要求，只回这一句', async () => { assert.equal((await post(`/api/${a}/wish`, { id: '3-0', text: '再短一点' })).to, '改短了。'); });
await step('改的时候能停；服务重开后能接着改', async () => {
  setMode('hang'); const j = await make({ model: 'claude' }); await until(j, s => s.run?.on); await post(`/api/${j}/stop`); let s = await until(j, x => !x.run.on); assert.ok(s.run.todo.length); assert.ok(!s.run.error);
  await post(`/api/${j}/run`); await until(j, x => x.run.on); cli('stop'); setMode('ok'); const f = path.join(HOME, j, 'state.json'), t = JSON.parse(fs.readFileSync(f)); t.run.on = true; fs.writeFileSync(f, JSON.stringify(t)); cli(); // 像突然断电那样 s = await get('/api/' + j); assert.equal(s.run.on, false); assert.match(s.run.error, /断了/); await post(`/api/${j}/run`); assert.match((await until(j, x => !x.run.on && !x.run.error)).paras[3].s[0].n, /^目前/);
});
await step('存成 Word：放在这一篇自己的文件夹里，也能下载', async () => {
  const s = await get('/api/' + a); await post(`/api/${a}/state`, { rev: s.rev, list: [{ id: '19-0', n: s.paras[19].s[0].o, own: true }] }); const r = await post(`/api/${a}/export`); assert.equal(path.dirname(r.file), path.join(HOME, a)); assert.equal(path.basename(r.file), '我的 论文_润色.docx');
  const f = await fetch(url + r.download); assert.match(f.headers.get('content-disposition'), /attachment/); assert.match(openDocx(Buffer.from(await f.arrayBuffer())).view[3].s[0].o, /^目前/); assert.equal((await fetch(`${url}/api/${a}/file/state.json`)).status, 400);
});
await step('首页看得到每一篇：名字、改了几句、还要你定几处', async () => { const l = (await get('/api/projects')).list, x = l.find(p => p.job === a); assert.equal(x.asks, 0); assert.ok(x.changed >= 1); assert.equal(x.name, '我的 论文.docx'); await post(`/api/${a}/rename`, { title: '开题报告' }); assert.equal((await get('/api/projects')).list.find(p => p.job === a).title, '开题报告'); });
await step('只粘一段文字也行：照样改，存出来是纯文本', async () => {
  const r = await post('/api/projects', { text: '现在老年人越来越多了，社区开始搞助餐。\n结果还不错。', model: 'claude' }); assert.ok(r.job, r.error); const s = await settled(r.job); assert.match(s.paras[0].s[0].n, /^目前/); assert.match(s.title, /^现在老年人/);
  const x = await post(`/api/${r.job}/export`); assert.match(x.file, /_润色\.txt$/); assert.match(fs.readFileSync(x.file, 'utf8'), /^目前老年人/); assert.match((await post('/api/projects', { text: '  ', model: 'claude' })).error, /先/); assert.match((await post('/api/projects', { text: '太短', model: 'claude' })).error, /完整的句子/);
});
await step('读不全的文件，页面上说一次', async () => { const r = await post('/api/projects', { name: 'a.pdf', data: fs.readFileSync(path.join(HERE, 'samples/paper.pdf')).toString('base64'), some: true, model: 'claude' }); const s = await get('/api/' + r.job); assert.ok(s.note, r.error); await post(`/api/${r.job}/noted`); assert.equal((await get('/api/' + r.job)).note, ''); });
await step('删了先进回收站，能找回；彻底删除只认回收站里的', async () => { assert.ok((await post(`/api/${a}/purge`)).error); await post(`/api/${a}/trash`); let p = await get('/api/projects'); assert.ok(!p.list.some(x => x.job === a)); assert.equal(p.trash[0].job, a); await post(`/api/${a}/restore`); assert.ok((await get('/api/projects')).list.some(x => x.job === a)); await post(`/api/${a}/trash`); await post(`/api/${a}/purge`); assert.ok(!fs.existsSync(path.join(HOME, a))); });
await step('在对话里一句话：指定模型就由页面自己改', async () => { const f = path.join(tmp, '小王.docx'); fs.copyFileSync(path.join(HERE, 'fixture.docx'), f); const o = cli('open', f, '--with', 'claude'); const j = o.match(/任务号 (\S+)/)[1]; assert.match((await settled(j)).paras[3].s[0].n, /^目前/); assert.throws(() => execFileSync(process.execPath, [path.join(APP, 'trueink.mjs'), 'open', f, '--with', 'deepseek'], { env, encoding: 'utf8', stdio: 'pipe' }), /密钥/); });
await step('别的网站不能新建、不能改设置；坏文件说人话', async () => { for (const p of ['/api/projects', '/api/settings', `/api/projects`]) assert.equal((await fetch(url + p, { method: 'POST', headers: { origin: 'http://evil.example' }, body: '{}' })).status, 403); assert.match((await post('/api/projects', { name: 'x.xyz', data })).error, /还不认/); assert.ok((await post('/api/projects', { name: 'x.docx', data: 'AAAA' })).error); assert.equal((await get('/api/projects')).list.filter(x => x.name === 'x.docx').length, 0); });
cli('stop'); api.close(); api.closeAllConnections?.();
await step('登记到 Codex 和 Claude Code，允许自动调用；数据可以换地方放', () => {
  const app = path.join(tmp, 'app'), h = path.join(tmp, 'user'), e = { ...env, HOME: h, USERPROFILE: h }; delete e.TRUEINK_HOME; fs.cpSync(APP, app, { recursive: true, filter: f => !/node_modules|\.git$/.test(f) }); fs.mkdirSync(h);
  const run = (f, ...x) => { const r = spawnSync(process.execPath, [path.join(app, f), ...x], { env: e, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  const d = path.join(tmp, '我的数据'); run('install.mjs', '--data', d); assert.match(fs.readFileSync(path.join(h, '.agents/skills/trueink/agents/openai.yaml'), 'utf8'), /allow_implicit_invocation: true/); assert.match(fs.readFileSync(path.join(h, '.claude/skills/trueink/SKILL.md'), 'utf8'), /程序文件夹/);
  run('trueink.mjs'); assert.ok(fs.existsSync(path.join(d, 'server.log'))); run('trueink.mjs', 'stop'); run('install.mjs', 'remove'); assert.ok(!fs.existsSync(path.join(h, '.agents/skills/trueink')));
});
fs.rmSync(tmp, { recursive: true, force: true }); console.log('工作台通过。'); process.exit(0);
