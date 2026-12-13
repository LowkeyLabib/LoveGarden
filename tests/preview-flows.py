from pathlib import Path
import os
import sys
from playwright.sync_api import sync_playwright, expect

BASE = 'http://127.0.0.1:4175'
OUT = Path('.qa')
OUT.mkdir(exist_ok=True)
PASSWORD = 'preview-garden'
PHOTO = '10000000-0000-0000-0000-000000000001/preview-bloom.png'
MP3 = Path('public/audio/soundtrack/window-at-one.mp3').resolve()

def login(page, name):
    page.goto(BASE + '/login')
    page.get_by_label('Email address').fill(f'{name}@preview.test')
    page.get_by_label('Password').fill(PASSWORD)
    page.get_by_role('button', name='Enter our garden').click()
    ready=page.locator('.mast-points') if name=='mehezad' else page.get_by_text('Labib', exact=True)
    expect(ready).to_be_visible(timeout=20000)

def headers(page):
    token = page.evaluate("""() => {
      const key=Object.keys(localStorage).find(key=>key.endsWith('-auth-token'));
      return JSON.parse(localStorage.getItem(key)).access_token;
    }""")
    return {'Authorization': 'Bearer ' + token}

def request(page, path, data=None, auth=True):
    options={'headers':headers(page) if auth else {}}
    if data is not None:
        return page.request.post(BASE + path, data=data, **options)
    return page.request.get(BASE + path, **options)

def close(page):
    page.keyboard.press('Escape')

def shop(page):
    page.get_by_role('button',name='Store',exact=True).click()
    page.get_by_role('tab',name='Fashion Boutique').click()
    expect(page.locator('.fashion-grid .fashion-card').first).to_be_visible()

def select_with_keyboard(page, selector, key='Space'):
    button=selector.get_by_role('button',name='Preview',exact=False)
    name=selector.get_by_role('heading',level=4).inner_text()
    button.focus()
    page.keyboard.press('Shift+Tab')
    page.keyboard.press('Tab')
    expect(button).to_be_focused()
    page.keyboard.press(key)
    expect(page.locator('.fashion-hero h3')).to_have_text(name)
    expect(button).to_have_attribute('aria-pressed','true')
    return name

def soundtrack_running(page):
    return page.evaluate("() => window.sources.some(source=>!source.stopped)")

def history(page):
    reply=request(page,'/rest/v1/rpc/boombox_history_page',{'p_before':None})
    assert reply.ok,reply.text()
    return reply.json()

def send_song(page,name,file=MP3):
    page.get_by_role('button',name='Boombox',exact=True).click()
    page.locator('input[type=file]').set_input_files(file)
    page.get_by_label('Song name').fill(name)
    page.locator('form').get_by_role('button',name='Leave a song').click()
    expect(page.get_by_role('dialog',name='A song for Mehezad')).to_have_count(0)
    expect(page.get_by_text('Your song is ready for Mehezad’s next sign-in.')).to_be_visible()

instrument = """window.previewAudio=[];
const NativeAudio=Audio;
window.Audio=new Proxy(NativeAudio,{construct(Native,args){const audio=Reflect.construct(Native,args);previewAudio.push(audio);return audio}});
window.sources=[];
const nativeSource=AudioContext.prototype.createBufferSource;
AudioContext.prototype.createBufferSource=function(){
 const source=nativeSource.call(this),start=source.start.bind(source),stop=source.stop.bind(source);
 source.start=(...args)=>{source.stopped=false;sources.push(source);return start(...args)};
 source.stop=(...args)=>{source.stopped=true;return stop(...args)};
 return source;
};
window.dedication=()=>previewAudio.find(a=>a.src.includes('/object/sign/dedications/')&&a.readyState>0);
"""
spotify = """window.onSpotifyIframeApiReady({createController(slot,options,created){
 const callbacks={},embed=document.createElement('iframe');embed.setAttribute('title','Spotify fixture');slot.replaceWith(embed);
 window.spotifyEvents={paused:0,url:options.url,emit(name,data){callbacks[name]?.({data})}};
 created({destroy(){embed.remove()}, addListener(name,listener){callbacks[name]=listener},
  pause(){spotifyEvents.paused++;spotifyEvents.emit('playback_update',{isPaused:true,position:600,duration:12000,isBuffering:false})}});
 callbacks.ready?.();
}});"""

