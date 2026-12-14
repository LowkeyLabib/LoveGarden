"""The wider garden around the bench corner: flower beds, the sign, a fountain, a cottage and fences.

Models use the same local axes as the bench (x = +v, y = +u, z = up) and are all rendered facing
south-east, so `sdf_shadow` in build-art.py can cast their shadows on the ground.
"""
import math

import numpy as np
from PIL import Image

import iso

# ----------------------------------------------------------------- layout (garden units, bench at 0, 0)

BED = 40.0                    # one plot is BED x BED, about 1.2 m square
BED_GAP = 12.0
BEDS_U0, BEDS_V0 = 30.0, -236.0
BEDS = [(BEDS_U0 + i * (BED + BED_GAP), BEDS_V0 + j * (BED + BED_GAP)) for j in range(3) for i in range(5)]
BEDS_IN = (BEDS_U0 - 6, BEDS_U0 + 5 * BED + 4 * BED_GAP + 6,
           BEDS_V0 - 6, BEDS_V0 + 3 * BED + 2 * BED_GAP + 6)      # u0, u1, v0, v1 inside the ring path
RING = 16.0                   # width of the path round the beds
LINK = (130.0, 13.0)          # path from the bench path up to the beds: centre u, half width
SIGN = (-26.0, -160.0)
FOUNTAIN = (356.0, -164.0, 50.0)   # centre and paved radius
COTTAGE = (150.0, -332.0)
COTTAGE_DOOR_U = 168.0
LANTERNS = ((-9.0, -35.0), (110.0, -54.0), (310.0, -134.0), (138.0, -268.0), (96.0, 22.0))
FENCE_SPAN = 2 * 14.0 * 2.4
FENCE_U = [(u, -282.0) for u in (-16.0, 52.0)] + [(u, -282.0) for u in (248.0, 316.0)]
FENCE_V = [(450.0, v) for v in (-296.0, -228.0, -160.0, -92.0)]
CHERRIES = ((-88.0, -300.0, 61), (440.0, -360.0, 62), (28.0, 217.0, 64), (759.0, -73.0, 65))
OAKS = ((300.0, -440.0, 63), (-331.0, -110.0, 66), (233.0, 367.0, 67), (404.0, 294.0, 68),
        (606.0, -141.0, 69), (-98.0, -576.0, 70))
PINES = ((-176.0, -190.0, 71), (-126.0, -330.0, 72), (470.0, 70.0, 73), (540.0, -60.0, 74),
         (-383.0, -291.0, 75), (-175.0, 101.0, 76), (-190.0, -521.0, 77), (193.0, -634.0, 78),
         (242.0, 248.0, 79), (43.0, 300.0, 80))
HYDRANGEAS = ((86.0, -296.0, 81, 'blue'), (216.0, -298.0, 82, 'pink'), (404.0, -214.0, 83, 'blue'),
              (-28.0, -116.0, 84, 'pink'), (10.0, -262.0, 85, 'pink'))
BUSHES_MORE = ((144.0, 126.0, 91), (374.0, 153.0, 92), (236.0, -372.0, 93), (-196.0, -37.0, 94), (563.0, 123.0, 95))
MEADOWS = ((37, 98, 20, ('#f1efe4', '#f2d36b'), 50), (251, 92, 22, ('#c9a6dc', '#f1efe4'), 60),
           (447, 67, 20, ('#e9a0b4', '#f1efe4'), 50), (-80, 80, 18, ('#f2d36b',), 36),
           (490, -147, 22, ('#f1efe4', '#c9a6dc'), 54), (18, -533, 22, ('#e9a0b4', '#f2d36b'), 50))
# what grows in each plot, row by row from the north-west
PLOTS = ('rose', 'tulip', 'lavender', 'sprouts', 'daisy',
         'sunflower', 'soil', 'rose', 'tulip', 'lavender',
         'daisy', 'lavender', 'sunflower', 'rose', 'sprouts')
FOUNTAIN_SCALE, SIGN_SCALE, FENCE_SCALE = 2.2, 1.4, 2.4


def tones(*h):
    return iso.tones(*h)


