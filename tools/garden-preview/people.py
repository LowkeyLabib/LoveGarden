"""Labib and Mehezad: proportions, outfits, poses and baked animations.

Look follows the Woodland v2 character art: Labib has full dark wavy hair,
an open charcoal overshirt with rolled sleeves over a grey tee, dark brown
trousers and brown boots; Mehezad has long, very straight dark-brown hair, softly waved at the ends, with a centre
part, gold jhumka earrings, a dusty-rose cable-knit sweater, grey-blue
wide-leg jeans and brown shoes. Labib is 5'9" (60 px), Mehezad 5'2" (54 px).
"""
import math

import numpy as np

import iso
from iso import (basis, box, capsule, clip_below, cut, ellipsoid, loft, smin, sphere, tones,
                 two_bone, hexrgb)

FW, FH, AX, AY = 48, 74, 24, 70

LABIB = dict(
    name='labib', height=60,
    ankle=2.85, hip_z=30.5, hip_x=3.2, thigh=14.0, shin=13.6, pelvis_up=0.9,
    shoulder=(7.2, -0.3, 15.2), upper_arm=10.4, forearm=9.4,
    neck=(16.4, 19.9), head=(3.8, 4.3, 4.95), head_up=4.1,
    torso=[(-3.6, 5.0, 3.5, -0.3, 0, 0), (0.0, 5.3, 3.6, -0.2, 0, 0), (5.5, 5.1, 3.45, 0.0, 0, 0),
           (10.5, 6.5, 3.95, 0.4, 0, 0), (13.8, 7.1, 3.7, 0.2, 0, 0), (15.6, 6.0, 3.0, 0.0, 0, 0), (16.7, 3.6, 2.4, -0.1, 0, 0)],
    thigh_r=(2.95, 2.3), shin_r=(2.2, 2.05), foot=(1.6, 4.3, 1.35), boot=True,
    arm_r=(2.15, 1.8, 1.65, 1.38), hand=(1.25, 1.8, 0.82),
    walk=dict(thigh=[24, 13, 0, -13, -22, -11, 9, 22], knee=[4, 14, 6, 8, 24, 52, 56, 22],
              foot=[-12, 0, 0, 8, 32, 18, 0, -10], feet_x=2.9, pelvis_yaw=4.0, pelvis_roll=1.0,
              sway=0.25, chest_yaw=-6.0, arm=0.95, elbow=12, abduct=6, chest_pitch=-1.5, head_pitch=-2),
)

MEHEZAD = dict(
    name='mehezad', height=54,
    ankle=2.7, hip_z=27.2, hip_x=3.1, thigh=12.6, shin=12.0, pelvis_up=0.9,
    shoulder=(5.4, -0.25, 13.6), upper_arm=9.2, forearm=8.5,
    neck=(14.6, 18.0), head=(3.55, 4.05, 4.65), head_up=3.8,
    torso=[(-3.3, 5.4, 3.9, -0.55, 0, 0), (0.2, 6.05, 3.95, -0.6, 0, 0), (3.4, 4.85, 3.2, -0.2, 0, 0),
           (6.0, 3.75, 2.75, 0.0, 0, 0), (9.2, 4.4, 3.1, 0.2, 0, 0), (11.2, 4.95, 3.5, 0.45, 0, 0),
           (13.2, 5.05, 3.1, 0.2, 0, 0), (14.3, 4.5, 2.7, 0.0, 0, 0), (15.3, 3.0, 2.2, -0.1, 0, 0)],
    bust=((1.75, 2.55, 11.1), (1.85, 1.45, 1.85)),
    thigh_r=(3.4, 2.55), shin_r=(2.3, 2.6), foot=(1.45, 3.9, 1.15), boot=False,
    arm_r=(1.95, 1.9, 1.85, 1.75), hand=(1.05, 1.55, 0.7),
    walk=dict(thigh=[20, 11, 0, -11, -18, -9, 7, 19], knee=[5, 15, 7, 8, 22, 48, 52, 20],
              foot=[-10, 0, 0, 8, 30, 18, 0, -8], feet_x=0.7, pelvis_yaw=7.5, pelvis_roll=4.5,
              sway=0.85, chest_yaw=-3.0, arm=0.6, elbow=20, abduct=10, chest_pitch=-1.0, head_pitch=-1),
)

PAL = {
    'labib': {
        'skin': tones('#8a5a46', '#ae7a5c', '#cf9a78', '#e2b591'),
        'hair': tones('#0d0908', '#18110f', '#2a1d18', '#47312a'),
        'shirt': tones('#17161b', '#222127', '#302f37', '#45434d'),
        'tee': tones('#5a5856', '#73716d', '#8d8a85', '#a8a49d'),
        'trousers': tones('#18120f', '#241b17', '#33271f', '#45362b'),
        'shoe': tones('#2c180f', '#46271a', '#643a26', '#835036'),
        'sole': tones('#1a120e', '#231912', '#2e2118', '#3a2a1f'),
    },
    'mehezad': {
        'skin': tones('#93624c', '#b78365', '#d6a382', '#e8bf9d'),
        'hair': tones('#100b09', '#1d1410', '#30221b', '#4d3628'),
        'sweater': tones('#6d3b43', '#8f525b', '#b06d74', '#cb8c8f'),
        'jeans': tones('#262c3c', '#343c51', '#465069', '#5d6884'),
        'shoe': tones('#30170f', '#4b2619', '#6b3925', '#8a4f36'),
        'sole': tones('#1a120e', '#231912', '#2e2118', '#3a2a1f'),
        'gold': tones('#6b4a17', '#a07526', '#d0a23c', '#f0d27a'),
    },
}
EYE = hexrgb('#1a1110')
LIP = {'labib': hexrgb('#9a5a4c'), 'mehezad': hexrgb('#b05a5f')}
BROW = hexrgb('#1c1411')


