"""Original scenery, garden items, seedlings, and gifts."""
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

import garden
import iso
from water_material import paint_basin

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'src/garden-preview/art'
OUT = ROOT / 'public/art/garden'
P = {
    'wood': garden.WOOD, 'timber': garden.TIMBER, 'roof': garden.ROOF, 'stone': garden.STONEW,
    'water': garden.WATERM, 'cream': garden.PLASTER, 'window': garden.WINDOW,
    'green': iso.tones('#253e32','#3f6850','#61865d','#9aa674'),
    'moss': iso.tones('#364735','#526443','#82915d','#a7ab74'),
    'teal': iso.tones('#233b43','#325760','#568186','#9bb6a5'),
    'opening': iso.tones('#1d2228','#21262b','#242b2e','#323536'),
    'copper': iso.tones('#4d3531','#7f5846','#aa7956','#dbac71'),
    'gold': iso.tones('#604636','#956c41','#c49a5e','#e3bf84'),
    'pink': iso.tones('#523343','#865066','#bd7b8e','#e9b0b0'),
    'red': iso.tones('#512f34','#8b4648','#bb6665','#e6a195'),
    'iris': iso.tones('#3f3c54','#5d5879','#8d83a9','#c5b7cc'),
    'light': iso.tones('#8e6e47','#c0965f','#eac180','#f7e4ae'),
    'linen': iso.tones('#7c6558','#b59780','#d7bda0','#f0dabc'),
}
P['terracotta']=iso.tones('#5a2f22','#8f4a32','#bd6b45','#e39a6a')
P['clay']=iso.tones('#4f3226','#7d5038','#a8714c','#cf9a6c')
P['brass']=iso.tones('#4d3a22','#80632f','#b8934a','#efd08a')
P['leaf']=iso.tones('#203a2a','#355f3e','#5c8a4f','#94b46a')
P['soil']=iso.tones('#24180f','#3a2819','#4d3624','#664a33')
P['bloom']=iso.tones('#6b2f45','#a84a6a','#dc7f98','#f6bccb')
ATLAS = json.loads((ROOT / 'src/garden/objects.json').read_text())
PROPS = json.loads((SOURCE / 'props.json').read_text())['frames']
LAYOUT = json.loads((SOURCE / 'layout.json').read_text())


def model():
    return iso.Model()


def box(m,p,r,mat,bevel=.45):
    m.add(iso.box(p,r,r=bevel),mat)


def bead(m,p,r,mat):
    m.add(iso.ellipsoid(p,r),mat)


def rail(m,a,b,r,mat='wood',end=None):
    m.add(iso.capsule(a,b,r,end),mat)


def disk(m,x,y,r,z,height,mat):
    m.add(iso.cylinder_z((x,y),r,z,z+height),mat)


def roof(m,width,depth,z,rise,mat='roof',front=False):
    shape=garden._prism_roof(depth,width,z,rise) if front else garden._prism_roof(width,depth,z,rise)
    if front:
        m.add(lambda p: shape(p[:,[1,0,2]]),mat)
    else:
        m.add(shape,mat)
    m.patterns[mat]=lambda p,n: np.where(np.mod(p[:,2]*.85+np.floor(p[:,1]*.39)*.52,2.6)<.42,-.19,.035)


def branch_flower(m,p,r,mat='pink'):
    x,y,z=p
    for i in range(5):
        a=i*math.tau/5
        bead(m,(x+math.cos(a)*r*.63,y+math.sin(a)*r*.63,z),(r*.6,r*.6,r*.46),mat)
    bead(m,(x,y,z+.25),(r*.45,r*.45,r*.39),'gold')


def birdhouse(garden_variant=False):
    m=model()
    wood='teal' if garden_variant else 'cream'
    trim='linen' if garden_variant else 'wood'
    z=25 if garden_variant else 30
    disk(m,0,0,4.3,0,1.5,'stone')
    box(m,(0,0,z/2),(1.4,1.45,z/2),'timber')
    rail(m,(-4,1,z-5),(0,1,z-10),.75)
    rail(m,(4,1,z-5),(0,1,z-10),.75)
    box(m,(0,0,z-2.6),(7.8,6.85,.8),trim)
    body=iso.box((0,0,z+3.2),(6.25,5.2,5.7),r=.4)
    entry=iso.ellipsoid((0,5.15,z+4.2),(2.25,2.9,2.5))
    m.add(iso.cut(body,entry),wood)
    bead(m,(0,4.22,z+4.2),(2.07,.54,2.23),'opening')
    surround=iso.ellipsoid((0,5.24,z+4.17),(3.02,.81,3.15))
    m.add(iso.cut(surround,entry),'copper' if garden_variant else 'timber')
    m.patterns[wood]=lambda p,n: np.where(np.mod(p[:,0]+6.0,2.48)<.3,-.18,.045)
    rail(m,(0,4.9,z+.25),(0,9.3,z+.25),.58,'copper')
    for sign in (-1,1):
        box(m,(sign*6.18,4.92,z+3.0),(.34,.38,5.4),trim,.15)
    roof(m,8.1,7.1,z+8.3,6.4,'copper' if garden_variant else 'roof',front=True)
    rail(m,(0,-7.25,z+14.1),(0,7.4,z+14.1),.6,trim)
    if garden_variant:
        box(m,(0,7,z-2.25),(5.4,1.5,1),'wood')
        for i,x in enumerate((-3.8,-1,1.3,3.6)):
            rail(m,(x,7,z-1.7),(x+.3,7,z+1.4+i%2),.37,'green')
            branch_flower(m,(x+.3,7,z+1.2+i%2),1.15,'pink' if i%2 else 'iris')
    return m


