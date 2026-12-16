"""Bake contact poses with shared space, props, and bench occlusion."""
import argparse
from concurrent.futures import ProcessPoolExecutor
from functools import cache
import json
import math
from pathlib import Path
import runpy

import numpy as np

import iso
import people

HERE = Path(__file__).resolve().parent
CAST = runpy.run_path(str(HERE / 'build-cast.py'))
L, M = people.LABIB, people.MEHEZAD
FRAME = dict(w=100, h=96, ax=50, ay=81)
PALETTES = {
    **people.couple_palettes(), **CAST['PROPS'], **CAST['CAT_PAL'],
    'paper': iso.tones('#958877', '#ccbea2', '#efe4cb', '#fff6dd'),
    'filter': iso.tones('#79503b', '#9d6a48', '#c3915a', '#e4b477'),
    'ember': iso.tones('#a93931', '#e66032', '#ff8f35', '#ffe477'),
    'spark': iso.tones('#eda53b', '#ffca5a', '#ffdf82', '#fff2b1'),
}


def ramp(t, start, end):
    return people.smooth(min(1, max(0, (t-start)/(end-start))))


def hold(t, start, contact, release, end):
    return ramp(t, start, contact) * (1-ramp(t, release, end))


def lerp(a, b, k):
    return np.asarray(a)*(1-k) + np.asarray(b)*k


class Rig:
    def __init__(self, char, pose, origin=(0, 0, 0), yaw=0):
        self.char, self.pose = char, pose
        self.origin = np.asarray(origin, dtype=float)
        self.rotation = iso.rot_z(-yaw)

    def world(self, p):
        return self.origin + self.rotation @ p

    def joint(self, name, i=None):
        point = people.solve(self.char, self.pose)[name]
        return self.world(point if i is None else point[i])

    def mouth(self):
        j = people.solve(self.char, self.pose)
        _, ry, rz = self.char['head']
        a = math.radians(-33)
        return self.world(j['head'] + j['Mh'] @ [0, ry*math.cos(a)+.2, rz*math.sin(a)])

    def reach(self, hand, contact, k=1, pole=None):
        # The IK target is the wrist. Find the target that puts the palm on the contact.
        palm = lerp(self.joint('hands', hand), contact, k)
        target = (palm-self.origin) @ self.rotation
        wrist = target.copy()
        for _ in range(3):
            CAST['move_hand'](self.pose, hand, wrist, pole)
            j = people.solve(self.char, self.pose)
            wrist = target - (j['hands'][hand] - j['wrists'][hand])
        CAST['move_hand'](self.pose, hand, wrist, pole)

    def add(self, scene, prop=None, progress=0):
        model, joints = people.build(self.char, self.pose)
        model.patterns = {**people.PATTERNS[self.char['name']], **model.patterns}
        if prop:
            CAST['add_human_prop'](model, joints, prop, progress, self.char)
        merge(scene, model, self.origin, self.rotation, '' if self.char is L else 'm:')


def merge(scene, source, origin, rotation, prefix=''):
    def local(points):
        return (points-origin) @ rotation

    for field, material in source.parts:
        scene.add(lambda p, fn=field: fn(local(p)),
                  (lambda p, fn=material: np.char.add(prefix, fn(local(p)).astype(str)))
                  if callable(material) else prefix+material if prefix+material in PALETTES else material)
    for point, colour, tolerance in source.marks:
        scene.mark(origin + rotation @ point, colour, tolerance)
    for name, fn in source.patterns.items():
        scene.patterns[prefix+name] = lambda p, n, fn=fn: fn(local(p), n @ rotation)


@cache
def bench_art():
    art = runpy.run_path(str(HERE / 'build-art.py'))
    PALETTES.update(wood=art['WOOD'], iron=art['IRON'])
    return art['bench_model']()


def put_bench(scene):
    scene.parts.extend(bench_art().parts)


def sit(char, k, progress=0):
    p = CAST['seated'](char, k)
    # Place the widest part of the thighs against the slats in every viewing direction.
    p['pelvis'][2] += char['thigh_r'][0]*.21*ramp(k, .45, 1)
    if k == 1:
        p['blink'] = .48 < progress < .58
        p['head_yaw'] += math.sin(progress*math.tau)*3
        p = people.lap_arms(char, p)
    return p


