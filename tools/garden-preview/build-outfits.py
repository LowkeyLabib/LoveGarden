"""Bake every boutique outfit as layers of the live cast sheets.

For each outfit (and each person's default look) this renders that person alone in every
frame of every live sheet they appear in: the walk/idle/sit sheet, the activities sheet and
the contact sheets. Props in contact scenes (bench, cats, speaker...) are baked once as their
own layer. Each layer stores its depth in alpha, so the garden combines any two outfits and
the props pixel by pixel (src/migration/outfits.ts). Frame order, frame size and sheet
columns match the approved sheets exactly.

    python tools/garden-preview/build-outfits.py                 # everything (hours)
    python tools/garden-preview/build-outfits.py --outfit fashion/mehezad/desi-black-sharee
    python tools/garden-preview/build-outfits.py --props          # just the props layers
"""
import argparse
import inspect
from concurrent.futures import ProcessPoolExecutor
import json
from pathlib import Path
import runpy
import sys
import time

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / 'public/art/garden/outfits'
sys.path.insert(0, str(HERE))
import iso  # noqa: E402
import outfits  # noqa: E402
import people  # noqa: E402

SKIP_GROUPS = {'with-cats'}  # not used by the live garden
W = {}  # worker state


def slug(outfit):
    _, person, name = outfit.split('/')
    return f'{person}-{name}'


def owner_of(outfit):
    return outfits.OUTFITS[outfit]['person'] if outfit in outfits.OUTFITS else outfits.DEFAULTS[outfit]


# ------------------------------------------------------------------ worker

def setup(person, outfit, layer):
    """Runs in each worker: dress the person, load the bakes, and route renders to one layer."""
    if outfit:
        outfits.wear(person, outfit)
    W['layer'] = layer
    W['cast'] = runpy.run_path(str(HERE / 'build-cast.py'))
    W['contact'] = runpy.run_path(str(HERE / 'build-contact.py'))
    rig = W['contact']['Rig']
    plain = rig.add

    def tagged(self, scene, *args, **kwargs):
        p0, m0 = len(scene.parts), len(scene.marks)
        plain(self, scene, *args, **kwargs)
        ranges = scene.__dict__.setdefault('owners', [])
        ranges.append((p0, len(scene.parts), m0, len(scene.marks), self.char['name']))
    rig.add = tagged
    real = iso.render

    def layered(model, *args, **kwargs):
        kwargs['depth_alpha'] = True
        owners = getattr(model, 'owners', None)
        if owners is None:  # a person on their own (walk, activities)
            return real(model, *args, **kwargs)
        part_owner = ['props'] * len(model.parts)
        mark_owner = ['props'] * len(model.marks)
        for p0, p1, m0, m1, name in owners:
            part_owner[p0:p1] = [name] * (p1 - p0)
            mark_owner[m0:m1] = [name] * (m1 - m0)
        want = W['layer']
        if want not in part_owner:
            size = inspect.signature(real).bind(model, *args, **kwargs).arguments
            return Image.new('RGBA', (size['w'], size['h']))
        sub, shadow = iso.Model(), iso.Model()
        sub.parts = [pt for pt, o in zip(model.parts, part_owner) if o == want]
        sub.marks = [mk for mk, o in zip(model.marks, mark_owner) if o == want]
        sub.patterns = model.patterns
        shadow.parts = [pt for pt, o in zip(model.parts, part_owner) if o in (want, 'props')]
        return real(sub, *args, shadow_model=shadow, **kwargs)
    iso.render = layered


def base_frames(person):
    ch = people.LABIB if person == 'labib' else people.MEHEZAD
    sheet, meta = people.bake(ch)
    return sheet, meta


def activities(person):
    cast = W['cast']
    saved = {}
    # run_path hands back a copy of the module's globals: patch the ones bake_human really uses,
    # so the approved sheet in public/art/garden/cast is never written.
    live = cast['bake_human'].__globals__
    real = live['sheet']

    class Captured:
        def save(self, *args, **kwargs):
            pass

    def capture(frames, cell, cols=12):
        saved['img'] = real(frames, cell, cols)
        return Captured()
    live['sheet'] = capture
    live['OUT'] = OUT / '_scratch'
    live['OUT'].mkdir(parents=True, exist_ok=True)
    name, meta = cast['bake_human'](person)
    return saved['img'], meta


