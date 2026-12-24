// 编一份“整篇正文放在表格大格子里”的开题报告（内容全是编的），学校的模板常这样。form() 返回 .docx
import { writeZip, crc32 } from '../docx.mjs';
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const run = (t, pr = '') => `<w:r>${pr && `<w:rPr>${pr}</w:rPr>`}<w:t xml:space="preserve">${t}</w:t></w:r>`, up = t => run(t, '<w:vertAlign w:val="superscript"/>');
const p = (t, pr = '') => `<w:p>${pr && `<w:pPr>${pr}</w:pPr>`}${t.startsWith('<') ? t : t && run(t)}</w:p>`, IN = '<w:ind w:firstLineChars="200" w:firstLine="480"/><w:jc w:val="both"/>', MID = '<w:jc w:val="center"/>', RIGHT = '<w:jc w:val="right"/>';
const tc = (body, { span = 1, merge = '' } = {}) => `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${merge && (merge === 'start' ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>')}</w:tcPr>${body}</w:tc>`;
const tbl = (grid, rows, style = 'a3') => `<w:tbl><w:tblPr><w:tblStyle w:val="${style}"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tblGrid>${grid.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.map(r => `<w:tr>${r.join('')}</w:tr>`).join('')}</w:tbl>`;
const small = rows => tbl([3000, 3000, 3000], rows.map(r => r.map(t => tc(p(t, MID)))));
export const LONG = '现在食堂中午排队很长，很多同学要等二十分钟才能打到饭。我调查了 3 个食堂';
const body = [
  p('题 目：  校园食堂窗口安排优化研究', '<w:pStyle w:val="mid"/>'),
  p('学院：    专业：    学生姓名：    学号：'),
  tbl([1500, 3000, 1500, 3000], [
    [tc(p('课题类型', MID)), tc(p('应用研究'), { span: 3 })],
    [tc(p('起止时间', MID)), tc(p('2026 年 3 月')), tc(p('指导教师', MID)), tc('<w:p/>')],
    [tc([
      p('文献综述：'), p('1 研究背景与问题的提出'),
      p(run(LONG) + up('[1]') + run('，发现窗口数量是固定的，不会跟着人数变化。如果还是按老办法安排，就会有的窗口没人，有的窗口排很长。'), IN),
      p(run('我打算用 ') + '<m:oMath><m:r><m:t>λ</m:t></m:r></m:oMath>' + run(' 表示每分钟到达的人数，然后来估计等待时间。'), IN),
      p('表 1 各窗口的到达人数', MID), small([['窗口', '最多', '最少'], ['甲', '18', '6'], ['乙', '15', '4']]),
      p('（1）高峰期：一天里排队人数最多的一个小时。', IN), p('', IN),
      p('参考文献'), p('[1] 王某某. 排队问题研究综述[J]. 某某学报, 2024.'),
    ].join(''), { span: 4 })],
    [tc(p('研究内容', MID), { merge: 'start' }), tc(p('首先统计每个窗口每十分钟来了多少人，然后算出每个窗口平均要等多久。') + p('接着比较几种安排办法，看哪一种办法等的时间最短，成本也不会增加太多。'), { span: 3 })],
    [tc(p(''), { merge: 'more' }), tc(p('最后找一个食堂试一个星期，把试之前和试之后的等待时间放在一起比，看看这个安排办法到底有没有用，同学们满不满意。'), { span: 3 })],
    [tc(p('指导教师意见：') + p('') + p('签字：            年    月    日', RIGHT), { span: 4 })],
  ]),
  p('现在这一段在表格外面，和平常一样改。', IN),
  p('表 2 几种安排办法的比较', MID),
  tbl([2000, 7000], [[tc(p('办法')), tc(p('特点'))], [tc(p('固定窗口')), tc(p('窗口数量一直不变，管理起来比较简单，但是现在高峰期的时候排队会很长，低峰期的时候又有很多窗口闲着，浪费人力。'))]], 'mid0'),
  p('下面是同时比较的两篇文章。', IN),
  tbl([3000, 3000, 3000], [[tc(p('比较')), tc(p('甲文')), tc(p('乙文'))], [tc(p('不足')), tc(p('只考虑了一个食堂的情况，没有考虑同学们会在几个食堂之间来回走，所以现在算出来的等待时间比真实的要短。')), tc(p('考虑了几个食堂，但是假设每个窗口打饭一样快，和真实情况差得比较远，现在还没有人用真实数据检验过。'))]]),
].join('');
const styles = `<w:styles ${NS}><w:style w:type="paragraph" w:default="1" w:styleId="a"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="mid"><w:name w:val="居中"/><w:basedOn w:val="a"/><w:pPr><w:jc w:val="center"/></w:pPr></w:style><w:style w:type="table" w:styleId="a3"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(x => `<w:${x} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join('')}</w:tblBorders></w:tblPr></w:style><w:style w:type="table" w:styleId="mid0"><w:name w:val="居中表"/><w:basedOn w:val="a3"/><w:pPr><w:jc w:val="center"/></w:pPr></w:style></w:styles>`;
const T = 'application/vnd.openxmlformats-officedocument.wordprocessingml.', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
export const pack = xml => writeZip(Object.entries({
  '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${T}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${T}styles+xml"/></Types>`,
  '_rels/.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}officeDocument" Target="word/document.xml"/></Relationships>`,
  'word/_rels/document.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}styles" Target="styles.xml"/></Relationships>`,
  'word/styles.xml': styles, 'word/document.xml': `<w:document ${NS}><w:body>${xml}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="851" w:footer="992" w:gutter="0"/></w:sectPr></w:body></w:document>`,
}).map(([name, x]) => { const raw = Buffer.from(HEAD + x); return { name, flags: 0x800, method: 0, time: 0x58210000, crc: crc32(raw), size: raw.length, attr: 0, raw }; }));
export const form = () => pack(body), table = (grid, rows) => pack(tbl(grid, rows.map(r => r.map(t => tc(p(t))))));