def verify_garden(browser):
    guest=browser.new_page(viewport={'width':1280,'height':820},service_workers='block')
    guest.goto(BASE)
    shop(guest)
    select_with_keyboard(guest,guest.locator('.fashion-card').nth(1))
    guest.get_by_role('tab',name='Matching Collection').click()
    select_with_keyboard(guest,guest.locator('.fashion-card').nth(1),'Enter')
    assert request(guest,'/rest/v1/flower_content',auth=False).status==403
    assert request(guest,'/storage/v1/object/sign/memories/'+PHOTO,{'expiresIn':60},auth=False).status in (403,404)
    print('PASS guest restrictions and keyboard previews for solo and matching Fashion',flush=True)

    labib=browser.new_page(viewport={'width':1280,'height':820},service_workers='block')
    login(labib,'labib')
    shop(labib)
    select_with_keyboard(labib,labib.locator('.fashion-card').nth(1))
    labib.get_by_role('tab',name='Matching Collection').click()
    target=labib.locator('.fashion-card').first.get_by_role('heading',level=4).inner_text()
    assert request(labib,'/storage/v1/object/sign/memories/'+PHOTO,{'expiresIn':60}).ok
    assert request(labib,'/rest/v1/wallets').json()==[]
    assert request(labib,'/rest/v1/inventory').json()==[]

    mehezad=browser.new_page(viewport={'width':1280,'height':820},service_workers='block',reduced_motion='reduce')
    mehezad.add_init_script(instrument)
    mehezad.route('https://open.spotify.com/embed/iframe-api/v1',lambda route:route.fulfill(status=200,content_type='text/javascript',body=spotify))
    login(mehezad,'mehezad')
    second=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,service_workers='block')
    login(second,'mehezad')
    second.get_by_role('button',name='Collection',exact=True).click()
    second.get_by_role('button',name='Decorations',exact=True).click()

    private='/rest/v1/flower_content?seed_id=eq.20000000-0000-0000-0000-000000000001'
    assert request(mehezad,private).json()==[]
    assert request(mehezad,'/storage/v1/object/sign/memories/'+PHOTO,{'expiresIn':60}).status==404
    assert request(mehezad,'/storage/v1/object/authenticated/memories/'+PHOTO).status==404
    mehezad.get_by_role('button',name='Open bloom',exact=True).click()
    expect(mehezad.get_by_text('A tiny garden for two.',exact=True)).to_be_visible()
    expect(mehezad.get_by_role('img',name='A pixel kitten from the preview')).to_be_visible()
    assert len(request(mehezad,private).json())==1
    assert request(mehezad,'/storage/v1/object/sign/memories/'+PHOTO,{'expiresIn':60}).ok
    mehezad.wait_for_function('() => window.spotifyEvents && window.sources.some(s=>!s.stopped)')
    assert soundtrack_running(mehezad)
    mehezad.evaluate("spotifyEvents.emit('playback_started',{})")
    mehezad.wait_for_function('() => window.sources.every(s=>s.stopped)')
    mehezad.evaluate("spotifyEvents.emit('playback_update',{isPaused:true,isBuffering:false,position:500,duration:12000})")
    mehezad.wait_for_function('() => window.sources.some(s=>!s.stopped)')
    mehezad.evaluate("spotifyEvents.emit('playback_update',{isPaused:false,isBuffering:false,position:12000,duration:12000})")
    assert soundtrack_running(mehezad)
    mehezad.screenshot(path=OUT/'memory.png',animations='disabled')
    close(mehezad)
    assert soundtrack_running(mehezad)
    print('PASS photo download/signing gates and Spotify track event integration with a fixture controller',flush=True)

    mehezad.get_by_role('button',name='Store',exact=True).click()
    lantern=mehezad.locator('.store-card').filter(has_text='Fairy lantern')
    lantern.get_by_role('button',name='Make it ours').click()
    expect(second.locator('dialog[open]').get_by_text('Fairy lantern',exact=True)).to_be_visible(timeout=10000)
    expect(second.locator('.mast-points')).to_contain_text('1435')
    close(mehezad)
    shop(mehezad)
    mehezad.get_by_role('tab',name='Matching Collection').click()
    item=mehezad.locator('.fashion-card').filter(has=mehezad.get_by_role('heading',name=target,exact=True))
    item.get_by_role('button',name='Buy outfit').click()
    mehezad.locator('.fashion-confirm').get_by_role('button',name='Buy for',exact=False).click()
    expect(labib.locator('.fashion-card').filter(has=labib.get_by_role('heading',name=target,exact=True))).to_contain_text('Owned')
    expect(item).to_contain_text('Owned')
    close(mehezad)
    close(labib)
    print('PASS cross-session wallet, decorations and Fashion ownership in open panels',flush=True)
    for page in [guest,mehezad,second]:page.context.close()

    return labib

