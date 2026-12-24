// 纯文本：一行一段；英文那种每行固定宽度、段落间空一行的，也认得
import { CJK, applyText, guess, openText } from './source.mjs';

function parse([{ text }]) {
  const lines = [...text.matchAll(/[^\r\n]+/g)].map(m => ({ from: m.index, t: m[0], to: m.index + m[0].length })).filter(l => l.t.replace('\ufeff', '').trim());
  const near = lines.map((l, i) => i > 0 && (text.slice(lines[i - 1].to, l.from).match(/\n|\r(?!\n)/g) || []).length === 1); // 和上一行之间没有空行
  const long = lines.filter((l, i) => near[i + 1]), wrapped = long.length > 2 && lines.every(l => l.t.length <= 100) && long.filter(l => !/[。！？.!?：:；;]\s*$/.test(l.t)).length > long.length * 0.6 && lines.some((l, i) => i && !near[i]);
  const paras = [];
  lines.forEach((l, i) => {
    const join = wrapped && near[i], p = join ? paras[paras.length - 1] : { atoms: [], file: 0 }; if (!join) paras.push(p);
    const body = l.t.replace(/^[\ufeff\s]+|\s+$/g, ''); let at = l.from + l.t.indexOf(body);
    const last = p.atoms[p.atoms.length - 1]; if (last && !(CJK.test(last.c) && CJK.test(body[0]))) p.atoms.push({ c: ' ', from: last.to, to: at });
    for (const c of body) { p.atoms.push({ c: c === '\t' ? ' ' : c, from: at, to: at + c.length }); at += c.length; }
  });
  return guess(paras);
}
const lang = { parse, encode: c => c };
export const openTxt = buf => openText(buf, lang);
export const applyTxt = applyText;
