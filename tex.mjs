// LaTeX：单个 .tex，或者整个项目的 .zip（Overleaf 里点“下载源文件”得到的就是）
//
// 只有认得的文字才给 AI 改。公式、引用、不认得的命令和环境都整个留在原处：宁可少改，不能编译不过。
import zlib from 'node:zlib';
import { crc32, readZip, unpack, writeZip } from './docx.mjs';
import { CJK, applySource, applyText, decodeText, openText, toBuffer, toView } from './source.mjs';

const set = s => new Set(s.split(' '));
// 里面的字可以改的命令
const STYLE = set('textbf textit textsl textsc textsf textrm textup textmd textnormal emph underline uline uuline uwave dashuline song hei kai fang CJKfamily');
const SECOND = set('textcolor colorbox'); // 第二个参数才是文字
// 不显示、不打断句子的命令，连参数一起跳过
const QUIET = set('label index glsadd nocite vspace hspace noindent indent newpage clearpage cleardoublepage pagebreak nopagebreak linebreak nolinebreak smallskip medskip bigskip centering raggedright raggedleft flushbottom raggedbottom maketitle tableofcontents listoffigures listoftables frontmatter mainmatter backmatter appendix pagestyle thispagestyle pagenumbering setcounter addtocounter stepcounter refstepcounter setlength addtolength addcontentsline phantomsection bibliographystyle bibliography printbibliography newcommand renewcommand providecommand newenvironment renewenvironment DeclareMathOperator newtheorem theoremstyle graphicspath markboth markright protect relax null hfill vfill hfil vfil baselineskip selectfont linespread onehalfspacing doublespacing singlespacing balance bf it rm sf tt sc sl em bfseries itshape rmfamily sffamily ttfamily scshape slshape upshape mdseries normalfont tiny scriptsize footnotesize small normalsize large Large LARGE huge Huge heiti songti kaishu fangsong lishu youyuan zihao fontsize color xspace allowbreak sloppy fussy ignorespaces unskip FloatBarrier IEEEpeerreviewmaketitle IEEEPARstart balance');
const HEADS = /^(bi)?(part|chapter|section|subsection|subsubsection|paragraph|subparagraph)$/i;
const TEXTENV = /^(document|abstract|.*abstract.*|zhaiyao|quote|quotation|verse|center|flushleft|flushright|itemize|enumerate|description|compactitem|compactenum|inparaenum|spacing|sloppypar|multicols|acknowledge?ments?|thanks|proof|.*(theorem|lemma|proposition|corollary|definition|remark|example|assumption|conjecture|claim))\*?$/i;
const MATHENV = /^(equation|align|gather|multline|flalign|alignat|eqnarray|math|displaymath|dmath|subequations|split|cases|.*matrix)\*?$/, CODEENV = /^(verbatim|lstlisting|minted|comment|filecontents|Verbatim|alltt)\*?$/;
const ACCENT = { "'": '\u0301', '`': '\u0300', '^': '\u0302', '"': '\u0308', '~': '\u0303', '=': '\u0304', '.': '\u0307' };

const skipComment = (t, i) => { const n = t.indexOf('\n', i); return n < 0 ? t.length : n + 1; };
function match(t, i, open, close, end = t.length) { // i 在左括号上，返回右括号后面的位置
  let d = 0; for (let j = i; j < end; j++) { const c = t[j]; if (c === '\\') j++; else if (c === '%') j = skipComment(t, j) - 1; else if (c === open) d++; else if (c === close && !--d) return j + 1; else if (open === '[' && c === '{') { j = match(t, j, '{', '}', end) - 1; if (j < 0) return -1; } }
  return -1;
}
function argsAt(t, i, end) { const out = []; for (;;) { const o = t[i]; if (o !== '{' && o !== '[') break; const e = match(t, i, o, o === '{' ? '}' : ']', end); if (e < 0) break; out.push({ o, from: i + 1, to: e - 1 }); i = e; if (o === '{' && out.length === 1 && t.slice(out[0].from, e - 1) === '' && t[i] === '[') break; } // \sys{} 后面的 [ 是正文
  return { args: out, end: i }; }
