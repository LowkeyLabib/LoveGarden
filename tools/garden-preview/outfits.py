"""Every boutique outfit as real 3D clothing on the models.

`people.build` hands over to `build` here when an outfit other than the approved default is
worn. The body, head, hair, hands, poses and camera are the same as the default look; only
the clothes change, and each garment has its own shape: skirts and tunics that follow the
legs, a sharee's pleats and pallu, dupattas, hoods, lapels, panjabi collars, kotis and prints.

Garments are described by a small spec (see OUTFITS). Palettes use the same four tones
(deep, shadow, base, light) as the rest of the art.
"""
import math

import numpy as np

import iso
import people
from iso import box, capsule, ellipsoid, loft, smin, sphere

# ------------------------------------------------------------------ palettes


def cloth(base, light=None):
    """Four tones from one base colour: cooler, deeper shadows and a warm light."""
    b = iso.hexrgb(base)
    shadow = np.clip(b * np.array([.80, .77, .82]) + np.array([2, 0, 5]), 0, 255)
    deep = np.clip(b * np.array([.61, .56, .64]) + np.array([4, 1, 8]), 0, 255)
    lt = iso.hexrgb(light) if light else np.clip(b + (255 - b) * .23 + np.array([5, 3, 0]), 0, 255)
    return np.stack([deep, shadow, b, lt]).astype(np.float32)


