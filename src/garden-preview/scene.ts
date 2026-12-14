import Phaser from 'phaser';
import groundUrl from './art/ground.png?url';
import propsUrl from './art/props.png?url';
import propsAtlas from './art/props.json';
import labibUrl from './art/labib.png?url';
import mehezadUrl from './art/mehezad.png?url';
import coupleUrl from './art/couple.png?url';
import layout from './art/layout.json';

type Who = 'labib' | 'mehezad';
type Facing = 'se' | 'sw' | 'nw' | 'ne';
type Frames = Record<string, number[]>;

const PEOPLE = layout.people;
const ISO = layout.iso;
const GAP = PEOPLE.gap;
const WALK_FRAMES = PEOPLE.labib.anims['walk-se'].length;
const WALK_SPEED = 30; // world units (one unit = one pixel of height) per second, a relaxed stroll
const NIGHT_FADE = 4; // seconds for a full day/night change

/** Garden ground (u, v) to art pixels: the app's 2:1 isometric camera. */
function scr(u: number, v: number) {
  return { x: ISO.ox + ISO.ku * (u - v), y: ISO.oy + ISO.kv * (u + v) };
}

type Action =
  | { kind: 'walk'; u: number; v: number; hold?: boolean }
  | { kind: 'play'; anim: string; seq: number[]; ms: number }
  | { kind: 'loop'; anim: string; pattern: [number, number][]; ms: number }
  | { kind: 'hold'; anim: string; frame: number; ms: number }
  | { kind: 'sync'; label: string }
  | { kind: 'place'; u: number; v: number }
  | { kind: 'visible'; on: boolean };

class Person {
  u: number;
  v: number;
  walked = 0;
  queue: Action[] = [];
  t = 0;
  anim = 'idle-se';
  frame = 0;
  sheet: string;
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly shadow: Phaser.GameObjects.Image;

  constructor(readonly who: Who, scene: Phaser.Scene, u: number, v: number) {
    this.u = u;
    this.v = v;
    this.sheet = who;
    const f = PEOPLE.frame;
    this.shadow = scene.add.image(0, 0, 'props', 'shadow');
    this.sprite = scene.add.sprite(0, 0, who, 0).setOrigin(f.ax / f.w, f.ay / f.h);
  }

  get action(): Action | undefined {
    return this.queue[0];
  }

  /** Shows a frame of an animation; the 'hug' animations live on the shared couple sheet. */
  show(anim: string, frame: number) {
    const couple = anim.startsWith('hug');
    const sheet = couple ? 'couple' : this.who;
    const list = ((couple ? PEOPLE.couple.anims : PEOPLE[this.who].anims) as Frames)[anim];
    this.anim = anim;
    this.frame = list[Math.max(0, Math.min(list.length - 1, frame))];
    if (sheet !== this.sheet) {
      this.sheet = sheet;
      const f = couple ? PEOPLE.couple.frame : PEOPLE.frame;
      this.sprite.setTexture(sheet, this.frame).setOrigin(f.ax / f.w, f.ay / f.h);
    }
  }

  step(dt: number): void {
    const a = this.action;
    if (!a) return;
    this.t += dt * 1000;
    let done = false;
    switch (a.kind) {
      case 'walk': {
        const du = a.u - this.u, dv = a.v - this.v, dist = Math.hypot(du, dv), move = WALK_SPEED * dt;
        let facing: Facing = Math.abs(du) >= Math.abs(dv) ? (du >= 0 ? 'se' : 'nw') : (dv >= 0 ? 'sw' : 'ne');
        if (a.hold && (facing === 'sw' || facing === 'ne')) facing = du >= 0 ? 'se' : 'nw';
        if (dist <= move) {
          this.u = a.u;
          this.v = a.v;
          done = true;
        } else {
          this.u += (du / dist) * move;
          this.v += (dv / dist) * move;
        }
        this.walked += Math.min(move, dist);
        const phase = Math.floor((this.walked / PEOPLE[this.who].stride) * WALK_FRAMES) % WALK_FRAMES;
        this.show(`${a.hold ? 'walkhold' : 'walk'}-${facing}`, phase);
        break;
      }
      case 'play':
        this.show(a.anim, a.seq[Math.min(Math.floor(this.t / a.ms), a.seq.length - 1)]);
        done = this.t >= a.seq.length * a.ms;
        break;
      case 'loop': {
        const cycle = a.pattern.reduce((sum, [, ms]) => sum + ms, 0);
        let pos = this.t % cycle;
        for (const [frame, ms] of a.pattern) {
          if (pos < ms) {
            this.show(a.anim, frame);
            break;
          }
          pos -= ms;
        }
        done = this.t >= a.ms;
        break;
      }
      case 'hold':
        this.show(a.anim, a.frame);
        done = this.t >= a.ms;
        break;
      case 'place':
        this.u = a.u;
        this.v = a.v;
        done = true;
        break;
      case 'visible':
        this.sprite.setVisible(a.on);
        done = true;
        break;
      case 'sync':
        break; // released by the director
    }
    if (done) this.next();
  }