def idle(char, t):
    return people.idle_pose(char, math.sin(t*math.tau)*.35, .47 < t < .52, True)


def face_pair(t, distance, spread=0):
    return (Rig(L, idle(L,t), (-spread,-distance/2,0)),
            Rig(M, idle(M,t), (spread,distance/2,0), 180))


def side_pair(t, span=people.GAP):
    return (Rig(L, idle(L,t), (span/2,0,0)), Rig(M, idle(M,t), (-span/2,0,0)))


def standing(scene, name, t):
    contact = hold(t,.07,.35,.68,.97)
    if name in ('hug', 'kiss'):
        if name == 'hug':
            a, b = face_pair(t, 23-12.5*contact, 2.0*contact)
            a.pose.update(pitch=5*contact, head_yaw=17*contact, head_roll=-8*contact)
            b.pose.update(pitch=5*contact, head_roll=7*contact)
            for i in (0, 1):
                x = -1 if i == 0 else 1
                a.reach(i,b.joint('shoulders',1-i)+[x*.5,2,-4+3*i],contact,(x*7,0,-3))
                b.reach(i,a.joint('shoulders',1-i)+[-x*.4,-2,-7+2*i],contact,(x*6,0,-3))
        else:
            k = contact
            a, b = face_pair(t, 24-12*k, .55*k)
            a.pose.update(pitch=8*k, head_pitch=5*k, head_roll=-14*k, blink=k>.85)
            b.pose.update(pitch=7*k, head_pitch=-11*k, head_roll=-12*k, blink=k>.85)
            a.pose['pelvis'] = people.solve(L,a.pose)['pelvis'] - [0,0,1.3*k]
            am, bm = a.mouth(), b.mouth()
            # Line up the lips by moving the torso over planted feet.
            for rig, direction in ((a,1),(b,-1)):
                p = people.solve(rig.char,rig.pose)['pelvis']
                correction = (bm-am-[0,.28,0]) * direction*k/2
                rig.pose['pelvis'] = p + correction @ rig.rotation
            a.reach(1,b.joint('shoulders',0)+[.8,-.4,-2.4],.82*k,(4,0,-5))
            b.reach(0,a.joint('shoulders',1)+[1.3,1.4,-8],.8*k,(-4,0,-5))
    elif name in ('flower','hair','dance'):
        a, b = face_pair(t, 23-contact*(4 if name == 'hair' else 2), 0 if name == 'dance' else 1.5)
        if name == 'flower':
            k = hold(t,.08,.46,.65,.88)
            offer = [1,0,30]
            a.reach(1,offer,k)
            b.reach(1,np.asarray(offer)+[-1.65,1,1],ramp(t,.27,.53)*(1-ramp(t,.68,1)))
            palm = (a.joint('hands',1) if t<=.55 else b.joint('hands',1))
            if t>.55:
                palm = palm + lerp([1.3,-.9,-.8],[0,0,.65],ramp(t,.55,.7))
            bloom = palm + [0,1.0,5.2]
            scene.add(iso.capsule(palm,bloom,.39),'leaf')
            scene.add(iso.ellipsoid(bloom,(1.7,1.5,1.0)),'flower')
        elif name == 'hair':
            b.pose.update(head_roll=-10*contact, head_yaw=12*contact, blink=contact>.9)
            sweep = ramp(t,.34,.71)
            target = b.joint('head') + [4.2, -1.9+3.5*sweep, 2+1.6*math.sin(sweep*math.pi)]
            a.reach(1,target,contact,(6,-1,2))
        else:
            sway = math.sin(t*math.tau)
            a.pose.update(pelvis_roll=6*sway,sway_x=1.25*sway)
            b.pose.update(pelvis_roll=6*sway,sway_x=-1.25*sway)
            a.pose['legs'] = [('ik', np.array([s*(L['hip_x']+1.2), 1+s*sway*3, L['ankle']+max(0,s*sway)*.6])) for s in (-1,1)]
            b.pose['legs'] = [('ik', np.array([s*(M['hip_x']+1.1), 1+s*sway*3, M['ankle']+max(0,s*sway)*.6])) for s in (-1,1)]
            for i, s in enumerate((-1,1)):
                clasp = [s*(8+.8*sway), 0, 36+s*3*sway]
                a.reach(i, np.asarray(clasp)+[0,-.6,0], 1, (s*7,0,-4))
                b.reach(1-i, np.asarray(clasp)+[0,.55,0], 1, (-s*7,0,-4))
    else:
        a, b = side_pair(t, 20-4*contact if name == 'shoulder' else 19)
        if name == 'shoulder':
            b.pose.update(roll=16*contact, head_roll=14*contact, head_yaw=-12*contact)
            a.pose['head_roll'] = -7*contact
            a.reach(0,b.joint('shoulders',1)+[.85,2.6,1.8],contact,(-6,1,2))
        elif name == 'stars':
            b.pose.update(roll=9*contact,head_roll=8*contact,head_pitch=-15*contact)
            a.pose['head_pitch'] = -15*contact
            a.reach(1,[20,12,49],contact,(4,1,2))
    a.add(scene)
    b.add(scene)


