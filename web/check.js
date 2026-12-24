// TrueInk：把两段文字按句对上，再按规则找出“意思可能变了”的地方。不调用任何 AI。
const WORDS = {
  hedge: ['不一定', '有望', '潜在的', '可能', '或许', '也许', '似乎', '大概', '往往', '倾向于', '有待', '还需要', '尚需', '初步', 'may', 'might', 'could', 'possibly', 'perhaps', 'likely', 'suggest', 'suggests', 'appears', 'seems', 'preliminary'],
  strong: ['显著', '证明', '必然', '一定', '完全', '总是', '极大', '充分', '已得到验证', '毫无疑问', '尤为', 'prove', 'proves', 'proven', 'significantly', 'always', 'clearly', 'completely', 'undoubtedly', 'demonstrates'],
  limit: ['只', '仅', '部分', '约', '大约', '除非', '至少', '至多', '不超过', 'only', 'about', 'roughly', 'approximately', 'some', 'unless', 'except', 'at least', 'at most'],
  not: ['没有', '不能', '不会', '无法', '未能', '并非', '不是', '不', '未', '无', 'not', 'no', 'never', 'cannot', 'without'],
  cause: ['导致', '使得', '从而', '提高', '提升', '促进', '降低', '造成', '引起', 'cause', 'causes', 'reduce', 'increase', 'improve', 'caused', 'leads to', 'results in', 'improves', 'increases', 'reduces'],
  so: ['因此', '因而', '所以', '于是', 'therefore', 'thus', 'hence', 'so'],
  turn: ['但是', '但', '然而', '尽管', '虽然', '不过', 'however', 'but', 'although', 'though', 'despite'],
};
const LEX = typeof module !== 'undefined' ? require('./aiwords.js') : { AIWORDS, PAIR, EN };
// AI 爱加的套话：原文没有、改完却冒出来的，也要问一声
const CLICHE = ['值得注意的是', '综上所述', '总而言之', '由此可见', '众所周知', '不可忽视', '至关重要', '具有重要意义', '具有重要的现实意义', '具有重要的理论意义', '具有一定的参考价值', '提供了有力支撑', '提供了新思路', '提供了新的思路', '深入探讨', '全面分析', '日益凸显', '日益重要', '赋能', 'it is worth noting', 'plays a crucial role', 'delve into'];
// 告诉模型别往里加的
const AVOID = ['综上所述', '具体而言', '值得注意的是', '此外', '旨在', '深入', '进一步', '揭示了', '强调了', '展示了', '评估了', '显著提升', '潜在的', '有望', '以期', '提供了……依据、支持、思路', '具有重要意义', '不仅……还', '为未来……', '一系列', '赋能', '助力', '优异'];
// AI 改着改着冒出来的口语，论文里不该有
const SPOKEN = ['说白了', '说实话', '老实说', '坦白讲', '讲真', '说到底', '怎么说呢', '搞定', '搞不定', '搞不好', '踩坑', '翻车', '离谱', '拉满', '压根', '十有八九', '这事儿'];
const SKIP = ['不仅', '不但', '不断', '不同', '无论', '未来', '不过', '不少', '不错', '不只', '节约', '条约', '约束', '约定', '只要', '只有', '合约', '预约', '第一定', 'no.'];

// 换个同义词不算改了意思
const SAME = [['只', '仅', 'only'], ['约', '大约', 'about', 'roughly', 'approximately'], ['可能', '有望', '潜在的', '或许', '也许', '大概', 'may', 'might', 'could', 'possibly', 'perhaps'], ['还需要', '尚需', '有待'], ['suggest', 'suggests'], ['appears', 'seems'], ['reduce', 'reduces'], ['increase', 'increases'], ['improve', 'improves'], ['cause', 'causes', 'caused'], ['prove', 'proves', 'proven']];
const base = w => (SAME.find(g => g.includes(w)) || [w])[0];