def arch(heart=False):
    m=model()
    for side in (-1,1):
        disk(m,side*17,0,3.85,0,2.5,'stone')
        rail(m,(side*17,0,1),(side*17,0,33),1.55,'wood')
    steps=21
    if heart:
        vertices=[(-17,31),(-17,39),(-23,48),(-23,60),(-17,68),(-8,70),(0,62),
                  (8,70),(17,68),(23,60),(23,48),(17,39),(17,31)]
    else:
        vertices=[(17*math.cos(t),32+20*math.sin(t)) for t in np.linspace(0,math.pi,steps)]
    for (x,z),(xx,zz) in zip(vertices,vertices[1:]):
        rail(m,(x,0,z),(xx,0,zz),1.7,'green')
    for i,(x,z) in enumerate(vertices[1:-1:2]):
        bead(m,(x+.6,1.55,z-.4),(2.3,1.2,1.55),'moss')
        branch_flower(m,(x,2.6,z),2.05,'red' if heart else ('pink' if i%2 else 'iris'))
    for side in (-1,1):
        for z in (8,17,25):
            branch_flower(m,(side*17,1.95,z),1.55,'pink')
    return m


def mushroom_cluster():
    m=model()
    for i,(x,y,z,r) in enumerate([(-8,0,9,4.2),(-1,-3,14,5.3),(6,-.8,10,4),(3,6,6,3.2)]):
        rail(m,(x,y,0),(x+.5,y,z),.9,'cream',.65)
        bead(m,(x+.5,y,z),(r,r*.83,r*.47),'gold' if i in (0,3) else 'red')
        for t in (.22,1.51,3.1):
            bead(m,(x+.5+math.cos(t)*r*.58,y+math.sin(t)*r*.48,z+r*.38),(.72,.62,.46),'light')
    return m


def butterfly_haven():
    """A round bed of nectar flowers in a ring of stones, with a slatted butterfly house on a post.
    The butterflies themselves are drawn live in the garden, fluttering round it."""
    m=model()
    for i in range(18):
        a=i*math.tau/18
        bead(m,(14*math.cos(a),14*math.sin(a),1.5),(3.0,2.7,1.75),'moss' if i in (2,7,11,15) else 'stone')
    bead(m,(0,0,1.6),(13.2,13.2,3.4),'green')
    x,y=-1.5,-3.5
    box(m,(x,y,9),(1.05,1.05,9),'timber')
    body=iso.box((x,y,21),(3.7,2.7,5.4),r=.35)
    slots=None
    for dx in (-1.7,0,1.7):
        slot=iso.box((x+dx,y+2.7,21.4),(.38,.9,3.3),r=.2)
        slots=slot if slots is None else (lambda f,g:lambda p:np.minimum(f(p),g(p)))(slots,slot)
    m.add(iso.cut(body,slots),'teal')
    for dx in (-1.7,0,1.7):
        box(m,(x+dx,y+2.25,21.4),(.34,.2,3.2),'opening',.1)
    m.patterns['teal']=lambda p,n: np.where(np.mod(p[:,2]+40,2.2)<.32,-.16,.04)
    rail(m,(x-3,y+3.9,15.9),(x+3,y+3.9,15.9),.42,'wood')
    for dx in (-2.6,2.6):
        rail(m,(x+dx,y+2.6,16.4),(x+dx,y+3.9,15.9),.34,'wood')
    roof(m,4.5,3.4,26.3,2.9,'roof',front=True)
    blooms=[(-8,4,'pink'),(-4,8,'iris'),(2,9,'gold'),(7,6,'pink'),(9,0,'cream'),(-9,-3,'gold'),
            (5,-6,'iris'),(-6,-8,'pink'),(1,3,'cream'),(-3,1,'red'),(8,-3,'red'),(3,-10,'gold')]
    for i,(fx,fy,mat) in enumerate(blooms):
        z=6.5+(i*5)%4
        rail(m,(fx,fy,3.5),(fx,fy,z),.42,'green')
        branch_flower(m,(fx,fy,z),2.05,mat)
    for fx,fy in [(-10.5,1),(10.5,3),(-1,11),(6,-9.5)]:
        rail(m,(fx,fy,3.5),(fx,fy,12.5),.38,'green')
        for k in range(5):
            bead(m,(fx,fy,8.6+k*1.05),(.95-k*.1,.95-k*.1,.7),'iris')
    return m