def smoke(scene, name, t):
    shared = name == 'smoke-scene'
    if shared:
        a,b = face_pair(t, 36-14*ramp(t,.36,.59), 0)
        a.pose['head_yaw'] = -22 + 22*ramp(t,.43,.59)
        if .36<t<.55:
            b.pose = people.walk_pose(M,(t-.36)/.19*16)
        b.pose.update(blink=.7<t<.74,head_roll=-7*hold(t,.44,.53,.7,.84))
        b.reach(0, [4,0,37], hold(t,.46,.53,.68,.84), (-6,2,-5))
        surprise = hold(t,.59,.665,.71,.81)
        sheepish = ramp(t,.79,.92)
        a.pose['head_pitch'] = -8*surprise+16*sheepish
        a.pose['head_roll'] = -7*sheepish
        a.reach(0,a.world([-9,2,43]),surprise,(-5,-1,-3))
        inhale = hold(t,.04,.13,.22,.29)
        transfer = ramp(t,.555,.65)
        toss = ramp(t,.75,.94)
        exhale = hold(t,.28,.322,.365,.455)
        take = hold(t,.5,.62,.65,.71)
    else:
        a, b = Rig(L, idle(L,t)), None
        inhale = hold(t,.05,.24,.43,.54) if name=='smoke' else 0
        exhale = hold(t,.54,.61,.75,.96) if name=='smoke' else 0
        transfer, toss, take = 0, 0, 0

    a.pose['head_pitch'] += 5*inhale - 5*exhale
    mouth = a.mouth()
    forward = a.rotation @ [0,1,0]
    cigarette_direction = np.array([0,1,.21])
    draw = mouth + forward*1.65 + [0,0,-.1]
    held = a.world([6.5,7.5,37])
    palm = lerp(held,draw,inhale)
    if shared:
        meet = np.array([3.4,0,38])
        palm = lerp(palm,meet,take)
        b.reach(1,lerp(meet+[.6,.65,.2],[7,6,39],transfer)+[toss*4,0,toss*4],
                hold(t,.5,.616,.82,.94),(6,0,-4))
    a.reach(1,palm,1-ramp(t,.64,.78) if shared else 1,(5,-1,-3))
    if name == 'light':
        light = hold(t,.11,.44,.63,.87)
        a.reach(0,a.joint('hands',1)+[-1,3.1,-1],light,(-5,1,-5))
        if .23 < t <= .72:
            flame = a.joint('hands',0)+[0,0,.85]
            scene.add(iso.capsule(flame,flame+[0,0,1.25],.48,.12),'spark')

    grip = a.joint('hands',1)
    if shared:
        other = b.joint('hands',1)
        blend = ramp(t,.604,.65)
        grip = lerp(grip, other, blend)
        cigarette_direction = lerp(cigarette_direction,[.65,.55,.2],blend)
        if t>.79:
            flight = (t-.79)/.21
            grip = other + [13*flight,3*flight,10*math.sin(math.pi*flight)-34*flight**2]
            grip[2] = max(.65,grip[2])
        b.add(scene)
    start = grip-cigarette_direction*1.75+[0,0,.28]
    end = grip+cigarette_direction*2.35+[0,0,.28]
    scene.add(iso.capsule(start, grip, .4),'filter')
    scene.add(iso.capsule(grip, end, .38),'paper')
    lit = (name != 'light' or t>=.46) and toss<.92
    if lit:
        scene.add(iso.sphere(end,.59),'ember')
    a.add(scene)
    return (end if lit else None, mouth if exhale>.015 else None, round(exhale,3))