def knit(p, n):
    """Cable-knit ribs on the sweater: alternating light and dark vertical cords."""
    ang = np.arctan2(p[:, 0], p[:, 1] + 1.0)
    wave = np.sin(ang * 9.0 + np.sin(p[:, 2] * 1.6) * 0.9)
    return np.where(wave > 0.55, 0.16, np.where(wave < -0.7, -0.14, 0.0))


def hair_strands(p, n):
    ang = np.arctan2(p[:, 0], -p[:, 1])
    ends = np.clip((40.0 - p[:, 2]) / 9.0, 0, 1)  # a soft wave only toward the ends
    s = np.sin(ang * 11.0 + 0.9 * ends * np.sin(p[:, 2] * 0.8))
    return np.where(s > 0.6, 0.18, np.where(s < -0.75, -0.2, 0.0))


PATTERNS = {'labib': {}, 'mehezad': {'sweater': knit, 'hair': hair_strands}}


# ------------------------------------------------------------------ pose

def default_pose():
    return dict(pelvis=None, pelvis_yaw=0.0, pelvis_roll=0.0, chest_yaw=0.0, pitch=0.0, roll=0.0,
                head_yaw=0.0, head_pitch=0.0, head_roll=0.0,
                legs=None, arms=[('rest',), ('rest',)], blink=False, smile=False, hair_lag=0.0, hair_sway=0.0,
                seated=0.0)


def walk_pose(ch, phase):
    """phase in [0, 8): sagittal key index for the left leg; right leg is half a cycle later."""
    w = ch['walk']
    pose = default_pose()
    legs = []
    for side, ph in ((-1, phase), (1, phase + 4)):
        th = periodic(w['thigh'], ph)
        kn = periodic(w['knee'], ph)
        ft = periodic(w['foot'], ph)
        legs.append(('fk', th, kn, ft))
    pose['legs'] = legs
    c = math.cos(2 * math.pi * phase / 8)          # +1 when the left leg is forward
    s2 = math.sin(2 * math.pi * phase / 8)
    pose['pelvis_yaw'] = -w['pelvis_yaw'] * c       # left hip forward with the left leg
    pose['chest_yaw'] = w['chest_yaw'] * -c
    stance = -1 if c > 0 else 1                     # weight on the leg in front after contact
    pose['pelvis_roll'] = w['pelvis_roll'] * math.sin(2 * math.pi * phase / 8 + 0.6)
    pose['sway_x'] = w['sway'] * math.sin(2 * math.pi * phase / 8 + 0.6)
    pose['pitch'] = w['chest_pitch']
    pose['head_pitch'] = w['head_pitch']
    pose['head_yaw'] = -pose['chest_yaw'] * 0.8     # eyes stay on the way ahead
    arms = []
    for side, (_, th, _, _) in zip((-1, 1), legs):
        flex = -w['arm'] * th
        arms.append(('fk', flex, w['elbow'] + 0.55 * max(flex, 0), w['abduct']))
    pose['arms'] = arms
    pose['hair_lag'] = 1.0
    pose['hair_sway'] = math.sin(2 * math.pi * phase / 8 - 0.6)
    return pose


def periodic(keys, p):
    n = len(keys)
    i = int(math.floor(p)) % n
    t = p - math.floor(p)
    p0, p1, p2, p3 = keys[(i - 1) % n], keys[i], keys[(i + 1) % n], keys[(i + 2) % n]
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3)


def stride_length(ch):
    w = ch['walk']
    L1, L2 = ch['thigh'], ch['shin']

    def ay(p):
        t, k = math.radians(periodic(w['thigh'], p)), math.radians(periodic(w['knee'], p))
        return L1 * math.sin(t) + L2 * math.sin(t - k)
    return 2 * (ay(0) - ay(4))


# ------------------------------------------------------------------ build

def foot_frame(ft):
    a = math.radians(ft)
    f = np.array([0, math.cos(a), -math.sin(a)])
    d = np.array([0, -math.sin(a), -math.cos(a)])
    return f, d


