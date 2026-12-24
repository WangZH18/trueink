// 降 AI 率：哪些句子像 AI 写的，提示词有没有把话说清楚。不调用 AI，也不测分数。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { askCheck, askPart, askWish, polish } from '../polish.mjs';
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
await step('“一定的联系”是某种程度，不算加重语气；“一定有关系”照样拦', () => {
  const note = (a, b) => judge(a, b).notes.join();
  assert.equal(note('我发现这俩有关系。', '研究发现两者之间存在一定的联系。'), '');
  for (const t of ['两者有一定关系。', '两者在一定程度上有关系。', '两者在一定条件下有关系。', '两者有关系，也有一定差异。', '两者有关系，也有一定影响。']) assert.ok(!/加重/.test(note('两者有关系。', t)), t);
  assert.ok(!/“一定”/.test(note('该方法有效。', '该方法不一定有效。')), '不一定不是一定');
  for (const t of ['两者一定有关系。', '两者一定存在联系。', '两者之间的关系是一定的。', '两者现在一定有关系。', '两者有关系，有一定会被发现的规律。']) assert.match(note('两者有关系。', t), /加重了：AI 加了“一定”/, t);
  assert.match(note('温度影响产量。', '温度一定影响产量。'), /加重了/);
  assert.match(note('两者有一定的关系。', '两者一定有关系。'), /加重了/); assert.match(note('两者一定有关系。', '两者有一定的关系。'), /减弱了/);
  assert.match(note('两者存在一定的联系。', '两者存在联系。'), /限制漏了：你写的“一定”没了/);
});
await step('AI 自己加进来的这些词，拦下来问；原文就有的不算', () => { assert.match(judge('路线变短。', '此外，路线变短。').notes.join(), /套话是 AI 加的：“此外”/); assert.ok(!/套话/.test(judge('此外，路线变短了。', '此外，路线变短。').notes.join())); });
await step('平常润色，提示词里没有这一套', async () => { const p = await run({ ai: false }); assert.ok(!/【/.test(p)); assert.ok(!/AI 率/.test(p)); });
/* ---------- 问一句、改一句、改一段 ---------- */
const paper = () => ({ rules: [], paras: [{ type: 'title', things: [], s: [{ o: '助餐路线研究', n: '助餐路线研究' }] }, para('开头第一句。', '前面写了 3 个食堂。'), para('隔得很远的一句。', '上一句。', '数据来自 4 个食堂⟦1⟧。', '下一句。'), para('再后面一段。', '最后一句。'), { type: 'ref', things: [], s: [{ o: '[1] 李某某. 综述.', n: '[1] 李某某. 综述.' }] }] });
const talk = async (text, f = () => {}) => { const s = paper(); f(s.paras[2].s[2]); let p = ''; await askWish(async (_, x) => { p = x; return '{"say":"好","to":""}'; }, s, '2-2', text, '不用第一人称', new AbortController().signal); return p; };
await step('只说怎么改：发出去的只有这句和前后几句，不发全文', async () => { const p = await talk('再短一点'); assert.match(p, /数据来自 4 个食堂⟦1⟧。/); assert.match(p, /上一句。/); assert.match(p, /下一句。/); assert.ok(!/开头第一句|最后一句|李某某/.test(p)); });
await step('只问为什么这么改：看这句和前后几句就够；三万字的论文要核对，中间一段也看得到', async () => {
  assert.ok(!/开头第一句|李某某/.test(await talk('为什么这么改？'))); let p; const long = { ...paper(), paras: [...paper().paras, ...Array.from({ length: 300 }, (_, i) => ({ type: 'p', things: [], s: [{ o: `第 ${i} 段。${'这里是很长的正文'.repeat(12)}。`, n: `第 ${i} 段。${'这里是很长的正文'.repeat(12)}。` }] }))] };
  await askWish(async (sys, q) => { p = q; return '{"say":"对得上","to":""}'; }, long, '2-2', '帮我核对一下前后数字', '', new AbortController().signal); assert.ok(p.length > 30000); assert.match(p, /第 150 段/);
  const part = async text => { let p = ''; await askPart({ s: long, ids: ['2-1', '2-2'], text, req: '', ask: async (sys, q) => { p = q; return '{"say":"","edits":[]}'; }, signal: new AbortController().signal, put: () => {} }); return p; };
  assert.ok(!/第 9 段/.test(await part('短一点')), '只说怎么改，就不发全文'); assert.match(await part('和前面重复吗'), /第 150 段/);
});
await step('提问、要核对：给全文、参考文献和要求；引用写成人看得懂的样子', async () => { for (const q of ['前后数字一致吗？', '帮我核对引用']) { const p = await talk(q); assert.match(p, /3 个食堂/); assert.match(p, /李某某/); assert.match(p, /不用第一人称/); assert.match(p, /数据来自 4 个食堂\[1\]。/); } });
await step('查不了的直说查不了，不编；只有作者知道的不替他定', async () => { const p = await talk('真的没人研究过吗？'); assert.match(p, /没有联网/); assert.match(p, /查不了/); assert.match(p, /不编/); assert.match(p, /不替他定/); });
await step('知道刚才改了什么、为什么、问过什么', async () => { const p = await talk('为什么这么改？', x => Object.assign(x, { n: '数据取自 4 个食堂⟦1⟧。', why: '书面语', ask: { q: '3 个还是 4 个？', why: '前后不一', options: [{ label: '3 个', to: '数据来自 3 个食堂⟦1⟧。' }] }, talk: [{ q: '哪里不好？', a: '太口语。' }] })); for (const t of [/原句：数据来自/, /现在：数据取自/, /书面语/, /3 个还是 4 个？/, /哪里不好？/, /太口语。/]) assert.match(p, t); });
await step('改一句、改一段，也不新加 AI 爱用的词', async () => { assert.match(await talk('再短一点'), /不要新加[^\n]*此外/); let p = ''; await askPart({ s: paper(), ids: ['2-0', '2-2'], text: '短一点', req: '', ask: async (_, x) => { p = x; return '{"edits":[]}'; }, signal: new AbortController().signal, put: () => {} }); assert.match(p, /不要新加[^\n]*此外/); assert.match(p, /不合并句子，不调换顺序/); assert.match(p, /<句子>\n2-0\t[^\n]*\n2-2\t[^\n]*\n<\/句子>/); });
await step('核对一条要求：字数、参考文献几条由程序数好给它，看不到的让它直说', async () => { let p = ''; const say = await askCheck(async (_, x) => { p = x; return '{"say":" 够了 "}'; }, paper(), { text: '参考文献不少于 3 篇', look: '数一数' }, new AbortController().signal); assert.equal(say, '够了'); assert.match(p, /参考文献 1 条/); assert.match(p, /正文约 \d+ 字/); assert.match(p, /李某某/); assert.match(p, /字体[^\n]*看不到|看不到[^\n]*字体/); });
console.log('降 AI 率通过。');