# ------------------------------------------------------------------ outfits
#
# top:     sweater | shirt | tee | hoodie | blazer | panjabi | kurta | bodice | blouse | choli | pajama
# sleeve:  long | rolled | three-quarter | short | puff | cap | none
# bottom:  jeans | trousers | pajama | salwar | churidar | leggings | bare
# skirt:   (length in leg units 0..1 from hip to ankle, flare in px, start height in the torso frame)
# drape:   pallu | dupatta | shawl
# extras:  pocket, strings, hood, collar, placket, koti, tie, apron, belt, lace, necklace, square-neck,
#          scoop, straps, midriff, buttons
# prints:  material -> dots | floral | check | jamdani | embroidery | pleats | stripes
OUTFITS = {
    # ---- Labib
    'fashion/labib/matching-pajamas': dict(
        person='labib', top='pajama', sleeve='long', bottom='pajama', shoe='slipper',
        extras=('collar', 'placket', 'piping'), prints={'top': 'check', 'bottom': 'check'},
        colors=dict(top='#7e9fc0', bottom='#7e9fc0', trim='#f3ead6', print='#b8cde0', shoe='#8a5a4a')),
    'fashion/labib/matching-hoodies': dict(
        person='labib', top='hoodie', sleeve='long', bottom='jeans', shoe='sneaker',
        extras=('hood', 'pocket', 'strings'), prints={},
        colors=dict(top='#8fa58a', top2='#7d9478', trim='#f0e8d4', bottom='#3a4258', shoe='#eae3d3')),
    'fashion/labib/romantic-formal-set': dict(
        person='labib', top='blazer', sleeve='long', bottom='trousers', shoe='oxford',
        extras=('tie', 'lapels', 'pocket-square'), prints={},
        colors=dict(top='#26304a', trim='#1b2236', under='#f1ece2', tie='#8e2f45', bottom='#20283c',
                    shoe='#1c1416', print='#c8566e')),
    'fashion/labib/desi-casual-kurti-panjabi': dict(
        person='labib', top='panjabi', sleeve='rolled', bottom='pajama', shoe='sandal', length=.5,
        extras=('band-collar', 'placket'), prints={'top': 'stripes'},
        colors=dict(top='#6f7d4a', trim='#5c6a3c', print='#7f8c57', bottom='#ece3cf', shoe='#7a4a30')),
    'fashion/labib/desi-pastel-kameez-panjabi': dict(
        person='labib', top='panjabi', sleeve='long', bottom='pajama', shoe='sandal', length=.55,
        extras=('band-collar', 'placket', 'buttons'), prints={},
        colors=dict(top='#a796c6', trim='#f2ecf4', bottom='#f3eee6', shoe='#7a4a30')),
    'fashion/labib/desi-lal-par-sharee-white-panjabi': dict(
        person='labib', top='panjabi', sleeve='long', bottom='pajama', shoe='sandal', length=.58,
        extras=('band-collar', 'placket', 'hem-border', 'cuffs'), prints={},
        colors=dict(top='#f4efe4', trim='#b3262e', border='#b3262e', bottom='#f2ede2', shoe='#7a4a30')),
    'fashion/labib/desi-black-sharee-black-panjabi': dict(
        person='labib', top='panjabi', sleeve='long', bottom='pajama', shoe='oxford', length=.58,
        extras=('band-collar', 'placket', 'hem-border', 'cuffs'), prints={'border': 'embroidery'},
        colors=dict(top='#1d1a1f', trim='#b8693a', border='#b8693a', print='#e9a05e', bottom='#2a2629',
                    shoe='#1c1416')),
    'fashion/labib/desi-eid-special-matching-set': dict(
        person='labib', top='panjabi', sleeve='long', bottom='pajama', shoe='nagra', length=.6,
        extras=('band-collar', 'placket', 'koti', 'buttons'), prints={'vest': 'embroidery'},
        colors=dict(top='#f1ead7', trim='#cfa64a', vest='#1f6a52', print='#e0bd5c', bottom='#efe8d6',
                    shoe='#c19a45')),
    'fashion/labib/desi-jamdani-sharee-premium-panjabi': dict(
        person='labib', top='panjabi', sleeve='long', bottom='pajama', shoe='nagra', length=.62,
        extras=('band-collar', 'placket', 'hem-border', 'cuffs', 'stole'), prints={'top': 'jamdani', 'drape': 'jamdani'},
        colors=dict(top='#2e3f78', trim='#eee5cf', border='#eee5cf', print='#d9d2c0', bottom='#efe9db',
                    drape='#eee5cf', shoe='#d8c08a')),
    'fashion/labib/desi-wedding-inspired-couple-set': dict(
        person='labib', top='panjabi', sleeve='long', bottom='churidar', shoe='nagra', length=.72,
        extras=('band-collar', 'placket', 'hem-border', 'cuffs', 'shawl', 'buttons'),
        prints={'top': 'embroidery', 'drape': 'embroidery'},
        colors=dict(top='#efe2c2', trim='#c99a3a', border='#c99a3a', print='#d9b257', bottom='#f2ead6',
                    drape='#9e2233', shoe='#c99a3a')),
    'fashion/labib/winter-shawl-set': dict(
        person='labib', top='sweater', sleeve='long', bottom='trousers', shoe='shoe', extras=('shawl',),
        prints={'top': 'knit', 'drape': 'embroidery'},
        colors=dict(top='#8a6a4f', trim='#735740', print='#d9b46a', bottom='#3c4150', drape='#8e3540', shoe='#4a3426')),
    'fashion/labib/matching-knit-sweaters': dict(
        person='labib', top='sweater', sleeve='long', bottom='jeans', shoe='sneaker',
        prints={'top': 'knit-heart'},
        colors=dict(top='#b8434f', trim='#9c3541', print='#f6e7d8', bottom='#3b4a66', shoe='#e9e4da')),
    'fashion/labib/gothic-velvet-set': dict(
        person='labib', top='blazer', sleeve='long', bottom='jeans', shoe='boot',
        extras=('lapels', 'buttons', 'belt'), prints={},
        colors=dict(top='#18171c', trim='#9a9ca6', under='#2b2a31', bottom='#222128', shoe='#0d0c10')),
    # ---- Mehezad
    'fashion/mehezad/pink-summer-dress': dict(
        person='mehezad', top='bodice', sleeve='cap', bottom='bare', shoe='sandal',
        skirt=dict(length=.56, flare=3.2), extras=('belt', 'scoop'), prints={'top': 'dots', 'skirt': 'dots'},
        colors=dict(top='#e892a6', skirt='#e892a6', trim='#fff0ea', print='#fbe1e4', shoe='#c98f6a')),
    'fashion/mehezad/cozy-hoodie': dict(
        person='mehezad', top='hoodie', sleeve='long', bottom='leggings', shoe='sneaker',
        extras=('hood', 'pocket', 'strings', 'oversized'), prints={},
        colors=dict(top='#b9a6d2', top2='#a993c4', trim='#f4eee6', bottom='#3a3442', shoe='#efe8dc')),
    'fashion/mehezad/cottagecore-dress': dict(
        person='mehezad', top='bodice', sleeve='puff', bottom='bare', shoe='boot',
        skirt=dict(length=.86, flare=2.8), extras=('square-neck', 'apron', 'lace'),
        prints={'top': 'floral', 'skirt': 'floral'},
        colors=dict(top='#a9b98c', skirt='#a9b98c', top2='#f5efe0', trim='#fbf6ea', print='#f2d6dc',
                    shoe='#6a4130')),
    'fashion/mehezad/matching-pajamas': dict(
        person='mehezad', top='pajama', sleeve='long', bottom='pajama', shoe='slipper',
        extras=('collar', 'placket', 'piping'), prints={'top': 'check', 'bottom': 'check'},
        colors=dict(top='#7e9fc0', bottom='#7e9fc0', trim='#f3ead6', print='#b8cde0', shoe='#e9c9c9')),
    'fashion/mehezad/matching-hoodies': dict(
        person='mehezad', top='hoodie', sleeve='long', bottom='jeans', shoe='sneaker',
        extras=('hood', 'pocket', 'strings'), prints={},
        colors=dict(top='#8fa58a', top2='#7d9478', trim='#f0e8d4', bottom='#465069', shoe='#eae3d3')),
    'fashion/mehezad/romantic-formal-set': dict(
        person='mehezad', top='bodice', sleeve='none', bottom='bare', shoe='heel',
        skirt=dict(length=1.0, flare=4.6), extras=('straps', 'necklace', 'sheen'), prints={},
        colors=dict(top='#8e2f45', skirt='#8e2f45', trim='#8e2f45', shoe='#2a1c22')),
    'fashion/mehezad/desi-floral-kurti': dict(
        person='mehezad', top='kurta', sleeve='three-quarter', bottom='churidar', shoe='jutti',
        skirt=dict(length=.5, flare=1.6), extras=('scoop', 'hem-border'), prints={'top': 'floral', 'skirt': 'floral'},
        colors=dict(top='#d9768d', skirt='#d9768d', trim='#f6dfa0', border='#f6dfa0', print='#fbe9c9',
                    bottom='#f3ece0', shoe='#c9a14a')),
    'fashion/mehezad/desi-cotton-kameez': dict(
        person='mehezad', top='kurta', sleeve='three-quarter', bottom='salwar', shoe='jutti',
        skirt=dict(length=.6, flare=1.8), extras=('scoop', 'hem-border', 'placket'), prints={'border': 'embroidery'},
        colors=dict(top='#3f8f8c', skirt='#3f8f8c', trim='#efe3c4', border='#efe3c4', print='#c9a14a',
                    bottom='#efe8db', shoe='#8a5a3a')),
    'fashion/mehezad/desi-pastel-salwar-kameez': dict(
        person='mehezad', top='kurta', sleeve='three-quarter', bottom='salwar', shoe='jutti',
        skirt=dict(length=.62, flare=2.0), drape='dupatta', extras=('scoop', 'hem-border'), prints={},
        colors=dict(top='#b9a3d8', skirt='#b9a3d8', trim='#f3eefa', border='#f3eefa', bottom='#b9a3d8',
                    drape='#a9dcc4', shoe='#c9a14a')),
    'fashion/mehezad/desi-anarkali-dress': dict(
        person='mehezad', top='bodice', sleeve='long', bottom='churidar', shoe='jutti',
        skirt=dict(length=.97, flare=6.0, waist=7.0), drape='dupatta',
        extras=('scoop', 'hem-border', 'yoke'), prints={'border': 'embroidery', 'skirt': 'pleats'},
        colors=dict(top='#6a3a8c', skirt='#6a3a8c', trim='#d9b04a', border='#d9b04a', print='#f2d27a',
                    drape='#c9a6e0', bottom='#e9dff0', shoe='#c9a14a')),
    'fashion/mehezad/desi-lal-par-sharee': dict(
        person='mehezad', top='blouse', sleeve='short', bottom='bare', shoe='sandal',
        skirt=dict(length=1.0, flare=3.4), drape='pallu', extras=('midriff',),
        prints={'skirt': 'pleats'}, border=2.6,
        colors=dict(top='#b3262e', skirt='#f4ecdc', drape='#f4ecdc', border='#b3262e', shoe='#b3262e')),
    'fashion/mehezad/desi-black-sharee': dict(
        person='mehezad', top='blouse', sleeve='short', bottom='bare', shoe='sandal',
        skirt=dict(length=1.0, flare=3.4), drape='pallu', extras=('midriff',),
        prints={'skirt': 'pleats', 'border': 'embroidery'}, border=2.2,
        colors=dict(top='#1d1a1f', skirt='#1d1a1f', drape='#1d1a1f', border='#c99a3a', print='#f0cf72',
                    shoe='#c99a3a')),
    'fashion/mehezad/desi-jamdani-sharee': dict(
        person='mehezad', top='blouse', sleeve='short', bottom='bare', shoe='sandal',
        skirt=dict(length=1.0, flare=3.4), drape='pallu', extras=('midriff',),
        prints={'skirt': 'jamdani', 'drape': 'jamdani'}, border=1.8,
        colors=dict(top='#f1ece0', skirt='#4e9c86', drape='#4e9c86', border='#f1ece0', print='#eef3e6',
                    shoe='#c99a3a')),
    'fashion/mehezad/desi-festive-lehenga': dict(
        person='mehezad', top='choli', sleeve='short', bottom='bare', shoe='jutti',
        skirt=dict(length=1.0, flare=6.4), drape='pallu', extras=('midriff', 'necklace'),
        prints={'skirt': 'embroidery', 'drape': 'dots'}, border=2.4,
        colors=dict(top='#e0628e', skirt='#e8892e', drape='#f0a3bf', border='#c94f7c', print='#ffd36b',
                    shoe='#c9a14a')),
    'fashion/mehezad/desi-casual-kurti-panjabi': dict(
        person='mehezad', top='kurta', sleeve='three-quarter', bottom='jeans', shoe='jutti',
        skirt=dict(length=.42, flare=1.4), extras=('scoop', 'placket'), prints={'top': 'floral', 'skirt': 'floral'},
        colors=dict(top='#e3b54e', skirt='#e3b54e', trim='#fff4dc', print='#fff1cf', bottom='#465069',
                    shoe='#8a5a3a')),
    'fashion/mehezad/desi-pastel-kameez-panjabi': dict(
        person='mehezad', top='kurta', sleeve='three-quarter', bottom='salwar', shoe='jutti',
        skirt=dict(length=.62, flare=2.0), drape='dupatta', extras=('scoop', 'hem-border'), prints={},
        colors=dict(top='#9fd6bf', skirt='#9fd6bf', trim='#f4fbf6', border='#f4fbf6', bottom='#f3efe6',
                    drape='#b9a6d8', shoe='#c9a14a')),
    'fashion/mehezad/desi-lal-par-sharee-white-panjabi': dict(
        person='mehezad', top='blouse', sleeve='short', bottom='bare', shoe='sandal',
        skirt=dict(length=1.0, flare=3.4), drape='pallu', extras=('midriff', 'necklace'),
        prints={'skirt': 'pleats', 'border': 'embroidery'}, border=3.0,
        colors=dict(top='#c0262e', skirt='#f6efe0', drape='#f6efe0', border='#c0262e', print='#e9b34c',
                    shoe='#c0262e')),
    'fashion/mehezad/desi-black-sharee-black-panjabi': dict(
        person='mehezad', top='blouse', sleeve='short', bottom='bare', shoe='sandal',
        skirt=dict(length=1.0, flare=3.4), drape='pallu', extras=('midriff',),
        prints={'skirt': 'pleats', 'border': 'embroidery'}, border=2.2,
        colors=dict(top='#b8693a', skirt='#1d1a1f', drape='#1d1a1f', border='#b8693a', print='#e9a05e',
                    shoe='#b8693a')),
    'fashion/mehezad/desi-eid-special-matching-set': dict(
        person='mehezad', top='bodice', sleeve='long', bottom='churidar', shoe='jutti',
        skirt=dict(length=.97, flare=6.0, waist=7.0), drape='dupatta',
        extras=('scoop', 'hem-border', 'yoke', 'necklace'), prints={'border': 'embroidery', 'skirt': 'pleats'},
        colors=dict(top='#1f6a52', skirt='#1f6a52', trim='#d9b04a', border='#d9b04a', print='#f2d27a',
                    drape='#efe6cf', bottom='#efe6cf', shoe='#c9a14a')),
    'fashion/mehezad/desi-jamdani-sharee-premium-panjabi': dict(
        person='mehezad', top='blouse', sleeve='short', bottom='bare', shoe='sandal',
        skirt=dict(length=1.0, flare=3.4), drape='pallu', extras=('midriff',),
        prints={'skirt': 'jamdani', 'drape': 'jamdani'}, border=2.0,
        colors=dict(top='#eee5cf', skirt='#2f4f8f', drape='#2f4f8f', border='#eee5cf', print='#e8e2d2',
                    shoe='#d8c08a')),
    'fashion/mehezad/desi-wedding-inspired-couple-set': dict(
        person='mehezad', top='choli', sleeve='short', bottom='bare', shoe='jutti',
        skirt=dict(length=1.0, flare=6.8), drape='veil', extras=('midriff', 'necklace', 'tikli'),
        prints={'skirt': 'embroidery', 'drape': 'embroidery', 'top': 'embroidery'}, border=2.8,
        colors=dict(top='#a51d2d', skirt='#a51d2d', drape='#c2283a', border='#d9a640', print='#f0c95a',
                    shoe='#d9a640')),
    'fashion/mehezad/winter-shawl-set': dict(
        person='mehezad', top='kurta', sleeve='long', bottom='churidar', shoe='jutti',
        skirt=dict(length=.6, flare=1.3), drape='shawl', extras=('scoop', 'hem-border'), prints={'drape': 'embroidery'},
        colors=dict(top='#36624f', skirt='#36624f', trim='#e9d9b0', border='#e9d9b0', print='#d9b46a',
                    bottom='#efe8db', drape='#8e3540', shoe='#8a5a3a')),
    'fashion/mehezad/matching-knit-sweaters': dict(
        person='mehezad', top='sweater', sleeve='long', bottom='jeans', shoe='sneaker',
        prints={'top': 'knit-heart'},
        colors=dict(top='#f1e6d2', trim='#ddd0b8', print='#b8434f', bottom='#4a5a7a', shoe='#e9e4da')),
    'fashion/mehezad/gothic-velvet-set': dict(
        person='mehezad', top='bodice', sleeve='puff', bottom='bare', shoe='boot',
        skirt=dict(length=1.0, flare=3.4), extras=('square-neck', 'necklace', 'lace', 'belt', 'sheen'),
        prints={'skirt': 'stripes'},
        colors=dict(top='#18171c', skirt='#18171c', trim='#2e2c35', print='#2a2830', top2='#2e2c35', shoe='#0d0c10')),
}