def bench(scene, name, t, char):
    put_bench(scene)
    if name in ('seat-live','rain-live','music-live'):
        x=(1 if char is L else -1)*people.GAP/2
        if name=='seat-live':
            Rig(char,sit(char,t,t),(x,0,0)).add(scene)
        else:
            prop='rain' if name=='rain-live' else 'boombox'
            pose=CAST['human_pose'](char,prop,t)
            pose['pelvis'][2]+=char['thigh_r'][0]*.21
            Rig(char,pose,(x,0,0)).add(scene,prop,t)
    elif name=='seat':
        Rig(char,sit(char,hold(t,.08,.255,.755,.92),t)).add(scene)
    elif name in ('settle','settle-labib','settle-mehezad','embrace','cuddle'):
        if name.startswith('settle'):
            active=name.removeprefix('settle-')
            poses = [sit(c,t if active in ('settle',c['name']) else 1) for c in (L,M)]
        else:
            arm = t if name=='embrace' else hold(t,.025,.23,.76,.96)
            poses = people.embrace_poses(arm,ramp(arm,.57,1),.5*math.sin(t*math.tau),.48<t<.54)
            for c,p in zip((L,M),poses):
                p['pelvis'] = np.asarray(p['pelvis'])+[0,0,c['thigh_r'][0]*.21]
        for index,(c,p) in enumerate(zip((L,M),poses)):
            Rig(c,p,((.5-index)*people.GAP,0,0)).add(scene)
    elif name == 'music':
        a = Rig(L,CAST['human_pose'](L,'boombox',t),(people.GAP/2,0,0))
        b = Rig(M,sit(M,1,t),(-people.GAP/2,0,0))
        a.add(scene,'boombox',t)
        b.add(scene)
    else:
        p = CAST['human_pose'](char,name,t)
        p['pelvis'] = np.asarray(p['pelvis'])+[0,0,char['thigh_r'][0]*.21]
        Rig(char,p).add(scene,name,t)


@cache
def swing_art():
    import swing
    PALETTES.update(swing.PALETTE)
    return swing


SWING_CLIPS = ('swing-ride', 'swing-settle')


def frame_for(name):
    if name in SWING_CLIPS:
        s = swing_art()
        return dict(w=s.W, h=s.H, ax=s.AX, ay=s.AY)
    return FRAME


def swing_pair(scene, name, t):
    """Both of them on the garden swing: sitting down onto it at rest (settle), or riding it at
    one of its baked angles (ride), the seat and everything on it turning about the top beam."""
    s = swing_art()
    if name == 'swing-ride':
        angle, k = s.ANGLES[round(t*(len(s.ANGLES)-1))], 1
    else:
        angle, k = 0.0, t
    s.frame(scene)
    s.seat(scene, angle)
    R, offset = s.swing_pose(angle)
    for c in (L, M):
        x = (1 if c is L else -1)*s.GAP/2
        rig = Rig(c, sit(c, k, 0), (0, 0, 0))
        rig.rotation = R
        rig.origin = R @ np.array([x, s.RIDER_Y, s.RIDER_LIFT*ramp(k, .45, 1)]) + offset
        rig.add(scene)


def ground_sit(char,t):
    pose=idle(char,t)
    pose['pelvis']=np.array([0,-3,6.5])
    pose['pitch']=7
    pose['legs']=[('ik',np.array([side*5.5,6.9,char['ankle']]),0,(side*8,5,2))
                   for side in (-1,1)]
    return people.lap_arms(char,pose)


