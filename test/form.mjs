// 正文放在表格格子里的模板：格子里的正文照样能改，数据表、短格子、签字栏不动。不开浏览器，不调用 AI。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openDocx, applyEdits } from '../docx.mjs';
import { form, table } from './make-form.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), buf = form(), doc = openDocx(buf), V = doc.view;
const step = (name, f) => { try { f(); console.log('✓ ' + name); } catch (e) { console.log(`✗ ${name}\n  ${e.message}`); process.exit(1); } };
const text = v => v.s.map(s => s.o).join(''), of = t => { const v = V.find(v => text(v).includes(t)); assert.ok(v, '没读到：' + t); return v; }, at = t => V.indexOf(of(t));
step('大格子里的段落和平常的正文一样断句，标题、参考文献、图表名也认得', () => {
  const v = of('现在食堂中午'); assert.equal(v.type, 'p'); assert.equal(v.s.length, 3); assert.equal(of('表示每分钟到达').type, 'p'); assert.equal(of('（1）高峰期').type, 'p');
  assert.equal(of('1 研究背景').type, 'head'); assert.equal(of('参考文献').type, 'head'); assert.equal(of('王某某').type, 'ref'); assert.equal(of('表 1 各窗口').type, 'note');
});
step('左边是名称、右边是正文的，右边能改，左边不动；参考文献只管它自己那一格', () => { for (const t of ['首先统计', '接着比较', '最后找一个']) assert.equal(of(t).type, 'p', t); for (const t of ['研究内容', '课题类型', '应用研究', '2026 年 3 月', '指导教师']) assert.equal(of(t).type, 'cell', t); });
step('签字栏、数据表（单独的、套在大格子里的）、并排比较的表，都不动', () => { for (const t of ['指导教师意见', '签字：', '窗口数量一直不变', '只考虑了一个食堂', '考虑了几个食堂', '固定窗口', '18']) assert.equal(of(t).type, 'cell', t); });
step('表格外面的照旧：题目、正文、图表名', () => { assert.equal(V[0].type, 'title'); assert.equal(of('现在这一段').type, 'p'); assert.equal(of('表 2').type, 'note'); assert.ok(!of('现在这一段').cell); });
step('只有数字和短语的表，一格都不会当成正文', () => { for (const t of [[['年份', '产量'], ['2024', '186']], [['时间', '安排'], ['3 月', '查资料，写开题报告。'], ['4 月', '收集数据。']], [['Item', 'Notes'], ['A', 'Fixed. No change.']]]) assert.ok(openDocx(table([1, 1], t)).view.every(v => v.type === 'cell'), JSON.stringify(t)); });
step('对齐、缩进照 Word 的来，样式里写的也算', () => { const al = t => { const v = of(t); return [v.al, !!v.ind]; }; assert.deepEqual(al('现在食堂中午'), ['left', true]); assert.deepEqual(al('文献综述'), ['left', false]); assert.deepEqual(al('课题类型'), ['center', false]); assert.deepEqual(al('签字：'), ['right', false]); assert.deepEqual(al('窗口数量一直不变'), ['center', false], '表格样式里写的居中'); });
step('合并的格子、套在里面的表，位置都认得', () => {
  const c = t => of(t).cell, big = c('现在食堂中午'); assert.equal(big.col, 0); assert.equal(big.span, 4); assert.deepEqual([c('首先统计').col, c('首先统计').span], [1, 3]); assert.equal(c('指导教师').col, 2); const n = c('18'); assert.notEqual(n.id, big.id); assert.deepEqual([n.up.id, n.up.row, n.up.col], [big.id, big.row, big.col]); assert.equal(V[at('最后找一个') - 1].cell.vm, 1); assert.deepEqual(c('首先统计').w.map(Math.round), [33, 17, 33]);
});
step('格子里的每一句都改：改对了，别的格子一个字节没动', () => {
  const L = V.flatMap(v => v.type === 'p' ? v.s : []), out = applyEdits(doc, L.map(s => ({ id: s.id, to: s.o.replace(/^./, '改') }))), back = openDocx(out.buffer); assert.equal(out.refused.length, 0); assert.ok(L.length >= 11, `只有 ${L.length} 句`);
  V.forEach((v, i) => { assert.equal(back.view[i].type, v.type); if (v.type === 'p') assert.ok(back.view[i].s.every(s => s.o[0] === '改')); else assert.equal(out.xml.slice(back.paras[i].start, back.paras[i].end), doc.xml.slice(doc.paras[i].start, doc.paras[i].end)); });
});
step('排版关全过', () => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'trueink-form-')), '模板.docx'); fs.writeFileSync(f, buf); assert.match(execFileSync(process.execPath, [path.join(HERE, 'gates.mjs'), f], { encoding: 'utf8' }), /全部通过/); fs.rmSync(path.dirname(f), { recursive: true }); });
console.log('格子里的正文通过。');