def build_haven():
    """The Butterfly haven decoration, drawn on its own like the fountain."""
    im=iso.render(butterfly_haven(),62,60,31,44,38,P)
    im.save(OUT/'butterfly-haven.png',optimize=True)
    return im


def stones():
    m=model()
    for x,y,r in [(-10,-6,5.2),(0,.4,6.4),(10,6.5,5.7)]:
        for side in (-1,1):
            bead(m,(x+side*r*.38,y-r*.22,1),(r*.65,r*.64,1.35),'pink' if side<0 else 'stone')
        bead(m,(x,y+r*.42,1.1),(r*.7,r*.68,1.1),'stone')
    return m


def flower_cart():
    m=model()
    box(m,(0,0,6.9),(8,11,1.6),'timber')
    box(m,(0,0,9.2),(8,11,2.3),'teal')
    box(m,(0,0,11),(7.1,10,1),'timber')
    for side in (-1,1):
        xx=side*8.5
        for a in np.linspace(0,math.tau,10,endpoint=False):
            rail(m,(xx,-5,5.5),(xx,-5+math.cos(a)*5,5.5+math.sin(a)*5),.47,'copper')
        bead(m,(xx,-5,5.5),(1.1,1.1,1.1),'stone')
        rail(m,(xx,6,3.5),(xx,18,5.3),.9)
    for i,(x,y) in enumerate([(-5,-7),(0,-5),(4,-7),(-3,0),(4,1),(-4,7),(2,6)]):
        z=15+((i*7)%5)
        rail(m,(x,y,10),(x,y,z),.48,'green')
        branch_flower(m,(x,y,z),2.2,('pink','iris','cream','red')[i%4])
    return m


def picnic():
    m=model()
    m.add(iso.box((0,0,.68),(17.5,14.6,.68),r=.44),
          lambda p: np.where((np.floor((p[:,0]+18)/4)+np.floor((p[:,1]+15)/4))%2==0,'linen','red'))
    box(m,(-7,-2,4.6),(5.8,4.5,4.1),'gold')
    roof(m,6,4.6,8.4,1.45,'copper')
    rail(m,(-8,-3,9),(-8,3,12),.67)
    rail(m,(-8,3,12),(-8,6,9),.67)
    for x,y in [(7,-2),(10,5),(6,8)]:
        disk(m,x,y,2.4,1.15,.57,'cream')
        disk(m,x,y,1.42,1.6,2.1,'teal')
        disk(m,x,y,1,3.56,.22,'opening')
    return m


def swing():
    m=model()
    for side in (-1,1):
        for leg in (-1,1):
            rail(m,(side*18,leg*12,0),(side*16,0,39),1.65,'timber')
        rail(m,(side*17,-7,13),(side*17,7,13),1.15,'wood')
        rail(m,(side*9,0,38.5),(side*9,1.25,10.5),.62,'copper')
    box(m,(0,0,39),(20,2.3,2.35),'wood')
    box(m,(0,1.25,9.4),(12.3,4.3,1.55),'wood')
    box(m,(0,-2.5,15),(12.2,.85,4.8),'wood')
    box(m,(0,1.6,10.65),(10,3, .65),'green')
    return m


def koi_pool():
    m=model()
    bead(m,(0,0,1.05),(22.8,15.65,1.7),'stone')
    bead(m,(0,0,1.475),(21.35,13.95,1.52),'water')
    for i in range(24):
        a=i*math.tau/24
        mat='moss' if i in (1,2,10,13,20) else 'stone'
        bead(m,(22*math.cos(a),15*math.sin(a),2.5+(i%3)*.3),(3.0,2.6,1.95),mat)
    return m


def gazebo():
    m=model()
    box(m,(0,0,2),(24,21,2),'stone')
    box(m,(0,0,4.7),(22,19,1.4),'wood')
    for x,y in [(-20,-16),(20,-16),(-20,16),(20,16)]:
        box(m,(x,y,28),(1.45,1.45,23),'cream')
        disk(m,x,y,2.6,4.9,2.8,'timber')
        bead(m,(x,y,48),(2.05,2.05,2.1),'gold')
    # Four sloping roof faces meet at a short copper ridge.
    roof_slope=.58
    def pavilion_roof(p):
        x,y,z=np.abs(p[:,0]),np.abs(p[:,1]),p[:,2]
        return np.maximum.reduce([49-z,
            (roof_slope*y+z-64)/1.16,(roof_slope*np.maximum(x-8,0)+z-64)/1.16])
    m.add(pavilion_roof,'teal')
    m.patterns['teal']=lambda p,n: np.where(np.mod(p[:,2]*.87+np.floor(p[:,0]*.4)*.43,3.0)<.46,-.2,.04)
    rail(m,(-7,0,64),(7,0,64),1.05,'copper')
    for x in (-16,-8,0,8,16):
        rail(m,(x,-16,8),(x,-16,16),.72,'cream')
    rail(m,(-20,-16,16),(20,-16,16),1.05,'wood')
    for s in (-1,1):
        rail(m,(s*20,-16,14),(s*20,16,14),1.25,'wood')
        bead(m,(s*18,17,39),(1.72,1.72,2.45),'light')
    box(m,(0,-13,13.6),(14,4.4,1.3),'wood')
    box(m,(0,-17,19),(14,1,5),'wood')
    return m