def contact_frame(task):
    image, _ = W['contact']['bake_frame'](task)
    return np.array(image)


# ------------------------------------------------------------------ driver

def contact_tasks():
    contact = runpy.run_path(str(HERE / 'build-contact.py'))
    for group, entries in contact['clips']():
        if group in SKIP_GROUPS:
            continue
        tasks = []
        for key, (name, actor, d, n) in entries:
            tasks.extend((name if name != 'hands-nw' else 'hands', actor, d, i / (n - 1)) for i in range(n))
        yield group, tasks, contact


def save(img, path):
    """Colour on top, depth below as grey (1 nearest .. 255 farthest): browsers premultiply
    alpha, so depth cannot ride in the colour image's alpha without changing its colours."""
    path.parent.mkdir(parents=True, exist_ok=True)
    arr = np.asarray(img)
    code = arr[..., 3]
    if not code.any():
        return False
    h, w = code.shape
    out = np.zeros((h * 2, w, 4), np.uint8)
    out[:h, ..., :3] = arr[..., :3]
    out[:h, ..., 3] = np.where(code > 0, 255, 0)
    out[h:, ..., 0] = out[h:, ..., 1] = out[h:, ..., 2] = code
    out[h:, ..., 3] = np.where(code > 0, 255, 0)
    Image.fromarray(out).save(path, optimize=True)
    return True


def bake_layer(person, outfit, layer, workers, groups=None):
    """Bake one layer: a person in an outfit, or the props (person=None)."""
    folder = OUT / (slug(outfit) if outfit else 'props')
    made = []
    with ProcessPoolExecutor(workers, initializer=setup, initargs=(person, outfit, layer)) as pool:
        if person and not groups:
            for kind, fn in (('base', base_frames), ('activities', activities)):
                img, _ = pool.submit(fn, person).result()
                name = person if kind == 'base' else f'{person}-activities'
                if save(img, folder / f'{name}.png'):
                    made.append(name)
                print(f'  {folder.name}/{name}', flush=True)
        for group, tasks, contact in contact_tasks():
            if groups and group not in groups:
                continue
            frames = list(pool.map(contact_frame, tasks, chunksize=2))
            img = contact['CAST']['sheet']([Image.fromarray(f) for f in frames], contact['frame_for'](tasks[0][0]), cols=16)
            if save(img, folder / f'contact-{group}.png'):
                made.append('contact-' + group)
            print(f'  {folder.name}/contact-{group}: {len(frames)} frames', flush=True)
    return made


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--outfit', action='append', help='sprite id, e.g. fashion/labib/matching-hoodies')
    parser.add_argument('--props', action='store_true')
    parser.add_argument('--group', action='append', help='only these contact groups')
    parser.add_argument('--workers', type=int, default=4)
    args = parser.parse_args()
    index_path = OUT / 'outfits.json'
    index = json.loads(index_path.read_text()) if index_path.exists() else {'outfits': {}, 'props': []}
    todo = args.outfit if args.outfit is not None else ([] if args.props else list(outfits.DEFAULTS) + list(outfits.OUTFITS))
    if args.props or args.outfit is None:
        t = time.time()
        index['props'] = sorted(set(index.get('props', [])) | set(bake_layer(None, None, 'props', args.workers, args.group)))
        print(f'props done in {time.time() - t:.0f}s', flush=True)
        index_path.write_text(json.dumps(index, indent=1) + '\n')
    for outfit in todo:
        t = time.time()
        person = owner_of(outfit)
        made = bake_layer(person, outfit, person, args.workers, args.group)
        entry = index['outfits'].setdefault(outfit, {'slug': slug(outfit), 'person': person, 'sheets': []})
        entry['sheets'] = sorted(set(entry['sheets']) | set(made))
        index_path.write_text(json.dumps(index, indent=1) + '\n')
        print(f'{outfit} done in {time.time() - t:.0f}s', flush=True)
    scratch = OUT / '_scratch'
    if scratch.exists():
        for f in scratch.iterdir():
            f.unlink()
        scratch.rmdir()


if __name__ == '__main__':
    main()