DEFAULTS = {'fashion/labib/default-black': 'labib', 'fashion/mehezad/default-pink': 'mehezad'}
SHOE_LIGHT = {'sneaker': '#ffffff'}


def palettes(spec):
    pal = {k: cloth(v, SHOE_LIGHT.get(spec.get('shoe')) if k == 'shoe' else None) for k, v in spec['colors'].items()}
    for need, fall in (('skirt', 'top'), ('top2', 'top'), ('trim', 'top'), ('border', 'trim'), ('print', 'trim'),
                       ('drape', 'top'), ('vest', 'top'), ('tie', 'trim'), ('under', 'trim'), ('bottom', 'top')):
        pal.setdefault(need, pal.get(fall, pal['top']))
    pal['sole'] = people.PAL[spec['person']]['sole']
    return pal


def wear(person, outfit):
    """Dress a person for the following bakes. None or a default id restores the approved look."""
    if outfit in DEFAULTS or outfit is None:
        people.OUTFIT[person] = None
        return
    spec = OUTFITS[outfit]
    assert spec['person'] == person, (person, outfit)
    people.OUTFIT[person] = outfit
    people.PAL[person].update(palettes(spec))
    people.PATTERNS[person] = {k: v for k, v in people.PATTERNS[person].items() if k == 'hair'}


