"""Tiny orthographic renderer that turns simple 3D shapes into isometric pixel art.

Models are signed distance functions built from capsules, ellipsoids and boxes.
One ray per pixel centre gives crisp silhouettes; the light is quantised into
four tones per material, so the result reads as hand-shaded pixel art rather
than smooth 3D. The camera matches the garden's 2:1 isometric view: one unit
of height is one pixel, a unit along either ground axis moves 0.816 px across
and 0.408 px down.

Local model axes: x = right, y = forward, z = up. A model is turned to a
facing with `theta` (0 = south-east, toward the viewer's lower right).
"""
import math

import numpy as np
from PIL import Image

C30, S30 = math.cos(math.radians(30)), math.sin(math.radians(30))
K = 1 / C30
R = np.array([1.0, -1.0, 0.0]) / math.sqrt(2)                      # screen right
UP = np.array([-S30 / math.sqrt(2), -S30 / math.sqrt(2), C30])      # screen up
D = -np.array([C30 / math.sqrt(2), C30 / math.sqrt(2), S30])        # view ray, into the scene
T0 = 80.0

# --------------------------------------------------------------- palettes


def hexrgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32)


def tones(*hexes):
    """deep, shadow, base, light."""
    return np.stack([hexrgb(h) for h in hexes])


# --------------------------------------------------------------- shapes

def _len(v):
    return np.sqrt(np.einsum('ij,ij->i', v, v))


def capsule(a, b, ra, rb=None):
    a, b = np.asarray(a, float), np.asarray(b, float)
    rb = ra if rb is None else rb
    ba = b - a
    l2 = max(float(ba @ ba), 1e-9)

    def f(p):
        pa = p - a
        h = np.clip(pa @ ba / l2, 0, 1)
        return _len(pa - h[:, None] * ba) - (ra + (rb - ra) * h)
    return f


def sphere(c, r):
    c = np.asarray(c, float)

    def f(p):
        return _len(p - c) - r
    f.centre = c
    return f


def ellipsoid(c, radii, M=None):
    """M: 3x3 with the ellipsoid's axes as columns (local -> model)."""
    c, radii = np.asarray(c, float), np.asarray(radii, float)
    M = np.eye(3) if M is None else M
    mn = radii.min()

    def f(p):
        q = (p - c) @ M / radii
        return (_len(q) - 1) * mn
    return f


def box(c, half, M=None, r=0.0):
    c, half = np.asarray(c, float), np.asarray(half, float) - r
    M = np.eye(3) if M is None else M

    def f(p):
        q = np.abs((p - c) @ M) - half
        out = _len(np.maximum(q, 0))
        return out + np.minimum(q.max(axis=1), 0) - r
    return f


def cylinder_z(c, r, h0, h1):
    c = np.asarray(c, float)

    def f(p):
        d = np.sqrt((p[:, 0] - c[0]) ** 2 + (p[:, 1] - c[1]) ** 2) - r
        return np.maximum(d, np.maximum(h0 - p[:, 2], p[:, 2] - h1))
    return f


def loft(origin, M, sections):
    """Stack of horizontal ellipses in the frame (origin, M).
    sections: rows (z, half_width, half_depth, y_centre, x_centre, yaw_deg), z ascending."""
    s = np.asarray(sections, float)
    z0, z1 = s[0, 0], s[-1, 0]
    origin = np.asarray(origin, float)

    def f(p):
        q = (p - origin) @ M
        z = q[:, 2]
        a = np.interp(z, s[:, 0], s[:, 1])
        b = np.interp(z, s[:, 0], s[:, 2])
        yc = np.interp(z, s[:, 0], s[:, 3])
        xc = np.interp(z, s[:, 0], s[:, 4])
        yaw = np.radians(np.interp(z, s[:, 0], s[:, 5]))
        x, y = q[:, 0] - xc, q[:, 1] - yc
        cx, sy = np.cos(yaw), np.sin(yaw)
        xr, yr = x * cx + y * sy, -x * sy + y * cx
        rad = np.sqrt((xr / a) ** 2 + (yr / b) ** 2)
        side = (rad - 1) * np.minimum(a, b)
        cap = np.maximum(z0 - z, z - z1)
        return np.maximum(side, cap)
    return f


def smin(fs, k):
    def f(p):
        d = fs[0](p)
        for g in fs[1:]:
            e = g(p)
            h = np.clip(0.5 + 0.5 * (e - d) / k, 0, 1)
            d = e * (1 - h) + d * h - k * h * (1 - h)
        return d
    return f


def cut(f, g):
    """f minus g."""
    return lambda p: np.maximum(f(p), -g(p))


def clip_below(f, z=0.0):
    return lambda p: np.maximum(f(p), z - p[:, 2])


