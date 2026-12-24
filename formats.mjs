// 认得哪些格式：只留改得稳的三种。加一种格式：写一个自己的文件，再在这张表里加一行。
//   open(buf, 文件名)  → { view, … }，view 的样子见 docx.mjs；读不了就抛出一句中文说明
//   apply(doc, edits)  → { buffer, done, refused }，edits 是 [{ id, to, o }]
//   media(doc, 名字)   → { name, data }，没有图就不写
import path from 'node:path';
import { openDocx, applyEdits, mediaOf } from './docx.mjs';
import { openMd, applyMd } from './md.mjs';
import { openTxt, applyTxt } from './txt.mjs';

export const FORMATS = [
  { ext: ['.docx'], open: openDocx, apply: applyEdits, media: mediaOf },
  { ext: ['.md', '.markdown'], open: openMd, apply: applyMd },
  { ext: ['.txt'], open: openTxt, apply: applyTxt },
];
export const EXTS = FORMATS.flatMap(f => f.ext);
// 不收的格式，说清楚怎么办。首页也用这几句；'' 是没单独写的
const OLD = '这是老格式，改不了。请用 Word 或 WPS 打开它，另存为 .docx 再放进来';
export const WHY = { '.doc': OLD, '.wps': OLD, '.pdf': 'PDF 改不了，请放 Word 原稿（.docx）', '': '只能改 Word（.docx）、.md 和 .txt' };
export function formatOf(file) {
  const e = path.extname(file).toLowerCase(), f = FORMATS.find(x => x.ext.includes(e));
  if (!f) throw new Error(WHY[e] || WHY['']);
  return f;
}
export const readable = v => v.map(p => p.s.map(s => s.o).join('')).filter(Boolean).join('\n'); // 要求文件只要文字
