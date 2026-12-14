#!/usr/bin/env python3
"""Pixel art for the garden corner preview (bench by the pond).

The corner is seen through the garden's own isometric camera (2:1 ground,
one unit of height = one pixel). The ground is painted per pixel from the
(u, v) it shows; the people, bench and lantern are small 3D models rendered
by iso.py into flat, palette-shaded pixel art; trees, bushes and reeds stay
hand-shaped 2D sprites. Everything is baked here, so the game only swaps frames.

Run: python tools/garden-preview/build-art.py
"""
import json
import math
import os

import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'src', 'garden-preview', 'art'))
sys.path.insert(0, HERE)
import iso  # noqa: E402


def hexrgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32)


def pal(base, hi, sh, deep):
    return {'base': hexrgb(base), 'hi': hexrgb(hi), 'sh': hexrgb(sh), 'deep': hexrgb(deep)}


# ---------------------------------------------------------------- rasterising

class Grid:
    """Pixel-centre sampling grid with an origin, y grows downward."""

    def __init__(self, w, h, ox, oy):
        self.w, self.h, self.ox, self.oy = w, h, ox, oy
        ys, xs = np.mgrid[0:h, 0:w]
        self.px = xs + 0.5 - ox
        self.py = ys + 0.5 - oy

    def capsule(self, a, b, ra, rb=None):
        rb = ra if rb is None else rb
        ax, ay = a
        bx, by = b
        dx, dy = bx - ax, by - ay
        l2 = dx * dx + dy * dy or 1e-9
        t = np.clip(((self.px - ax) * dx + (self.py - ay) * dy) / l2, 0, 1)
        cx, cy = ax + t * dx, ay + t * dy
        r = ra + (rb - ra) * t
        return (self.px - cx) ** 2 + (self.py - cy) ** 2 <= r * r

    def ellipse(self, c, rx, ry):
        return ((self.px - c[0]) / rx) ** 2 + ((self.py - c[1]) / ry) ** 2 <= 1

    def poly(self, pts):
        inside = np.zeros((self.h, self.w), bool)
        n = len(pts)
        for i in range(n):
            x1, y1 = pts[i]
            x2, y2 = pts[(i + 1) % n]
            cond = (y1 > self.py) != (y2 > self.py)
            xint = (x2 - x1) * (self.py - y1) / ((y2 - y1) or 1e-12) + x1
            inside ^= cond & (self.px < xint)
        return inside


def shift(m, dx, dy):
    """out[y, x] = m[y - dy, x - dx]; outside is False/0."""
    out = np.zeros_like(m)
    h, w = m.shape[:2]
    out[max(dy, 0):h + min(dy, 0), max(dx, 0):w + min(dx, 0)] = \
        m[max(-dy, 0):h + min(-dy, 0), max(-dx, 0):w + min(-dx, 0)]
    return out


def dilate4(m):
    return m | shift(m, 1, 0) | shift(m, -1, 0) | shift(m, 0, 1) | shift(m, 0, -1)


class Canvas:
    def __init__(self, grid):
        self.g = grid
        self.rgb = np.zeros((grid.h, grid.w, 3), np.float32)
        self.a = np.zeros((grid.h, grid.w), bool)
        self.mirror = False

    def paint(self, mask, p, far=False, contour=0.0, rim=True, hi_top_only=False):
        if not mask.any():
            return
        if contour:
            ring = dilate4(mask) & ~mask & self.a
            self.rgb[ring] *= (1 - contour)
        base, hi, sh = p['base'], p['hi'], p['sh']
        if far:
            hi, base, sh = p['base'], p['sh'], p['deep']
        col = np.empty((self.g.h, self.g.w, 3), np.float32)
        col[:] = base
        if rim:
            left_out = ~shift(mask, 1, 0)
            up_out = ~shift(mask, 0, 1)
            right_out = ~shift(mask, -1, 0)
            down_out = ~shift(mask, 0, -1)
            lit = up_out if hi_top_only else (up_out | left_out)
            dark = right_out | down_out
            col[lit & ~dark] = hi
            col[dark & ~lit] = sh
        self.rgb[mask] = col[mask]
        self.a |= mask

    def fill(self, mask, color):
        self.rgb[mask] = color
        self.a |= mask

    def dot(self, x, y, color):
        ix = int(math.floor(self.g.ox - x if self.mirror else x + self.g.ox))
        iy = int(math.floor(y + self.g.oy))
        if 0 <= ix < self.g.w and 0 <= iy < self.g.h:
            self.rgb[iy, ix] = color
            self.a[iy, ix] = True

    def get(self, x, y):
        ix, iy = int(math.floor(x + self.g.ox)), int(math.floor(y + self.g.oy))
        return self.rgb[iy, ix].copy()

    def outline(self, strength=0.36, tint=(6, 2, 10)):
        a = self.a
        acc = np.zeros_like(self.rgb)
        cnt = np.zeros(a.shape, np.float32)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            m = shift(a, dx, dy)
            acc += shift(self.rgb * a[..., None], dx, dy)
            cnt += m
        ring = (cnt > 0) & ~a
        col = acc / np.maximum(cnt, 1)[..., None] * strength + np.array(tint, np.float32)
        self.rgb[ring] = col[ring]
        self.a |= ring

    def image(self):
        out = np.zeros((self.g.h, self.g.w, 4), np.uint8)
        out[..., :3] = np.clip(np.round(self.rgb), 0, 255)
        out[..., 3] = self.a * 255
        return Image.fromarray(out)


def two_bone(s, t, l1, l2, bend):
    """Elbow for a two-segment limb from s to t; bend is +1/-1 for the side."""
    dx, dy = t[0] - s[0], t[1] - s[1]
    d = math.hypot(dx, dy)
    d = min(d, l1 + l2 - 1e-3)
    a = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
    h = math.sqrt(max(l1 * l1 - a * a, 0))
    ux, uy = dx / (math.hypot(dx, dy) or 1), dy / (math.hypot(dx, dy) or 1)
    mx, my = s[0] + ux * a, s[1] + uy * a
    return (mx - uy * h * bend, my + ux * h * bend)


# ------------------------------------------------------------------ noise

def vnoise(h, w, cell, seed):
    r = np.random.default_rng(seed)
    gh, gw = int(h / cell) + 3, int(w / cell) + 3
    grid = r.random((gh, gw))
    ys, xs = np.arange(h) / cell, np.arange(w) / cell
    y0, x0 = ys.astype(int), xs.astype(int)
    fy, fx = ys - y0, xs - x0
    fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
    a, b = grid[y0][:, x0], grid[y0][:, x0 + 1]
    c, d = grid[y0 + 1][:, x0], grid[y0 + 1][:, x0 + 1]
    top = a + (b - a) * fx[None, :]
    bot = c + (d - c) * fx[None, :]
    return top + (bot - top) * fy[:, None]