# --------------------------------------------------------------- frames

def rot_z(deg):
    a = math.radians(deg)
    return np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])


def rot_x(deg):  # pitch: positive tips +z toward +y (forward)
    a = math.radians(deg)
    return np.array([[1, 0, 0], [0, math.cos(a), math.sin(a)], [0, -math.sin(a), math.cos(a)]])


def rot_y(deg):  # roll: positive tips +z toward +x (right)
    a = math.radians(deg)
    return np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])


def basis(yaw=0.0, pitch=0.0, roll=0.0):
    """Columns are the frame's x, y, z axes in model space."""
    return rot_z(yaw) @ rot_x(pitch) @ rot_y(roll)


# --------------------------------------------------------------- model

class Model:
    def __init__(self):
        self.parts = []      # (sdf, material name or callable(p) -> names array)
        self.marks = []      # (point, colour, tolerance)
        self.patterns = {}   # material -> fn(points, normals) -> light offset

    def add(self, f, mat):
        self.parts.append((f, mat))

    def mark(self, p, col, tol=1.1):
        self.marks.append((np.asarray(p, float), np.asarray(col, np.float32), tol))

    def sdf(self, p):
        d = self.parts[0][0](p)
        for f, _ in self.parts[1:]:
            d = np.minimum(d, f(p))
        return d

    def material(self, p):
        ds = np.stack([f(p) for f, _ in self.parts])
        idx = ds.argmin(axis=0)
        out = np.empty(len(p), dtype=object)
        for i, (_, m) in enumerate(self.parts):
            sel = idx == i
            if not sel.any():
                continue
            out[sel] = m(p[sel]) if callable(m) else m
        return out


def frame_axes(theta):
    """Screen right, screen up and view ray expressed in the model's local axes."""
    a = math.radians(theta)
    f = np.array([math.cos(a), math.sin(a), 0.0])  # model forward, in world (U, V, Z)
    r = np.array([-math.sin(a), math.cos(a), 0.0])  # model right
    z = np.array([0.0, 0.0, 1.0])
    Mw = np.stack([r, f, z])  # world -> local
    return Mw @ R, Mw @ UP, Mw @ D


def project(p, theta):
    Rl, Ul, _ = frame_axes(theta)
    p = np.asarray(p, float)
    return K * (p @ Rl), -K * (p @ Ul)


LIGHT_WORLD = None


def light_local(theta):
    # sun from the upper left of the screen and a little toward the viewer
    Lw = -0.55 * R + 0.72 * np.array([0, 0, 1.0]) - 0.42 * D
    Lw = Lw / np.linalg.norm(Lw)
    a = math.radians(theta)
    f = np.array([math.cos(a), math.sin(a), 0.0])
    r = np.array([-math.sin(a), math.cos(a), 0.0])
    return np.array([Lw @ r, Lw @ f, Lw[2]])


DEPTH_NEAR, DEPTH_SCALE = T0 - 48.0, 2.5


