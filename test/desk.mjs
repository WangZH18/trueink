// 工作台：一篇一个项目、自己的模型、断了能接着改、回收站。模型全是假的，不联网，不花额度。
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openDocx } from '../docx.mjs';
import { form } from './make-form.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trueink-desk-')), PORT = 4900 + process.pid % 500, HOME = path.join(tmp, 'home');
const url = `http://127.0.0.1:${PORT}`, seen = path.join(tmp, 'seen.txt'), mode = path.join(tmp, 'mode.txt'), setMode = m => fs.writeFileSync(mode, m); setMode('ok');
// 假模型：看懂提示词里的编号，把“现在”改成“目前”；第 19 段提问
const brain = `const reply = p => {
  if (!p.includes('<句子>') && !p.includes('只提取') && !p.includes('<这一句>') && !p.includes('<这条要求>')) return '{"ok":true}';
  if (p.includes('<这条要求>')) return JSON.stringify({ say: '有 ' + (p.match(/参考文献 (\\d+) 条/) || [])[1] + ' 条，够了。' });
  if (p.includes('只提取')) return JSON.stringify(p.includes('禁止使用 AI') ? { polish: 'no', quote: '禁止使用 AI 润色', rules: [] } : { polish: 'unknown', rules: [{ text: '不用第一人称', kind: 'person' }] });
  const told = (p.match(/<作者说的>\\n([^]*?)\\n<\\/作者说的>/) || [])[1], asking = /为什么/.test(told);
  if (p.includes('<这一句>')) return asking ? '{"say":"原句太口语。","to":""}' : '好的：{"say":"短了一点。","to":"改短了。"}';
  if (told) { const l = [...p.split('<句子>')[1].split('</句子>')[0].matchAll(/^(\\d+-\\d+)\\t([^\\t\\n]*)/gm)]; return JSON.stringify(asking ? { say: '这几句讲的是背景。', edits: [] } : { say: '都短了。', edits: l.map(x => ({ id: x[1], to: /编数字/.test(told) ? x[2] + '共 999 人。' : '短：' + x[2], why: '更短' })) }); }
  const list = [...p.split('<句子>')[1].matchAll(/^(\\d+-\\d+)\\t([^\\t\\n]*)/gm)];
  return '\`\`\`json\\n' + JSON.stringify({ edits: [...list.filter(x => x[2].includes('现在')).map(x => ({ id: x[1], to: x[2].replace('现在', '目前').replace(/⟦\\d+⟧(?=.*弄丢)/, ''), why: '书面语' })), { id: '999-0', to: '乱写的编号' }], asks: list.filter(x => x[1] === '19-0').map(x => ({ id: x[1], q: '怎么来的？', options: [{ label: '食堂给的', to: x[2] + '由食堂提供。' }] })) }) + '\\n\`\`\`';
};`;
const cliFake = kind => { const f = path.join(tmp, kind + '.cjs'); fs.writeFileSync(f, `const fs = require('fs'); ${brain}
const a = process.argv.slice(2); if (a.includes('--help')) { console.log('--safe-mode --ephemeral --skip-git-repo-check --sandbox --output-last-message'); process.exit(0); }
let p = ''; process.stdin.on('data', d => p += d).on('end', () => { fs.appendFileSync(${JSON.stringify(seen)}, JSON.stringify({ kind: '${kind}', a, nested: !!(process.env.CLAUDECODE || process.env.CODEX_SANDBOX), cwd: process.cwd() }) + '\\n');
  const m = fs.readFileSync(${JSON.stringify(mode)}, 'utf8'); if (m === 'login') { console.error('Not logged in. Please run /login'); process.exit(1); } if (m === 'hang') return setTimeout(() => {}, 60000);
  const r = reply(p); if ('${kind}' === 'claude') console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: r, modelUsage: { 'claude-haiku-5-5': { outputTokens: 3 }, 'claude-opus-5-6': { outputTokens: 900 } } })); else { console.error('OpenAI Codex\\n--------\\nmodel: gpt-6.2-sol\\n--------'); fs.writeFileSync(a[a.indexOf('-o') + 1], r); } });`); return f; };
