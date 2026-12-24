// LaTeX、Markdown、纯文本共用：记住每个字在原文件的哪个位置，改的时候只换那几个字，别的一个字节不动。
//
// 每段是 { type, atoms, file }。atoms 里是字 { c, from, to } 和整个留在原处的东西 { kind, label, from, to }。
// 排版命令、注释这类不给人看的，解析时直接跳过，不进 atoms，所以永远留在原处。
import { cut, marks, ops, split } from './docx.mjs';

/* ---------- 文字编码：认出来，存回去还是原来的编码 ---------- */
let table; // GBK 没有现成的编码器，用解码器反推一张表
const gbk = () => {
  if (table) return table; table = new Map(); const d = new TextDecoder('gb18030');
  for (let a = 0x81; a < 0xff; a++) for (let b = 0x40; b < 0xff; b++) { if (b === 0x7f) continue; const c = d.decode(Uint8Array.of(a, b)); if ([...c].length === 1 && c !== '\ufffd' && !table.has(c)) table.set(c, a << 8 | b); }
  return table;
};
const canWrite = (c, enc) => enc !== 'gbk' || c < '\x80' || gbk().has(c);
function encodeText(text, enc) {
  if (enc === 'utf8') return Buffer.from(text, 'utf8');
  if (enc === 'utf16le') return Buffer.from(text, 'utf16le');
  if (enc === 'utf16be') return Buffer.from(text, 'utf16le').swap16();
  const out = []; for (const c of text) { if (c < '\x80') out.push(c.charCodeAt(0)); else { const v = gbk().get(c); out.push(v >> 8, v & 255); } } return Buffer.from(out);
}
export function decodeText(buf) {
  const tryOut = (name, enc) => { try { const text = new TextDecoder(name, { fatal: true, ignoreBOM: true }).decode(buf); return encodeText(text, enc).equals(buf) ? { text, enc } : null; } catch { return null; } };
  const r = buf[0] === 0xff && buf[1] === 0xfe ? tryOut('utf-16le', 'utf16le') : buf[0] === 0xfe && buf[1] === 0xff ? tryOut('utf-16be', 'utf16be') : tryOut('utf-8', 'utf8') || tryOut('gb18030', 'gbk');
  if (!r || r.text.includes('\0')) throw new Error('认不出这个文件的文字编码，请用编辑器另存为 UTF-8 再来');
  return r;
}

/* ---------- 段落 → 页面要的样子 ---------- */
export const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f“”‘’—…]/;
const HEAD = /^(第.{1,3}[章节]|[一二三四五六七八九十]+、|[（(][一二三四五六七八九十]+[)）]|\d+(\.\d+)*[\s、.])/;
export const isRefs = t => /^(\d+\.?\s*)?(参\s*考\s*文\s*献|references|bibliography)\s*[:：]?$/i.test(t.trim());
// 没有样式可看的（纯文本、PDF）按样子猜；规则和 docx.mjs 一样
export function guess(paras) {
  let refs = false, first = true;
  for (const p of paras) {
    if (p.type) continue; const t = p.atoms.map(a => a.c ?? '').join('').trim(), stop = /[。！？!?；;.]$/.test(t);
    if (isRefs(t)) { p.type = 'head'; refs = true; }
    else if (first && t.length < 120 && !stop) p.type = 'title';
    else if (t.length < 60 && !stop && HEAD.test(t)) { p.type = 'head'; refs = false; }
    else if (refs || /^\[\d+\]/.test(t)) p.type = 'ref';
    else if (/^(图|表|Figure|Fig\.|Table)\s*\d+[\d.-]*\s*[:：]/i.test(t) || /^(图|表|Figure|Fig\.|Table)\s*\d/i.test(t) && !stop && t.length < 120) p.type = 'note';
    else p.type = 'p';
    if (t) first = false;
  }
  return paras;
}
export function toView(paras) {
  return paras.map((p, i) => {
    const things = []; let text = '';
    for (const a of p.atoms) { if (a.c !== undefined) text += a.c; else { things.push({ kind: a.kind, label: a.label || '' }); text += `⟦${things.length}⟧`; } }
    const type = p.type === 'p' && !/[\p{L}\p{N}]/u.test(text.replace(/⟦\d+⟧/g, '')) ? 'blank' : p.type;
    return { type, things, ...(p.cell ? { cell: p.cell } : {}), s: (type === 'p' ? split(text) : text ? [text] : []).map((o, k) => ({ id: `${i}-${k}`, o })) };
  });
}

