"""Generate original, small, offline reference artwork for Openboard's sample board."""
from pathlib import Path
import math, shutil, subprocess
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public' / 'onboarding-demo'
OUT.mkdir(parents=True, exist_ok=True)
FONT = Path(r'C:\Windows\Fonts\segoeui.ttf')
BOLD = Path(r'C:\Windows\Fonts\segoeuib.ttf')
def font(px, bold=False):
    p = BOLD if bold else FONT
    return ImageFont.truetype(str(p), px) if p.exists() else ImageFont.load_default()

def study(n):
    w,h=960,600
    bg=Image.new('RGB',(w,h)); d=ImageDraw.Draw(bg)
    start,end=((237,232,212),(174,187,168)) if n==1 else ((46,64,72),(18,29,39))
    for y in range(h):
        t=y/(h-1); d.line((0,y,w,y),tuple(round(a+(b-a)*t) for a,b in zip(start,end)))
    if n==1:
        shadow=Image.new('RGBA',(w,h)); sd=ImageDraw.Draw(shadow);sd.ellipse((215,420,840,550),fill=(39,48,39,97)); shadow=shadow.filter(ImageFilter.GaussianBlur(30)); bg=Image.alpha_composite(bg.convert('RGBA'),shadow).convert('RGB');d=ImageDraw.Draw(bg)
        d.polygon([(290,205),(575,142),(740,257),(460,321)],fill='#e9e6d1')
        d.polygon([(290,205),(460,321),(460,505),(290,387)],fill='#829787')
        d.polygon([(460,321),(740,257),(740,445),(460,505)],fill='#314943')
        for k in range(8):
            x=485+k*30; y=316-k*6; d.polygon([(x,y),(x+9,y-2),(x+9,y+173),(x,y+175)],fill='#b6c4ad')
        d.ellipse((126,123,214,211),fill='#f9f4de')
        ink='#273933'
    else:
        ink='#d6e1d8'; d.line((72,485,888,485),fill='#526972',width=2)
        for x in range(125,900,120):d.line((x,115,x,485),fill='#425660',width=1)
        for r in (82,124,166):d.ellipse((477-r,294-r,477+r,294+r),outline='#718e94',width=2)
        d.polygon([(477,125),(647,295),(477,465),(307,295)],outline='#cad7c6',width=4)
        d.ellipse((465,282,489,306),fill='#d5c79d')
        d.line((477,294,647,295),fill='#d5c79d',width=3)
    d.text((48,43),'FIELD NOTES',font=font(19,True),fill=ink)
    d.text((48,535),'01  /  Form and light' if n==1 else '02  /  Geometry and rhythm',font=font(19),fill=ink)
    d.text((870,43),f'0{n}',font=font(22,True),fill=ink,anchor='rt')
    bg.save(OUT/f'study-{n}.png',optimize=True)

study(1); study(2)
ffmpeg=shutil.which('ffmpeg')
if not ffmpeg: raise RuntimeError('FFmpeg is needed to regenerate the bundled practice clip')
W,H,FPS=640,360,24
cmd=[ffmpeg,'-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-an','-c:v','libx264','-crf','24','-pix_fmt','yuv420p','-movflags','+faststart',str(OUT/'motion-study.mp4')]
proc=subprocess.Popen(cmd,stdin=subprocess.PIPE,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
for i in range(4*FPS):
    t=i/(4*FPS); angle=t*2*math.pi
    im=Image.new('RGB',(W,H),'#23343c');d=ImageDraw.Draw(im)
    for y in range(70,310,40):d.line((115,y,525,y),fill='#354b53',width=1)
    for x in range(115,526,50):d.line((x,70,x,306),fill='#354b53',width=1)
    for r in (52,86,120):d.ellipse((320-r,182-r,320+r,182+r),outline='#58747b',width=2)
    points=[]
    for j in range(4):
        a=angle+j*math.pi/2;points.append((320+110*math.cos(a),182+110*math.sin(a)))
    d.line(points+[points[0]],fill='#bdcdbc',width=3,joint='curve')
    x,y=points[0];d.ellipse((x-11,y-11,x+11,y+11),fill='#d3bc82')
    d.text((24,22),'FIELD NOTES / MOTION STUDY',font=font(13,True),fill='#e1e6db')
    d.text((24,330),'A four-second loop, made for Openboard practice.',font=font(12),fill='#a9c0bc')
    if i==0:im.save(OUT/'motion-poster.png',optimize=True)
    proc.stdin.write(im.tobytes())
proc.stdin.close()
if proc.wait():raise RuntimeError('FFmpeg failed')
print('Generated two stills, one poster, and one four-second MP4.')
