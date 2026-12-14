# Garden preview (style)

A small, standalone preview of the reworked garden graphics, seen through the garden's own isometric
camera. It shows a slice of the garden, not all of it:

- the bench corner by the pond, where the visit plays out
- 15 flower beds inside a stone path ring
- the "Mehezad and Labib's LoveGarden" sign
- a fountain plaza
- a timber-framed cottage
- fences, lanterns, trees, hydrangeas and wildflowers

Drag to look around; use the mouse wheel or the − / + buttons to zoom.

Continuing this work? Start with [`GARDEN-ART.md`](../../GARDEN-ART.md): it lists what must
not change and how to add to the preview safely. `python tools/garden-preview/review.py` captures every stage
of the visit and the scenery for before-and-after comparison. Labib and Mehezad walk up the path hand in hand, turn to each
other, sit down, and then his arm goes over the bench back and round her shoulders while she leans
in. Afterwards they get up and walk off down the path together, and the visit loops. There is a
swaying tree, water life, and a day/night fade. It is not part of the app build and touches no app
code or data.

## Run it

```
npx vite --config vite.garden-preview.config.ts --host 127.0.0.1
```

Then open `http://127.0.0.1:5173/garden-preview.html`. Add `--host 0.0.0.0` to open it from a phone
on the same network.

| URL option | Effect |
| --- | --- |
| `?night=1` | Start at night. |
| `?hud=0` | Hide the controls. |
| `?mode=walks` | Start in Walks mode. |
| `?speed=2` | Play faster. |

HUD buttons:

- **Day / Night / Auto** switch the lighting; Auto changes it every 12 s.
- **Replay** restarts the visit.
- **Walks** has each of them walk a square in front of the bench, so every walking direction can be
  reviewed.
- **− / +** zoom out and in, in whole steps.

`window.gardenPreview` exposes `stats()`, `setNight()`, `replay()`, `setMode()`, `zoomBy()` and
`lookAt(x, y)` for scripted checks. `lookAt` takes art pixels.

Production build: `npx vite build --config vite.garden-preview.config.ts` (output goes to
`dist-garden-preview/`, which git ignores).

## The art style

Everything is **baked by `python tools/garden-preview/build-art.py`**, which needs numpy and Pillow
and takes about 50 s. It writes `art/`, about 400 KB of PNGs. Nothing is drawn at runtime: the game
only swaps frames.

### Camera

