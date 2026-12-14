"""Bake materials on the playable garden's registered terrain."""

import json
import runpy
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from objects import build_objects
from water_material import paint_basin, paint_water


HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUTPUT = ROOT / 'public/art/garden'
ART = runpy.run_path(str(HERE / 'build-art.py'))
fbm = ART['fbm']
hash2 = ART['hash2']
shade_rgb = ART['shade_rgb']
shift = ART['shift']


def world_geometry():
    module = (ROOT / 'src/garden/world.ts').as_uri()
    script = f"import {{ gardenBounds, grid, scenery, mainPond }} from '{module}'; console.log(JSON.stringify({{gardenBounds, grid, scenery, mainPond}}))"
    return json.loads(subprocess.check_output(['node', '--input-type=module', '-e', script], cwd=ROOT))


def paint_path(img, u, v, paved, grain):
    cell = 6.2
    cu, cv = np.floor(u / cell).astype(np.int64), np.floor(v / cell).astype(np.int64)
    best = np.full(u.shape, np.inf)
    second = best.copy()
    stone_id = np.zeros(u.shape)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            x, y = cu + dx, cv + dy
            su = (x + .2 + .6 * hash2(x, y, 1)) * cell
            sv = (y + .2 + .6 * hash2(x, y, 2)) * cell
            distance = np.hypot(u - su, v - sv)
            closer = distance < best
            second = np.where(closer, best, np.minimum(second, distance))
            stone_id = np.where(closer, hash2(x, y, 3), stone_id)
            best = np.minimum(best, distance)
    seam = second - best < 1.15
    lit = shift(seam, 0, 1) | shift(seam, 1, 0)
    dark = shift(seam, 0, -1) | shift(seam, -1, 0)
    tone = (stone_id * 3).astype(int) + 1 + (grain > .68) - (grain < .3)
    tone += (lit & ~dark).astype(int) - (dark & ~lit).astype(int)
    img[paved] = np.array(ART['FLAG'])[np.clip(tone[paved], 0, 4)]
    img[paved & seam] = ART['DIRT'][1]
    img[paved & seam & (grain > .68)] = ART['GRASS'][1]


