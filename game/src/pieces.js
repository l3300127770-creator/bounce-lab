// Bounce Lab — the pieces. One factory per kind of thing a player can drop
// into the lab, shared by the preset scenes and the spawn tools so a crate
// from a scene and a crate from the toolbar are the same crate. Colours are
// chosen here; the renderer reads body.tag to decide the details it draws.
import { Body, boxShape, circleShape, wedgeShape } from './engine.js';

export function makeBall(x, y, radius) {
  return new Body(circleShape(radius), {
    x,
    y,
    density: 1,
    friction: 0.35,
    restitution: 0.42,
    tag: 'ball',
    color: '#ff6b5e',
  });
}

export function makeBoulder(x, y, radius) {
  return new Body(circleShape(radius), {
    x,
    y,
    density: 2.4,
    friction: 0.85,
    restitution: 0.12,
    tag: 'boulder',
    color: '#8d99ae',
  });
}

export function makeCrate(x, y, size) {
  return new Body(boxShape(size, size), {
    x,
    y,
    density: 0.9,
    friction: 0.72,
    restitution: 0.05,
    tag: 'crate',
    color: '#d9a05b',
  });
}

export function makePlank(x, y, length, angle = 0) {
  return new Body(boxShape(length, 16), {
    x,
    y,
    angle,
    density: 0.8,
    friction: 0.62,
    restitution: 0.05,
    tag: 'plank',
    color: '#e3b778',
  });
}

export function makeWedge(x, y, width, height) {
  return new Body(wedgeShape(width, height), {
    x,
    y,
    density: 0.9,
    friction: 0.5,
    restitution: 0.08,
    tag: 'wedge',
    color: '#2ec4b6',
  });
}

export function makeDomino(x, y) {
  return new Body(boxShape(13, 62), {
    x,
    y,
    density: 1,
    friction: 0.32,
    restitution: 0.04,
    tag: 'domino',
    color: '#fdfdf8',
  });
}