def cat_in(scene,name,t,host=None,live=False):
    action,kind = name.split('-',1)
    kitten = kind=='kitten'
    c = host or (M if name in ('pet-kitten','lift-shontu','lap-shontu') else L)
    k = hold(t,.06,.4,.64,.96)
    phase = int(t*8)%4
    lap = action in ('lap','cuddle','couple')
    if lap:
        if not live:
            put_bench(scene)
        sx = people.GAP/2 if action=='couple' else 0
        rig = Rig(c,ground_sit(c,t) if live else sit(c,1,t),(sx,0,0))
        j = people.solve(c,rig.pose)
        thighs = sum(lerp(h,k,.67) for h,k in zip(j['hips'],j['knees']))/2
        origin = rig.world(thighs+[0,1,c['thigh_r'][0]-1.5])
        yaw = 90
        cat = CAST['cat_model']('lap',phase,False)
        rig.reach(1, origin+[3,-.3,6.3],.72+.25*k,(4,0,-5))
        if action=='couple':
            other = Rig(M,sit(M,1,t),(-sx,0,0))
            other.reach(1, origin+[-5.8,0,6.5],k,(2,2,-4))
            other.add(scene)
    else:
        carry = action=='carry'
        crouch = k if action in ('pet','rub') else hold(t,.02,.25,.32,.62) if action=='lift' else 0
        p = people.walk_pose(c,t*16) if carry else idle(c,t)
        if crouch:
            p['pelvis'] = people.solve(c,p)['pelvis']+np.array([0,-2*crouch,-19.1*crouch])
            p['pitch'] = 24*crouch
            p['head_pitch'] = 9*crouch
            p['legs'] = [('ik',np.array([s*c['hip_x'],2,c['ankle']])) for s in (-1,1)]
        rig = Rig(c,p)
        yaw = 90
        model_name = 'held' if kitten else 'carry'
        if carry:
            origin = rig.joint('pelvis')+[0,8.1,9]
            cat = CAST['cat_model'](model_name,phase,kitten)
        elif action=='lift':
            lift = ramp(t,.28,.68)
            origin = lerp([0,12,0],[0,8.7,35.5],lift)
            cat = CAST['cat_model'](model_name if lift>.02 else 'sit',phase,kitten)
        else:
            origin = np.array([0,12,0])
            cat = CAST['cat_model']('rub' if action=='rub' else 'petted' if kitten else 'pet',phase,kitten)
        if action in ('lift','carry'):
            for i,s in enumerate((-1,1)):
                rig.reach(i,origin+[s*(3.6 if kitten else 5),.1,1.75],k if action=='lift' and t<.34 else 1,(s*3,0,-6))
        else:
            rig.reach(1,origin+[1.5+2*math.sin(t*math.tau),0, 6.4 if kitten else 8.6],k,(4,2,-6))
    merge(scene,cat,origin,iso.rot_z(-yaw))
    rig.add(scene)


def clasp_walk(scene,t):
    a,b = side_pair(t,15.8)
    for rig in (a,b):
        rig.pose = people.walk_pose(rig.char,t*16)
    p = np.array([0,3+1.45*math.sin(t*math.tau),29.6])
    a.reach(0,p+[.55,0,0],1,(-4,0,-6))
    b.reach(1,p+[-.55,0,0],1,(4,0,-6))
    a.add(scene)
    b.add(scene)


def bake_frame(task):
    name, actor, direction, t = task
    scene = iso.Model()
    theta = people.FACINGS[direction]
    if name in ('hug','kiss','flower','hair','dance','smoke-scene'):
        theta = -38
    smoke_points = None
    if name in ('smoke','light','smoke-scene'):
        smoke_points = smoke(scene,name,t)
    elif name=='hands':
        clasp_walk(scene,t)
    elif name.endswith(('-shontu','-kitten')):
        live=bool(actor)
        cat_in(scene,name,t,(L if actor=='labib' else M) if live else None,live)
    elif name in SWING_CLIPS:
        swing_pair(scene,name,t)
    elif name=='ground-rest':
        Rig(L if actor=='labib' else M,ground_sit(L if actor=='labib' else M,t)).add(scene)
    elif actor or name.startswith('settle') or name in ('embrace','cuddle','music'):
        bench(scene,name,t,L if actor=='labib' else M)
    else:
        standing(scene,name,t)
    image = iso.render(scene,**frame_for(name),theta=theta,palettes=PALETTES,steps=70)
    if smoke_points:
        tip,mouth,strength = smoke_points
        smoke_points = [None if p is None else [round(v,2) for v in iso.project(p,theta)]
                        for p in (tip,mouth)] + [strength]
    return image, smoke_points


