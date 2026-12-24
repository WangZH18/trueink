// 要求对没对上：分三类，没满足的说清是哪几句，查不了的说清要核对什么。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { verdict } = createRequire(import.meta.url)('../web/check.js');
const step = (name, f) => { try { f(); console.log('✓ ' + name); } catch (e) { console.log(`✗ ${name}\n  ${e.message}`); process.exit(1); } };
const P = (type, ...l) => ({ type, s: l.map(t => ({ o: t, n: t })) });
const paper = [P('title', '社区食堂错峰用餐研究'), P('p', '样本来自城东[1]。', '我们去了两个食堂。'), P('p', '此外，结果揭示了错峰的潜在作用。'), P('ref', '[1] 编的一条.'), P('ref', '[2] 编的另一条.')];
const of = (r, paras = paper, o) => verdict(r, paras, o);

step('题目：超了几个字说清楚，没认出题目就让人自己看', () => {
  assert.equal(of({ kind: 'title', text: '题目不超过 25 个字', max: 25 }).at, 'ok'); const r = of({ kind: 'title', text: '题目不超过 8 个字', max: 8 }); assert.equal(r.at, 'no'); assert.match(r.note, /现在 10 个字，多了 2 个/); assert.deepEqual(r.list, ['p0']);
  const x = of({ kind: 'title', text: '题目不超过 8 个字', max: 8 }, paper.slice(1)); assert.equal(x.at, 'look'); assert.match(x.note, /题目/);
});
step('第一人称：是哪几句；改掉就算满足', () => {
  const r = of({ kind: 'person', text: '不用第一人称' }); assert.equal(r.at, 'no'); assert.deepEqual(r.list, ['1-1']);
  const p = structuredClone(paper); p[1].s[1].n = '研究走访了两个食堂。'; assert.equal(of({ kind: 'person', text: '不用第一人称' }, p).at, 'ok');
});
step('引用：对不上的指出来；没有编号的不能当成对上了', () => {
  const r = of({ kind: 'cite', text: '引用对应' }); assert.equal(r.at, 'no'); assert.match(r.note, /\[2\]/); assert.deepEqual(r.list, ['p4']);
  assert.equal(of({ kind: 'cite', text: '引用对应' }, paper.slice(0, 1).concat(P('p', '张某（2022）研究过。'))).at, 'look');
});
step('格式：说清到 Word 里看哪几样', () => {
  const r = of({ kind: 'format', text: '宋体小四，1.5 倍行距' }); assert.equal(r.at, 'look'); assert.match(r.note, /Word/); for (const w of ['字体', '字号', '行距']) assert.ok(r.note.includes(w), w); assert.ok(!r.note.includes('页边距'));
  assert.match(of({ kind: 'format', text: '页边距上下 2.5 厘米' }).note, /页边距/); assert.equal(of({ kind: 'format', text: '宋体' }, paper, { auto: true }).at, 'ok');
});
step('AI 率：这里查不了，不管改没改都不说没满足，也不说已满足，只提醒去学校的平台查', () => {
  const r = of({ kind: 'aigc', text: 'AIGC 检测率不超过 20%' }); assert.equal(r.at, 'look'); assert.match(r.note, /学校/); assert.deepEqual(r.list, ['2-0']);
  const p = structuredClone(paper); p[2].s[0].n = '错峰缩短了排队时间。'; const x = of({ kind: 'aigc', text: 'AIGC 检测率不超过 20%' }, p); assert.equal(x.at, 'look'); assert.match(x.note, /学校/); assert.deepEqual(x.done, ['2-0']); assert.deepEqual(x.list, []);
  assert.equal(of({ kind: 'aigc', text: '降 AI 率' }, p).at, 'look');
});
step('查不了的：AI 写了要核对什么就用它的，没写也有一句', () => { assert.equal(of({ kind: 'other', text: '不少于 8000 字', look: '在 Word 里看字数' }).note, '在 Word 里看字数'); assert.ok(of({ kind: 'other', text: '不少于 8000 字' }).note); });
step('用户说核对过了，就算满足，看得出是用户说的', () => { const r = of({ kind: 'format', text: '宋体' }, paper, { seen: ['宋体'] }); assert.equal(r.at, 'ok'); assert.equal(r.mine, true); });
step('技能说明和提示词都让 AI 写清要核对什么', () => { for (const f of ['../SKILL.md', '../polish.mjs']) assert.match(readFileSync(new URL(f, import.meta.url), 'utf8'), /look/, f); });
console.log('要求通过。');
