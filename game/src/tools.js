// Bounce Lab — the tools. This module owns the mouse: grabbing and flinging
// bodies, drag-to-size spawning with a ghost preview, placing pins, ropes
// and springs, detonating bombs, stirring the vortex and erasing. It works
// through the engine's public surface only (bodies, joints, forces), and it
// exposes the transient bits the renderer needs (ghost, pending line, vortex
// centre, screen shake) as plain state.
import { Joint } from './engine.js';
import { makeBall, makeBoulder, makeCrate, makePlank, makeWedge } from './pieces.js';

export const TOOL_DEFS = [
  { id: 'drag', label: 'Drag', key: '1' },
  { id: 'ball', label: 'Ball', key: '2' },
  { id: 'crate', label: 'Crate', key: '3' },
  { id: 'plank', label: 'Plank', key: '4' },
  { id: 'wedge', label: 'Wedge', key: '5' },
  { id: 'boulder', label: 'Boulder', key: '6' },
  { id: 'pin', label: 'Pin', key: '7' },
  { id: 'rope', label: 'Rope', key: '8' },
  { id: 'spring', label: 'Spring', key: '9' },
  { id: 'bomb', label: 'Bomb', key: '0' },
  { id: 'vortex', label: 'Vortex', key: 'Q' },
  { id: 'eraser', label: 'Eraser', key: 'E' },
];

const SPAWN_TOOLS = new Set(['ball', 'crate', 'plank', 'wedge', 'boulder']);
const BOMB_RADIUS = 200;
const VORTEX_RADIUS = 225;

function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}

export class Lab {
  constructor(world, canvas, sound, particles) {
    this.world = world;
    this.canvas = canvas;
    this.sound = sound;
    this.particles = particles;
    this.tool = 'drag';
    this.mouse = { x: 0, y: 0, down: false, inside: false };
    this.samples = []; // recent mouse positions, for the fling velocity
    this.grab = null; // { body, localX, localY }
    this.spawnDrag = null; // { tool, x0, y0, x1, y1 }
    this.pending = null; // first anchor of a rope/spring: { body|null, x, y }
    this.vortex = null; // { x, y } while the vortex tool is held down
    this.shake = 0;
    this.time = 0;
    this.onChange = null; // called when the tool or counts change (stats)
    this.attach();
  }