WOOD = tones('#4a2f1f', '#6a442e', '#8a5c3d', '#a9784f')
IRON = tones('#121214', '#1e1e22', '#303036', '#4a4a52')
PLASTER = tones('#8a7a63', '#b3a385', '#d4c5a2', '#ebdfbd')
TIMBER = tones('#2f1f15', '#463020', '#5f412b', '#7a5638')
ROOF = tones('#40231f', '#62362e', '#86493b', '#a5604a')
STONEW = tones('#4c4a47', '#6a6863', '#8c8981', '#aeaa9f')
WATERM = tones('#29495a', '#376172', '#4f8088', '#93c0b8')
WINDOW = tones('#1d2833', '#2c3e50', '#46627a', '#86a8bf')
FENCE = tones('#3e2a1c', '#5a3e2a', '#77553a', '#94704c')
BOARD = tones('#4a301f', '#6b4630', '#8d6141', '#ab7d55')


def _prism_roof(half_len, half_w, z0, rise):
    """Gable roof with its ridge along local x."""
    k = rise / half_w
    n = math.sqrt(1 + k * k)

    def f(p):
        x, y, z = np.abs(p[:, 0]), np.abs(p[:, 1]), p[:, 2]
        return np.maximum.reduce([x - half_len, (k * y + (z - z0) - rise) / n, z0 - z])
    return f


def scaled(model, k):
    """The same model k times bigger (patterns and marks follow)."""
    m = iso.Model()
    for f, mat in model.parts:
        m.add((lambda f: lambda p: f(p / k) * k)(f), (lambda g: (lambda p: g(p / k)))(mat) if callable(mat) else mat)
    for p, col, tol in model.marks:
        m.mark(p * k, col, tol * k)
    for name, fn in model.patterns.items():
        m.patterns[name] = (lambda fn: lambda P, N: fn(P / k, N))(fn)
    return m


def cottage_model():
    """A small timber-framed cottage, built at the people's scale (Labib is about 60 units tall).
    Rendered facing south-west, so its door looks toward the beds; the side the camera also sees is local -x."""
    m = iso.Model()
    box = iso.box
    m.add(box((0, 0, 2), (52, 37, 2), r=0.8), 'stone')                 # plinth
    m.add(box((0, 0, 36), (48, 34, 32)), 'wall')
    for x in (-48, 48):                                                 # timber frame
        for y in (-34, 34):
            m.add(box((x, y, 36), (2.3, 2.3, 32)), 'timber')
    for z in (36, 66):
        m.add(box((0, 34.4, z), (48.5, 1.6, 1.8)), 'timber')
        m.add(box((-48.4, 0, z), (1.6, 34.5, 1.8)), 'timber')
    for x in (2, 36):
        m.add(box((x, 34.4, 51), (1.4, 1.4, 14)), 'timber')
    m.add(box((-48.4, -17, 51), (1.4, 1.4, 14)), 'timber')
    m.add(box((-18, 34.6, 33), (11, 1.8, 29)), 'door')                 # door, its frame and step
    m.add(box((-18, 35.0, 62.6), (13, 2.0, 1.6)), 'timber')
    m.add(box((-18, 40.5, 1.6), (15, 6, 1.6), r=0.6), 'stone')
    m.add(box((20, 34.6, 44), (10, 1.4, 9)), 'window')
    m.add(box((20, 35.2, 44), (0.8, 1.2, 9)), 'timber')
    m.add(box((20, 35.2, 44), (10, 1.2, 0.8)), 'timber')
    m.add(box((20, 37.6, 33.5), (12, 3.6, 2.2)), 'timber')              # window box
    m.add(box((-48.6, 6, 44), (1.4, 10, 9)), 'window')
    m.add(box((-49.2, 6, 44), (1.2, 0.8, 9)), 'timber')
    m.add(box((-49.2, 6, 44), (1.2, 10, 0.8)), 'timber')
    k_roof = 38 / 43
    shell_in = _prism_roof(60, (38 - 4) / k_roof, 67.9, 38 - 4)
    m.add(iso.cut(_prism_roof(55, 43, 68, 38), shell_in), 'roof')
    m.add(_prism_roof(47.5, (38 - 4) / k_roof, 67.9, 38 - 4.2), 'wall')   # gable ends under the roof
    m.add(box((-48.4, 0, 86), (1.4, 1.4, 17)), 'timber')
    m.add(box((26, -14, 101), (6, 6, 17), r=0.6), 'stone')             # chimney
    m.add(box((26, -14, 118.6), (7, 7, 1.4)), 'stone')
    for x in range(10, 31, 3):                                          # flowers in the window box
        m.mark((x, 41.0, 36.4), iso.hexrgb(('#e8a0b8', '#f2d36b', '#d65a6a', '#f1efe4')[x % 4]), tol=2.6)
    m.mark((-10.5, 36.5, 33), iso.hexrgb('#d9b25a'), tol=2.0)          # door knob

    def shingles(P, N):
        row = np.floor((P[:, 2] - 68) / 5.0)
        along = P[:, 0] + row * 3.5
        gap = (np.mod(P[:, 2] - 68, 5.0) < 1.1) | (np.mod(along, 7.0) < 0.9)
        return np.where(gap, -0.32, 0.0)

    def plaster(P, N):
        h = np.sin(P[:, 0] * 0.9 + P[:, 2] * 0.55) * np.sin(P[:, 1] * 0.7 - P[:, 2] * 0.4)
        return np.where(h > 0.94, -0.22, 0.0)

    def stones(P, N):
        row = np.floor(P[:, 2] / 3.6)
        s = np.mod(P[:, 0] + P[:, 1] + row * 3.8, 7.6)
        return np.where((np.mod(P[:, 2], 3.6) < 0.7) | (s < 0.8), -0.3, 0.0)
    m.patterns.update(roof=shingles, wall=plaster, stone=stones)
    return m