def fbm(h, w, cell, octaves, seed):
    tot, amp, norm = np.zeros((h, w)), 1.0, 0.0
    for o in range(octaves):
        tot += amp * vnoise(h, w, max(cell / 2 ** o, 1.5), seed + o * 17)
        norm += amp
        amp *= 0.5
    return tot / norm


# ------------------------------------------------------------------ scene
#
# The corner is laid out on the garden's isometric ground: world units (u, v)
# along the two ground axes, one unit = one pixel of height. World (0, 0) is
# the middle of the bench's feet line; the bench faces +u (south-east), the
# path runs off toward the viewer's lower right, the pond lies to the left.

W, H = 940, 640
OX, OY = 250, 330
KU, KV = 0.8165, 0.4082
POND = (-56.0, 36.0, 27.0)      # centre u, v and radius
TREE = (-36.0, -50.0)
TREE2 = (-150.0, -6.0)
import garden as G  # noqa: E402  the wider garden around the corner
LANTERN = G.LANTERNS[0]
BUSHES = ((-70, -40, 41), (40, 50, 42), (-20, 70, 43), (70, -60, 44), (-110, 70, 45), (120, 20, 46), (-130, -80, 47))
REEDS = ((-44, 62, 51), (-82, 26, 52), (-32, 14, 53))

GRASS = [hexrgb(c) for c in ('#3a5c35', '#4a6c3c', '#5a7d44', '#6b8d4b', '#809e56', '#97b064')]
DIRT = [hexrgb(c) for c in ('#5a4936', '#6c5640', '#7f6649', '#927654', '#a68a63')]
FLAG = [hexrgb(c) for c in ('#6f6656', '#857b68', '#9a8f79', '#ada28a', '#c0b69c')]
WATER = [hexrgb(c) for c in ('#2b4d5a', '#335b66', '#3d6a72', '#4b7b7d', '#5c8d88')]
STONE = [hexrgb(c) for c in ('#5e5d5a', '#787772', '#94928a', '#aeaba1')]
LEAF = [hexrgb(c) for c in ('#203a28', '#2c4b2f', '#3b5f36', '#4e753e', '#668d47', '#83a654', '#a2bd66')]
CHERRY = [hexrgb(c) for c in ('#4a2635', '#6e3249', '#94445f', '#b85f7a', '#d48299', '#eaa6b8', '#f8cbd6')]
PINE = [hexrgb(c) for c in ('#10231d', '#173126', '#1f3f2f', '#2a4f38', '#386245', '#4c7752', '#638d60')]
SOIL = [hexrgb(c) for c in ('#2e2219', '#3b2c20', '#4a3727', '#5a4430', '#6b5139')]
EDGE = [hexrgb(c) for c in ('#3b2a1c', '#5a3e2a', '#77553a', '#94704c')]
BARK = pal('#6b543f', '#86694d', '#4f3e30', '#3b2e24')


def scr(u, v):
    return OX + KU * (u - v), OY + KV * (u + v)


def light_world():
    Lw = -0.55 * iso.R + 0.72 * np.array([0, 0, 1.0]) - 0.42 * iso.D
    return Lw / np.linalg.norm(Lw)


def shadow_shift(h):
    """Ground offset (du, dv) of the shadow of a point h units up."""
    L = light_world()
    return -h * L[0] / L[2], -h * L[1] / L[2]


def shade_rgb(c, k):
    return c * np.array([0.70, 0.75, 0.86], np.float32) ** k + np.array([0, 1, 5], np.float32) * k


def hash2(a, b, seed=0):
    h = (a * 73856093) ^ (b * 19349663) ^ (seed * 83492791)
    h = (h ^ (h >> 13)) * 1274126177
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def sdf_shadow(model, u, v, origin, theta=0.0):
    """True where the ground point (u, v) is in the shadow of a model placed at origin, turned to theta."""
    L = light_world()
    a = math.radians(theta)
    f = np.array([math.cos(a), math.sin(a)])   # local y (forward) on the ground
    r = np.array([-math.sin(a), math.cos(a)])  # local x (right)
    du, dv = u - origin[0], v - origin[1]
    p = np.stack([du * r[0] + dv * r[1], du * f[0] + dv * f[1], np.zeros_like(u)], axis=1)
    Ll = np.array([L[0] * r[0] + L[1] * r[1], L[0] * f[0] + L[1] * f[1], L[2]])
    s = np.full(len(p), 0.2)
    hit = np.zeros(len(p), bool)
    alive = np.arange(len(p))
    for _ in range(48):
        if not len(alive):
            break
        d = model.sdf(p[alive] + s[alive, None] * Ll)
        b = d < 0.05
        hit[alive[b]] = True
        s[alive] += np.maximum(d, 0.1)
        alive = alive[~b & (s[alive] < 70)]
    return hit


