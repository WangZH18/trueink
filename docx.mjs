// 只改 Word 里该改的字，别的一个字节都不动。
//
// 做法：不重新生成文档。把 word/document.xml 当成一长串文字来读，记住每个字在哪个位置；改的时候只替换那几个字，
// 表格、图片、公式、脚注、样式、页眉页脚都原样留在原处。压缩包里别的文件连压缩后的数据都照抄。
//
// 句子里夹着的图片、公式、脚注、自动编号的引用，在文字里用一个占位符 ⟦1⟧ 表示。改后的句子里占位符必须一个不少、顺序不变，
// 否则这句不改（applyEdits 会说明原因）。
import zlib from 'node:zlib';

/* ---------- 压缩包 ---------- */
export function readZip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('这不是能读的 .docx 文件');
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const out = [];
  for (let i = 0; i < n; i++) {
    const nameLen = buf.readUInt16LE(p + 28), extra = buf.readUInt16LE(p + 30), note = buf.readUInt16LE(p + 32), at = buf.readUInt32LE(p + 42);
    const f = { name: buf.toString('utf8', p + 46, p + 46 + nameLen), nameRaw: buf.subarray(p + 46, p + 46 + nameLen), flags: buf.readUInt16LE(p + 8), method: buf.readUInt16LE(p + 10), time: buf.readUInt32LE(p + 12), crc: buf.readUInt32LE(p + 16), size: buf.readUInt32LE(p + 24), attr: buf.readUInt32LE(p + 38) };
    const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
    f.raw = buf.subarray(start, start + buf.readUInt32LE(p + 20));
    out.push(f); p += 46 + nameLen + extra + note;
  }
  return out;
}
export const unpack = f => f.method === 8 ? zlib.inflateRawSync(f.raw) : f.raw;
export function writeZip(files) {
  const body = [], dir = []; let at = 0;
  for (const f of files) {
    const name = f.nameRaw || Buffer.from(f.name, 'utf8'), h = Buffer.alloc(30), c = Buffer.alloc(46), flags = f.flags & ~8; // 大小直接写在前面，不用后置说明
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(flags, 6); h.writeUInt16LE(f.method, 8); h.writeUInt32LE(f.time, 10); h.writeUInt32LE(f.crc, 14); h.writeUInt32LE(f.raw.length, 18); h.writeUInt32LE(f.size, 22); h.writeUInt16LE(name.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(flags, 8); c.writeUInt16LE(f.method, 10); c.writeUInt32LE(f.time, 12); c.writeUInt32LE(f.crc, 16); c.writeUInt32LE(f.raw.length, 20); c.writeUInt32LE(f.size, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(f.attr, 38); c.writeUInt32LE(at, 42);
    body.push(h, name, f.raw); dir.push(c, name); at += 30 + name.length + f.raw.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...body, d, e]);
}
const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export const crc32 = b => { let c = ~0; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };

/* ---------- 读正文 ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = s => [...s.matchAll(/&(#x?[0-9a-f]+|\w+);|[\ud800-\udbff][\udc00-\udfff]|[\s\S]/gi)].map(m => !m[1] ? m[0] : m[1][0] === '#' ? String.fromCodePoint(/x/i.test(m[1][1]) ? parseInt(m[1].slice(2), 16) : +m[1].slice(1)) : ENT[m[1]] ?? m[0]);
const encode = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const attr = (tag, name) => (tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1];
// 整个留在原处的东西，和页面上怎么叫它
const KEEP = { 'w:drawing': '图', 'w:pict': '图', 'w:object': '对象', 'mc:AlternateContent': '图', 'm:oMath': '公式', 'm:oMathPara': '公式', 'w:footnoteReference': '脚注', 'w:endnoteReference': '尾注', 'w:commentReference': '批注', 'w:sym': '符号', 'w:tab': '制表符', 'w:br': '换行', 'w:ptab': '制表符', 'w:cr': '换行', 'w:noBreakHyphen': '连字符', 'w:softHyphen': '连字符' };
const SILENT = new Set(['w:del', 'w:moveFrom', 'w:pPr', 'w:rPr', 'w:sectPr', 'w:tblPr', 'w:tcPr', 'w:trPr', 'w:tblGrid', 'w:sdtPr', 'w:rubyPr', 'w:rt']);

// 返回段落列表。atoms 是这段里的字和占位物，按先后排好
export function readBody(xml, styles = {}) {
  const re = /<!--[\s\S]*?-->|<(\/?)([\w:.-]+)([^>]*?)(\/?)>/g, paras = [], links = {};
  let m, p = null, run = null, field = 0, inResult = 0, table = null, tables = 0;
  const tcs = []; // 表格可以套表格
  const skipTo = (name, from) => { // 跳过整个元素，返回结束位置
    const r = new RegExp(`<(/?)${name}(?=[\\s>/])([^>]*?)(/?)>`, 'g'); r.lastIndex = from; let d = 0, x;
    while ((x = r.exec(xml))) { if (x[3]) { if (!d) return r.lastIndex; } else if (x[1]) { if (!--d) return r.lastIndex; } else d++; }
    throw new Error('文档结构不完整：' + name);
  };
  const thing = (kind, start, end, label) => p && p.atoms.push({ kind, label, start, end });
  while ((m = re.exec(xml))) {
    const [all, close, name, rest, self] = m, at = m.index;
    if (!name) continue;
    if (name === 'w:tbl') { if (close) table = tcs.pop() ?? null; else { tcs.push(table); table = { id: tables++, row: -1, col: -1 }; } continue; }
    if (name === 'w:tr' && !close) { if (table) { table.row++; table.col = -1; } continue; }
    if (name === 'w:tc' && !close) { if (table) table.col++; continue; }
    if (name === 'w:p' && !self) {
      if (close) { if (p) { p.end = re.lastIndex; paras.push(p); p = null; } }
      else p = { start: at, atoms: [], style: '', level: null, field: field > 0, cell: table && { ...table } };
      continue;
    }
    if (close) { if (name === 'w:r') run = null; continue; }
    if (name === 'w:pPr' && !self && p) {
      const end = skipTo(name, at), t = xml.slice(at, end); p.style = attr((t.match(/<w:pStyle[^>]*>/) || [''])[0], 'w:val') || '';
      const lv = attr((t.match(/<w:outlineLvl[^>]*>/) || [''])[0], 'w:val'); p.level = lv != null ? +lv : styles[p.style]?.level ?? null; re.lastIndex = end; continue;
    }
    if (name === 'w:r') { run = { up: false }; continue; }
    if (name === 'w:rPr' && run && !self) { const end = skipTo(name, at); run.up = /<w:vertAlign[^>]*w:val="(super|sub)script"/.test(xml.slice(at, end)); re.lastIndex = end; continue; }
    if (name === 'w:fldChar') {
      const t = attr(rest, 'w:fldCharType');
      if (t === 'begin') { if (!field++ && p) p.open = { at, text: '', n: p.atoms.length }; }
      else if (t === 'separate') { if (field === 1) inResult = 1; }
      else if (t === 'end') { field = Math.max(0, field - 1); if (!field) { inResult = 0; if (p?.open) { thing('引用', p.open.at, re.lastIndex, p.open.text); p.open = null; } } }
      continue;
    }
    if (name === 'w:fldSimple' && !self) { const end = skipTo(name, at); thing('引用', at, end, plain(xml.slice(at, end))); re.lastIndex = end; continue; }
    if (SILENT.has(name)) { if (!self) re.lastIndex = skipTo(name, at); continue; }
    if (name === 'w:instrText') { if (!self) re.lastIndex = skipTo(name, at); continue; }
    if (KEEP[name]) {
      const end = self ? re.lastIndex : skipTo(name, at), body = xml.slice(at, end);
      if (!field) thing(KEEP[name], at, end, name.startsWith('m:') ? [...body.matchAll(/<m:t[^>]*>([^<]*)<\/m:t>/g)].map(x => decode(x[1]).join('')).join('') : attr((body.match(/<a:blip[^>]*>|<v:imagedata[^>]*>/) || [''])[0], 'r:(?:embed|id)') || '');
      re.lastIndex = end; continue;
    }
    if (name === 'w:t' && !self) {
      const from = re.lastIndex, end = xml.indexOf('</w:t>', from), text = decode(xml.slice(from, end));
      if (field) { if (inResult && p?.open) p.open.text += text.join(''); }
      else if (p) { const node = { tag: at, from, end, up: !!run?.up }; for (const c of text) p.atoms.push({ c, node }); }
      re.lastIndex = end + 6;
    }
  }
  return paras;
}
const plain = s => [...s.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map(x => decode(x[1]).join('')).join('');

function readStyles(xml) {
  const out = {};
  for (const m of xml.matchAll(/<w:style [\s\S]*?<\/w:style>/g)) {
    const id = attr(m[0].slice(0, m[0].indexOf('>') + 1), 'w:styleId'), name = attr((m[0].match(/<w:name[^>]*>/) || [''])[0], 'w:val') || '', lv = attr((m[0].match(/<w:outlineLvl[^>]*>/) || [''])[0], 'w:val');
    const h = name.match(/^heading (\d)|^标题 ?(\d)/i);
    if (id) out[id] = { name, level: lv != null ? +lv : h ? +(h[1] || h[2]) - 1 : null };
  }
  return out;
}

/* ---------- 打开一份文档 ---------- */
export function openDocx(buf) {
  const files = readZip(buf), get = n => files.find(f => f.name === n), main = get('word/document.xml');
  if (!main) throw new Error('这个文件里没有 Word 正文');
  const xml = unpack(main).toString('utf8'), styles = get('word/styles.xml') ? readStyles(unpack(get('word/styles.xml')).toString('utf8')) : {};
  const paras = readBody(xml, styles); let refs = false, first = true;
  const out = paras.map((p, i) => {
    const things = []; let text = '';
    for (const a of p.atoms) { if (a.c !== undefined) text += a.c; else { things.push({ kind: a.kind, label: a.label }); text += `⟦${things.length}⟧`; } }
    const bare = text.replace(/⟦\d+⟧/g, '').trim(), stop = /[。！？!?；;]$/.test(bare), name = styles[p.style]?.name || '';
    let type = 'p';
    if (p.field || /^toc|目录/i.test(name)) type = 'fixed';
    else if (p.cell) type = 'cell';
    else if (!bare) type = 'blank';
    else if (/^参\s*考\s*文\s*献/.test(bare) && bare.length < 10) { type = 'head'; refs = true; }
    else if (/^(title|标题)$/i.test(name) || (first && bare.length < 60 && !stop && p.level == null)) type = 'title';
    else if (p.level != null && p.level < 9 && !(stop && bare.length > 40)) { type = 'head'; refs = false; } // 正文错用了标题样式的，还当正文
    else if (refs || /^\[\d+\]/.test(bare)) type = 'ref';
    else if (/^caption|题注/i.test(name) || (/^(图|表|Figure|Table)\s*\d/i.test(bare) && !stop && bare.length < 80)) type = 'note';
    else if (bare.length < 40 && !stop && /^(第.{1,3}[章节]|[一二三四五六七八九十]+、|[（(][一二三四五六七八九十]+[)）]|\d+(\.\d+)*[\s、.])/.test(bare)) type = 'head';
    if (bare && type !== 'fixed') first = false;
    const s = type === 'p' ? split(text) : text ? [text] : [];
    return { type, things, cell: p.cell, s: s.map((o, k) => ({ id: `${i}-${k}`, o })) };
  });
  return { files, xml, paras, view: out };
}
// 断句：引号、括号跟着前一句；Fig. 1、et al. 里的点不算句号；占位符不拆开
export function split(text) {
  const t = text.replace(/\b(Fig|Figs|Eq|Eqs|Sec|Tab|Ref|al|vs|cf|e\.g|i\.e|etc|Dr|No)\.(?=[\s,])/gi, '$1\u2024');
  return (t.match(/(?:[^。！？!?.]|\.(?!\s+[A-Z]|\s*$))+(?:[。！？!?]+|\.)?[”’"」）)]*(?:⟦\d+⟧(?=$|[^。！？!?.，,；;]*$))*\s*|[\s\S]/g) || [t]).reduce((r, x) => { if (r.length && !/[\p{L}\p{N}]/u.test(x.replace(/⟦\d+⟧/g, ''))) r[r.length - 1] += x; else r.push(x); return r; }, []).map(x => x.replace(/\u2024/g, '.'));
}

/* ---------- 改 ---------- */
export const cut = s => s.match(/⟦\d+⟧|[\ud800-\udbff][\udc00-\udfff]|[\s\S]/g) || [];
export function ops(A, B) { // 最少改动：留下的字原地不动，这样加粗、上标都跟着留下
  const n = A.length, m = B.length, T = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1)), out = [];
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = A[i] === B[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
  let i = 0, j = 0;
  while (i < n || j < m) { if (i < n && j < m && A[i] === B[j]) { i++; j++; } else if (i < n && (j >= m || T[i + 1][j] >= T[i][j + 1])) out.push(['-', i++]); else out.push(['+', i, B[j++]]); }
  return out;
}
export const marks = s => (s.match(/⟦\d+⟧/g) || []).join('');
// edits: [{ id, to }]。返回 { buffer, done:[id], refused:[{id, why}] }
export function applyEdits(doc, edits) {
  const change = new Map(), done = [], refused = []; // 文字节点 → 新内容
  const byPara = new Map(); for (const e of edits) { const k = +e.id.split('-')[0]; (byPara.get(k) || byPara.set(k, []).get(k)).push(e); }
  for (const [k, list] of byPara) {
    const v = doc.view[k], p = doc.paras[k]; if (!v) { list.forEach(e => refused.push({ id: e.id, why: '没有这一句' })); continue; }
    let pos = 0; const at = {}; for (const s of v.s) { const a = cut(s.o); at[s.id] = [pos, a, s.o]; pos += a.length; }
    for (const e of list) {
      const hit = at[e.id]; if (!hit) { refused.push({ id: e.id, why: '没有这一句' }); continue; }
      const [from, A, o] = hit; if (e.to === o) continue;
      if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(e.to) || /[\n\r\t]/.test(e.to)) { refused.push({ id: e.id, why: '改后的句子里有换行或看不见的字符' }); continue; }
      if (marks(o) !== marks(e.to)) { refused.push({ id: e.id, why: '句子里的图、公式、脚注或引用少了，或者换了顺序' }); continue; }
      const plan = []; let bad = false;
      const L = ops(A, cut(e.to));
      for (let q = 0; q < L.length; q++) {
        const [op, i, c] = L[q];
        if (op === '-') { plan.push(['-', p.atoms[from + i]]); continue; }
        // 新字放哪：先看这一处被删掉的字，再看前一个、后一个；不放进上标下标里
        const near = []; let want = i - 1;
        for (let r = q - 1; r >= 0; r--) { if (L[r][0] === '+' && L[r][1] === i) continue; if (L[r][0] === '-' && L[r][1] === want) { near.push(['after', p.atoms[from + want]]); want--; } else break; }
        const B = p.atoms[from + i - 1], C = p.atoms[from + i];
        const gone = near.find(x => x[1]?.node); const b = B?.node && from + i > 0 ? ['after', B] : null, f = C?.node ? ['before', C] : null;
        const spot = gone && !gone[1].node.up ? gone : b && !b[1].node.up ? b : f && !f[1].node.up ? f : gone || b || f;
        if (!spot) { bad = true; break; } plan.push(['+', spot[1], c, spot[0]]);
      }
      if (bad) { refused.push({ id: e.id, why: '紧挨着图或公式的地方插不进文字' }); continue; }
      const ins = new Map();
      for (const x of plan) {
        if (x[0] === '-') { change.set(x[1].node, 1); x[1].gone = true; }
        else { const key = x[3] === 'after' ? 'tail' : 'lead'; x[1][key] = (x[1][key] || '') + x[2]; change.set(x[1].node, 1); }
      }
      done.push(e.id);
    }
  }
  const nodes = [...change.keys()].sort((a, b) => b.from - a.from); let xml = doc.xml;
  const text = new Map(nodes.map(n => [n, '']));
  for (const p of doc.paras) for (const a of p.atoms) if (a.node && text.has(a.node)) { text.set(a.node, text.get(a.node) + (a.lead || '') + (a.gone ? '' : a.c) + (a.tail || '')); }
  for (const n of nodes) { const t = text.get(n); xml = xml.slice(0, n.tag) + `<w:t xml:space="preserve">${encode(t)}` + xml.slice(n.end); }
  for (const p of doc.paras) for (const a of p.atoms) { delete a.gone; delete a.lead; delete a.tail; }
  const raw = Buffer.from(xml, 'utf8');
  const files = doc.files.map(f => f.name !== 'word/document.xml' || !nodes.length ? f : { ...f, method: 8, raw: zlib.deflateRawSync(raw), size: raw.length, crc: crc32(raw) });
  return { buffer: writeZip(files), xml, done, refused };
}
// 图片：占位物的 label 是关系编号，换成压缩包里的文件
export function mediaOf(doc, rid) {
  const r = doc.files.find(f => f.name === 'word/_rels/document.xml.rels'); if (!r) return null;
  const tag = (unpack(r).toString('utf8').match(/<Relationship [^>]*>/g) || []).find(t => attr(t, 'Id') === rid), to = tag && attr(tag, 'Target');
  const f = to && doc.files.find(x => x.name === (to.startsWith('/') ? to.slice(1) : 'word/' + to)); return f ? { name: f.name, data: unpack(f) } : null;
}