WINDOW_LIT = tones('#b8742e', '#dc9a42', '#f2c060', '#ffe29a')
COTTAGE_PALS = {'stone': STONEW, 'wall': PLASTER, 'timber': TIMBER, 'door': BOARD, 'window': WINDOW, 'roof': ROOF}
# where the windows sit, in the cottage's local frame (for the night glow)
COTTAGE_WINDOWS = ((20.0, 34.6, 44.0), (-48.6, 6.0, 44.0))
COTTAGE_THETA = 90.0


def fountain_model():
    m = iso.Model()
    cyl = iso.cylinder_z
    rim = iso.cut(cyl((0, 0), 14, 0, 5), cyl((0, 0), 12.2, 2.6, 9))
    m.add(rim, 'stone')
    m.add(cyl((0, 0), 12.3, 0, 3.6), 'water')
    m.add(cyl((0, 0), 2.6, 0, 13), 'stone')
    m.add(iso.cut(cyl((0, 0), 6.6, 12, 14.6), cyl((0, 0), 5.4, 13.4, 18)), 'stone')
    m.add(cyl((0, 0), 5.5, 12, 13.9), 'water')
    m.add(cyl((0, 0), 1.1, 13, 18), 'stone')
    m.add(iso.sphere((0, 0, 19), 1.8), 'stone')

    def rings(P, N):
        return np.where(np.mod(np.hypot(P[:, 0], P[:, 1]) * 1.1 + P[:, 2] * 0.0, 2.4) < 0.5, 0.25, 0.0)

    def blocks(P, N):
        a = np.arctan2(P[:, 1], P[:, 0])
        return np.where((np.mod(a * 4.5, 1.0) < 0.12) & (N[:, 2] < 0.5), -0.3, 0.0)
    m.patterns.update(water=rings, stone=blocks)
    return m


def fountain():
    return scaled(fountain_model(), FOUNTAIN_SCALE)


FOUNTAIN_PALS = {'stone': STONEW, 'water': WATERM}


def sign_model():
    """The garden's name board on two posts, at the people's scale. It is turned to face the viewer
    straight on (SIGN_THETA), so the lettering reads level instead of slanting with the ground."""
    m = iso.Model()
    box = iso.box
    for x in (-36, 36):
        m.add(box((x, 0, 23), (1.8, 1.8, 23), r=0.5), 'post')
        m.add(iso.sphere((x, 0, 47), 2.4), 'post')
    m.add(box((0, 0, 31.5), (38, 1.3, 11.5), r=0.8), 'board')
    m.add(box((0, 0.2, 44.0), (40, 2.4, 1.0), r=0.4), 'post')       # little roof over the board
    m.add(box((0, 0, 18.8), (37, 1.0, 0.9), r=0.3), 'post')

    def grain(P, N):
        return np.where(np.mod(P[:, 2] * 0.9 + np.sin(P[:, 0] * 0.25) * 0.8, 3.0) < 0.45, -0.18, 0.0)
    m.patterns.update(board=grain)
    return m


def sign():
    return sign_model()


SIGN_THETA = 45.0
SIGN_BOARD = (1.3, 31.5)     # front face (local y) and centre height of the board
SIGN_PALS = {'post': WOOD, 'board': BOARD}

