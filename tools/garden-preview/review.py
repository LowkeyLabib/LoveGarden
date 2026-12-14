"""Review captures for the garden preview.

Run with the preview server up (dev or `vite preview`):

    python tools/garden-preview/review.py http://127.0.0.1:5173/garden-preview.html .qa/garden-preview

It writes, for a desktop (1280x820) and a phone (375x812 @3x) viewport:

- scenery: the opening view and the beds, cottage, fountain and sign, by day; beds and cottage by
  night; and a zoomed-out night view
- story: one shot per stage of the visit, taken when Labib's animation reaches it (walking hand in
  hand, facing each other, sitting, the embrace, standing hand in hand, walking away)
- stats.json: frame-time stats from window.gardenPreview.stats() after the run

Needs Python playwright with Chromium (`python -m playwright install chromium`). .qa/ is ignored
by git. Compare the PNGs against the previous run by eye: the checks are visual.
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

URL, OUT = sys.argv[1], sys.argv[2]
SCENERY = {'beds': (520, 330), 'cottage': (640, 230), 'fountain': (680, 400), 'sign': (380, 280)}
# story stages, in order: (file name, substring of Labib's "action:anim" from stats())
STAGES = [('1-arrive', 'walk:walkhold-nw'), ('2-face', ':face'), ('3-sit', 'loop:sit-idle'),
          ('4-hug-in', 'play:hug-in'), ('5-hug', 'loop:hug'), ('6-stand-hold', ':stand-hold'),
          ('7-leave', 'walk:walkhold-se')]


def sep(url, q):
    return url + ('&' if '?' in url else '?') + q


def main():
    os.makedirs(OUT, exist_ok=True)
    report = {}
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--enable-gpu', '--ignore-gpu-blocklist'])
        for dev, (w, h, dpr) in {'desktop': (1280, 820, 1), 'phone': (375, 812, 3)}.items():
            ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=dpr,
                                is_mobile=w < 600, has_touch=w < 600)
            page = ctx.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.goto(sep(URL, 'hud=0'))
            page.wait_for_function('() => window.gardenPreview && window.gardenPreview.stats() '
                                   '&& window.gardenPreview.stats().frames > 30', timeout=60000)
            # the visit, from the opening view (the camera stays on the bench)
            for name, key in STAGES:
                page.wait_for_function(f'() => window.gardenPreview.stats().labib.includes({json.dumps(key)})',
                                       timeout=90000)
                page.wait_for_timeout(250)
                page.screenshot(path=os.path.join(OUT, f'{dev}-story-{name}.png'))
            # scenery by day
            for name, (x, y) in SCENERY.items():
                page.evaluate(f'() => window.gardenPreview.lookAt({x}, {y})')
                page.wait_for_timeout(300)
                page.screenshot(path=os.path.join(OUT, f'{dev}-day-{name}.png'))
            page.evaluate('() => window.gardenPreview.setNight(true, true)')
            for name in ('beds', 'cottage'):
                x, y = SCENERY[name]
                page.evaluate(f'() => window.gardenPreview.lookAt({x}, {y})')
                page.wait_for_timeout(600)
                page.screenshot(path=os.path.join(OUT, f'{dev}-night-{name}.png'))
            page.evaluate('() => window.gardenPreview.zoomBy(-5)')
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f'{dev}-night-wide.png'))
            report[dev] = {'stats': page.evaluate('() => window.gardenPreview.stats()'), 'errors': errors}
            ctx.close()
        b.close()
    with open(os.path.join(OUT, 'stats.json'), 'w') as f:
        json.dump(report, f, indent=2)
    bad = [d for d, r in report.items() if r['errors']]
    print('page errors in: ' + ', '.join(bad) if bad else 'review ok')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
