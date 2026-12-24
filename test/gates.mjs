// 过关测试：按顺序来，前一关不过就停，不测后面的。
// 用法：node test/gates.mjs [你自己的论文.docx]
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { openDocx, applyEdits, readZip, writeZip, crc32, unpack, marks } from '../docx.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), mine = process.argv[2];
const src = fs.readFileSync(mine || path.join(HERE, 'fixture.docx'));
const every = (xml, tag) => xml.match(new RegExp(`<${tag}[ >][\\s\\S]*?</${tag}>`, 'g')) || [];
const bones = xml => xml.replace(/<w:t(?: [^>]*)?>[^<]*<\/w:t>/g, '<T/>'); // 去掉文字后剩下的骨架
const all = d => d.view.flatMap(v => v.type === 'p' ? v.s : []);
const body = d => d.view.flatMap(v => v.s.map(s => s.o));

// 把每一句都改掉：换掉第一个字，句号前加几个字。这样才压得出问题
function shake(doc) {
  const edits = all(doc).filter(s => /[\p{L}]/u.test(s.o)).map(s => ({ id: s.id, to: s.o.replace(/^(\s*)[\p{L}\p{N}]/u, '$1改<&').replace(/([。.!？]?\s*)$/, '（测）$1') })).filter(e => !/⟦\d+⟧（测）/.test(e.to));
  return { edits, out: applyEdits(doc, edits) };
}
const doc = openDocx(src), { edits, out } = shake(doc), back = openDocx(out.buffer);

const GATES = [
  ['打开再存，什么都不改，内容完全一样', () => {
    const a = readZip(src), b = readZip(applyEdits(doc, []).buffer);
    assert.deepEqual(b.map(f => f.name), a.map(f => f.name)); a.forEach((f, i) => assert.ok(unpack(f).equals(unpack(b[i])), f.name));
  }],
  ['文字改对了，没改的句子一个字没动', () => {
    assert.ok(edits.length, '这份文档里没有找到正文'); const want = new Map(edits.filter(e => out.done.includes(e.id)).map(e => [e.id, e.to]));
    assert.equal(back.view.length, doc.view.length);
    doc.view.forEach((v, i) => assert.equal(back.view[i].s.map(s => s.o).join(''), v.s.map(s => want.get(s.id) ?? s.o).join('')));
  }],
  ['排版：除了文字，正文结构不变；样式、页眉页脚等文件一样', () => {
    assert.equal(bones(out.xml), bones(doc.xml));
    const b = readZip(out.buffer); readZip(src).forEach((f, i) => f.name === 'word/document.xml' || assert.ok(unpack(f).equals(unpack(b[i])), f.name));
  }],
  ['表格：行、列、边框不变；数据、短格子一个字节不动，只有格子里的正文会改', () => {
    const a = every(doc.xml, 'w:tbl'), b = every(out.xml, 'w:tbl'), cut = (x, p) => x.slice(p.start, p.end); if (!mine) { assert.ok(a.length); assert.deepEqual(b, a); } assert.deepEqual(b.map(bones), a.map(bones));
    doc.view.forEach((v, i) => v.cell && v.type !== 'p' && assert.equal(cut(out.xml, back.paras[i]), cut(doc.xml, doc.paras[i]))); return `${new Set(doc.view.filter(v => v.cell).map(v => v.cell.id)).size} 个`;
  }],
  ['图片：位置、大小、文件都不变', () => {
    const a = every(doc.xml, 'w:drawing'), b = every(out.xml, 'w:drawing'); if (!mine) assert.ok(a.length); assert.deepEqual(b, a); return `${a.length} 张`;
  }],
  ['公式：内容不变，行内公式还在原来的句子里', () => {
    const a = every(doc.xml, 'm:oMath'), b = every(out.xml, 'm:oMath'); if (!mine) assert.ok(a.length); assert.deepEqual(b, a);
    if (!mine) assert.match(back.view[17].s[0].o, /用 ⟦1⟧ 表示/); return `${a.length} 个`;
  }],
  ['脚注、自动编号的引用、目录：都不变', () => {
    const pick = x => x.match(/<w:(?:footnoteReference|endnoteReference|fldChar|bookmarkStart|bookmarkEnd|hyperlink)\b[^>]*>|<w:instrText[^>]*>[^<]*/g) || [];
    assert.deepEqual(pick(out.xml), pick(doc.xml)); assert.deepEqual(back.view.map(v => v.things), doc.view.map(v => v.things)); return `${pick(doc.xml).length} 处`;
  }],
  ['弄丢公式、引用、换了顺序，这句就不改', () => {
    const s = all(doc).find(s => marks(s.o)); if (!s) return '这份文档里没有，跳过';
    const r = applyEdits(doc, [{ id: s.id, to: s.o.replace(/⟦\d+⟧/, '') }]); assert.equal(r.done.length, 0); assert.match(r.refused[0].why, /公式/); assert.equal(r.xml, doc.xml);
  }],
  ['上标后面加字，不会变成上标；加粗的字还是加粗', () => {
    if (mine) return '只在自带的例子上测';
    const r = applyEdits(doc, [{ id: '3-0', to: '老年人口不断增加，许多老人自己做饭不便，社区因此开始提供助餐配送。' }, { id: '3-1', to: doc.view[3].s[1].o.replace('，结果', '，具体结果') }]);
    assert.match(r.xml, /<w:b\/>[\s\S]{0,60}<w:t[^>]*>助餐配送<\/w:t>/); assert.match(r.xml, /<w:t[^>]*>，具体结果见表 1。/);
  }],
  ['正文错用了标题样式，也当正文改；真标题还是标题', () => {
    if (mine) return '只在自带的例子上测';
    const as = (i, x) => { const p = doc.paras[i], t = doc.xml.slice(p.start, p.end).replace(/<w:pPr>[\s\S]*?<\/w:pPr>/, '').replace(/^<w:p([^>]*)>/, `<w:p$1><w:pPr><w:outlineLvl w:val="1"/></w:pPr>`); return x.slice(0, p.start) + t + x.slice(p.end); };
    const raw = Buffer.from(as(3, doc.xml)), v = openDocx(writeZip(doc.files.map(f => f.name === 'word/document.xml' ? { ...f, method: 0, raw, size: raw.length, crc: crc32(raw) } : f))).view;
    assert.equal(v[3].type, 'p'); assert.equal(v[3].s.length, doc.view[3].s.length); assert.deepEqual(v.map(x => x.type), doc.view.map(x => x.type)); assert.ok(v.some(x => x.type === 'head'));
  }],
];
let n = 0;
for (const [name, run] of GATES) {
  try { const x = run(); console.log(`✓ 第 ${++n} 关  ${name}${x ? `（${x}）` : ''}`); }
  catch (e) { console.log(`✗ 第 ${n + 1} 关  ${name}\n  ${String(e.message).slice(0, 600)}\n停在这里，后面的不测。`); process.exit(1); }
}
console.log(`全部通过。改了 ${out.done.length} 句${out.refused.length ? `，${out.refused.length} 句没改：${[...new Set(out.refused.map(r => r.why))].join('；')}` : ''}。`);
if (process.env.KEEP_OUT) fs.writeFileSync(process.env.KEEP_OUT, out.buffer);
