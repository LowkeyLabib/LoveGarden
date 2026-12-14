# Garden art

The garden's art is baked offline in Python and drawn in the app by Phaser. This document covers
the art style, the bake pipeline, the characters, outfits, weather and the checks. The
[preview README](src/garden-preview/README.md) describes the art style and the characters' brief in
more depth.

The look and every animation are approved. **Add to the art without changing how anything already
there looks or moves**: the people, the bench visit, the embrace, the scenery, lights, wind, water
and day/night.

## House rules

- Pushing `main` deploys the live app to Vercel.
- Supabase migrations are run by hand in the Supabase SQL Editor, before the code that needs them ships.
- Commit messages carry no attribution lines.
- `AGENTS.md` and `.qa/` are gitignored. Put local notes and screenshots in `.qa/`.

## Run, rebuild, check

Requirements:

- Node `>=22.12` and `npm ci` (the app's own dependencies are enough)
- Python 3.11+ with `numpy` and `Pillow`, to rebuild the art (3.13, numpy 2.4 and Pillow 11.3 were
  used)
- Python `playwright` with Chromium, for the review script

```powershell
npx vite --config vite.garden-preview.config.ts --host 127.0.0.1
```

Open `http://127.0.0.1:5173/garden-preview.html`. URL options: `?night=1`, `?hud=0`,
`?mode=walks` and `?speed=2`. Drag to pan; use the wheel or the − / + buttons to zoom.

```powershell
python tools/garden-preview/build-art.py
```

This rebakes everything in `src/garden-preview/art/` in about 50 s; it should end with
`ok (1024, 2048)`. Run it after any change in `tools/garden-preview/`, then reload the page.

```powershell
npx tsc --noEmit -p .
```

```powershell
npx vite build --config vite.garden-preview.config.ts
```

The build goes to `dist-garden-preview/`, which git ignores.

```powershell
python tools/garden-preview/review.py http://127.0.0.1:5173/garden-preview.html .qa/garden-preview
```

`review.py` needs the server running. For desktop and phone it captures:

- every stage of the visit
- the scenery by day and night
- frame-time stats in `stats.json`

It fails if the page throws. **Run it before and after a change and compare the PNGs side by side.**
Nothing here is checked by pixel diff: a change that passes every command can still look wrong, so
look at the frames. `window.gardenPreview` also exposes `stats()`, `setNight(on, instant)`,
`replay()`, `setMode('story' | 'walks')`, `zoomBy(step)` and `lookAt(x, y)` for your own checks.

## How it is built

Nothing is drawn at runtime. A Python bake renders every sprite, frame and the ground into PNG
atlases plus a `layout.json`. Phaser only places sprites, swaps frames and fades light layers.

| File | What it owns |
| --- | --- |
| `tools/garden-preview/iso.py` | The renderer: SDF shapes (`capsule`, `sphere`, `ellipsoid`, `box`, `cylinder_z`, `loft`, `smin`, `cut`), the iso camera and `render()`. |
| `tools/garden-preview/people.py` | Labib and Mehezad as 3D models, their proportions, palettes, walk keyframes, poses, the baked animations (`bake`) and the embrace sprite (`bake_couple`). |
| `tools/garden-preview/garden.py` | The wider garden: layout constants, plus the cottage, fountain, sign, fence and flower-bed plant models, the sign's pixel fonts and lettering (`paint_sign`). |
| `tools/garden-preview/build-art.py` | The bake. It covers the ground painter (grass, flagstones, pond, beds, flower patches and real model shadows), the 2D foliage (trees, pines, bushes and reeds), the bench and lantern models, glows, atlas packing, and the placement of everything in `layout.json`. |
| `src/garden-preview/scene.ts` | The Phaser scene: people and their action queues, the story script, wind sway, water, day/night, lights, fireflies, and the camera. |
| `src/garden-preview/main.ts` | Boot, the HUD buttons, URL options and the `window.gardenPreview` hooks. |
| `src/garden-preview/art/` | Generated output, committed: `labib.png`, `mehezad.png`, `couple.png`, `props.png`/`props.json`, `ground.png` and `layout.json`. |
| `tools/garden-preview/review.py` | Review captures (see above). |

## The art style: what must not change

These rules make up the look. Keep every one of them when adding or editing.

### Camera and scale

- The projection is the app's 2:1 iso: `x = ox + 0.8165·(u − v)`, `y = oy + 0.4082·(u + v)`. One unit
  of height is one pixel. +u is south-east and +v is south-west.
- The bench is at ground (0, 0).
- The world is 940×640 art pixels with `OX, OY = 250, 330`. If you grow the world, keep the bench at
  the same art position or re-centre deliberately, and re-check the opening view on both devices.
- The scale is human. Labib is 60 units tall (5'9") and Mehezad 54 (5'2"), so 1 unit ≈ 3 cm.
  New props must be sized against them: the cottage door is 58 tall, the fence about 32 high, the
  bench 55 wide and each bed 40 units square.

### Rendering (`iso.render`)

- The light is fixed, from the upper left (`LIGHT_WORLD`). Every material has exactly **4 tones**
  (deep, shadow, base, light) made with `tones()`/`pal()`. Shading is quantised Lambert light with
  the default `bands=(-0.12, 0.28, 0.70)`, plus soft self-shadow.
- The outline is soft and comes from the neighbouring colours (`outline=0.38`), and there is a
  darker inner contour where depth jumps. That contour uses `inner=0.78`, the default, for the
  people and `inner=0.8` for props (`render_prop` and `render_big`). New models go through the same
  functions with the same values.
- Faces (eyes, brows, mouth, her parting) are painted marks, drawn only where they are visible.
  Surface texture is a per-material light offset (`patterns`): the sweater knit, the hair strands,
  shingles, plaster and stone.
- Props are real 3D models rendered in the facing they stand in (`theta`). They cast real shadows
  on the ground through `sdf_shadow`. A new prop goes into the `occluders` list in `main()` so its
  shadow is painted.
- The trees, pines, bushes, reeds and hydrangeas are hand-shaped 2D sprites from `foliage()` and
  `pine()`. They have shaded clumps, the same upper-left light and per-tree palettes.
- The ground is painted per pixel from the (u, v) each pixel shows: grass tones and blades, Voronoi
  flagstones with lit and shaded edges, the banked pond, furrowed beds in timber edging, and flower
  patches.
- The palettes are muted and natural: warm wood, dusty roses and greens. Reuse the existing palettes
  in `build-art.py` and `garden.py` before adding new ones.
- **The sign** reads "Mehezad and Labib's" in a cream 3×5 pixel font over a bold gold 5×7
  "LoveGarden" between two red hearts. It faces the viewer straight on (`SIGN_THETA = 45`) so the
  text is level. The user asked for this wording and for it to read clearly. Keep the wording and
  legibility.

### Runtime look (`scene.ts`)

- **Crisp pixels:**
  - The camera zoom is always a whole number.
  - Positions are rounded to whole screen pixels only when drawn (`snap`).
  - The canvas is sized in device pixels.
  - Never introduce fractional zoom, smoothing or filtering on sprites.
- **Depth:** everything sorts by screen y at its feet. Large props get a small depth lift where
  needed (for example, plots +8).
- **Night:**
  - A colour-matrix filter on the main camera fades in over `NIGHT_FADE = 4` s.
  - Lights are drawn by a second camera (`lightCam`) that the filter skips. These are the lamp
    pools and halos, the lit cottage windows, the fireflies and the moon on the pond.
  - A new light source goes through `light()` so it lands on that camera.

## Animation: the approved inventory

Every item below is approved as it looks and times now. **Do not retime, reorder, rebake
differently or remove any of them.** Frames are looked up by name through each sheet's `anims` map,
so appending new animations is safe. Changing the frames or order inside an existing one is not:
the scene refers to frames by index within an animation.

### Per person (`people.py` `bake`, 48×74 frames, anchor 24,70)

| Animation | Frames | Notes |
| --- | --- | --- |
| `walk-se/sw/nw/ne` | 16 | The frame is picked from the **distance walked ÷ stride**, so steps match the speed (`WALK_SPEED = 30` units/s). Phase carries across direction changes. |
| `walkhold-nw/se` | 16 | Walking hand in hand. While holding hands they only walk NW/SE. |
| `idle-se/sw/nw/ne` | 3 | Rest, breath and blink. |
| `turn-a`, `turn-b` | 3 each | Turning from NW to SE through facing each other, in 22.5° steps. |
| `face` | 3 | Facing each other and smiling. |
| `stand-hold` | 3 | Standing hand in hand, his head turned to her. |
| `sit-down` | 5 | Also played backwards to stand up. |
| `sit-idle` | 3 | |

### The couple sprite (`bake_couple`, 76×78 frames, anchor 24,72)

Labib's arm passes behind Mehezad's back, so the embrace is one sprite of both of them, drawn at
Labib's place while Mehezad's own sprite is hidden.

- `hug-in` (6 frames): his arm lifts over the bench back and settles on her far shoulder while she
  leans in, her head toward his shoulder and her near hand on his thigh.
- `hug` (4 frames): breath and each of them blinking.

### The visit (`scene.ts` `story()`)

Each step is an action in a per-person queue. Sync labels make both of them wait for each other.

1. They are placed down the path, then **walk up hand in hand** to the bench (`walkhold-nw`).
   Sync `arrive`.
2. Hold `idle-nw` 350 ms, then `turn-a` (110 ms/frame), then `face` for 1.7 s, then `turn-b`, then
   `idle-se` for 300 ms. Sync `sit`.
3. `sit-down` (120 ms/frame), then `sit-idle` for 1.6 s. Sync `hug`.
4. Labib's sprite plays `hug-in` (150 ms/frame), then the `hug` loop for its full pattern, then
   `hug-in` reversed (130 ms/frame), while Mehezad is hidden. Sync `unhug`.
5. `sit-idle` for 900 ms, sync `stand`, `sit-down` reversed (110 ms/frame), then `stand-hold` for
   1.5 s. Sync `leave`.
6. They **walk away hand in hand** (`walkhold-se`) and the visit loops (sync `gone`).

The loop patterns (`idle`, `face`, `sitIdle`, `standHold`, `hug`) hold frame 0 and drop in breath
(1) and short blinks (2, 120–140 ms) at irregular times. Keep these irregular rhythms. Walks mode
(`walkLoop`) has each of them walk a square so all four directions can be reviewed.

### Ambient motion

- **Wind:** tree canopies are split into clumps (`sway` groups in `layout.json`). They move on
  `wind(t)`, a smooth gusty curve made of slow sines, with a per-clump phase and amplitude. Pines
  and other sway sprites use the same curve.
- **Water:**
  - pond sparkles by day
  - a ripple ring every 2.5–5.5 s
  - the moon's reflection at night
  - sparkles in the fountain basin by day
- **Night:**
  - each lamp pool flickers gently with its own seed
  - window glows breathe softly
  - 14 fireflies drift over the pond, the beds and the fountain
- **Day/night:** Day, Night and Auto (switching every 12 s), always as a 4-second fade.

### The characters' brief (must hold in any new animation)

- Both stand upright and never slouch: visible neck, shoulders down, head up. Heights stay 60 and
  54 in every pose and facing.
- **Labib:**
  - walks with confidence: a longer stride, chest open and a light counter-swing
  - sits relaxed and laid back, leaning into the backrest with his hands on his own thighs
- **Mehezad** is feminine in every animation:
  - she walks with her feet near the centre line, with hip sway and roll
  - standing, her weight is on one leg, her hands lightly together and her head slightly tilted
  - sitting, her knees and ankles are together and angled toward him, with her hands folded in her
    lap
  - **never pose her with her knees apart**
- Looks:
  - Labib: dark wavy swept-back hair, an open charcoal overshirt over a grey tee, dark brown
    trousers and brown boots
  - Mehezad: long straight dark hair with a centre parting, a dusty-rose knit sweater with balloon
    sleeves, grey-blue wide-leg jeans and gold jhumkas
  - Keep their palettes in `people.py` (`PAL`) unchanged

## Adding to it safely

- **A new animation for a person:**
  1. Build the pose from `default_pose()`, `idle_pose()`, `sit_pose()`, `with_hold()` or IK targets
     in `people.py`.
  2. Append it with `add(name, frames)` at the end of `bake()`. If it involves both of them
     touching or passing behind each other, add it to `bake_couple()` instead.
  3. Queue it in `scene.ts` with `play`, `loop` or `hold`.
  4. Make sure the existing frame indices and names are unchanged. Frame sheets have 16 columns
     (people) and 8 (couple), so appending adds rows only.
- **A new prop:**
  1. Model it as SDF shapes in `garden.py` at human scale.
  2. Render it with `render_prop` or `render_big` in the facing it stands in.
  3. Add it to `occluders` for its shadow, then place it with `place()` in `main()`.
  4. If it gives light, add a glow in `small_sprites()` and draw it through `light()` in the scene.
- **New ground work** (paths, beds, patches) goes in `ground()` in `build-art.py`. Keep the
  flagstone and soil painters and their palettes.
- **Moving things:**
  - Positions are in `garden.py` (`LANTERNS`, `FENCE_U/V`, `COTTAGE`, `FOUNTAIN`, `SIGN`, the tree
    lists and `MEADOWS`).
  - The user allows resizing and re-aligning where needed, but wants little changed. Check
    overlaps: a prop must not cover a lamp, door, path or person.
  - The cottage has no depth lift: the lamp by the cottage (138, −268) has to draw in front of it.
- **Performance:** the target is 60 fps on desktop and phone.
  - The last measured run held 60 fps at 1280×820 and 375×812@3 in Chromium, with the CPU
    throttled 4× and 6×.
  - Stay within the 1024×2048 props atlas where possible, and keep per-frame work to position and
    alpha updates.
  - A hidden or background browser tab throttles timers and shows low fps that isn't real.

## Boutique outfits

Every boutique outfit is a garment of its own, modelled in the same SDF style. None of them is a
recolour of the default clothes.

- **The garments** are in `tools/garden-preview/outfits.py`.
  - `OUTFITS` holds one spec per sprite id (`fashion/<person>/<name>`): top, sleeve, bottom,
    skirt, drape (pallu, dupatta, veil, shawl, stole), prints, colours, border and shoes.
  - `people.build()` hands over to `outfits.build()` while `people.OUTFIT[person]` is set. With
    nothing set, the approved default renders are byte-identical to before.
  - The head, hair and hands are shared through `add_head` and `add_hand`. Only the clothes change.
- **The bake** is `python build-outfits.py` (options: `--outfit <id>`, repeatable; `--props`;
  `--group <contact group>`; `--workers N`).
  - It writes `public/art/garden/outfits/<person>-<name>/<sheet>.png` for every live sheet:
    `labib` or `mehezad`, `<person>-activities` and each `contact-<group>`.
  - Props (bench, cats, speaker and so on) go once to `outfits/props/`, and the index to
    `outfits/outfits.json`.
  - A full bake takes a few hours on 4 cores. Each outfit is saved as soon as it is done, so a
    stopped bake can resume with `--outfit`.
  - It never writes to `public/art/garden/cast/`. Those approved sheets stay the art used when
    both of them wear their defaults.
- **Layer format:** each PNG is twice the sheet's height.
  - The top half is colour, the bottom half is depth as grey: 1 is nearest, 255 farthest, and
    alpha 0 means empty.
  - Depth is kept out of the colour image's alpha because browsers premultiply alpha and would
    shift the colours.
- **At runtime,** `src/migration/outfits.ts` and `Wardrobe` in `liveArt.ts`
  load the layers of the outfits being worn, one sheet at a time as it is first drawn.
  - They combine them pixel by pixel, nearest wins, into a canvas texture with the original frame
    layout. Until it is ready, the approved sheet is drawn.
- **The boutique** (`FashionBoutique.tsx`) draws its previews with `OutfitFigure.tsx`. That
  draws idle frames from each outfit's `labib`/`mehezad` sheet at whole-pixel scale.
- **Checks:** `tests/outfits.test.mjs`.
  - Every outfit has every sheet.
  - The default layers put back together match the approved sheets.
  - Every outfit changes the silhouette.
- **To add an outfit:** add its spec to `OUTFITS`, then run `python build-outfits.py --outfit <id>`.
  The catalogue rows still come from a Supabase migration, written by the owner.

## Weather

`src/garden/weather.ts` picks one ambient weather per garden day (clear, breeze, clouds, mist; mist only late at night or around dawn) and ramps it in and out over several minutes. `src/migration/atmosphere.ts` draws it; `scene.ts` bends the trees, petals and pond rings with it and draws Rain Mode.

- **Clear:** warm dappled light on the paths by day, the moon's reflection in the pond at night, dew glinting on low planting during the first minutes of morning.
- **Breeze:** gusts travel west to east about every ten seconds. `Atmosphere.gust(x)` gives the wind at a point, so trees bend, the cherry's petals blow downwind and the pond's rings quicken as each gust passes, and pixel leaves and petals tumble across the view.
- **Passing clouds:** soft shadows (multiply blend, above the people) slide across the garden and dim the moon's reflection as they cross it.
- **Pond mist:** a low white bank over the water with strands on the banks, and a faint haze over the rest.
- **Rain Mode** (manual, `angryMode`): two layers of rain plus splashes, sized to the screen, with lightning; the wind blows too. **Rainbow Mode** pins a pastel arc over whatever part of the garden is in view. Both moods replace the ambient weather.

Preview any of them without touching the shared garden: `?cast=1&weather=clear|breeze|clouds|mist|rain|rainbow`, plus `&light=day|night`. Rain and rainbow there are preview-only overrides (`previewMood` in `preview.ts`). Reduced motion freezes the clouds, gusts and dew in place and draws no blowing leaves.

## Where things stand and what's next

Done and approved:

- the art style and remodelled characters
- the full visit with the embrace, and Walks mode
- day/night with lights
- phone and desktop framing
- the wider slice of the garden: 15 beds, the sign, fountain, cottage, fences, five lamp posts and
  more trees

Not done or not checked:

- No physical phone has been tested; checks were in desktop Chromium with phone emulation.
- Pan and zoom have no touch pinch, only drag, the wheel and the buttons.
- The fps figures predate the last two small art fixes (a moved lamp and pine, and the lit
  windows).
- The style is not ported into the real app. `src/migration/` (the Phaser garden) is untouched.

Ideas the user has not yet asked for (confirm before starting):

- more garden pieces in the same style, such as the gazebo, the bridge and the swing
- rendering the trees as 3D models
- porting the renderer's look into the real garden scene