def solve(ch, pose):
    """Joint positions for a pose, with the lowest sole on the ground (z = 0)."""
    J = {}
    hx = ch['hip_x']
    Mp = basis(pose['pelvis_yaw'], 0, pose['pelvis_roll'])
    pel = np.array([pose.get('sway_x', 0.0), 0.0, ch['hip_z'] + ch['pelvis_up']]) if pose['pelvis'] is None \
        else np.asarray(pose['pelvis'], float)
    hips = [pel + Mp @ np.array([s * hx, 0, -ch['pelvis_up']]) for s in (-1, 1)]
    knees, ankles, feet = [], [], []
    for side, hip, leg in zip((-1, 1), hips, pose['legs'] or [('ik', None)] * 2):
        if leg[0] == 'fk':
            _, th, kn, ft = leg
            t, k = math.radians(th), math.radians(kn)
            ks = np.array([0, ch['thigh'] * math.sin(t), -ch['thigh'] * math.cos(t)])
            an = ks + np.array([0, ch['shin'] * math.sin(t - k), -ch['shin'] * math.cos(t - k)])
            fx = side * ch['walk']['feet_x']
            knee = hip + ks + np.array([(fx - hip[0]) * 0.45 + side * 0.2, 0, 0])
            ankle = hip + an + np.array([fx - hip[0], 0, 0])
            feet.append(ft)
        else:
            target = leg[1] if leg[1] is not None else np.array([side * (hx - 0.3), 0.3, ch['ankle']])
            ft = leg[2] if len(leg) > 2 else 0.0
            pole = np.array(leg[3]) if len(leg) > 3 else np.array([side * 0.6, 10, 0])
            knee, ankle = two_bone(hip, target, ch['thigh'], ch['shin'], hip + pole)
            feet.append(ft)
        knees.append(knee)
        ankles.append(ankle)
    # ground contact
    lows = []
    for an, ft in zip(ankles, feet):
        f, d = foot_frame(ft)
        fl, fh = ch['foot'][1], ch['foot'][2]
        for along in (-fl * 0.5 + 0.2, fl * 1.4):
            lows.append((an + f * along + d * (fh * 2.1))[2])
    drop = min(lows) if pose['pelvis'] is None else 0.0
    off = np.array([0, 0, -drop])
    J['pelvis'] = pel + off
    J['hips'] = [h + off for h in hips]
    J['knees'] = [k + off for k in knees]
    J['ankles'] = [a + off for a in ankles]
    J['feet'] = feet
    Mt = basis(pose['pelvis_yaw'], pose['pitch'], pose['roll'] + pose['pelvis_roll'] * 0.35)
    Mc = basis(pose['chest_yaw'], pose['pitch'], pose['roll'] - pose['pelvis_roll'] * 0.3)
    J['Mt'], J['Mc'] = Mt, Mc
    sx, sy, sz = ch['shoulder']
    br = np.array([0, 0, pose.get('breath', 0.0) * 0.45])
    J['shoulders'] = [J['pelvis'] + Mc @ np.array([s * sx, sy, sz]) + br for s in (-1, 1)]
    n0, n1 = ch['neck']
    J['neck0'] = J['pelvis'] + Mc @ np.array([0, -0.2, n0]) + br
    J['neck1'] = J['pelvis'] + Mc @ np.array([0, 0.05, n1]) + br
    Mh = basis(pose['chest_yaw'] + pose['head_yaw'], pose['pitch'] + pose['head_pitch'],
               pose['roll'] - pose['pelvis_roll'] * 0.3 + pose['head_roll'])
    J['Mh'] = Mh
    J['head'] = J['neck1'] + Mh @ np.array([0, 0.25, ch['head_up']])
    # arms
    J['elbows'], J['wrists'], J['hands'] = [], [], []
    ua, fa = ch['upper_arm'], ch['forearm']
    for side, S, arm in zip((-1, 1), J['shoulders'], pose['arms']):
        if arm[0] == 'ik':
            tgt = np.asarray(arm[1], float)
            pole = S + Mc @ (np.asarray(arm[2], float) if len(arm) > 2 else np.array([side * 4.0, -4.5, -3.0]))
            el, wr = two_bone(S, tgt, ua, fa, pole)
            hd = wr + (wr - el) / max(np.linalg.norm(wr - el), 1e-9) * 1.1
        else:
            if arm[0] == 'rest':
                flex, elbow, ab = 2.0, 8.0, 4.0 if ch['name'] == 'labib' else 6.0
            else:
                _, flex, elbow, ab = arm
            def dirv(phi):
                a, b = math.radians(phi), math.radians(ab)
                return Mc @ np.array([side * math.sin(b), math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b)])
            el = S + dirv(flex) * ua
            wr = el + dirv(flex + elbow) * fa
            hd = wr + dirv(flex + elbow + 6) * 1.1
        J['elbows'].append(el)
        J['wrists'].append(wr)
        J['hands'].append(hd)
    return J


# Outfit worn by each person while baking. None is the approved default look (built below,
# unchanged); anything else is an outfit id from outfits.py, built by outfits.build.
OUTFIT = {'labib': None, 'mehezad': None}


