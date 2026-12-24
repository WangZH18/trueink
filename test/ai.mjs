// 降 AI 率：哪些句子像 AI 写的，提示词有没有把话说清楚。不调用 AI，也不测分数。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { polish } from '../polish.mjs';
import { readFileSync } from 'node:fs';
const { scan, judge } = createRequire(import.meta.url)('../web/check.js');
const step = async (name, f) => { try { await f(); console.log('✓ ' + name); } catch (e) { console.log(`✗ ${name}\n  ${e.message}`); process.exit(1); } };
const para = (...l) => ({ type: 'p', things: [{ kind: '引用', label: '[1]' }, { kind: '公式' }], s: l.map(o => ({ o, n: o })) }), of = (...l) => { const m = scan([para(...l)]); return l.map((_, i) => (m.get('0-' + i) || []).join('、')); };

await step('像 AI 写的句子能指出来，并说清是哪种', () => {
  for (const [t, why] of [
    ['综上所述，该方法效果较好。', /常用词：综上所述/], ['此外，本文还探讨了成本。', /常用词：此外、本文还/], ['结果揭示了老人的潜在需求。', /揭示了/], ['本文旨在分析配送路线。', /旨在/], ['研究结果为养老服务提供了理论依据和实践指导。', /提供了理论依据/], ['该方法显著提升了准时率。', /显著提升/],
    ['本研究具有重要的理论意义和实践价值。', /空话/], ['相关研究表明，助餐能改善老人的营养状况。', /出处/], ['平台赋能社区治理。', /赋能/], ['Moreover, it is worth noting that the method plays a crucial role in delivery.', /空话/], ['The framework underscores the intricate interplay of factors.', /underscores、intricate、interplay/],
  ]) assert.match(of(t)[0], why, t);
});
await step('单个很正常的词，一句里凑齐两个才算', () => { assert.equal(of('该策略用于冬季。')[0], ''); assert.equal(of('配送效率有所提升。')[0], ''); assert.match(of('该策略有助于优化路线。')[0], /策略|有助于|优化/); });
await step('一段里“首先、其次、最后”各占一句，也算', () => { const r = of('首先，我们发放问卷。', '其次，整理数据。', '最后，做回归。'); assert.ok(r.every(x => /排着说/.test(x))); assert.equal(of('首先，把米淘净。')[0], ''); });
await step('人正常写的不冤枉', () => {
  for (const t of ['我们访谈了 12 位老人，最短 40 分钟，最长近三小时。', '车辆容量为 80 份，由食堂提供。', '样品在 4℃ 下保存 24 h。', '因此本文只比较前三种方案。', '本研究表明，绕路主要发生在午高峰。', '已有研究表明助餐能改善营养⟦1⟧。', '研究表明该参数影响较小（Zhang, 2021）。', '其意义在于省时间。', 'We interviewed 12 residents in March.', '这个结果不能推广到别的城市。', '近年来，社区食堂越来越多。', '随着老年人口的增加，助餐需求上升。', '由此可见，绕路是主要原因。', '首先称重，其次加水，最后搅拌。'])
    assert.equal(of(t)[0], '', t);
});
await step('AI 塞进口语、网络词，也拦下来问', () => { assert.match(judge('该问题较难求解。', '说白了，这个问题搞不定。').notes.join(), /口语/); assert.ok(!/口语/.test(judge('说到底，这是成本问题。', '说到底，这是成本的问题。').notes.join())); });

const run = async (more, list = ['本文旨在分析助餐路线。', '我们访谈了 12 位老人。']) => { const got = [], s = { ai: true, rules: [], paras: [para(...list)], run: { todo: list.map((_, i) => '0-' + i), read: true }, ...more }; await polish({ load: () => s, save: f => f(s), put: () => {}, req: '', signal: new AbortController().signal, ask: async (_, p) => { got.push(p); return '{"edits":[]}'; } }); return got.join('\n'); };
await step('降 AI 率时，每句后面写着它哪里像 AI；没毛病的写明别动', async () => {
  const p = await run(); assert.match(p, /0-0\t.*【[^】]*旨在[^】]*】/); assert.match(p, /旨在：.*为了/); assert.ok(!/有望：/.test(p), '没碰到的词不用讲怎么改'); assert.match(p, /不要新加[^\n]*此外[^\n]*揭示了/); assert.ok(!/0-1\t.*【/.test(p)); assert.match(p, /没有【】的/); assert.match(p, /不要只换同义词/); assert.match(p, /［此处补/); assert.match(p, /不编/); assert.match(p, /口语/);
});
await step('术语不许动；句首单吊着的“此外，”接进句子；这两条技能说明里也有', async () => { const p = await run(), skill = readFileSync(new URL('../SKILL.md', import.meta.url), 'utf8'); for (const t of [p, skill]) { assert.match(t, /专有名词[^\n]*一个字不改/); assert.match(t, /单吊着/); } });
await step('你自己点出来的句子，按检测标红处理', async () => { const p = await run({ run: { todo: ['0-1'], read: true, red: true } }); assert.match(p, /0-1\t.*【[^】]*标红[^】]*】/); });
const twice = async (first, second) => { const seen = [], got = [], s = { ai: true, rules: [], paras: [para('本文旨在分析助餐路线。', '结果较好。')], run: { todo: ['0-0', '0-1'], read: true } }; await polish({ load: () => s, save: f => f(s), put: r => got.push(r), req: '', signal: new AbortController().signal, ask: async (_, p) => { seen.push(p); return JSON.stringify({ edits: seen.length === 1 ? first : second }); } }); return [seen, got[0].edits]; };
await step('改完自己再查一遍：还有这些词，就只拿那几句再改一次', async () => {
  const [seen, e] = await twice([{ id: '0-0', to: '本文深入分析助餐路线。', why: '直说' }, { id: '0-1', to: '结果好。', why: '短' }], [{ id: '0-0', to: '本文分析助餐路线。' }]);
  assert.equal(seen.length, 2); assert.match(seen[1], /0-0\t本文深入分析助餐路线。\t【[^】]*深入分析/); assert.ok(!/0-1\t/.test(seen[1])); assert.deepEqual(e.map(x => x.to), ['本文分析助餐路线。', '结果好。']); assert.equal(e[0].why, '直说');
  const [one] = await twice([{ id: '0-0', to: '本文分析助餐路线。' }], []); assert.equal(one.length, 1, '干净的就不再问');
  const [two, keep] = await twice([{ id: '0-0', to: '本文深入分析助餐路线。' }], [{ id: '0-0', to: '本文进一步分析、深入探讨助餐路线。' }, { id: '0-1', to: '乱改' }]); assert.equal(two.length, 2); assert.deepEqual(keep.map(x => x.to), ['本文深入分析助餐路线。'], '越改越像就不要');
});
await step('AI 自己加进来的这些词，拦下来问；原文就有的不算', () => { assert.match(judge('路线变短。', '此外，路线变短。').notes.join(), /套话是 AI 加的：“此外”/); assert.ok(!/套话/.test(judge('此外，路线变短了。', '此外，路线变短。').notes.join())); });
await step('平常润色，提示词里没有这一套', async () => { const p = await run({ ai: false }); assert.ok(!/【/.test(p)); assert.ok(!/AI 率/.test(p)); });
console.log('降 AI 率通过。');
