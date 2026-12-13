import os
import re
import sys
from pathlib import Path
from playwright.sync_api import expect, sync_playwright


port = os.environ.get('LOVEGARDEN_PREVIEW_PORT', '4183')
base = f'http://127.0.0.1:{port}'
fixture = f'{base}/tests/fixtures/touches/index.html'
output = Path('.qa/touches')
output.mkdir(parents=True, exist_ok=True)


def open_scene(page, scene, phone=False, legacy=False):
    layout = 'phone' if phone else 'desktop'
    renderer = '&renderer=legacy' if legacy else ''
    page.bring_to_front()
    page.goto(f'{fixture}?scene={scene}&layout={layout}{renderer}')
    expect(page.locator('.garden-canvas')).to_be_visible()
    if not legacy:
        expect(page.locator('.fixture-stage canvas')).to_be_visible(timeout=10000)


def verify_shontu(page):
    open_scene(page, 'shontu', phone=True, legacy=True)
    button = page.get_by_role('button', name='Peek at sleeping Shontu')
    sheet = page.locator('image[href="/art/shontu.png"]')
    viewbox = lambda: sheet.locator('..').get_attribute('viewBox')
    expect(button).to_be_visible()
    normal = int(viewbox().split()[1]) // 56
    button.tap()
    page.wait_for_timeout(290)
    assert int(viewbox().split()[1]) // 56 >= 22, viewbox()
    page.wait_for_timeout(1370)
    assert int(viewbox().split()[1]) // 56 == normal, viewbox()
    print('PASS phone tap opens one eye and Shontu returns to sleep', flush=True)


def verify_dedication(page, phone):
    requests = []
    page.on('request', lambda request: requests.append(request))
    page.add_init_script('''
      window.previewPlayers = [];
      const Original = window.Audio;
      window.Audio = class extends Original {
        constructor(...args) { super(...args); this.plays = 0; window.previewPlayers.push(this); }
        play() { this.plays++; return super.play(); }
      };
    ''')
    open_scene(page, 'title', phone=phone, legacy=phone)
    if phone:
        page.evaluate('''() => {
          const stage=document.querySelector('.fixture-stage');
          window.previewPoses = new Set();
          new MutationObserver(() => {
            for(const actor of stage.querySelectorAll('[data-character][data-pose]')) window.previewPoses.add(actor.dataset.pose);
          }).observe(stage,{subtree:true,attributes:true,attributeFilter:['data-pose']});
        }''')
    page.get_by_role('button', name='Start sample dedication').click()
    title = page.locator('.toast[role="status"]').filter(has_text=re.compile('^Window at One$'))
    expect(title).to_be_visible(timeout=50000)
    button = page.get_by_role('button', name='Show the playing song title')
    expect(title).to_be_hidden(timeout=6500)
    expect(button).to_be_visible()
    read = '''() => {const player=window.previewPlayers.at(-1);
       return {time:player.currentTime,paused:player.paused,plays:player.plays,src:player.currentSrc};}'''
    start = page.evaluate(read)
    if phone:
        button.tap()
    else:
        button.click()
    expect(title).to_be_visible()
    page.wait_for_timeout(450)
    after = page.evaluate(read)
    assert not after['paused'] and after['src'] == start['src'] and after['plays'] == start['plays'], (start, after)
    assert after['time'] > start['time'] + .25, (start, after)
    grants = [req for req in requests if req.url.endswith('/authorize_dedication')]
    receipts = [req for req in requests if req.url.endswith('/dedication_receipt') and req.post_data_json.get('p_action') == 'confirm']
    assert len(grants) == len(receipts) == 1, (len(grants), len(receipts))
    if phone:
        assert {'shoe-tap','speaker-tilt'} <= set(page.evaluate('Array.from(window.previewPoses)'))
        print('PASS the playing dedication animates Labib’s shoe and Mehezad’s head tilt', flush=True)
    page.screenshot(path=output / ('phone-title.png' if phone else 'desktop.png'))
    print(f'PASS {"phone tap" if phone else "desktop click"} resurfaces the banner on the same playing audio and receipt', flush=True)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader'])
    desktop = browser.new_page(viewport={'width':1366,'height':900},service_workers='block',reduced_motion='no-preference')
    phone = browser.new_page(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True,service_workers='block',reduced_motion='no-preference')
    errors = []
    for page in [desktop, phone]:
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('lovegarden.camera-hint-dismissed','1')")
        page.add_init_script('''
          window.replay = {poses:new Set(), kitten:new Set(), firstSeated:null, scoot:false};
          new MutationObserver(records => {
            const replay=window.replay;
            for (const record of records) {
              if (record.attributeName === 'data-pose' && record.oldValue) replay.poses.add(record.oldValue);
            }
            const actors=[...document.querySelectorAll('[data-character][data-pose]')];
            for (const actor of actors) replay.poses.add(actor.dataset.pose);
            const kitten=document.querySelector('image[href="/art/kitten.png"]');
            if(kitten)replay.kitten.add(Number(kitten.parentElement.getAttribute('viewBox').split(' ')[1])/36);
            const seated=actors.filter(actor=>actor.dataset.pose==='sit');
            if(seated.length===1 && !replay.firstSeated){
              replay.firstSeated={who:seated[0].dataset.character,position:seated[0].getAttribute('transform')};
            }
            if(seated.length===2 && replay.firstSeated){
              const actor=seated.find(actor=>actor.dataset.character===replay.firstSeated.who);
              replay.scoot ||= actor?.getAttribute('transform')!==replay.firstSeated.position;
            }
          }).observe(document,{subtree:true,childList:true,attributes:true,attributeOldValue:true,
            attributeFilter:['data-pose','viewBox','transform']});''')

    if '--scenes-only' not in sys.argv:
        verify_dedication(desktop, False)
        verify_dedication(phone, True)

    if '--audio-only' not in sys.argv:
        verify_shontu(phone)
        open_scene(phone, 'shontu', phone=True)
        peek = phone.get_by_role('button', name='Peek at sleeping Shontu')
        expect(peek).to_be_visible(timeout=15000)
        peek.tap()
        phone.wait_for_timeout(350)
        phone.screenshot(path=output / 'phone.png')

        open_scene(desktop, 'wave', legacy=True)
        desktop.wait_for_function("window.replay.poses.has('passing-wave')", timeout=7500)
        expect(desktop.locator('[data-pose="passing-wave"]')).to_have_count(0, timeout=3500)
        open_scene(desktop, 'kitten', legacy=True)
        desktop.wait_for_function('[9,10,11].every(row=>window.replay.kitten.has(row))', timeout=9500)
        open_scene(desktop, 'umbrella', legacy=True)
        expect(desktop.locator('rect[fill="#f4b6cb"]')).to_have_count(2, timeout=7000)
        open_scene(desktop, 'bench', legacy=True)
        desktop.wait_for_function('window.replay.scoot', timeout=8500)
        print('PASS garden replays show the petal miss, wave, stitched heart and bench scoot', flush=True)

    assert not errors, errors
    browser.close()
