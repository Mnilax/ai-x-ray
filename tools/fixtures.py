"""Generate original test documents and a synthetic client trace. Run from project root."""
from pathlib import Path
import sys, io, base64, json, subprocess, csv
sys.path.insert(0,'.cache/fixtures')
import pymupdf as pdf
from PIL import Image, ImageDraw, ImageFont
from pptx import Presentation
from pptx.util import Inches as inch
from pptx.chart.data import ChartData
from pptx.enum.chart import XL_CHART_TYPE
from docx import Document
from docx.shared import Inches
from openpyxl import Workbook
from openpyxl.drawing.image import Image as ExcelImage

out=Path('public/samples')
im=Image.new('RGB',(1400,654),'white')
d=ImageDraw.Draw(im)
font=lambda s,b=False: ImageFont.truetype('arialbd.ttf' if b else 'arial.ttf',s)
series=[32,48,41,59,53,70,64,78,97,81,73,88]
for i in range(5):
    y=540-i*120
    d.line((90,y,1399,y), fill='#e1e6f0',width=3)
    d.text((0,y-18),str(i*25),fill='#536077',font=font(31))
for i,n in enumerate(series):
    x=103+i*108
    y=540-round(4.8*n)
    d.rounded_rectangle((x,y,x+77,547),9,fill='#2547ee' if n==97 else '#94adff')
    d.text((x+38,y-28),str(n),anchor='mm',font=font(34,True),fill='#162c68')
    d.text((x+38,600),'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()[i],anchor='mm',font=font(32),fill='#50607a')
buf=io.BytesIO()
im.save(buf,'PNG')
doc=pdf.open()
for n in range(1,102):
    p=doc.new_page(width=600,height=550)
    def write(x,y,t,s=16,b=False,c=(.10,.14,.21)):
        p.insert_text((x,y),t,fontsize=s,fontname='hebo' if b else 'helv',color=c)
    if n<=100:
        write(40,52,'NORTHLINE     /     FINANCE',14,True,(.15,.28,.92))
        write(480,52,'FY 2025',15,True)
        write(40,115,'Monthly revenue' if n==1 else f'Operating notes   /   {n:02}',36,True)
        write(40,150,'Net sales by month, USD millions' if n==1 else f'Control record NL-{n:03}  |  Validated',19)
        if n==1:
            p.insert_image(pdf.Rect(40,191,560,434),stream=buf.getvalue())
        else:
            write(40,240,'This page contains only searchable text.',17)
        write(40,506,'Annual report     /     Northline',14)
        write(525,506,f'{n:02}',14,True)
    if n in (100,101):
        doc.save(out/f'Northline-{n}.pdf',garbage=4,deflate=True)
doc.save('tests/locked.pdf',encryption=pdf.PDF_ENCRYPT_AES_256,owner_pw='fixture',user_pw='fixture')
prs=Presentation()
for j in range(2):
    slide=prs.slides.add_slide(prs.slide_layouts[6])
    slide.shapes.add_textbox(inch(.6),inch(.4),inch(8),inch(1)).text='Northline   /   Monthly revenue' if not j else 'Regional sales   /   Q1'
    if j==0:
        slide.shapes.add_picture(io.BytesIO(buf.getvalue()),inch(.6),inch(2),inch(8.7))
    else:
        data=ChartData()
        data.categories=['North','East','South']
        data.add_series('Net sales',(18,30,23))
        slide.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED,inch(.6),inch(2),inch(8.7),inch(4),data)
prs.save(out/'Briefing.pptx')
word=Document()
word.add_heading('Northline memo',0)
word.add_paragraph('Fiscal year 2025. All amounts in USD millions.')
word.add_picture(io.BytesIO(buf.getvalue()),width=Inches(6))
word.add_paragraph('Which month had the highest revenue?')
word.save(out/'Memo.docx')
wb=Workbook()
for i,n in enumerate([2001,1001]):
    sheet=wb.active if not i else wb.create_sheet()
    sheet.title=['Orders','Returns'][i]
    sheet.append(['ID','Amount','Memo'])
    for k in range(1,n):sheet.append([f'R{k}',k*3,'Sample, row'])
    if i:sheet.add_image(ExcelImage(io.BytesIO(buf.getvalue())),'D4')
wb.save(out/'Orders.xlsx')
with open(out/'Orders.csv','w',encoding='utf8',newline='') as f:
    cw=csv.writer(f)
    cw.writerow(['ID','Amount','Memo'])
    for n in range(1,1002):cw.writerow([f'R{n}',3*n,'Two\nlines' if n==500 else 'Sample, row'])
def ff(*args):
    return subprocess.check_output(['ffmpeg','-loglevel','error','-y',*map(str,args)])
clip=out/'Signal.mp4'
ff('-f','lavfi','-i','color=c=0x101c3f:s=768x432:r=24:d=8','-f','lavfi','-i','sine=frequency=440:duration=8','-vf',r"drawgrid=w=48:h=48:t=1:c=0x293867,drawbox=x=0:y=0:w=768:h=432:c=0xf26436:t=fill:enable='between(t,2.25,2.45)',drawtext=font=Arial:text='SIGNAL    /    01':x=42:y=44:fontsize=22:fontcolor=white,drawtext=font=Arial:text='%{pts\:hms}':x=42:y=344:fontsize=32:fontcolor=white,drawtext=font=Arial:text='●':x='360+295*sin(t*2)':y='180+80*cos(t*3)':fontsize=70:fontcolor=0x88ffdb",'-af',"volume=0.1:enable='not(between(t,2.25,2.45))'",'-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',clip)
url=lambda b,m:'data:'+m+';base64,'+base64.b64encode(b).decode()
trace=[]
for i,(a,b,fps,times,audio) in enumerate([(0,3,1,[0,1,2],True),(2,2.5,8,[2,2.125,2.25,2.375],False),(5,7,1,[5,6],True)]):
    meta=dict(execution='client',call_id=f'sample_{i+1}',status='completed')
    trace.append(dict(type='video_read_call',video_id='signal',start_seconds=a,end_seconds=b,modalities=['frames','audio'] if audio else ['frames'],frames=dict(fps=fps,size=dict(width=384,height=216)),**meta))
    result=dict(frames=[dict(timestamp_seconds=t,image_url=url(ff('-ss',t,'-i',clip,'-frames:v','1','-vf','scale=384:216','-f','mjpeg','pipe:1'),'image/jpeg')) for t in times])
    if audio:
        path=Path('.cache')/'sound.wav'
        ff('-ss',a,'-i',clip,'-t',b-a,'-ar','16000','-ac','1',path)
        result['audio']=dict(start_seconds=a,audio_url=url(path.read_bytes(),'audio/wav'))
    trace.append(dict(type='video_read_call_output',output=result,**meta))
(out/'Signal.json').write_text(json.dumps(trace))
