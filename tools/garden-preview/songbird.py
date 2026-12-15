"""A doel (Oriental magpie-robin) that visits the birdhouses: black above, white below, a white bar
on the wing and a long tail it cocks up. Baked from 3D like the rest of the garden into
public/art/garden/songbird.png: one row of frames facing right (the garden mirrors them to face
left), each FRAME_W x FRAME_H with the feet at ANCHOR.

Frames: 0 perched, 1 perched looking down, 2 perched with the tail flicked low,
3 flying with the wings up, 4 flying with the wings down.

    python songbird.py [--preview out.png]
"""
import argparse
import math
from pathlib import Path

import numpy as np
from PIL import Image

import iso

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'public/art/garden/songbird.png'
FRAME_W, FRAME_H, ANCHOR = 20, 18, (10, 14)
THETA = -30  # the bird faces screen right, turned a little toward the viewer
PAL = {
    'ink': iso.tones('#0e1014', '#181c23', '#262c36', '#46505e'),
    'snow': iso.tones('#8d8e8a', '#c2c3bc', '#e9e8e0', '#ffffff'),
    'beak': iso.tones('#121215', '#1c1c20', '#2a2a2e', '#4a4a50'),
    'leg': iso.tones('#2a2420', '#3d342d', '#54483e', '#6e6052'),
}


def doel(pose):
    m = iso.Model()
    fly = pose in ('up', 'down')
    pitch = 0 if fly else -12         # perched birds sit tilted up at the front
    lift = 2.6 if not fly else 3.4
    Mb = iso.basis(0, pitch)
    c = np.array([0, 0, lift])
    body = iso.ellipsoid(c, (1.15, 2.25, 1.3), Mb)

    def plumage(p):
        q = (p - c) @ Mb  # body frame: x right, y forward, z up
        out = np.full(len(p), 'ink', dtype=object)
        out[(q[:, 2] < .05) & (q[:, 1] < .9)] = 'snow'   # white belly, black breast
        return out
    m.add(body, plumage)

    # head
    look = pose == 'look'
    hc = c + Mb @ np.array([0, 2.0, 1.2 if not look else .55])
    m.add(iso.sphere(hc, 1.15), 'ink')
    tip = hc + np.array([0, 2.1, -.2 if not look else -.9])
    m.add(iso.capsule(hc + np.array([0, .7, -.05 if not look else -.35]), tip, .38, .1), 'beak')

    # tail: cocked up when perched, flicked low, level in flight
    tail_angle = {'perch': 58, 'look': 70, 'flick': -10, 'up': 8, 'down': 8}[pose]
    root = c + Mb @ np.array([0, -1.9, .2])
    a = math.radians(tail_angle)
    end = root + np.array([0, -math.cos(a) * 3.6, math.sin(a) * 3.6])
    Mt = np.stack([np.array([1.0, 0, 0]), (end - root) / np.linalg.norm(end - root),
                   np.cross(np.array([1.0, 0, 0]), (end - root) / np.linalg.norm(end - root))], axis=1)
    mid = (root + end) / 2
    tail = iso.box(mid, (.6, 1.8, .2), Mt, r=.15)

    def tail_mat(p):
        q = (p - mid) @ Mt
        out = np.full(len(p), 'ink', dtype=object)
        out[np.abs(q[:, 0]) > .42] = 'snow'   # white outer tail feathers
        return out
    m.add(tail, tail_mat)

    # wings
    for s in (-1, 1):
        if not fly:
            wc = c + Mb @ np.array([s * 1.2, -.3, .35])
            wing = iso.ellipsoid(wc, (.35, 1.9, .9), Mb)
            def wing_mat(p, wc=wc):
                q = (p - wc) @ Mb
                out = np.full(len(p), 'ink', dtype=object)
                out[(q[:, 2] > -.15) & (q[:, 2] < .4) & (q[:, 1] > -1.2)] = 'snow'   # the white wing bar
                return out
            m.add(wing, wing_mat)
        else:
            rise = 2.2 if pose == 'up' else -1.6
            base = c + np.array([s * .9, .3, .5])
            tipw = base + np.array([s * 3.6, -.6, rise])
            mid = (base + tipw) / 2
            span = (tipw - base) / np.linalg.norm(tipw - base)
            Mw = np.stack([span, np.array([0, 1.0, 0]), np.cross(span, np.array([0, 1.0, 0]))], axis=1)
            wing = iso.box(mid, (2.0, 1.05, .2), Mw, r=.2)
            def wing_mat(p, mid=mid, Mw=Mw):
                q = (p - mid) @ Mw
                out = np.full(len(p), 'ink', dtype=object)
                out[(q[:, 1] > -.2) & (q[:, 1] < .45) & (np.abs(q[:, 0]) < 1.4)] = 'snow'
                return out
            m.add(wing, wing_mat)

    if not fly:
        for s in (-1, 1):
            m.add(iso.capsule(c + np.array([s * .45, .3, -1.0]), np.array([s * .45, .5, 0.05]), .2), 'leg')
    else:
        m.add(iso.capsule(c + np.array([0, -.4, -1.0]), c + np.array([0, -1.3, -1.5]), .2), 'leg')
    return m


POSES = ('perch', 'look', 'flick', 'up', 'down')


def bake():
    sheet = Image.new('RGBA', (FRAME_W * len(POSES), FRAME_H))
    for i, pose in enumerate(POSES):
        im = iso.render(doel(pose), FRAME_W, FRAME_H, ANCHOR[0], ANCHOR[1], THETA, PAL, outline=.3)
        sheet.alpha_composite(im, (i * FRAME_W, 0))
    return sheet


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--preview', help='write here instead, scaled up')
    args = parser.parse_args()
    sheet = bake()
    if args.preview:
        sheet.resize((sheet.width * 8, sheet.height * 8), Image.Resampling.NEAREST).save(args.preview)
    else:
        sheet.save(OUT, optimize=True)
        print('wrote', OUT.relative_to(ROOT))


if __name__ == '__main__':
    main()
