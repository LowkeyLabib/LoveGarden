# LoveGarden touches preview

From the `touches` checkout, build the app and the replay page against the isolated fixture server.

```powershell
$env:LOVEGARDEN_PREVIEW_PORT='4183'
$env:LOVEGARDEN_TOUCHES_PREVIEW='1'
$env:VITE_SUPABASE_URL='http://127.0.0.1:4183'
$env:VITE_SUPABASE_PUBLISHABLE_KEY='lovegarden-preview'
npm.cmd run build
node node_modules/vite/bin/vite.js build --config tests/fixtures/touches/vite.config.mjs
node tests/fixtures/preview-server.mjs
```

Open [desktop](http://127.0.0.1:4183/tests/fixtures/touches/index.html?layout=desktop) or [phone](http://127.0.0.1:4183/tests/fixtures/touches/index.html?layout=phone). Select a scene and use **Replay** to start it again. For the three dedication scenes, choose **Start sample dedication**. If the browser requires a tap before playing sound, use **Resume**. The web app is also available at [the local garden](http://127.0.0.1:4183/).

The fixture uses the bundled `Window at One` track, two local fixture accounts, and a database in memory. The replay page is built separately from the app. Add `renderer=legacy` to a replay URL to see the fallback renderer.

With the fixture server running, `python tests/fixtures/touches/check-browser.py` checks the touch interactions and captures desktop and phone previews in `.qa/touches`.
