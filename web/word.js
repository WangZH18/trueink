// 读写 Word。需要 JSZip。
const FORMAT = { bodyFont: '宋体', bodyPt: 12, line: 1.5, headFont: '黑体', headPt: 16, marginTB: 2.5, marginLR: 3 };
async function readDocx(file) {
  const zip = await JSZip.loadAsync(file), xml = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
  return [...xml.getElementsByTagName('w:p')].map(p => [...p.getElementsByTagName('w:t')].map(t => t.textContent).join('')).filter(t => t.trim()).join('\n');
}
async function makeDocx(paras, fmt, tracked) {
  const f = { ...FORMAT, ...fmt }, x = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cm = v => Math.round(v * 567), when = new Date().toISOString().slice(0, 19) + 'Z'; let id = 1;
  const rpr = (font, pt) => `<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="${x(font)}"/><w:color w:val="000000"/><w:sz w:val="${Math.round(pt * 2)}"/><w:szCs w:val="${Math.round(pt * 2)}"/></w:rPr>`;
  const body = paras.map(p => {
    const head = p.type === 'head', title = p.type === 'title', ref = p.type === 'ref';
    const r = rpr(head || title ? f.headFont : f.bodyFont, title ? 18 : head ? f.headPt : f.bodyPt);
    const run = (t, tag = 't') => t ? `<w:r>${r}<w:${tag} xml:space="preserve">${x(t)}</w:${tag}></w:r>` : '';
    const mark = (kind, inner) => inner ? `<w:${kind} w:id="${id++}" w:author="AI 润色" w:date="${when}">${inner}</w:${kind}>` : '';
    const inner = p.parts.map(([before, after]) => !tracked || before === after ? run(after)
      : diff(before, after).map(([k, t]) => k === 0 ? run(t) : k < 0 ? mark('del', run(t, 'delText')) : mark('ins', run(t))).join('')).join('');
    const look = `<w:pPr>${head || title ? '<w:keepNext/>' : ''}<w:spacing w:before="${head || title ? 240 : 0}" w:after="${head || title ? 120 : 0}" w:line="${Math.round(f.line * 240)}" w:lineRule="auto"/>${title ? '<w:jc w:val="center"/>' : head || ref ? '' : '<w:ind w:firstLineChars="200" w:firstLine="480"/>'}${head ? '<w:outlineLvl w:val="0"/>' : ''}</w:pPr>`;
    return `<w:p>${look}${inner}</w:p>`;
  }).join('');
  const zip = new JSZip(), H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  zip.file('[Content_Types].xml', `${H}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file('_rels/.rels', `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file('word/document.xml', `${H}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${cm(f.marginTB)}" w:bottom="${cm(f.marginTB)}" w:left="${cm(f.marginLR)}" w:right="${cm(f.marginLR)}" w:header="851" w:footer="992" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
// 改前改后的差别：中文按字、英文和数字按词；中间只剩一个字相同时并成一处，读起来不碎。
function diff(a, b) {
  const cut = s => s.match(/⟦\d+⟧|[A-Za-z0-9.%]+|[^A-Za-z0-9.%]/g) || [], A = cut(a), B = cut(b), n = A.length, m = B.length;
  const T = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = A[i] === B[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
  const raw = []; let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { raw.push([0, A[i]]); i++; j++; }
    else if (j >= m || (i < n && T[i + 1][j] >= T[i][j + 1])) raw.push([-1, A[i++]]);
    else raw.push([1, B[j++]]);
  }
  const out = []; let del = '', ins = '', same = '', count = 0;
  const flush = () => { if (del) out.push([-1, del]); if (ins) out.push([1, ins]); del = ins = ''; };
  const settle = last => { if (!same) return; if ((del || ins) && count < 2 && !last) { del += same; ins += same; } else { flush(); out.push([0, same]); } same = ''; count = 0; };
  for (const [k, t] of raw) { if (k === 0) { same += t; count++; } else { settle(); if (k < 0) del += t; else ins += t; } }
  settle(true); flush();
  return out.reduce((r, [k, t]) => { const q = r[r.length - 1]; if (q && q[0] === k) q[1] += t; else r.push([k, t]); return r; }, []);
}
if (typeof module !== 'undefined') module.exports = { diff };