def bridge():
    m=model()
    for i in range(13):
        x=i*3.35-20
        z=3+9*(1-(x/22)**2)
        box(m,(x,0,z),(1.66,8.7,1.35),'wood')
        for s in (-1,1):
            if i%3==0:
                rail(m,(x,s*8.6,z),(x,s*8.6,z+9),.92,'timber')
                bead(m,(x,s*8.6,z+9.3),(1.35,1.35,1.15),'gold')
    for s in (-1,1):
        for x in range(-20,20,2):
            z=lambda q: 12-9*(q/22)**2
            rail(m,(x,s*8.6,z(x)+8),(x+2,s*8.6,z(x+2)+8),.85,'wood')
        for x in (-19,19):
            bead(m,(x,s*8.7,12),(1.85,1.65,2),'light')
    return m


def cabin(cat=False):
    m=model()
    box(m,(0,0,1.5),(16,13.3,1.5),'stone')
    wall=iso.box((0,0,14.6 if cat else 21.4),(14.5,12.3,12 if cat else 18.5),r=.72)
    if cat:
        entrance=iso.ellipsoid((0,12.1,8.3),(5.3,5.1,6.4))
        m.add(iso.cut(wall,entrance),'teal')
        bead(m,(0,8.5,7.2),(4.5,.6,5.3),'opening')
        roof(m,17.5,14.2,26,8,'copper',front=True)
        box(m,(0,13,1),(6,4,1),'wood')
        for x in (-5.5,5.5):
            bead(m,(x,11.9,13.5),(.7,.45,.72),'gold')
    else:
        m.add(wall,'cream')
        roof(m,18.3,15.8,39,15,'teal',front=True)
        box(m,(0,12.5,12.3),(4.2,.7,10.3),'wood')
        for s in (-1,1):
            box(m,(s*8.5,12.47,24),(3.2,.74,5.3),'timber')
            box(m,(s*8.5,13.08,24),(2.4,.24,4.3),'window')
            rail(m,(s*8.5,13.45,20),(s*8.5,13.45,28),.37,'cream')
            box(m,(s*8.4,13.6,16.9),(3.5,1.5,1.25),'wood')
            branch_flower(m,(s*8.4,14.5,18.4),1.85,'pink')
        box(m,(-8,-6,50),(2.15,2.65,6.25),'stone')
        box(m,(-8,-6,56.4),(2.7,3.15,.9),'cream')
        for x in (-7,7):
            bead(m,(x,10.2,2),(4,3,2.5),'moss')
    return m


def pumpkin_still_life():
    m=model()
    for x,y,r,paint in [(-7,2,5.5,'copper'),(2,-2,7,'gold'),(9,4,4,'copper')]:
        for a in np.linspace(0,math.tau,8,endpoint=False):
            bead(m,(x+math.cos(a)*r*.38,y+math.sin(a)*r*.38,r*.55),(r*.66,r*.66,r*.65),paint)
        rail(m,(x,y,r*1.04),(x+.7,y+1,r*1.36),.8,'green')
    return m


def heart_ornament():
    m=model()
    disk(m,0,0,5,0,2.1,'stone')
    rail(m,(0,0,0),(0,0,29),1.25,'wood')
    bead(m,(-3,0,30),(4.9,1.8,5.5),'pink')
    bead(m,(3,0,30),(4.9,1.8,5.5),'red')
    bead(m,(0,0,25.4),(4.2,1.8,4.7),'pink')
    return m


def rock():
    m=model()
    bead(m,(-2,-.4,3.2),(6.4,4.8,3.6),'stone')
    bead(m,(2.8,1.1,2.34),(4.85,3.52,2.8),'stone')
    bead(m,(-3,-.35,4.5),(4.2,3.25,2.6),'moss')
    return m