# ------------------------------------------------------------------ helpers

def frame_local(origin, M):
    return lambda p: (p - origin) @ M


def around(q, radius=5.0):
    """Surface coordinates on a body-centred garment: distance round the waist, and height."""
    return np.arctan2(q[:, 0], q[:, 1]) * radius, q[:, 2]


def motif(kind, u, z):
    """Where a print's second colour shows, on surface coordinates u (round the body) and z."""
    if kind == 'dots':
        a, b = np.mod(u + np.where(np.mod(np.floor(z / 3.2), 2) > 0, 1.8, 0), 3.6) - 1.8, np.mod(z, 3.2) - 1.6
        return a * a + b * b < .3
    if kind == 'floral':
        row = np.floor(z / 3.4)
        a = np.mod(u + row * 1.9, 3.8) - 1.9
        b = np.mod(z, 3.4) - 1.7
        return (a * a + b * b < .3) | ((np.abs(a) + np.abs(b - .8) < .25))
    if kind == 'check':
        return (np.mod(u, 3.2) < .9) ^ (np.mod(z, 3.2) < .9)
    if kind == 'jamdani':
        row = np.floor(z / 3.0)
        a = np.mod(u + row * 1.6, 3.2) - 1.6
        b = np.mod(z, 3.0) - 1.5
        return np.abs(a) + np.abs(b) < .46
    if kind == 'embroidery':
        row = np.floor(z / 2.6)
        a = np.mod(u + row * 1.4, 2.8) - 1.4
        b = np.mod(z, 2.6) - 1.3
        return a * a + b * b < .22
    if kind == 'stripes':
        return np.mod(u, 2.2) < .55
    if kind == 'knit-heart':  # one heart knitted into the chest, over the left side
        a, b = (u + 1.4) / 2.1, (z - 9.8) / 2.1
        return (a * a + b * b - 1) ** 3 - a * a * b ** 3 < 0
    return np.zeros(len(u), bool)


def shade_pattern(kind):
    if kind == 'pleats':
        def fn(p, n):
            return np.where(np.mod(p[:, 0] * 1.25 + p[:, 1] * .3, 2.0) < 1.0, .13, -.11)
        return fn
    if kind == 'sheen':
        def fn(p, n):
            return .16 * np.clip(np.sin(p[:, 0] * .9 + p[:, 2] * .12), 0, 1) - .04
        return fn
    if kind in ('knit', 'knit-heart'):
        return people.knit
    return None


def leg_point(J, i, s):
    """Point along a leg: s = 0 at the hip, .5 at the knee, 1 at the ankle."""
    hip, knee, ankle = J['hips'][i], J['knees'][i], J['ankles'][i]
    if s <= .5:
        return hip + (knee - hip) * (s / .5)
    return knee + (ankle - knee) * ((s - .5) / .5)


def leg_radius(ch, s):
    (t0, t1), (s0, s1) = ch['thigh_r'], ch['shin_r']
    if s <= .5:
        return t0 + (t1 - t0) * (s / .5)
    return s0 + (s1 - s0) * ((s - .5) / .5)


def skirt_sdf(ch, J, length, flare, top=None, hem_floor=False, thickness=0.0, start=0.0):
    """A skirt that follows the legs: horizontal stadium slices between the legs, flaring out
    toward the hem. It works the same standing, walking and sitting."""
    pel, Mt = J['pelvis'], J['Mt']
    rows = []
    depth = ch['torso'][0][2] + .25 + thickness
    n = max(3, int(math.ceil((length - start) / .07)))
    for k in range(n + 1):
        s = start + (length - start) * k / n
        a, b = leg_point(J, 0, s), leg_point(J, 1, s)
        c = (a + b) / 2
        r = depth + flare * (max(0, s - .05) / .95) ** 1.15
        half = np.linalg.norm(b - a) / 2 + leg_radius(ch, s) + .55 + thickness - r
        d = (b - a) / max(np.linalg.norm(b - a), 1e-6)
        if half > 0:
            rows.append(capsule(c - d * half, c + d * half, r))
        else:
            rows.append(sphere(c, r))
    parts = list(rows)
    if top is not None:  # carry the skirt up to a raised waist (an Anarkali's yoke)
        z0 = ch['torso'][0][0]
        sec = [r for r in ch['torso'] if r[0] <= top + .01]
        lift = [(z, w + .45 + thickness, dd + .45 + thickness, y, x, yaw) for z, w, dd, y, x, yaw in sec]
        if lift and lift[-1][0] < top:
            last = lift[-1]
            lift.append((top,) + tuple(last[1:]))
        if len(lift) >= 2:
            parts.append(loft(pel, Mt, lift))
    f = smin(parts, 1.6)
    # A level hem: at the ankles for a floor-length skirt, else across the last slice.
    ends = [leg_point(J, i, length)[2] for i in (0, 1)]
    floor = min(J['ankles'][0][2], J['ankles'][1][2]) + 1.25 if hem_floor else min(ends) - .2
    level = flare > 1.9 or hem_floor
    hem = (lambda p: np.maximum(f(p), floor - p[:, 2])) if level else f
    end = rows[-1]

    def hem_distance(p):
        if level:
            return p[:, 2] - floor
        return end(p) + 1.2
    return hem, hem_distance, floor


