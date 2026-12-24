# 生成测试用的开题报告（内容全是编的）：带标题样式、加粗、上标引用域、表格、图片、公式、脚注、超链接、文本框、目录、页眉页脚。
# 用法：python test/make-fixture.py   需要 python-docx 和 Pillow
import io, os, re, zipfile
from docx import Document
from docx.shared import Pt, Cm
from docx.oxml import parse_xml
from docx.oxml.ns import qn
from PIL import Image, ImageDraw
W='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"'
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'fixture.docx')
d=Document(); s=d.sections[0]; s.left_margin=s.right_margin=Cm(3); s.top_margin=s.bottom_margin=Cm(2.5)
s.header.paragraphs[0].text='某大学本科毕业论文开题报告'; s.footer.paragraphs[0].text='第 1 页'
n=d.styles['Normal']; n.font.name='Times New Roman'; n.font.size=Pt(12); n.element.rPr.rFonts.set(qn('w:eastAsia'),'宋体'); n.paragraph_format.line_spacing=1.5
def field(p,text,instr=' REF _Ref1 \\h ',up=True):
    for x in ('<w:fldChar w:fldCharType="begin"/>',f'<w:instrText xml:space="preserve">{instr}</w:instrText>','<w:fldChar w:fldCharType="separate"/>',f'<w:t>{text}</w:t>','<w:fldChar w:fldCharType="end"/>'):
        p._p.append(parse_xml(f'<w:r {W}>{"<w:rPr><w:vertAlign w:val=%ssuperscript%s/></w:rPr>"%(chr(34),chr(34)) if up else ""}{x}</w:r>'))
def math(t): return f'<m:oMath {W}><m:r><m:t>{t}</m:t></m:r></m:oMath>'
def para(): p=d.add_paragraph(); p.paragraph_format.first_line_indent=Pt(24); return p
d.add_paragraph('考虑需求波动的社区老年助餐配送路径优化研究',style='Title')
p=d.add_paragraph(style='Normal'); field(p,'目录第一行 1',' TOC \\o "1-3" ',False)
d.add_heading('一、选题背景',1)
p=para(); p.add_run('现在老年人越来越多了，很多老人自己做饭不方便，所以社区开始搞'); r=p.add_run('助餐配送'); r.bold=True; p.add_run('。我调查了本市 3 个社区食堂，发现每天要送的份数不固定'); field(p,'[1]'); p.add_run('，结果见表 1。如果还是按固定路线送，就会有的车装不下，有的车跑空。')
d.add_paragraph('表 1 各食堂的配送份数',style='Caption')
t=d.add_table(rows=3,cols=3); t.style='Table Grid'
for i,row in enumerate([('食堂','最多一天','最少一天'),('甲','186','120'),('乙','154','92')]):
    for j,c in enumerate(row): t.cell(i,j).text=c
t.cell(1,0).merge(t.cell(2,0))
d.add_heading('二、研究内容与方法',1)
im=Image.new('RGB',(480,200),'white'); g=ImageDraw.Draw(im); g.line([(40,160),(180,60),(320,110),(440,30)],fill='black',width=5); b=io.BytesIO(); im.save(b,'PNG'); b.seek(0)
p=d.add_paragraph(); p.alignment=1; p.add_run().add_picture(b,width=Cm(8))
d.add_paragraph('图 1 固定路线示意',style='Caption')
p=para(); p.add_run('我打算用 '); p._p.append(parse_xml(math('x_ij'))); p.add_run(' 表示车辆是否从 i 开到 j，然后用启发式算法来求解。目标函数如下。')
d.add_paragraph()._p.append(parse_xml(f'<m:oMathPara {W}><m:oMath><m:r><m:t>min ∑ c_ij x_ij</m:t></m:r></m:oMath></m:oMathPara>'))
p=para(); p.add_run('车的容量是 80 份'); p._p.append(parse_xml(f'<w:r {W}><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="2"/></w:r>')); p.add_run('，这个数是食堂给的。A&B 两种车型都要考虑 <5% 的损耗。')
d.add_heading('参考文献',1); p=d.add_paragraph(); p._p.append(parse_xml(f'<w:bookmarkStart {W} w:id="9" w:name="_Ref1"/>')); p.add_run('[1]'); p._p.append(parse_xml(f'<w:bookmarkEnd {W} w:id="9"/>')); p.add_run(' 李某某. 车辆路径问题研究综述[J]. 某某学报, 2022.')
tmp=io.BytesIO(); d.save(tmp)
z=zipfile.ZipFile(tmp); o=zipfile.ZipFile(OUT,'w',zipfile.ZIP_DEFLATED)
for i in z.infolist():
    x=z.read(i)
    if i.filename=='[Content_Types].xml': x=x.replace(b'</Types>',b'<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/></Types>')
    if i.filename=='word/_rels/document.xml.rels': x=x.replace(b'</Relationships>',b'<Relationship Id="rIdF" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/></Relationships>')
    o.writestr(i,x)
o.writestr('word/footnotes.xml',f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:footnotes {W}><w:footnote w:type="separator" w:id="0"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="1"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote><w:footnote w:id="2"><w:p><w:r><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> 由食堂提供，未经测量。</w:t></w:r></w:p></w:footnote></w:footnotes>'); o.close(); print(OUT)