def ground(occluders, trees):
    """occluders: (model, (u, v), theta, reach) casting sharp shadows; trees: (u, v, height, radius)."""
    rng = np.random.default_rng(11)
    ys, xs = np.mgrid[0:H, 0:W]
    a = (xs + 0.5 - OX) / KU
    b = (ys + 0.5 - OY) / KV
    U, V = (a + b) / 2, (b - a) / 2
    big = fbm(H, W, 64, 3, 1)
    small = fbm(H, W, 3.2, 2, 2)
    val = 0.55 * big + 0.45 * small
    q = np.digitize(val, np.quantile(val, [0.03, 0.24, 0.68, 0.95, 0.995]))
    img = np.zeros((H, W, 3), np.float32)
    for i, c in enumerate(GRASS):
        img[q == i] = c
    n = 9000
    bx, by = rng.integers(1, W - 1, n), rng.integers(2, H - 1, n)
    for x, y in zip(bx, by):
        t = q[y, x]
        img[y, x] = GRASS[min(t + 2, 5)]
        img[y + 1, x] = GRASS[max(t - 1, 0)]
        if rng.random() < 0.35:
            img[y - 1, x + (1 if rng.random() < .5 else -1)] = GRASS[min(t + 1, 5)]
    # paving: a clearing in front of the bench and the path leading off to the south-east
    edge = (fbm(H, W, 5, 2, 5) - 0.5) * 2.4
    dv = np.maximum(np.abs(V) - 24, 0)
    du = np.maximum(np.maximum(-1 - U, U - 15), 0)
    d_clear = np.hypot(dv, du) - 6
    d_path = np.maximum(np.abs(V + 0.04 * U) - 12.5, 4 - U)

    def rect(u0, u1, v0, v1):
        cu, cv, hu, hv = (u0 + u1) / 2, (v0 + v1) / 2, (u1 - u0) / 2, (v1 - v0) / 2
        qu, qv = np.abs(U - cu) - hu, np.abs(V - cv) - hv
        return np.hypot(np.maximum(qu, 0), np.maximum(qv, 0)) + np.minimum(np.maximum(qu, qv), 0)
    bu0, bu1, bv0, bv1 = G.BEDS_IN
    d_ring = np.maximum(rect(bu0 - G.RING, bu1 + G.RING, bv0 - G.RING, bv1 + G.RING), -rect(bu0, bu1, bv0, bv1))
    d_link = np.maximum(np.abs(U - G.LINK[0]) - G.LINK[1], np.maximum(V - 0, bv1 - V))
    fu, fv, fr = G.FOUNTAIN
    d_plaza = np.minimum(np.hypot(U - fu, V - fv) - fr,
                         np.maximum(np.abs(V - fv) - 12, np.maximum(bu1 - U, U - fu)))
    door_v = G.COTTAGE[1] + 37
    d_home = np.maximum(np.abs(U - G.COTTAGE_DOOR_U) - 11, np.maximum(V - bv0, door_v - V))
    dist = np.minimum.reduce([d_clear, d_path, d_ring, d_link, d_plaza, d_home]) + edge
    paved = dist < 0
    cell = 6.2
    gu, gv = U / cell, V / cell
    best = np.full(U.shape, 1e9)
    second = np.full(U.shape, 1e9)
    ident = np.zeros(U.shape)
    for ou in (-1, 0, 1):
        for ov in (-1, 0, 1):
            cu = np.floor(gu).astype(np.int64) + ou
            cv = np.floor(gv).astype(np.int64) + ov
            su = (cu + 0.2 + 0.6 * hash2(cu, cv, 1)) * cell
            sv = (cv + 0.2 + 0.6 * hash2(cu, cv, 2)) * cell
            d = np.hypot(U - su, V - sv)
            closer = d < best
            second = np.where(closer, best, np.minimum(second, d))
            ident = np.where(closer, hash2(cu, cv, 3), ident)
            best = np.minimum(best, d)
    mortar = (second - best) < 1.25
    speck = fbm(H, W, 1.6, 1, 7)
    tone = np.clip((ident * 3).astype(int) + 1 + (speck > 0.68) - (speck < 0.3), 0, 4)
    stone = paved & ~mortar
    # light on the upper-left edge of each stone, shade on the lower-right
    up_l = shift(mortar, 0, 1) | shift(mortar, 1, 0)
    dn_r = shift(mortar, 0, -1) | shift(mortar, -1, 0)
    tone = np.where(stone & up_l & ~dn_r, np.minimum(tone + 1, 4), tone)
    tone = np.where(stone & dn_r & ~up_l, np.maximum(tone - 1, 0), tone)
    for i in range(5):
        img[stone & (tone == i)] = FLAG[i]
    joint = paved & mortar
    img[joint] = DIRT[1]
    img[joint & (speck > 0.6)] = GRASS[1]
    rim = paved & (dist > -1.0)
    img[rim & mortar] = GRASS[2]
    # grass spilling over the edge of the paving
    spill = ~paved & (dist < 1.2) & (rng.random((H, W)) < 0.35)
    img[spill] = GRASS[3]
    # flower beds: furrowed soil inside a low timber edging
    beds = np.zeros((H, W), bool)
    for (b0, c0) in G.BEDS:
        inside = (U >= b0) & (U < b0 + G.BED) & (V >= c0) & (V < c0 + G.BED)
        beds |= inside
        rim_w = 2.6
        core = (U >= b0 + rim_w) & (U < b0 + G.BED - rim_w) & (V >= c0 + rim_w) & (V < c0 + G.BED - rim_w)
        furrow = np.mod(V - c0, 5.0) < 1.6
        clod = (speck > 0.62).astype(int) - (speck < 0.32)
        t = np.clip(2 + clod - furrow * 1, 0, 4)
        for i in range(5):
            img[core & (t == i)] = SOIL[i]
        edge_m = inside & ~core
        far_side = (U < b0 + rim_w) | (V < c0 + rim_w)       # the sides facing the light
        img[edge_m] = EDGE[1]
        img[edge_m & far_side] = EDGE[3]
        img[edge_m & ~far_side & ((U > b0 + G.BED - 1.0) | (V > c0 + G.BED - 1.0))] = EDGE[0]
        joint = edge_m & (np.mod(U + V, 13.0) < 0.9)
        img[joint] = EDGE[0]
    # pond
    pu, pv, pr = POND
    ang = np.arctan2(V - pv, U - pu)
    wob = 1 + 0.09 * np.sin(3 * ang + 1.3) + 0.05 * np.sin(5 * ang + 0.4) + 0.03 * np.sin(9 * ang)
    r = np.hypot(U - pu, V - pv) / (pr * wob)
    water = r < 1.0
    bank = (r < 1.0 + 3.0 / pr) & ~water
    toward = (U - pu) + (V - pv)  # positive on the near (lower) side
    img[bank] = hexrgb('#4d4033')
    img[bank & (toward < 0)] = hexrgb('#5a4a3a')
    depth = np.clip((1 - r) * pr, 0, None)
    wq = np.digitize(depth + (fbm(H, W, 9, 2, 8) - 0.5) * 3, [2.5, 6, 11, 18])
    for i in range(5):
        img[water & (wq == i)] = WATER[4 - i]
    north = water & (r > 1 - 5.0 / pr) & (toward < -pr * 0.25)
    img[north] = shade_rgb(img[north], 1)
    near = water & (r > 1 - 1.8 / pr) & (toward > pr * 0.45)
    img[near] = WATER[4] * 1.06
    for k in range(54):
        t = rng.random() * 2 * math.pi
        w8 = 1 + 0.09 * math.sin(3 * t + 1.3) + 0.05 * math.sin(5 * t + 0.4) + 0.03 * math.sin(9 * t)
        rr = pr * w8 * (1.0 + (1.5 + rng.random() * 1.6) / pr)
        sx, sy = scr(pu + math.cos(t) * rr, pv + math.sin(t) * rr)
        sx, sy = int(sx), int(sy)
        sw_, sh_ = int(rng.integers(2, 5)), int(rng.integers(2, 3))
        for yy in range(sy, sy + sh_):
            for xx in range(sx, sx + sw_):
                img[yy, xx] = STONE[3 if (xx == sx and yy == sy) else 2 if yy == sy else 1]
        img[sy + sh_, sx:sx + sw_] = STONE[0] * 0.8
    for k in range(30):
        x, y = scr(pu + (rng.random() - .5) * pr * 1.3, pv + (rng.random() - .5) * pr * 1.3)
        x, y = int(x), int(y)
        if water[y, x] and water[y, x + 4] and r[y, x] < .85:
            L = int(rng.integers(2, 6))
            img[y, x:x + L] = img[y, x:x + L] * 0.6 + WATER[4] * 0.6
    for (lu, lv, lr, flower) in ((-62, 30, 3.6, True), (-48, 46, 3.0, False), (-66, 44, 2.6, False), (-52, 24, 2.4, False)):
        lx, ly = scr(lu, lv)
        lx, ly = int(lx), int(ly)
        pad = ((xs - lx) / lr) ** 2 + ((ys - ly) / (lr * 0.55)) ** 2 <= 1
        pad &= ~((xs > lx) & (np.abs(ys - ly) < 0.7) & (xs < lx + lr))
        img[pad] = hexrgb('#4f7a3c')
        img[pad & ~shift(pad, 0, 1)] = hexrgb('#6f9a4c')
        img[pad & ~shift(pad, 0, -1)] = hexrgb('#365a2e')
        under = shift(pad, 0, 1) & ~pad & water
        img[under] = shade_rgb(img[under], 1)
        if flower:
            img[ly - 2, lx - 1:lx + 2] = hexrgb('#f0c8d4')
            img[ly - 1, lx - 1:lx + 2] = hexrgb('#d896ab')
            img[ly - 2, lx] = hexrgb('#f6e08a')
    # flowers in the grass
    for (fu, fv, fr, cols, count) in ((40, 36, 18, ('#f1efe4', '#c9a6dc', '#f2d36b'), 70),
                                      (30, -40, 16, ('#f1efe4', '#e9a0b4'), 50),
                                      (-60, -20, 16, ('#f2d36b', '#f1efe4'), 34),
                                      (90, 30, 20, ('#c9a6dc', '#f1efe4'), 50),
                                      (-10, 64, 18, ('#f1efe4', '#f2d36b'), 50),
                                      (80, -46, 18, ('#e9a0b4', '#f1efe4'), 44),
                                      (-100, 30, 16, ('#f1efe4',), 30),
                                      (240, -40, 22, ('#f2d36b', '#f1efe4', '#c9a6dc'), 70),
                                      (60, -310, 18, ('#e9a0b4', '#f1efe4'), 44),
                                      (410, -270, 22, ('#c9a6dc', '#f1efe4'), 54),
                                      (-60, -250, 20, ('#f1efe4', '#f2d36b'), 44),
                                      (330, 30, 22, ('#e9a0b4', '#f1efe4', '#f2d36b'), 60)) + G.MEADOWS:
        for k in range(count):
            t, d = rng.random() * 2 * math.pi, math.sqrt(rng.random()) * fr
            x, y = scr(fu + math.cos(t) * d, fv + math.sin(t) * d)
            x, y = int(x), int(y)
            if 1 <= x < W - 1 and 2 <= y < H - 1 and not paved[y, x] and not water[y, x] and not bank[y, x] and not beds[y, x]:
                col = hexrgb(cols[k % len(cols)])
                img[y + 1, x] = GRASS[0]
                img[y, x] = col
                if rng.random() < .5:
                    img[y, x + 1] = col * 0.82
    # cast shadows: trees from their canopy, everything else from its shape
    sh_n = fbm(H, W, 5, 2, 9) - 0.5
    tree_sh = np.zeros((H, W), bool)
    for (tu, tv, height, rad) in trees:
        du_, dv_ = shadow_shift(height)
        tree_sh |= (np.hypot(U - (tu + du_), V - (tv + dv_)) / rad + sh_n * 0.35) < 1
        for k in np.linspace(0, 1, 12):  # trunk
            du_, dv_ = shadow_shift(height * 0.65 * k)
            tree_sh |= np.hypot(U - (tu + du_), V - (tv + dv_)) < 2.2 * rad / 25
    obj_sh = np.zeros((H, W), bool)
    for (model, (ou, ov), theta, reach) in occluders:
        near = (np.abs(U - ou) < reach) & (np.abs(V - ov + reach * 0.45) < reach)  # shadows fall toward -v
        idx = np.nonzero(near.ravel())[0]
        obj_sh.ravel()[idx] |= sdf_shadow(model, U.ravel()[idx], V.ravel()[idx], (ou, ov), theta)
    shadow = (tree_sh | obj_sh) & ~water
    img[shadow] = shade_rgb(img[shadow], 1)
    img[tree_sh & water] = shade_rgb(img[tree_sh & water], 0.6)
    return Image.fromarray(np.clip(np.round(img), 0, 255).astype(np.uint8))