  next() {
    this.queue.shift();
    this.t = 0;
  }
}

/** Smooth, gusty wind made of a few slow sines; -1..1. */
function wind(t: number): number {
  return 0.55 * Math.sin(t * 1.32) + 0.3 * Math.sin(t * 2.33 + 1.1) + 0.15 * Math.sin(t * 5.2 + 2.3);
}

function smooth(k: number): number {
  return k * k * (3 - 2 * k);
}

/** Moonlight: desaturate, cool and darken. Values are a Phaser ColorMatrix (offsets in 0..255). */
function nightMatrix(k: number): number[] {
  const lum = [0.299, 0.587, 0.114];
  const desat = 0.35;
  const tint = [0.36, 0.47, 0.64];
  const lift = [6, 10, 20];
  const out: number[] = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      const id = r === c ? 1 : 0;
      let night = id;
      if (r < 3) {
        night = c < 3 ? ((1 - desat) * id + desat * lum[c]) * tint[r] : c === 4 ? lift[r] : 0;
      }
      out.push(id + (night - id) * k);
    }
  }
  return out;
}

type Twinkle = { img: Phaser.GameObjects.Image; born: number; life: number; x: number; y: number };
export type Mode = 'story' | 'walks';

export class CornerScene extends Phaser.Scene {
  zoom = 4;
  mode: Mode = 'story';
  private sway: { img: Phaser.GameObjects.Image; x: number; y: number; amp: number; phase: number }[] = [];
  private people!: Record<Who, Person>;
  private lightCam!: Phaser.Cameras.Scene2D.Camera;
  private lightObjects: Phaser.GameObjects.GameObject[] = [];
  private lamps: { pool: Phaser.GameObjects.Image; halo: Phaser.GameObjects.Image; seed: number }[] = [];
  private windows: Phaser.GameObjects.Image[] = [];
  private fountainSparkles: Twinkle[] = [];
  /** Where the camera looks, in art pixels; null until the first layout picks the opening view. */
  private focus: { x: number; y: number } | null = null;
  zoomBias = 0;
  private drag: { x: number; y: number; fx: number; fy: number } | null = null;
  private moon!: Phaser.GameObjects.Image;
  private fireflies: { img: Phaser.GameObjects.Image; seed: number }[] = [];
  private sparkles: Twinkle[] = [];
  private ripple?: { img: Phaser.GameObjects.Image; born: number };
  private nextRipple = 2;
  private nightFx?: Phaser.FX.ColorMatrix;
  private nightPass?: Phaser.Renderer.WebGL.WebGLPipeline;
  private nightOverlay?: Phaser.GameObjects.Rectangle;
  night = 0; // 0 day .. 1 night, linear progress
  nightTarget = 0;
  autoNight = false;
  private autoClock = 0;
  speed = 1;
  private clock = 0;
  private round = 0;
  readonly frameTimes: number[] = [];

  constructor() {
    super('corner');
  }