# ------------------------------------------------------------------ build

def build(ch, pose, outfit):
    spec = OUTFITS[outfit]
    ex = set(spec.get('extras', ()))
    prints = spec.get('prints', {})
    J = people.solve(ch, pose)
    m = iso.Model()
    lab = ch['name'] == 'labib'
    Mt, Mc, Mh = J['Mt'], J['Mc'], J['Mh']
    pel = J['pelvis']
    torso_q = frame_local(pel, Mt)
    chest_q = frame_local(pel, Mc)
    patterns = {}

    def printed(base, kind_key=None, local=torso_q, radius=5.0):
        """Material function: base cloth with its print's second colour."""
        kind = prints.get(kind_key or base)
        if kind in (None, 'pleats', 'sheen'):
            return lambda p: np.full(len(p), base, dtype=object)

        def fn(p):
            u, z = around(local(p), radius)
            return np.where(motif(kind, u, z), 'print', base).astype(object)
        return fn

    for key, kind in prints.items():
        fn = shade_pattern(kind)
        if fn is not None:
            patterns[key] = (lambda fn: lambda p, n: fn(torso_q(p), n))(fn)
    if 'sheen' in ex:
        patterns['skirt'] = (lambda fn: lambda p, n: fn(torso_q(p), n))(shade_pattern('sheen'))
        patterns['top'] = patterns['skirt']

    top, sleeve, bottom = spec['top'], spec['sleeve'], spec['bottom']
    skirt = spec.get('skirt')
    if top == 'panjabi':
        skirt = dict(length=spec.get('length', .55), flare=1.3, tunic=True)
    if top in ('blazer',):
        skirt = dict(length=.2, flare=.8, tunic=True)
    if top in ('hoodie', 'pajama') and not lab:
        skirt = dict(length=.16 if 'oversized' not in ex else .24, flare=.9, tunic=True)
    if top == 'pajama' and lab:
        skirt = dict(length=.14, flare=.7, tunic=True)

    # ---- legs and shoes
    shoe = spec.get('shoe', 'shoe')
    legwear = {'jeans': (0, 0), 'trousers': (0, 0), 'pajama': (.55, .75), 'salwar': (1.05, 1.15),
               'churidar': (-.15, -.25), 'leggings': (-.2, -.3), 'bare': (0, 0)}[bottom]
    bottom_mat = 'skin' if bottom == 'bare' else 'bottom'
    for side, hip, knee, ankle, ft in zip((-1, 1), J['hips'], J['knees'], J['ankles'], J['feet']):
        f, d = people.foot_frame(ft)
        fw, fl, fh = ch['foot']
        c = ankle + f * (fl * 0.42) + d * (fh * 1.05)
        Mf = np.stack([np.array([1.0, 0, 0]), f, -d], axis=1)
        if shoe in ('sandal', 'jutti', 'slipper', 'heel', 'nagra'):
            # open or slip-on footwear: a slimmer shoe over a bare instep
            m.add(box(c, (fw * .96, fl, fh * .9), Mf, r=min(fw, fh) * 0.8), 'shoe' if shoe != 'sandal' else 'skin')
            if shoe == 'sandal':
                m.add(capsule(c + f * (fl * .25) - d * (fh * .2), c + f * (fl * .25) - d * (fh * .2) + np.array([0, 0, .01]),
                              fw * .98), 'shoe')
            if shoe in ('jutti', 'nagra'):
                m.add(capsule(c + f * (fl * .9), c + f * (fl * 1.15) - d * (fh * .7), .45), 'shoe')
        else:
            m.add(box(c, (fw, fl, fh), Mf, r=min(fw, fh) * 0.85), 'shoe')
        m.add(box(c + d * (fh * 0.85), (fw * 1.02, fl * 1.02, fh * 0.3), Mf, r=0.25), 'sole')
        if shoe == 'boot' or (ch['boot'] and shoe in ('shoe', 'oxford')):
            m.add(capsule(ankle + d * 0.4, ankle - d * (1.6 if shoe != 'boot' else 3.4) + f * 0.2, 1.75 if lab else 1.6,
                          1.7 if lab else 1.55), 'shoe')
        t0, t1 = ch['thigh_r']
        s0, s1 = ch['shin_r']
        gt, gs = legwear
        if bottom == 'salwar':
            # baggy through the leg, gathered into a cuff at the ankle
            mid = knee + (ankle - knee) * .45
            cuff = ankle - d * -.9
            m.add(capsule(hip, knee, t0 + gt, t1 + gt), 'bottom')
            m.add(capsule(knee, mid, t1 + gt, s0 + gs), 'bottom')
            m.add(capsule(mid, cuff, s0 + gs, s1 - .35), 'bottom')
            m.add(capsule(cuff - (cuff - mid) * .05, cuff, s1 - .1, s1 - .15), 'trim')
            continue
        cuff = ankle - d * ((0.2 if lab else -0.6) if bottom not in ('pajama',) else -.4)
        thigh = bottom_mat if bottom != 'bare' else 'skin'
        if top == 'sweater':
            # a sweater's hem sits level across the hips: the top of the thighs is the sweater
            band = ch['torso'][0][0] - .2
            def thigh(p, band=band):
                z = torso_q(p)[:, 2]
                out = np.full(len(p), bottom_mat, dtype=object)
                out[z > band - 1.3] = 'trim'
                out[z > band] = 'top'
                return out
        m.add(capsule(hip, knee, t0 + gt, t1 + gt), thigh)
        m.add(capsule(knee, cuff if bottom != 'bare' else ankle + (knee - ankle) * .08, s0 + gs, s1 + gs),
              printed(bottom_mat, 'bottom') if bottom_mat == 'bottom' else 'skin')
        if bottom == 'churidar':  # gathered folds above the ankle
            for k in (.62, .74, .86):
                m.add(capsule(knee + (cuff - knee) * k, knee + (cuff - knee) * (k + .05), s0 + gs + .32), 'bottom')

    # ---- torso
    sections = ch['torso']
    tor = loft(pel, Mt, sections)
    if 'bust' in ch:
        (bx, by, bz), br = ch['bust']
        tor = smin([tor] + [ellipsoid(pel + Mc @ np.array([s * bx, by, bz]), br, Mc) for s in (-1, 1)], 1.1)
    waist = -2.4 if lab else 3.0
    neck_z = sections[-1][0]
    top_print = printed('top')

    def torso_mat(p):
        q = torso_q(p)
        x, y, z = q[:, 0], q[:, 1], q[:, 2]
        out = np.where(z < waist, 'bottom' if bottom != 'bare' else 'skin', 'top').astype(object)
        upper = out == 'top'
        out[upper] = top_print(p[upper])
        front = y > .4
        if top == 'blouse' or top == 'choli':
            crop = 7.4 if top == 'choli' else 6.2
            out[(z >= waist) & (z < crop)] = 'skin'
        if 'scoop' in ex:
            out[front & (z > neck_z - 2.8 + .12 * x * x)] = 'skin'
        if 'square-neck' in ex:
            out[front & (z > neck_z - 3.4) & (np.abs(x) < 2.6)] = 'skin'
            out[front & (np.abs(z - (neck_z - 3.4)) < .45) & (np.abs(x) < 2.8)] = 'trim'
        if sleeve in ('none',) and 'straps' in ex:
            out[(z > neck_z - 3.2) & ~((np.abs(np.abs(x) - 2.6) < .55))] = 'skin'
            out[(z > neck_z - 4.4) & (z <= neck_z - 3.2) & front & (np.abs(x) < 1.6)] = 'skin'
        if 'belt' in ex:
            out[np.abs(z - (waist + .3)) < .55] = 'trim'
        if 'yoke' in ex:
            out[np.abs(z - 7.0) < .5] = 'trim'
        if 'placket' in ex and top in ('kurta', 'panjabi', 'pajama'):
            out[front & (np.abs(x) < .55) & (z > neck_z - (7.5 if top != 'pajama' else 20))] = 'trim'
        if top == 'blazer':
            v = front & (np.abs(x) < np.maximum(0, (z - 4.0)) * .3)
            out[v] = 'under'
            out[v & (np.abs(x) < .5) & (z > 5.0) & (z < neck_z - .8)] = 'tie'
            out[front & ~v & (np.abs(x) < np.maximum(0, (z - 4.0)) * .3 + .9) & (z > 6.5)] = 'trim'
        if top == 'hoodie' and 'pocket' in ex:
            out[front & (np.abs(x) < 3.0 - .25 * (z - waist + 1)) & (z > waist - 1.6) & (z < waist + 3.8)] = 'top2'
        return out

    shell = {'hoodie': .62 if 'oversized' not in ex else .9, 'blazer': .5, 'pajama': .32, 'panjabi': .3, 'kurta': .22,
             'sweater': .5}.get(top, 0.0)
    if shell:
        sec = [(z, w + shell + (.2 if (top == 'blazer' and z > 12) else 0), dd + shell, y, x, yaw)
               for z, w, dd, y, x, yaw in sections[:-1]]
        sec[0] = (sec[0][0] - 1.5,) + sec[0][1:]
        body = loft(pel, Mt, sec)
        if 'bust' in ch:
            (bx, by, bz), br = ch['bust']
            body = smin([body] + [ellipsoid(pel + Mc @ np.array([s * bx, by, bz]), np.array(br) + shell, Mc)
                                  for s in (-1, 1)], 1.3)
        def shell_mat(p):
            # The shell is the garment itself: below the waist it is still the top (a hoodie's
            # band, a kurta's hips), never the trousers, or they show through it from behind.
            out = torso_mat(p)
            low = (torso_q(p)[:, 2] < waist) & np.isin(out, ('bottom', 'skin'))
            out[low] = top_print(p[low])
            if top == 'sweater':  # a ribbed band round the hem
                out[torso_q(p)[:, 2] < sections[0][0] - .2] = 'trim'
            return out
        m.add(tor, torso_mat)
        m.add(body, shell_mat)
    else:
        m.add(tor, torso_mat)

    # ---- skirts, tunic hems
    if skirt:
        tunic = skirt.get('tunic')
        floor_len = skirt['length'] >= .95
        f, hem_d, floor = skirt_sdf(ch, J, skirt['length'], skirt['flare'], top=skirt.get('waist'),
                                    hem_floor=floor_len,
                                    # a kameez hangs loose over a salwar's baggy legs, never tight against them
                                    thickness=shell * .8 if tunic else (.65 if bottom == 'salwar' else 0),
                                    start=0.0)
        base = 'top' if tunic else 'skirt'
        skirt_print = printed(base, 'skirt' if not tunic else 'top')
        border_w = spec.get('border', 1.2)
        has_border = 'hem-border' in ex or spec.get('border') or top in ('blouse', 'choli')
        pallu = spec.get('drape') == 'pallu'

        def skirt_mat(p):
            out = skirt_print(p)
            q = torso_q(p)
            if has_border:
                near = hem_d(p) < border_w
                out[near] = 'border'
                if prints.get('border') == 'embroidery':
                    u, z = around(q)
                    out[near & motif('embroidery', u, z)] = 'print'
            if 'apron' in ex:
                ap = (q[:, 1] > 1.0) & (np.abs(q[:, 0]) < 3.6) & (q[:, 2] > -14) & (out != 'border')
                out[ap] = 'top2'
            if pallu:  # the pleats gather in a strip down the front
                pass
            return out
        m.add(f, skirt_mat)
        if 'apron' in ex:  # apron ties at the back of the waist
            m.add(capsule(pel + Mt @ np.array([-1.2, -4.4, 2.6]), pel + Mt @ np.array([-1.8, -5.0, -.8]), .45), 'top2')
            m.add(capsule(pel + Mt @ np.array([1.2, -4.4, 2.6]), pel + Mt @ np.array([1.5, -5.0, -.9]), .45), 'top2')
        if 'lace' in ex and not floor_len:
            pass
        if pallu or top in ('blouse', 'choli'):
            patterns.setdefault('skirt', (lambda fn: lambda p, n: fn(torso_q(p), n))(shade_pattern('pleats')))

    # ---- neck, head, face and hair
    people.add_head(m, ch, pose, J)

    # ---- collars, hoods and drapes
    n0 = J['neck0']
    if 'band-collar' in ex:
        for s in (-1, 1):
            m.add(capsule(n0 + Mc @ np.array([0, 1.85, -.1]), n0 + Mc @ np.array([s * 1.95, -.2, -.25]), .55), 'trim')
            m.add(capsule(n0 + Mc @ np.array([s * 1.95, -.2, -.25]), n0 + Mc @ np.array([0, -1.7, -.35]), .5), 'trim')
    if 'collar' in ex:
        for s in (-1, 1):
            m.add(capsule(n0 + Mc @ np.array([s * 1.5, .5, -.2]), n0 + Mc @ np.array([s * 2.9, 1.9, -2.0]), .55), 'trim')
    if top == 'blazer':
        for s in (-1, 1):
            m.add(capsule(n0 + Mc @ np.array([s * 1.6, .3, -.2]), n0 + Mc @ np.array([s * 2.8, 1.6, -1.6]), .45), 'under')
        if 'pocket-square' in ex:
            m.add(box(pel + Mc @ np.array([-3.2, 3.95 + .3, 11.2]), (.75, .3, .5)), 'print')
    if 'hood' in ex:
        hood = ellipsoid(n0 + Mc @ np.array([0, -2.6, .6]), (3.9 if lab else 3.5, 2.0, 2.3), Mc)
        m.add(hood, 'top')
        m.add(capsule(n0 + Mc @ np.array([-2.0, .2, .4]), n0 + Mc @ np.array([2.0, .2, .4]), .85), 'top')
    if 'strings' in ex:
        for s in (-1, 1):
            a = n0 + Mc @ np.array([s * .8, 1.6 + shell, -.6])
            m.add(capsule(a, a + Mc @ np.array([s * .1, .55, -4.2]), .3), 'trim')
    if 'koti' in ex:
        vest = [(z, w + .75, dd + .75, y, x, yaw) for z, w, dd, y, x, yaw in sections[:-1] if z < 15.4]
        vest[0] = (vest[0][0] - 1.0,) + vest[0][1:]
        vsdf = loft(pel, Mt, vest)

        def vest_mat(p):
            q = torso_q(p)
            out = np.full(len(p), 'vest', dtype=object)
            u, z = around(q)
            out[motif('embroidery', u, z) & (np.abs(q[:, 0]) > 1.2)] = 'print'
            out[(q[:, 1] > .5) & (np.abs(q[:, 0]) < 1.25)] = 'trim'
            return out
        open_front = lambda p: np.maximum(vsdf(p), 1.05 - np.abs(torso_q(p)[:, 0]))
        m.add(lambda p: np.where(torso_q(p)[:, 1] > 0, open_front(p), vsdf(p)), vest_mat)
    drape = spec.get('drape')
    if 'shawl' in ex:
        drape = 'shawl'
    if 'stole' in ex:
        drape = 'stole'
    if drape in ('pallu', 'shawl'):
        add_pallu(m, ch, pose, J, sections, wide=drape == 'shawl', border='border' if drape == 'pallu' else 'trim',
                  prints=prints)
    if drape in ('dupatta', 'stole', 'veil'):
        add_dupatta(m, ch, pose, J, veil=drape == 'veil', stole=drape == 'stole')
    if 'necklace' in ex:
        for k in range(-3, 4):
            a = math.radians(k * 22)
            m.mark(n0 + Mc @ np.array([math.sin(a) * 2.1, .8 + math.cos(a) * 1.6, -1.6 - .5 * math.cos(a)]),
                   people.PAL['mehezad']['gold'][3], 1.0)
    if 'tikli' in ex:
        rx, ry, rz = ch['head']
        m.mark(J['head'] + Mh @ np.array([0, ry * .92, 1.9]), people.PAL['mehezad']['gold'][3], 1.2)

    # ---- arms
    for side, S, el, wr, hd in zip((-1, 1), J['shoulders'], J['elbows'], J['wrists'], J['hands']):
        r0, r1, r2, r3 = ch['arm_r']
        bulk = {'hoodie': .5 if 'oversized' not in ex else .75, 'blazer': .4, 'pajama': .3, 'panjabi': .25}.get(top, 0)
        mat = printed('top')
        if top == 'blouse':
            mat = 'top'
        if sleeve == 'none':
            m.add(sphere(S + Mc @ np.array([-side * .2, 0, -.2]), r0 - .05), 'skin')
            m.add(capsule(S, el, r0 - .1, r1 - .1), 'skin')
            m.add(capsule(el, wr, r2 - .1, r3 - .15), 'skin')
        else:
            pad = .35 if top == 'blazer' else 0
            m.add(sphere(S + Mc @ np.array([-side * 0.2, 0, -0.2 + pad * .4]), r0 + 0.05 + bulk + pad), mat)
            if sleeve in ('short', 'cap', 'puff'):
                cut = {'short': .5, 'cap': .28, 'puff': .42}[sleeve]
                mid = S + (el - S) * cut
                if sleeve == 'puff':
                    m.add(ellipsoid(S + (el - S) * .26, (r0 + 1.25, r0 + 1.25, 2.9), people.basis(0, 0, 0)), mat)
                    m.add(capsule(mid, mid + (el - S) * .04, r0 + .6), 'trim')
                else:
                    m.add(capsule(S, mid, r0 + bulk + .1, r1 + bulk + .25), mat)
                m.add(capsule(mid, el, r1 - .1, r1 - .1), 'skin')
                m.add(capsule(el, wr, r2 - .1, r3 - .15), 'skin')
            else:
                m.add(capsule(S, el, r0 + bulk, r1 + bulk), mat)
                end = {'long': 1.0, 'rolled': .42, 'three-quarter': .6}[sleeve]
                if lab and top == 'pajama':
                    end = 1.0
                mid = el + (wr - el) * end
                if not lab and sleeve == 'long' and top == 'bodice':
                    end, mid = 1.0, wr - (wr - el) * .04
                elif end >= 1.0:
                    mid = wr - (wr - el) * .06
                m.add(capsule(el, mid, r2 + bulk + (.1 if sleeve == 'rolled' else 0), r3 + bulk + (.2 if lab else -.3)), mat)
                cuff = 'trim' if ('cuffs' in ex or top in ('hoodie', 'pajama') or sleeve == 'rolled') else mat
                if top == 'blazer':
                    cuff = 'under'
                m.add(capsule(mid - (mid - el) * .1, mid, r3 + bulk + .25, r3 + bulk + .2), cuff)
                if end < 1.0:
                    m.add(capsule(mid, wr, r3 + .05, r3 - .1), 'skin')
        people.add_hand(m, ch, wr, hd)
    if patterns:
        m.patterns = {**m.patterns, **patterns}
    return m, J