def foliage(w, h, blobs, seed, light=(-0.62, -0.78), leaf=None):
    """Leaf mass made of blobs. Returns rgb, alpha and the blob index per pixel."""
    LEAF = leaf or globals()['LEAF']
    rng = np.random.default_rng(seed)
    ys, xs = np.mgrid[0:h, 0:w]
    rgb = np.zeros((h, w, 3), np.float32)
    alpha = np.zeros((h, w), bool)
    owner = -np.ones((h, w), int)
    tex = fbm(h, w, 2.2, 2, seed) - 0.5
    clump = fbm(h, w, 5, 2, seed + 3) - 0.5
    order = sorted(range(len(blobs)), key=lambda i: blobs[i][1] + blobs[i][2] * 0.3)
    cy_all = np.mean([b[1] for b in blobs])
    for i in order:
        bx, by, br = blobs[i]
        ang = np.arctan2(ys - by, xs - bx)
        edge = br * (1 + 0.13 * np.sin(5 * ang + i) + 0.09 * np.sin(9 * ang + 2 * i)) + tex * 2.6
        d = np.hypot(xs - bx, ys - by)
        m = d < edge
        # contact shadow on what is already there, just below this blob
        below = shift(m, 0, 1) | shift(m, 0, 2)
        cs = below & ~m & alpha
        rgb[cs] = shade_rgb(rgb[cs], 0.8)
        nx, ny = (xs - bx) / br, (ys - by) / br
        lam = -(nx * light[0] + ny * light[1])  # 1 = facing the light
        lam = lam * 0.55 + (cy_all - by) / 80.0 + clump * 1.1 + tex * 0.6 - (d / br) * 0.25 + 0.35
        tone = np.digitize(lam, [-0.35, -0.05, 0.22, 0.48, 0.74, 1.02])
        for t in range(7):
            sel = m & (tone == t)
            rgb[sel] = LEAF[t]
        alpha |= m
        owner[m] = i
    # stray leaves around the silhouette
    rim = dilate4(alpha) & ~alpha
    pick = rim & (rng.random((h, w)) < 0.22)
    rgb[pick] = LEAF[2]
    alpha |= pick
    # dark outline below and on the right
    out = dilate4(alpha) & ~alpha
    acc = np.zeros_like(rgb)
    cnt = np.zeros((h, w), np.float32)
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        acc += shift(rgb * alpha[..., None], dx, dy)
        cnt += shift(alpha, dx, dy)
    col = acc / np.maximum(cnt, 1)[..., None] * 0.62
    lower = out & ((ys > np.mean([b[1] for b in blobs])) | (xs > np.mean([b[0] for b in blobs])))
    rgb[lower] = col[lower]
    alpha |= lower
    o2 = owner.copy()
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        nb = shift(owner + 1, dx, dy) - 1
        fill = (o2 < 0) & alpha & (nb >= 0)
        o2[fill] = nb[fill]
    return rgb, alpha, o2


