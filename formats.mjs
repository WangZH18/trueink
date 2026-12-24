// 认得哪些格式。加一种格式：写一个自己的文件，再在这张表里加一行。
//   open(buf, 文件名)  → { view, … }，view 的样子见 docx.mjs；读不了就抛出一句中文说明
//                        结果里带 keep: { buf, ext } 的话，存下来的是它，以后按这个扩展名打开（老格式先转好）
//   apply(doc, edits)  → { buffer, done, refused }，edits 是 [{ id, to, o }]
//   media(doc, 名字)   → { name, data }，没有图就不写
//                        带 note 的话，是要告诉用户的一句话
//   outExt             → 存出来的扩展名，不写就和原文一样
//   tail               → 存出来的名字加什么，不写就是 _润色
import path from 'node:path';
import { openDocx, applyEdits, mediaOf } from './docx.mjs';
import { openOld } from './doc.mjs';
import { openTex, applyTex, openTexZip, applyTexZip } from './tex.mjs';
import { openMd, applyMd } from './md.mjs';
import { openTxt, applyTxt } from './txt.mjs';
import { openPdf, applyPdf } from './pdf.mjs';

export const FORMATS = [
  { ext: ['.docx'], name: 'Word', open: openDocx, apply: applyEdits, media: mediaOf },
  { ext: ['.doc', '.wps'], name: '老 Word 和 WPS', open: openOld, apply: applyEdits, media: mediaOf, outExt: '.docx' },
  { ext: ['.tex'], name: 'LaTeX', open: openTex, apply: applyTex },
  { ext: ['.zip'], name: 'LaTeX 项目', open: openTexZip, apply: applyTexZip },
  { ext: ['.md', '.markdown'], name: 'Markdown', open: openMd, apply: applyMd },
  { ext: ['.txt'], name: '纯文本', open: openTxt, apply: applyTxt },
  { ext: ['.pdf'], name: 'PDF', open: openPdf, apply: applyPdf, outExt: '.docx', tail: '_修改对照表' },
];
export const EXTS = FORMATS.flatMap(f => f.ext);
export function formatOf(file) {
  const e = path.extname(file).toLowerCase(), f = FORMATS.find(x => x.ext.includes(e));
  if (!f) throw new Error(`还不认${e ? ' ' + e : '没有扩展名的'} 文件。现在能改的：${EXTS.join('、')}`);
  return f;
}
export const readable = v => v.map(p => p.s.map(s => s.o).join('')).filter(Boolean).join('\n'); // 要求文件只要文字
