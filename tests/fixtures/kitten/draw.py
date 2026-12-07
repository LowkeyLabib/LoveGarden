"""Original preview artwork. One 40x36 cell renders at 20x18 garden pixels."""
from pathlib import Path
from PIL import Image, ImageDraw
import math

# back length, head radius, ear height, leg length, eye size, highlight palette
styles = [
    (10, 6, 6, 6, 1, '#534d52'), (8, 7, 5, 4, 2, '#5e535e'),
    (7, 5, 5, 4, 1, '#494450'), (9, 6, 8, 6, 2, '#625868'),
    (10, 6, 6, 5, 1, '#665d62'), (9, 6, 6, 5, 1, '#574f58'),
]
black, fur, cream, shadow = '#292630', '#39333d', '#fff6e8', '#c8bdc1'
poses = ['Stand','Sit','Loaf','Crouch','Walk','Front','Side','Rear']

def sprite(style, pose, frame, away=False, action=None):
    length, r, ear, leg, eye, gleam = styles[style]
    im = Image.new('RGBA',(40,36))
    d = ImageDraw.Draw(im)
    def oval(x,y,w,h,c):
        d.ellipse((x-w,y-h,x+w,y+h),fill=c)
    sit, loaf, crouch = pose=='Sit', pose=='Loaf', pose=='Crouch'
    front, rear, side = pose=='Front', pose=='Rear', pose=='Side'
    step = [0,2,0,-2][frame] if pose=='Walk' else 0
    x=19
    y=25 if loaf or crouch else 29-leg
    if sit: y=21
    w=5 if front or rear else 6 if sit else length
    h=7 if sit else 4 if crouch else 5
    hx=x if front or rear else x+2 if sit else x+w-2
    hy=y-h-3 if sit or front or rear else y-1 if crouch else y-3
    beat = [0,1,2,1][frame]
    if action in ('side','curl','held'):
        hx -= 2 if action=='side' else 5
        hy += 2
        h -= 1
    if action in ('groom','petted','paw','stretch'): hy += beat
    if action=='stretch': hx+=beat; w+=beat
    if pose=='Walk' and frame==1: hy-=1
    if action!='held': oval(20,30,w+3,2,(45,47,47,46))
    if action in ('pounce','run'):
        lift=beat*(2 if action=='pounce' else 1)
        y-=lift;hy-=lift
    root=(x-w+2,y+1)
    tail=[root,(x-w-3,y-1),(3,y-7),(3,y-13),(5,y-15+int(frame==1))]
    if loaf or sit: tail=[root,(x-w-4,y+3),(x-w-2,29),(x-1,30)]
    if crouch: tail=[root,(7,y-4),(6,y-12),(3,y-14)]
    if style == 5:
        tail = [(root[0] + round((tx-root[0]) * .72),
                 root[1] + round((ty-root[1]) * .72)) for tx, ty in tail]
    if action in ('flick','paw','groom'):
        tx,ty=tail[-1];tail[-1]=(tx+beat,ty-beat)
    d.line(tail,fill=black,width=2 if style == 5 else 3,joint='curve')
    d.line(tail[1:],fill=gleam,width=1)
    for dx,stride in [(-w+2,step),(w-3,-step)]:
        if not loaf:
            reach=beat*2 if action in ('paw','stretch','pounce') and dx>0 else 0
            foot_y=29-(beat if action in ('run','pounce') else 0)
            d.line([(x+dx,y+1),(x+dx+stride+reach,foot_y-1)],fill=shadow,width=4)
            oval(x+dx+stride+reach+1,foot_y,2,1,cream)
    oval(x,y,w,h,shadow)
    oval(x,y-1,w,h-1,cream)
    oval(x-1,y-2,w-1,h-2,fur)
    d.arc((x-w,y-h-1,x+w-2,y+1),190,288,fill=gleam)
    if style in (0,4,5):
        d.line((x-5,y-2,x-2,y-4),fill=gleam)
        d.point((x+1,y-3),fill=gleam)
    if loaf or sit: oval(x+3,29,3,1,cream)
    for sign in (-1,1):
        ex=hx+sign*(r-2)
        tip=(ex+sign*2,hy-r-ear+3)
        d.polygon([(ex-3,hy-2),tip,(ex+3,hy-2)],fill=black)
        if not (rear or away):d.line((tip[0],tip[1]+2,ex,hy-4),fill='#ac919a')
    oval(hx,hy,r,r-1,black)
    if rear or away:
        d.arc((hx-r,hy-r+1,hx+r,hy+r),205,280,fill=gleam)
        return im
    shift=3 if side else 0 if front else 1
    nose=hx+shift
    d.polygon([(nose+1,hy-r+2),(nose+2,hy-1),(nose+3,hy+2),(nose+2,hy+4),(nose-3,hy+4),(nose-4,hy+2),(nose-1,hy)],fill=cream)
    for ex in ([hx+1] if side else [hx-r+2,hx+r-2]):
        if loaf:d.line((ex-1,hy,ex+(style != 5),hy-1),fill='#b9a874')
        else:
            oval(ex,hy-1,eye,1,'#dbbe72')
            d.point((ex,hy-1),fill=black)
            if eye==2:d.point((ex-1,hy-2),fill='#fff7d9')
    d.point((nose,hy+2),fill='#ca8e91')
    if action=='groom':
        d.line((hx-3,hy+5,hx,hy+2-beat),fill=shadow,width=3)
        oval(hx,hy+2-beat,1,1,cream)
    if style in (0,4):d.line((hx-r+1,hy+2,hx-r-2,hy+1),fill='#bdb2ae')
    return im

if __name__=='__main__':
    sheet=Image.new('RGBA',(len(poses)*4*40,6*36))
    for i in range(6):
        for j,p in enumerate(poses):
            for f in range(4):
                sheet.paste(sprite(i,p,f),((j*4+f)*40,i*36))
    sheet.save(Path(__file__).with_name('kitten.png'))

    # Four phases looking toward the viewer, then four facing away.
    actions={'idle':'Stand','walk':'Walk','run':'Walk','sit':'Sit','loaf':'Loaf',
             'side':'Loaf','curl':'Loaf','groom':'Sit','stretch':'Crouch',
             'crouch':'Crouch','pounce':'Walk','flick':'Stand','paw':'Crouch',
             'petted':'Loaf','held':'Loaf'}
    sheet=Image.new('RGBA',(8*40,len(actions)*36))
    for row,(action,pose) in enumerate(actions.items()):
        for col in range(8):
            sheet.paste(sprite(5,pose,col%4,away=col>=4,action=action),(col*40,row*36))
    sheet.save(Path(__file__).resolve().parents[3]/'public/art/kitten.png')