def add_pallu(m, ch, pose, J, sections, wide=False, border='border', prints=None):
    """The free end of a sharee (or a shawl): across the chest from the right hip to the left
    shoulder, then hanging down the back, swinging a little as she walks."""
    pel, Mc, Mt = J['pelvis'], J['Mc'], J['Mt']
    q_of = frame_local(pel, Mc)
    sec = [(z, w + .55, dd + .55, y, x, yaw) for z, w, dd, y, x, yaw in sections]
    body = loft(pel, Mc, sec)
    if 'bust' in ch:
        (bx, by, bz), br = ch['bust']
        body = smin([body] + [ellipsoid(pel + Mc @ np.array([s * bx, by, bz]), np.array(br) + .55, Mc)
                              for s in (-1, 1)], 1.3)
    a, b = np.array([4.2, 1.0]), np.array([-3.4, sections[-1][0] - .2])  # (x, z): right hip to left shoulder
    d = (b - a) / np.linalg.norm(b - a)
    nrm = np.array([-d[1], d[0]])
    half = 3.4 if wide else 3.1

    def band(p):
        q = q_of(p)
        w = (q[:, 0] - a[0]) * nrm[0] + (q[:, 2] - a[1]) * nrm[1]
        front = -q[:, 1] - .2
        top = q[:, 2] - (sections[-1][0] + 1.6)
        return np.maximum.reduce([body(p), np.abs(w) - half, front, top])
    S = J['shoulders'][0]
    lag, sway = pose.get('hair_lag', 0.0), pose.get('hair_sway', 0.0)
    back_len = 17.0 if not wide else 14.0
    top_pt = S + Mc @ np.array([.4, -1.2, 1.0])
    low = top_pt + Mc @ np.array([.6 - sway * .5, -2.6 - lag * 1.2, -back_len])
    Md = np.stack([Mc[:, 0], Mc[:, 1], (top_pt - low) / np.linalg.norm(top_pt - low)], axis=1)
    flap = box((top_pt + low) / 2, (half * .95, .45, np.linalg.norm(top_pt - low) / 2), Md, r=.35)
    cap = ellipsoid(S + Mc @ np.array([.2, -.2, .9]), (2.2, 2.6, 1.6), Mc)
    f = smin([band, flap, cap], .9)

    def mat(p):
        q = q_of(p)
        w = (q[:, 0] - a[0]) * nrm[0] + (q[:, 2] - a[1]) * nrm[1]
        out = np.full(len(p), 'drape', dtype=object)
        kind = (prints or {}).get('drape')
        if kind and kind not in ('pleats',):
            u, z = around(q)
            out[motif(kind, u + w * .6, z)] = 'print'
        edge = (np.abs(w) > half - 1.0) & (q[:, 1] > -1.0)
        far = (q[:, 2] < sections[-1][0] - back_len + 2.4) & (q[:, 1] < -1.0)
        out[edge | far] = border
        return out
    m.add(f, mat)


