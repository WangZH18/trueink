// Markdown：标题、列表、引用块、表格、代码、公式、图、链接、脚注都留在原处，只换文字
import { CJK, applyText, isRefs, openText } from './source.mjs';

const lineOf = t => [...t.matchAll(/([^\r\n]*)(\r\n|\n|\r|$)/g)].filter(m => m[0]).map(m => ({ from: m.index, to: m.index + m[1].length, t: m[1] }));
// 行里的东西
const INLINE = [
  [/`+/y, (m, t, i, end) => { const j = t.indexOf(m[0], i + m[0].length); return j > 0 && j < end ? ['代码', t.slice(i + m[0].length, j), j + m[0].length] : null; }],
  [/\$\$[^$]+\$\$|\$(?![\s\d.,]+(?:元|美元|万|亿)?[^$]*$)(?:[^$\\\n]|\\.)+?(?<!\s)\$(?!\d)/y, m => ['公式', m[0].replace(/^\$+|\$+$/g, '')]],
  [/!\[[^\]]*\](?:\([^()\s]*(?:\([^()]*\))?[^()]*\)|\[[^\]]*\])(?:\{[^}]*\})?/y, () => ['图', '']],
  [/\[\^[^\]\s]+\]/y, () => ['脚注', '']],
  [/\[[^\]]*@[^\]]+\]/y, m => ['引用', m[0]]],
  [/(?<![\w.])@[\w][\w:.-]*\w/y, m => ['引用', m[0]]],
  [/\[((?:[^\[\]]|\[[^\]]*\])+)\](?:\([^()\s]*(?:\([^()]*\))?[^()]*\)|\[[^\]]*\])/y, m => ['链接', m[1]]],
  [/<(sup|sub)>[\s\S]*?<\/\1>/yi, m => [/^<sup>\s*\[/i.test(m[0]) ? '引用' : '符号', m[0].replace(/<[^>]*>/g, '')]],
  [/<br\s*\/?>/yi, () => ['换行', '']],
  [/<(?:https?:|mailto:)[^>\s]+>|https?:\/\/[^\s<>()\u3000-\u9fff\uff00-\uffef]+/y, m => ['链接', m[0].replace(/^<|>$/g, '')]],
  [/<!--[\s\S]*?-->|<\/?[a-z][^<>]*>/yi, () => null, true],
];
function inline(text, from, to, skips = []) { // skips：换行和行首的 > 之类
  const atoms = []; let i = from;
  outer: while (i < to) {
    const sk = skips.find(s => s[0] === i);
    if (sk) {
      const last = atoms[atoms.length - 1]; const hard = sk[2]; i = sk[1];
      if (hard) atoms.push({ kind: '换行', from: sk[0], to: i }); else if (last && !(CJK.test(last.c || '') && CJK.test(text[i] || ''))) atoms.push({ c: ' ', from: sk[0], to: i }); continue;
    }
    for (const [re, f, hide] of INLINE) { re.lastIndex = i; const m = re.exec(text); if (!m || i + m[0].length > to) continue; if (hide) { i += m[0].length; continue outer; } const r = f(m, text, i, to); if (!r) continue; const end = r[2] || i + m[0].length; atoms.push({ kind: r[0], label: r[1], from: i, to: end }); i = end; continue outer; }
    const c = String.fromCodePoint(text.codePointAt(i)), a = text[i - 1] ?? ' ', two = text.slice(i, i + 2);
    if (c === '\\' && /[!-/:-@[-`{-~]/.test(text[i + 1] || '')) { atoms.push({ c: text[i + 1], from: i, to: i + 2 }); i += 2; continue; }
    const ent = c === '&' && /^&(amp|lt|gt|nbsp|quot);/.exec(text.slice(i, i + 7)); if (ent) { atoms.push({ c: { amp: '&', lt: '<', gt: '>', nbsp: ' ', quot: '"' }[ent[1]], from: i, to: i + ent[0].length }); i += ent[0].length; continue; }
    if (two === '**' || two === '__' && !(/\w/.test(a) && /\w/.test(text[i + 2] || '')) || two === '~~' || two === '==') { i += 2; continue; }
    const b = text[i + 1] ?? ' ';
    if (c === '*' && !(/\s/.test(a) && /\s/.test(b)) || c === '_' && /\w/.test(a) !== /\w/.test(b) && !(/\s/.test(a) && /\s/.test(b))) { i++; continue; }
    atoms.push({ c: c === '\t' ? ' ' : c, from: i, to: i + c.length }); i += c.length;
  }
  while (atoms.length && atoms[atoms.length - 1].c === ' ') atoms.pop(); return atoms;
}
function parse([{ text }]) {
  const L = lineOf(text), paras = []; let i = 0, refs = false, tables = 0, titled = false;
  const add = (type, atoms, more) => paras.push({ type, atoms, file: 0, ...more }), block = (kind, a, b) => add('blank', [{ kind, label: kind, from: a.from, to: b.to }]);
  const until = re => { let j = i + 1; while (j < L.length && !re.test(L[j].t)) j++; return Math.min(j, L.length - 1); };
  const head = (from, to, lv) => { const at = inline(text, from, to), t = at.map(a => a.c ?? '').join(''); refs = isRefs(t) || refs && lv > 2; add(!titled && !paras.some(p => p.type === 'p' || p.type === 'head') && lv === 1 ? 'title' : 'head', at); titled = true; };
  if (L[0] && /^\ufeff?---\s*$/.test(L[0].t)) { const j = until(/^(---|\.\.\.)\s*$/); if (j) { const t = L.slice(1, j).find(l => /^title:\s*\S/.test(l.t)); if (t) { const v = t.t.replace(/^title:\s*["']?|["']?\s*$/g, ''), f = t.from + t.t.indexOf(v); add('title', inline(text, f, f + v.length)); titled = true; } i = j + 1; } }
  const BULLET = /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/, FENCE = /^[ \t]*(`{3,}|~{3,})/, HR = /^ {0,3}([-*_])[ \t]*(?:\1[ \t]*){2,}$/, DELIM = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/, QUOTE = /^[ \t]*(?:>[ \t]?)+/, ATX = /^ {0,3}(#{1,6})[ \t]+/;
  let inList = false;
  while (i < L.length) {
    const l = L[i], t = l.t; if (!t.replace('\ufeff', '').trim()) { i++; continue; }
    const fence = t.match(FENCE); if (fence) { const j = until(new RegExp(`^[ \\t]*${fence[1][0]}{${fence[1].length},}[ \\t]*$`)); block('代码', l, L[j]); i = j + 1; continue; }
    if (/^[ \t]*\$\$/.test(t)) { const one = /\$\$.*\$\$\s*(\{.*\})?\s*$/.test(t), j = one ? i : until(/\$\$/); block('公式', l, L[j]); i = j + 1; continue; }
    if (/^\\begin\{(\w+\*?)\}/.test(t)) { const n = t.match(/^\\begin\{(\w+\*?)\}/)[1], stop = `\\end{${n}}`; let j = i; while (j < L.length - 1 && !L[j].t.includes(stop)) j++; block(/table|tabular/.test(n) ? '表格' : /figure/.test(n) ? '图' : '公式', l, L[j]); i = j + 1; continue; }
    if (HR.test(t)) { i++; inList = false; continue; }
    const h = t.match(ATX); if (h) { const end = l.from + t.replace(/[ \t]+#*[ \t]*$|\s*\{#[^}]*\}\s*$/g, '').length; head(l.from + h[0].length, Math.max(end, l.from + h[0].length), h[1].length); i++; inList = false; continue; }
    if (/^( {4}|\t)/.test(t) && !inList) { let j = i; while (j + 1 < L.length && (/^( {4}|\t)/.test(L[j + 1].t) || !L[j + 1].t.trim() && /^( {4}|\t)/.test(L[j + 2]?.t || ''))) j++; block('代码', l, L[j]); i = j + 1; continue; }
    if (/^ {0,3}\[[^\]]+\]:/.test(t)) { i++; while (i < L.length && /^\s+\S/.test(L[i].t)) i++; continue; } // 链接和脚注的内容
    if (/^ {0,3}<!--/.test(t)) { let j = i; while (j < L.length - 1 && !L[j].t.includes('-->')) j++; i = j + 1; continue; }
    if (/^ {0,3}<\/?(div|table|figure|img|center|p|details|style|script|pre|iframe|video)\b/i.test(t)) { let j = i; while (j + 1 < L.length && L[j + 1].t.trim()) j++; block(/<img|<figure/i.test(text.slice(l.from, L[j].to)) ? '图' : 'HTML', l, L[j]); i = j + 1; continue; }
    if (t.includes('|') && L[i + 1] && L[i + 1].t.includes('-') && DELIM.test(L[i + 1].t) && L[i + 1].t.includes('|')) {
      const id = tables++; let row = 0, j = i;
      for (; j < L.length && L[j].t.includes('|') && L[j].t.trim(); j++) { if (j === i + 1) continue; let a = L[j].from + L[j].t.match(/^\s*\|?/)[0].length, col = 0; const end = L[j].from + L[j].t.replace(/\|?\s*$/, '').length; for (const c of text.slice(a, end).split(/(?<!\\)\|/)) { const s = c.length - c.trimStart().length; add('cell', inline(text, a + s, a + Math.max(s, c.trimEnd().length)), { cell: { id, row, col: col++ } }); a += c.length + 1; } row++; }
      i = j; continue;
    }
    // 普通段落、列表项、引用块：一直读到空行或下一个块
    const q = t.match(QUOTE)?.[0] || '', b = t.slice(q.length).match(BULLET)?.[0] || ''; if (b) inList = true; else if (!/^\s/.test(t)) inList = false;
    const from = l.from + q.length + (b ? b.length : t.slice(q.length).match(/^[\ufeff\s]*/)[0].length), skips = []; let j = i;
    while (j + 1 < L.length) {
      const n = L[j + 1].t, nq = n.match(QUOTE)?.[0] || '', r = n.slice(nq.length); if (!r.trim() || BULLET.test(r) || ATX.test(r) || FENCE.test(r) || (HR.test(r) && !/^\s*-+\s*$/.test(r)) || /^[ \t]*\$\$/.test(r) || /^\\begin\{/.test(r) || /^ {0,3}(=+|-+)\s*$/.test(r)) break;
      const w = L[j].t.match(/(\\|[ \t]*)$/)[0]; skips.push([L[j].to - w.length, L[j + 1].from + nq.length + r.match(/^\s*/)[0].length, w === '\\' || w.length > 1]); j++;
    }
    const under = L[j + 1]?.t.match(/^ {0,3}(=+|-+)\s*$/); if (under && !b && !q) { head(from, L[j].to, under[1][0] === '=' ? 1 : 2); i = j + 2; continue; }
    if (from < L[j].to) { const at = inline(text, from, L[j].to, skips), bare = at.map(a => a.c ?? '').join(''); if (at.length) add(refs || /^\[\d+\]/.test(bare) ? 'ref' : /^(图|表|Figure|Table)\s*\d/i.test(bare) && bare.length < 80 && !/[。.!?！？]$/.test(bare) ? 'note' : 'p', at); }
    i = j + 1;
  }
  return paras;
}
const lang = { parse, encode: c => /[*_`\\$~]/.test(c) ? '\\' + c : c === '<' ? '&lt;' : c };
export const openMd = buf => openText(buf, lang);
export const applyMd = applyText;
