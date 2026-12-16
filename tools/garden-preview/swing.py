"""Bake the garden swing: a fixed A-frame with a two-seat bench that rocks on its chains.

The seat hangs from a pivot on the top beam and is baked at a run of angles (ANGLES), so the game
picks the frame for the angle it wants: a light rock while the swing is empty, and a real swing
while the two of them ride it. The swing is modelled in the people's units (like the bench of the
contact sheets) and drawn at their scale, so the empty swing and the swing with the couple on it
(build-contact.py, group live-swing) line up pixel for pixel.

Usage: python swing.py
Writes public/art/garden/garden-swing.png and prints the frame size and anchor for
src/garden/gardenArt.ts.
"""
import math
from pathlib import Path

import numpy as np
from PIL import Image

import iso

OUT = Path(__file__).resolve().parents[2] / 'public' / 'art' / 'garden'

PALETTE = {
    'swing-timber': iso.tones('#2f1f15', '#463020', '#5f412b', '#7a5638'),
    'swing-wood': iso.tones('#4a2f1f', '#6a442e', '#8a5c3d', '#a9784f'),
    'swing-chain': iso.tones('#4d3531', '#7f5846', '#aa7956', '#dbac71'),
    'swing-cushion': iso.tones('#253e32', '#3f6850', '#61865d', '#9aa674'),
    'swing-rose': iso.tones('#523343', '#865066', '#bd7b8e', '#e9b0b0'),
}

PIVOT_Z = 62.0       # the chains hang from the top beam here
SEAT_TOP = 17.4      # top of the seat cushion at rest: their feet swing just clear of the grass
HALF = 19.0          # half the seat's width; the chains hang just outside it
STEP = 1.5           # degrees between baked angles
ANGLES = [round(-10.5 + STEP * i, 2) for i in range(int(21 / STEP) + 1)]
GAP = 17.0           # the two of them sit a little closer on the swing than on a bench
RIDER_Y = 9.5        # their feet line, in front of the seat's middle
RIDER_LIFT = 2.4     # raised off the ground with the seat

W, H, AX, AY = 100, 110, 50, 84


def _rail(m, a, b, r, mat):
    m.add(iso.capsule(np.asarray(a, float), np.asarray(b, float), r), mat)


def _box(m, c, half, mat, M=None, bevel=.45):
    m.add(iso.box(np.asarray(c, float), half, M, r=bevel), mat)


def swing_pose(angle):
    """Rotation and offset that carry the seat's rest position to the given angle about the beam."""
    R = iso.rot_x(-angle)
    pivot = np.array([0.0, 0.0, PIVOT_Z])
    return R, pivot - R @ pivot


def frame(m):
    """The parts that never move: two A-frames and the beam, with a garland of little roses."""
    for side in (-1, 1):
        for leg in (-1, 1):
            _rail(m, (side * 25.5, leg * 15, 0), (side * 22.5, 0, PIVOT_Z + 1.5), 1.9, 'swing-timber')
        _rail(m, (side * 24.4, -8.6, 22), (side * 24.4, 8.6, 22), 1.3, 'swing-wood')
    _box(m, (0, 0, PIVOT_Z + 2.4), (26.5, 2.6, 2.6), 'swing-wood')
    for i in range(-4, 5):
        x = i * 5.4
        m.add(iso.ellipsoid(np.array([x, 2.4, PIVOT_Z + .2 - abs(math.sin(i * 1.7)) * .6]), (1.2, 1.0, 1.1)),
              'swing-rose' if i % 2 else 'swing-cushion')


def seat(m, angle):
    """The hanging seat: chains in a V to each side, slats, a backrest, arms and a cushion."""
    R, t = swing_pose(angle)
    move = lambda p: R @ np.asarray(p, float) + t
    for side in (-1, 1):
        x = side * (HALF + .6)
        top = (x, 0, PIVOT_Z - .4)
        _rail(m, move(top), move((x, 5.0, SEAT_TOP - 2.0)), .55, 'swing-chain')
        _rail(m, move(top), move((x, -8.0, SEAT_TOP + 9.5)), .55, 'swing-chain')
        _rail(m, move((x, -8.0, SEAT_TOP + 9.5)), move((x, -8.0, SEAT_TOP - 2.0)), .55, 'swing-chain')
        _rail(m, move((side * (HALF - .4), 4.6, SEAT_TOP + 4.6)), move((side * (HALF - .4), -7.6, SEAT_TOP + 5.2)), .8, 'swing-wood')
        _rail(m, move((side * (HALF - .4), 4.6, SEAT_TOP - 1.5)), move((side * (HALF - .4), 4.6, SEAT_TOP + 4.6)), .7, 'swing-wood')
    _box(m, move((0, -1.2, SEAT_TOP - 2.1)), (HALF, 6.4, 1.1), 'swing-wood', R)
    _box(m, move((0, -1.0, SEAT_TOP - .55)), (HALF - 1.4, 5.6, .55), 'swing-cushion', R, .35)
    _box(m, move((0, -8.2, SEAT_TOP + 5.0)), (HALF, .75, 5.6), 'swing-wood', R)
    _box(m, move((0, -7.6, SEAT_TOP + 10.9)), (HALF + .4, 1.0, .7), 'swing-wood', R)


def swing_model(angle=0.0):
    m = iso.Model()
    frame(m)
    seat(m, angle)
    return m


def main():
    frames = [iso.render(swing_model(a), W, H, AX, AY, 0, PALETTE) for a in ANGLES]
    for f in frames:
        x0, y0, x1, y1 = f.getbbox()
        assert x0 > 0 and y0 > 0 and x1 < W and y1 < H, 'the swing does not fit its frame'
    sheet = Image.new('RGBA', (W * len(frames), H))
    for i, f in enumerate(frames):
        sheet.paste(f, (i * W, 0))
    OUT.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT / 'garden-swing.png', optimize=True)
    print(f'garden-swing.png: {len(frames)} frames of {W}x{H}, anchor {AX},{AY}; angles {ANGLES[0]}..{ANGLES[-1]} step {STEP}')


if __name__ == '__main__':
    main()
