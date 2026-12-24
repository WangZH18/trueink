# 生成 PDF 样例（内容全是编的）。用法：python test/make-samples.py   需要 reportlab
import os
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
pdfmetrics.registerFont(UnicodeCIDFont('STSong-Light')); F='STSong-Light'
c=canvas.Canvas(os.path.join(os.path.dirname(os.path.abspath(__file__)),'samples','paper.pdf'),pagesize=(595,842),invariant=1)
def page(n,rows):
    c.setFont(F,9); c.drawCentredString(297,800,'某大学本科毕业论文'); c.drawCentredString(297,40,str(n))
    for x,y,size,t in rows: c.setFont(F,size); c.drawString(x,y,t)
    c.showPage()
L=lambda s,n=34:[s[i:i+n] for i in range(0,len(s),n)]
page(1,[(130,740,18,'社区老年助餐配送路径优化研究'),(90,700,14,'一、选题背景'),
 (114,670,12,'现在老年人越来越多了，很多老人自己做饭不方便，所以社区开始搞'),(90,650,12,'助餐配送。我调查了本市 3 个社区食堂，发现每天要送的份数不固定。'),
 (114,630,12,'车的容量是 80 份，这个数是食堂给的，如果还是按照固定路线去送，'),(90,610,12,'就会有的车装不下，有的车跑空，这样既浪费了人力，也让老人等得更')])
page(2,[(90,740,12,'久。所以要研究怎么安排路线。'),(90,700,14,'二、研究方法'),(114,670,12,'本文打算用启发式算法来求解。')])
page(3,[(90,740,14,'参考文献'),(90,710,12,'[1] 李某某. 车辆路径问题研究综述[J]. 某某学报, 2022.')])
c.save()