def gift(kind):
    m=model()
    if kind=='teddy':
        for x in (-3,3):
            bead(m,(x,1.6,2),(2.2,2.2,2.1),'gold')
            bead(m,(x*1.38,0,8.8),(2.1,1.9,3.45),'gold')
            bead(m,(x*1.17,.3,17.1),(2.05,1.2,2.2),'wood')
        bead(m,(0,0,8.6),(4.3,4,5.5),'gold')
        bead(m,(0,.45,14),(5,4.5,4.3),'gold')
        bead(m,(0,4.22,13.25),(2.9,1.5,1.6),'cream')
        for x in (-1.6,1.6):
            bead(m,(x,3.93,15.1),(.52,.35,.55),'opening')
        bead(m,(0,5.55,13.9),(.62,.45,.55),'opening')
        rail(m,(-2,2.8,10.9),(2,2.8,10.9),.72,'red')
    elif kind=='bouquet':
        for i,(x,y) in enumerate([(-4,1),(0,1.5),(3,-2),(1,4),(-2,-3)]):
            h=13+i%3*2.8
            rail(m,(0,0,2),(x,y,h),.58,'green')
            branch_flower(m,(x,y,h),2.4,('pink','red','cream')[i%3])
        bead(m,(0,0,3),(2.8,2.1,3.65),'linen')
        rail(m,(-2.5,1.2,5.3),(2.5,1.2,5.3),.62,'iris')
    elif kind=='letter':
        box(m,(0,0,2.2),(8.7,5.4,1.28),'linen')
        for s in (-1,1):
            rail(m,(s*7,3.5,3.36),(0,-1.5,3.36),.39,'cream')
        bead(m,(0,-1.25,3.55),(1.65,1.64,.72),'red')
    else:
        paint='iris' if kind=='special' else 'timber' if kind=='chocolate' else 'teal'
        box(m,(0,0,5.15),(6.1,5.6,5.15),paint)
        box(m,(0,0,9.9),(6.8,6.3,1.2),'roof' if kind=='chocolate' else paint)
        box(m,(0,0,10.97),(1.15,6,.27),'gold')
        box(m,(0,0,11),(6,1.1,.29),'gold')
        for s in (-1,1):
            bead(m,(s*2.3,0,12.35),(2.2,1.03,1),'light')
    return m


SPECIES = {
 'rose':('#723c51','#b96d80','#eab1b5',3,'rose'),
 'daisy':('#aaa292','#e7debf','#fff5d8',7,'radial'),
 'tulip':('#a05955','#d78376','#f3b2a0',4,'cup'),
 'lavender':('#625779','#9382a8','#c3aacb',4,'spike'),
 'cosmos':('#8d5474','#c789a6','#edbad0',6,'radial'),
 'bluebell':('#4b577c','#7781ad','#a9afce',4,'bell'),
 'sunflower':('#aa7446','#e2b265','#f4d798',10,'radial'),
 'peony':('#87495f','#be7888','#edb6ad',7,'rose'),
 'forget-me-not':('#46688b','#799cbb','#a9c4d1',5,'cluster'),
 'jasmine':('#a39d8b','#dcd5bb','#f9eccd',5,'cluster'),
 'pink-water-lily':('#a3637e','#d58ea6','#edbcc5',7,'lily'),
 'white-water-lily':('#a0a99c','#d7e0c7','#f5edd2',7,'lily'),
 'moon-lily':('#676994','#b2afd0','#e6cfee',7,'lily'),
}


