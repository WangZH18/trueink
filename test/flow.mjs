// 走一遍整个流程：打开 → 放进改动 → 用户选 → 存成 Word。不开浏览器，不调用 AI。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openDocx, readZip, unpack } from '../docx.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trueink-')), PORT = 4300 + process.pid % 500;
const env = { ...process.env, TRUEINK_HOME: path.join(tmp, 'home'), TRUEINK_PORT: String(PORT), TRUEINK_NO_BROWSER: '1' };
const cli = (...a) => execFileSync(process.execPath, [path.join(HERE, '..', 'trueink.mjs'), ...a], { env, encoding: 'utf8' });
const paper = path.join(tmp, '我的 开题报告.docx'), req = path.join(tmp, '要求.txt'), J = path.join(tmp, 'e.json');
fs.copyFileSync(path.join(HERE, 'fixture.docx'), paper); fs.writeFileSync(req, '不用第一人称');
const step = async (name, f) => { try { await f(); console.log('✓ ' + name); } catch (e) { console.log(`✗ ${name}\n  ${e.message}`); try { cli('stop'); } catch {} process.exit(1); } };
let job; const url = `http://127.0.0.1:${PORT}`, post = (p, b) => fetch(url + p, { method: 'POST', body: b });
await step('打开论文，拿到编号的句子', () => { const o = cli('open', paper, '--req', req); job = o.match(/任务号 (\S+)/)[1]; const s = fs.readFileSync(path.join(env.TRUEINK_HOME, job, 'sentences.txt'), 'utf8'); assert.match(s, /3-1\t.*⟦1⟧=引用:\[1\]/); assert.match(s, /17-0\t.*⟦1⟧=公式:x_ij/); });
await step('改动进来：好的直接改，改了意思的转成提问，丢了公式的退回', () => {
  fs.writeFileSync(J, JSON.stringify({ rules: [{ text: '不用第一人称', kind: 'person' }], edits: [
    { id: '3-0', to: '老年人口不断增加，许多老人自己做饭不便，社区因此开始提供助餐配送。', why: '书面语' },
    { id: '3-1', to: '本研究调查了本市 5 个社区食堂，发现每日配送份数不固定⟦1⟧，结果见表 1。' },
    { id: '17-0', to: '本研究表示车辆是否从 i 开到 j，并用启发式算法求解。' }, { id: '5-0', to: '改表格' } ],
    asks: [{ id: '19-0', q: '80 份是怎么来的？', options: [{ label: '食堂给的', to: '车辆容量为 80 份⟦1⟧，由食堂提供。' }] }] }));
  const o = cli('apply', job, J); assert.match(o, /直接改好 1 句，等用户定 2 处/); assert.match(o, /17-0：占位符/); assert.match(o, /5-0：/);
});
await step('别的网站连不上本机服务', async () => { assert.equal((await fetch(`${url}/api/${job}`, { headers: { origin: 'http://evil.example' } })).status, 403); assert.equal((await fetch(`${url}/api/..%2f..`)).status, 400); });
await step('用户在页面里选，AI 之后再改也不会盖掉', async () => {
  const s = await (await fetch(`${url}/api/${job}`)).json(); await post(`/api/${job}/state`, JSON.stringify({ rev: s.rev, list: [{ id: '19-0', n: s.paras[19].s[0].ask.options[0].to, own: true }] }));
  fs.writeFileSync(J, JSON.stringify({ edits: [{ id: '19-0', to: '盖掉⟦1⟧。' }] })); cli('apply', job, J); assert.equal((await (await fetch(`${url}/api/${job}`)).json()).paras[19].s[0].n, '车辆容量为 80 份⟦1⟧，由食堂提供。');
});
await step('存成新的 Word，原文件不动，再存一次也不覆盖', async () => {
  const before = fs.readFileSync(paper), r = await (await post(`/api/${job}/export`)).json(); assert.equal(r.done, 2); assert.equal(path.basename(r.file), '我的 开题报告_润色.docx');
  const v = openDocx(fs.readFileSync(r.file)).view; assert.match(v[3].s[0].o, /^老年人口/); assert.match(v[3].s[1].o, /3 个社区食堂/); assert.equal(v[19].s[0].o, '车辆容量为 80 份⟦1⟧，由食堂提供。');
  assert.ok(before.equals(fs.readFileSync(paper))); assert.match((await (await post(`/api/${job}/export`)).json()).file, /_润色2\.docx$/);
  if (process.env.KEEP_OUT) fs.copyFileSync(r.file, process.env.KEEP_OUT);
});
await step('修改记录：AI 改的、你选的都在，一条不少', () => { const f = cli('log', job).match(/存到 (.*)/)[1], x = readZip(fs.readFileSync(f)), t = unpack(x.find(e => e.name === 'xl/worksheets/sheet1.xml')).toString('utf8'), row = [...t.matchAll(/<row [\s\S]*?<\/row>/g)].map(r => [...r[0].matchAll(/<t [^>]*>([^<]*)<\/t>/g)].map(c => c[1]));
  assert.match(f, /_修改记录\.xlsx$/); assert.equal(row.length, 3); assert.equal(row[1][1], 'AI 改的'); assert.match(row[1][2], /^现在老年人/); assert.match(t, /由食堂提供。/);
  for (const r of row.slice(1)) assert.match(r[0], /^\d{4}-\d\d-\d\d \d\d:\d\d$/); assert.ok(+t.match(/<col min="1"[^>]*width="([\d.]+)"/)[1] >= 18, '时间那一列要放得下，不然 Excel 里全是 #'); });
cli('stop'); fs.rmSync(tmp, { recursive: true, force: true }); console.log('流程通过。');
