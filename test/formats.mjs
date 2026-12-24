// 各格式的过关测试：按顺序来，前一关不过就停。
// 用法：node test/formats.mjs [你自己的论文.md/.txt]，.docx 用 test/gates.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { EXTS, formatOf } from '../formats.mjs';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'samples'), read = n => fs.readFileSync(path.join(DIR, n)), mine = process.argv[2];
const open = (name, buf) => { const F = formatOf(name); return { F, name, buf, doc: F.open(buf, name) }; };
const all = d => d.view.flatMap(v => v.type === 'p' ? v.s : []), flat = d => d.view.map(v => v.s.map(s => s.o).join(''));
const idOf = (d, t) => { const s = all(d).find(s => s.o.includes(t)); assert.ok(s, '没读到：' + t); return s; };
const swap = (x, from, to) => { const s = idOf(x.doc, from); return x.F.apply(x.doc, [{ id: s.id, to: s.o.replace(from, to) }]); };
const text = r => r.buffer.toString('utf8');
// 每一句都改一下，这样才压得出问题
const shakeAll = d => { const L = all(d).filter(s => /\p{L}/u.test(s.o)), west = !L.some(s => /\p{Script=Han}/u.test(s.o)); return L.map(s => ({ id: s.id, to: s.o.replace(/^(\s*)([\p{L}\p{N}])/u, west ? '$1New 5% & A_1 “x” $2' : '$1改 5% & A_1 $2').replace(/([。.!？]?\s*)$/, west ? ' (test)$1' : '（测）$1') })); };
function shake(x) {
  const e = shakeAll(x.doc), r = x.F.apply(x.doc, e), back = x.F.open(r.buffer, x.name), want = new Map(e.filter(i => r.done.includes(i.id)).map(i => [i.id, i.to]));
  const even = s => s.replace(/\s+/g, '');
  assert.deepEqual(flat(back).map(even), x.doc.view.map(v => even(v.s.map(s => want.get(s.id) ?? s.o).join('')))); assert.deepEqual(back.view.map(v => v.things), x.doc.view.map(v => v.things)); return { ...r, e };
}