def render(model, w, h, ax, ay, theta, palettes, bands=(-0.12, 0.28, 0.70), shadows=True,
           outline=0.38, inner=0.78, patterns=None, steps=90, shadow_model=None, depth_alpha=False):
    """Returns an RGBA image. palettes: name -> tones array (deep, shadow, base, light).

    shadow_model: what casts shadows, if not the model itself. depth_alpha: store each pixel's
    depth in its alpha (1 nearest .. 255 farthest, 0 empty), so separately rendered layers of one
    scene can be combined pixel by pixel; outline pixels take the depth of the shape they outline."""
    Rl, Ul, Dl = frame_axes(theta)
    Ll = light_local(theta)
    ys, xs = np.mgrid[0:h, 0:w]
    sx = (xs + 0.5 - ax).ravel()
    sy = (ys + 0.5 - ay).ravel()
    O = (sx[:, None] * Rl - sy[:, None] * Ul) / K - T0 * Dl
    n = len(sx)
    t = np.zeros(n)
    hit = np.zeros(n, bool)
    live = np.arange(n)
    for _ in range(steps):
        if not len(live):
            break
        p = O[live] + t[live, None] * Dl
        d = model.sdf(p)
        done = d < 0.04
        hit[live[done]] = True
        t[live] += np.where(done, 0, d * 0.8)
        keep = ~done & (t[live] < 2 * T0)
        live = live[keep]
    idx = np.nonzero(hit)[0]
    P = O[idx] + t[idx, None] * Dl
    e = 0.22
    N = np.stack([model.sdf(P + e * ax_) - model.sdf(P - e * ax_) for ax_ in np.eye(3)], axis=1)
    N /= np.maximum(_len(N), 1e-9)[:, None]
    lam = N @ Ll
    if shadows:
        q = P + N * 0.45
        s = np.full(len(q), 0.3)
        lit = np.ones(len(q), bool)
        alive = np.arange(len(q))
        for _ in range(28):
            if not len(alive):
                break
            dd = (shadow_model or model).sdf(q[alive] + s[alive, None] * Ll)
            blocked = dd < 0.06
            lit[alive[blocked]] = False
            s[alive] += np.maximum(dd, 0.15)
            alive = alive[~blocked & (s[alive] < 26)]
        lam = np.where(lit, lam, lam - 0.42)
    mats = model.material(P)
    patterns = {**(patterns or {}), **model.patterns}
    if patterns:
        for name, fn in patterns.items():
            sel = mats == name
            if sel.any():
                lam[sel] += fn(P[sel], N[sel])
    tone = np.digitize(lam, bands)
    rgb = np.zeros((n, 3), np.float32)
    for name in set(mats):
        sel = mats == name
        rgb[idx[sel]] = palettes[name][tone[sel]]
    alpha = hit.reshape(h, w)
    rgb = rgb.reshape(h, w, 3)
    depth = np.full(n, 1e6)
    depth[idx] = t[idx]
    depth = depth.reshape(h, w)
    pos = np.zeros((n, 3))
    pos[idx] = P
    pos = pos.reshape(h, w, 3)
    # inner contours: a surface that sits well behind its neighbour gets a darker edge
    if inner:
        edge = np.zeros((h, w), bool)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nb = np.full((h, w), 1e6)
            ys0, ys1 = max(dy, 0), h + min(dy, 0)
            xs0, xs1 = max(dx, 0), w + min(dx, 0)
            nb[ys0:ys1, xs0:xs1] = depth[ys0 - dy:ys1 - dy, xs0 - dx:xs1 - dx]
            edge |= alpha & (depth - nb > 2.2)
        rgb[edge] *= inner
    # painted details (eyes, mouth, buttons...) where they are actually visible
    for p, col, tol in model.marks:
        px, py = project(p, theta)
        ix, iy = int(math.floor(px + ax)), int(math.floor(py + ay))
        if 0 <= ix < w and 0 <= iy < h and alpha[iy, ix] and np.linalg.norm(pos[iy, ix] - p) < tol:
            rgb[iy, ix] = col
    if outline:
        a = alpha
        acc = np.zeros_like(rgb)
        cnt = np.zeros(a.shape, np.float32)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            m = _shift(a, dx, dy)
            acc += _shift(rgb * a[..., None], dx, dy)
            cnt += m
        ring = (cnt > 0) & ~a
        col = acc / np.maximum(cnt, 1)[..., None] * outline + np.array((6, 3, 8), np.float32)
        rgb[ring] = col[ring]
        if depth_alpha:
            near = depth.copy()
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nb = np.full((h, w), 1e6)
                ys0, ys1 = max(dy, 0), h + min(dy, 0)
                xs0, xs1 = max(dx, 0), w + min(dx, 0)
                nb[ys0:ys1, xs0:xs1] = depth[ys0 - dy:ys1 - dy, xs0 - dx:xs1 - dx]
                near = np.where(ring, np.minimum(near, nb), near)
            depth = near
        alpha = alpha | ring
    out = np.zeros((h, w, 4), np.uint8)
    out[..., :3] = np.clip(np.round(rgb), 0, 255)
    if depth_alpha:
        code = np.clip(np.round((depth - DEPTH_NEAR) * DEPTH_SCALE), 0, 254) + 1
        out[..., 3] = np.where(alpha, code, 0)
    else:
        out[..., 3] = alpha * 255
    return Image.fromarray(out)


def _shift(m, dx, dy):
    out = np.zeros_like(m)
    h, w = m.shape[:2]
    out[max(dy, 0):h + min(dy, 0), max(dx, 0):w + min(dx, 0)] = \
        m[max(-dy, 0):h + min(-dy, 0), max(-dx, 0):w + min(-dx, 0)]
    return out


def two_bone(a, t, l1, l2, pole):
    """Middle joint for a two-segment limb from a toward t, bending toward pole."""
    a, t, pole = (np.asarray(v, float) for v in (a, t, pole))
    d = t - a
    dist = np.linalg.norm(d)
    u = d / max(dist, 1e-9)
    dist = min(dist, l1 + l2 - 1e-3)
    x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    hgt = math.sqrt(max(l1 * l1 - x * x, 0))
    pd = pole - a  # bend direction, measured from the root joint
    pv = pd - (pd @ u) * u
    pv = pv / max(np.linalg.norm(pv), 1e-9)
    return a + u * x + pv * hgt, a + u * dist