def verify_boombox(browser,labib):
    send_song(labib,'Preview dedication')
    assert history(labib)[0]['status']=='queued'
    contenders=[]
    confirmations=[]
    drop={'active':True}
    def delay_receipt(route):
        data=route.request.post_data_json
        if data.get('p_action')=='confirm':
            confirmations.append(data)
            if drop['active']:
                route.abort()
                return
        route.continue_()
    for _ in range(2):
        contender=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,reduced_motion='reduce',service_workers='block')
        contender.add_init_script(instrument)
        contender.route('**/rest/v1/rpc/dedication_receipt',delay_receipt)
        contender.route('https://open.spotify.com/embed/iframe-api/v1',lambda route:route.fulfill(status=200,content_type='text/javascript',body=spotify))
        contenders.append(contender)
    for contender in contenders:login(contender,'mehezad')
    winner=None
    for _ in range(30):
        active=[page for page in contenders if page.evaluate('() => dedication() && !dedication().paused')]
        if active:
            assert len(active)==1
            winner=active[0]
            break
        contenders[0].wait_for_timeout(300)
    assert winner is not None
    winner.wait_for_function('() => dedication().currentTime > 1')
    winner.get_by_role('button',name='Collection',exact=True).click()
    winner.get_by_role('button',name='Rose, with love',exact=False).click()
    winner.wait_for_function('() => window.spotifyEvents')
    winner.evaluate("spotifyEvents.emit('playback_started',{})")
    assert winner.evaluate('spotifyEvents.paused')>0
    expect(winner.get_by_text('Spotify is paused while the boombox plays.')).to_be_visible()
    close(winner)
    close(winner)
    original=winner.evaluate('() => dedication().currentTime')
    winner.evaluate('() => dedication().pause()')
    expect(winner.get_by_role('button',name='Resume')).to_be_visible()
    expect(winner.get_by_role('button',name='Dismiss')).to_be_visible()
    winner.screenshot(path=OUT/'boombox-resume.png',animations='disabled')
    assert history(labib)[0]['status']=='unconfirmed'
    winner.get_by_role('button',name='Resume').tap()
    winner.wait_for_function('t => !dedication().paused && dedication().currentTime >= t',arg=original-.1)
    drop['active']=False
    for _ in range(32):
        if history(labib)[0]['status']=='played':break
        winner.wait_for_timeout(300)
    assert history(labib)[0]['status']=='played'
    assert len(confirmations)>1 and all(r==confirmations[0] for r in confirmations)
    winner.evaluate('() => dedication().pause()')
    winner.get_by_role('button',name='Dismiss').tap()
    expect(winner.get_by_role('button',name='Resume')).to_have_count(0)
    winner.wait_for_function('() => window.sources.some(s=>!s.stopped)')
    losers=[page for page in contenders if page is not winner]
    assert all(page.evaluate('() => !dedication() || dedication().paused') for page in losers)
    print('PASS single automatic start, failed receipt, exact retry, pause, resume position and dismissal',flush=True)
    for page in contenders:page.context.close()
    verify_terminal_media(browser,labib)

def verify_terminal_media(browser,labib):
    short=os.environ.get('LOVEGARDEN_PREVIEW_SHORT_MP3')
    for terminal in ['ended','error']:
        send_song(labib,'Preview '+terminal,Path(short) if short and terminal=='ended' else MP3)
        player=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,reduced_motion='reduce',service_workers='block')
        player.add_init_script(instrument)
        grants=[]
        player.route('**/rest/v1/rpc/authorize_dedication',lambda route:grants.append(route))
        login(player,'mehezad')
        player.wait_for_function('() => window.sources.some(s=>!s.stopped)')
        for _ in range(40):
            if grants:break
            player.wait_for_timeout(100)
        assert grants, 'The dedication did not request authorization after seating'
        grants[0].continue_()
        player.wait_for_function('() => dedication() && !dedication().paused')
        player.wait_for_function('() => window.sources.length && window.sources.every(s=>s.stopped)')
        if terminal!='ended' or not short:
            player.evaluate('event => dedication().dispatchEvent(new Event(event))',terminal)
        player.wait_for_function('() => !dedication() && window.sources.some(s=>!s.stopped)')
        player.context.close()
    print('PASS soundtrack restored after media completion and unrecoverable error events',flush=True)

def verify_reconnect(browser):
    buy=browser.new_page(viewport={'width':1280,'height':820},service_workers='block')
    view=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,service_workers='block')
    login(buy,'mehezad')
    login(view,'mehezad')
    view.get_by_role('button',name='Collection',exact=True).click()
    view.get_by_role('button',name='Decorations',exact=True).click()
    view.context.set_offline(True)
    view.wait_for_function('() => !navigator.onLine')
    buy.get_by_role('button',name='Store',exact=True).click()
    bench=buy.locator('.store-card').filter(has_text='Garden bench')
    bench.get_by_role('button',name='Make it ours').click()
    expect(buy.get_by_text('Garden bench is yours.',exact=False)).to_be_visible()
    view.context.set_offline(False)
    expect(view.locator('dialog[open]').get_by_text('Garden bench',exact=True)).to_be_visible(timeout=12000)
    print('PASS an open Collection catches up after missing a purchase while offline',flush=True)

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        if '--reconnect-only' in sys.argv:
            verify_reconnect(browser)
            browser.close()
            sys.exit()
        if '--terminal-only' in sys.argv:
            labib=browser.new_page(viewport={'width':1280,'height':820},service_workers='block')
            login(labib,'labib')
            verify_terminal_media(browser,labib)
            browser.close()
            sys.exit()
        if '--boombox-only' in sys.argv:
            labib=browser.new_page(viewport={'width':1280,'height':820},service_workers='block')
            login(labib,'labib')
        else:
            labib=verify_garden(browser)
        verify_boombox(browser,labib)
        browser.close()