/* ---------- 改 ---------- */
// doc：{ files:[{ text, enc }], paras, view, lang }。lang：{ parse(files) → paras, encode(字, 文件) → 写进去的样子, join(前面, 后面) → 中间要不要垫东西 }
function patch(doc, edits) {
  const change = doc.files.map(() => ({ del: new Map(), ins: new Map() }));
  for (const e of edits) {
    const [k, n] = e.id.split('-').map(Number), p = doc.paras[k], v = doc.view[k], A = cut(v.s[n].o), at = v.s.slice(0, n).reduce((x, s) => x + cut(s.o).length, 0), { del, ins } = change[p.file];
    const L = ops(A, cut(e.to)), put = (pos, c) => ins.set(pos, (ins.get(pos) || '') + doc.lang.encode(c, doc.files[p.file]));
    for (let q = 0; q < L.length; q++) {
      const [op, i, c] = L[q]; if (op === '-') { const a = p.atoms[at + i]; del.set(a.from, a.to); continue; }
      const prev = p.atoms[at + i - 1], next = p.atoms[at + i]; // 新字跟着前一个字走，这样换掉加粗的字还是加粗
      put(prev ? prev.to : next.from, c);
    }
  }
  return doc.files.map((f, x) => {
    const { del, ins } = change[x], stops = [...new Set([...del.keys(), ...ins.keys()])].sort((a, b) => a - b); if (!stops.length) return f;
    let out = '', at = 0, edge = false; const add = (t, hot) => { if (!t) return; if (hot || edge) out += doc.lang.join?.(out, t) || ''; out += t; };
    for (const s of stops) { add(f.text.slice(at, s), false); if (s > at) edge = false; at = Math.max(at, s); if (ins.has(s)) { add(ins.get(s), true); edge = true; } if (del.has(s)) { at = del.get(s); edge = true; } }
    add(f.text.slice(at), false); return { ...f, text: out };
  });
}
const even = s => s.replace(/\s+/g, ' ').replace(/(?<=[\u2e80-\u9fff\uff00-\uffef\u3000-\u303f]) | (?=[\u2e80-\u9fff\uff00-\uffef\u3000-\u303f])/g, '').trim();
const flat = v => v.s.map(s => s.o).join('');
// 改完重新读一遍：要改的变成想要的，别的段一个字没变，才算数
function sound(doc, files, edits) {
  let view; try { view = toView(doc.lang.parse(files)); } catch { return false; }
  if (view.length !== doc.view.length) return false; const want = new Map(edits.map(e => [e.id, e.to]));
  return doc.view.every((v, i) => { const w = view[i], t = v.s.map(s => want.get(s.id) ?? s.o).join(''); return (w.type === v.type || !even(t)) && JSON.stringify(w.things) === JSON.stringify(v.things) && even(flat(w)) === even(t); });
}
// 返回 { files, done:[id], refused:[{id, why}] }
export function applySource(doc, edits) {
  const refused = [], good = [], no = (e, why) => refused.push({ id: e.id, why });
  for (const e of edits) {
    const [k, n] = String(e.id).split('-').map(Number), v = doc.view[k], s = v?.type === 'p' && v.s[n];
    if (!s) { no(e, '没有这一句，或者这一句不能改'); continue; } if (e.to === s.o) continue;
    if (/[\u0000-\u001f\u007f]/.test(e.to)) { no(e, '改后的句子里有换行或看不见的字符'); continue; }
    if (marks(s.o) !== marks(e.to)) { no(e, '句子里的图、公式、脚注或引用少了，或者换了顺序'); continue; }
    const odd = [...e.to].find(c => !canWrite(c, doc.files[doc.paras[k].file].enc)); if (odd) { no(e, `原文件是 GBK 编码，写不了“${odd}”这个字`); continue; }
    good.push(e);
  }
  let keep = good, files = patch(doc, keep);
  if (!sound(doc, files, keep)) { // 有哪句会弄乱排版：一句句试，只把那句退回
    keep = []; for (const e of good) sound(doc, patch(doc, [e]), [e]) ? keep.push(e) : no(e, '改后的字会被当成排版符号，这句没改');
    files = patch(doc, keep); if (!sound(doc, files, keep)) { keep.forEach(e => no(e, '和别的改动放在一起会弄乱排版，没改')); keep = []; files = doc.files; }
  }
  return { files, done: keep.map(e => e.id), refused };
}
export const toBuffer = f => encodeText(f.text, f.enc);
export function openText(buf, lang) {
  const files = [decodeText(buf)], paras = lang.parse(files), view = toView(paras);
  if (!view.some(v => v.type === 'p')) throw new Error('这个文件里没有找到正文');
  return { files, paras, view, lang };
}
export const applyText = (doc, edits) => { const r = applySource(doc, edits); return { buffer: r.done.length ? toBuffer(r.files[0]) : toBuffer(doc.files[0]), done: r.done, refused: r.refused }; };
