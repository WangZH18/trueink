// PDF：只能读。PDF 里只有“哪个字画在哪”，没有段落和样式，改不回去。
// 所以读出文字给 AI 润色，存出来的是一份 Word 修改对照表（第几页、原句、改后），照着去改原稿。
import zlib from 'node:zlib';
import { cut, crc32, marks, ops, writeZip } from './docx.mjs';
import { CJK, guess, isRefs, toView } from './source.mjs';

/* ---------- 文件结构 ---------- */
class Name { constructor(n) { this.n = n; } }
class Ref { constructor(n) { this.id = n; } }
const WS = /[\x00\t\n\f\r ]/, END = /[\x00\t\n\f\r ()<>[\]{}\/%]/;
// 读一个值。s 是 latin1 字符串；ops 为真时遇到操作符返回 { op }
function reader(s, i = 0) {
  const skip = () => { for (;;) { while (i < s.length && WS.test(s[i])) i++; if (s[i] !== '%') return; while (i < s.length && s[i] !== '\n' && s[i] !== '\r') i++; } };
  const next = () => {
    skip(); if (i >= s.length) return undefined; const c = s[i];
    if (c === '/') { let j = ++i; while (j < s.length && !END.test(s[j])) j++; const n = s.slice(i, j).replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))); i = j; return new Name(n); }
    if (c === '(') { let d = 1, o = ''; i++; while (i < s.length) { const x = s[i++]; if (x === '\\') { const y = s[i++]; if (/[0-7]/.test(y)) { let v = y; while (v.length < 3 && /[0-7]/.test(s[i] || '')) v += s[i++]; o += String.fromCharCode(parseInt(v, 8) & 255); } else if (y === '\r') { if (s[i] === '\n') i++; } else if (y !== '\n') o += { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[y] ?? y; } else if (x === '(') { d++; o += x; } else if (x === ')') { if (!--d) break; o += x; } else o += x; } return o; }
    if (c === '<' && s[i + 1] === '<') { i += 2; const d = {}; for (;;) { skip(); if (i >= s.length) return d; if (s[i] === '>') { i += 2; return d; } const k = next(); if (!(k instanceof Name)) { if (k === undefined) return d; continue; } d[k.n] = value(); } }
    if (c === '<') { const j = s.indexOf('>', i), h = s.slice(i + 1, j < 0 ? s.length : j).replace(/[^0-9a-f]/gi, ''); i = j < 0 ? s.length : j + 1; let o = ''; for (let k = 0; k < h.length; k += 2) o += String.fromCharCode(parseInt(h.slice(k, k + 2).padEnd(2, '0'), 16)); return o; }
    if (c === '[') { i++; const a = []; for (;;) { skip(); if (i >= s.length) return a; if (s[i] === ']') { i++; return a; } const v = value(); if (v?.op) continue; a.push(v); } }
    if (/[)\]>{}]/.test(c)) { i++; return { op: c }; }
    let j = i; while (j < s.length && !END.test(s[j])) j++; const w = s.slice(i, j); i = j;
    return /^[+-]*(\d+\.?\d*|\.\d+)/.test(w) ? parseFloat(w.replace(/^[+-]*-/, '-').replace(/^\+/, '')) : w === 'true' ? true : w === 'false' ? false : w === 'null' ? null : { op: w };
  };
  const value = () => { const v = next(); if (Number.isInteger(v) && v >= 0) { const m = /^[\x00\t\n\f\r ]+\d+[\x00\t\n\f\r ]+R(?![a-zA-Z])/.exec(s.slice(i, i + 24)); if (m) { i += m[0].length; return new Ref(v); } } return v; };
  return { next, value, get at() { return i; }, set at(v) { i = v; } };
}
function load(buf) {
  const s = buf.toString('latin1'), objs = new Map(), packs = [], re = /(\d+)[\x00\t\n\f\r ]+\d+[\x00\t\n\f\r ]+obj\b/g; let m;
  if (!/%PDF-/.test(s.slice(0, 1024))) throw new Error('这不是能读的 PDF 文件');
  const get = v => { for (let n = 0; v instanceof Ref && n < 20; n++) v = objs.get(v.id); return v; };
  while ((m = re.exec(s))) {
    const r = reader(s, re.lastIndex), v = r.value(); let o = v; const k = /^\s*stream(\r\n|\n|\r)?/.exec(s.slice(r.at, r.at + 40));
    if (k && v && typeof v === 'object') { const a = r.at + k[0].length; let len = typeof v.Length === 'number' ? v.Length : -1; if (len < 0 || !/^\s*endstream/.test(s.slice(a + len, a + len + 20))) { const e = s.indexOf('endstream', a); len = (e < 0 ? s.length : e) - a; } o = { dict: v, a, len }; re.lastIndex = a + len; if (v.Type?.n === 'ObjStm') packs.push(o); } else re.lastIndex = Math.max(r.at, re.lastIndex);
    objs.set(+m[1], o);
  }
  if (/\/Encrypt\b/.test(s.slice(-4096)) || [...objs.values()].some(o => o?.dict?.Type?.n === 'XRef' && o.dict.Encrypt) || /trailer[\s\S]{0,2000}?\/Encrypt\b/.test(s)) throw new Error('这个 PDF 加了密，读不出文字。请用原来的 Word 或 LaTeX 稿子');
  let spent = 0;
  const data = o => {
    let b = buf.subarray(o.a, o.a + o.len); const fs = [get(o.dict.Filter)].flat().filter(Boolean).map(get), ps = [get(o.dict.DecodeParms)].flat().map(get);
    fs.forEach((f, i) => {
      if (/^Fl/.test(f.n)) { b = zlib.inflateSync(b, { finishFlush: zlib.constants.Z_SYNC_FLUSH, maxOutputLength: 1e8 }); if ((spent += b.length) > 1e9) throw new Error('这个 PDF 太大了'); const p = ps[i]; if (p?.Predictor >= 10) b = unpredict(b, get(p.Columns) || 1, (get(p.Colors) || 1) * (get(p.BitsPerComponent) || 8) / 8); }
      else if (/^(ASCII85Decode|A85)$/.test(f.n)) b = a85(b.toString('latin1')); else if (/^(ASCIIHexDecode|AHx)$/.test(f.n)) b = Buffer.from(b.toString('latin1').replace(/[^0-9a-f]/gi, ''), 'hex'); else throw new Error('读不了这种压缩');
    }); return b;
  };
  for (const p of packs) { try { const t = data(p).toString('latin1'), h = reader(t), n = get(p.dict.N), first = get(p.dict.First), L = []; for (let i = 0; i < n; i++) L.push([h.next(), h.next()]); for (const [id, at] of L) objs.set(id, reader(t, first + at).value()); } catch { /* 坏的跳过 */ } }
  return { objs, get, data };
}
const unpredict = (b, cols, bpp) => { const w = Math.ceil(cols * bpp), n = Math.floor(b.length / (w + 1)), o = Buffer.alloc(n * w), z = Math.max(1, Math.floor(bpp)); for (let r = 0; r < n; r++) { const t = b[r * (w + 1)]; for (let i = 0; i < w; i++) { const x = b[r * (w + 1) + 1 + i], a = i >= z ? o[r * w + i - z] : 0, u = r ? o[(r - 1) * w + i] : 0, c = r && i >= z ? o[(r - 1) * w + i - z] : 0, p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c); o[r * w + i] = x + (t === 1 ? a : t === 2 ? u : t === 3 ? (a + u) >> 1 : t === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? u : c) : 0); } } return o; };
const a85 = s => { const o = []; let t = []; for (const c of s.replace(/~>[\s\S]*$/, '')) { if (c === 'z' && !t.length) { o.push(0, 0, 0, 0); continue; } if (c < '!' || c > 'u') continue; t.push(c.charCodeAt(0) - 33); if (t.length === 5) { const v = t.reduce((a, x) => a * 85 + x, 0); o.push(v / 2 ** 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255); t = []; } } if (t.length > 1) { const n = t.length - 1; while (t.length < 5) t.push(84); const v = t.reduce((a, x) => a * 85 + x, 0); o.push(...[v / 2 ** 24 & 255, v >>> 16 & 255, v >>> 8 & 255].slice(0, n)); } return Buffer.from(o); };

