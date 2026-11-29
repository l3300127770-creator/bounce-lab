// Bounce Lab — bootstrap and frame loop. Wires the toolbar to the tools,
// runs the world at a fixed 60 steps a second (two substeps inside the
// engine) no matter the display's refresh rate, plays the synthesized
// sounds the impacts ask for, and keeps the stats readout honest. With a
// ?shot= query it instead stages one deterministic frame for the maker's
// screenshots and holds it.
import { World } from './engine.js';
import { loadScene } from './scenes.js';
import { render } from './render.js';
import { Lab, TOOL_DEFS } from './tools.js';
import { Particles } from './particles.js';
import { SoundKit } from './audio.js';
import { stageShot } from './shots.js';

const STEP = 1 / 60;

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const titleCard = document.getElementById('title-card');
const statsEl = document.getElementById('stats');

const world = new World();
const particles = new Particles();
const sound = new SoundKit();
const lab = new Lab(world, canvas, sound, particles);

let paused = false;
let slowmo = false;
let currentScene = 'tower';

const params = new URLSearchParams(window.location.search);
const shotMode = params.has('shot');

function hideTitle() {
  titleCard.classList.add('hidden');
}

function showTitle() {
  titleCard.classList.remove('hidden');
}

titleCard.addEventListener('pointerdown', () => {
  sound.unlock();
  hideTitle();
});

// --- toolbar wiring ---------------------------------------------------------

const toolButtons = new Map();
for (const button of document.querySelectorAll('[data-tool]')) {
  toolButtons.set(button.dataset.tool, button);
  button.addEventListener('click', () => {
    sound.unlock();
    sound.click();
    lab.setTool(button.dataset.tool);
    markTool();
  });
}

function markTool() {
  for (const [tool, button] of toolButtons) {
    button.classList.toggle('active', tool === lab.tool);
  }
  canvas.style.cursor = lab.tool === 'drag' ? 'grab' : 'crosshair';
}

lab.onChange = () => {
  markTool();
  updateStats();
};

for (const button of document.querySelectorAll('[data-scene]')) {
  button.addEventListener('click', () => {
    sound.unlock();
    sound.click();
    currentScene = button.dataset.scene;
    loadScene(world, currentScene);
    paused = false;
    document.getElementById('btn-pause').textContent = 'Pause';
    hideTitle();
    updateStats();
  });
}

for (const button of document.querySelectorAll('[data-gravity]')) {
  button.addEventListener('click', () => {
    sound.unlock();
    sound.click();
    lab.setGravity(button.dataset.gravity);
    for (const other of document.querySelectorAll('[data-gravity]')) {
      other.classList.toggle('active', other === button);
    }
  });
}

const pauseButton = document.getElementById('btn-pause');
pauseButton.addEventListener('click', () => {
  paused = !paused;
  pauseButton.textContent = paused ? 'Play' : 'Pause';
  pauseButton.classList.toggle('active', paused);
});

const slowButton = document.getElementById('btn-slow');
slowButton.addEventListener('click', () => {
  slowmo = !slowmo;
  slowButton.classList.toggle('active', slowmo);
});

document.getElementById('btn-clear').addEventListener('click', () => {
  sound.click();
  lab.clearDynamics();
  updateStats();
});

const soundButton = document.getElementById('btn-sound');
soundButton.addEventListener('click', () => {
  sound.unlock();
  sound.enabled = !sound.enabled;
  soundButton.textContent = sound.enabled ? 'Sound on' : 'Muted';
  soundButton.classList.toggle('active', !sound.enabled);
});

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  const key = event.key.toLowerCase();
  if (key === ' ') {
    event.preventDefault();
    pauseButton.click();
    return;
  }
  for (const def of TOOL_DEFS) {
    if (def.key.toLowerCase() === key) {
      lab.setTool(def.id);
      markTool();
      updateStats();
      return;
    }
  }
});

// --- stats ------------------------------------------------------------------

let lastStats = '';
function updateStats() {
  const toolDef = TOOL_DEFS.find((def) => def.id === lab.tool);
  const text = `Objects ${lab.dynamicCount()} · Joints ${world.joints.length} · Tool: ${toolDef.label}${paused ? ' · Paused' : ''}${slowmo ? ' · Slow-mo' : ''}`;
  if (text !== lastStats) {
    lastStats = text;
    statsEl.textContent = text;
  }
}

// --- go ---------------------------------------------------------------------

if (shotMode) {
  const staged = stageShot(world, params.get('shot') ?? 'start');
  if (!staged.title) hideTitle();
  else showTitle();
  statsEl.textContent = `Objects ${lab.dynamicCount()} · Joints ${world.joints.length} · Tool: Drag`;
  render(ctx, world, lab.view(particles));
  window.__bounceLabReady = true;
} else {
  loadScene(world, currentScene);
  markTool();
  updateStats();
  let last = performance.now();
  let accumulator = 0;
  const frame = (now) => {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.06) dt = 0.06;
    if (!paused) {
      accumulator += dt * (slowmo ? 0.35 : 1);
      let steps = 0;
      let loudest = 0;
      while (accumulator >= STEP && steps < 3) {
        lab.applyForces();
        world.step(STEP);
        for (const impact of world.impacts) {
          if (impact.strength > loudest) loudest = impact.strength;
        }
        accumulator -= STEP;
        steps += 1;
      }
      if (steps === 3) accumulator = 0;
      if (loudest > 0) sound.thud(loudest);
      particles.update(dt * (slowmo ? 0.35 : 1));
      lab.update(dt);
    }
    render(ctx, world, lab.view(particles));
    updateStats();
  };
  requestAnimationFrame(frame);
}