def flower(f,species,stage):
    im=Image.new('RGBA',(f['w'],f['h']))
    d=ImageDraw.Draw(im)
    x,y=f['anchorX'],f['anchorY']
    shadow,base,high,count,habit=SPECIES[species]
    def petal(px,py,r,color):
        d.ellipse((px-r,py-r,px+r,py+r),fill=color)
    def bloom(cx,cy,r):
        if habit=='rose':
            petal(cx+1,cy+1,r+.75,shadow)
            for i in range(count):
                a=(i/count)*math.tau
                px,py=cx+r*.54*math.cos(a),cy+r*.47*math.sin(a)
                petal(px,py,r*.54,high if i in (2,3,4) else base)
            d.arc((cx-r*.56,cy-r*.51,cx+r*.57,cy+r*.49),185,500,fill=shadow,width=1)
            petal(cx,cy-.8,r*.24,high)
        elif habit in ('cup','bell'):
            d.polygon([(cx-r,cy-r),(cx-r*.43,cy-r*.64),(cx,cy-r*1.23),
                       (cx+r*.56,cy-r*.53),(cx+r,cy-r),(cx+r*.67,cy+r*.7),(cx-r*.62,cy+r*.7)],
                      fill=shadow)
            d.polygon([(cx-r*.77,cy-r*.66),(cx,cy-r*.96),(cx+r*.46,cy-r*.34),
                       (cx+r*.41,cy+r*.59),(cx-r*.54,cy+r*.54)],fill=base)
            d.line((cx-.6,cy-r*.83,cx-r*.28,cy+r*.35),fill=high,width=1)
        else:
            for i in range(count):
                a=i/count*math.tau
                px,py=cx+math.cos(a)*r*.66,cy+math.sin(a)*r*.49
                d.ellipse((px-r*.46,py-r*.4,px+r*.48,py+r*.46),fill=shadow)
                d.ellipse((px-r*.48,py-r*.43,px+r*.24,py+r*.25),fill=high if i in (3,4,5) else base)
            petal(cx,cy,r*.35,'#685044' if species=='sunflower' else '#c49a68')
            petal(cx-.5,cy-.5,r*.18,'#e6c78b')
    if habit=='lily':
        d.ellipse((x-9,y-3,x+8,y+3),fill='#48745f')
        d.ellipse((x-9,y-3,x+7,y+1),fill='#759477')
        d.polygon([(x+8,y-1),(x+1,y),(x+8,y+1)],fill=(0,0,0,0))
        if stage: bloom(x,y-2-stage,1.6+stage*1.25)
        else: petal(x-2,y-1,1,'#b5b881')
        return im
    d.ellipse((x-6,y-2,x+5,y+2),fill=(55,53,42,120))
    if stage==0:
        d.ellipse((x-2,y-3,x+1,y-1),fill='#ad865b')
        d.point((x-2,y-3),fill='#e2bc7d')
        return im
    height=8+stage*6+(5 if species=='sunflower' else 0)
    ex=x-2
    top=y-height
    d.line([(x,y),(x,y-8),(ex,top)],fill='#365845',width=2)
    d.line([(x-1,y-2),(ex,top+1)],fill='#739166')
    for sign,i in ((-1,0),(1,1)):
        yy=y-5-i*stage*2
        reach=4+stage
        d.polygon([(x,yy),(x+sign*reach,yy-4),(x+sign*(reach-2),yy),(x,yy+2)],fill='#4f7757')
        d.line((x+sign,yy,x+sign*(reach-2),yy-2),fill='#8ca071')
    if stage==1:
        d.ellipse((ex-2,top-2,ex+1,top+2),fill='#7c955e')
    elif habit=='spike':
        for i in range(5 if stage==3 else 3):
            petal(ex+(-1 if i%2 else 1),top+2*i-3,1.7 if i<3 else 1.3,base if i%2 else high)
    elif habit in ('bell','cluster'):
        for i,(ox,oy) in enumerate([(0,-2),(-5,2),(4,4)] if stage==3 else [(0,0)]):
            d.line((ex,top+4,ex+ox,top+oy),fill='#5b7957',width=1)
            bloom(ex+ox,top+oy,2.8 if i else 3.5)
    else:
        bloom(ex,top,2.15 if stage==2 else (6.2 if species=='sunflower' else 5.2))
    return im


def tiny(f,name):
    im=Image.new('RGBA',(f['w'],f['h']))
    d=ImageDraw.Draw(im)
    x,y=f['anchorX'],f['anchorY']
    if name=='marker':
        d.line((x,y,x-1,y-13),fill='#71553e',width=2)
        d.polygon([(x-6,y-14),(x+5,y-17),(x+5,y-10),(x-5,y-8)],fill='#94714d')
        d.line((x-5,y-14,x+4,y-16),fill='#ddba81')
        d.line((x-2,y-12,x+2,y-13),fill='#e9c889')
    elif name=='lily-spot':
        d.ellipse((x-7,y-3,x+7,y+3),outline='#76a188')
        d.line((x-4,y-2,x+2,y-2),fill='#b1c3a0')
        d.point((x+6,y),fill='#8aab97')
    elif name=='koi':
        d.polygon([(x-5,y),(x-8,y-3),(x-7,y+2),(x-4,y+1),(x+1,y+3),(x+6,y+1),(x+7,y-1),(x+2,y-3)],
                  fill='#c2aa8f')
        d.line((x-4,y-1,x+5,y-2),fill='#eedac0')
        d.polygon([(x-1,y-2),(x+2,y-2),(x+1,y),(x-2,y+1)],fill='#b96f61')
        d.point((x+5,y-1),fill='#674a48')
    elif name=='butterfly-small':
        s=1
        for n in (-1,1):
            d.polygon([(x,y),(x+n*2*s,y-4*s),(x+n*5*s,y-2*s),(x+n*5*s,y+s),(x,y+s)],fill='#9c6c8b')
            d.line((x+n*2*s,y-3*s,x+n*4*s,y-s),fill='#d7a5ab')
        d.line((x,y-2*s,x,y+2*s),fill='#523c55')
    elif name=='wildflowers':
        for i,(dx,dy) in enumerate([(-8,0),(-5,-6),(2,-11),(7,-1),(4,-7),(-2,-2),(8,-8)]):
            d.line((x+dx,y+dy+3,x+dx-1,y+dy),fill='#53765a')
            d.point((x+dx,y+dy),fill=('#e4c784','#caa2bb','#efe3bf')[i%3])
            d.point((x+dx+1,y+dy-1),fill=('#f0d9a2','#e1b9cb','#fff3ce')[i%3])
    return im


CAT_BEDS = (25.7, 13.5), (12.25, 26.95)  # where src/garden/catHouse.ts lays each cat down, in model units