def build(ch, pose):
    if OUTFIT.get(ch['name']):
        import outfits
        return outfits.build(ch, pose, OUTFIT[ch['name']])
    J = solve(ch, pose)
    m = iso.Model()
    lab = ch['name'] == 'labib'
    Mt, Mc, Mh = J['Mt'], J['Mc'], J['Mh']
    pel = J['pelvis']
    # legs and feet
    tr = 'trousers' if lab else 'jeans'
    for side, hip, knee, ankle, ft in zip((-1, 1), J['hips'], J['knees'], J['ankles'], J['feet']):
        f, d = foot_frame(ft)
        fw, fl, fh = ch['foot']
        c = ankle + f * (fl * 0.42) + d * (fh * 1.05)
        M = np.stack([np.array([1.0, 0, 0]), f, -d], axis=1)
        m.add(box(c, (fw, fl, fh), M, r=min(fw, fh) * 0.85), 'shoe')
        m.add(box(c + d * (fh * 0.85), (fw * 1.02, fl * 1.02, fh * 0.3), M, r=0.25), 'sole')
        if ch['boot']:
            m.add(capsule(ankle + d * 0.4, ankle - d * 1.6 + f * 0.2, 1.75, 1.7), 'shoe')
        m.add(capsule(hip, knee, *ch['thigh_r']), tr)
        cuff = ankle - d * (0.2 if lab else -0.6)
        m.add(capsule(knee, cuff, *ch['shin_r']), tr)
    # torso: clothes decided by where the surface point is on the body
    tor = loft(pel, Mt, ch['torso'])
    if 'bust' in ch:
        (bx, by, bz), br = ch['bust']
        tor = smin([tor] + [ellipsoid(pel + Mc @ np.array([s * bx, by, bz]), br, Mc) for s in (-1, 1)], 1.1)

    def torso_mat(p):
        q = (p - pel) @ Mt
        if lab:
            front = (q[:, 1] > 0.5) & (np.abs(q[:, 0]) < 1.5 + 0.08 * q[:, 2])
            out = np.where(q[:, 2] < -2.4, 'trousers', 'shirt').astype(object)
            out[front & (q[:, 2] > 0.6)] = 'tee'
            out[front & (q[:, 2] <= 0.6)] = 'trousers'
            return out
        return np.where(q[:, 2] < 3.0 + 0.25 * np.sin(np.arctan2(q[:, 0], q[:, 1]) * 2), 'jeans', 'sweater').astype(object)
    m.add(tor, torso_mat)
    if lab:  # open overshirt panels hang a touch proud of the body
        for s in (-1, 1):
            m.add(loft(pel, Mt, [(-2.8, 2.4, 0.5, 3.25, s * 3.0, 0), (6.0, 2.3, 0.5, 3.15, s * 3.15, 0),
                                 (12.5, 2.6, 0.5, 3.75, s * 3.9, 0)]), 'shirt')
    add_head(m, ch, pose, J)
    # arms (sleeves, hands)
    for side, S, el, wr, hd in zip((-1, 1), J['shoulders'], J['elbows'], J['wrists'], J['hands']):
        r0, r1, r2, r3 = ch['arm_r']
        top_mat = 'shirt' if lab else 'sweater'
        m.add(sphere(S + Mc @ np.array([-side * 0.2, 0, -0.2]), r0 + 0.05), top_mat)
        m.add(capsule(S, el, r0, r1), top_mat)
        if lab:  # rolled sleeves: cuff halfway down the forearm, then bare skin
            mid = el + (wr - el) * 0.42
            m.add(capsule(el, mid, r2 + 0.1, r2 + 0.15), 'shirt')
            m.add(capsule(mid, wr, r3 + 0.05, r3 - 0.1), 'skin')
        else:  # long balloon sleeves gathered at the wrist
            mid = el + (wr - el) * 0.55
            m.add(capsule(el, mid, r2, r2 + 0.25), 'sweater')
            m.add(capsule(mid, wr - (wr - el) * 0.06, r2 + 0.25, r3 - 0.6), 'sweater')
        add_hand(m, ch, wr, hd)
    # small details: Labib's collar and buttons
    if lab:
        for s in (-1, 1):
            m.add(capsule(J['neck0'] + Mc @ np.array([s * 1.6, 0.3, -0.3]), J['neck0'] + Mc @ np.array([s * 2.9, 1.9, -2.2]), 0.55), 'shirt')
    return m, J