The app's 2:1 isometric projection (`src/garden/world.ts`): ground point (u, v) goes to screen
`x = ox + 0.8165·(u − v)`, `y = oy + 0.4082·(u + v)`. One unit of height is one pixel. +u is
south-east (towards the viewer's lower right) and +v is south-west.

### People, bench and lantern are small 3D models

These are built in Python from rounded shapes (capsules, ellipsoids, boxes and lofted torso
sections) as signed distance functions. `tools/garden-preview/iso.py` renders them through the iso
camera with one ray per pixel:

- **Light:** one fixed light from the upper left. Each material has 4 tones (deep, shadow, base and
  light), picked by quantised Lambert light, with soft self-shadow.
- **Edges:** a darker inner contour where depth jumps, and a soft outer outline made from the
  neighbouring colours.
- **Painted details:** eyes, brows, mouth and her centre parting are painted only where they are
  actually visible.
- **Surface patterns:** the sweater's knit cords and the hair strands are light offsets per
  material.

Because the models are real 3D, all four facings, turning, sitting and the arm round her shoulders
stay consistent.

### Characters (`tools/garden-preview/people.py`)

The look follows the Woodland v2 character sprites.

| | Labib | Mehezad |
| --- | --- | --- |
| Height | 5'9" = 60 px | 5'2" = 54 px |
| Build | Lean but built, with wider shoulders and a V torso | Curvy: narrow waist, wider hips, fuller thighs, bust |
| Hair | Dark, thick and wavy, swept back and a little to the side, with a loose wave toward the forehead (not curls) | Long, very straight dark brown, with a slight wave toward the ends and a centre parting |
| Clothes | Open charcoal overshirt over a grey tee, sleeves rolled, dark brown trousers, brown boots | Dusty-rose knit sweater with balloon sleeves, high-waisted grey-blue wide-leg jeans, gold jhumkas |

Posture and behaviour are part of the brief:

- **Posture:** both stand upright and never slouch, with a visible neck, shoulders down and the head
  up.
- **Labib** walks with confidence: longer stride, chest open, light counter-swing. Sitting on his
  own, he is relaxed and laid back. He leans into the backrest with his feet a little forward, and
  his hands rest on his own thighs with the elbows in.
- **Mehezad** is feminine in every animation:
  - She walks with her feet near the centre line, with hip sway and roll.
  - Standing, she rests her weight on one leg, her hands lightly together in front and her head
    slightly tilted.
  - Sitting, her knees and ankles are together and angled a little toward him, and her hands are
    folded in her lap.
  - In the embrace she leans toward him with her head toward his shoulder, and her near hand rests
    on his thigh.
  - Never pose her with her knees apart.

Poses come from simple kinematics:

- The walk uses forward-kinematics keyframes (a periodic spline over 8 keys), with pelvis yaw and
  roll and chest counter-rotation. The lowest sole always stays on the ground.
- Arms either swing forward-kinematically or use two-bone IK. An IK target can carry its own elbow
  or knee direction: for example, elbows down and in at the sides, or Labib's elbow behind her back.

Baked animations per person:

- walk in 4 directions (16 frames each)
- walking hand in hand, north-west and south-east
- idle in 4 directions (breathing and blinking)
- turn halves and facing each other
- standing hand in hand
- sit down (5 frames)
- sit idle

### The embrace

The embrace is one **couple** sprite: Labib's arm passes behind her back, and two separate sprites
cannot layer that correctly. `bake_couple()` renders both of them as one model, from Labib's point
of view.

- `hug-in` (6 frames): his arm lifts up over the bench back and settles on her far shoulder as she
  leans in.
- `hug` (4 frames): the loop, with breathing and each of them blinking.

While it plays, the scene shows this sprite at Labib's place and hides Mehezad's own sprite.

### Ground and scenery (`build-art.py`)

- **Ground:** painted per pixel from the ground point (u, v) that each pixel shows. Grass tones and
  blades, irregular flagstones (Voronoi cells with lit and shaded edges) for the clearing and the
  path, a pond with a banked stone rim, lily pads and depth tones, and flower patches.
- **Shadows:** cast from the actual bench and lantern models, and from the tree canopies.
- **Tree, bushes and reeds:** still hand-shaped 2D sprites. The canopy is split into six clumps that
  sway on a smooth gusty wind curve.

### The wider garden (`tools/garden-preview/garden.py`)

The bench corner is unchanged; the rest of the garden is built around it. Positions are in garden
units with the bench at (0, 0). Labib is about 60 units tall, so the models are made to match:

| Piece | Size |
| --- | --- |
| Cottage door | 58 units tall |
| Fence | about 32 units high |
| Each bed | 40 units square |

- **Sign:** posts and a board, turned to face the viewer straight on (45°) so the lettering reads
  level. The text is hand-made pixel letters:
  - "Mehezad and Labib's" in a 3×5 cream font
  - "LoveGarden" in a bold 5×7 gold font between two hearts
- **Beds:** furrowed soil inside timber edging, painted into the ground. Each bed's plants are one
  small sprite: roses, tulips, lavender, daisies, sunflowers, sprouts or bare soil.
- **Cottage:**
  - plinth, plaster walls with timber framing, a shingled gable roof, a chimney and a window box
  - rendered facing south-west, so the door faces the beds
  - a second render with lamplit panes supplies the window glow at night
- **Fountain, fences and lantern posts:** small 3D models like the bench. They all cast real shadows
  on the ground through `sdf_shadow`, which now takes a facing.
- **More trees:** cherry trees reuse the oak shape with a pink palette. Pines are tiers of dark
  needle clumps.

## Runtime (`scene.ts`)

- **Crisp pixels:** the canvas is sized in device pixels, the camera zoom is a whole number
  (`round(min(w/360, h/250))`, and never so small that the world's edge shows), and every
  position is rounded to a whole screen pixel only when drawn. Movement is smooth and pixels never
  shimmer.
- **Looking around:** dragging moves the view, and it stops at the world's edge. The opening view
  frames the bench, with the beds beside it when there is room.
- **Depth:** people and props sort by their screen y at the feet.
- **Motion:** walking picks the frame from the distance walked, so the steps match the speed. People
  move in ground units (u, v), and the walking direction picks the facing.
- **Script:** a small queue of actions per person (walk, play, loop, hold, place, show/hide), with
  named sync points where both wait for each other.
- **Night:** a colour filter on the camera that fades in over four seconds and is switched off by
  day. These are added on top through a second camera that the filter skips:
  - every lamp and its pool of light
  - the cottage's lit windows
  - fireflies over the pond, the beds and the fountain
  - the moon on the water

  By day, sparkles play on the pond and the fountain.

## Where things stand

- Done:
  - the iso camera
  - remodelled characters
  - the full visit with the embrace
  - Walks mode
  - day/night
  - phone and desktop framing
  - a wider slice of the garden: beds, sign, fountain, cottage, fences and more trees
- Next ideas:
  - more of the garden's pieces, such as the gazebo, the bridge and the swing
  - rendering the trees as 3D models too
  - porting the renderer's look into the real garden scene