if (mine) { // 用户自己的论文
  const x = open(mine, fs.readFileSync(mine)), n = all(x.doc).length; console.log(`读到 ${n} 句正文`);
  assert.ok(x.F.apply(x.doc, []).buffer.equals(x.buf), '什么都不改，存出来却不一样'); const r = shake(x);
  console.log(`通过：改了 ${r.done.length} 句${r.refused.length ? `，${r.refused.length} 句没改：${[...new Set(r.refused.map(y => y.why))].join('；')}` : ''}`); if (process.env.KEEP_OUT) fs.writeFileSync(process.env.KEEP_OUT, r.buffer);
  process.exit(0);
}
const md = open('paper.md', read('paper.md')), txt = open('paper.txt', read('paper.txt'));
const GATES = [
  ['Markdown、纯文本：什么都不改，存出来一个字节不差', () => { for (const x of [md, txt]) assert.ok(x.F.apply(x.doc, []).buffer.equals(x.buf), x.name); }],
  ['每一句都改，再读回来：改的对，没改的一个字没动', () => { let n = 0; for (const x of [md, txt]) { const r = shake(x); assert.equal(r.refused.length, 0, x.name + JSON.stringify(r.refused)); n += r.done.length; } return `${n} 句`; }],
  ['Markdown：标题、列表、表格、代码、公式、链接、脚注都在原处', () => {
    const s = all(md.doc).map(s => s.o).join('\n'); for (const t of ['不能动。', '附录', '186', 'http', '**', '`', '某某']) assert.ok(!s.includes(t), t);
    assert.match(text(swap(md, '不方便', '很麻烦')), /\*\*很麻烦\*\*/); assert.match(text(swap(md, '两种', '这 2*3 种')), /^- 这 2\\\*3 种\*车型\*/m); assert.equal(text(swap(md, '第二行', '第 2 行')), md.buf.toString().replace('第二行', '第 2 行'));
  }],
  ['会弄乱排版的改动，只退回那一句', () => {
    const x = open('a.md', Buffer.from('正文一句。\n\n另外一句。\n')), r = x.F.apply(x.doc, [{ id: '0-0', to: '# 正文一句。' }, { id: '1-0', to: '另一句。' }]); assert.deepEqual(r.done, ['1-0']); assert.match(r.refused[0].why, /排版符号/); assert.equal(text(r), '正文一句。\n\n另一句。\n');
    const s = all(md.doc).find(s => /⟦/.test(s.o)); assert.match(md.F.apply(md.doc, [{ id: s.id, to: s.o.replace(/⟦\d+⟧/, '') }]).refused[0].why, /引用少了/);
  }],
  ['长论文里有一句会弄乱排版：只退那一句，不让人干等', () => {
    const x = open('a.md', Buffer.from(Array.from({ length: 400 }, (_, i) => `第 ${i} 段第一句。这是第二句。这是第三句。`).join('\n\n') + '\n')), e = all(x.doc).map((s, i) => ({ id: s.id, to: i === 600 ? '# ' + s.o : s.o.replace('。', '了。') })), t = Date.now(), r = x.F.apply(x.doc, e);
    assert.deepEqual(r.refused.map(y => y.id), ['200-0']); assert.equal(r.done.length, 1199); assert.ok(Date.now() - t < 3000, `等了 ${Date.now() - t} 毫秒`);
  }],
  ['GBK 编码、Windows 换行的老文件：存回去还是原来的编码和换行', () => {
    const b = Buffer.from('d5fdcec4d2bbbee4bbb0a1a30d0ab5dab6fed0d0d2b2cac7d5fdcec4a1a30d0a', 'hex'), x = open('a.txt', b); assert.ok(x.F.apply(x.doc, []).buffer.equals(b));
    const r = swap(x, '也是', '还是'); assert.equal(new TextDecoder('gbk').decode(r.buffer), '正文一句话。\r\n第二行还是正文。\r\n'); assert.match(swap(x, '也是', '𠮷').refused[0].why, /GBK/);
  }],
  ['只收 Word、.md、.txt；别的格式说清楚怎么办', () => {
    assert.deepEqual(EXTS, ['.docx', '.md', '.markdown', '.txt']);
    for (const n of ['a.doc', 'a.wps', 'A.DOC']) assert.throws(() => formatOf(n), /另存为 \.docx/, n);
    assert.throws(() => formatOf('a.pdf'), /PDF 改不了[^]*Word 原稿/); for (const n of ['a.tex', 'a.zip', 'a.caj', 'a.rtf', 'a']) assert.throws(() => formatOf(n), /只能改 Word（\.docx）、\.md 和 \.txt/, n);
    assert.throws(() => open('a.docx', read('paper.txt')), /不是能读的 \.docx/);
    for (const f of ['pdf.mjs', 'tex.mjs', 'doc.mjs']) assert.ok(!fs.existsSync(path.join(DIR, '../..', f)), f + ' 还在');
  }],
  ['改名成 .docx 的老 Word、扫描件之类，不会卡住，也不会存出坏文件', () => { for (const b of [Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.from('%PDF-1.4'), Buffer.alloc(0), Buffer.from('PK\x03\x04')]) assert.throws(() => open('a.docx', b), /\.docx/); assert.throws(() => open('a.txt', Buffer.alloc(0)), /没有找到正文/); }],
];
let n = 0;
for (const [name, run] of GATES) {
  try { const x = run(); console.log(`✓ 第 ${++n} 关  ${name}${x ? `（${x}）` : ''}`); }
  catch (e) { console.log(`✗ 第 ${n + 1} 关  ${name}\n  ${String(e.message).slice(0, 900)}\n停在这里，后面的不测。`); process.exit(1); }
}
console.log('各格式全部通过。');