# hand-made pixel letters; rows top to bottom
SMALL = {
    'M': ['1...1', '11.11', '1.1.1', '1...1', '1...1'],
    'e': ['...', '.11', '111', '1..', '.11'],
    'h': ['1..', '1..', '11.', '1.1', '1.1'],
    'z': ['...', '111', '..1', '1..', '111'],
    'a': ['...', '11.', '.11', '1.1', '.11'],
    'd': ['..1', '..1', '.11', '1.1', '.11'],
    'n': ['...', '11.', '1.1', '1.1', '1.1'],
    'L': ['1..', '1..', '1..', '1..', '111'],
    'b': ['1..', '1..', '11.', '1.1', '11.'],
    'i': ['1', '.', '1', '1', '1'],
    "'": ['1', '1', '.', '.', '.'],
    's': ['...', '.11', '1..', '..1', '11.'],
    ' ': ['..', '..', '..', '..', '..'],
}
BIG = {
    'L': ['1....', '1....', '1....', '1....', '1....', '1....', '11111'],
    'o': ['.....', '.....', '.111.', '1...1', '1...1', '1...1', '.111.'],
    'v': ['.....', '.....', '1...1', '1...1', '1...1', '.1.1.', '..1..'],
    'e': ['.....', '.....', '.111.', '1...1', '11111', '1....', '.1111'],
    'G': ['.1111', '1....', '1....', '1..11', '1...1', '1...1', '.1111'],
    'a': ['.....', '.....', '.111.', '....1', '.1111', '1...1', '.1111'],
    'r': ['.....', '.....', '1.11.', '11..1', '1....', '1....', '1....'],
    'd': ['....1', '....1', '.1111', '1...1', '1...1', '1...1', '.1111'],
    'n': ['.....', '.....', '1111.', '1...1', '1...1', '1...1', '1...1'],
}
HEART = ['.1.1.', '11111', '11111', '.111.', '..1..']


def _cells(text, font, bold=False):
    """Pixel cells of a line of text and its width."""
    cells, x = [], 0
    for ch in text:
        g = font[ch]
        for j, row in enumerate(g):
            for i, c in enumerate(row):
                if c == '1':
                    cells.append((x + i, j))
                    if bold:
                        cells.append((x + i + 1, j))
        x += len(g[0]) + 1 + (1 if bold else 0)
    return cells, x - 1