function sentences(text) {
  // 缩写里的点（Fig. 3、et al.、e.g.）不是句号
  text = text.replace(/\b(Fig|Figs|Eq|Eqs|Sec|Tab|Ref|al|vs|cf|e\.g|i\.e|etc|Dr|No)\.(?=[\s,])/gi, '$1\u2024');
  return (text.match(/[^。！？!?；;\n.]+(?:\.(?=\S)[^。！？!?；;\n.]*)*[。！？!?；;.]*[”’"）)]*/g) || []).map(s => s.trim().replace(/\u2024/g, '.')).filter(s => /[\p{L}\p{N}]/u.test(s));
}
function tokens(s) { // 中文按相邻两字，英文按词
  const out = new Set(), t = s.toLowerCase();
  for (const w of t.match(/[a-z]{3,}|\d+(?:\.\d+)?/g) || []) out.add(w);
  for (const run of t.match(/[\u4e00-\u9fff]+/g) || []) { for (let i = 0; i < run.length - 1; i++) out.add(run.slice(i, i + 2)); }
  return out;
}
function alike(a, b) {
  let k = 0; for (const x of a) if (b.has(x)) k++;
  return a.size && b.size ? 0.5 * (2 * k / (a.size + b.size)) + 0.5 * k / Math.min(a.size, b.size) : 0;
}
function find(kind, text) {
  let t = text.toLowerCase(); for (const s of SKIP) if (!WORDS[kind].includes(s)) t = t.replaceAll(s, '\u0000'.repeat(s.length));
  const hit = [];
  for (const w of [...WORDS[kind]].sort((a, b) => b.length - a.length)) {
    const re = /[a-z]/.test(w) ? new RegExp(`\\b${w}\\b`, 'g') : new RegExp(w, 'g');
    t = t.replace(re, m => { hit.push(w); return '\u0000'.repeat(m.length); });
  }
  return hit;
}
const minus = (a, b) => { const r = [...b]; return a.filter(x => { const i = r.indexOf(x); if (i < 0) return true; r.splice(i, 1); return false; }); };
const uniq = a => [...new Set(a)], q = a => uniq(a).map(x => `“${x}”`).join('、');
const numbers = s => (cites(s).reduce((t, c) => t.replace(c, ''), s).match(/\d+(?:[.,]\d+)*\s*[%％]?/g) || []).map(x => x.replace(/\s/g, '').replace('％', '%').replace(/,(?=\d{3})/g, ''));
const cites = s => s.match(/\\(?:cite|ref|eqref|autoref)[a-z]*\*?(?:\[[^\]]*\])*\{[^}]*\}|\[[\d,\s–-]+\]|[（(][^（()）]*(?:19|20)\d{2}[a-z]?[)）]/g) || [];

function judge(a, b) {
  const notes = [], oldW = [], newW = [];
  const gap = (x, y) => { const left = y.map(base); return x.filter(w => { const i = left.indexOf(base(w)); if (i < 0) return true; left.splice(i, 1); return false; }); };
  const lost = k => gap(find(k, a), find(k, b)), added = k => gap(find(k, b), find(k, a));
  const n1 = minus(numbers(a), numbers(b)), n2 = minus(numbers(b), numbers(a));
  if (n1.length && n2.length) notes.push(`数字被改了：你写的是 ${n1.join('、')}，AI 写成了 ${n2.join('、')}，请改回`);
  else if (n1.length) notes.push(`数字漏了：你写的 ${n1.join('、')} 没了，请补上`);
  else if (n2.length) notes.push(`数字是 AI 加的：你没写过 ${n2.join('、')}，请核对`);
  oldW.push(...n1); newW.push(...n2);
  const h = lost('hedge'), s = added('strong');
  if (h.length || s.length) { notes.push('语气被加重了：' + [h.length && `你写的${q(h)}没了`, s.length && `AI 加了${q(s)}`, '请核对'].filter(Boolean).join('，')); oldW.push(...h); newW.push(...s); }
  else { const h2 = added('hedge'), s2 = lost('strong'); if (h2.length || s2.length) { notes.push('语气被减弱了：' + [s2.length && `你写的${q(s2)}没了`, h2.length && `AI 加了${q(h2)}`, '请核对'].filter(Boolean).join('，')); oldW.push(...s2); newW.push(...h2); } }
  const l = lost('limit'); if (l.length) { notes.push(`限制漏了：你写的${q(l)}没了，请核对`); oldW.push(...l); }
  const c = added('cause'); if (c.length && !find('cause', a).length) { notes.push(`因果是 AI 加的：你没说过${q(c)}，请核对`); newW.push(...c); }
  const had = new Set(aiWords(a).map(x => x[1])), z = [...CLICHE.filter(w => b.toLowerCase().includes(w) && !a.toLowerCase().includes(w)), ...aiWords(b).filter(([w, fix]) => !had.has(fix) && !a.includes(w) && !/^一句里/.test(fix)).map(x => x[0])].filter((w, i, all) => all.indexOf(w) === i && !all.some(v => v !== w && v.includes(w)));
  if (z.length) { notes.push(`套话是 AI 加的：${q(z)}，请核对`); newW.push(...z); }
  const sp = SPOKEN.filter(w => b.includes(w) && !a.includes(w)); if (sp.length) { notes.push(`口语是 AI 加的：${q(sp)}，请核对`); newW.push(...sp); }
  const x = find('not', a), y = find('not', b);
  if (x.length > y.length) { notes.push(`否定漏了：你写的${q(minus(x, y).length ? minus(x, y) : x)}没了，请核对`); oldW.push(...x); } else if (y.length > x.length) { notes.push(`否定是 AI 加的：多了${q(minus(y, x).length ? minus(y, x) : y)}，请核对`); newW.push(...y); }
  const t = lost('turn'), so = minus(find('so', b), find('so', a));
  if (t.length && !find('turn', b).length) { notes.push(so.length ? `转折被改成了因果：你写的${q(t)}没了，AI 加了${q(so)}，请核对` : `转折漏了：你写的${q(t)}没了，请核对`); oldW.push(...t); newW.push(...so); }
  const r = minus(cites(a), cites(b)); if (r.length) { notes.push(`引用漏了：你写的 ${r.join('、')} 没了，请补上`); oldW.push(...r); }
  return { notes, oldW, newW };
}

// 哪些句子像 AI 写的，为什么。只认写法，不是检测，也算不出分数。词表和怎么数出来的，见 aiwords.js
const EMPTY = /具有(?:着)?(?:十分|非常|极其)?(?:重要|重大|深远|显著|一定)的?[^，,。]{0,14}(?:意义|价值|作用|影响)|具有(?:广阔|广泛|良好)的?[^，,。]{0,8}前景|发挥(?:着|了)?[^，,。]{0,8}(?:重要|关键|核心|不可或缺|不可替代)[^，,。]{0,4}作用|取得了?[^，,。]{0,4}(?:显著|丰硕|长足)[^，,。]{0,4}(?:成效|成果|进展|进步)|深远影响|^(?:Moreover|Furthermore|Additionally|In conclusion|In summary|Overall),|it is (?:worth noting|important to note)|with the rapid (?:development|advancement)|play(?:s|ed)? an? (?:crucial|pivotal|vital|key|important|significant) role|(?:attracted|garnered|received) (?:significant|widespread|considerable|increasing|growing) attention|of (?:great|paramount) (?:importance|significance)/i;
const NOBODY = /(?<!本|该|此项?|我们的)(?:相关|大量|众多|诸多|已有|现有)?研究(?:均|都|已|普遍)?(?:表明|指出|发现|显示|证实|认为)|(?:学界|业界|专家|学者们?)(?:普遍)?(?:认为|指出)|据统计|(?:studies|research) (?:have |has )?(?:shown?|suggests?|indicates?|found)/i;
const ONE = LEX.AIWORDS.map(([re, fix]) => [new RegExp(re, 'g'), fix]), TWO = LEX.PAIR.map(re => new RegExp(re)), ENG = LEX.EN.map(re => new RegExp(re, 'gi'));
// 一句里的 AI 常用词：[[词, 怎么改]]
function aiWords(t) {
  t = t.trim(); const out = new Map(), add = (w, fix) => { w = w.replace(/^[，,]|[，,]$/g, ''); if (w && ![...out.keys()].some(x => x.includes(w))) out.set(w, fix); };
  for (const [re, fix] of ONE) for (const m of t.match(re) || []) add(m, fix); for (const re of ENG) for (const m of t.match(re) || []) add(m.toLowerCase(), '换成普通的词');
  const two = TWO.map(re => t.match(re)?.[0]).filter(Boolean); if (two.length > 1) for (const w of two) add(w.length > 8 ? '不仅……还' : w, '一句里堆在一起了，去掉用不着的'); return [...out];
}
const memo = new Map();
function tells(t, cited) {
  const key = (cited ? '1' : '0') + t; let r = memo.get(key); if (r) return r; const w = aiWords(t); r = []; if (w.length) r.push('AI 常用词：' + w.map(x => x[0]).join('、')); if (EMPTY.test(t)) r.push('空话');
  if (!cited && NOBODY.test(t) && !cites(t).length) r.push('没写出处'); memo.set(key, r); return r;
}
// 整篇过一遍：编号 → 像在哪。now 为真就看改完的句子
function scan(paras, now) {
  const out = new Map(); paras.forEach((p, a) => { if (p.type !== 'p') return;
    const l = p.s.map(s => now ? s.n : s.o), steps = l.map((t, b) => /^(?:首先|其次|再次|最后|第[一二三四]|First(?:ly)?|Second(?:ly)?|Finally)[，,]/.test(t) ? b : -1).filter(b => b >= 0);
    l.forEach((t, b) => { const r = [...tells(t, (t.match(/⟦\d+⟧/g) || []).some(m => p.things?.[m.slice(1, -1) - 1]?.kind === '引用'))]; if (steps.length > 1 && steps.includes(b)) r.push('排着说'); if (r.length) out.set(a + '-' + b, r); });
  }); return out;
}

function compare(before, after) {
  const L = sentences(before).map(t => ({ t, k: tokens(t) })), R = sentences(after).map(t => ({ t, k: tokens(t) }));
  const links = new Map(), MIN = 0.3;
  const best = (s, list) => { let v = 0, at = -1; list.forEach((o, i) => { const e = alike(s.k, o.k); if (e > v) { v = e; at = i; } }); return v >= MIN ? at : -1; };
  L.forEach((s, i) => { const j = best(s, R); if (j >= 0) links.set(i + '-' + j, [i, j]); });
  R.forEach((s, j) => { const i = best(s, L); if (i >= 0) links.set(i + '-' + j, [i, j]); });
  const up = [...Array(L.length + R.length).keys()], root = i => up[i] === i ? i : (up[i] = root(up[i]));
  for (const [i, j] of links.values()) up[root(i)] = root(L.length + j);
  const groups = [], id = new Map(), put = (k, side, i, s) => { const r = root(k); if (!id.has(r)) { id.set(r, groups.length); groups.push({ L: [], R: [], links: [] }); } s.g = id.get(r); groups[s.g][side].push(i); };
  L.forEach((s, i) => put(i, 'L', i, s)); R.forEach((s, j) => put(L.length + j, 'R', j, s));
  for (const e of links.values()) groups[L[e[0]].g].links.push(e);
  for (const g of groups) {
    if (!g.R.length) Object.assign(g, { notes: ['整句漏了：AI 没写这句，请核对'], oldW: [], newW: [] });
    else if (!g.L.length) Object.assign(g, { notes: ['这句是 AI 加的：你没写过，请核对'], oldW: [], newW: [] });
    else Object.assign(g, judge(g.L.map(i => L[i].t).join(''), g.R.map(j => R[j].t).join('')));
  }
  return { L, R, groups };
}
if (typeof module !== 'undefined') module.exports = { compare, sentences, judge, scan, aiWords, AVOID };