def tree_sprites(scale, seed, groups_out, name, leaf=None):
    """Trunk + static canopy base + sway groups. Coordinates relative to the trunk base."""
    rng = np.random.default_rng(seed)
    tw, th = int(110 * scale), int(118 * scale)
    ox, oy = tw // 2, th - 6
    g = Grid(tw, th, ox, oy)
    c = Canvas(g)
    s = scale
    fork = -30 * s
    trunk = g.poly([(-5.5 * s, 2), (-3.4 * s, -2), (-2.6 * s, fork), (2.4 * s, fork), (3.2 * s, -2), (5.8 * s, 2), (0, 3)])
    c.paint(trunk, BARK, contour=0)
    for (a, b, r0, r1) in (((0, fork), (-14 * s, -52 * s), 2.3 * s, 1.2 * s), ((0, fork), (12 * s, -56 * s), 2.2 * s, 1.1 * s),
                           ((0, fork + 4), (2 * s, -66 * s), 2.0 * s, 1.0 * s), ((-6 * s, -42 * s), (-24 * s, -50 * s), 1.2 * s, 0.8 * s),
                           ((6 * s, -44 * s), (22 * s, -48 * s), 1.2 * s, 0.8 * s)):
        c.paint(g.capsule(a, b, r0, r1), BARK)
    # bark texture: vertical fissures
    for k in range(int(14 * s)):
        x = rng.uniform(-3.0 * s, 3.0 * s)
        y0 = rng.uniform(fork, -2)
        for j in range(int(rng.integers(2, 5))):
            c.dot(x, y0 + j, BARK['deep'] if x > -1 else BARK['sh'])
    roots = g.capsule((-6 * s, 1.5), (-9 * s, 2.5), 1.2) | g.capsule((6 * s, 1.5), (9.5 * s, 2.8), 1.2)
    c.paint(roots, BARK)
    c.outline(0.45)
    trunk_img = c.image()
    # canopy
    cw, chh = int(104 * s), int(84 * s)
    cox, coy = cw // 2, int(chh * 0.86)  # canopy origin = trunk base offset so canopy sits over the fork
    ccy = -int(58 * s)  # canopy centre relative to trunk base
    blobs = []
    for k in range(int(26 * s * s) + 6):
        a = rng.random() * 2 * math.pi
        d = math.sqrt(rng.random())
        bx = cw / 2 + math.cos(a) * d * cw * 0.33
        by = chh / 2 + math.sin(a) * d * chh * 0.31
        blobs.append((bx, by, rng.uniform(8, 12) * s))
    LEAF = leaf or globals()['LEAF']
    rgb, alpha, owner = foliage(cw, chh, blobs, seed + 1, leaf=LEAF)
    ys, xs = np.mgrid[0:chh, 0:cw]
    # holes showing branches
    for k in range(4):
        hx, hy = rng.uniform(cw * .3, cw * .7), rng.uniform(chh * .45, chh * .75)
        hole = (np.hypot(xs - hx, (ys - hy) * 1.4) < 2.2 * s)
        rgb[hole] = LEAF[0]
    # groups by angle from canopy centre
    ang = np.arctan2(ys - chh * 0.5, xs - cw * 0.5)
    dist = np.hypot((xs - cw * 0.5) / (cw * .5), (ys - chh * .5) / (chh * .5))
    sector = ((ang + math.pi) / (2 * math.pi) * 5).astype(int) % 5
    grp = np.where(dist < 0.34, 5, sector)
    base = np.zeros((chh, cw, 4), np.uint8)
    base[..., :3] = np.clip(shade_rgb(rgb, 0.35), 0, 255)
    base[..., 3] = alpha * 255
    imgs = {'base': Image.fromarray(base)}
    for gi in range(6):
        m = alpha & (grp == gi)
        layer = np.zeros((chh, cw, 4), np.uint8)
        layer[..., :3] = np.clip(rgb, 0, 255)
        layer[..., 3] = m * 255
        imgs[f'g{gi}'] = Image.fromarray(layer)
    canopy_origin = (cox, coy)
    # canopy origin maps to trunk base + (0, ccy + chh*0.36)
    offset = (0, ccy + int(chh * 0.36))
    groups_out[name] = dict(origin=canopy_origin, offset=offset, groups=[
        dict(frame=f'{name}-g{i}', amp=a, phase=p) for i, (a, p) in
        enumerate(((1.1, 0.0), (1.3, 0.7), (1.0, 1.5), (0.8, 2.2), (0.9, 2.9), (0.6, 0.4)))])
    return trunk_img, (ox, oy), imgs


def bush(seed, w=34, h=24):
    rng = np.random.default_rng(seed)
    blobs = [(w * .3, h * .55, 7), (w * .55, h * .45, 8), (w * .72, h * .6, 6.5), (w * .45, h * .66, 6.5)]
    rgb, alpha, owner = foliage(w, h, blobs, seed)
    img = np.zeros((h, w, 4), np.uint8)
    img[..., :3] = np.clip(rgb, 0, 255)
    img[..., 3] = alpha * 255
    return Image.fromarray(img)


