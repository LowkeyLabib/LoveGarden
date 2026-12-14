import Phaser from 'phaser';
import { CornerScene } from './scene';

const stage = document.getElementById('stage') as HTMLDivElement;
const dpr = () => Math.min(window.devicePixelRatio || 1, 3);
const deviceSize = () => ({
  w: Math.max(1, Math.round(stage.clientWidth * dpr())),
  h: Math.max(1, Math.round(stage.clientHeight * dpr())),
});

const start = deviceSize();
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: stage,
  width: start.w,
  height: start.h,
  backgroundColor: '#3f5f37',
  pixelArt: true,
  antialias: false,
  roundPixels: false,
  banner: false,
  // The canvas is sized in device pixels and shown at CSS size, so art pixels stay sharp on phones.
  scale: { mode: Phaser.Scale.NONE, zoom: 1 / dpr() },
  fps: { target: 60, smoothStep: true },
  render: { powerPreference: 'high-performance' },
  scene: [CornerScene],
});

let pending = 0;
window.addEventListener('resize', () => {
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(() => {
    const s = deviceSize();
    game.scale.setZoom(1 / dpr());
    game.scale.resize(s.w, s.h);
  });
});

const scene = () => game.scene.getScene('corner') as CornerScene | null;
const params = new URLSearchParams(location.search);
const hud = document.getElementById('hud') as HTMLDivElement;
const fpsText = document.getElementById('fps') as HTMLSpanElement;
const buttons = {
  day: document.getElementById('day') as HTMLButtonElement,
  night: document.getElementById('night') as HTMLButtonElement,
  auto: document.getElementById('auto') as HTMLButtonElement,
  replay: document.getElementById('replay') as HTMLButtonElement,
  walks: document.getElementById('walks') as HTMLButtonElement,
  zoomIn: document.getElementById('zoom-in') as HTMLButtonElement,
  zoomOut: document.getElementById('zoom-out') as HTMLButtonElement,
};
const mark = () => {
  const s = scene();
  if (!s) return;
  buttons.day.setAttribute('aria-pressed', String(!s.autoNight && s.nightTarget === 0));
  buttons.night.setAttribute('aria-pressed', String(!s.autoNight && s.nightTarget === 1));
  buttons.auto.setAttribute('aria-pressed', String(s.autoNight));
  buttons.walks.setAttribute('aria-pressed', String(s.mode === 'walks'));
};
buttons.day.onclick = () => { const s = scene(); if (s) { s.autoNight = false; s.setNight(false); mark(); } };
buttons.night.onclick = () => { const s = scene(); if (s) { s.autoNight = false; s.setNight(true); mark(); } };
buttons.auto.onclick = () => { const s = scene(); if (s) { s.autoNight = !s.autoNight; mark(); } };
buttons.replay.onclick = () => scene()?.replay();
buttons.walks.onclick = () => { const s = scene(); if (s) { s.setMode(s.mode === 'walks' ? 'story' : 'walks'); mark(); } };
buttons.zoomIn.onclick = () => scene()?.zoomBy(1);
buttons.zoomOut.onclick = () => scene()?.zoomBy(-1);
if (params.get('hud') === '0') hud.hidden = true;

game.events.once('ready', () => {
  const s = scene();
  if (!s) return;
  if (params.get('night') === '1') { s.night = 1; s.nightTarget = 1; }
  if (params.get('mode') === 'walks') s.setMode('walks');
  const speed = Number(params.get('speed'));
  if (speed > 0) s.speed = speed;
  mark();
  window.setInterval(() => {
    const st = s.stats();
    if (!st) return;
    fpsText.textContent = `${Math.round(st.fps)} fps · worst ${st.worstMs} ms`;
  }, 500);
});

declare global {
  interface Window { gardenPreview: unknown }
}
window.gardenPreview = {
  stats: () => scene()?.stats(),
  resetStats: () => { const s = scene(); if (s) s.frameTimes.length = 0; },
  setNight: (on: boolean, instant = false) => {
    const s = scene();
    if (!s) return;
    s.autoNight = false;
    s.setNight(on);
    if (instant) s.night = on ? 1 : 0;
    mark();
  },
  replay: () => scene()?.replay(),
  setMode: (mode: 'story' | 'walks') => { scene()?.setMode(mode); mark(); },
  zoomBy: (step: number) => scene()?.zoomBy(step),
  lookAt: (x: number, y: number) => scene()?.lookAt(x, y),
};
