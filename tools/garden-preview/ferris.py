"""Bake the mini Ferris wheel: a turning spritesheet and the matching sheet of its bulbs for night.

The cars are coloured in a repeating run of five, so one full loop of the art turns the wheel by
five car spacings; FRAMES frames cover that, and the game steps through them in order.

Usage: python ferris.py
Writes public/art/garden/ferris-wheel.png and ferris-wheel-lights.png, and prints the frame
size and anchor for src/garden/gardenArt.ts.
"""
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

import iso
from objects import P, bead, model, rail

OUT = Path(__file__).resolve().parents[2] / 'public' / 'art' / 'garden'

P['cream2'] = iso.tones('#6b5a4a', '#b9a88f', '#efe4cf', '#fffaf0')
P['mint'] = iso.tones('#2f5a4c', '#5f9a82', '#9fd2b8', '#d8f3e4')
P['lilac'] = iso.tones('#463a63', '#7d6aa6', '#b6a2dc', '#e4d9f6')
P['butter'] = iso.tones('#6b5420', '#b8923f', '#efd27a', '#fff1bd')
P['rose'] = iso.tones('#6b2f45', '#b5556f', '#ec93a8', '#fcd0da')
P['bulb'] = iso.tones('#8a6a2a', '#e0b85a', '#ffe9a6', '#fffbe8')

C, R, HALF = 54.0, 34.0, 5.0    # hub height, wheel radius, half gap between the two rims
CARS = 10
COLOURS = ('rose', 'mint', 'butter', 'lilac', 'cream2')

def torus_x(x0, cz, R, r):
    def f(p):
        q = np.sqrt(p[:, 1] ** 2 + (p[:, 2] - cz) ** 2) - R
        return np.sqrt(q * q + (p[:, 0] - x0) ** 2) - r
    return f

def ferris_wheel(phase=0.0):
    """phase in turns of one car spacing (0..1 loops seamlessly)."""
    m = model()
    m.add(iso.cylinder_z((0, 0), 30, 0, 2.4), 'stone')          # round platform, so it sits square on any grid
    m.add(iso.cylinder_z((0, 0), 31.5, 0, 1.2), 'wood')         # a wooden rim round it
    for x in (-HALF - 3, HALF + 3):                             # A-frame legs on both sides
        for y in (-22, 22):
            rail(m, (x, y, 2), (x, 0, C), 1.3, 'cream2')
        rail(m, (x, -11, 24), (x, 11, 24), .8, 'cream2')
    rail(m, (-HALF - 3.6, 0, C), (HALF + 3.6, 0, C), 1.4, 'brass')  # axle
    bead(m, (0, 0, C), (HALF + .8, 3.0, 3.0), 'rose')                # hub
    for x in (-HALF, HALF):
        m.add(torus_x(x, C, R, 1.0), 'cream2')
    step = math.tau / CARS
    for i in range(CARS):
        a = (phase + i) * step
        y, z = R * math.cos(a), C + R * math.sin(a)
        for x in (-HALF, HALF):
            rail(m, (x, 0, C), (x, y, z), .55, 'cream2')            # spokes
            b = a + step / 2                                          # a bulb on the rim between spokes
            bead(m, (x * 1.18, R * math.cos(b), C + R * math.sin(b)), (1.1, 1.1, 1.1), 'bulb')
        rail(m, (-HALF, y, z), (HALF, y, z), .6, 'brass')           # car pin
        rail(m, (0, y, z), (0, y, z - 3), .45, 'brass')
        bead(m, (0, y, z - 7.2), (4.6, 4.2, 4.0), COLOURS[i % len(COLOURS)])  # the car, hanging upright
        bead(m, (0, y, z - 3.6), (3.4, 3.1, 1.1), 'cream2')         # its little roof
    return m

THETA = -20
W, H, AX, AY = 120, 140, 60, 118   # render canvas; frames are trimmed to what is drawn
PER_CAR = 12                       # frames per car spacing
COLS = 10


def main():
    frames = [iso.render(ferris_wheel(i / PER_CAR), W, H, AX, AY, THETA, P)
              for i in range(PER_CAR * len(COLOURS))]
    box = [min(f.getbbox()[k] for f in frames) if k < 2 else max(f.getbbox()[k] for f in frames) for k in range(4)]
    x0, y0, x1, y1 = box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1
    fw, fh = x1 - x0, y1 - y0
    bulb = {tuple(int(c) for c in tone) for tone in np.array(P['bulb'])[1:]}  # the lit shades, not the outline
    rows = math.ceil(len(frames) / COLS)
    sheet = Image.new('RGBA', (COLS * fw, rows * fh))
    lights = Image.new('RGBA', sheet.size)
    for i, f in enumerate(frames):
        f = f.crop((x0, y0, x1, y1))
        at = ((i % COLS) * fw, (i // COLS) * fh)
        sheet.paste(f, at)
        px = np.array(f)
        lit = np.array([tuple(p[:3]) in bulb for p in px.reshape(-1, 4)]).reshape(px.shape[:2]) & (px[:, :, 3] > 0)
        glow = np.zeros_like(px)
        glow[lit] = (255, 236, 170, 255)
        halo = Image.fromarray(glow).filter(ImageFilter.MaxFilter(3))
        halo.putalpha(halo.getchannel('A').point(lambda a: a * 90 // 255))
        halo.alpha_composite(Image.fromarray(glow))
        lights.paste(halo, at)
    sheet.save(OUT / 'ferris-wheel.png', optimize=True)
    lights.save(OUT / 'ferris-wheel-lights.png', optimize=True)
    print(f'frames {len(frames)} of {fw}x{fh}, anchor ({AX - x0},{AY - y0}), sheet {sheet.size}')


if __name__ == '__main__':
    main()