  attach() {
    const canvas = this.canvas;
    canvas.addEventListener('pointerdown', (event) => this.pointerDown(event));
    canvas.addEventListener('pointermove', (event) => this.pointerMove(event));
    canvas.addEventListener('pointerup', (event) => this.pointerUp(event));
    canvas.addEventListener('pointercancel', () => this.pointerUp(null));
    canvas.addEventListener('pointerleave', () => {
      this.mouse.inside = false;
    });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.pending = null;
    });
  }

  setTool(tool) {
    this.tool = tool;
    this.pending = null;
    this.spawnDrag = null;
    if (this.onChange !== null) this.onChange();
  }

  eventPoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (this.canvas.width / rect.width),
      y: (event.clientY - rect.top) * (this.canvas.height / rect.height),
    };
  }

  pointerDown(event) {
    this.sound.unlock();
    const point = this.eventPoint(event);
    this.mouse.x = point.x;
    this.mouse.y = point.y;
    this.mouse.down = true;
    this.mouse.inside = true;
    this.samples = [{ x: point.x, y: point.y, t: performance.now() }];
    this.canvas.setPointerCapture?.(event.pointerId);

    switch (this.tool) {
      case 'drag': {
        const body = this.world.bodyAt(point.x, point.y);
        if (body !== null) {
          body.wake();
          const local = body.toLocal(point.x, point.y);
          this.grab = { body, localX: local.x, localY: local.y };
        }
        break;
      }
      case 'pin': {
        const near = this.world.jointAt(point.x, point.y, 12);
        if (near !== null && near.kind === 'pin') {
          this.world.removeJoint(near);
          this.sound.click();
          break;
        }
        const body = this.world.bodyAt(point.x, point.y);
        if (body !== null) {
          body.wake();
          this.world.addJoint(new Joint('pin', body, null, point, point));
          this.sound.click();
        }
        break;
      }
      case 'rope':
      case 'spring': {
        this.placeJointAnchor(point);
        break;
      }
      case 'bomb': {
        this.explode(point.x, point.y);
        break;
      }
      case 'vortex': {
        this.vortex = { x: point.x, y: point.y };
        break;
      }
      case 'eraser': {
        this.eraseAt(point.x, point.y);
        break;
      }
      default: {
        if (SPAWN_TOOLS.has(this.tool)) {
          this.spawnDrag = { tool: this.tool, x0: point.x, y0: point.y, x1: point.x, y1: point.y };
        }
        break;
      }
    }
    if (this.onChange !== null) this.onChange();
  }

  pointerMove(event) {
    const point = this.eventPoint(event);
    this.mouse.x = point.x;
    this.mouse.y = point.y;
    this.mouse.inside = true;
    this.samples.push({ x: point.x, y: point.y, t: performance.now() });
    if (this.samples.length > 14) this.samples.shift();
    if (this.spawnDrag !== null) {
      this.spawnDrag.x1 = point.x;
      this.spawnDrag.y1 = point.y;
    }
    if (this.vortex !== null) {
      this.vortex.x = point.x;
      this.vortex.y = point.y;
    }
    if (this.mouse.down && this.tool === 'eraser') this.eraseAt(point.x, point.y);
  }

  pointerUp(event) {
    this.mouse.down = false;
    if (this.grab !== null) {
      const fling = this.mouseVelocity();
      const body = this.grab.body;
      body.wake();
      body.vx = clamp(fling.x, -2400, 2400);
      body.vy = clamp(fling.y, -2400, 2400);
      this.grab = null;
    }
    if (this.spawnDrag !== null) {
      this.finishSpawn(this.spawnDrag);
      this.spawnDrag = null;
    }
    this.vortex = null;
    if (event !== null && this.onChange !== null) this.onChange();
  }

  mouseVelocity() {
    if (this.samples.length < 2) return { x: 0, y: 0 };
    const newest = this.samples[this.samples.length - 1];
    let oldest = this.samples[0];
    for (const sample of this.samples) {
      if (newest.t - sample.t <= 90) {
        oldest = sample;
        break;
      }
    }
    const dt = (newest.t - oldest.t) / 1000;
    if (dt < 0.01) return { x: 0, y: 0 };
    return { x: (newest.x - oldest.x) / dt, y: (newest.y - oldest.y) / dt };
  }

  placeJointAnchor(point) {
    const body = this.world.bodyAt(point.x, point.y);
    if (this.pending === null) {
      this.pending = { body, x: point.x, y: point.y };
      this.sound.click();
      return;
    }
    const first = this.pending;
    this.pending = null;
    if (first.body === null && body === null) return;
    if (first.body !== null && body === first.body) return;
    const dist = Math.hypot(point.x - first.x, point.y - first.y);
    let joint;
    if (first.body !== null && body !== null) {
      joint = new Joint(this.tool, first.body, body, first, point, {
        length: Math.max(this.tool === 'rope' ? 16 : 8, dist),
      });
    } else if (first.body !== null) {
      joint = new Joint(this.tool, first.body, null, first, point, {
        length: Math.max(this.tool === 'rope' ? 16 : 8, dist),
      });
    } else {
      joint = new Joint(this.tool, body, null, point, first, {
        length: Math.max(this.tool === 'rope' ? 16 : 8, dist),
      });
    }
    if (joint.a.invMass > 0) joint.a.wake();
    if (joint.b !== null) joint.b.wake();
    this.world.addJoint(joint);
    if (this.tool === 'spring') this.sound.spring();
    else this.sound.click();
  }

  finishSpawn(drag) {
    const dx = drag.x1 - drag.x0;
    const dy = drag.y1 - drag.y0;
    const dist = Math.hypot(dx, dy);
    let body = null;
    switch (drag.tool) {
      case 'ball': {
        const r = dist < 6 ? 22 : clamp(dist, 12, 56);
        body = makeBall(drag.x0, drag.y0, r);
        break;
      }
      case 'boulder': {
        const r = dist < 6 ? 40 : clamp(dist, 26, 80);
        body = makeBoulder(drag.x0, drag.y0, r);
        break;
      }
      case 'crate': {
        const size = dist < 6 ? 44 : clamp(dist * 1.15, 26, 112);
        body = makeCrate(drag.x0, drag.y0, size);
        break;
      }
      case 'plank': {
        const length = dist < 8 ? 150 : clamp(dist, 48, 340);
        const angle = dist < 8 ? 0 : Math.atan2(dy, dx);
        body = makePlank((drag.x0 + drag.x1) / 2, (drag.y0 + drag.y1) / 2, length, angle);
        break;
      }
      case 'wedge': {
        const width = dist < 8 ? 96 : clamp(dist * 1.5, 46, 180);
        body = makeWedge((drag.x0 + drag.x1) / 2, (drag.y0 + drag.y1) / 2, width, width * 0.62);
        if (dx < 0) body.angle = Math.PI;
        break;
      }
      default:
        break;
    }
    if (body !== null) {
      this.world.addBody(body);
      this.sound.pop();
    }
  }

  explode(x, y) {
    for (const body of this.world.bodies) {
      if (body.invMass === 0) continue;
      const dx = body.x - x;
      const dy = body.y - y;
      const d = Math.hypot(dx, dy);
      const reach = BOMB_RADIUS + (body.shape.kind === 'circle' ? body.shape.radius : body.shape.boundR);
      if (d > reach) continue;
      const falloff = clamp(1 - d / (reach + 30), 0.15, 1);
      const ux = d > 1 ? dx / d : 0;
      const uy = d > 1 ? dy / d : -1;
      const dv = 920 * falloff + 90;
      body.wake();
      body.applyImpulse(
        (ux * dv) / body.invMass,
        (uy * dv - 130 * falloff) / body.invMass,
        dx * 0.25,
        dy * 0.25,
      );
    }
    this.particles.burst(x, y, 30, ['#ff9f43', '#ee5253', '#576574', '#f7d794'], 640);
    this.particles.puff(x, y + 6, 8);
    this.shake = 15;
    this.sound.boom();
  }

  eraseAt(x, y) {
    const joint = this.world.jointAt(x, y, 11);
    if (joint !== null) {
      this.world.removeJoint(joint);
      this.sound.click();
      return;
    }
    const body = this.world.bodyAt(x, y);
    if (body !== null) {
      this.particles.puff(body.x, body.y, 7);
      this.world.removeBody(body);
      this.sound.click();
    }
  }

  /** Forces applied once per fixed step, before the world steps. */
  applyForces() {
    if (this.grab !== null) {
      const body = this.grab.body;
      if (!this.world.bodies.includes(body)) {
        this.grab = null;
      } else {
        body.wake();
        const point = body.toWorld(this.grab.localX, this.grab.localY);
        const pv = body.pointVelocity(point.x - body.x, point.y - body.y);
        const wantX = clamp((this.mouse.x - point.x) * 15, -2300, 2300);
        const wantY = clamp((this.mouse.y - point.y) * 15, -2300, 2300);
        const close = 0.38;
        body.applyImpulse(
          ((wantX - pv.x) * close) / body.invMass,
          ((wantY - pv.y) * close) / body.invMass,
          point.x - body.x,
          point.y - body.y,
        );
        body.va *= 0.8;
      }
    }
    if (this.vortex !== null) {
      const cx = this.vortex.x;
      const cy = this.vortex.y;
      for (const body of this.world.bodies) {
        if (body.invMass === 0) continue;
        const dx = body.x - cx;
        const dy = body.y - cy;
        const d = Math.hypot(dx, dy);
        if (d > VORTEX_RADIUS || d < 6) continue;
        const falloff = 1 - d / VORTEX_RADIUS;
        const tx = dy / d;
        const ty = -dx / d;
        const mass = 1 / body.invMass;
        body.fx += (tx * 3100 * falloff - (dx / d) * 620 * falloff) * mass;
        body.fy += (ty * 3100 * falloff - (dy / d) * 620 * falloff) * mass;
        body.wake();
      }
      if (Math.random() < 0.75) {
        const a = Math.random() * Math.PI * 2;
        const r = 40 + Math.random() * 130;
        this.particles.swirl(cx + Math.cos(a) * r, cy + Math.sin(a) * r, -Math.sin(a) * 260, Math.cos(a) * 260);
      }
    }
  }

  update(dt) {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 30);
  }

  setGravity(name) {
    const vectors = {
      down: { x: 0, y: 1600 },
      up: { x: 0, y: -1600 },
      left: { x: -1600, y: 0 },
      right: { x: 1600, y: 0 },
      zero: { x: 0, y: 0 },
    };
    this.world.gravity = vectors[name] ?? vectors.down;
    this.world.wakeAll();
  }

  clearDynamics() {
    for (const body of [...this.world.bodies]) {
      if (!body.isStatic) this.world.removeBody(body);
    }
    this.world.joints.length = 0;
    this.grab = null;
    this.pending = null;
  }

  dynamicCount() {
    let n = 0;
    for (const body of this.world.bodies) if (!body.isStatic) n += 1;
    return n;
  }

  /** The renderer's view state for this frame. */
  view(particles) {
    return {
      particles,
      shake: this.shake,
      time: this.time,
      ghost: this.currentGhost(),
      pendingLine: this.pending === null
        ? null
        : { x1: this.pending.x, y1: this.pending.y, x2: this.mouse.x, y2: this.mouse.y },
      vortex: this.vortex,
    };
  }

  currentGhost() {
    if (this.spawnDrag === null) return null;
    const drag = this.spawnDrag;
    const dx = drag.x1 - drag.x0;
    const dy = drag.y1 - drag.y0;
    const dist = Math.hypot(dx, dy);
    switch (drag.tool) {
      case 'ball':
        return { kind: 'circle', x: drag.x0, y: drag.y0, r: dist < 6 ? 22 : clamp(dist, 12, 56), color: '#ff6b5e' };
      case 'boulder':
        return { kind: 'circle', x: drag.x0, y: drag.y0, r: dist < 6 ? 40 : clamp(dist, 26, 80), color: '#8d99ae' };
      case 'crate': {
        const size = dist < 6 ? 44 : clamp(dist * 1.15, 26, 112);
        return { kind: 'rect', x: drag.x0, y: drag.y0, w: size, h: size, angle: 0, color: '#d9a05b' };
      }
      case 'plank': {
        const length = dist < 8 ? 150 : clamp(dist, 48, 340);
        const angle = dist < 8 ? 0 : Math.atan2(dy, dx);
        return {
          kind: 'rect',
          x: (drag.x0 + drag.x1) / 2,
          y: (drag.y0 + drag.y1) / 2,
          w: length,
          h: 16,
          angle,
          color: '#e3b778',
        };
      }
      case 'wedge': {
        const width = dist < 8 ? 96 : clamp(dist * 1.5, 46, 180);
        return {
          kind: 'wedge',
          x: (drag.x0 + drag.x1) / 2,
          y: (drag.y0 + drag.y1) / 2,
          w: width,
          h: width * 0.62,
          angle: dx < 0 ? Math.PI : 0,
          color: '#2ec4b6',
        };
      }
      default:
        return null;
    }
  }
}
