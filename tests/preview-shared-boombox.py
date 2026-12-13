import os
from pathlib import Path
from runpy import run_path

from playwright.sync_api import expect, sync_playwright

helpers = run_path(str(Path(__file__).with_name("preview-flows.py")), run_name="preview_helpers")
helpers["login"].__globals__["BASE"] = os.environ.get("LOVEGARDEN_PREVIEW_URL", "http://127.0.0.1:4175")
base = helpers["login"].__globals__["BASE"]
login = helpers["login"]
request = helpers["request"]
send_song = helpers["send_song"]
instrument = helpers["instrument"]

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    labib = browser.new_page(viewport={"width":1280,"height":900}, service_workers="block")
    labib.add_init_script(instrument)
    login(labib, "labib")
    guest = browser.new_page(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True, service_workers="block")
    guest.add_init_script(instrument)
    guest.goto(base)
    expect(guest.get_by_role("button", name="Reset view")).to_be_visible()
    send_song(labib,"Shared private dedication")
    host = browser.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,reduced_motion="reduce",service_workers="block")
    host.add_init_script(instrument)
    login(host, "mehezad")
    host.wait_for_function("() => dedication() && !dedication().paused && dedication().currentTime>3")
    join = labib.get_by_role("button", name="Join listening")
    expect(join).to_be_enabled(timeout=15000)
    expect(guest.locator(".garden-world")).to_have_attribute("data-boombox","true")
    assert not guest.evaluate("() => dedication()")
    expect(guest.get_by_role("button", name="Join listening")).to_have_count(0)
    assert not labib.evaluate("() => dedication() && !dedication().paused")
    scene = request(guest, "/rest/v1/boombox_scene", auth=False).json()[0]
    assert set(scene) == {"slot","dedication_id","playing","expires_at"}
    assert request(guest,"/rest/v1/rpc/listen_to_dedication",{"p_id":scene["dedication_id"]},auth=False).status == 403
    audio = request(labib,"/rest/v1/rpc/listen_to_dedication",{"p_id":scene["dedication_id"]}).json()
    path = audio["path"]
    assert request(guest,"/storage/v1/object/sign/dedications/"+path,{"expiresIn":60},auth=False).status == 404
    assert request(guest,"/storage/v1/object/authenticated/dedications/"+path,auth=False).status == 404
    join.click()
    labib.wait_for_function("minimum => dedication() && !dedication().paused && dedication().currentTime>minimum",arg=2.5)
    # Normalize independently sampled media times to the same wall instant.
    sample = "() => [dedication().currentTime, performance.timeOrigin+performance.now()]"
    listener_position, listener_at = labib.evaluate(sample)
    host_position, host_at = host.evaluate(sample)
    difference = abs(listener_position + (host_at-listener_at)/1000 - host_position)
    assert difference<1.2, (difference,listener_position,host_position,host_at-listener_at)
    print(f"Guest sees the boombox without audio; Labib joined within {difference:.2f}s",flush=True)
    title = host.locator('.toast[role="status"]').filter(has_text='Shared private dedication')
    expect(title).to_be_hidden(timeout=8000)
    expect(guest.get_by_role("button", name="Show the playing song title")).to_have_count(0)
    expect(guest.get_by_text("Shared private dedication", exact=True)).to_have_count(0)
    before = host.evaluate("dedication().currentTime")
    host.get_by_role("button",name="Show the playing song title").tap()
    expect(host.locator('.toast[role="status"]')).to_have_text('Shared private dedication')
    host.wait_for_function("before => !dedication().paused && dedication().currentTime>before+.25",arg=before)
    assert labib.evaluate("() => !dedication().paused")
    print("Host title tap stayed private and both players kept playing",flush=True)
    host.evaluate("dedication().pause()")
    expect(host.get_by_role("button",name="Resume")).to_be_visible()
    labib.wait_for_function("() => dedication()?.paused === true")
    expect(labib.get_by_text("Mehezad paused the boombox.")).to_be_visible()
    host.get_by_role("button",name="Resume").tap()
    labib.wait_for_function("() => dedication() && !dedication().paused")
    labib.get_by_role("button",name="Leave listening").click()
    labib.wait_for_function("() => dedication()?.paused === true")
    assert host.evaluate("() => !dedication().paused")
    host.evaluate("dedication().dispatchEvent(new Event('ended'))")
    host.wait_for_function("() => !dedication()")
    for _ in range(30):
        final_scene = request(guest, "/rest/v1/boombox_scene", auth=False).json()[0]
        if final_scene["expires_at"] is None:break
        guest.wait_for_timeout(250)
    assert final_scene["expires_at"] is None, final_scene
    expect(labib.get_by_role("button",name="Join listening")).to_have_count(0,timeout=12000)
    expect(guest.locator(".garden-world")).to_have_attribute("data-boombox","false",timeout=12000)
    print("Pause, resume, listener exit and host completion passed",flush=True)
    browser.close()