// 假的 Claude 接口：和 OpenAI 的写法不一样
const native = http.createServer(async (q, r) => {
  const l = []; for await (const c of q) l.push(c); const d = l.length ? JSON.parse(Buffer.concat(l)) : null; nat.push({ url: q.url, h: q.headers, d });
  if (q.headers['x-api-key'] !== 'sk-ant-good') { r.writeHead(401); return r.end('{}'); }
  if (q.url.startsWith('/v1/models')) return r.end(JSON.stringify({ data: [{ id: 'claude-opus-5-6' }, { id: 'claude-sonnet-5-6' }] }));
  r.writeHead(200, { 'content-type': 'text/event-stream' }); const ev = o => r.write(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`); ev({ type: 'message_start', message: { model: 'claude-opus-5-6' } });
  if (fs.readFileSync(mode, 'utf8') === 'refuse') { ev({ type: 'message_delta', delta: { stop_reason: 'refusal' } }); return r.end(); }
  const t = reply(d.messages[0].content); ev({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: '别混进来' } }); for (let i = 0; i < t.length; i += 9) ev({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: t.slice(i, i + 9) } }); ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' } }); r.end();
}).listen(0, '127.0.0.1'), nat = []; await new Promise(r => native.once('listening', r)); const nbase = `http://127.0.0.1:${native.address().port}/v1`;
const calls = []; const { reply } = new Function(brain + 'return { reply }')();
const api = http.createServer(async (q, r) => {
  let b = ''; for await (const c of q) b += c; const key = q.headers.authorization, d = b ? JSON.parse(b) : null; calls.push({ url: q.url, key, d });
  if (key !== 'Bearer sk-good') { r.writeHead(401); return r.end('{"error":{"message":"bad key"}}'); }
  if (!q.url.startsWith('/v1/')) { r.writeHead(404); return r.end('not found'); }
  if (q.url === '/v1/models') return r.end(JSON.stringify({ data: [{ id: 'm-1' }, { id: 'm-2' }] }));
  if (fs.readFileSync(mode, 'utf8') === 'broke') { r.writeHead(402); return r.end('{}'); }
  const t = reply(d.messages.at(-1).content); r.writeHead(200, { 'content-type': 'text/event-stream' }); r.write(': keep-alive\n\n');
  for (let i = 0; i < t.length; i += 7) r.write('data: ' + JSON.stringify({ choices: [{ delta: { content: t.slice(i, i + 7) } }] }) + '\n\n'); r.end('data: [DONE]\n\n');
}).listen(0, '127.0.0.1'); await new Promise(r => api.once('listening', r)); const base = `http://127.0.0.1:${api.address().port}/v1`;
const env = { ...process.env, TRUEINK_HOME: HOME, TRUEINK_PORT: String(PORT), TRUEINK_NO_BROWSER: '1', TRUEINK_CLAUDE: cliFake('claude'), TRUEINK_CODEX: cliFake('codex'), CLAUDECODE: '1', CODEX_SANDBOX: 'x' };
for (const k of ['CLAUDE_CONFIG_DIR', 'DSH_HOME', 'DSH_AGENTS_HOME', 'DSH_SHELL', 'DSH_SESSION_ID', 'DEEPSEEK_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL', 'CODEX_THREAD_ID']) delete env[k];
delete env.CODEX_SANDBOX; // 当作在 Claude Code 的对话里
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
await step('要求核对过了会记住，别的存取不会冲掉', async () => { const j = await make({ model: 'claude', req: '不用第一人称' }), s = await settled(j); await post(`/api/${j}/state`, { rev: s.rev, list: [], seen: ['不用第一人称'] }); await post(`/api/${j}/state`, { rev: s.rev, list: [] }); assert.deepEqual((await get('/api/' + j)).seen, ['不用第一人称']); await post(`/api/${j}/state`, { rev: s.rev, list: [], seen: [] }); assert.deepEqual((await get('/api/' + j)).seen, []); });
await step('调用 Claude 时不给它任何工具，也不当成嵌套会话', () => { const x = JSON.parse(fs.readFileSync(seen, 'utf8').split('\n')[0]); assert.equal(x.a[x.a.indexOf('--tools') + 1], ''); assert.ok(x.a.includes('--no-session-persistence')); assert.equal(x.nested, false); assert.ok(!x.cwd.startsWith(APP)); });
await step('换成 GPT（Codex）也行，只读，不留记录', async () => { const j = await make({ model: 'codex' }); assert.match((await settled(j)).paras[3].s[0].n, /^目前/); const x = JSON.parse(fs.readFileSync(seen, 'utf8').trim().split('\n').pop()); assert.equal(x.kind, 'codex'); assert.equal(x.a[x.a.indexOf('--sandbox') + 1], 'read-only'); assert.ok(x.a.includes('--ephemeral')); });
await step('填密钥：错的当场告诉你，对的存在本机，不再发回页面', async () => {
  assert.match((await post('/api/settings', { id: 'custom', base, key: 'sk-bad' })).error, /密钥/);
  const r = await post('/api/settings', { id: 'custom', base, key: 'sk-good' }); assert.deepEqual(r.names, ['m-1', 'm-2']);
  await post('/api/settings', { id: 'custom', base, model: 'm-2' }); const t = JSON.stringify(await get('/api/settings')); assert.ok(!t.includes('sk-good')); assert.match(t, /m-2/);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(HOME, 'settings.json')).mode & 0o77, 0);
});
await step('存之前真的让模型回答一次：回答不了就不存，说清为什么', async () => {
  const n = calls.length, r = await post('/api/settings', { id: 'custom', base, model: 'm-2' }); assert.equal(r.model, 'm-2'); assert.ok(calls.slice(n).some(c => c.url === '/v1/chat/completions' && c.d.model === 'm-2'));
  setMode('broke'); assert.match((await post('/api/settings', { id: 'custom', base, model: 'm-1' })).error, /余额/); setMode('ok'); assert.equal((await get('/api/settings')).models.find(m => m.id === 'custom').model, 'm-2');
  assert.match((await post('/api/settings', { id: 'custom', base: base.replace('/v1', '/oops'), key: 'sk-good', model: 'm-2' })).error, /地址/);
});
await step('常用的型号能直接点：每家两三个，默认的排第一；别的接口没有固定的', async () => {
  const l = (await get('/api/settings')).models; for (const id of ['anthropic', 'deepseek', 'openai']) { const m = l.find(x => x.id === id); assert.ok(m.picks.length >= 2 && m.picks.length <= 3, id); assert.equal(m.picks[0], m.model); }
  assert.deepEqual(l.find(x => x.id === 'custom').picks, []);
});
await step('DeepSeek、GPT 也看得到接口地址，能换成自己的；换了地址就要重新填密钥', async () => {
  const f = path.join(HOME, 'settings.json'), was = fs.readFileSync(f), l = (await get('/api/settings')).models; assert.equal(l.find(m => m.id === 'deepseek').base, 'https://api.deepseek.com'); assert.equal(l.find(m => m.id === 'openai').base, 'https://api.openai.com/v1');
  const r = await post('/api/settings', { id: 'deepseek', base, key: 'sk-good', model: 'm-1' }); assert.equal(r.model, 'm-1', r.error); assert.ok(!('response_format' in calls.at(-1).d), '不是官方地址，不带它不一定认的参数');
  const j = await make({ model: 'deepseek' }); assert.match((await settled(j)).paras[3].s[0].n, /^目前/); assert.match((await post('/api/settings', { id: 'deepseek', base: base.replace('127.0.0.1', 'localhost') })).error, /密钥/); fs.writeFileSync(f, was);
});
await step('换了地址要重新填密钥，不会把旧密钥发给新地址', async () => { const n = calls.length; assert.ok((await post('/api/settings', { id: 'custom', base: base.replace('127.0.0.1', 'localhost'), model: 'x' })).error); assert.ok(calls.slice(n).every(c => !c.key)); });
await step('DeepSeek 这类接口：边收边拼，用你选的型号', async () => { const j = await make({ model: 'custom' }); assert.match((await settled(j)).paras[3].s[0].n, /^目前/); assert.equal(calls.at(-1).d.model, 'm-2'); });
await step('余额不够：说清楚，换个模型接着改', async () => { setMode('broke'); const j = await make({ model: 'custom' }); let s = await settled(j); assert.match(s.run.error, /余额/); assert.ok(s.run.todo.length); setMode('ok'); await post(`/api/${j}/run`, { model: 'claude' }); s = await until(j, x => !x.run.on && !x.run.error); assert.match(s.paras[3].s[0].n, /^目前/); });
await step('没登录：告诉你去登录', async () => { setMode('login'); const j = await make({ model: 'claude' }); assert.match((await settled(j)).run.error, /登录/); setMode('ok'); });
await step('学校写了不能用 AI：先问一次，照你说的做', async () => { const j = await make({ model: 'claude', req: '禁止使用 AI 润色' }); const s = await settled(j); assert.equal(s.run.quote, '禁止使用 AI 润色'); assert.equal(s.paras[3].s[0].n, s.paras[3].s[0].o); await post(`/api/${j}/run`, { go: true }); assert.match((await until(j, x => !x.run.on && !x.run.quote)).paras[3].s[0].n, /^目前/); });
await step('只改几句：没划到的不动', async () => { const j = await make({ model: 'claude', some: true }); let s = await get('/api/' + j); assert.equal(s.picking, true); await post(`/api/${j}/run`, { ids: ['19-0'] }); s = await until(j, x => x.run && !x.run.on && !x.waiting); assert.equal(s.picking, false); assert.equal(s.paras[3].s[0].n, s.paras[3].s[0].o); assert.ok(s.paras[19].s[0].ask); });
await step('单独改一句：你说要求，只回这一句；问为什么，就只回答；说过的话留着', async () => {
  assert.equal((await post(`/api/${a}/wish`, { id: '3-0', text: '再短一点' })).to, '改短了。'); const r = await post(`/api/${a}/wish`, { id: '3-0', text: '为什么这么改？' }); assert.equal(r.say, '原句太口语。'); assert.equal(r.to, '');
  const s = await get('/api/' + a); assert.match(s.paras[3].s[0].n, /^目前/, '没点换上就不动'); assert.deepEqual(s.paras[3].s[0].talk, [{ q: '再短一点', a: '短了一点。' }, { q: '为什么这么改？', a: '原句太口语。' }]); assert.match((await post(`/api/${a}/wish`, { id: '3-0', text: ' ' })).error, /先写/);
});
const line = (s, k) => { const [x, y] = k.split('-'); return s.paras[x].s[y]; };
await step('选一段一起改：只动选中的，在现在这一版上改，能退回上一版；要你定的不替你定', async () => {
  const j = await make({ model: 'claude' }); let s = await settled(j); const was = line(s, '3-1').n; await post(`/api/${j}/state`, { rev: s.rev, list: [{ id: '3-0', n: '我自己写的。', own: true }] });
  const r = await post(`/api/${j}/part`, { ids: ['3-0', '3-1', '19-0'], text: '短一点' }); assert.equal(r.say, '都短了。', r.error); assert.deepEqual(r.changed, ['3-0', '3-1']); const t = await get('/api/' + j);
  assert.equal(line(t, '3-0').n, '短：我自己写的。'); assert.equal(line(t, '3-0').was, '我自己写的。'); assert.equal(line(t, '3-1').n, '短：' + was); assert.ok(line(t, '19-0').ask && !line(t, '19-0').own); assert.deepEqual(t.run, s.run, '全文改到哪了，不受影响');
  s.paras.forEach((p, x) => p.s.forEach((y, z) => { if (!['3-0', '3-1'].includes(`${x}-${z}`)) assert.equal(line(t, `${x}-${z}`).n, y.n); })); assert.match(fs.readFileSync(path.join(HOME, j, 'log.jsonl'), 'utf8'), /你选了几句让 AI 改/);
  await post(`/api/${j}/state`, { rev: t.rev, list: [{ id: '3-0', n: '再换一句。', own: true }] }); assert.equal(line(await get('/api/' + j), '3-0').was, '短：我自己写的。');
});
await step('选一段提问：只回答，一个字不动；不写要求，就照平常那样润色', async () => {
  const j = await make({ model: 'claude', some: true }); let s = await get('/api/' + j); const r = await post(`/api/${j}/part`, { ids: ['3-0', '3-1'], text: '为什么要写这几句？' }); assert.equal(r.say, '这几句讲的是背景。'); assert.deepEqual(r.changed, []); assert.deepEqual((await get('/api/' + j)).paras, s.paras);
  assert.deepEqual((await post(`/api/${j}/part`, { ids: ['3-0', '3-1'] })).changed, ['3-0']); assert.match(line(await get('/api/' + j), '3-0').n, /^目前/); assert.match((await post(`/api/${j}/part`, { ids: ['99-0'] })).error, /先选/);
});
await step('选一段改，意思变了照样拦下来问，手上这一版不丢', async () => {
  const j = await make({ model: 'claude', some: true }), s = await get('/api/' + j); await post(`/api/${j}/state`, { rev: s.rev, list: [{ id: '3-0', n: '我自己写的。', own: true }] }); const r = await post(`/api/${j}/part`, { ids: ['3-0'], text: '编数字' }); assert.deepEqual(r.asked, ['3-0']);
  const x = line(await get('/api/' + j), '3-0'); assert.equal(x.n, '我自己写的。'); assert.match(x.ask.why, /999/); assert.deepEqual(x.ask.options.map(o => o.to), ['我自己写的。共 999 人。', '我自己写的。']);
});
await step('正在改的时候不能再选一段；选的这一段也能停', async () => {
  setMode('hang'); const j = await make({ model: 'claude' }); await until(j, s => s.run?.on); assert.match((await post(`/api/${j}/part`, { ids: ['3-0'] })).error, /正在改/); await post(`/api/${j}/stop`); await until(j, x => !x.run.on);
  const p = post(`/api/${j}/part`, { ids: ['3-0'], text: '短' }); await new Promise(r => setTimeout(r, 400)); await post(`/api/${j}/stop`); const r = await p; assert.deepEqual(r.changed, []); assert.ok(!r.error, r.error); setMode('ok'); assert.ok((await get('/api/' + j)).run.todo.length, '没改完的还能接着改');
});
await step('要核对的那条要求，能让模型对着全文看一眼；话留着', async () => {
  const j = await make({ model: 'claude', req: '不用第一人称' }); await settled(j); const r = await post(`/api/${j}/check`, { text: '参考文献不少于 3 篇' }); assert.match(r.say, /^有 \d+ 条/, r.error); assert.equal((await get('/api/' + j)).help['参考文献不少于 3 篇'], r.say);
});
await step('以前放进来的 PDF、LaTeX 还在：能看、能接着改、能导出记录；存不了的说清楚', async () => {
  const j = await make({ model: 'claude' }); await settled(j); const f = path.join(HOME, j, 'state.json'), t = JSON.parse(fs.readFileSync(f)); fs.renameSync(path.join(HOME, j, 'original.docx'), path.join(HOME, j, 'original.pdf')); fs.writeFileSync(f, JSON.stringify({ ...t, ext: '.pdf', name: '旧的.pdf', file: path.join(HOME, j, '旧的.pdf') }));
  assert.ok((await get('/api/projects')).list.some(x => x.job === j && x.name === '旧的.pdf')); assert.match(line(await get('/api/' + j), '3-0').n, /^目前/); assert.equal((await post(`/api/${j}/wish`, { id: '3-0', text: '短' })).to, '改短了。'); assert.match((await post(`/api/${j}/export`)).error, /\.pdf[^]*复制全文/); assert.ok(fs.existsSync((await post(`/api/${j}/log`)).file));
});
const formed = form().toString('base64'), find = (s, t) => s.paras.findIndex(p => p.s.some(x => x.o.includes(t)));
await step('正文放在表格格子里的模板：照样整篇润色、选一段改、存回 Word；数据表不动', async () => {
  const j = await make({ data: formed, model: 'claude' }), s = await settled(j), k = find(s, '现在食堂中午'); assert.match(s.paras[k].s[0].n, /^目前食堂/); assert.equal(s.paras[find(s, '窗口数量一直不变')].type, 'cell'); const r = await post(`/api/${j}/part`, { ids: [`${k}-1`, `${k}-2`], text: '短一点' }); assert.deepEqual(r.changed, [`${k}-1`, `${k}-2`], r.error);
  const f = await post(`/api/${j}/export`), v = openDocx(fs.readFileSync(f.file)).view; assert.deepEqual(f.refused, []); assert.match(v[k].s[0].o, /^目前食堂/); assert.match(v[k].s[1].o, /^短：我调查/); assert.match(v[find(s, '窗口数量一直不变')].s[0].o, /但是现在高峰期/);
});
await step('以前放进来的这种模板：打开就能改格子里的字，外面改过的还在；原来说没得改的，能接着改', async () => {
  const j = await make({ data: formed, model: 'claude' }), s = await settled(j), f = path.join(HOME, j, 'state.json'), t = JSON.parse(fs.readFileSync(f)), k = find(s, '现在食堂中午'), out = find(s, '现在这一段'); assert.match(s.paras[out].s[0].n, /^目前/);
  delete t.cells; t.paras = t.paras.map(p => p.cell ? { type: 'cell', things: p.things, cell: { id: p.cell.id, row: p.cell.row, col: p.cell.col }, s: p.s.length ? [{ o: p.s.map(x => x.o).join(''), n: p.s.map(x => x.o).join('') }] : [] } : p); t.run.total = t.run.done = t.paras.filter(p => p.type === 'p').length; fs.writeFileSync(f, JSON.stringify(t)); // 像旧版存的那样
  let n = await get('/api/' + j); assert.equal(n.paras[k].type, 'p'); assert.equal(n.paras[k].s.length, 3); assert.equal(n.paras[k].al, 'left'); assert.match(n.paras[out].s[0].n, /^目前/); assert.ok(n.run.todo.includes(`${k}-0`) && !n.run.todo.includes(`${out}-0`)); assert.equal(n.run.total, n.run.done + n.run.todo.length);
  await post(`/api/${j}/run`); n = await until(j, x => !x.run.on && !x.run.todo.length); assert.match(n.paras[k].s[0].n, /^目前食堂/); assert.equal((await get('/api/' + j)).rev, n.rev, '只换一次');
});
await step('模型的改法用不上的，记下有几处，页面才说得清为什么没改', async () => { const j = await make({ name: 'a.md', data: Buffer.from('# 题目\n\n现在用 $x$ 表示人数，公式弄丢了。这一句没有问题。\n').toString('base64'), model: 'claude' }), s = await settled(j); assert.equal(s.paras[1].s[0].n, s.paras[1].s[0].o); assert.equal(s.run.miss, 2, '一处弄丢公式，一处编号对不上'); const r = await post(`/api/${j}/part`, { ids: ['1-0'] }); assert.deepEqual(r.changed, []); assert.equal(r.miss, 2); });
await step('放错格式，页面说得清怎么办', async () => { const w = (await get('/api/settings')).why; assert.match(w['.doc'], /另存为/); for (const [n, t] of [['a.doc', /另存为 \.docx/], ['a.pdf', /Word 原稿/], ['a.tex', /只能改 Word/]]) assert.match((await post('/api/projects', { name: n, data, model: 'claude' })).error, t); assert.match((await post('/api/projects', { name: 'a.docx', data, reqName: '要求.pdf', reqData: data, model: 'claude' })).error, /要求/); });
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
await step('删了先进回收站，能找回；彻底删除只认回收站里的', async () => { assert.ok((await post(`/api/${a}/purge`)).error); await post(`/api/${a}/trash`); let p = await get('/api/projects'); assert.ok(!p.list.some(x => x.job === a)); assert.equal(p.trash[0].job, a); await post(`/api/${a}/restore`); assert.ok((await get('/api/projects')).list.some(x => x.job === a)); await post(`/api/${a}/trash`); await post(`/api/${a}/purge`); assert.ok(!fs.existsSync(path.join(HOME, a))); });
await step('在对话里一句话：指定模型就由页面自己改', async () => { const f = path.join(tmp, '小王.docx'); fs.copyFileSync(path.join(HERE, 'fixture.docx'), f); const o = cli('open', f, '--with', 'claude'); const j = o.match(/任务号 (\S+)/)[1]; assert.match((await settled(j)).paras[3].s[0].n, /^目前/); assert.throws(() => execFileSync(process.execPath, [path.join(APP, 'trueink.mjs'), 'open', f, '--with', 'deepseek'], { env, encoding: 'utf8', stdio: 'pipe' }), /密钥/); });
await step('别的网站不能新建、不能改设置；坏文件说人话', async () => { for (const p of ['/api/projects', '/api/settings', `/api/projects`]) assert.equal((await fetch(url + p, { method: 'POST', headers: { origin: 'http://evil.example' }, body: '{}' })).status, 403); assert.match((await post('/api/projects', { name: 'x.xyz', data })).error, /只能改 Word/); assert.ok((await post('/api/projects', { name: 'x.docx', data: 'AAAA' })).error); assert.equal((await get('/api/projects')).list.filter(x => x.name === 'x.docx').length, 0); });
const conf = () => JSON.parse(fs.readFileSync(path.join(HOME, 'settings.json'), 'utf8'));
await step('没配置过：润色就用对话那个；页面上写着实际是哪个模型', async () => {
  const c = conf(); delete c.use; fs.writeFileSync(path.join(HOME, 'settings.json'), JSON.stringify(c)); cli();
  let g = await get('/api/settings'); assert.equal(g.use, 'same'); assert.equal(g.models[0].id, 'same'); assert.match(g.models[0].name, /对话.*Claude Code/); assert.equal(g.models[0].ready, true);
  assert.match((await settled(await make({ model: 'same' }))).by, /claude-opus-5-6/); assert.match((await settled(await make({ model: 'codex' }))).by, /gpt-6\.2-sol/); assert.match((await settled(await make({ model: 'custom' }))).by, /m-2/);
  const f = path.join(tmp, '小张.docx'); fs.copyFileSync(path.join(HERE, 'fixture.docx'), f); const o = cli('open', f, '--by', 'DeepSeek V4'), j = o.match(/任务号 (\S+)/)[1], s = await get('/api/' + j); assert.equal(s.by, 'DeepSeek V4'); assert.ok(!s.run); assert.match(o, /你来改/);
});
await step('换到 Codex 里对话，“和对话一样”跟着换', async () => { const e = { ...env, CODEX_THREAD_ID: 'x' }; delete e.CLAUDECODE; execFileSync(process.execPath, [path.join(APP, 'trueink.mjs')], { env: e }); assert.match((await get('/api/settings')).models[0].name, /Codex/); cli(); assert.match((await get('/api/settings')).models[0].name, /Claude Code/); });
await step('在 DeepSeek Harness 里对话：对话里的 AI 自己改；首页的“和对话一样”走 DeepSeek，没填密钥就让他填', async () => {
  const e = { ...env, DSH_SHELL: '1', DSH_SESSION_ID: 'session-1' }; delete e.CLAUDECODE; const f = path.join(tmp, '小陈.docx'); fs.copyFileSync(path.join(HERE, 'fixture.docx'), f);
  const o = execFileSync(process.execPath, [path.join(APP, 'trueink.mjs'), 'open', f, '--by', 'deepseek-v4-pro'], { env: e, encoding: 'utf8' }); assert.match(o, /你来改/); assert.equal((await get('/api/' + o.match(/任务号 (\S+)/)[1])).by, 'deepseek-v4-pro');
  let m = (await get('/api/settings')).models[0]; assert.match(m.name, /DeepSeek Harness/); assert.equal(m.ready, false); assert.match(m.why, /密钥/); assert.equal(m.via, 'deepseek'); assert.match((await post('/api/projects', { text: '本文分析路线。', model: 'same' })).error || (await get('/api/projects')).list[0].run?.error || '', /密钥/);
  const c = conf(); fs.writeFileSync(path.join(HOME, 'settings.json'), JSON.stringify({ ...c, deepseek: { key: 'sk-x' } })); m = (await get('/api/settings')).models[0]; assert.equal(m.ready, true); fs.writeFileSync(path.join(HOME, 'settings.json'), JSON.stringify(c)); cli();
});
await step('单独配了润色的 AI：对话里一打开，就由它来改；也能临时换回对话那个', async () => {
  await post('/api/settings', { use: 'custom' }); const f = path.join(tmp, '小李.docx'); fs.copyFileSync(path.join(HERE, 'fixture.docx'), f); const o = cli('open', f, '--by', 'DeepSeek V4'), j = o.match(/任务号 (\S+)/)[1]; assert.match(o, /不用你改/); const s = await settled(j); assert.match(s.paras[3].s[0].n, /^目前/); assert.match(s.by, /m-2/);
  const o2 = cli('open', f, '--with', 'same'); assert.match(o2, /你来改/); assert.ok(!(await get('/api/' + o2.match(/任务号 (\S+)/)[1])).run); await post('/api/settings', { use: 'same' });
});
await step('Claude 也能只填密钥：走它自己的接口，密钥只在本机', async () => {
  assert.match((await post('/api/settings', { id: 'anthropic', base: nbase, key: 'bad' })).error, /密钥/); const r = await post('/api/settings', { id: 'anthropic', base: nbase, key: 'sk-ant-good' }); assert.equal(r.model, 'claude-opus-5-6', r.error);
  const s = await settled(await make({ model: 'anthropic' })); assert.match(s.paras[3].s[0].n, /^目前/); assert.equal(s.by, 'claude-opus-5-6'); const c = nat.at(-1); assert.equal(c.url, '/v1/messages'); assert.ok(c.h['anthropic-version']); assert.ok(!('temperature' in c.d)); assert.ok(c.d.max_tokens >= 16000); assert.ok(!c.h.authorization);
  assert.ok(!JSON.stringify(await get('/api/settings')).includes('sk-ant-good')); setMode('refuse'); assert.match((await settled(await make({ model: 'anthropic' }))).run.error, /不肯/); setMode('ok');
});
await step('对话用的接口换成了别家，不会把那家的密钥发给 Anthropic', async () => { const { openModels } = await import('../models.mjs'); process.env.ANTHROPIC_API_KEY = 'sk-other'; process.env.ANTHROPIC_BASE_URL = 'https://api.deepseek.com/anthropic'; const h = path.join(tmp, 'h2'); assert.equal(openModels(h).ready('anthropic'), false); delete process.env.ANTHROPIC_BASE_URL; assert.equal(openModels(h).ready('anthropic'), true); delete process.env.ANTHROPIC_API_KEY; });
await step('页面上不提降 AI 率；要求里写了去 AI 腔，才按那套改', async () => {
  assert.ok(!/降 ?AI/.test(await (await fetch(url)).text())); for (const f of ['app.js', 'home.html']) assert.ok(!/降 ?AI ?率'|>降 ?AI/.test(fs.readFileSync(path.join(APP, 'web', f), 'utf8')), f);
  const ai = async req => (await get('/api/' + (await post('/api/projects', { text: '本文旨在分析助餐路线。', req, model: 'claude', some: true })).job)).ai; assert.equal(await ai('去掉 AI 腔'), true); assert.equal(await ai('AIGC 检测率不超过 20%'), true); assert.equal(await ai('不得用 AI 生成数据'), false); assert.equal(await ai(''), false);
});
await step('命令行 --ai：记在这一篇上，给 AI 看的句子也标好', async () => {
  const text = '本文旨在分析助餐路线。我们访谈了 12 位老人。'; const j = (await post('/api/projects', { text, req: '去掉 AI 腔', model: 'claude' })).job, s = await settled(j); assert.equal(s.ai, true);
  const f = path.join(tmp, 'x.txt'); fs.writeFileSync(f, text); const o = cli('open', f, '--ai'), k = o.match(/任务号 (\S+)/)[1], l = fs.readFileSync(path.join(HOME, k, 'sentences.txt'), 'utf8'); assert.match(l, /0-0\t.*【.*旨在.*】/); assert.ok(!/0-1\t.*【/.test(l)); assert.equal((await get('/api/' + k)).ai, true);
  const e = path.join(tmp, 'e.json'); fs.writeFileSync(e, JSON.stringify({ edits: [{ id: '0-0', to: '本文旨在比较助餐路线。' }, { id: '0-1', to: '此外，我们访谈了 12 位老人。' }] })); assert.match(cli('apply', k, e), /等用户定 0 处[^]*0-1：套话是 AI 加的：“此外”[^]*还有 1 句带着 AI 常用词[^]*0-0：旨在/); fs.writeFileSync(e, JSON.stringify({ edits: [{ id: '0-0', to: '本文分析助餐路线。' }] })); assert.ok(!/AI 常用词/.test(cli('apply', k, e)));
});
cli('stop'); api.close(); api.closeAllConnections?.(); native.close(); native.closeAllConnections?.();
await step('登记到 Codex 和 Claude Code，允许自动调用；数据可以换地方放', () => {
  const app = path.join(tmp, 'app'), h = path.join(tmp, 'user'), e = { ...env, HOME: h, USERPROFILE: h }; delete e.TRUEINK_HOME; fs.cpSync(APP, app, { recursive: true, filter: f => !/node_modules|\.git$/.test(f) }); fs.mkdirSync(h);
  const run = (f, ...x) => { const r = spawnSync(process.execPath, [path.join(app, f), ...x], { env: e, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  const d = path.join(tmp, '我的数据'); run('install.mjs', '--data', d); assert.match(fs.readFileSync(path.join(h, '.agents/skills/trueink-polish-paper/agents/openai.yaml'), 'utf8'), /allow_implicit_invocation: true/); assert.match(fs.readFileSync(path.join(h, '.claude/skills/trueink/SKILL.md'), 'utf8'), /程序文件夹/);
  run('trueink.mjs'); assert.ok(fs.existsSync(path.join(d, 'server.log'))); fs.mkdirSync(path.join(d, 'p-1')); fs.writeFileSync(path.join(d, 'p-1', 'state.json'), '{}');
  const d2 = path.join(tmp, '新的地方'), o = run('install.mjs', '--data', d2); assert.ok(fs.existsSync(path.join(d2, 'p-1', 'state.json')), '旧论文要跟着过去'); assert.ok(fs.existsSync(path.join(d, 'p-1', 'state.json')), '旧的不删'); assert.match(o, /我的数据/); assert.equal(run('trueink.mjs', 'where').trim(), d2); run('trueink.mjs', 'stop'); run('install.mjs', 'remove'); assert.ok(!fs.existsSync(path.join(h, '.agents/skills/trueink-polish-paper')));
});
await step('三个工具都登记上：DeepSeek Harness 和 Codex 共用一份；各自换过文件夹的也找得到；别人的同名技能不动', () => {
  const app = path.join(tmp, 'app3'), h = path.join(tmp, 'user3'), at = (...x) => path.join(h, ...x, 'skills', /^(\.claude|cc)$/.test(x[0]) ? 'trueink' : 'trueink-polish-paper', 'SKILL.md'); fs.cpSync(APP, app, { recursive: true, filter: f => !/node_modules|\.git$/.test(f) }); fs.mkdirSync(h);
  const run = (more, ...x) => { const e = { ...env, HOME: h, USERPROFILE: h, ...more }; delete e.TRUEINK_HOME; const r = spawnSync(process.execPath, [path.join(app, 'install.mjs'), ...x], { env: e, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  const o = run({}); for (const w of ['Claude Code', 'Codex', 'DeepSeek Harness']) assert.ok(o.includes(w), w); assert.ok(fs.existsSync(at('.agents'))); assert.ok(fs.existsSync(at('.claude'))); assert.ok(!fs.existsSync(at('.dsh')), '同一份就够，不重复装');
  const head = fs.readFileSync(at('.agents'), 'utf8').match(/^---\n([^]*?)\n---/)[1]; assert.ok(head.match(/^description: (.*)$/m)[1].length <= 500, 'DeepSeek Harness 只读说明的前 500 字'); assert.match(head, /^name: trueink-polish-paper$/m, '新版 Codex 只给 AI 看名字，名字里要写清是干什么的'); assert.match(fs.readFileSync(at('.claude'), 'utf8'), /^name: trueink$/m); assert.match(fs.readFileSync(path.join(path.dirname(at('.agents')), 'agents/openai.yaml'), 'utf8'), /\$trueink-polish-paper/);
  const old = path.join(h, '.agents/skills/trueink'); fs.mkdirSync(old); fs.writeFileSync(path.join(old, 'app-dir.txt'), app); run({}); assert.ok(!fs.existsSync(old), '以前用旧名字装的收掉');
  run({}, 'remove'); assert.ok(!fs.existsSync(at('.agents')) && !fs.existsSync(at('.claude')));
  const far = { CLAUDE_CONFIG_DIR: path.join(h, 'cc'), DSH_AGENTS_HOME: path.join(h, 'ag'), DSH_HOME: path.join(h, 'ds') }; run(far); assert.ok(fs.existsSync(at('cc'))); assert.ok(fs.existsSync(at('ds'))); assert.ok(fs.existsSync(at('.agents'))); run(far, 'remove'); assert.ok(!fs.existsSync(at('cc')) && !fs.existsSync(at('ds')));
  fs.mkdirSync(path.dirname(at('.claude')), { recursive: true }); fs.writeFileSync(at('.claude'), '别人的'); assert.match(run({}), /没有动/); assert.equal(fs.readFileSync(at('.claude'), 'utf8'), '别人的');
});
await step('第一次用先选数据放哪：没选就不开始，也不往电脑里写东西', async () => {
  const app = path.join(tmp, 'app2'), h = path.join(tmp, 'user2'), port = PORT + 600, pick = path.join(tmp, 'pick.cjs'), e = { ...env, HOME: h, USERPROFILE: h, TRUEINK_PORT: String(port), TRUEINK_PICK: pick }; delete e.TRUEINK_HOME; fs.cpSync(APP, app, { recursive: true, filter: f => !/node_modules|\.git$/.test(f) }); fs.mkdirSync(h);
  const run = (f, ...x) => spawnSync(process.execPath, [path.join(app, f), ...x], { env: e, encoding: 'utf8' }), u = `http://127.0.0.1:${port}/api/`, j = async (p, b) => (await fetch(u + p, b ? { method: 'POST', body: JSON.stringify(b) } : {})).json();
  assert.match(run('install.mjs').stdout, /先问用户一句/); const paper = path.join(tmp, 'p.txt'); fs.writeFileSync(paper, '本文分析路线。'); const o = run('trueink.mjs', 'open', paper); assert.notEqual(o.status, 0); assert.match(o.stderr, /先问用户一句[^]*--data/);
  try {
    assert.equal(run('trueink.mjs').status, 0); let s = await j('settings'); assert.equal(s.chosen, false); assert.equal(s.home, path.join(h, '.trueink')); assert.ok(!fs.existsSync(path.join(h, '.trueink')));
    assert.match((await j('place', { dir: 'abc' })).error, /完整的位置/); assert.match((await j('place', { dir: path.join(app, 'x') })).error, /程序文件夹/);
    const full = path.join(tmp, '有东西的'); fs.mkdirSync(full); fs.writeFileSync(path.join(full, 'a.txt'), ''); fs.writeFileSync(pick, `process.stdout.write(${JSON.stringify(full)})`); assert.equal((await j('pick', {})).dir, path.join(full, 'TrueInk')); fs.writeFileSync(pick, ''); assert.equal((await j('pick', {})).dir, '');
    const d = path.join(tmp, '选的地方'); assert.equal((await j('place', { dir: d })).to, d); s = await j('settings'); assert.equal(s.chosen, true); assert.equal(s.home, d); const k = (await j('projects', { text: '本文分析路线。', model: 'claude', some: true })).job; assert.ok(fs.existsSync(path.join(d, k, 'state.json')));
    const d2 = path.join(tmp, '再换一个'), r = await j('place', { dir: d2 }); assert.equal(r.moved, 1); assert.equal((await j('projects')).list[0].job, k); assert.equal(run('trueink.mjs', 'where').stdout.trim(), d2); assert.ok(!fs.existsSync(path.join(h, '.trueink')));
  } finally { run('trueink.mjs', 'stop'); }
});
fs.rmSync(tmp, { recursive: true, force: true }); console.log('工作台通过。'); process.exit(0);