function findEnd(t, name, i, end) { // 从 \begin 后面找到对应的 \end
  const re = /\\(begin|end)\s*\{([^}]*)\}|(?<!\\)%.*/g, code = CODEENV.test(name); re.lastIndex = i; let d = 1, m;
  if (code) { const e = t.indexOf(`\\end{${name}}`, i); return e < 0 || e > end ? null : { at: e, to: e + name.length + 6 }; }
  while ((m = re.exec(t)) && m.index < end) if (m[2] === name && !(d += m[1] === 'begin' ? 1 : -1)) return { at: m.index, to: re.lastIndex };
  return null;
}
const strip = t => t.replace(/(?<!\\)%.*/g, m => ' '.repeat(m.length));

function readFile(files, k, paras, seen, find) {
  const t = files[k].text; seen.add(k); let cur = null, theorems = new Set([...t.matchAll(/\\(?:newtheorem|newenvironment)\*?\s*\{([^}]+)\}/g)].map(m => m[0].includes('newtheorem') ? m[1] : ''));
  const flush = (type = 'p') => {
    const p = cur; cur = null; if (!p) return; while (p.length && p[p.length - 1].c === ' ') p.pop();
    if (!p.length || type === 'p' && !p.some(a => a.c !== undefined && a.c !== ' ' || ['公式', '图'].includes(a.kind))) return; paras.push({ type, atoms: p, file: k });
  };
  const put = a => (cur ||= []).push(a), char = (c, from, to) => { const l = cur?.[cur.length - 1]; if (c === ' ' && (!l || l.c === ' ')) return; put({ c, from, to }); }, thing = (kind, label, from, to) => put({ kind, label: String(label || '').replace(/\s+/g, ' ').slice(0, 60), from, to });
  const block = (kind, from, to) => { flush(); paras.push({ type: 'blank', atoms: [{ kind, label: kind, from, to }], file: k }); };
  const only = (type, a) => { flush(); walk(a.from, a.to); flush(type); };
  function walk(i, end) {
    while (i < end) {
      const c = t[i];
      if (c === '%') { i = skipComment(t, i); const m = /^[ \t]*(\r?\n)?/.exec(t.slice(i, i + 300)); if (m[1]) flush(); i += m[0].length; continue; }
      if (/\s|\ufeff/.test(c)) {
        let j = i; while (j < end && /\s|\ufeff/.test(t[j])) j++; const w = t.slice(i, j);
        if (/\n[^\n]*\n/.test(w) || /\r[^\n\r]*\r(?!\n)/.test(w)) flush(); else { const l = cur?.[cur.length - 1]; if (!(w.includes('\n') && l?.c && CJK.test(l.c) && CJK.test(t[j] || ''))) char(' ', i, j); } i = j; continue;
      }
      if (c === '$') {
        const dd = t[i + 1] === '$'; let j = i + (dd ? 2 : 1); while (j < end && !(t[j] === '$' && (!dd || t[j + 1] === '$'))) j += t[j] === '\\' ? 2 : 1; const e = Math.min(end, j + (dd ? 2 : 1));
        if (dd) block('公式', i, e); else thing('公式', t.slice(i + 1, j), i, e); i = e; continue;
      }
      if (c === '{' || c === '}') { i++; continue; }
      if (c === '~') { char(' ', i, i + 1); i++; continue; }
      if (c === '`' && t[i + 1] === '`') { char('“', i, i + 2); i += 2; continue; }
      if (c === "'" && t[i + 1] === "'") { char('”', i, i + 2); i += 2; continue; }
      if (c === '-' && t[i + 1] === '-') { const n = t[i + 2] === '-' ? 3 : 2; char(n === 3 ? '—' : '–', i, i + n); i += n; continue; }
      if ('&#^_'.includes(c)) { thing('符号', c, i, i + 1); i++; continue; }
      if (c !== '\\') { const u = String.fromCodePoint(t.codePointAt(i)); char(u, i, i + u.length); i += u.length; continue; }
      const m = /^\\([a-zA-Z@]+)(\*?)/.exec(t.slice(i, i + 80)), from = i;
      if (!m) { // 反斜杠加一个符号
        const s = t[i + 1] || ''; i += 2;
        if ('%&_#${}'.includes(s) && s) char(s, from, i); else if (s === '(' || s === '[') { const e = t.indexOf(s === '(' ? '\\)' : '\\]', i), to = e < 0 || e > end ? end : e + 2; if (s === '[') block('公式', from, to); else thing('公式', t.slice(i, to - 2), from, to); i = to; }
        else if (s === '\\') { if (t[i] === '*') i++; if (t[i] === '[') { const e = match(t, i, '[', ']', end); if (e > 0) i = e; } thing('换行', '', from, i); }
        else if (/[,;: \r\n]/.test(s)) char(' ', from, i);
        else if (ACCENT[s]) { const x = /^\s*(?:\{\s*(\\?[a-zA-Z])\s*\}|(\\?[a-zA-Z]))/.exec(t.slice(i, i + 12)), l = x && (x[1] || x[2]).replace('\\', ''); const u = l && (l + ACCENT[s]).normalize('NFC'); if (u && u.length === 1) { i += x[0].length; char(u, from, i); } else thing('命令', '', from, i); }
        continue;
      }
      const name = m[1]; i += m[0].length;
      if (name === 'verb' || name === 'lstinline') { let q = t[i]; if (q === '[') { i = match(t, i, '[', ']', end); q = t[i]; } const e = t.indexOf(q === '{' ? '}' : q, i + 1), to = e < 0 ? end : e + 1; thing('代码', t.slice(i + 1, to - 1), from, to); i = to; continue; }
      if (name === 'iffalse') { const e = t.indexOf('\\fi', i); i = e < 0 ? end : e + 3; continue; }
      if (name === 'def' || name === 'gdef' || name === 'edef') { const b = t.indexOf('{', i), e = b < 0 ? -1 : match(t, b, '{', '}', end); i = e < 0 ? end : e; continue; }
      if (name === 'let') { i += (/^\s*\\[a-zA-Z@]+\s*=?\s*(\\[a-zA-Z@]+|.)/.exec(t.slice(i, i + 200)) || [''])[0].length; continue; }
      if (name === 'par') { flush(); continue; }
      if (name === 'item') { flush(); while (/[ \t]/.test(t[i])) i++; if (t[i] === '[') { const e = match(t, i, '[', ']', end); if (e > 0) i = e; } continue; }
      if (name === 'begin' || name === 'end') {
        while (/[ \t]/.test(t[i])) i++; const e = match(t, i, '{', '}', end); if (e < 0) continue; const env = t.slice(i + 1, e - 1).trim(); i = e;
        if (name === 'end') { flush(); continue; }
        if (env === 'thebibliography') { const z = findEnd(t, env, i, end) || { at: end, to: end }; flush(); const at = [...strip(t.slice(i, z.at)).matchAll(/\\bibitem/g)].map(x => i + x.index); at.forEach((a, n) => { const g = argsAt(t, a + 8, z.at); walk(g.end, at[n + 1] ?? z.at); flush('ref'); }); i = z.to; continue; }
        if (TEXTENV.test(env) || theorems.has(env)) { flush(); i = argsAt(t, i, end).end; continue; }
        const z = findEnd(t, env, i, end) || { at: end, to: end }, kind = MATHENV.test(env) ? '公式' : CODEENV.test(env) ? '代码' : /figure|picture|tikz|pspicture/i.test(env) ? '图' : /tab|longtable/i.test(env) ? '表格' : /algorithm/i.test(env) ? '算法' : env;
        block(kind, from, z.to); // 图表名只显示，不改
        if (kind !== '代码') for (const x of strip(t.slice(i, z.at)).matchAll(/\\(?:bi)?caption\*?\s*(?=[[{])/g)) { const g = argsAt(t, i + x.index + x[0].length, z.at).args.find(a => a.o === '{'); if (g) only('note', g); }
        i = z.to; continue;
      }
      while (HEADS.test(name) && /\s/.test(t[i]) && t[i + 1] === '{') i++;
      const g = argsAt(t, i, end), braces = g.args.filter(a => a.o === '{');
      if (HEADS.test(name) && braces.length) { only('head', braces[0]); i = g.end; continue; }
      if (/^(title|ctitle)$/.test(name) && braces.length) { only(paras.some(p => p.type === 'title') ? 'note' : 'title', braces[0]); i = g.end; continue; }
      if (/abstract|zhaiyao/i.test(name) && braces.length) { flush(); walk(braces[0].from, braces[0].to); flush(); i = g.end; continue; }
      if (/^(input|include|subfile|subfileinclude)$/.test(name)) { flush(); const f = braces.length ? t.slice(braces[0].from, braces[0].to) : (/^\s*(\S+)/.exec(t.slice(i, i + 200)) || [])[1]; i = braces.length ? g.end : i + (/^\s*\S+/.exec(t.slice(i, i + 200)) || [''])[0].length; const n = f && find(f.trim(), k); if (n >= 0 && !seen.has(n)) readFile(files, n, paras, seen, find); continue; }
      if (STYLE.has(name) && braces.length) { i = braces[0].from; continue; } // 花括号自己会被跳过
      if (SECOND.has(name) && braces.length > 1) { i = braces[1].from; continue; }
      const blank = /^[ \t]*/.exec(t.slice(i, i + 40))[0].length; // 没有参数的命令会吃掉后面的空格
      if (QUIET.has(name)) { i = g.args.length ? g.end : i + blank; continue; }
      const to = i = g.end, first = braces[0] ? t.slice(braces[0].from, braces[0].to) : '';
      if (/^l?dots$|^textellipsis$/.test(name)) { i = g.args.length ? to : to + blank; char('…', from, i); }
      else if (/cite/i.test(name)) thing('引用', `[${first}]`, from, to);
      else if (/ref$/i.test(name)) thing('引用', first, from, to);
      else if (/^(footnote|footnotetext|footnotemark|thanks|marginpar|endnote)$/.test(name)) thing('脚注', '', from, to);
      else if (/^(url|href|path|doi)$/.test(name)) thing('链接', braces.length > 1 ? t.slice(braces[1].from, braces[1].to) : first, from, to);
      else if (name === 'includegraphics') thing('图', '', from, to);
      else thing('命令', first || name, from, to);
    }
  }
  const s = strip(t), b = s.search(/\\begin\s*\{document\}/), e = s.search(/\\end\s*\{document\}/);
  if (b < 0 && /\\documentclass/.test(s)) return;
  if (b >= 0) { const h = /\\title\s*(?=[[{])/.exec(s.slice(0, b)); if (h) { const a = argsAt(t, h.index + h[0].length, b).args.find(x => x.o === '{'); if (a) only('title', a); } }
  walk(b < 0 ? 0 : b, e < 0 ? t.length : e); flush();
}
const lang = {
  parse(files) {
    const paras = [], norm = n => n.replace(/\\/g, '/').replace(/(^|\/)\.\//g, '$1').replace(/\.tex$/i, ''), names = files.map(f => norm(f.name || '')), root = files.root || 0, base = names[root].replace(/[^/]*$/, '');
    readFile(files, root, paras, new Set(), (n, from) => { const w = norm(n); for (const d of [base, names[from].replace(/[^/]*$/, '')]) { const x = names.indexOf(d + w); if (x >= 0) return x; } return -1; }); return paras;
  },
  encode(c, f) {
    const west = f.west ??= !/\p{Script=Han}/u.test(f.text);
    if ('%&_#${}'.includes(c)) return '\\' + c;
    if (c === '\\') return '\\textbackslash{}'; if (c === '~') return '\\textasciitilde{}'; if (c === '^') return '\\textasciicircum{}';
    return west ? { '“': '``', '”': "''", '–': '--', '—': '---', '…': '\\ldots{}' }[c] || c : c;
  },
  // \LaTeX 后面直接接字母会变成另一个命令；\\ 后面接 [ 会变成间距
  join: (a, b) => /\\[a-zA-Z@]+$/.test(a.slice(-60)) && /^[\p{L}@*[{]/u.test(b) || /(\\[a-zA-Z@]+\*?|\\\\\*?)\s*$/.test(a.slice(-60)) && /^\s*[[*]/.test(b) ? '{}' : '',
};
export function openTex(buf) {
  const files = [decodeText(buf)]; let doc, err; try { doc = openText(buf, lang); } catch (e) { err = e; }
  const inc = [...strip(files[0].text).matchAll(/\\(?:input|include|subfile)\s*\{([^}]+)\}/g)].map(m => m[1]);
  if (!doc) throw inc.length ? new Error(`正文在别的文件里（${inc.slice(0, 3).join('、')}${inc.length > 3 ? ' 等' : ''}）。把整个 LaTeX 文件夹打包成 .zip 再来`) : err;
  if (inc.length) doc.note = `还有 ${inc.length} 个用 \\input 引进来的文件没读到，要一起改就把整个文件夹打包成 .zip`;
  return doc;
}
export const applyTex = applyText;

/* ---------- 整个项目 ---------- */
export function openTexZip(buf) {
  let zip; try { zip = readZip(buf); } catch { throw new Error('这个 .zip 打不开，请重新打包'); }
  const pick = zip.filter(f => /\.tex$/i.test(f.name) && !/(^|\/)(__MACOSX|\.)/.test(f.name)); let total = 0; const files = [];
  if (!pick.length) throw new Error('这个 .zip 里没有 .tex 文件');
  for (const z of pick) { if ((total += z.size) > 5e7) throw new Error('这个项目里的 .tex 太大了'); if (z.method !== 0 && z.method !== 8) throw new Error('这个 .zip 的压缩方式不认得，请重新打包'); try { files.push({ ...decodeText(z.method ? zlib.inflateRawSync(z.raw, { maxOutputLength: 5e7 }) : Buffer.from(unpack(z))), name: z.name, zip: z }); } catch { /* 读不出来的留在原处 */ } }
  // 哪个是主文件：有 \documentclass 和正文；几个都有就看读出来的字谁多
  const roots = files.map((f, i) => i).filter(i => { const s = strip(files[i].text); return /\\documentclass/.test(s) && /\\begin\s*\{document\}/.test(s); });
  if (!roots.length) throw new Error('没找到主文件（带 \\documentclass 和 \\begin{document} 的那个 .tex）');
  const best = roots.map(r => { const l = Object.assign([...files], { root: r }); let n = 0; try { n = toView(lang.parse(l)).reduce((x, v) => x + (v.type === 'p' ? v.s.reduce((y, s) => y + s.o.length, 0) : 0), 0); } catch { /* 这个不行 */ } const f = files[r].name, main = /(^|\/)(main|thesis|paper|ms)\.tex$/i.test(f); return { l, n: main ? n * 1.5 : n }; }).sort((a, b) => b.n - a.n)[0];
  const paras = lang.parse(best.l), view = toView(paras); if (!view.some(v => v.type === 'p')) throw new Error('这个项目里没有找到正文');
  const l = { ...lang, parse: fs => lang.parse(Object.assign([...fs], { root: best.l.root })) };
  return { files, paras, view, lang: l, zip, main: files[best.l.root].name };
}
export function applyTexZip(doc, edits) {
  const r = applySource(doc, edits), now = new Map(r.files.map((f, i) => f.text === doc.files[i].text ? null : [f.zip, toBuffer(f)]).filter(Boolean));
  return { buffer: writeZip(doc.zip.map(z => { const b = now.get(z); return b ? { ...z, method: 8, raw: zlib.deflateRawSync(b), size: b.length, crc: crc32(b) } : z; })), done: r.done, refused: r.refused };
}