  preload() {
    this.load.image('ground', groundUrl);
    this.load.atlas('props', propsUrl, propsAtlas);
    const f = PEOPLE.frame, c = PEOPLE.couple.frame;
    this.load.spritesheet('labib', labibUrl, { frameWidth: f.w, frameHeight: f.h });
    this.load.spritesheet('mehezad', mehezadUrl, { frameWidth: f.w, frameHeight: f.h });
    this.load.spritesheet('couple', coupleUrl, { frameWidth: c.w, frameHeight: c.h });
  }

  create() {
    this.add.image(0, 0, 'ground').setOrigin(0).setDepth(0);
    for (const p of layout.props) this.add.image(p.x, p.y, 'props', p.frame).setDepth(p.depth);
    for (const s of layout.sway) {
      const img = this.add.image(s.x, s.y, 'props', s.frame).setDepth(s.depth);
      this.sway.push({ img, x: s.x, y: s.y, amp: s.amp, phase: s.phase });
    }
    this.people = {
      labib: new Person('labib', this, 0, GAP / 2),
      mehezad: new Person('mehezad', this, 0, -GAP / 2),
    };
    for (let i = 0; i < 7; i++) {
      const img = this.add.image(0, 0, 'props', 'sparkle').setDepth(2).setAlpha(0);
      this.sparkles.push({ img, born: -i * 0.4, life: 0, x: 0, y: 0 });
    }
    const fountain = layout.fountain;
    for (let i = 0; i < 5; i++) {
      const img = this.add.image(0, 0, 'props', 'sparkle').setDepth(fountain.y + 40).setAlpha(0);
      this.fountainSparkles.push({ img, born: -i * 0.3, life: 0, x: 0, y: 0 });
    }
    // night lights render through a second camera that skips the moonlight filter
    layout.lanterns.forEach((lamp, i) => {
      this.lamps.push({
        pool: this.light(this.add.image(lamp.x, lamp.y + 2, 'props', 'lamp-pool')),
        halo: this.light(this.add.image(lamp.x, lamp.y + lamp.glass, 'props', 'lamp-halo')),
        seed: i * 2.37,
      });
    });
    const lit = layout.cottageLit;
    this.windows.push(this.light(this.add.image(lit.x, lit.y, 'props', 'cottage-lit'), Phaser.BlendModes.NORMAL));
    for (const w of layout.windows) this.windows.push(this.light(this.add.image(w.x, w.y, 'props', 'window-glow')));
    this.moon = this.light(this.add.image(layout.pond.x + 8, layout.pond.y - 3, 'props', 'moon-glint'));
    for (let i = 0; i < 14; i++) {
      this.fireflies.push({ img: this.light(this.add.image(0, 0, 'props', 'firefly')), seed: i * 1.731 + 0.4 });
    }
    const main = this.cameras.main;
    main.setOrigin(0, 0);
    main.setRoundPixels(false);
    main.ignore(this.lightObjects);
    this.lightCam = this.cameras.add(0, 0, main.width, main.height, false, 'lights');
    this.lightCam.setOrigin(0, 0);
    this.lightCam.ignore(this.children.list.filter((o) => !this.lightObjects.includes(o)));
    if (this.renderer.type === Phaser.WEBGL) {
      // Build the moonlight filter once (its shader compile would stall the first fade) and keep it switched off by day.
      this.nightFx = main.postFX.addColorMatrix();
      this.nightPass = main.postPipelines[main.postPipelines.length - 1];
      this.nightPass.active = false;
    } else {
      this.nightOverlay = this.add.rectangle(0, 0, 4, 4, 0x5a6ea8).setOrigin(0).setScrollFactor(0)
        .setBlendMode(Phaser.BlendModes.MULTIPLY).setDepth(9999).setAlpha(0);
      this.lightCam.ignore(this.nightOverlay);
    }
    this.scale.on('resize', () => this.layoutCamera());
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.focus) this.drag = { x: p.x, y: p.y, fx: this.focus.x, fy: this.focus.y };
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.drag || !p.isDown) return;
      this.focus = { x: this.drag.fx - (p.x - this.drag.x) / this.zoom, y: this.drag.fy - (p.y - this.drag.y) / this.zoom };
      this.layoutCamera();
    });
    this.input.on('pointerup', () => { this.drag = null; });
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => this.zoomBy(dy > 0 ? -1 : 1));
    this.layoutCamera();
    this.startRound(true);
  }

  private light<T extends Phaser.GameObjects.Image>(img: T, blend: Phaser.BlendModes = Phaser.BlendModes.ADD): T {
    img.setBlendMode(blend).setAlpha(0).setDepth(blend === Phaser.BlendModes.ADD ? 10 : 9);
    this.lightObjects.push(img);
    return img;
  }

  /** Integer zoom from device pixels, so every art pixel is a whole block of screen pixels. */
  private baseZoom() {
    const w = this.scale.width, h = this.scale.height;
    const fit = Math.round(Math.min(w / 360, h / 250));
    const cover = Math.ceil(Math.max(w / layout.world.w, h / layout.world.h)); // never show past the world's edge
    return Math.max(1, fit, cover);
  }

  zoomBy(step: number) {
    const base = this.baseZoom();
    const cover = Math.ceil(Math.max(this.scale.width / layout.world.w, this.scale.height / layout.world.h));
    const z = Phaser.Math.Clamp(base + this.zoomBias + step, Math.max(1, cover), base + 4);
    this.zoomBias = z - base;
    this.layoutCamera();
  }

  layoutCamera() {
    const w = this.scale.width, h = this.scale.height;
    const base = this.baseZoom();
    const cover = Math.ceil(Math.max(w / layout.world.w, h / layout.world.h));
    const z = Math.max(1, cover, base + this.zoomBias);
    this.zoom = z;
    for (const cam of [this.cameras.main, this.lightCam]) {
      cam.setSize(w, h);
      cam.setZoom(z);
    }
    const viewW = w / z, viewH = h / z;
    const W = layout.world.w, H = layout.world.h;
    if (!this.focus) {
      // open on the bench, with the beds beside it when there is room
      const bench = layout.bench;
      this.focus = { x: bench.x + Math.max(0, Math.min(130, viewW / 2 - 90)), y: bench.y - 30 };
    }
    const sx = Phaser.Math.Clamp(this.focus.x - viewW / 2, 0, Math.max(0, W - viewW));
    const sy = Phaser.Math.Clamp(this.focus.y - viewH / 2, 0, Math.max(0, H - viewH));
    this.focus = { x: sx + viewW / 2, y: sy + viewH / 2 };
    for (const cam of [this.cameras.main, this.lightCam]) cam.setScroll(this.snap(sx), this.snap(sy));
    this.nightOverlay?.setSize(w / z + 2, h / z + 2);
  }

  /** Visible area in art pixels. */
  view() {
    const cam = this.cameras.main;
    return { left: cam.scrollX, top: cam.scrollY, right: cam.scrollX + cam.width / this.zoom, bottom: cam.scrollY + cam.height / this.zoom };
  }

  /** How far down the path (u) someone in lane v must be to stand fully out of view. */
  private offPath(v: number) {
    const { right, bottom } = this.view();
    const ux = (right + 26 - ISO.ox) / ISO.ku + v;
    const uy = (bottom + 66 - ISO.oy) / ISO.kv - v;
    return Math.ceil(Math.min(ux, uy));
  }

  /** Centres the view on an art-pixel point (for screenshots and reviews). */
  lookAt(x: number, y: number) {
    this.focus = { x, y };
    this.layoutCamera();
  }

  snap(v: number) {
    return Math.round(v * this.zoom) / this.zoom;
  }

  setNight(on: boolean) {
    this.nightTarget = on ? 1 : 0;
  }

  replay() {
    this.startRound(true);
  }

  setMode(mode: Mode) {
    this.mode = mode;
    this.startRound(true);
  }

  private startRound(first: boolean) {
    this.round++;
    for (const p of Object.values(this.people)) {
      p.queue = [];
      p.t = 0;
      p.sprite.setVisible(true);
      p.show('idle-se', 0);
    }
    if (this.mode === 'walks') this.walkLoop();
    else this.story(first);
  }

  /** Review mode: each of them walks a square in front of the bench, so every direction shows. */
  private walkLoop() {
    const L = this.people.labib, M = this.people.mehezad;
    const sq: [number, number][] = [[14, -24], [58, -24], [58, 22], [14, 22]];
    const lap = (start: number): Action[] =>
      [1, 2, 3, 4].map((k) => {
        const [u, v] = sq[(start + k) % 4];
        return { kind: 'walk', u, v };
      });
    L.queue.push({ kind: 'place', u: sq[0][0], v: sq[0][1] }, ...lap(0), ...lap(0), { kind: 'sync', label: 'gone' });
    M.queue.push({ kind: 'place', u: sq[2][0], v: sq[2][1] }, ...lap(2), ...lap(2), { kind: 'sync', label: 'gone' });
  }

  /**
   * One visit: up the path hand in hand, turn to each other, sit, his arm over the bench back and
   * round her shoulders while she leans in, then up and away down the path together.
   */
  private story(first: boolean) {
    const L = this.people.labib, M = this.people.mehezad;
    const lane: Record<Who, number> = { labib: GAP / 2, mehezad: -GAP / 2 };
    const far = Math.min(320, Math.max(this.offPath(lane.labib), this.offPath(lane.mehezad)));
    const startU = first ? Math.min(far, 70) : far;
    L.queue.push({ kind: 'place', u: startU, v: lane.labib });
    M.queue.push({ kind: 'place', u: startU, v: lane.mehezad });
    const idle: [number, number][] = [[0, 1400], [1, 900], [0, 1200], [2, 120], [0, 600]];
    const face: [number, number][] = [[0, 700], [1, 700], [0, 400], [2, 120], [0, 500]];
    const sitIdle: [number, number][] = [[0, 900], [1, 900], [0, 700], [2, 120], [0, 600]];
    const standHold: [number, number][] = [[0, 700], [1, 800], [0, 500], [2, 120], [0, 400]];
    const hug: [number, number][] = [
      [0, 1100], [1, 1000], [0, 900], [3, 140], [0, 1000], [1, 1000], [2, 140], [0, 1200], [1, 1000],
    ];
    const hugIn = [0, 1, 2, 3, 4, 5];
    const both = (fn: (me: Who) => Action[]) => {
      L.queue.push(...fn('labib'));
      M.queue.push(...fn('mehezad'));
    };
    both((me) => [{ kind: 'walk', u: 0, v: lane[me], hold: true }, { kind: 'sync', label: 'arrive' }]);
    both(() => [
      { kind: 'hold', anim: 'idle-nw', frame: 0, ms: 350 },
      { kind: 'play', anim: 'turn-a', seq: [0, 1, 2], ms: 110 },
      { kind: 'loop', anim: 'face', pattern: face, ms: 1700 },
      { kind: 'play', anim: 'turn-b', seq: [0, 1, 2], ms: 110 },
      { kind: 'loop', anim: 'idle-se', pattern: idle, ms: 300 },
      { kind: 'sync', label: 'sit' },
      { kind: 'play', anim: 'sit-down', seq: [0, 1, 2, 3, 4], ms: 120 },
      { kind: 'loop', anim: 'sit-idle', pattern: sitIdle, ms: 1600 },
      { kind: 'sync', label: 'hug' },
    ]);
    // the embrace is one sprite drawn at Labib's place; Mehezad's own sprite steps aside meanwhile
    const hugMs = hug.reduce((s, [, ms]) => s + ms, 0);
    L.queue.push(
      { kind: 'play', anim: 'hug-in', seq: hugIn, ms: 150 },
      { kind: 'loop', anim: 'hug', pattern: hug, ms: hugMs },
      { kind: 'play', anim: 'hug-in', seq: [...hugIn].reverse(), ms: 130 },
      { kind: 'hold', anim: 'sit-idle', frame: 0, ms: 0 },
      { kind: 'sync', label: 'unhug' },
    );
    M.queue.push({ kind: 'visible', on: false }, { kind: 'sync', label: 'unhug' }, { kind: 'visible', on: true });
    both(() => [
      { kind: 'loop', anim: 'sit-idle', pattern: sitIdle, ms: 900 },
      { kind: 'sync', label: 'stand' },
      { kind: 'play', anim: 'sit-down', seq: [4, 3, 2, 1, 0], ms: 110 },
      { kind: 'loop', anim: 'stand-hold', pattern: standHold, ms: 1500 },
      { kind: 'sync', label: 'leave' },
    ]);
    const out = far + 6;
    both((me) => [{ kind: 'walk', u: out, v: lane[me], hold: true }, { kind: 'sync', label: 'gone' }]);
  }

  update(_time: number, deltaMs: number) {
    this.frameTimes.push(this.game.loop.rawDelta);
    if (this.frameTimes.length > 1200) this.frameTimes.splice(0, this.frameTimes.length - 1200);
    const dt = Math.min(deltaMs, 50) / 1000 * this.speed;
    this.clock += dt;
    this.updateNight(dt);
    this.updateSway();
    this.updateWater(dt);
    this.updatePeople(dt);
  }

  private updateNight(dt: number) {
    if (this.autoNight) {
      this.autoClock += dt;
      if (this.autoClock > 12) {
        this.autoClock = 0;
        this.nightTarget = this.nightTarget ? 0 : 1;
      }
    }
    const stepK = dt / NIGHT_FADE;
    this.night = this.nightTarget > this.night ? Math.min(1, this.night + stepK) : Math.max(0, this.night - stepK);
    const k = smooth(this.night);
    if (this.nightFx && this.nightPass) {
      this.nightPass.active = k > 0;
      if (k > 0) this.nightFx.set(nightMatrix(k));
    } else if (this.nightOverlay) {
      this.nightOverlay.setAlpha(k);
    }
    for (const { pool, halo, seed } of this.lamps) {
      pool.setAlpha(k * (0.92 + 0.08 * Math.sin(this.clock * 7.3 + seed) * Math.sin(this.clock * 3.1 + seed)));
      halo.setAlpha(Math.min(1, k * 1.1));
    }
    this.windows.forEach((w, i) => w.setAlpha(k * (i === 0 ? 1 : 0.45 + 0.08 * Math.sin(this.clock * 2.3 + i))));
    this.moon.setAlpha(k * (0.75 + 0.25 * Math.sin(this.clock * 1.7)));
    // fireflies drift a little above the grass: by the pond, over the beds and round the fountain
    const zones: [number, number, number][] = [[-30, 20, 45], [154, -164, 90], [356, -164, 55]];
    this.fireflies.forEach(({ img, seed }, i) => {
      const [zu, zv, r] = zones[i % zones.length];
      const t = this.clock * 0.18 + seed * 3.1;
      const u = zu + Math.sin(t * 1.3 + seed) * r + Math.sin(t * 0.7 + seed * 2) * r * 0.4;
      const v = zv + Math.sin(t * 1.1 + seed * 1.7) * r + Math.cos(t * 0.5 + seed) * r * 0.33;
      const p = scr(u, v);
      const lift = 8 + 6 * Math.sin(t * 2.1 + seed);
      img.setPosition(this.snap(p.x), this.snap(p.y - lift));
      img.setAlpha(k * Math.max(0, Math.sin(this.clock * (1.1 + seed * 0.13) + seed * 5)));
    });
  }

  private updateSway() {
    const t = this.clock;
    for (const s of this.sway) {
      const w = wind(t - s.phase);
      const lift = wind(t * 0.8 - s.phase + 2.1);
      s.img.setPosition(this.snap(s.x + w * s.amp), this.snap(s.y + lift * s.amp * 0.2));
    }
  }

  private updateWater(dt: number) {
    const pond = layout.pond;
    const day = 1 - smooth(this.night);
    for (const s of this.sparkles) {
      const age = this.clock - s.born;
      if (age > s.life) {
        s.born = this.clock + Math.random() * 0.8;
        s.life = 1.4 + Math.random() * 1.4;
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.72;
        s.x = pond.x + Math.cos(a) * pond.rx * r;
        s.y = Math.round(pond.y + Math.sin(a) * pond.ry * r);
        s.img.setAlpha(0);
        continue;
      }
      if (age < 0) continue;
      const p = age / s.life;
      s.img.setPosition(this.snap(s.x + p * 1.5), s.y).setAlpha(Math.sin(p * Math.PI) * 0.85 * day);
    }
    const f = layout.fountain;
    for (const s of this.fountainSparkles) {
      const age = this.clock - s.born;
      if (age > s.life) {
        s.born = this.clock + Math.random() * 0.5;
        s.life = 0.9 + Math.random() * 0.9;
        const a = Math.random() * Math.PI * 2, r = 0.35 + Math.sqrt(Math.random()) * 0.6;
        s.x = f.x + Math.cos(a) * f.rx * r;
        s.y = Math.round(f.y + Math.sin(a) * f.ry * r);
        s.img.setAlpha(0);
        continue;
      }
      if (age < 0) continue;
      const p = age / s.life;
      s.img.setPosition(this.snap(s.x + p), s.y).setAlpha(Math.sin(p * Math.PI) * 0.9 * day);
    }
    this.nextRipple -= dt;
    if (this.nextRipple <= 0) {
      this.nextRipple = 2.5 + Math.random() * 3;
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.6;
      const img = this.ripple?.img ?? this.add.image(0, 0, 'props', 'ripple-0').setDepth(2);
      if (!this.ripple) this.lightCam.ignore(img);
      img.setPosition(Math.round(pond.x + Math.cos(a) * pond.rx * r), Math.round(pond.y + Math.sin(a) * pond.ry * r)).setVisible(true);
      this.ripple = { img, born: this.clock };
    }
    if (this.ripple) {
      const k = Math.floor((this.clock - this.ripple.born) / 0.16);
      if (k > 5) this.ripple.img.setVisible(false);
      else this.ripple.img.setFrame(`ripple-${k}`);
    }
  }

  private updatePeople(dt: number) {
    const ppl = [this.people.labib, this.people.mehezad];
    const run = (p: Person, first: number) => {
      // run instant actions in the same frame so nothing pops for a frame
      for (let guard = 0; guard < 6; guard++) {
        const before = p.action;
        p.step(guard === 0 ? first : 0);
        if (p.action === before) break;
      }
    };
    for (const p of ppl) run(p, dt);
    const [a, b] = ppl;
    if (a.action?.kind === 'sync' && b.action?.kind === 'sync' && a.action.label === b.action.label) {
      const label = a.action.label;
      a.next();
      b.next();
      if (label === 'gone') this.startRound(false);
      for (const p of ppl) run(p, 0);
    }
    for (const p of ppl) {
      const { x, y } = scr(p.u, p.v);
      const sx = this.snap(x), sy = this.snap(y);
      p.sprite.setPosition(sx, sy).setFrame(p.frame).setDepth(y + 0.5);
      p.shadow.setPosition(sx, sy).setDepth(1);
    }
  }

  stats() {
    if (!this.people) return null; // still loading
    const ft = this.frameTimes.slice(-600);
    const sorted = [...ft].sort((x, y) => x - y);
    const avg = ft.reduce((s, v) => s + v, 0) / Math.max(1, ft.length);
    return {
      frames: ft.length,
      fps: Math.round(1000 / avg * 10) / 10,
      worstMs: Math.round(sorted[sorted.length - 1] ?? 0),
      p99Ms: Math.round(sorted[Math.floor(sorted.length * 0.99)] ?? 0),
      over20ms: ft.filter((v) => v > 20).length,
      over33ms: ft.filter((v) => v > 33.4).length,
      zoom: this.zoom,
      renderer: this.renderer.type === Phaser.WEBGL ? 'webgl' : 'canvas',
      night: Math.round(this.night * 100) / 100,
      mode: this.mode,
      labib: `${this.people.labib.action?.kind ?? '-'}:${this.people.labib.anim}`,
      mehezad: `${this.people.mehezad.action?.kind ?? '-'}:${this.people.mehezad.anim}`,
      round: this.round,
    };
  }
}