def paint_pond(img, water, bank, radius, grain, x, y, u, v):
    paint_water(img, water, radius, grain, x, y)
    # The irregular break between soil, pebbles and water marks a shallow beach.
    rock = hash2(x // 5, y // 3, 32)
    sand = (grain > .6) | (rock > .73)
    img[bank] = ART['hexrgb']('#5f5b47')
    img[bank & (rock < .31)] = ART['hexrgb']('#494f45')
    img[bank & sand] = ART['hexrgb']('#877e60')
    img[bank & sand & (grain > .73)] = ART['hexrgb']('#b2a27e')
    shore = water & (radius > .987) & (u + v > 9.8) & (grain > .31)
    img[shore] = ART['hexrgb']('#9cba9e')
    shadowed_edge = water & (radius > .94) & (u + v < 7.4)
    img[shadowed_edge] = shade_rgb(img[shadowed_edge], .65)
    # Small floating leaves on the quiet edges of the main pond.
    for lu, lv, size in [(-6.25, 11.5, 4), (-5.98, 11.18, 3), (.35, 12.38, 4), (3.8, 12.52, 3)]:
        px, py = 320 + (lu - lv) * 16, 64 + (lu + lv) * 8
        pad = ((x - px) / size) ** 2 + ((y - py) / (size * .49)) ** 2 < 1
        pad &= water & ~((x > px) & (np.abs(y - py) < .72))
        img[pad] = ART['hexrgb']('#58764c')
        img[pad & (y < py - .4)] = ART['hexrgb']('#77965b')
        img[pad & (y > py + .5)] = ART['hexrgb']('#3e6148')


def pond_radius(u, v, model):
    east, west = model['lobes']
    radius = lambda lobe: np.hypot((u - lobe['u']) / lobe['ru'], (v - lobe['v']) / lobe['rv'])
    a = np.arctan2((v - west['v']) / west['rv'], (u - west['u']) / west['ru'])
    d = model['shoreline']
    return np.minimum(radius(east), radius(west)) / (
        1 + d['sinSize'] * np.sin(a * d['sinFrequency']) + d['cosSize'] * np.cos(a * d['cosFrequency']))


def paint_ground(world):
    bounds, grid = (world[key] for key in ('gardenBounds', 'grid'))
    h, w = bounds['height'], bounds['width']
    y, x = np.mgrid[:h, :w]
    wx, wy = x + bounds['x'], y + bounds['y']
    u, v = ((wx - 320) / 16 + (wy - 64) / 8) / 2, ((wy - 64) / 8 - (wx - 320) / 16) / 2
    top = (u >= grid['minU']) & (u <= grid['maxU']) & (v >= grid['minV']) & (v <= grid['maxV'])
    side = np.zeros_like(top)
    for d in range(1,27):
        side[d:] |= top[:-d]
    side &= ~top
    base = np.zeros((h, w, 4), dtype=np.uint8)
    base[top] = (142, 174, 111, 255)
    base[side] = (93, 70, 48, 255)
    base[side & (wx > 368)] = (65, 57, 42, 255)
    base[side & (hash2(x, y, 81) > .88), :3] += 17
    base[side & (hash2(x, y // 3, 14) > .93), :3] += 14
    # Lay fresh flagstones on the existing routes using garden coordinates.
    trails=[
        ('u',-1.5,-7.5,26.5),('v',-7.5,-1.5,19.5),('u',20.5,-4.5,26.5),
        ('v',21.5,-1.5,20.5),('u',10.5,18,27.5),('v',6.5,16.5,24.5),
        ('u',16.5,-7.5,3.5),('u',6.5,-7.5,1.4),('v',4.5,-8,4.5),
        ('u',4.5,4.5,17.5),('u',12.5,4.5,17.5),('v',5.0,4.5,12.5),('v',17.5,4.5,12.5),
        ('v',4.8,10.5,15),('u',14.0,4.8,8.5),
    ]
    undulation=(fbm(h,w,5,2,5)-.5)*.18
    paved=np.zeros_like(top)
    for axis,cross,start,end in trails:
        along,across=(u,v) if axis=='u' else (v,u)
        paved |= (np.abs(across-cross)+undulation<.47)&(along>start)&(along<end)
    solid = base[:, :, 3] > 0
    radius = pond_radius(u, v, world['mainPond'])
    water = top & (radius < 1)
    bank = top & (radius >= 1) & (radius < 1.055 + hash2(x // 6, y // 3, 10) * .031)
    paved &= top & ~water & ~bank
    turf = top & ~water & ~bank & ~paved
    grain = fbm(h, w, 1.6, 1, 7)
    meadow = fbm(h, w, 64, 3, 1) * .52 + fbm(h, w, 3.2, 2, 2) * .38
    green = np.array(ART['GRASS'])
    grass_tone = np.digitize(meadow, np.quantile(meadow[turf], [.03, .22, .65, .93, .995]))
    img = base[:, :, :3].astype(float) * .82
    img[turf] = green[grass_tone[turf]]
    rng = np.random.default_rng(11)
    for bx, by in zip(rng.integers(1, w - 2, 11500), rng.integers(2, h - 2, 11500)):
        if turf[by-1:by+2, bx].all():
            tone = grass_tone[by, bx]
            img[by, bx] = green[min(tone + 2, 5)]
            img[by+1, bx] = green[max(tone - 1, 0)]
    sx = (x + bounds['x']) / .8165
    sy = (y + bounds['y']) / .4082
    paint_path(img, (sx + sy) / 2, (sy - sx) / 2, paved, grain)
    paint_pond(img, water, bank, radius, grain, wx, wy, u, v)
    for prop in world['scenery']:
        if prop['name'] not in ('oak', 'pine', 'willow', 'cherry', 'cottage', 'wildflowers'):
            continue
        px, py = prop['x'] - bounds['x'], prop['y'] - bounds['y']
        if prop['name'] == 'wildflowers':
            for dx, dy in rng.integers([-16, -7], [17, 8], size=(24, 2)):
                fx, fy = int(px + dx), int(py + dy)
                if 0 <= fx < w and 0 <= fy < h and turf[fy, fx]:
                    img[fy, fx] = (rng.choice([156, 234]), 184, rng.choice([136, 189]))
            continue
        radius = 15 if prop['name'] == 'pine' else 24
        shadow = (((x - px - 22) / radius) ** 2 + ((y - py - 8) / (radius * .43)) ** 2
                  + (grain - .5) * .38 < 1) & solid
        dry_shadow = shadow & ~water
        img[dry_shadow] = shade_rgb(img[dry_shadow], .55)
        if prop['name'] in ('oak', 'pine', 'willow', 'cherry'):
            stretch = y - py
            mirrored = (((x - px - .12*stretch - 2*np.sin(y*.64)) / (radius*.86)) ** 2
                        + ((stretch - 15) / 23) ** 2 + (grain - .5) * .44)
            reflection = water & (stretch > 0) & (mirrored < 1)
            if reflection.any():
                stripe = ((y[reflection] + np.floor(x[reflection] * .12)) % 5) < 3
                fog = np.where(stripe, .27, .14) * (1 - mirrored[reflection] * .68)
                img[reflection] = img[reflection] * (1 - fog[:, None]) + np.array([38, 69, 66]) * fog[:, None]
    base[:, :, :3] = np.clip(np.rint(img), 0, 255).astype(np.uint8)
    return Image.fromarray(base)


def paint_plot():
    y,x=np.mgrid[:30,:52]
    u=(x-26)/2+(y-15)
    v=(y-15)-(x-26)/2
    inside=(np.abs(u)<=11.8)&(np.abs(v)<=11.8)
    inner=(np.abs(u)<10.3)&(np.abs(v)<10.3)
    tone=np.clip(2+(hash2(x,y,41)>.72).astype(int)-(np.mod(v,3.5)<1.1).astype(int),0,4)
    pixels=np.zeros((30,52,4),dtype=np.uint8)
    pixels[inside,3]=255
    pixels[inner,:3]=np.array(ART['SOIL'])[tone[inner]]
    rim=inside&~inner
    lit=(u<-10.3)|(v<-10.3)
    pixels[rim,:3]=np.array(ART['EDGE'])[np.where(lit[rim],3,1)]
    return Image.fromarray(pixels)


def bake_benches():
    model = ART['bench_model']()
    renderer = ART['iso'].render
    for facing in range(4):
        image = renderer(model,96,96,48,72,facing*90,{'wood':ART['WOOD'],'iron':ART['IRON']})
        image.save(OUTPUT / f'bench-{facing}.png', optimize=True)


def bake_water_props():
    atlas_path = ROOT / 'src/garden-preview/art'
    f = json.loads((atlas_path / 'props.json').read_text())['frames']['fountain']['frame']
    x, y, w, h = (f[key] for key in ('x', 'y', 'w', 'h'))
    fountain = np.array(Image.open(atlas_path / 'props.png').convert('RGBA').crop((x, y, x+w, y+h)))
    paint_basin(fountain)
    Image.fromarray(fountain).save(OUTPUT / 'fountain.png', optimize=True)

    reflection = Image.new('RGBA', (54, 28))
    draw = ImageDraw.Draw(reflection)
    for y, x, width, alpha in [(4,24,6,58),(6,20,13,118),(7,23,9,148),(9,12,11,65),
                              (9,26,13,126),(11,17,21,195),(13,25,16,123),(13,11,11,71),
                              (15,17,24,142),(17,13,10,85),(17,26,17,95),(20,22,10,110),
                              (22,15,12,57),(24,23,8,48)]:
        draw.line((x, y, x+width-1, y), fill=(163, 213, 208, alpha))
    reflection.save(OUTPUT / 'moon-reflection.png', optimize=True)


def bake_fences():
    iso = ART['iso']
    post = iso.Model()
    post.add(iso.box((0, 0, 9.25), (2.15, 2.15, 9.25), r=.36), 'wood')
    post.add(iso.box((0, 0, 18.8), (2.5, 2.5, 1), r=.55), 'cap')
    wood = iso.tones('#352a23', '#5e4838', '#896a50', '#ba9672')
    pale = iso.tones('#453328', '#715643', '#a68765', '#cbb08e')
    palettes = {'wood':wood, 'cap':pale}
    iso.render(post,56,48,28,36,0,palettes,inner=.78).save(OUTPUT / 'fence-post.png',optimize=True)
    # One module spans exactly two ground tiles: horizontally 32 pixels, vertically 16.
    half_span = 16 / .8165
    for axis in ('x', 'y'):
        rails = iso.Model()
        for h in (6.4, 13.6):
            half = (1.05, half_span, 1.6) if axis == 'x' else (half_span, 1.05, 1.6)
            rails.add(iso.box((0, 0, h), half, r=.45), 'wood')
        iso.render(rails,56,48,28,36,0,palettes,inner=.78).save(OUTPUT / f'fence-{axis}.png',optimize=True)


def bake_rainbow():
    image=Image.new('RGBA',(550,250))
    draw=ImageDraw.Draw(image)
    for i,color in enumerate([(188,103,104,125),(226,153,103,135),(226,197,119,137),
                              (142,174,120,130),(121,168,178,128),(155,135,183,120)]):
        inset=i*5
        draw.arc((inset,2+inset,549-inset,445-inset),181,359,fill=color,width=5)
    image.save(OUTPUT/'rainbow.png',optimize=True)


if __name__ == '__main__':
    OUTPUT.mkdir(parents=True, exist_ok=True)
    paint_ground(world_geometry()).save(OUTPUT / 'ground.png', optimize=True)
    paint_plot().save(OUTPUT / 'plot.png', optimize=True)
    bake_benches()
    bake_fences()
    bake_water_props()
    bake_rainbow()
    build_objects()