def cat_nook():
    m = model()
    box(m, (2, 2, 1.1), (25, 25, 1.1), 'wood')           # deck, reaching out to both beds
    m.patterns['wood'] = lambda p, n: np.where(np.mod(p[:, 0] + p[:, 1] * .02, 4.2) < .55, -.2, .03)
    box(m, (-19.5, 0, 11.5), (1.4, 20.5, 10), 'timber')   # the two back walls
    box(m, (0, -19.5, 11.5), (20.5, 1.4, 10), 'timber')
    for x, y in ((18.5, 18.5), (18.5, -19.5), (-19.5, 18.5)):
        rail(m, (x, y, 2), (x, y, 22), 1.1, 'timber')
    roof(m, 25, 25, 21.5, 11, 'green')
    bead(m, (-6, -6, 4.2), (6, 6, 1.9), 'cream')           # a blanket in the back
    for (x, y), mat in zip(CAT_BEDS, ('pink', 'moss')):
        bead(m, (x - 1.5, y - 1.5, 3.0), (5.8, 5.8, 1.7), mat)  # cushion, centred under the napping cat
    # a crescent moon on the gable, for the Moon Nook
    moon = lambda p: np.maximum(np.linalg.norm(p - [0, 26.2, 24], axis=1) - 3.2, -(np.linalg.norm(p - [0, 27.3, 25.1], axis=1) - 2.7))
    m.add(lambda p: np.maximum(moon(p), np.abs(p[:, 1] - 26.4) - .7), 'gold')
    return m


def wind_chimes(t=0.0):
    """A wooden post with an arm, a brass ring hung with five tubes and a heart-shaped sail."""
    m = model()
    disk(m, 0, 0, 3.6, 0, 1.2, 'stone')
    box(m, (0, 0, 15), (1.1, 1.1, 15), 'timber')
    rail(m, (0, 0, 29.5), (-9.5, 0, 29.5), .75, 'wood')
    rail(m, (0, 0, 26.5), (-4, 0, 29.5), .45, 'wood')
    bead(m, (0, 0, 30.6), (1.5, 1.5, 1.1), 'wood')
    hx, hy, hz = -8.5, 0, 29
    sway = math.sin(t) * 1.2
    rail(m, (hx, hy, hz), (hx + sway * .3, hy, hz - 3), .15, 'linen')
    ring_z = hz - 3.2
    m.add(iso.cylinder_z((hx + sway * .3, hy), 2.6, ring_z - .5, ring_z), 'wood')
    for i in range(5):
        a = i / 5 * math.tau + .4
        x, y = hx + sway * .3 + math.cos(a) * 2.0, hy + math.sin(a) * 2.0
        length = 6.5 + (i % 3) * 2.2
        top = ring_z - .8
        rail(m, (x, y, top), (x + sway * .5, y, top - length), .45, 'brass')
    # the clapper and a little heart sail that catches the wind
    rail(m, (hx + sway * .3, hy, ring_z), (hx + sway, hy, ring_z - 9), .1, 'linen')
    cx, cz = hx + sway, ring_z - 11
    for s in (-1, 1):
        bead(m, (cx + s * .8, hy, cz + .7), (1.1, .3, 1.0), 'pink')
    bead(m, (cx, hy, cz - .4), (1.0, .3, 1.3), 'pink')
    return m


def clay_pots():
    """Three terracotta pots: a tall one with trailing ivy, a squat one of pink geraniums, and a
    little one tipped on its side."""
    m = model()
    def pot(x, y, r, h, rim=True):
        m.add(iso.smin([iso.cylinder_z((x, y), r * .78, 0, h * .3), iso.cylinder_z((x, y), r, h * .3, h)], 1.2), 'terracotta')
        if rim:
            m.add(iso.cylinder_z((x, y), r + .55, h - 1.3, h + .2), 'clay')
        m.add(iso.cylinder_z((x, y), r - .2, h - .9, h - .3), 'soil')
    pot(-4.5, -1.5, 4.0, 9.5)
    for i in range(9):  # trailing ivy over the rim
        a = i / 9 * math.tau
        x, y = -4.5 + math.cos(a) * 3.6, -1.5 + math.sin(a) * 3.6
        drop = 2 + (i % 3) * 2.2
        rail(m, (x, y, 9.8), (x + math.cos(a) * 1.4, y + math.sin(a) * 1.4, 9.8 - drop), .55, 'leaf')
        bead(m, (x + math.cos(a) * 1.5, y + math.sin(a) * 1.5, 9.8 - drop), (.9, .9, .7), 'leaf')
    for i in range(6):
        a = i / 6 * math.tau
        bead(m, (-4.5 + math.cos(a) * 1.8, -1.5 + math.sin(a) * 1.8, 11), (1.5, 1.5, 1.2), 'leaf')
    pot(3.5, 2.5, 3.4, 6.0)
    for i in range(5):
        a = i / 5 * math.tau
        bead(m, (3.5 + math.cos(a) * 1.7, 2.5 + math.sin(a) * 1.7, 7.0), (1.6, 1.6, 1.1), 'leaf')
    for i, (dx, dy, dz) in enumerate([(-1, 0, 9.2), (1.3, .8, 8.8), (0, -1.4, 8.6), (.4, 1.6, 9.6)]):
        bead(m, (3.5 + dx, 2.5 + dy, dz), (1.15, 1.15, .9), 'bloom')
    # a small pot on its side
    Mt = iso.basis(30, 90)
    m.add(iso.cut(iso.ellipsoid((5.2, -4.5, 2.0), (2.1, 2.6, 2.1), Mt), iso.ellipsoid((5.2, -6.0, 2.0), (1.5, 1.8, 1.5), Mt)), 'terracotta')
    return m


