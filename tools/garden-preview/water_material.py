"""Shared surface shading for ponds and basins."""
import numpy as np
import iso

WATER_COLORS = np.array([iso.hexrgb(c) for c in
                         ('#84aea0', '#6da398', '#5a958e', '#4b8487', '#3b7280', '#2d5e71', '#244d64')])


def paint_water(img, water, radius, grain, x, y):
    # Broken rows of light follow the surface. The shallow shelf lets the bed color through.
    depth = np.clip((1 - radius) * 1.24, 0, 1)
    swell = np.sin(y * .83 + np.sin(x * .126 + y * .17) * 1.36)
    clean = np.sin(x * .053 - y * .61) + np.sin(x * .19 + y * .24)
    light = (swell * .11 + clean * .026) * (1 - depth * .62)
    speck = (grain - .5) * .07
    tone = np.digitize(depth - light + speck, [.09, .20, .34, .51, .70, .88])
    img[water] = WATER_COLORS[tone[water]]
    glint = water & (swell > .77) & (clean > .75) & (grain > .41) & (depth > .12) & (depth < .77)
    img[glint] = img[glint] * .77 + np.array([150, 194, 176]) * .23


def paint_basin(pixels):
    r, g, b = pixels[:, :, :3].astype(float).transpose(2, 0, 1)
    water = (pixels[:, :, 3] > 0) & (g > r + 13) & (b > r + 9)
    if not water.any():
        return
    yy, xx = np.mgrid[:water.shape[0], :water.shape[1]]
    # Treat the upper and lower fountain bowls as separate shelves.
    splits = np.flatnonzero(~water.any(axis=1))
    for rows in np.split(np.arange(water.shape[0]), splits + 1):
        mask = water & np.isin(yy, rows)
        if not mask.any():
            continue
        cy, cx = np.nonzero(mask)
        rx, ry = max(1, np.ptp(cx) / 2 + .5), max(1, np.ptp(cy) / 2 + .5)
        depth = np.hypot((xx - (cx.max()+cx.min())/2) / rx, (yy - (cy.max()+cy.min())/2) / ry)
        img = pixels[:, :, :3].astype(float)
        paint_water(img, mask, depth, np.random.default_rng(45).random(xx.shape), xx, yy)
        edge = mask & (depth > .83) & (yy > (cy.max()+cy.min())/2)
        img[edge] = img[edge] * .75 + np.array([144, 187, 175]) * .25
        pixels[:, :, :3] = np.clip(np.rint(img), 0, 255).astype(np.uint8)