/* ---------- 字体：编号 → 字 ---------- */
const GLYPH = { space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%', ampersand: '&', quotesingle: "'", quoteright: '’', quoteleft: '‘', parenleft: '(', parenright: ')', asterisk: '*', plus: '+', comma: ',', hyphen: '-', minus: '−', period: '.', slash: '/', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', colon: ':', semicolon: ';', less: '<', equal: '=', greater: '>', question: '?', at: '@', bracketleft: '[', backslash: '\\', bracketright: ']', asciicircum: '^', underscore: '_', grave: '`', braceleft: '{', bar: '|', braceright: '}', asciitilde: '~', endash: '–', emdash: '—', quotedblleft: '“', quotedblright: '”', quotedblbase: '„', bullet: '•', ellipsis: '…', fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi', ffl: 'ffl', dotlessi: 'ı', section: '§', degree: '°', plusminus: '±', multiply: '×', divide: '÷', periodcentered: '·', nbspace: ' ', copyright: '©', registered: '®', germandbls: 'ß', oslash: 'ø', Oslash: 'Ø', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', epsilon1: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω', Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω', summation: '∑', lessequal: '≤', greaterequal: '≥', element: '∈', infinity: '∞', arrowright: '→', prime: '′' };
const TAIL = { acute: '\u0301', grave: '\u0300', circumflex: '\u0302', dieresis: '\u0308', tilde: '\u0303', ring: '\u030a', cedilla: '\u0327', caron: '\u030c', macron: '\u0304' };
const glyph = n => { if (GLYPH[n]) return GLYPH[n]; if (/^[A-Za-z]$/.test(n)) return n; const u = /^uni([0-9A-F]{4})/i.exec(n) || /^u([0-9A-F]{4,6})$/i.exec(n); if (u) return String.fromCodePoint(parseInt(u[1], 16)); const a = /^([A-Za-z])([a-z]+)$/.exec(n); return a && TAIL[a[2]] ? (a[1] + TAIL[a[2]]).normalize('NFC') : n.includes('.') && n[0] !== '.' ? glyph(n.split('.')[0]) : undefined; };
const u16 = s => { let o = ''; for (let i = 0; i + 1 < s.length; i += 2) o += String.fromCharCode(s.charCodeAt(i) << 8 | s.charCodeAt(i + 1)); return s.length === 1 ? s : o; };
const num = s => { let v = 0; for (const c of s) v = v * 256 + c.charCodeAt(0); return v; };
function cmap(text) {
  const map = new Map(), sizes = [], r = reader(text); let v, st = [];
  while ((v = r.next()) !== undefined) {
    if (!v?.op) { st.push(v); continue; }
    if (v.op === 'endcodespacerange') for (let i = 0; i + 1 < st.length; i += 2) sizes.push([st[i].length, num(st[i]), num(st[i + 1])]);
    else if (v.op === 'endbfchar') for (let i = 0; i + 1 < st.length; i += 2) map.set(st[i].length + ':' + num(st[i]), typeof st[i + 1] === 'string' ? u16(st[i + 1]) : '');
    else if (v.op === 'endbfrange') for (let i = 0; i + 2 < st.length; i += 3) { const a = num(st[i]), b = Math.min(num(st[i + 1]), a + 65535), n = st[i].length, d = st[i + 2]; for (let c = a; c <= b; c++) { if (Array.isArray(d)) map.set(n + ':' + c, u16(d[c - a] || '')); else { const t = u16(d), last = t.charCodeAt(t.length - 1) + c - a; map.set(n + ':' + c, t.slice(0, -1) + String.fromCharCode(last)); } } }
    st = [];
  }
  return { map, sizes };
}
function font(pdf, f) {
  const { get, data } = pdf, two = get(f.Subtype)?.n === 'Type0', enc = get(f.Encoding), name = enc?.n || ''; let uni = null; const tu = get(f.ToUnicode);
  if (tu?.dict) try { uni = cmap(data(tu).toString('latin1')); } catch { /* 坏的当没有 */ }
  if (two) {
    const d = get(get(f.DescendantFonts)?.[0]) || {}, W = new Map(), w = get(d.W) || [], dw = get(d.DW) ?? 1000;
    for (let i = 0; i < w.length;) { const a = get(w[i]), b = get(w[i + 1]); if (Array.isArray(b)) { b.forEach((x, k) => W.set(a + k, get(x))); i += 2; } else { const x = get(w[i + 2]); for (let k = a; k <= Math.min(b, a + 65535); k++) W.set(k, x); i += 3; } }
    const gb = /^GB/.test(name) && !/UCS2|UTF16/.test(name), ucs = /UCS2|UTF16/.test(name), td = new TextDecoder('gb18030'), known = /^Identity/.test(name);
    return s => { const o = []; for (let i = 0; i < s.length;) { let n = 2; if (gb && s.charCodeAt(i) < 0x81) n = 1; else if (uni?.sizes.length && !uni.sizes.some(z => z[0] === 2)) n = uni.sizes[0][0]; const c = s.slice(i, i + n), v = num(c); i += n; const u = uni?.map.get(n + ':' + v) ?? (gb ? td.decode(Buffer.from(c, 'latin1')) : ucs ? u16(c) : undefined); o.push([u ?? '\ufffd', known ? W.get(v) ?? dw : n === 1 || /^[\x20-\x7e]$/.test(u) ? 500 : 1000, false]); } return o; };
  }
  const base = /Mac/.test(name || get(enc?.BaseEncoding)?.n || '') ? 'macintosh' : 'windows-1252', diff = {}, list = get(enc?.Differences) || []; let k = 0;
  for (const x of list) { const y = get(x); if (typeof y === 'number') k = y; else if (y instanceof Name) diff[k++] = y.n; }
  const td = new TextDecoder(base), first = get(f.FirstChar) || 0, W = get(f.Widths) || [], t3 = get(f.Subtype)?.n === 'Type3', scale = t3 ? Math.abs(get(get(f.FontMatrix)?.[0]) || 0.001) * 1000 : 1, symbolic = !enc && f.FontDescriptor && (get(get(f.FontDescriptor)?.Flags) & 4);
  return s => [...s].map(c => { const v = c.charCodeAt(0); let u = uni?.map.get('1:' + v) ?? uni?.map.get('2:' + v); if (u === undefined) u = diff[v] ? glyph(diff[v]) ?? '\ufffd' : symbolic && !/[\x20-\x7e]/.test(c) ? '\ufffd' : td.decode(Uint8Array.of(v)); return [u, (get(W[v - first]) ?? 500) * scale, v === 32]; });
}

/* ---------- 每页的字和位置 ---------- */
const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
function chars(pdf, page, res) {
  const { get, data } = pdf, out = [], fonts = new Map(); let count = 0;
  const run = (src, res, ctm, depth) => {
    const r = reader(src), st = []; let g = { ctm, f: null, size: 0, tc: 0, tw: 0, tz: 1, tl: 0, rise: 0 }, stack = [], tm = [1, 0, 0, 1, 0, 0], lm = tm, v;
    const show = s => { if (!g.f) return; for (const [u, w, sp] of g.f(s)) { const M = mul([g.size * g.tz, 0, 0, g.size, 0, g.rise], mul(tm, g.ctm)), adv = (w / 1000 * g.size + g.tc + (sp ? g.tw : 0)) * g.tz; const M2 = mul([1, 0, 0, 1, adv, 0], mul(tm, g.ctm)); if (Math.abs(M[1]) < Math.abs(M[0]) * 0.1 && M[0] > 0 && u) out.push({ u: u.replace(/[\t\n\r]/g, ' ').replace(/[\u0000-\u001f]/g, '\ufffd').replace(/\u00ad/g, '-'), x: M[4], y: M[5], size: Math.abs(M[3]) || 1, end: M2[4] }); tm = mul([1, 0, 0, 1, adv, 0], tm); } };
    const nl = (x, y) => { lm = mul([1, 0, 0, 1, x, y], lm); tm = lm; };
    while ((v = r.next()) !== undefined) {
      if (!v?.op) { st.push(v); if (st.length > 2000) st.shift(); continue; } if (++count > 5e6) throw new Error('这个 PDF 太大了');
      const a = st.splice(0), n = a.map(x => typeof x === 'number' ? x : 0);
      switch (v.op) {
        case 'q': stack.push({ ...g }); break; case 'Q': g = stack.pop() || g; break;
        case 'cm': g.ctm = mul(n, g.ctm); break; case 'BT': tm = lm = [1, 0, 0, 1, 0, 0]; break;
        case 'Tf': { const f = a[0]?.n, d = get(get(res?.Font)?.[f]); if (d) { if (!fonts.has(d)) fonts.set(d, font(pdf, d)); g.f = fonts.get(d); } g.size = n[1]; break; }
        case 'Td': nl(n[0], n[1]); break; case 'TD': g.tl = -n[1]; nl(n[0], n[1]); break; case 'Tm': tm = lm = n.slice(0, 6); break; case 'T*': nl(0, -g.tl); break;
        case 'Tc': g.tc = n[0]; break; case 'Tw': g.tw = n[0]; break; case 'Tz': g.tz = n[0] / 100; break; case 'TL': g.tl = n[0]; break; case 'Ts': g.rise = n[0]; break;
        case 'Tj': show(String(a[0] ?? '')); break; case "'": nl(0, -g.tl); show(String(a[0] ?? '')); break; case '"': g.tw = n[0]; g.tc = n[1]; nl(0, -g.tl); show(String(a[2] ?? '')); break;
        case 'TJ': for (const x of a[0] || []) { if (typeof x === 'string') show(x); else if (typeof x === 'number') tm = mul([1, 0, 0, 1, -x / 1000 * g.size * g.tz, 0], tm); } break;
        case 'Do': { const o = get(get(res?.XObject)?.[a[0]?.n]); if (o?.dict && get(o.dict.Subtype)?.n === 'Form' && depth < 8) try { run(data(o).toString('latin1'), get(o.dict.Resources) || res, mul((get(o.dict.Matrix) || [1, 0, 0, 1, 0, 0]).map(get), g.ctm), depth + 1); } catch { /* 这块读不了 */ } break; }
        case 'BI': { const m = /\sEI(?=\s|$)/.exec(src.slice(r.at)); r.at += m ? m.index + 3 : 0; break; }
      }
    }
  };
  const body = [get(page.Contents)].flat().map(get).filter(o => o?.dict).map(o => { try { return data(o).toString('latin1'); } catch { return ''; } }).join('\n');
  run(body, res, [1, 0, 0, 1, 0, 0], 0); return out;
}
/* ---------- 字 → 行 → 段 ---------- */
// 同一行的字不一定按左右顺序画，先按高低归成行，再从左到右排。上标用 \u0001 \u0002 括起来，最后变成占位符
function linesOf(cs, no) {
  const lines = []; let l = null;
  for (const c of cs) {
    if (!c.u) continue; const big = Math.max(l?.size || 0, c.size);
    if (!(l && Math.abs(c.y - l.y) < big * 0.6 && c.x > l.x - big * 12 && c.x < l.end + big * 12)) { if (!c.u.trim()) continue; l = { cs: [], x: c.x, y: c.y, end: c.end, size: c.size, no }; lines.push(l); }
    l.cs.push(c); l.x = Math.min(l.x, c.x); l.end = Math.max(l.end, c.end); if (c.size > l.size * 1.2) { l.y = c.y; l.size = c.size; }
  }
  return lines.map(l => {
    const n = {}; for (const c of l.cs) { const z = Math.round(c.size * 2) / 2; n[z] = (n[z] || 0) + 1; } l.size = +Object.entries(n).sort((a, b) => b[1] - a[1])[0][0];
    let t = '', end = l.x, up = false; l.gaps = 0; const row = l.cs.filter(c => c.u.trim()).sort((a, b) => a.x - b.x), base = row.find(c => c.size > l.size * 0.9)?.y ?? l.y;
    for (const c of row) {
      const s = c.size < l.size * 0.85 && c.y - base > l.size * 0.15, gap = c.x - end, last = t[t.length - 1] || ''; if (s !== up) { t += s ? '\u0001' : '\u0002'; up = s; }
      if (t && !s && gap > c.size * 0.12 && !(CJK.test(last) && CJK.test(c.u))) t += ' '; if (gap > c.size * 1.8) l.gaps++;
      t += c.u; end = Math.max(end, c.end);
    }
    t = t.replace(/↵/g, 'ff').replace(/✏/g, 'ffl'); // 有些英文 PDF 把 ff、ffl 标错了
    return { ...l, cs: 0, t: (up ? t + '\u0002' : t).trim() };
  }).filter(l => l.t);
}
function parasOf(pages) {
  const all = pages.flat(), key = l => Math.round(l.y / 3) + '|' + l.t.replace(/\d+|[ivxIVX]+(?=\s*$)/g, '#'), seen = {}; // 每页同一位置都有的是页眉页脚
  for (const p of pages) for (const k of new Set(p.map(key))) seen[k] = (seen[k] || 0) + 1;
  const size = {}; all.forEach(l => size[l.size] = (size[l.size] || 0) + l.t.length); const main = +(Object.entries(size).sort((a, b) => b[1] - a[1])[0] || [10])[0];
  const paras = []; let prev = null, p = null;
  for (const P of pages) {
    const ys = P.map(l => l.y), top = Math.max(...ys), low = Math.min(...ys), edge = l => l.y > top - main || l.y < low + main;
    const L = P.filter(l => !(edge(l) && (seen[key(l)] >= (pages.length > 3 ? 3 : 2) || /^[-–—\s]*(第\s*)?\d{1,4}(\s*页)?([\s/]*共?\s*\d+\s*页?)?[-–—\s]*$/.test(l.t))));
    L.forEach((l, i) => {
      const col = L.slice(Math.max(0, i - 4), i + 5).filter(x => Math.abs(x.size - l.size) < 0.6 && Math.abs(x.x - l.x) < l.size * 3), left = Math.min(...col.map(x => x.x)), right = Math.max(...col.map(x => x.end));
      l.in = l.x - left > l.size * 0.8; l.full = l.end > right - l.size * 2.5; l.lone = l.gaps > 1;
      const sameCol = prev && prev.no === l.no && prev.y > l.y, gap = sameCol ? prev.y - l.y : 0, stop = prev && /[。！？.!?：:；;]["”’)）\]]*$/.test(prev.t);
      const bodyLine = x => Math.abs(x.size - main) < 0.6, glue = prev && !l.lone && !prev.lone && Math.abs(prev.size - l.size) < 0.6 && !/^\[\d+\]/.test(l.t) && !/^(图|表|Figure|Fig\.|Table)\s*\d+[\s.:：]/.test(l.t) && !(HEADISH.test(l.t) && l.t.length < 40) && !(l.in && !prev.in && CJK.test(l.t[0]) && l.size < main * 1.15) && (sameCol ? gap < l.size * 2.6 && gap < (prev.gap || gap) * 1.35 && (!(l.in && !prev.in) || l.size > main * 1.15) && (prev.full || l.size > main * 1.15) : bodyLine(l) && !stop && prev.full && !l.in);
      if (glue) { const a = p.t[p.t.length - 1], b = l.t[0]; p.t = a === '-' && /[a-z]-$/.test(p.t) && /[a-z]/.test(b) ? p.t.slice(0, -1) + l.t : p.t + (CJK.test(a) && CJK.test(b) || b === '\u0001' ? '' : ' ') + l.t; l.gap = sameCol ? gap : prev.gap; }
      else paras.push(p = { t: l.t, page: l.no, size: l.size, lone: l.lone });
      prev = l;
    });
  }
  // 表格、公式、图里的字只显示不改
  return paras.map(q => { const t = q.t.replace(/\s+/g, ' ').trim(), words = (t.match(/\p{Script=Han}|[A-Za-z]{2,}/gu) || []).length, odd = (t.match(/[^\p{Script=Han}A-Za-z\s，。、；：“”（）,.;:()'"-]/gu) || []).length; return { page: q.page, size: q.size, atoms: (t.match(/\u0001[^\u0002]*\u0002|[^\u0001\u0002]/gu) || []).map(c => c[0] === '\u0001' ? { kind: '引用', label: c.slice(1, -1).trim() } : { c }), big: q.size > main * 1.12 && t.length < 150, ...(q.lone || q.size < main * 0.7 || words < 4 && !/[。！？!?]$/.test(t) && !HEADISH.test(t) || odd > t.length * 0.4 ? { odd: true } : {}) }; }).filter(q => q.atoms.length);
}
const HEADISH = /^(第.{1,3}[章节]|[一二三四五六七八九十]+、|[（(][一二三四五六七八九十]+[)）]|\d+(\.\d+)+\.?\s*\S|\d+[.、]?\s+\S|参\s*考\s*文\s*献|摘\s*要|目\s*录|致\s*谢|References$|Abstract$)/i;

export function openPdf(buf) {
  const pdf = load(buf), { objs, get } = pdf, pages = [], cat = [...objs.values()].filter(o => o?.Type?.n === 'Catalog').pop();
  const tree = (n, res, d, been) => { n = get(n); if (!n || d > 50 || been.has(n)) return; been.add(n); res = get(n.Resources) || res; if (n.Kids) for (const k of get(n.Kids) || []) tree(k, res, d + 1, been); else pages.push([n, res]); };
  if (cat) tree(cat.Pages, {}, 0, new Set()); if (!pages.length) throw new Error('这个 PDF 读不出页面，请用原来的 Word 或 LaTeX 稿子');
  const lines = pages.map(([p, r], i) => { let c = []; try { c = chars(pdf, p, r); } catch (e) { if (/太大/.test(e.message)) throw e; } return linesOf(c, i + 1); });
  const text = lines.flat().map(l => l.t).join(''), bad = (text.match(/[\ufffd\ue000-\uf8ff]/g) || []).length;
  if (text.length < pages.length * 20) throw new Error('这个 PDF 里没有文字，多半是扫描件。请用原来的 Word 或 LaTeX 稿子');
  if (bad > text.length * 0.05) throw new Error('这个 PDF 里的字读出来是乱码。请用原来的 Word 或 LaTeX 稿子');
  let paras = parasOf(lines); const odd = paras.filter(p => p.odd); odd.forEach(p => p.type = 'note');
  const top = paras.filter(p => p.page === 1 && p.big).sort((a, b) => b.size - a.size)[0]; if (top) top.type = 'title';
  paras.forEach(p => { if (p.big && p !== top) p.type = isRefs(p.atoms.map(a => a.c ?? '').join('')) ? undefined : 'head'; });
  guess(paras); if (top) paras.forEach(p => { if (p.type === 'title' && p !== top) p.type = 'note'; });
  paras.forEach(p => { if (p.type === 'p' && p.atoms.some(a => /[\ufffd\ue000-\uf8ff]/.test(a.c))) p.type = 'note'; });
  const view = toView(paras); if (!view.some(v => v.type === 'p')) throw new Error('这个 PDF 里没有找到正文');
  return { paras, view, pages: pages.length, note: 'PDF 改不回去，存出来的是一份 Word 修改对照表，照着去改原稿。公式和表格里的字可能读得不准' };
}

/* ---------- 修改对照表 ---------- */
const X = s => s.replace(/[\u0000-\u001f\ufffe\uffff]/g, '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const FONT = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="宋体"/>';
function pieces(a, b) { // 只标出变了的字
  const A = cut(a), B = cut(b), gone = new Set(), came = new Set(); let j = 0, i = 0;
  for (const [op, at] of ops(A, B)) { while (i < at) { i++; j++; } if (op === '-') { gone.add(at); i++; } else came.add(j++); }
  const run = (L, S, mark) => { let h = ''; for (let k = 0; k < L.length;) { const on = S.has(k); let t = ''; while (k < L.length && S.has(k) === on) t += L[k++]; h += `<w:r><w:rPr>${FONT}${on ? mark : ''}</w:rPr><w:t xml:space="preserve">${X(t)}</w:t></w:r>`; } return h; };
  return [run(A, gone, '<w:strike/>'), run(B, came, '<w:color w:val="B8321F"/>')];
}
export function applyPdf(doc, edits) {
  const done = [], refused = [], rows = [];
  for (const e of [...edits].sort((a, b) => { const [p, q] = a.id.split('-'), [r, s] = b.id.split('-'); return p - r || q - s; })) {
    const [k, n] = e.id.split('-'), v = doc.view[k], s = v?.type === 'p' && v.s[n]; if (!s) { refused.push({ id: e.id, why: '没有这一句，或者这一句不能改' }); continue; } if (e.to === s.o) continue;
    if (/[\u0000-\u001f]/.test(e.to) || marks(s.o) !== marks(e.to)) { refused.push({ id: e.id, why: '改后的句子里有换行或看不见的字符' }); continue; }
    rows.push([doc.paras[k].page, ...pieces(s.o, e.to)]); done.push(e.id);
  }
  const wide = [900, 4300, 4300], cell = (w, x, c) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr><w:p>${c ? '<w:pPr><w:jc w:val="center"/></w:pPr>' : ''}${x}</w:p></w:tc>`, word = t => `<w:r><w:rPr>${FONT}</w:rPr><w:t>${X(String(t))}</w:t></w:r>`;
  const line = (r, head) => `<w:tr><w:trPr><w:cantSplit/>${head ? '<w:tblHeader/>' : ''}</w:trPr>${r.map((x, i) => cell(wide[i], x, head || !i)).join('')}</w:tr>`, edge = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(n => `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="BFBBB3"/>`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:spacing w:after="200"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr>${FONT}<w:b/><w:sz w:val="32"/></w:rPr><w:t>修改对照表</w:t></w:r></w:p><w:tbl><w:tblPr><w:tblW w:w="9500" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders>${edge}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${wide.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${line(['页', '原句', '改后'].map(word), true)}${rows.map(r => line([word(r[0]), r[1], r[2] || word('（删掉）')])).join('')}</w:tbl><w:p/><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1200" w:right="1200" w:bottom="1200" w:left="1200" w:header="700" w:footer="700" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const rel = 'http://schemas.openxmlformats.org/', file = (name, t) => { const b = Buffer.from('' + t, 'utf8'); return { name, flags: 0x800, method: 8, time: 0x5c210000, crc: crc32(b), size: b.length, attr: 0, raw: zlib.deflateRawSync(b) }; }, H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return { buffer: writeZip([
    file('[Content_Types].xml', `${H}<Types xmlns="${rel}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`),
    file('_rels/.rels', `${H}<Relationships xmlns="${rel}package/2006/relationships"><Relationship Id="rId1" Type="${rel}officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`),
    file('word/document.xml', xml)]), done, refused };
}