def foreground_assets():
    models={
        'birdhouse':birdhouse, 'garden-birdhouse':lambda:birdhouse(True),'arch':arch,
        'rose-heart-arch':lambda:arch(True),'heart':heart_ornament,'seasonal':pumpkin_still_life,
        'heart-stepping-stones':stones,'glowing-mushrooms':mushroom_cluster,'flower-cart':flower_cart,
        'picnic-spot':picnic,'garden-swing':swing,'koi-pond':koi_pool,'romantic-gazebo':gazebo,
        'moonlit-bridge':bridge,'fairy-cottage':cabin,'rock':rock,
        'wind-chimes':wind_chimes,'clay-pots':lambda:garden.scaled(clay_pots(),1.4),
    }
    return models


def preview_frame(frame,props):
    entry=PROPS[frame]
    r=entry['frame']
    return props.crop((r['x'],r['y'],r['x']+r['w'],r['y']+r['h'])),(entry['pivot']['x']*r['w'],entry['pivot']['y']*r['h'])


def stamp(im,asset,anchor,at,scale):
    if scale!=1:
        asset=asset.resize((max(1,round(asset.width*scale)),max(1,round(asset.height*scale))),Image.Resampling.NEAREST)
    im.alpha_composite(asset,(round(at[0]-anchor[0]*scale),round(at[1]-anchor[1]*scale)))


def approved_sprite(name,f,props):
    im=Image.new('RGBA',(f['w'],f['h']))
    at=(f['anchorX'],f['anchorY'])
    files={
        'bench':('bench-0',(48,72),.82),'fountain':('fountain',(37,47),.83),
        'butterfly':('butterfly-haven',(31,44),.7),
        'fence-x':('fence-x',(28,36),1),'fence-y':('fence-y',(28,36),1),
        'plot':('plot',(26,16),1),
    }
    if name in files:
        file,anchor,scale=files[name]
        stamp(im,Image.open(OUT/f'{file}.png').convert('RGBA'),anchor,at,scale)
        return im
    trees={'oak':'oak0','willow':'tree','cherry':'cherry0','tree':'oak2','cherry-blossom-tree':'cherry1'}
    if name in trees:
        key=trees[name]
        trunk=next(p for p in LAYOUT['props'] if p['frame']==f'{key}-trunk')
        for p in [trunk,*[p for p in LAYOUT['props']+LAYOUT['sway'] if p['frame'].startswith(key+'-') and p!=trunk]]:
            asset,anchor=preview_frame(p['frame'],props)
            stamp(im,asset,anchor,(at[0]+p['x']-trunk['x'],at[1]+p['y']-trunk['y']),1)
        return im
    frame,scale={
        'pine':('pine0',1),'bush':('bush0',1),'hydrangea':('hydrangea0',1),'reeds':('reeds0',1),
        'sign':('sign',1),'cottage':('cottage',.56),'lantern':('lantern',1),
    }[name]
    asset,anchor=preview_frame(frame,props)
    stamp(im,asset,anchor,at,scale)
    return im


def build_objects():
    atlas=Image.new('RGBA',(ATLAS['width'],ATLAS['height']))
    approved=Image.open(SOURCE/'props.png').convert('RGBA')
    models=foreground_assets()
    for name,f in ATLAS['frames'].items():
        if name.startswith('flower-') and name not in models:
            species,stage=name.removeprefix('flower-').rsplit('-',1)
            im=flower(f,species,int(stage))
        elif name in ('marker','lily-spot','koi','butterfly-small','wildflowers'):
            im=tiny(f,name)
        elif name in models or name.startswith('gift-'):
            m=models[name]() if name in models else gift(name.removeprefix('gift-'))
            im=iso.render(m,f['w'],f['h'],f['anchorX'],f['anchorY'],38 if name in ('arch','rose-heart-arch','birdhouse','garden-birdhouse','wind-chimes','clay-pots') else 0,P)
            if name=='koi-pond':
                pixels=np.array(im)
                paint_basin(pixels)
                im=Image.fromarray(pixels)
        else:
            im=approved_sprite(name,f,approved)
        if not im.getbbox():
            raise ValueError(f'Missing artwork for {name}')
        atlas.paste(im,(f['x'],f['y']))
    atlas.save(OUT/'objects.png',optimize=True)
    iso.render(cat_nook(),86,69,43,45,0,P).save(OUT/'cat-house.png',optimize=True)