def pine(seed, scale=1.0):
    """A conifer: a short trunk under tiers of dark needles. Returns image and anchor (trunk base)."""
    rng = np.random.default_rng(seed)
    s = scale
    w, h = int(64 * s), int(118 * s)
    ox, oy = w // 2, h - 4
    g = Grid(w, h, ox, oy)
    c = Canvas(g)
    c.paint(g.poly([(-3.2 * s, 2), (-2.2 * s, -24 * s), (2.2 * s, -24 * s), (3.4 * s, 2)]), BARK, contour=0)
    c.outline(0.45)
    trunk = c.image()
    blobs = []
    tiers = 7
    for t in range(tiers):
        k = t / (tiers - 1)
        y = h - 22 * s - k * (h - 34 * s)
        half = (27 - 22 * k) * s
        n = max(2, int(half / 5))
        for i in range(n):
            x = ox - half + (i + 0.5) * (2 * half / n) + rng.uniform(-1.5, 1.5)
            blobs.append((x, y + rng.uniform(-2, 2) + abs(x - ox) * 0.25, (7.5 - 4 * k) * s + rng.uniform(0, 1.5)))
    blobs.append((ox, 9 * s, 4 * s))
    rgb, alpha, _ = foliage(w, h, blobs, seed + 1, leaf=PINE)
    out = np.array(trunk.resize((w, h)) if trunk.size != (w, h) else trunk)
    layer = np.zeros((h, w, 4), np.uint8)
    layer[..., :3] = np.clip(rgb, 0, 255)
    layer[..., 3] = alpha * 255
    img = Image.fromarray(out)
    img.alpha_composite(Image.fromarray(layer))
    return img, (ox, oy)


WOOD = iso.tones('#4a2f1f', '#6a442e', '#8a5c3d', '#a9784f')
IRON = iso.tones('#121214', '#1e1e22', '#303036', '#4a4a52')
GLASS = iso.tones('#bdb38f', '#d2c8a2', '#e6ddb7', '#f4edcf')


def bench_model():
    m = iso.Model()
    for yc in (-14.75, -11.9, -9.05, -6.2):  # seat slats
        m.add(iso.box((0, yc, 14.4), (27.5, 1.2, 0.6), r=0.3), 'wood')
    for zc in (19.6, 23.2, 26.8):  # backrest, leaning back a little
        m.add(iso.box((0, -16.7 - (zc - 15) * 0.09, zc), (27.5, 0.45, 1.3), r=0.3), 'wood')
    cap = iso.capsule
    for s in (-1, 1):
        x = s * 25.5
        m.add(cap((x, -5.9, 0), (x, -5.9, 13.8), 0.6), 'iron')
        m.add(cap((x, -15.6, 0), (x, -16.0, 13.8), 0.6), 'iron')
        m.add(cap((x, -16.1, 13.8), (x, -18.1, 30.0), 0.6), 'iron')
        m.add(cap((x, -5.9, 13.6), (x, -16.0, 13.6), 0.5), 'iron')
        ax_ = x + s * 1.5
        m.add(cap((ax_, -17.2, 21.0), (ax_, -5.4, 21.0), 0.6), 'iron')
        m.add(cap((ax_, -5.4, 21.0), (ax_, -5.9, 14.0), 0.55), 'iron')
    return m


def lantern_model():
    m = iso.Model()
    m.add(iso.box((0, 0, 0.9), (2.2, 2.2, 0.9), r=0.4), 'iron')
    m.add(iso.cylinder_z((0, 0), 0.75, 0, 30.6), 'iron')
    m.add(iso.box((0, 0, 30.7), (2.5, 2.5, 0.35), r=0.15), 'iron')
    m.add(iso.box((0, 0, 33.6), (1.85, 1.85, 2.6)), 'glass')
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.add(iso.capsule((sx * 1.95, sy * 1.95, 30.9), (sx * 1.95, sy * 1.95, 36.3), 0.35), 'iron')
    m.add(iso.box((0, 0, 36.6), (2.7, 2.7, 0.4), r=0.15), 'iron')
    m.add(iso.ellipsoid((0, 0, 37.2), (1.9, 1.9, 1.3)), 'iron')
    m.add(iso.sphere((0, 0, 38.9), 0.55), 'iron')
    return m


def render_prop(model, pals):
    img = iso.render(model, 120, 110, 60, 84, 0.0, pals, inner=0.8)
    a = np.array(img)[..., 3]
    ys, xs = np.nonzero(a)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    return img.crop((x0, y0, x1, y1)), (60 - x0, 84 - y0)