def add_dupatta(m, ch, pose, J, veil=False, stole=False):
    """A dupatta across the front of the neck with both ends falling behind the shoulders;
    the wedding veil also covers the back of the head."""
    Mc, Mh = J['Mc'], J['Mh']
    S0, S1 = J['shoulders']
    n0 = J['neck0']
    lag, sway = pose.get('hair_lag', 0.0), pose.get('hair_sway', 0.0)
    bust_y = 4.6 if 'bust' in ch else 4.3
    dip = n0 + Mc @ np.array([0, bust_y, -6.2 if not stole else -4.0])
    pts = [S0 + Mc @ np.array([.2, .6, 1.0]), S0 + Mc @ np.array([.9, 2.6, -1.8]), dip,
           S1 + Mc @ np.array([-.9, 2.6, -1.8]), S1 + Mc @ np.array([-.2, .6, 1.0])]
    for a, b in zip(pts, pts[1:]):
        m.add(capsule(a, b, 1.0 if not stole else 1.15, 1.0 if not stole else 1.15), 'drape')
    for i, S in enumerate((S0, S1)):
        top = S + Mc @ np.array([0, -1.4, .9])
        low = top + Mc @ np.array([-sway * .4, -1.6 - lag * 1.3, -(16.0 if not stole else 18.0)])
        axis = (top - low) / np.linalg.norm(top - low)
        Md = np.stack([Mc[:, 0], np.cross(axis, Mc[:, 0]), axis], axis=1)
        m.add(box((top + low) / 2, (1.7, .4, np.linalg.norm(top - low) / 2), Md, r=.3),
              (lambda low: lambda p: np.where(np.linalg.norm(p - low, axis=1) < 2.6, 'border', 'drape').astype(object))(low))
    if veil:
        rx, ry, rz = ch['head']
        hc = J['head']
        shell = ellipsoid(hc + Mh @ np.array([0, -.75, .55]), (rx + .95, ry + .8, rz + .9), Mh)
        face = ellipsoid(hc + Mh @ np.array([0, ry + .1, -1.2]), (rx + .3, ry * .9, rz + .6), Mh)
        front = lambda p: (p - hc) @ Mh @ np.array([0, 1.0, 0]) - (-.4)
        m.add(lambda p: np.maximum(np.maximum(shell(p), -face(p)), front(p)),
              lambda p: np.where(np.abs(((p - hc) @ Mh)[:, 1] + .4) < .7, 'border', 'drape').astype(object))
        m.add(lambda p: np.maximum(ellipsoid(hc + Mh @ np.array([0, -3.0, -9.5]), (rx + 1.6, 1.4, 12.5), Mh)(p),
                                   -((p - hc) @ Mh @ np.array([0, -1.0, 0]) - 1.0)), 'drape')
