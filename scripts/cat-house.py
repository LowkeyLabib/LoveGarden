"""Two sleeping pads on a cedar deck. A and B are local design studies."""
from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
for style, palette in enumerate([
    ('#35544d','#668267','#96ab77','#c5cc8a','#d58c8c'),
    ('#835464','#b7737c','#dc9c9c','#f3cbb3','#718b6c'),
    ('#454564','#666586','#9391aa','#d8bd8e','#aec6b7'),
]):
    dark, mid, light, shine, accent = palette
    im = Image.new('RGBA',(84,80))
    d = ImageDraw.Draw(im)
    def poly(points, fill, edge=None):
        d.polygon(points,fill=fill,outline=edge)
    def stroke(points, color):
        d.line(points,fill=color)
    timber, bark, honey = '#a67556','#624f42','#dbad78'
    d.ellipse((5,56,82,77),fill=(46,50,46,43))
    poly([(6,53),(57,47),(80,56),(77,70),(25,78),(6,68)],timber,bark)
    poly([(6,56),(58,48),(79,57),(76,65),(25,74),(6,64)],'#d7ad80',bark)
    for x in (12,22,33,45,57):
        stroke([(x,56-(x-10)//6),(x+17,69-(x-10)//6)],'#b98c69')
    # Back wall, side return, and raised corner posts frame the beds.
    poly([(12,27),(59,20),(59,53),(12,60)],'#856652',bark)
    poly([(59,20),(74,29),(74,60),(59,53)],'#705849',bark)
    for y in (34,41,48,55):
        stroke([(14,y),(59,y-7),(72,y)],'#6f5849')
    for x,y,c in [(30,66,accent),(54,66,light)]:
        d.ellipse((x-12,y-4,x+11,y+3),fill=bark)
        d.ellipse((x-12,y-5,x+11,y+1),fill=c)
        stroke([(x-8,y-3),(x-4,y-4),(x+3,y-4)],'#efceb0')
    for x,y in [(8,62),(70,62)]:
        d.rectangle((x,y-32,x+3,y),fill=bark)
        stroke([(x+1,y-30),(x+1,y-2)],honey)
    if style==0:
        # Staggered rows of moss shingles and a little flowering vine.
        poly([(3,34),(18,13),(61,6),(80,28),(24,41)],mid,dark)
        poly([(3,34),(18,13),(23,39)],dark)
        for row in range(4):
            for k in range(6):
                x=21+row+k*7; y=13+row*5-k
                stroke([(x,y),(x+4,y-1),(x+6,y+1)],light if (k+row)%3 else shine)
        stroke([(23,39),(78,28)],shine)
        for x,y in [(11,34),(10,38),(12,42),(10,46),(12,49),(13,52)]:
            d.ellipse((x-2,y-1,x+1,y+2),fill=light)
            if y%2==0:d.rectangle((x+1,y,x+2,y+1),fill=accent)
    elif style==1:
        # Candy-striped canvas with a scalloped valance.
        poly([(3,31),(17,17),(62,10),(80,24),(23,37)],mid,dark)
        for k in range(7):
            x=16+k*7; y=18-k
            poly([(x,y),(x+4,y-1),(x+10,y+12),(x+5,y+13)],light if k%2 else shine)
        for k in range(8):
            x=21+k*7;y=33-k
            d.pieslice((x,y-3,x+8,y+8),0,180,fill=light if k%2 else mid,outline=dark)
        for x,y in [(8,34),(69,24)]:
            poly([(x,y),(x+7,y+1),(x+3,y+16),(x,y+19)],light,dark)
            stroke([(x,y+14),(x+4,y+13)],shine)
    else:
        # Curved lap-board roof, with a crescent in the front gable.
        poly([(3,34),(7,24),(13,17),(22,12),(61,5),(70,9),(77,16),(81,25),(22,39)],mid,dark)
        for k in range(4):
            x=20+k*2;y=15+k*5
            stroke([(x,y),(63+k*3,y-8)],light)
        poly([(3,34),(6,23),(13,15),(20,14),(25,37)],dark)
        d.ellipse((10,20,18,29),fill=shine)
        d.ellipse((13,18,20,26),fill=dark)
        for x in (27,47,68):
            y=35-(x-22)//5
            stroke([(x,y),(x,y+4)],bark)
            d.rectangle((x-1,y+4,x+1,y+6),fill=shine)
    target=root/('public/art/cat-house.png' if style==2 else
                 f'tests/fixtures/kitten/house-{style}.png')
    im.save(target)