def add_head(m, ch, pose, J):
    """Neck, head, face and hair: the same in every outfit."""
    lab = ch['name'] == 'labib'
    Mc, Mh = J['Mc'], J['Mh']
    pel = J['pelvis']
    # neck, head, face
    m.add(capsule(J['neck0'], J['neck1'] + Mh @ np.array([0, 0.2, 0.6]), 1.75 if lab else 1.35), 'skin')
    hc = J['head']
    rx, ry, rz = ch['head']
    head = smin([ellipsoid(hc, (rx, ry, rz), Mh),
                 ellipsoid(hc + Mh @ np.array([0, 0.85, -2.3]), (rx * 0.74, ry * 0.72, rz * 0.5), Mh)], 0.9)
    m.add(head, 'skin')
    m.add(ellipsoid(hc + Mh @ np.array([0, ry + 0.05, -0.45]), (0.55, 0.75, 1.05), Mh), 'skin')  # nose
    for s in (-1, 1):
        m.add(ellipsoid(hc + Mh @ np.array([s * rx * 0.97, -0.35, -0.2]), (0.5, 0.85, 1.15), Mh), 'skin')

    def surf(az, el, out=0.0):
        a, e = math.radians(az), math.radians(el)
        v = np.array([rx * math.sin(a) * math.cos(e), ry * math.cos(a) * math.cos(e), rz * math.sin(e)])
        return hc + Mh @ (v * (1 + out / ry))
    eye_col = EYE
    for s in (-1, 1):
        if pose['blink']:
            m.mark(surf(s * 23, 2), PAL[ch['name']]['skin'][1])
        else:
            m.mark(surf(s * 23, 3), eye_col)
        m.mark(surf(s * 24, 20 if lab else 19), BROW if lab else BROW * 1.3)
    m.mark(surf(0, -33), LIP[ch['name']])
    if pose['smile']:
        for s in (-1, 1):
            m.mark(surf(s * 13, -30), LIP[ch['name']] * 1.08)
    # hair
    if lab:
        # thick, wavy hair: fuller on top, swept back and a little to the side,
        # short at the sides, with a soft wave falling toward the forehead
        Mi = Mh.T

        def local(p):
            return (p - hc) @ Mh  # rows of p in head axes

        shell = ellipsoid(hc + Mh @ np.array([0, -0.55, 0.6]), (rx + 0.5, ry + 0.6, rz + 0.75), Mh)
        top = ellipsoid(hc + Mh @ np.array([0.3, 0.2, 2.0]), (rx * 0.92, ry * 0.95, rz * 0.5), Mh)
        face = ellipsoid(hc + Mh @ np.array([0, ry + 0.35, 0.1]), (rx * 0.9, ry * 0.75, rz * 0.95), Mh)

        def hair_sdf(p):
            q = local(p)
            d = np.minimum(shell(p), top(p) - 0.15)
            # waves: ridges running across the head, stronger on top
            on_top = np.clip((q[:, 2] + 0.5) / 3.0, 0, 1)
            d = d - 0.13 * on_top * np.sin(q[:, 1] * 1.45 + q[:, 0] * 0.45 + 0.8)
            d = np.maximum(d, -face(p))
            # hairline: ear level at the sides, down to the nape at the back
            zcut = 0.7 - 3.4 * np.clip(-q[:, 1] / ry, 0, 1) ** 1.4 + 1.0 * np.clip(q[:, 1] / ry, 0, 1)
            return np.maximum(d, zcut - q[:, 2])
        m.add(hair_sdf, 'hair')
        # a loose wave falling to his right across the forehead
        m.add(capsule(hc + Mh @ np.array([-1.4, ry * 0.4, rz + 0.65]), hc + Mh @ np.array([0.9, ry * 0.95, rz * 0.92]), 1.15, 0.75), 'hair')
        m.add(capsule(hc + Mh @ np.array([0.9, ry * 0.95, rz * 0.92]), hc + Mh @ np.array([2.4, ry * 0.82, rz * 0.74]), 0.75, 0.5), 'hair')

        def wave_shade(p, n):
            q = local(p)
            crest = np.sin(q[:, 1] * 1.45 + q[:, 0] * 0.45 + 0.8)
            strands = np.sin(q[:, 0] * 3.1 + 1.2 * np.sin(q[:, 1] * 1.45))
            return 0.12 * crest + 0.1 * (strands > 0.6) - 0.22 * (strands < -0.75) - 0.08
        m.patterns = {'hair': wave_shade}
    else:
        cap = ellipsoid(hc + Mh @ np.array([0, -0.3, 0.35]), (rx + 0.45, ry + 0.4, rz + 0.45), Mh)
        face = ellipsoid(hc + Mh @ np.array([0, ry + 0.2, -1.8]), (rx * 0.82, ry * 0.75, rz * 0.98), Mh)
        m.add(cut(cap, face), 'hair')
        # long straight hair down the back, hanging from the shoulders
        top = hc + Mh @ np.array([0, -0.9, -0.5])
        lag, sway = pose['hair_lag'], pose['hair_sway']
        sec = []
        for z, a_, b_, phi in ((top[2] - pel[2], rx + 0.35, ry * 0.75, 112), (16.0, 5.0, 2.6, 104), (13.0, 5.45, 3.0, 96),
                               (8.0, 4.6, 2.8, 86), (3.5, 4.9, 3.0, 80)):
            sec.append((z, a_, b_, phi))
        sec = sec[::-1]
        HS = np.array(sec, float)
        zb, zt = HS[0, 0], HS[-1, 0]
        Mhair = basis(pose['chest_yaw'], pose['pitch'] * 0.5, pose['roll'] - pose['pelvis_roll'] * 0.3)

        def curtain(p):
            q = (p - pel) @ Mhair
            z = q[:, 2]
            k = np.clip((zt - z) / (zt - zb), 0, 1)
            q0 = q[:, 0] - sway * 0.6 * k * k
            q1 = q[:, 1] + lag * 1.1 * k * k
            a = np.interp(z, HS[:, 0], HS[:, 1])
            b = np.interp(z, HS[:, 0], HS[:, 2])
            phmax = np.radians(np.interp(z, HS[:, 0], HS[:, 3]))
            ang = np.arctan2(q0, -(q1 + 0.25))
            r = np.sqrt(q0 ** 2 + (q1 + 0.25) ** 2)
            rin = 1 / np.sqrt((np.sin(ang) / a) ** 2 + (np.cos(ang) / b) ** 2)
            wave = 0.22 * np.sin(ang * 9.0 + z * 0.05) + 0.3 * k * k * np.sin(z * 0.8 + ang * 3.0)
            thick = 1.25 + 0.55 * k + wave
            d_out = r - (rin + thick)
            d_in = rin - 0.2 - r
            d_ang = (np.abs(ang) - phmax) * r
            bottom = zb + 0.65 * np.sin(ang * 6.0 + 1.0) - z
            return np.maximum.reduce([d_out, d_in, d_ang, bottom, z - zt])
        m.add(curtain, 'hair')
        # locks framing the face, falling over the front of each shoulder
        for s in (-1, 1):
            pts = [hc + Mh @ np.array([s * (rx + 0.2), 0.8, 1.2]), hc + Mh @ np.array([s * (rx + 0.5), 0.6, -2.6])]
            sh = J['shoulders'][(s + 1) // 2]
            pts.append(sh + Mc @ np.array([-s * 0.9, 0.6, 1.9]))
            pts.append(sh + Mc @ np.array([-s * 0.4, 0.9, -1.6]) + np.array([0, lag * 0.4, 0]))
            for a_, b_, r0, r1 in zip(pts, pts[1:], (1.25, 1.4, 1.35), (1.4, 1.35, 0.9)):
                m.add(capsule(a_, b_, r0, r1), 'hair')
        # jhumka earrings
        for s in (-1, 1):
            e = hc + Mh @ np.array([s * (rx + 0.2), -0.2, -1.7])
            m.add(sphere(e, 0.45), 'gold')
            m.add(sphere(e + np.array([0, 0, -1.0]), 0.7), 'gold')
        m.mark(hc + Mh @ np.array([0, 0.4, rz + 0.45]), PAL['mehezad']['hair'][3], tol=1.3)  # centre part


def add_hand(m, ch, wr, hd):
    hw, hl, ht = ch['hand']
    dirv = (hd - wr) / max(np.linalg.norm(hd - wr), 1e-9)
    xax = np.cross(dirv, np.array([0, 0, 1.0]))
    if np.linalg.norm(xax) < 1e-6:
        xax = np.array([1.0, 0, 0])
    xax /= np.linalg.norm(xax)
    zax = np.cross(xax, dirv)
    M = np.stack([xax, dirv, zax], axis=1)
    m.add(ellipsoid(wr + dirv * (hl * 0.75), (ht, hl, hw), M), 'skin')


def render(ch, pose, theta):
    m, J = build(ch, pose)
    return iso.render(m, FW, FH, AX, AY, theta, PAL[ch['name']], patterns=PATTERNS[ch['name']]), J


FACINGS = {'se': 0.0, 'sw': 90.0, 'nw': 180.0, 'ne': 270.0}


# ------------------------------------------------------------------ bake

WALK_FRAMES = 16
SEAT_Z = 15.0          # bench seat top
SEAT_Y = -9.5          # pelvis sits this far behind the feet line
GAP = 19.0             # distance between the two of them, side by side
HOLD_STAND = (9.5, 2.5, 26.5)
HOLD_SEAT = (9.5, -3.5, 17.0)


def smooth(k):
    return k * k * (3 - 2 * k)


def idle_pose(ch, breath=0.0, blink=False, smile=False):
    p = default_pose()
    p['breath'], p['blink'], p['smile'] = breath, blink, smile
    if ch['name'] == 'mehezad':
        # weight on one leg so the hip settles, hands lightly together in front, head a touch tilted
        p['pelvis_roll'], p['sway_x'] = 2.6, 0.55
        p['head_roll'] = 4.0
        z = ch['hip_z'] - 2.2
        p['arms'] = [('ik', np.array([-0.5, 5.3, z + 0.2])), ('ik', np.array([0.8, 5.6, z + 0.9]))]
    return p


def with_hold(pose, ch, toward, target):
    """toward: -1 partner on my left, +1 on my right. target: hold point with x toward the partner."""
    pose = dict(pose)
    arms = list(pose['arms'])
    tx, ty, tz = target
    arms[0 if toward < 0 else 1] = ('ik', np.array([toward * tx, ty, tz]))
    free = 1 if toward < 0 else 0
    if arms[free][0] == 'ik':  # let go of the clasp: the free hand rests at her side
        arms[free] = ('rest',)
    pose['arms'] = arms
    return pose


def sit_pose(ch, k, stand_pel):
    p = default_pose()
    seat = np.array([0.0, SEAT_Y, SEAT_Z + ch['thigh_r'][0] * 0.75 + ch['pelvis_up']])
    ky, kz = smooth(min(1.0, k * 1.35)), smooth(k)
    p['pelvis'] = np.array([0.0, stand_pel[1] + (seat[1] - stand_pel[1]) * ky, stand_pel[2] + (seat[2] - stand_pel[2]) * kz])
    p['pitch'] = 24 * math.sin(math.pi * k)
    fy = 0.3 + (SEAT_Y + ch['thigh'] * 0.92 - 0.3) * ky
    if ch['name'] == 'mehezad':
        # knees and ankles together, both feet angled a little toward him
        fy = 0.3 + (SEAT_Y + ch['thigh'] * 0.86 - 0.3) * ky
        slant = 1.6 * ky
        p['legs'] = [('ik', np.array([s * 1.35 + slant, fy, ch['ankle']]), 0.0, (-s * 1.6 + 0.6, 10, 0))
                     for s in (-1, 1)]
    else:
        # relaxed and laid back: leaning into the backrest, feet out a little, knees easy
        fy = 0.3 + (SEAT_Y + ch['thigh'] * 1.1 - 0.3) * ky
        p['legs'] = [('ik', np.array([s * (ch['hip_x'] + 1.3 * ky), fy, ch['ankle']]), 0.0, (s * 1.2, 10, 0))
                     for s in (-1, 1)]
        p['pitch'] -= 11 * kz
        p['head_pitch'] = 8 * kz  # eyes stay level while he leans back
    lift = 14 * math.sin(math.pi * k)
    p['arms'] = [('fk', lift, 10 + lift, 6.0), ('fk', lift, 10 + lift, 6.0)]
    if ch['name'] == 'mehezad':
        p['head_roll'] = 4.0
    return p


def lap_arms(ch, pose):
    J = solve(ch, pose)
    arms = []
    if ch['name'] == 'mehezad':
        # hands folded together on her lap, one over the other
        mid = sum(J['hips'][i] + (J['knees'][i] - J['hips'][i]) * 0.5 for i in (0, 1)) / 2
        top = ch['thigh_r'][0] + 0.25
        arms = [('ik', mid + np.array([-0.8, 0.2, top]), (-3.0, -2.5, -8.0)),
                ('ik', mid + np.array([0.7, 0.6, top + 0.5]), (3.0, -2.5, -8.0))]
    else:
        # each hand rests on its own thigh, elbows in at his sides
        for i, s in enumerate((-1, 1)):
            hip, knee = J['hips'][i], J['knees'][i]
            t = hip + (knee - hip) * 0.6 + np.array([s * 0.3, 0, ch['thigh_r'][0] + 0.35])
            arms.append(('ik', t, (s * 1.0, -5.0, -4.0)))
    pose = dict(pose)
    pose['arms'] = arms
    return pose


def bake(ch):
    from PIL import Image
    me = ch['name']
    lab = me == 'labib'
    frames, anims = [], {}

    def add(name, imgs):
        anims[name] = list(range(len(frames), len(frames) + len(imgs)))
        frames.extend(imgs)

    def R(pose, th):
        return render(ch, pose, th)[0]
    # Labib stands on the V+ side, Mehezad on V-. Facing SE her side is his left; facing NW it is his right.
    toward_se = -1 if lab else 1
    toward_nw = -toward_se
    for f, th in FACINGS.items():
        add(f'walk-{f}', [R(walk_pose(ch, i * 8 / WALK_FRAMES), th) for i in range(WALK_FRAMES)])
    for f, th, tw in (('nw', 180.0, toward_nw), ('se', 0.0, toward_se)):
        add(f'walkhold-{f}', [R(with_hold(walk_pose(ch, i * 8 / WALK_FRAMES), ch, tw, HOLD_STAND), th)
                              for i in range(WALK_FRAMES)])
    for f, th in FACINGS.items():
        add(f'idle-{f}', [R(idle_pose(ch), th), R(idle_pose(ch, breath=1), th), R(idle_pose(ch, blink=True), th)])
    # turning round from heading NW to facing SE, through facing each other
    step = 22.5 if lab else -22.5
    add('turn-a', [R(idle_pose(ch), 180 + step * k) for k in (1, 2, 3)])
    add('turn-b', [R(idle_pose(ch), 180 + step * k) for k in (5, 6, 7)])
    face = 270.0 if lab else 90.0
    look = idle_pose(ch, smile=True)
    add('face', [R(look, face), R(idle_pose(ch, breath=1, smile=True), face), R(idle_pose(ch, blink=True, smile=True), face)])
    turn_head = 18 if lab else -18
    hold = []
    for br, bl in ((0, False), (1, False), (0, True)):
        p = with_hold(idle_pose(ch, breath=br, blink=bl, smile=True), ch, toward_se, HOLD_STAND)
        p['head_yaw'] = turn_head
        hold.append(R(p, 0))
    add('stand-hold', hold)
    stand_pel = solve(ch, idle_pose(ch))['pelvis']
    add('sit-down', [R(sit_pose(ch, k, stand_pel), 0) for k in (0.2, 0.4, 0.6, 0.8, 1.0)])
    seated = sit_pose(ch, 1.0, stand_pel)
    rest = lap_arms(ch, seated)
    sit_idle = []
    for br, bl in ((0, False), (1, False), (0, True)):
        p = dict(rest)
        p['breath'], p['blink'] = br, bl
        sit_idle.append(R(p, 0))
    add('sit-idle', sit_idle)
    cols = 16
    rows = (len(frames) + cols - 1) // cols
    sheet = Image.new('RGBA', (cols * FW, rows * FH))
    for i, im in enumerate(frames):
        sheet.paste(im, ((i % cols) * FW, (i // cols) * FH))
    return sheet, {'anims': anims, 'stride': round(stride_length(ch), 2)}


# ------------------------------------------------------------------ the two of them on the bench
#
# Labib's arm goes over the bench back and round Mehezad's shoulders, so it passes
# behind her: two separate sprites cannot layer that. These frames render both
# of them as one model, in Labib's frame (Mehezad sits GAP to his left, -x).

CW, CH, CAX, CAY = 76, 78, 24, 72


def _moved(f, off):
    return lambda p: f(p - off)


def _renamed(m, off, prefix):
    if callable(m):
        return lambda p: np.array([prefix + str(n) for n in m(p - off)], dtype=object)
    return prefix + m


def couple_model(lab_pose, meh_pose):
    mL, JL = build(LABIB, lab_pose)
    mM, JM = build(MEHEZAD, meh_pose)
    off = np.array([-GAP, 0.0, 0.0])
    m = iso.Model()
    m.parts = list(mL.parts) + [(_moved(f, off), _renamed(mat, off, 'm:')) for f, mat in mM.parts]
    m.marks = list(mL.marks) + [(p + off, c, t) for p, c, t in mM.marks]
    pats = {**PATTERNS['labib'], **mL.patterns}
    for k, fn in {**PATTERNS['mehezad'], **mM.patterns}.items():
        pats['m:' + k] = (lambda fn: lambda P_, N_: fn(P_ - off, N_))(fn)
    m.patterns = pats
    return m, JL, JM, off


def couple_palettes():
    return {**PAL['labib'], **{'m:' + k: v for k, v in PAL['mehezad'].items()}}


def embrace_poses(k_arm, lean, breath=0.0, blink=False, mblink=False):
    def seated(ch):
        sp = solve(ch, idle_pose(ch))['pelvis']
        return lap_arms(ch, sit_pose(ch, 1.0, sp))
    baseL, baseM = seated(LABIB), seated(MEHEZAD)
    JM0 = solve(MEHEZAD, baseM)
    JL0 = solve(LABIB, baseL)
    lap = JL0['wrists'][0]
    off = np.array([-GAP, 0.0, 0.0])
    pL, pM = dict(baseL), dict(baseM)
    # Mehezad leans in toward him (her right, +x), head tilted onto his shoulder side
    pM['roll'], pM['head_roll'], pM['head_yaw'] = 13 * lean, 12 * lean, -16 * lean
    pM['smile'] = lean > 0.4
    pM['breath'], pM['blink'] = breath, mblink
    JM = solve(MEHEZAD, pM)
    far = JM['shoulders'][0] + off  # her left shoulder, the one away from him
    rest = far + np.array([0.4, 0.9, 2.0])  # on the front of her shoulder, over her hair
    over = np.array([-13.0, -15.5, 37.5])  # up and back, clearing the bench back
    if k_arm <= 0.5:
        u = smooth(k_arm / 0.5)
        tgt = lap + (over - lap) * u + np.array([0, 0, 3.0 * math.sin(math.pi * u)])
    else:
        u = smooth((k_arm - 0.5) / 0.5)
        tgt = over + (rest - over) * u
    armsL = list(pL['arms'])
    armsL[0] = ('ik', tgt, (-2.0, -8.0, -1.0))
    pL['arms'] = armsL
    pL['head_yaw'], pL['head_roll'] = 14 * min(1, k_arm * 1.5), -4 * lean
    pL['pitch'], pL['head_pitch'] = -11 + 5 * min(1, k_arm * 1.5), 8 - 3 * min(1, k_arm * 1.5)  # sits up a little to hold her
    pL['smile'] = k_arm > 0.6
    pL['breath'], pL['blink'] = breath, blink
    if lean > 0:
        # her near hand comes to rest on his thigh
        hipL, kneeL = JL0['hips'][0], JL0['knees'][0]
        t = hipL + (kneeL - hipL) * 0.45 + np.array([0, 0, LABIB['thigh_r'][0] + 0.4]) - off
        armsM = list(pM['arms'])
        wr = JM0['wrists'][1]
        armsM[1] = ('ik', wr + (t - wr) * smooth(min(1, lean)))
        pM['arms'] = armsM
    return pL, pM


def bake_couple():
    from PIL import Image
    pals = couple_palettes()
    frames, anims = [], {}

    def frame(k_arm, lean, breath=0.0, blink=False, mblink=False, raise_=0.0):
        m, _, _, _ = couple_model(*embrace_poses(k_arm, lean, breath, blink, mblink))
        return iso.render(m, CW, CH, CAX, CAY, 0.0, pals)

    def add(name, imgs):
        anims[name] = list(range(len(frames), len(frames) + len(imgs)))
        frames.extend(imgs)
    add('hug-in', [frame(0.0, 0.0), frame(0.25, 0.0), frame(0.5, 0.0), frame(0.75, 0.15), frame(1.0, 0.4), frame(1.0, 0.75)])
    add('hug', [frame(1.0, 1.0), frame(1.0, 1.0, breath=1.0), frame(1.0, 1.0, blink=True), frame(1.0, 1.0, mblink=True)])
    cols = 8
    rows = (len(frames) + cols - 1) // cols
    sheet = Image.new('RGBA', (cols * CW, rows * CH))
    for i, im in enumerate(frames):
        sheet.paste(im, ((i % cols) * CW, (i // cols) * CH))
    return sheet, {'anims': anims, 'frame': {'w': CW, 'h': CH, 'ax': CAX, 'ay': CAY}}