def clips():
    for actor in ('labib','mehezad'):
        entries = [('seat',d,13) for d in people.FACINGS]
        entries += [(name,'se',7) for name in ('rain','boombox','shoe-tap','speaker-tilt')]
        if actor=='labib':
            entries += [('smoke','se',19),('light','se',13)]
        yield actor, [(f'{name}-{d}' if name=='seat' else name,
                       (name, '' if name in ('smoke','light') else actor,d,n)) for name,d,n in entries]
    yield 'together', [(name,(name,'',d,n)) for name,d,n in (
        ('settle','se',7),('embrace','se',9),('hug','se',17),('kiss','se',17),
        ('shoulder','se',13),('stars','se',13),('flower','se',21),('hair','se',17),
        ('dance','se',12),('hands','se',12),('hands-nw','nw',12),
        ('cuddle','se',17),('music','se',7),('smoke-scene','se',41),
    )]
    yield 'with-cats', [(name,(name,'','se',n)) for name,n in (
        ('pet-shontu',13),('lift-shontu',17),('carry-shontu',12),('lap-shontu',9),
        ('cuddle-shontu',9),('rub-shontu',13),('couple-shontu',9),('pet-kitten',13),('carry-kitten',12),
    )]

    for group in ('labib','mehezad'):
        yield 'live-'+group, [(f'{name}-{dir}',(name,group if name!='smoke' else '',dir,n))
                              for name,n in (('seat-live',7),('rain-live',5),('music-live',5))
                              for dir in people.FACINGS]
    yield 'live-bench', [(f'{name}-{dir}',(name,'',dir,n))
                         for name,n in (('settle',7),('embrace',9),('music',7))
                         for dir in people.FACINGS]
    yield 'live-bench-edges', [(f'{name}-{dir}',(name,'',dir,7))
                               for name in ('settle-labib','settle-mehezad') for dir in people.FACINGS]
    yield 'live-walk', [(f'hands-{dir}',('hands','',dir,12)) for dir in ('sw','ne')]
    for group in ('labib','mehezad'):
        yield 'live-cats-'+group, [(f'{name}-{dir}',(name,group,dir,n))
                for name,n in (('pet-shontu',9),('lift-shontu',13),('carry-shontu',12),('lap-shontu',5),
                               ('cuddle-shontu',5),('rub-shontu',9),('pet-kitten',9),('carry-kitten',12))
                for dir in (people.FACINGS if name.startswith('carry') else ('se','sw'))]
    yield 'live-couple-cat', [('couple-shontu',('couple-shontu','labib','se',9))]
    yield 'live-ground', [(f'{actor}-{dir}',('ground-rest',actor,dir,5))
                          for actor in ('labib','mehezad') for dir in people.FACINGS]
    yield 'live-kitten-lift', [(actor,('lift-kitten',actor,'se',13)) for actor in ('labib','mehezad')]
    yield 'live-swing', [(name.removeprefix('swing-'),(name,'','se',n)) for name,n in
                         (('swing-ride',len(swing_art().ANGLES)),('swing-settle',7))]
    yield 'live-smoke', [(f'{name}-{dir}',(name,'',dir,n)) for name,n in (('light',11),('smoke',19))
                        for dir in ('sw','nw','ne')]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--workers',type=int,default=8)
    parser.add_argument('--group', action='append')
    args = parser.parse_args()
    out = CAST['OUT']
    metadata_path = out/'contact.json'
    metadata = json.loads(metadata_path.read_text()) if args.group and metadata_path.exists() else {}
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        for group, entries in clips():
            if args.group and group not in args.group:
                continue
            tasks, anims, anchors = [], {}, {}
            for key,(name,actor,d,n) in entries:
                anims[key] = list(range(len(tasks),len(tasks)+n))
                tasks.extend((name if name!='hands-nw' else 'hands',actor,d,i/(n-1)) for i in range(n))
            frames, smoke_meta = zip(*pool.map(bake_frame,tasks,chunksize=2))
            for key,indices in anims.items():
                if smoke_meta[indices[0]]:
                    anchors[key] = [smoke_meta[i] for i in indices]
            frame = frame_for(entries[0][1][0])
            CAST['sheet'](frames, frame, cols=16).save(out/f'contact-{group}.png',optimize=True)
            metadata[group] = dict(frame=frame,anims=anims,smoke=anchors)
            print(f'{group}: {len(frames)} frames',flush=True)
    metadata_path.write_text(json.dumps(metadata,separators=(',',':'))+'\n',encoding='utf-8')


if __name__=='__main__':
    main()
