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
    ['近年来，随着人工智能技术的不断发展，智慧养老受到了广泛关注。', /套话/], ['综上所述，该方法效果较好。', /套话/], ['本研究具有重要的理论意义和实践价值。', /空话/], ['该模型在养老服务中发挥着至关重要的作用。', /空话/],
    ['相关研究表明，助餐能改善老人的营养状况。', /出处/], ['平台赋能社区治理，助力养老服务高质量发展。', /大词/], ['首先，老人语言不通；其次，缺少朋友；最后，很少参加活动。', /排着说/], ['该做法提高了效率，从而降低了成本，进而促进了行业发展。', /连着推/],
    ['Moreover, it is worth noting that the method plays a crucial role in delivery.', /套话/], ['The framework underscores the intricate interplay of factors.', /大词/],
  ]) assert.match(of(t)[0], why, t);
});
await step('一段里“首先、其次、最后”各占一句，也算', () => { const r = of('首先，我们发放问卷。', '其次，整理数据。', '最后，做回归。'); assert.ok(r.every(x => /排着说/.test(x))); assert.equal(of('首先，把米淘净。')[0], ''); });
await step('人正常写的不冤枉', () => {
  for (const t of ['我们访谈了 12 位老人，最短 40 分钟，最长近三小时。', '车辆容量为 80 份，由食堂提供。', '样品在 4℃ 下保存 24 h。', '因此本文只比较前三种方案。', '本研究表明，绕路主要发生在午高峰。', '已有研究表明助餐能改善营养⟦1⟧。', '研究表明该参数影响较小（Zhang, 2021）。', '其意义在于省时间。', 'We interviewed 12 residents in March.', '这个结果不能推广到别的城市。'])
    assert.equal(of(t)[0], '', t);
});
await step('AI 塞进口语、网络词，也拦下来问', () => { assert.match(judge('该问题较难求解。', '说白了，这个问题搞不定。').notes.join(), /口语/); assert.ok(!/口语/.test(judge('说到底，这是成本问题。', '说到底，这是成本的问题。').notes.join())); });

const run = async (more, list = ['近年来，随着技术的不断发展，助餐受到了广泛关注。', '我们访谈了 12 位老人。']) => { const got = [], s = { ai: true, rules: [], paras: [para(...list)], run: { todo: list.map((_, i) => '0-' + i), read: true }, ...more }; await polish({ load: () => s, save: f => f(s), put: () => {}, req: '', signal: new AbortController().signal, ask: async (_, p) => { got.push(p); return '{"edits":[]}'; } }); return got.join('\n'); };
await step('降 AI 率时，每句后面写着它哪里像 AI；没毛病的写明别动', async () => {
  const p = await run(); assert.match(p, /0-0\t.*【[^】]*套话[^】]*】/); assert.ok(!/0-1\t.*【/.test(p)); assert.match(p, /没有【】的/); assert.match(p, /不要只换同义词/); assert.match(p, /［此处补/); assert.match(p, /不编/); assert.match(p, /口语/);
});
await step('术语不许动；句首单吊着的“此外，”接进句子；这两条技能说明里也有', async () => { const p = await run(), skill = readFileSync(new URL('../SKILL.md', import.meta.url), 'utf8'); for (const t of [p, skill]) { assert.match(t, /专有名词[^\n]*一个字不改/); assert.match(t, /单吊着/); } });
await step('你自己点出来的句子，按检测标红处理', async () => { const p = await run({ run: { todo: ['0-1'], read: true, red: true } }); assert.match(p, /0-1\t.*【[^】]*标红[^】]*】/); });
await step('平常润色，提示词里没有这一套', async () => { const p = await run({ ai: false }); assert.ok(!/【/.test(p)); assert.ok(!/AI 率/.test(p)); });
console.log('降 AI 率通过。');
