"""Render new review poses with the approved models and camera.

The original character and couple sheets are used directly by the garden review.
This bake only adds poses and cat art that were outside the approved bench scene.
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image

import iso
import people

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'public/art/garden/cast'
PERSON_FRAME = dict(w=72, h=88, ax=36, ay=80)
CAT_FRAME = dict(w=54, h=46, ax=27, ay=37)
DIRECTIONS = people.FACINGS
EXTRAS = (
    'plant', 'water', 'rain', 'lookout', 'light', 'smoke', 'surprised', 'scold', 'bonk',
    'snatch', 'throw', 'embarrassed', 'wave', 'shoe-tap', 'speaker-tilt', 'boombox',
    'hug', 'shoulder', 'stars', 'flower', 'hair', 'dance', 'cuddle', 'kiss', 'receive-kiss',
    'cat-pet', 'cat-lift', 'cat-walk', 'cat-lap',
)
KITTEN = (
    'idle', 'walk', 'run', 'sit', 'loaf', 'side', 'curl', 'groom', 'stretch',
    'crouch', 'pounce', 'flick', 'paw', 'petted', 'held',
)
SHONTU = tuple(json.loads((ROOT / 'src/garden/shontuFrames.json').read_text()))
CAT_PAL = {
    'cream': iso.tones('#81756c', '#b9aea0', '#ded6bf', '#fff4d8'),
    'white': iso.tones('#938991', '#c0b8b1', '#e4ded4', '#fff9eb'),
    'dark': iso.tones('#29242e', '#3d3740', '#514956', '#6d6068'),
    'ear': iso.tones('#65494b', '#9b6970', '#c28e91', '#dfb5a8'),
}
PROPS = {
    'can': iso.tones('#3b4848', '#57716b', '#83a298', '#b8c2a3'),
    'water': iso.tones('#3a7680', '#58a2a2', '#8ac5bb', '#d6e7c8'),
    'soil': iso.tones('#3f3025', '#69513e', '#927156', '#b78f65'),
    'speaker': iso.tones('#28262b', '#4a4145', '#665a56', '#8f7b68'),
    'steel': iso.tones('#615b4f', '#8b7a68', '#bfa686', '#ead7a8'),
    'flower': iso.tones('#59354a', '#a25b70', '#c98393', '#ecc0c9'),
    'leaf': iso.tones('#293a2d', '#476446', '#648659', '#8eaa70'),
    'match': iso.tones('#753f36', '#af6143', '#df924d', '#ffe2a0'),
}


def move_hand(pose, hand, target, pole=None):
    if pole is None:
        pole = ((-1 if hand == 0 else 1) * 4, -3, -6)
    pose['arms'][hand] = ('ik', np.asarray(target), pole)


def seated(char, progress=1):
    stand = people.solve(char, people.idle_pose(char))['pelvis']
    pose = people.sit_pose(char, progress, stand)
    return people.lap_arms(char, pose) if progress == 1 else pose


def human_pose(char, action, progress):
    p = people.idle_pose(char, breath=.55 * math.sin(math.pi * progress), blink=.45 < progress < .52)
    beat = math.sin(math.pi * progress)
    ease = people.smooth(min(1, progress * 2))
    is_labib = char['name'] == 'labib'
    z = char['hip_z']

    if action in ('plant', 'water', 'cat-pet', 'cat-lift'):
        bend = beat if action != 'cat-lift' else math.sin(math.pi * min(1, progress * 1.35))
        height = (14 if action == 'plant' else 7) * bend
        p['pelvis'] = [0, -1.8 * bend, people.solve(char, p)['pelvis'][2] - height]
        p['pitch'] = 22 * bend
        p['head_pitch'] = 17 * bend
        spacing = char['hip_x'] if is_labib else 1.45
        p['legs'] = [('ik', np.array([sign * spacing, 2 + bend * 2, char['ankle']]))
                     for sign in (-1, 1)]
        if action == 'plant':
            move_hand(p, 0, [-2, 7 + 4*bend, z - 3 - 16*bend])
            move_hand(p, 1, [3, 9 + 5*bend, z - 4 - 17*bend])
        elif action == 'water':
            move_hand(p, 1, [4, 7 + 8*bend, z - 2 - 9*bend])
            move_hand(p, 0, [-1, 6 + 5*bend, z - 2 - 6*bend])
        elif action == 'cat-pet':
            move_hand(p, 1, [1.8, 9 + 4*bend, z - 3 - 13*bend])
        else:
            for hand, sign in enumerate((-1, 1)):
                move_hand(p, hand, [sign*4.2, 7 + 6*bend, z + 8*ease - 15*bend])
    elif action in ('rain', 'boombox', 'shoe-tap', 'speaker-tilt', 'cat-lap', 'cuddle'):
        p = seated(char)
        p['blink'] = .45 < progress < .6
        if action == 'rain':
            p['head_pitch'] += 9
            if not is_labib:
                move_hand(p, 1, [3.1, 4.7, 38.5])
        if action == 'shoe-tap':
            p['legs'][1] = ('ik', np.array([2.3 if not is_labib else 4.7, 5.4 + .8*beat, char['ankle']+.65*beat]))
        if action in ('boombox', 'speaker-tilt'):
            move_hand(p, 0, [-3, 7, 19 + 4*beat])
            move_hand(p, 1, [4, 7 + beat*1.8, 20 + 6*beat])
        if action in ('cuddle', 'cat-lap'):
            p['head_roll'] += (-8 if is_labib else 8) * beat
            move_hand(p, 1 if is_labib else 0, [2.3 if is_labib else -2.3, 6, 23 + beat*2.2])
    elif action in ('lookout', 'stars', 'embarrassed'):
        p['head_yaw'] += 31*math.sin(progress*math.tau) if action == 'lookout' else 15*beat
        p['head_pitch'] += -13*beat if action == 'stars' else (10*beat if action == 'embarrassed' else 0)
        p['head_roll'] += 5*beat
        if action == 'stars':
            move_hand(p, 1, [6, 9 + beat*3, z + 9 + beat*8])
    elif action in ('light', 'smoke'):
        move_hand(p, 1, [2, 5, z + 12 + beat*7])
        if action == 'light':
            move_hand(p, 0, [-.7, 7.5, z + 11 + beat*6])
        p['head_pitch'] += 4*beat
    elif action in ('wave', 'scold', 'surprised', 'bonk', 'snatch', 'throw'):
        flutter = math.sin(progress * math.pi * 4)*beat
        reach = {'wave':(11, 3, 22), 'scold':(5, 13, 11), 'surprised':(8, 5, 16),
                 'bonk':(3, 15, 24), 'snatch':(2, 19, 14), 'throw':(7, 19, 19)}[action]
        move_hand(p, 1, [reach[0]+flutter*1.35, 4+(reach[1]-4)*ease, z+reach[2]*beat])
        if action == 'surprised':
            move_hand(p, 0, [-8, 4, z + 16*beat])
            p['roll'] -= 5*beat
        if action in ('bonk', 'throw'):
            p['chest_yaw'] += 20*beat
        p['head_yaw'] += 10*beat
    elif action in ('hug', 'shoulder', 'flower', 'hair', 'dance', 'kiss', 'receive-kiss', 'cat-walk'):
        if action=='cat-walk':
            p=people.walk_pose(char,progress*8)
        p['smile'] = True
        reach = {'hug':(7, 15, 7), 'shoulder':(11, 4, 12), 'flower':(2, 14, 6),
                 'hair':(1, 11, 21), 'dance':(9, 12, 10), 'kiss':(3, 9, 9),
                 'receive-kiss':(4, 4, 3), 'cat-walk':(4, 9, 9)}[action]
        for hand, sign in enumerate((-1, 1)):
            move_hand(p, hand, [sign*(reach[0] + .6*beat), 4+(reach[1]-4)*ease, z+reach[2]*beat])
        p['head_roll'] += (7 if is_labib else -7)*beat
        p['head_yaw'] += 11*beat if action in ('shoulder', 'hair') else 0
        if action == 'dance':
            p['pelvis_roll'] += 5*math.sin(progress*math.tau)
            p['sway_x'] = 1.8*math.sin(progress*math.tau)
        if action in ('kiss', 'receive-kiss'):
            p['head_pitch'] += -9*beat
    return p


def add_human_prop(model, joints, action, progress, char):
    beat = math.sin(math.pi * progress)
    hand = joints['hands'][1]
    if action == 'water':
        p = hand + [0, 1.5, -1.8]
        model.add(iso.ellipsoid(p, (3.1, 3.3, 2.5)), 'can')
        model.add(iso.capsule(p+[0, 1.9, 0], p+[0, 7, 1.9-4.5*beat], .75), 'can')
        model.add(iso.ellipsoid(p+[0, 7, 1.9-4.5*beat], (1.25, .65, .65)), 'steel')
        model.add(iso.capsule(p+[0,-1.1,2],p+[0,-3.4,2.2],.58),'can')
        if beat > .45:
            for i in range(4):
                model.add(iso.sphere(p+[(i%2-.5), 8+i*1.1, -3.4-i*2.9], .32+(i%2)*.13), 'water')
    if action == 'plant' and beat > .3:
        model.add(iso.capsule(hand, hand+[0, 2, -2.4], .46), 'soil')
        model.add(iso.ellipsoid(hand+[0,2.9,-3.1],(1.15,1.7,.55)),'steel')
    if action in ('boombox', 'speaker-tilt'):
        p = [0, 9, 17 + (4*beat if action == 'speaker-tilt' else 0)]
        model.add(iso.box(p, (5.5, 1.85, 2.6), r=.42), 'speaker')
        for sign in (-1, 1):
            model.add(iso.ellipsoid(np.array(p)+[sign*3, 1.8, 0],(1.6,.45,1.53)), 'steel')
        model.add(iso.capsule(np.array(p)+[-2,0,4],np.array(p)+[2,0,4],.5),'steel')
    if action in ('light', 'smoke'):
        model.add(iso.capsule(hand+[0,.5,0],hand+[0,2.3,.8],.32),'steel')
        if action=='light' and beat>.45:
            model.add(iso.sphere(hand+[0,2.5,1.1],.48),'match')
    if action == 'flower':
        tip = hand + [0, 2.1, 4.8]
        model.add(iso.capsule(hand, tip, .38), 'leaf')
        model.add(iso.ellipsoid(tip, (1.55, 1.4, .85)), 'flower')
    if action == 'rain' and char['name'] == 'mehezad':
        center = hand + [0,.5,19]
        model.add(iso.capsule(hand,center,.55),'steel')
        dome=iso.ellipsoid(center,(16,13,5))
        model.add(iso.cut(dome,lambda pts: pts[:,2]-center[2]+.6),'flower')


def sheet(frames, cell, cols=12):
    h, w=cell['h'],cell['w']
    out=Image.new('RGBA',(w*cols,h*math.ceil(len(frames)/cols)))
    for i,frame in enumerate(frames):
        out.paste(frame,((i%cols)*w,(i//cols)*h))
    return out


def render_model(model, frame, theta, palettes, patterns=None):
    return iso.render(model,frame['w'],frame['h'],frame['ax'],frame['ay'],theta,palettes,patterns=patterns)


def bake_human(name):
    char=people.LABIB if name=='labib' else people.MEHEZAD
    frames, animations=[], {}
    options=[(f'seat-{f}',f) for f in DIRECTIONS if f!='se']
    face_partner={'hug','flower','hair','dance','kiss','receive-kiss'}
    direction='ne' if name=='labib' else 'sw'
    facings={**{activity:direction for activity in face_partner}, 'lookout':'sw', 'stars':'nw'}
    options.extend((activity,facings.get(activity,'se')) for activity in EXTRAS)
    for action,facing in options:
        start=len(frames)
        steps=(.2,.4,.6,.8,1,1,1,1) if action.startswith('seat-') else (0,.16,.34,.5,.67,.84,1)
        for i,k in enumerate(steps):
            pose=seated(char,k) if action.startswith('seat-') else human_pose(char,action,k)
            if action.startswith('seat-') and i in (5,6,7):
                pose['breath']=i==6
                pose['blink']=i==7
            model,joints=people.build(char,pose)
            add_human_prop(model,joints,action,k,char)
            frames.append(render_model(model,PERSON_FRAME,DIRECTIONS[facing],
                                       {**people.PAL[name],**PROPS},people.PATTERNS[name]))
        animations[action]=list(range(start,len(frames)))
    sheet_name=f'{name}-activities'
    sheet(frames,PERSON_FRAME).save(OUT/f'{sheet_name}.png',optimize=True)
    return sheet_name,{'frame':PERSON_FRAME,'anims':animations}


def cat_model(action, frame, kitten):
    peek=action.endswith('-peek')
    action=action.removesuffix('-peek')
    phase=frame*math.pi/2
    pulse=math.sin(phase)
    beat=(1-math.cos(phase))/2
    size=.71 if kitten else 1
    rest=action in ('loaf','side','curl','lap','carry','held','petted')
    seated=action in ('sit','alert','yawn','groom','wash','confused','pet','squirm')
    low=action in ('stalk','crouch','pounce','stretch','wiggle','paw')
    belly=action in ('belly','rub','flop')
    long=1+(beat*.16 if action=='stretch' else 0)
    hop=beat*(2.55 if action=='pounce' else 1.35 if action=='run' else 0)
    length=9.1*long
    z=(4.1 if rest or low else 6.4 if seated else 5.8)+hop
    curl=action=='curl'
    roll=-1 if action=='side' else .75 if belly else 0
    lean=beat*1.15 if action in ('pet','petted','rub','flop') else 0
    hd=np.array([(.9 if curl else roll)*2.7, 4.8 if curl else 8.3*long, z+(.7 if rest else 2.8 if seated else 1.3)-lean])
    if action in ('groom','wash'):
        hd += [beat*1.3,0,-beat*2.4]
    if action in ('petted','pet','squirm','wiggle'):
        hd[0]+=pulse*.92
    model=iso.Model()
    body='dark' if kitten else 'cream'

    def point(p):
        return np.asarray(p)*size

    def ellipse(p,r,mat):
        model.add(iso.ellipsoid(point(p),point(r)),mat)

    def tube(a,b,rad,mat,tip=None):
        model.add(iso.capsule(point(a),point(b),rad*size,None if tip is None else tip*size),mat)

    def back_coat(p):
        x, y, height = (p / size).T
        shoulder = 2.5 + .55*x + .35*np.sin(x*1.6)
        # White saddle break on one side, white rump and an irregular lower edge.
        split = ((x-2.0)/2.85)**2 + ((y+.05-.22*x)/2.8)**2 < 1
        black = (y > -5.5 + .52*x + .44*np.sin(x)) & (y < shoulder) & (height > z-1.2) & ~split
        return np.where(black, 'dark', 'white')

    def collar(p):
        x, y, height = (p / size).T
        dark = (y < 3.9+.45*x) & (height > z+.35) & (x < 1.9+.5*np.sin(y))
        return np.where(dark, 'dark', 'white')

    white = 'white' if kitten else 'cream'
    ellipse([roll*1.8,-1.2,z],(4.45,length*.83,3.25 if not rest else 2.8),back_coat if kitten else body)
    ellipse([0,4,z+.7],(3.45,4.55,3.25 if seated else 2.8),collar if kitten else body)
    if kitten:
        ellipse([0,6.8,z-.6],(2.65,3,2.15),white)
    if belly:
        ellipse([-.6,0,z+1.6],(3.65,5.4,2.1),'cream')
    stride=action in ('walk','run')
    for side in (-1,1):
        for end in (-1,1):
            toes=side*end*pulse*(2.5 if action=='walk' else 3.45)
            base=np.array([side*(2.75+abs(roll)),end*length*.59,z])
            paw=base.copy()
            paw[1]+=(toes if stride else (2.7*beat if action in ('paw','stretch','pounce') and end>0 else 0))
            paw[2]=(2.15 if rest else 3.2 if belly and end>0 else 1)+hop
            if stride:
                paw[2]+=max(0,side*end*pulse)*(.75 if action=='walk' else 1.4)
            if belly:
                paw[0]+=side*2.8
            tube(base,paw,1.38, white if end>0 or not kitten or side == -1 else body, .95)
            ellipse(paw+[0,.43,-.2],(1.23,1.47,.85),white)
    tail_root=np.array([.2,-7.6,z+.7])
    tail_motion=pulse*(2.3 if action in ('flick','wiggle','alert','squirm') else 1.1)
    tail=[tail_root,tail_root+[3,-3.7,-.7],tail_root+[6,-4.1,2.0],tail_root+[7+tail_motion,-1.9,4+tail_motion*.24]]
    if rest or curl:
        tail=[tail_root,tail_root+[4,-2,-2],tail_root+[6,2,-2.4],tail_root+[5.6,7,-2.4]]
    for i,(a,b) in enumerate(zip(tail,tail[1:])):
        tube(a,b,1.25-i*.19,'dark',1.12-i*.17)
    def face_coat(p):
        x, y, height = (p / size - hd).T
        blaze = abs(x - (.23 + .37*height)) < np.maximum(.3, .99 - .23*height)
        pale = (y > 2.43) & ((height < -.72+.29*x) | (blaze & (height < 1.6)))
        return np.where(pale, 'white', 'dark')

    ellipse(hd,(4.25,3.8,3.55),face_coat if kitten else body)
    ellipse(hd+[.13 if kitten else 0,2.45,-1.15],(2.25,2.1,1.65),white)
    for side in (-1,1):
        ear=hd+[side*2.45,-.67,2.35]
        tube(ear,ear+[side*.83,-.22,3.04+(beat*.5 if action=='alert' else 0)],1.32,'dark',.29)
        tube(ear+[0,1.02,.35],ear+[side*.64,.76,2.3],.54,'ear',.17)
        if not kitten:
            ellipse(hd+[side*2.34,-.87,1.74],(1.9,2.65,1.99),'dark')
        color=iso.hexrgb('#29232c')
        closed=(rest or action in ('groom','wash','yawn')) and not (peek and side==1 and frame in (1,2))
        model.marks.append((point(hd+[side*1.42,3.4,.3]),color,.63 if not closed else .45))
        if not closed:
            model.marks.append((point(hd+[side*1.43-.06,3.51,.31]),iso.hexrgb('#d0af72'),.37))
    model.marks.append((point(hd+[0,4.36,-.62]),iso.hexrgb('#c58d8b'),.55))
    return model


def bake_cat(name):
    kitten=name=='kitten'
    frames, animations=[], {}
    actions=KITTEN if kitten else SHONTU
    for action in actions:
        for facing,angle in DIRECTIONS.items():
            start=len(frames)
            frames.extend(render_model(cat_model(action,i,kitten),CAT_FRAME,angle,CAT_PAL) for i in range(4))
            animations[f'{action}-{facing}']=list(range(start,len(frames)))
    sheet(frames,CAT_FRAME,16).save(OUT/f'{name}.png',optimize=True)
    return name,{'frame':CAT_FRAME,'anims':animations}


if __name__=='__main__':
    actors={'labib':bake_human,'mehezad':bake_human,'shontu':bake_cat,'kitten':bake_cat}
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--actor',choices=tuple(actors),action='append',help='Bake only the selected actor; may be repeated.')
    selection=parser.parse_args().actor or list(actors)
    OUT.mkdir(parents=True,exist_ok=True)
    index=OUT/'cast.json'
    data=json.loads(index.read_text(encoding='utf-8')) if index.exists() else {}
    with ProcessPoolExecutor(len(selection)) as pool:
        for task in [pool.submit(actors[name],name) for name in selection]:
            name,meta=task.result()
            data[name]=meta
            print(name, len(meta['anims']), 'animations', flush=True)
    index.write_text(json.dumps(data,separators=(',',':')),encoding='utf-8')
