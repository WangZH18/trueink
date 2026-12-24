// 各格式的过关测试：按顺序来，前一关不过就停。
// 用法：node test/formats.mjs [你自己的论文.tex/.zip/.md/.txt/.doc/.wps/.pdf]
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { crc32, marks, openDocx, readZip, unpack, writeZip } from '../docx.mjs';
import { convert } from '../doc.mjs';
import { formatOf } from '../formats.mjs';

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
const zip = o => writeZip(Object.entries(o).map(([name, t]) => { const raw = Buffer.from(t); return { name, flags: 0x800, method: 0, time: 0, crc: crc32(raw), size: raw.length, attr: 0, raw }; }));

if (mine) { // 用户自己的论文
  const x = open(mine, fs.readFileSync(mine)), n = all(x.doc).length; console.log(`读到 ${n} 句正文${x.doc.note ? '。' + x.doc.note : ''}`);
  if (x.F.ext.includes('.pdf') || x.F.outExt) { const r = x.F.apply(x.doc, shakeAll(x.doc)); openDocx(r.buffer); console.log(`通过：改了 ${r.done.length} 句${r.refused.length ? `，${r.refused.length} 句没改` : ''}`); if (process.env.KEEP_OUT) fs.writeFileSync(process.env.KEEP_OUT, r.buffer); }
  else { assert.ok(x.F.apply(x.doc, []).buffer.equals(x.buf) || /zip$/i.test(mine), '什么都不改，存出来却不一样'); const r = shake(x); console.log(`通过：改了 ${r.done.length} 句${r.refused.length ? `，${r.refused.length} 句没改：${[...new Set(r.refused.map(y => y.why))].join('；')}` : ''}`); if (process.env.KEEP_OUT) fs.writeFileSync(process.env.KEEP_OUT, r.buffer); }
  process.exit(0);
}
const tex = open('paper.tex', read('paper.tex')), md = open('paper.md', read('paper.md')), txt = open('paper.txt', read('paper.txt')), pdf = open('paper.pdf', read('paper.pdf'));
const GATES = [
  ['LaTeX、Markdown、纯文本：什么都不改，存出来一个字节不差', () => { for (const x of [tex, md, txt]) assert.ok(x.F.apply(x.doc, []).buffer.equals(x.buf), x.name); }],
  ['每一句都改，再读回来：改的对，没改的一个字没动', () => { let n = 0; for (const x of [tex, md, txt]) { const r = shake(x); assert.equal(r.refused.length, 0, x.name + JSON.stringify(r.refused)); n += r.done.length; } return `${n} 句`; }],
  ['LaTeX：公式、表格、代码、不认得的环境、注释、\\end{document} 后面的字，不给 AI 改，也没动', () => {
    const s = all(tex.doc).map(s => s.o).join('\n'); for (const t of ['不能动', '老师说', '份数 ', '排出来', '\\']) assert.ok(!s.includes(t), t);
    const a = tex.buf.toString(), b = text(tex.F.apply(tex.doc, shakeAll(tex.doc))); const keep = t => [...t.matchAll(/\\begin\{(equation|tabular|lstlisting|unknownenv)\}[\s\S]*?\\end\{\1\}|%.*|\$[^$]*\$|\\(?:cite|ref|label|footnote|bibitem)\{[^}]*\}/g)].map(m => m[0]).filter(t => !/^% ?(&|A)/.test(t)); const B = keep(b.replace(/\\%/g, '')); assert.deepEqual(B, keep(a.replace(/\\%/g, '')));
  }],
  ['LaTeX：只换那几个字，加粗还是加粗，特殊符号自动转义', () => {
    assert.match(text(swap(tex, '不方便', '很麻烦')), /自己做饭\\textbf\{很麻烦\}，/); assert.match(text(swap(tex, '约 5%', '约 5% & 6_a')), /约 5\\% \\& 6\\_a。/);
    assert.equal(text(swap(tex, '80 份', '80 多份')), tex.buf.toString().replace('80 份', '80 多份'));
  }],
  ['LaTeX：命令后面直接接字，不会变成另一个命令', () => { const r = swap(tex, '⟦1⟧ 排版', '⟦1⟧排版'); assert.match(text(r), /\\LaTeX\{\}排版/); const q = swap(tex, '⟦1⟧ 由', '⟦1⟧[注]由'); assert.match(text(q), /\\sys\{\}\s*\[注\]由/); }],
  ['LaTeX：英文稿子里的引号和破折号照它原来的写法', () => { const x = open('a.tex', Buffer.from("\\section{A}\nWe call it ``good'' work. It is new.\n")); assert.match(text(swap(x, 'It is new', 'It is “new”')), /It is ``new''\./); }],
  ['LaTeX 项目（.zip）：找得到主文件和各章，只有改过的那章变了', () => {
    const b = { 'thesis/main.tex': '\\documentclass{ctexbook}\\begin{document}\\input{chapters/one}\\include{chapters/two.tex}\\end{document}', 'thesis/chapters/one.tex': '\\chapter{绪论}\n第一章写了背景。\n', 'thesis/chapters/two.tex': '\\chapter{方法}\n第二章写了方法。\n', 'thesis/old.tex': '没用到的文件。', 'thesis/图.png': 'x' }, x = open('p.zip', zip(b));
    assert.deepEqual(all(x.doc).map(s => s.o), ['第一章写了背景。', '第二章写了方法。']); const z = readZip(swap(x, '写了方法', '介绍方法').buffer);
    assert.deepEqual(z.map(f => f.name), Object.keys(b)); for (const f of z) assert.equal(unpack(f).toString(), f.name.endsWith('two.tex') ? '\\chapter{方法}\n第二章介绍方法。\n' : b[f.name]);
    assert.throws(() => formatOf('a.tex').open(Buffer.from(b['thesis/main.tex'])), /打包成 \.zip/);
  }],
  ['Markdown：标题、列表、表格、代码、公式、链接、脚注都在原处', () => {
    const s = all(md.doc).map(s => s.o).join('\n'); for (const t of ['不能动。', '附录', '186', 'http', '**', '`', '某某']) assert.ok(!s.includes(t), t);
    assert.match(text(swap(md, '不方便', '很麻烦')), /\*\*很麻烦\*\*/); assert.match(text(swap(md, '两种', '这 2*3 种')), /^- 这 2\\\*3 种\*车型\*/m); assert.equal(text(swap(md, '第二行', '第 2 行')), md.buf.toString().replace('第二行', '第 2 行'));
  }],
  ['会弄乱排版的改动，只退回那一句', () => {
    const x = open('a.md', Buffer.from('正文一句。\n\n另外一句。\n')), r = x.F.apply(x.doc, [{ id: '0-0', to: '# 正文一句。' }, { id: '1-0', to: '另一句。' }]); assert.deepEqual(r.done, ['1-0']); assert.match(r.refused[0].why, /排版符号/); assert.equal(text(r), '正文一句。\n\n另一句。\n');
    const s = idOf(tex.doc, '我调查了'); assert.match(tex.F.apply(tex.doc, [{ id: s.id, to: s.o.replace(marks(s.o), '') }]).refused[0].why, /引用少了/);
  }],
  ['GBK 编码、Windows 换行的老文件：存回去还是原来的编码和换行', () => {
    const b = Buffer.from('d5fdcec4d2bbbee4bbb0a1a30d0ab5dab6fed0d0d2b2cac7d5fdcec4a1a30d0a', 'hex'), x = open('a.txt', b); assert.ok(x.F.apply(x.doc, []).buffer.equals(b));
    const r = swap(x, '也是', '还是'); assert.equal(new TextDecoder('gbk').decode(r.buffer), '正文一句话。\r\n第二行还是正文。\r\n'); assert.match(swap(x, '也是', '𠮷').refused[0].why, /GBK/);
  }],
  ['PDF：按段读出来，页眉页码去掉，跨页的一句接得上', () => {
    const s = flat(pdf.doc); assert.equal(pdf.doc.view[0].type, 'title'); assert.ok(!s.some(t => /某大学|^\d$/.test(t)), '页眉还在'); assert.ok(s.includes('车的容量是 80 份，这个数是食堂给的，如果还是按照固定路线去送，就会有的车装不下，有的车跑空，这样既浪费了人力，也让老人等得更久。所以要研究怎么安排路线。'), s.join('\n')); assert.equal(pdf.doc.view.at(-1).type, 'ref');
  }],
  ['PDF：存出来的对照表写着第几页、原句、改后', () => { const r = swap(pdf, '本文打算用', '本文采用'), v = openDocx(r.buffer).view; assert.deepEqual(v.filter(x => x.type === 'cell').map(x => x.s[0].o), ['页', '原句', '改后', '2', '本文打算用启发式算法来求解。', '本文采用启发式算法来求解。']); }],
  ['打不开的文件，说得清为什么', () => {
    assert.throws(() => formatOf('a.caj'), /还不认 \.caj 文件/); assert.throws(() => open('a.pdf', Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Kids[3 0 R]>>endobj 3 0 obj<</Type/Page>>endobj')), /扫描件/);
    assert.throws(() => open('a.pdf', Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj trailer<</Encrypt 9 0 R>>')), /加了密/); assert.throws(() => open('a.zip', zip({ 'a.txt': 'x' })), /没有 \.tex/); assert.throws(() => open('a.doc', Buffer.from('hello, world')), /不是能读的/); assert.throws(() => open('a.zip', Buffer.from('x')), /打不开/);
  }],
  ['老 Word：转成 .docx 再改', () => {
    const src = fs.readFileSync(path.join(DIR, '..', 'fixture.docx')), same = open('a.wps', src); assert.ok(same.doc.keep.buf.equals(src)); // 里面其实是 .docx
    if (!convert(Buffer.from('{\\rtf1 test}'), '.rtf')) return '这台电脑上没有 Word、WPS、LibreOffice，转换没测';
    const x = open('a.doc', read('paper.doc')); assert.equal(x.doc.keep.ext, '.docx'); const v = openDocx(swap(x, '越来越多了', '不断增加').buffer).view; assert.ok(v.some(p => p.s.some(s => s.o.includes('现在老年人不断增加'))));
  }],
];
let n = 0;
for (const [name, run] of GATES) {
  try { const x = run(); console.log(`✓ 第 ${++n} 关  ${name}${x ? `（${x}）` : ''}`); }
  catch (e) { console.log(`✗ 第 ${n + 1} 关  ${name}\n  ${String(e.message).slice(0, 900)}\n停在这里，后面的不测。`); process.exit(1); }
}
console.log('各格式全部通过。');