def paint_sign(img, anchor, top='Mehezad and Labib\'s', name='LoveGarden'):
    """Letters the board: the names in cream, the garden's name below in bold gold between two hearts."""
    a = np.array(img)
    cx, cy = iso.project((0.0, SIGN_BOARD[0] + 0.1, SIGN_BOARD[1]), SIGN_THETA)
    cx, cy = int(round(cx + anchor[0])), int(round(cy + anchor[1]))
    shade = iso.hexrgb('#3a2315')

    def draw(cells, w, x0, y0, ink):
        pts = [(x0 + i, y0 + j) for (i, j) in cells]
        for (x, y) in pts:
            if a[y + 1, x, 3]:
                a[y + 1, x, :3] = shade
        for (x, y) in pts:
            if a[y, x, 3]:
                a[y, x, :3] = ink
    c1, w1 = _cells(top, SMALL)
    c2, w2 = _cells(name, BIG, bold=True)
    ch, wh = _cells('h', {'h': HEART})
    h_total = 5 + 3 + 7
    y_top = cy - h_total // 2 - 1
    draw(c1, w1, cx - w1 // 2, y_top, iso.hexrgb('#f3e6c4'))
    x2 = cx - w2 // 2
    draw(c2, w2, x2, y_top + 8, iso.hexrgb('#f6cf62'))
    for hx in (x2 - wh - 3, x2 + w2 + 3):
        draw(ch, wh, hx, y_top + 9, iso.hexrgb('#d65a6a'))
    return Image.fromarray(a)


def fence_model(along_u, spans=2, span=14.0):
    """A run of rustic fence. along_u: the rails follow the u axis (local y), else the v axis (local x)."""
    m = iso.Model()
    L = spans * span
    for k in range(spans + 1):
        t = -L / 2 + k * span
        c = (0, t, 0) if along_u else (t, 0, 0)
        m.add(iso.box((c[0], c[1], 6.5), (1.1, 1.1, 6.5), r=0.35), 'wood')
        m.add(iso.sphere((c[0], c[1], 13.2), 1.2), 'wood')
    for z in (5.0, 10.0):
        a, b = ((0, -L / 2, z), (0, L / 2, z)) if along_u else ((-L / 2, 0, z), (L / 2, 0, z))
        m.add(iso.capsule(a, b, 0.65), 'wood')

    def grain(P, N):
        return np.where(np.mod(P[:, 0] * 1.7 + P[:, 1] * 1.7 + P[:, 2] * 0.3, 3.0) < 0.5, -0.2, 0.0)
    m.patterns.update(wood=grain)
    return m


def fence(along_u):
    return scaled(fence_model(along_u), FENCE_SCALE)


FENCE_PALS = {'wood': FENCE}


# ----------------------------------------------------------------- flat sprites


def plot_sprite(kind, seed):
    """What grows in one plot, drawn over the soil the ground already shows."""
    rng = np.random.default_rng(seed)
    w, h = 70, 52
    ax, ay = 35, 37          # anchor = plot centre on the ground
    img = np.zeros((h, w, 4), np.uint8)

    def put(x, y, c, a=255):
        x, y = int(round(x)), int(round(y))
        if 0 <= x < w and 0 <= y < h:
            img[y, x, :3] = c
            img[y, x, 3] = a
    stem = iso.hexrgb('#4f7a3a')
    stem_d = iso.hexrgb('#3a5c2d')
    leaf = iso.hexrgb('#6e9a48')
    cols = {
        'rose': ('#b8304a', '#e0566a', '#7e1f33'),
        'tulip': ('#e07a9a', '#f6b3c4', '#b34d70'),
        'lavender': ('#8f72c4', '#b39ce0', '#654b96'),
        'daisy': ('#f3f0e2', '#ffffff', '#c9c4b0'),
        'sunflower': ('#f0c23c', '#ffe27a', '#c48d1e'),
    }
    n = 5
    pts = []
    for i in range(n):
        for j in range(n):
            u = -BED / 2 + (i + 0.5) * BED / n + rng.uniform(-2.2, 2.2)
            v = -BED / 2 + (j + 0.5) * BED / n + rng.uniform(-2.2, 2.2)
            pts.append((u, v))
    pts.sort(key=lambda p: p[0] + p[1])     # back to front
    for (u, v) in pts:
        x = ax + 0.8165 * (u - v)
        y = ay + 0.4082 * (u + v)
        if kind == 'soil':
            continue
        if kind == 'sprouts':
            put(x, y - 1, leaf)
            put(x - 1, y - 2, leaf)
            put(x + 1, y - 2, stem)
            continue
        base, hi, dk = (iso.hexrgb(c) for c in cols[kind])
        if kind == 'lavender':
            for dx in (-1, 1):
                for k in range(8):
                    put(x + dx, y - k, stem if k < 3 else (dk if k % 2 else base))
                put(x + dx, y - 8, hi)
            continue
        tall = {'rose': 7, 'tulip': 6, 'daisy': 5, 'sunflower': 13}[kind] + rng.integers(0, 3)
        for k in range(tall):
            put(x, y - k, stem_d if k < 1 else stem)
        put(x - 1, y - 2, leaf)
        put(x + 1, y - 3, leaf)
        top = y - tall
        if kind == 'sunflower':
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, -1), (-1, 1), (1, 1)):
                put(x + dx, top + dy, base if dy >= 0 else hi)
            put(x, top, iso.hexrgb('#6b4423'))
        elif kind == 'daisy':
            for dx, dy in ((-1, 0), (1, 0), (0, -1)):
                put(x + dx, top + dy, base)
            put(x, top, iso.hexrgb('#f2c94c'))
        else:
            put(x, top, base)
            put(x + 1, top, dk)
            put(x, top - 1, hi)
            put(x + 1, top - 1, base)
    # dark outline under each blossom so the plants read against the soil
    a = img[..., 3] > 0
    below = np.zeros_like(a)
    below[1:] = a[:-1]
    ring = below & ~a
    img[ring, :3] = (40, 34, 26)
    img[ring, 3] = 140
    return Image.fromarray(img), (ax, ay)


def blossom(img, seed, kind):
    """Scatters hydrangea flower heads over a bush image."""
    rng = np.random.default_rng(seed)
    a = np.array(img)
    h, w = a.shape[:2]
    pal = {'blue': ('#5f7fc4', '#8fa9e0', '#43599a', '#c4d2f2'),
           'pink': ('#d27aa0', '#eba6c4', '#a5527a', '#f8d2e2')}[kind]
    base, hi, dk, spark = (iso.hexrgb(c) for c in pal)
    alpha = a[..., 3] > 0
    for k in range(9):
        for _ in range(20):
            x, y = int(rng.integers(3, w - 4)), int(rng.integers(2, h - 6))
            if alpha[y - 1:y + 3, x - 1:x + 3].all():
                break
        a[y, x:x + 2, :3] = hi
        a[y + 1, x - 1:x + 3, :3] = base
        a[y + 2, x:x + 2, :3] = dk
        if k % 3 == 0:
            a[y, x, :3] = spark
    return Image.fromarray(a)