def reeds(seed, n=9, w=22, h=26):
    rng = np.random.default_rng(seed)
    g = Grid(w, h, w // 2, h - 1)
    c = Canvas(g)
    stem = pal('#5c7a3c', '#7a9a4c', '#46602f', '#354a25')
    head = pal('#6b4a32', '#86603f', '#523826', '#3e2a1c')
    for k in range(n):
        x0 = rng.uniform(-w * .32, w * .32)
        tall = rng.uniform(13, h - 3)
        lean = rng.uniform(-2.5, 2.5)
        c.paint(g.capsule((x0, 0), (x0 + lean, -tall), 0.55), stem, far=k % 2 == 0)
        if k % 3 == 0:
            c.paint(g.capsule((x0 + lean * 0.9, -tall + 1.5), (x0 + lean * 0.8, -tall + 5.5), 1.1), head)
    for k in range(6):  # broad leaves
        x0 = rng.uniform(-w * .3, w * .3)
        c.paint(g.capsule((x0, 0), (x0 + rng.uniform(-6, 6), -rng.uniform(6, 12)), 0.6), stem)
    c.outline(0.45)
    return c.image(), (w // 2, h - 1)


def glow(rx, ry, rings, color):
    w, h = int(rx * 2 + 2), int(ry * 2 + 2)
    ys, xs = np.mgrid[0:h, 0:w]
    d = np.hypot((xs + .5 - w / 2) / rx, (ys + .5 - h / 2) / ry)
    a = np.zeros((h, w), np.float32)
    bayer = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16.0
    thr = bayer[ys % 4, xs % 4]
    for i, (r, al) in enumerate(rings):
        nxt = rings[i + 1][1] if i + 1 < len(rings) else 0
        band = d < r
        a = np.where(band & (a == 0), al, a)
        # ordered dither across each ring edge
        edge = (d >= r) & (d < r + 0.08) & (thr < 0.5) & (a == 0)
        a = np.where(edge, al, a)
    img = np.zeros((h, w, 4), np.uint8)
    img[..., :3] = color
    img[..., 3] = np.clip(a * 255, 0, 255)
    return Image.fromarray(img)


def small_sprites():
    out = {}
    # character shadow
    g = Grid(18, 6, 9, 3)
    m = g.ellipse((0, 0), 7.5, 2.4)
    img = np.zeros((6, 18, 4), np.uint8)
    img[..., :3] = (18, 28, 22)
    img[..., 3] = m * 90
    out['shadow'] = (Image.fromarray(img), (9, 3))
    out['lamp-pool'] = (glow(46, 22, [(0.3, .30), (0.55, .19), (0.78, .10), (1.0, .045)], (255, 186, 104)), (47, 23))
    out['lamp-halo'] = (glow(9, 9, [(0.35, .9), (0.6, .45), (1.0, .16)], (255, 214, 140)), (10, 10))
    out['window-glow'] = (glow(15, 10, [(0.45, .30), (0.75, .16), (1.0, .07)], (255, 196, 112)), (16, 11))
    out['firefly'] = (glow(2.5, 2.5, [(0.45, 1.0), (1.0, .35)], (230, 250, 150)), (3, 3))
    # moon on the water: broken horizontal streaks
    mw, mh = 22, 9
    img = np.zeros((mh, mw, 4), np.uint8)
    for y, x0, L, al in ((0, 8, 6, 230), (2, 5, 11, 200), (4, 7, 8, 170), (6, 9, 5, 130), (8, 10, 3, 90)):
        img[y, x0:x0 + L] = (214, 226, 255, al)
    out['moon-glint'] = (Image.fromarray(img), (11, 4))
    img = np.zeros((1, 3, 4), np.uint8)
    img[0] = (236, 248, 246, 255)
    img[0, 2, 3] = 150
    out['sparkle'] = (Image.fromarray(img), (1, 0))
    # ripple frames
    for k in range(6):
        g = Grid(18, 8, 9, 4)
        r = 2.0 + k * 1.3
        ring = g.ellipse((0, 0), r, r * 0.42) & ~g.ellipse((0, 0), r - 1.0, max(r * 0.42 - 0.9, 0.3))
        img = np.zeros((8, 18, 4), np.uint8)
        img[..., :3] = (168, 206, 204)
        img[..., 3] = ring * int(200 * (1 - k / 6))
        out[f'ripple-{k}'] = (Image.fromarray(img), (9, 4))
    return out


def pack(items, width=512):
    """Shelf packer. items: name -> (image, anchor). Returns atlas image and Phaser JSON hash."""
    names = sorted(items, key=lambda n: -items[n][0].height)
    x = y = shelf = 0
    pos = {}
    for n in names:
        im = items[n][0]
        if x + im.width > width:
            x, y, shelf = 0, y + shelf + 1, 0
        pos[n] = (x, y)
        x += im.width + 1
        shelf = max(shelf, im.height)
    h = y + shelf
    h2 = 1
    while h2 < h:
        h2 *= 2
    atlas = Image.new('RGBA', (width, h2))
    frames = {}
    for n in names:
        im, (ax, ay) = items[n]
        px, py = pos[n]
        atlas.paste(im, (px, py))
        frames[n] = {'frame': {'x': px, 'y': py, 'w': im.width, 'h': im.height}, 'rotated': False, 'trimmed': False,
                     'spriteSourceSize': {'x': 0, 'y': 0, 'w': im.width, 'h': im.height},
                     'sourceSize': {'w': im.width, 'h': im.height},
                     'pivot': {'x': ax / im.width, 'y': ay / im.height}}
    return atlas, {'frames': frames, 'meta': {'image': 'props.png', 'size': {'w': width, 'h': h2}, 'scale': '1'}}


def bake_person(name):
    sys.path.insert(0, HERE)
    import people
    if name == 'couple':
        sheet, meta = people.bake_couple()
    else:
        sheet, meta = people.bake(people.LABIB if name == 'labib' else people.MEHEZAD)
    return name, sheet, meta


def render_big(model, pals, theta=0.0, w=260, h=250, ax=130, ay=180):
    """render_prop for the larger buildings; returns the cropped image and its ground anchor."""
    img = iso.render(model, w, h, ax, ay, theta, pals, inner=0.8)
    al = np.array(img)[..., 3]
    ys, xs = np.nonzero(al)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    return img.crop((x0, y0, x1, y1)), (ax - x0, ay - y0)


def main():
    from concurrent.futures import ProcessPoolExecutor
    os.makedirs(OUT, exist_ok=True)
    with ProcessPoolExecutor(3) as ex:
        jobs = [ex.submit(bake_person, n) for n in ('labib', 'mehezad', 'couple')]
        bench_m, lantern_m = bench_model(), lantern_model()
        cottage_m, fountain_m, sign_m = G.cottage_model(), G.fountain(), G.sign()
        fence_u, fence_v = G.fence(True), G.fence(False)
        occluders = [(bench_m, (0.0, 0.0), 0.0, 60), (cottage_m, G.COTTAGE, G.COTTAGE_THETA, 150),
                     (fountain_m, G.FOUNTAIN[:2], 0.0, 60), (sign_m, G.SIGN, G.SIGN_THETA, 70)]
        occluders += [(lantern_m, lp, 0.0, 45) for lp in G.LANTERNS]
        occluders += [(fence_u, fp, 0.0, 60) for fp in G.FENCE_U] + [(fence_v, fp, 0.0, 60) for fp in G.FENCE_V]
        trees = [(TREE[0], TREE[1], 52, 25), (TREE2[0], TREE2[1], 52 * 0.78, 25 * 0.78)]
        trees += [(cu, cv, 46, 22) for (cu, cv, _) in G.CHERRIES] + [(ou, ov, 52, 25) for (ou, ov, _) in G.OAKS]
        trees += [(pu, pv, 60, 13) for (pu, pv, _) in G.PINES]
        ground(occluders, trees).save(os.path.join(OUT, 'ground.png'), optimize=True)
        items, sway = {}, {}
        layout = {'world': {'w': W, 'h': H}, 'iso': {'ox': OX, 'oy': OY, 'ku': KU, 'kv': KV},
                  'props': [], 'sway': []}

        def place(frame, u, v, lift=0.0, **extra):
            x, y = scr(u, v)
            return {'frame': frame, 'x': round(x, 2), 'y': round(y, 2), 'depth': round(y + lift, 2), **extra}
        trees_spec = [('tree', TREE, 1.0, 21, None), ('tree2', TREE2, 0.78, 33, None)]
        trees_spec += [(f'cherry{i}', (cu, cv), 0.88, seed, CHERRY) for i, (cu, cv, seed) in enumerate(G.CHERRIES)]
        trees_spec += [(f'oak{i}', (ou, ov), 1.0, seed, None) for i, (ou, ov, seed) in enumerate(G.OAKS)]
        for name, (tu, tv), sc, seed, leaf in trees_spec:
            trunk, anchor, canopy = tree_sprites(sc, seed, sway, name, leaf=leaf)
            items[f'{name}-trunk'] = (trunk, anchor)
            info = sway[name]
            for k, im in canopy.items():
                items[f'{name}-{k}'] = (im, info['origin'])
            tx, ty = scr(tu, tv)
            layout['props'].append(place(f'{name}-trunk', tu, tv))
            cx, cy = tx + info['offset'][0], ty + info['offset'][1]
            layout['props'].append({'frame': f'{name}-base', 'x': cx, 'y': cy, 'depth': ty + 0.1})
            for gi in info['groups']:
                layout['sway'].append({'frame': gi['frame'], 'x': cx, 'y': cy, 'depth': ty + 0.2, 'amp': gi['amp'], 'phase': gi['phase']})
        for i, (pu, pv, seed) in enumerate(G.PINES):
            items[f'pine{i}'] = pine(seed, 1.0 if i % 2 == 0 else 0.86)
            layout['sway'].append(place(f'pine{i}', pu, pv, amp=0.35, phase=i * 1.7))
        items['bench'] = render_prop(bench_m, {'wood': WOOD, 'iron': IRON})
        layout['props'].append(place('bench', 0, 0, lift=-6))
        items['lantern'] = render_prop(lantern_m, {'iron': IRON, 'glass': GLASS})
        layout['lanterns'] = []
        for (lu, lv) in G.LANTERNS:
            lx, ly = scr(lu, lv)
            layout['lanterns'].append({'x': round(lx, 2), 'y': round(ly, 2), 'glass': -33.6})
            layout['props'].append(place('lantern', lu, lv))
        items['cottage'] = render_big(cottage_m, G.COTTAGE_PALS, G.COTTAGE_THETA)
        layout['props'].append(place('cottage', *G.COTTAGE))
        # the same cottage with lamplit windows; only the panes are kept, shown at night
        day_img, anchor = items['cottage']
        lit_img, _ = render_big(cottage_m, {**G.COTTAGE_PALS, 'window': G.WINDOW_LIT}, G.COTTAGE_THETA)
        d, l = np.array(day_img), np.array(lit_img)
        panes = np.zeros_like(l)
        diff = (np.abs(d[..., :3].astype(int) - l[..., :3]).sum(-1) > 0) & (l[..., 3] > 0)
        panes[diff] = l[diff]
        items['cottage-lit'] = (Image.fromarray(panes), anchor)
        lx_, ly_ = scr(*G.COTTAGE)
        layout['cottageLit'] = {'x': round(lx_, 2), 'y': round(ly_, 2)}
        cx, cy = scr(*G.COTTAGE)
        layout['windows'] = []
        for p in G.COTTAGE_WINDOWS:
            wx, wy = iso.project(p, G.COTTAGE_THETA)
            layout['windows'].append({'x': round(cx + wx, 2), 'y': round(cy + wy, 2)})
        items['fountain'] = render_big(fountain_m, G.FOUNTAIN_PALS, w=160, h=140, ax=80, ay=100)
        layout['props'].append(place('fountain', *G.FOUNTAIN[:2]))
        fx, fy = scr(*G.FOUNTAIN[:2])
        r_in = 12.2 * G.FOUNTAIN_SCALE
        layout['fountain'] = {'x': round(fx, 2), 'y': round(fy - 3.6 * G.FOUNTAIN_SCALE, 2),
                              'rx': round(r_in * KU * math.sqrt(2) * 0.8, 2), 'ry': round(r_in * KV * math.sqrt(2) * 0.8, 2),
                              'top': round(fy - 19 * G.FOUNTAIN_SCALE, 2)}
        sign_img, sign_anchor = render_big(sign_m, G.SIGN_PALS, G.SIGN_THETA, w=200, h=150, ax=100, ay=110)
        items['sign'] = (G.paint_sign(sign_img, sign_anchor), sign_anchor)
        layout['props'].append(place('sign', *G.SIGN))
        items['fence-u'] = render_big(fence_u, G.FENCE_PALS, w=140, h=100, ax=70, ay=70)
        items['fence-v'] = render_big(fence_v, G.FENCE_PALS, w=140, h=100, ax=70, ay=70)
        for fp in G.FENCE_U:
            layout['props'].append(place('fence-u', *fp))
        for fp in G.FENCE_V:
            layout['props'].append(place('fence-v', *fp))
        for i, ((b0, c0), kind) in enumerate(zip(G.BEDS, G.PLOTS)):
            if kind == 'soil':
                continue
            items[f'plot{i}'] = G.plot_sprite(kind, 300 + i)
            layout['props'].append(place(f'plot{i}', b0 + G.BED / 2, c0 + G.BED / 2, lift=8))
        for i, (bu, bv, seed) in enumerate(BUSHES + G.BUSHES_MORE):
            items[f'bush{i}'] = (bush(seed), (17, 21))
            layout['sway'].append(place(f'bush{i}', bu, bv, amp=0.6, phase=i * 0.9))
        for i, (hu, hv, seed, kind) in enumerate(G.HYDRANGEAS):
            items[f'hydrangea{i}'] = (G.blossom(bush(seed, 40, 28), seed, kind), (20, 25))
            layout['sway'].append(place(f'hydrangea{i}', hu, hv, amp=0.5, phase=i * 1.1 + 0.3))
        for i, (ru, rv, seed) in enumerate(REEDS):
            items[f'reeds{i}'] = reeds(seed)
            layout['sway'].append(place(f'reeds{i}', ru, rv, amp=0.8, phase=i * 1.3 + 0.5))
        for k, v in small_sprites().items():
            items[k] = v
        px, py = scr(POND[0], POND[1])
        layout['pond'] = {'x': round(px, 2), 'y': round(py, 2), 'rx': round(POND[2] * KU * math.sqrt(2) * 0.95, 2),
                          'ry': round(POND[2] * KV * math.sqrt(2) * 0.95, 2)}
        layout['bench'] = dict(zip(('x', 'y'), (round(c, 2) for c in scr(0, 0))))
        atlas, ajson = pack(items, width=1024)
        atlas.save(os.path.join(OUT, 'props.png'), optimize=True)
        with open(os.path.join(OUT, 'props.json'), 'w') as f:
            json.dump(ajson, f, separators=(',', ':'))
        people_meta = {}
        for j in jobs:
            name, sheet, meta = j.result()
            sheet.save(os.path.join(OUT, f'{name}.png'), optimize=True)
            people_meta[name] = meta
    import people
    layout['people'] = {'frame': {'w': people.FW, 'h': people.FH, 'ax': people.AX, 'ay': people.AY},
                        'gap': people.GAP, **people_meta}
    with open(os.path.join(OUT, 'layout.json'), 'w') as f:
        json.dump(layout, f, separators=(',', ':'))
    print('ok', atlas.size)


if __name__ == '__main__':
    main()
