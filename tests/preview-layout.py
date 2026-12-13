from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import re

BASE = 'http://127.0.0.1:4175'
OUT = Path('.qa')
OUT.mkdir(exist_ok=True)

def login(page, role):
    page.goto(BASE + '/login')
    page.get_by_label('Email address').fill(f'{role}@preview.test')
    page.get_by_label('Password').fill('preview-garden')
    page.get_by_role('button', name='Enter our garden').click()
    expect(page.get_by_text(role.capitalize(), exact=True)).to_be_visible()

def screenshot(page, name):
    page.locator('.garden-canvas').wait_for()
    page.evaluate('document.fonts.ready')
    page.wait_for_timeout(900)
    page.screenshot(path=OUT / (name + '.png'), animations='disabled')

with sync_playwright() as p:
    browser = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    desktop = browser.new_page(viewport={'width': 1366, 'height': 900}, service_workers='block')
    login(desktop, 'labib')
    screenshot(desktop, 'desktop')
    desktop.get_by_role('button', name='Plant', exact=True).click()
    primary = desktop.get_by_role('button', name=re.compile('Plant this memory|Plant with love|Plant memory', re.I))
    if primary.count() != 1: primary = desktop.locator('dialog[open] .primary')
    expect(primary).to_be_visible()
    def ratio(button):
        return button.evaluate("""el=>{
          const css=getComputedStyle(el);
          const lum=c=>c.match(/[\x30-\x39.]+/g).slice(0,3).map(Number).map(x=>x/255)
            .map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
            .reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
          const f=lum(css.color),b=lum(css.backgroundColor);
          return (Math.max(f,b)+.05)/(Math.min(f,b)+.05);
        }""")
    normal = ratio(primary)
    assert normal >= 4.5, normal
    primary.focus()
    desktop.keyboard.press('Shift+Tab')
    desktop.keyboard.press('Tab')
    assert primary.evaluate("el => getComputedStyle(el).outlineStyle") != 'none'
    desktop.mouse.move(**{k: primary.bounding_box()[k]+10 for k in ('x','y')})
    desktop.mouse.down()
    assert ratio(primary) >= 4.5
    desktop.mouse.move(1, 1)
    desktop.mouse.up()
    screenshot(desktop, 'planting-dialog')
    print(f'PASS primary button contrast {normal:.2f}:1, keyboard focus and active state', flush=True)
    mobile_context = browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True,reduced_motion='reduce',service_workers='block')
    mobile = mobile_context.new_page()
    login(mobile, 'mehezad')
    screenshot(mobile, 'mobile')
    camera = mobile.locator('.garden-canvas')
    width = lambda: float(camera.get_attribute('viewBox').split()[2])
    for dims in [(390,844),(844,390),(320,680)]:
        mobile.set_viewport_size({'width':dims[0],'height':dims[1]})
        mobile.get_by_role('button',name='Reset view').tap()
        original = width()
        mobile.get_by_role('button',name='Zoom in').tap()
        mobile.wait_for_timeout(150)
        assert width() < original, (dims,original,width())
        mobile.get_by_role('button',name='Zoom out').tap()
        mobile.get_by_role('button',name='Reset view').tap()
        mobile.wait_for_timeout(150)
        assert abs(width()-original)<2, (dims,original,width())
    mobile.set_viewport_size({'width':390,'height':844})
    mobile.get_by_role('button',name='Reset view').tap()
    original=width()
    cdp=mobile_context.new_cdp_session(mobile)
    def fingers(a,b): return [{'x':a,'y':285,'id':1},{'x':b,'y':285,'id':2}]
    cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':fingers(125,250)})
    cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':fingers(82,298)})
    cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    mobile.wait_for_timeout(250)
    assert width() < original, (original,width())
    mobile.get_by_role('button',name='Reset view').tap()
    expect(mobile.get_by_role('button',name='Open bloom')).to_be_visible()
    print('PASS 320px and 390px portrait, landscape, CDP pinch and clear bloom interaction', flush=True)
    browser.close()
