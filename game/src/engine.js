// Bounce Lab — the physics engine.
//
// A small rigid-body engine written for this game: circles and convex
// polygons, a spatial-hash broadphase, SAT narrowphase, a sequential-impulse
// solver with warm starting, Coulomb friction, restitution, body sleeping,
// and four joint kinds (pin, rope, rod, spring). It knows nothing about the
// DOM, canvas or input, so it can be stepped from a test harness as easily as
// from the game's frame loop. Units are pixels, seconds and radians; the y
// axis points down, as canvas coordinates do.

// ---------------------------------------------------------------------------
// Shapes. A polygon's local vertices are stored wound so their shoelace sum
// is positive in y-down coordinates, which makes (dy, -dx) the outward normal
// of every edge. Vertices are centred on the polygon's centroid.
// ---------------------------------------------------------------------------

let nextBodyId = 1;
let nextJointId = 1;

function polygonAreaAndCentroid(verts) {
  let area2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < verts.length; i += 1) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const cross = a.x * b.y - b.x * a.y;
    area2 += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  const area = area2 / 2;
  return { area, cx: cx / (6 * area), cy: cy / (6 * area) };
}

/**
 * The polar second moment of a polygon about its centroid, per unit density:
 * the integral of r^2 over the polygon's area (so a body's moment of inertia
 * is this times its density). For a w x h box this is area * (w^2 + h^2) / 12.
 */
function polygonInertiaPerDensity(verts) {
  let sum = 0;
  for (let i = 0; i < verts.length; i += 1) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const cross = a.x * b.y - b.x * a.y;
    sum += cross * (a.x * a.x + a.x * b.x + b.x * b.x + a.y * a.y + a.y * b.y + b.y * b.y);
  }
  return sum / 12;
}

function makePolygonShape(points) {
  const verts = points.map((p) => ({ x: p.x, y: p.y }));
  let measure = polygonAreaAndCentroid(verts);
  if (measure.area < 0) {
    verts.reverse();
    measure = polygonAreaAndCentroid(verts);
  }
  for (const v of verts) {
    v.x -= measure.cx;
    v.y -= measure.cy;
  }
  const normals = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let boundR = 0;
  for (let i = 0; i < verts.length; i += 1) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const len = Math.hypot(ex, ey) || 1;
    normals.push({ x: ey / len, y: -ex / len });
    minX = Math.min(minX, a.x);
    maxX = Math.max(maxX, a.x);
    minY = Math.min(minY, a.y);
    maxY = Math.max(maxY, a.y);
    boundR = Math.max(boundR, Math.hypot(a.x, a.y));
  }
  return {
    kind: 'poly',
    verts,
    normals,
    area: measure.area,
    inertiaPerDensity: polygonInertiaPerDensity(verts),
    localMin: { x: minX, y: minY },
    localMax: { x: maxX, y: maxY },
    boundR,
  };
}

/** An axis-aligned box polygon centred on the origin. */
export function boxShape(width, height) {
  const hw = width / 2;
  const hh = height / 2;
  return makePolygonShape([
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ]);
}

/** A right-triangle wedge: tall edge on the right, slope falling to the left. */
export function wedgeShape(width, height) {
  return makePolygonShape([
    { x: -width / 2, y: height / 2 },
    { x: width / 2, y: height / 2 },
    { x: width / 2, y: -height / 2 },
  ]);
}

export function circleShape(radius) {
  return { kind: 'circle', radius };
}

// ---------------------------------------------------------------------------
// Bodies.
// ---------------------------------------------------------------------------

export class Body {
  constructor(shape, options = {}) {
    this.id = nextBodyId;
    nextBodyId += 1;
    this.shape = shape;
    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    this.angle = options.angle ?? 0;
    this.vx = 0;
    this.vy = 0;
    this.va = 0; // angular velocity
    this.fx = 0; // force accumulated for the current step
    this.fy = 0;
    this.isStatic = options.static === true;
    this.friction = options.friction ?? 0.55;
    this.restitution = options.restitution ?? 0.08;
    this.tag = options.tag ?? 'shape';
    this.color = options.color ?? '#ffd166';
    this.sleeping = false;
    this.sleepTime = 0;
    this.contacts = new Set(); // ids of bodies touched last step (wake-on-remove)
    this.aabb = { minX: 0, minY: 0, maxX: 0, maxY: 0 };

    const density = options.density ?? 1;
    if (this.isStatic) {
      this.invMass = 0;
      this.invInertia = 0;
    } else if (shape.kind === 'circle') {
      const mass = density * Math.PI * shape.radius * shape.radius * 0.01;
      this.invMass = 1 / mass;
      this.invInertia = 1 / (0.5 * mass * shape.radius * shape.radius);
    } else {
      const mass = density * shape.area * 0.01;
      this.invMass = 1 / mass;
      this.invInertia = 1 / (shape.inertiaPerDensity * density * 0.01);
    }
    this.updateAabb();
  }

  get mass() {
    return this.invMass === 0 ? Infinity : 1 / this.invMass;
  }

  /** Local point -> world point. */
  toWorld(lx, ly) {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    return { x: this.x + lx * c - ly * s, y: this.y + lx * s + ly * c };
  }

  /** World point -> local point. */
  toLocal(wx, wy) {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    const dx = wx - this.x;
    const dy = wy - this.y;
    return { x: dx * c + dy * s, y: -dx * s + dy * c };
  }

  /** Velocity of the material point at world offset (rx, ry) from the centre. */
  pointVelocity(rx, ry) {
    return { x: this.vx - this.va * ry, y: this.vy + this.va * rx };
  }

  applyImpulse(ix, iy, rx, ry) {
    // A sleeping body is frozen: impulses do not move it (it is woken first
    // by the impact checks in the world step). This keeps resting stacks
    // from storing up velocity they never integrate.
    if (this.sleeping) return;
    this.vx += ix * this.invMass;
    this.vy += iy * this.invMass;
    this.va += (rx * iy - ry * ix) * this.invInertia;
  }

  wake() {
    this.sleeping = false;
    this.sleepTime = 0;
  }

  updateAabb() {
    const shape = this.shape;
    if (shape.kind === 'circle') {
      this.aabb.minX = this.x - shape.radius;
      this.aabb.maxX = this.x + shape.radius;
      this.aabb.minY = this.y - shape.radius;
      this.aabb.maxY = this.y + shape.radius;
      return;
    }
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    const c = Math.abs(cos);
    const s = Math.abs(sin);
    const w = shape.localMax.x - shape.localMin.x;
    const h = shape.localMax.y - shape.localMin.y;
    const cx = (shape.localMax.x + shape.localMin.x) / 2;
    const cy = (shape.localMax.y + shape.localMin.y) / 2;
    const ex = (w / 2) * c + (h / 2) * s;
    const ey = (w / 2) * s + (h / 2) * c;
    const wx = this.x + cx * cos - cy * sin;
    const wy = this.y + cx * sin + cy * cos;
    this.aabb.minX = wx - ex;
    this.aabb.maxX = wx + ex;
    this.aabb.minY = wy - ey;
    this.aabb.maxY = wy + ey;
  }
}

// ---------------------------------------------------------------------------
// Narrowphase. Each test returns a list of contacts { x, y, nx, ny, pen }
// with the normal pointing from body A to body B, or an empty list. Closest
// point tests for circles; SAT plus vertex containment for polygons.
// ---------------------------------------------------------------------------

function collideCircleCircle(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rSum = a.shape.radius + b.shape.radius;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rSum * rSum) return [];
  const d = Math.sqrt(d2);
  const nx = d > 1e-9 ? dx / d : 1;
  const ny = d > 1e-9 ? dy / d : 0;
  const pen = rSum - d;
  return [{
    x: a.x + nx * (a.shape.radius - pen / 2),
    y: a.y + ny * (a.shape.radius - pen / 2),
    nx,
    ny,
    pen,
  }];
}

function collideCirclePoly(circle, poly) {
  // Work in the polygon's local frame; the returned normal points from the
  // polygon toward the circle.
  const centre = poly.toLocal(circle.x, circle.y);
  const verts = poly.shape.verts;
  const normals = poly.shape.normals;
  const r = circle.shape.radius;
  let bestSep = -Infinity;
  let bestEdge = 0;
  for (let i = 0; i < verts.length; i += 1) {
    const sep = normals[i].x * (centre.x - verts[i].x) + normals[i].y * (centre.y - verts[i].y);
    if (sep > r) return [];
    if (sep > bestSep) {
      bestSep = sep;
      bestEdge = i;
    }
  }
  const a = verts[bestEdge];
  const b = verts[(bestEdge + 1) % verts.length];
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const len2 = ex * ex + ey * ey;
  let t = len2 > 0 ? ((centre.x - a.x) * ex + (centre.y - a.y) * ey) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const worldPoint = poly.toWorld(a.x + ex * t, a.y + ey * t);
  const n = normals[bestEdge];
  const cos = Math.cos(poly.angle);
  const sin = Math.sin(poly.angle);
  return [{
    x: worldPoint.x,
    y: worldPoint.y,
    nx: n.x * cos - n.y * sin,
    ny: n.x * sin + n.y * cos,
    pen: r - bestSep,
  }];
}

function pointInPolygon(px, py, poly, eps) {
  const local = poly.toLocal(px, py);
  const verts = poly.shape.verts;
  const normals = poly.shape.normals;
  let depth = Infinity;
  for (let i = 0; i < verts.length; i += 1) {
    const sep = normals[i].x * (local.x - verts[i].x) + normals[i].y * (local.y - verts[i].y);
    if (sep > eps) return -1;
    depth = Math.min(depth, -sep);
  }
  return depth;
}

function segmentIntersection(p1, p2, p3, p4) {
  const d1x = p2.x - p1.x;
  const d1y = p2.y - p1.y;
  const d2x = p4.x - p3.x;
  const d2y = p4.y - p3.y;
  const denom = d1x * d2y - d1y * d2x;
  if (Math.abs(denom) < 1e-12) return null;
  const t = ((p3.x - p1.x) * d2y - (p3.y - p1.y) * d2x) / denom;
  const u = ((p3.x - p1.x) * d1y - (p3.y - p1.y) * d1x) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: p1.x + d1x * t, y: p1.y + d1y * t };
}

function projectOnto(shape, body, nx, ny) {
  if (shape.kind === 'circle') {
    const c = body.x * nx + body.y * ny;
    return [c - shape.radius, c + shape.radius];
  }
  let min = Infinity;
  let max = -Infinity;
  for (const v of shape.verts) {
    const w = body.toWorld(v.x, v.y);
    const d = w.x * nx + w.y * ny;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return [min, max];
}

function collidePolyPoly(a, b) {
  let bestPen = Infinity;
  let bestNx = 0;
  let bestNy = 0;
  for (const body of [a, b]) {
    const normals = body.shape.normals;
    const cos = Math.cos(body.angle);
    const sin = Math.sin(body.angle);
    for (let i = 0; i < normals.length; i += 1) {
      const nx = normals[i].x * cos - normals[i].y * sin;
      const ny = normals[i].x * sin + normals[i].y * cos;
      const rangeA = projectOnto(a.shape, a, nx, ny);
      const rangeB = projectOnto(b.shape, b, nx, ny);
      if (rangeA[1] < rangeB[0] || rangeB[1] < rangeA[0]) return [];
      const pen = Math.min(rangeA[1] - rangeB[0], rangeB[1] - rangeA[0]);
      if (pen < bestPen) {
        bestPen = pen;
        bestNx = nx;
        bestNy = ny;
      }
    }
  }
  if ((b.x - a.x) * bestNx + (b.y - a.y) * bestNy < 0) {
    bestNx = -bestNx;
    bestNy = -bestNy;
  }
  const points = [];
  const addPoint = (x, y, pen) => {
    for (const p of points) {
      const dx = p.x - x;
      const dy = p.y - y;
      if (dx * dx + dy * dy < 4) return;
    }
    if (points.length < 4) points.push({ x, y, nx: bestNx, ny: bestNy, pen });
  };
  const EPS = 0.75;
  for (const v of a.shape.verts) {
    const w = a.toWorld(v.x, v.y);
    const depth = pointInPolygon(w.x, w.y, b, EPS);
    if (depth >= 0) addPoint(w.x, w.y, Math.max(depth, 0.01));
  }
  for (const v of b.shape.verts) {
    const w = b.toWorld(v.x, v.y);
    const depth = pointInPolygon(w.x, w.y, a, EPS);
    if (depth >= 0) addPoint(w.x, w.y, Math.max(depth, 0.01));
  }
  const aVerts = a.shape.verts.map((v) => a.toWorld(v.x, v.y));
  const bVerts = b.shape.verts.map((v) => b.toWorld(v.x, v.y));
  for (let i = 0; i < aVerts.length; i += 1) {
    for (let j = 0; j < bVerts.length; j += 1) {
      const hit = segmentIntersection(
        aVerts[i],
        aVerts[(i + 1) % aVerts.length],
        bVerts[j],
        bVerts[(j + 1) % bVerts.length],
      );
      if (hit) addPoint(hit.x, hit.y, bestPen);
    }
  }
  if (points.length === 0) addPoint((a.x + b.x) / 2, (a.y + b.y) / 2, bestPen);
  return points;
}

function collide(a, b) {
  if (a.shape.kind === 'circle' && b.shape.kind === 'circle') return collideCircleCircle(a, b);
  if (a.shape.kind === 'circle') {
    // collideCirclePoly gives the normal out of the polygon (b -> a); flip it.
    const contacts = collideCirclePoly(a, b);
    for (const c of contacts) {
      c.nx = -c.nx;
      c.ny = -c.ny;
    }
    return contacts;
  }
  if (b.shape.kind === 'circle') return collideCirclePoly(b, a);
  return collidePolyPoly(a, b);
}

// ---------------------------------------------------------------------------
// Joints. A joint ties body A to body B (or to the world when b is null) at
// anchor points stored in each body's local frame.
//   pin:    the two anchor points must coincide.
//   rope:   the anchors may be at most `length` apart.
//   rod:    the anchors must be exactly `length` apart.
//   spring: a soft pull toward `length`, applied as a force, not a constraint.
// ---------------------------------------------------------------------------

export class Joint {
  constructor(kind, a, b, anchorA, anchorB, options = {}) {
    this.id = nextJointId;
    nextJointId += 1;
    this.kind = kind;
    this.a = a;
    this.b = b; // null means the world
    this.localA = a.toLocal(anchorA.x, anchorA.y);
    this.localB = b === null ? { x: anchorB.x, y: anchorB.y } : b.toLocal(anchorB.x, anchorB.y);
    this.length = options.length ?? Math.hypot(anchorB.x - anchorA.x, anchorB.y - anchorA.y);
    this.stiffness = options.stiffness ?? 1200; // spring force per pixel of stretch
    this.damping = options.damping ?? 110;
    this.accumulated = 0; // warm-start impulse along the axis (rope/rod)
    this.accumulatedX = 0; // pin warm start
    this.accumulatedY = 0;
  }

  anchorAWorld() {
    return this.a.toWorld(this.localA.x, this.localA.y);
  }

  anchorBWorld() {
    if (this.b === null) return { x: this.localB.x, y: this.localB.y };
    return this.b.toWorld(this.localB.x, this.localB.y);
  }

  involves(body) {
    return this.a === body || this.b === body;
  }
}

// ---------------------------------------------------------------------------
// The world.
// ---------------------------------------------------------------------------

const SLOP = 0.6; // px of contact overlap tolerated before correction pushes back
const BAUMGARTE = 0.22;
const RESTITUTION_VELOCITY = 55; // px/s of approach speed before bounce kicks in
const SLEEP_SPEED = 9; // px/s
const SLEEP_ANGULAR = 0.22; // rad/s
const SLEEP_DELAY = 0.55; // seconds below the thresholds before a body sleeps

function cross2(rx, ry, x, y) {
  return rx * y - ry * x;
}

function relativeVelocity(contact) {
  const va = contact.a.pointVelocity(contact.rax, contact.ray);
  const vb = contact.b.pointVelocity(contact.rbx, contact.rby);
  return { x: vb.x - va.x, y: vb.y - va.y };
}

function applyContactImpulse(contact, ix, iy) {
  contact.a.applyImpulse(-ix, -iy, contact.rax, contact.ray);
  contact.b.applyImpulse(ix, iy, contact.rbx, contact.rby);
}

function solveContact(contact) {
  const nx = contact.nx;
  const ny = contact.ny;
  const tx = -ny;
  const ty = nx;
  // Friction, capped by the accumulated normal impulse so far.
  const rel = relativeVelocity(contact);
  const vt = rel.x * tx + rel.y * ty;
  const maxFriction = contact.friction * contact.pn;
  const oldPt = contact.pt;
  contact.pt = Math.max(-maxFriction, Math.min(maxFriction, oldPt - vt * contact.massTangent));
  applyContactImpulse(contact, (contact.pt - oldPt) * tx, (contact.pt - oldPt) * ty);
  // Normal impulse toward the bias velocity (rest + restitution target).
  const rel2 = relativeVelocity(contact);
  const vn = rel2.x * nx + rel2.y * ny;
  const oldPn = contact.pn;
  contact.pn = Math.max(0, oldPn + (contact.bias - vn) * contact.massNormal);
  applyContactImpulse(contact, (contact.pn - oldPn) * nx, (contact.pn - oldPn) * ny);
}

function pointSegmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

export class World {
  constructor() {
    this.bodies = [];
    this.joints = [];
    this.gravity = { x: 0, y: 1600 };
    this.contacts = [];
    this.contactCache = new Map(); // "idA:idB" -> last step's points, for warm starting
    this.impacts = []; // { strength, x, y } hard hits from the latest step, for sound
    this.iterations = 10;
  }

  addBody(body) {
    this.bodies.push(body);
    return body;
  }

  removeBody(body) {
    const partners = new Set(body.contacts);
    for (const joint of this.joints) {
      if (joint.involves(body)) {
        partners.add(joint.a.id);
        if (joint.b !== null) partners.add(joint.b.id);
      }
    }
    partners.delete(body.id);
    this.bodies = this.bodies.filter((b) => b !== body);
    this.joints = this.joints.filter((j) => !j.involves(body));
    for (const other of this.bodies) {
      if (partners.has(other.id)) other.wake();
    }
  }

  addJoint(joint) {
    this.joints.push(joint);
    return joint;
  }

  removeJoint(joint) {
    this.joints = this.joints.filter((j) => j !== joint);
    joint.a.wake();
    if (joint.b !== null) joint.b.wake();
  }

  wakeAll() {
    for (const body of this.bodies) body.wake();
  }

  /** The topmost dynamic body whose shape contains the point, or null. */
  bodyAt(x, y) {
    for (let i = this.bodies.length - 1; i >= 0; i -= 1) {
      const body = this.bodies[i];
      if (body.isStatic) continue;
      if (shapeContains(body, x, y)) return body;
    }
    return null;
  }

  /** The topmost body of any kind whose shape contains the point, or null. */
  anyBodyAt(x, y) {
    for (let i = this.bodies.length - 1; i >= 0; i -= 1) {
      if (shapeContains(this.bodies[i], x, y)) return this.bodies[i];
    }
    return null;
  }

  jointAt(x, y, tolerance = 12) {
    for (const joint of this.joints) {
      const a = joint.anchorAWorld();
      const b = joint.anchorBWorld();
      if (pointSegmentDistance(x, y, a.x, a.y, b.x, b.y) < tolerance) return joint;
    }
    return null;
  }

  broadphasePairs() {
    const cell = 72;
    const grid = new Map();
    for (const body of this.bodies) {
      const minCx = Math.floor(body.aabb.minX / cell);
      const maxCx = Math.floor(body.aabb.maxX / cell);
      const minCy = Math.floor(body.aabb.minY / cell);
      const maxCy = Math.floor(body.aabb.maxY / cell);
      for (let cx = minCx; cx <= maxCx; cx += 1) {
        for (let cy = minCy; cy <= maxCy; cy += 1) {
          const key = cx + ',' + cy;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(body);
        }
      }
    }
    const seen = new Set();
    const pairs = [];
    for (const bucket of grid.values()) {
      for (let i = 0; i < bucket.length; i += 1) {
        for (let j = i + 1; j < bucket.length; j += 1) {
          const a = bucket[i];
          const b = bucket[j];
          if (a.invMass === 0 && b.invMass === 0) continue;
          if (a.sleeping && b.sleeping) continue;
          const key = a.id < b.id ? a.id + ':' + b.id : b.id + ':' + a.id;
          if (seen.has(key)) continue;
          seen.add(key);
          if (
            a.aabb.minX <= b.aabb.maxX && b.aabb.minX <= a.aabb.maxX
            && a.aabb.minY <= b.aabb.maxY && b.aabb.minY <= a.aabb.maxY
          ) {
            pairs.push([a, b]);
          }
        }
      }
    }
    return pairs;
  }

  step(dt) {
    const substeps = 2;
    const h = dt / substeps;
    for (let s = 0; s < substeps; s += 1) this.substep(h);
  }

  substep(dt) {
    this.impacts.length = 0;
    const bodies = this.bodies;

    // Forces: gravity (as force = gravity / invMass) and spring joints.
    for (const body of bodies) {
      if (body.invMass === 0 || body.sleeping) continue;
      body.fx += this.gravity.x / body.invMass;
      body.fy += this.gravity.y / body.invMass;
    }
    for (const joint of this.joints) {
      if (joint.kind === 'spring') this.applySpringForce(joint);
    }
    for (const body of bodies) {
      if (body.invMass === 0 || body.sleeping) {
        body.fx = 0;
        body.fy = 0;
        continue;
      }
      body.vx += body.fx * body.invMass * dt;
      body.vy += body.fy * body.invMass * dt;
      body.fx = 0;
      body.fy = 0;
    }

    // Narrowphase over broadphase pairs.
    const pairs = this.broadphasePairs();
    const fresh = [];
    for (const body of bodies) body.contacts.clear();
    for (const pair of pairs) {
      const a = pair[0];
      const b = pair[1];
      const hits = collide(a, b);
      if (hits.length === 0) continue;
      a.contacts.add(b.id);
      b.contacts.add(a.id);
      const key = a.id < b.id ? a.id + ':' + b.id : b.id + ':' + a.id;
      const cached = this.contactCache.get(key) ?? [];
      for (const hit of hits) {
        const contact = {
          a,
          b,
          x: hit.x,
          y: hit.y,
          nx: hit.nx,
          ny: hit.ny,
          pen: hit.pen,
          rax: hit.x - a.x,
          ray: hit.y - a.y,
          rbx: hit.x - b.x,
          rby: hit.y - b.y,
          pn: 0,
          pt: 0,
          massNormal: 0,
          massTangent: 0,
          bias: 0,
          friction: Math.sqrt(a.friction * b.friction),
        };
        for (const old of cached) {
          const dx = old.x - hit.x;
          const dy = old.y - hit.y;
          if (dx * dx + dy * dy < 25) {
            contact.pn = old.pn;
            contact.pt = old.pt;
            break;
          }
        }
        fresh.push(contact);
      }
    }
    this.contactCache.clear();
    for (const contact of fresh) {
      const key = contact.a.id < contact.b.id ? contact.a.id + ':' + contact.b.id : contact.b.id + ':' + contact.a.id;
      if (!this.contactCache.has(key)) this.contactCache.set(key, []);
      this.contactCache.get(key).push(contact);
    }
    this.contacts = fresh;

    // Something awake pressing into a sleeping body wakes it.
    for (const contact of fresh) {
      const rel = relativeVelocity(contact);
      const approach = -(rel.x * contact.nx + rel.y * contact.ny);
      if (approach > 26) {
        if (contact.a.sleeping && !contact.b.sleeping) contact.a.wake();
        if (contact.b.sleeping && !contact.a.sleeping) contact.b.wake();
      }
    }

    // Pre-solve: effective masses, biases, warm-start application.
    for (const contact of fresh) {
      const a = contact.a;
      const b = contact.b;
      const kn = a.invMass + b.invMass
        + a.invInertia * cross2(contact.rax, contact.ray, contact.nx, contact.ny) ** 2
        + b.invInertia * cross2(contact.rbx, contact.rby, contact.nx, contact.ny) ** 2;
      contact.massNormal = kn > 0 ? 1 / kn : 0;
      const tx = -contact.ny;
      const ty = contact.nx;
      const kt = a.invMass + b.invMass
        + a.invInertia * cross2(contact.rax, contact.ray, tx, ty) ** 2
        + b.invInertia * cross2(contact.rbx, contact.rby, tx, ty) ** 2;
      contact.massTangent = kt > 0 ? 1 / kt : 0;
      const rel = relativeVelocity(contact);
      const vn = rel.x * contact.nx + rel.y * contact.ny;
      const restitution = Math.max(a.restitution, b.restitution);
      let bias = (BAUMGARTE / dt) * Math.max(0, contact.pen - SLOP);
      if (vn < -RESTITUTION_VELOCITY) bias = Math.max(bias, -restitution * vn);
      contact.bias = bias;
      if (vn < -150) {
        this.impacts.push({ strength: Math.min(1, -vn / 750), x: contact.x, y: contact.y });
      }
      applyContactImpulse(
        contact,
        contact.pn * contact.nx + contact.pt * tx,
        contact.pn * contact.ny + contact.pt * ty,
      );
    }
    for (const joint of this.joints) this.prepareJoint(joint, dt);

    // Solve velocities.
    for (let i = 0; i < this.iterations; i += 1) {
      for (const joint of this.joints) this.solveJoint(joint);
      for (const contact of fresh) solveContact(contact);
    }

    // Integrate positions.
    for (const body of bodies) {
      if (body.invMass === 0 || body.sleeping) continue;
      body.x += body.vx * dt;
      body.y += body.vy * dt;
      body.angle += body.va * dt;
      body.updateAabb();
    }

    // Sleep bookkeeping.
    for (const body of bodies) {
      if (body.invMass === 0) continue;
      const speed2 = body.vx * body.vx + body.vy * body.vy;
      if (speed2 < SLEEP_SPEED * SLEEP_SPEED && Math.abs(body.va) < SLEEP_ANGULAR) {
        body.sleepTime += dt;
        if (body.sleepTime > SLEEP_DELAY) {
          body.sleeping = true;
          body.vx = 0;
          body.vy = 0;
          body.va = 0;
        }
      } else {
        body.sleepTime = 0;
      }
    }
  }

  applySpringForce(joint) {
    const pa = joint.anchorAWorld();
    const pb = joint.anchorBWorld();
    let dx = pb.x - pa.x;
    let dy = pb.y - pa.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-6) return;
    dx /= dist;
    dy /= dist;
    const va = joint.a.pointVelocity(pa.x - joint.a.x, pa.y - joint.a.y);
    const vb = joint.b === null ? { x: 0, y: 0 } : joint.b.pointVelocity(pb.x - joint.b.x, pb.y - joint.b.y);
    const relAlong = (vb.x - va.x) * dx + (vb.y - va.y) * dy;
    // Hooke's law with damping, in plain force units (a body's own mass turns
    // it into acceleration through invMass when forces are integrated).
    const magnitude = joint.stiffness * (dist - joint.length) + joint.damping * relAlong;
    const fx = dx * magnitude;
    const fy = dy * magnitude;
    if (!joint.a.sleeping && joint.a.invMass > 0) {
      joint.a.fx += fx;
      joint.a.fy += fy;
    }
    if (joint.b !== null && !joint.b.sleeping && joint.b.invMass > 0) {
      joint.b.fx -= fx;
      joint.b.fy -= fy;
    }
  }

  prepareJoint(joint, dt) {
    joint.biasRate = BAUMGARTE / dt;
    if (joint.kind === 'pin') {
      const pa = joint.anchorAWorld();
      const pb = joint.anchorBWorld();
      joint.errX = pb.x - pa.x;
      joint.errY = pb.y - pa.y;
      joint.rax = pa.x - joint.a.x;
      joint.ray = pa.y - joint.a.y;
      joint.rbx = joint.b === null ? 0 : pb.x - joint.b.x;
      joint.rby = joint.b === null ? 0 : pb.y - joint.b.y;
      const invMassB = joint.b === null ? 0 : joint.b.invMass;
      const invIB = joint.b === null ? 0 : joint.b.invInertia;
      const k11 = joint.a.invMass + invMassB
        + joint.a.invInertia * joint.ray * joint.ray + invIB * joint.rby * joint.rby;
      const k12 = -joint.a.invInertia * joint.rax * joint.ray - invIB * joint.rbx * joint.rby;
      const k22 = joint.a.invMass + invMassB
        + joint.a.invInertia * joint.rax * joint.rax + invIB * joint.rbx * joint.rbx;
      const det = k11 * k22 - k12 * k12;
      if (Math.abs(det) > 1e-12) {
        joint.invK11 = k22 / det;
        joint.invK12 = -k12 / det;
        joint.invK22 = k11 / det;
      } else {
        joint.invK11 = 0;
        joint.invK12 = 0;
        joint.invK22 = 0;
      }
      joint.a.applyImpulse(-joint.accumulatedX, -joint.accumulatedY, joint.rax, joint.ray);
      if (joint.b !== null) joint.b.applyImpulse(joint.accumulatedX, joint.accumulatedY, joint.rbx, joint.rby);
    } else if (joint.kind === 'rope' || joint.kind === 'rod') {
      const pa = joint.anchorAWorld();
      const pb = joint.anchorBWorld();
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1e-6) {
        joint.ux = 1;
        joint.uy = 0;
        joint.err = 0;
      } else {
        joint.ux = dx / dist;
        joint.uy = dy / dist;
        joint.err = dist - joint.length;
      }
      joint.rax = pa.x - joint.a.x;
      joint.ray = pa.y - joint.a.y;
      joint.rbx = joint.b === null ? 0 : pb.x - joint.b.x;
      joint.rby = joint.b === null ? 0 : pb.y - joint.b.y;
      const invMassB = joint.b === null ? 0 : joint.b.invMass;
      const invIB = joint.b === null ? 0 : joint.b.invInertia;
      const k = joint.a.invMass + invMassB
        + joint.a.invInertia * cross2(joint.rax, joint.ray, joint.ux, joint.uy) ** 2
        + invIB * cross2(joint.rbx, joint.rby, joint.ux, joint.uy) ** 2;
      joint.massEff = k > 0 ? 1 / k : 0;
      const active = joint.kind === 'rod' || joint.err > 0;
      if (active && joint.accumulated !== 0) {
        const ix = joint.accumulated * joint.ux;
        const iy = joint.accumulated * joint.uy;
        joint.a.applyImpulse(ix, iy, joint.rax, joint.ray);
        if (joint.b !== null) joint.b.applyImpulse(-ix, -iy, joint.rbx, joint.rby);
      }
      if (!active) joint.accumulated = 0;
    }
  }

  solveJoint(joint) {
    if (joint.kind === 'spring') return;
    if (joint.kind === 'pin') {
      const va = joint.a.pointVelocity(joint.rax, joint.ray);
      const vb = joint.b === null ? { x: 0, y: 0 } : joint.b.pointVelocity(joint.rbx, joint.rby);
      const cx = (vb.x - va.x) + joint.biasRate * joint.errX;
      const cy = (vb.y - va.y) + joint.biasRate * joint.errY;
      const ix = -(joint.invK11 * cx + joint.invK12 * cy);
      const iy = -(joint.invK12 * cx + joint.invK22 * cy);
      joint.accumulatedX += ix;
      joint.accumulatedY += iy;
      joint.a.applyImpulse(-ix, -iy, joint.rax, joint.ray);
      if (joint.b !== null) joint.b.applyImpulse(ix, iy, joint.rbx, joint.rby);
      return;
    }
    // Rope / rod: one scalar constraint along the anchor axis. An impulse of
    // +lambda along u on A and -lambda on B pulls the anchors together.
    if (joint.kind === 'rope' && joint.err <= 0) {
      joint.accumulated = 0;
      return;
    }
    const va = joint.a.pointVelocity(joint.rax, joint.ray);
    const vb = joint.b === null ? { x: 0, y: 0 } : joint.b.pointVelocity(joint.rbx, joint.rby);
    const relAlong = (vb.x - va.x) * joint.ux + (vb.y - va.y) * joint.uy;
    // The impulse pulls A along +u and B along -u, so a positive lambda
    // shortens the gap: it must cancel the separating velocity plus the
    // position error, hence lambda = (relAlong + bias) * massEff.
    let lambda = (relAlong + joint.biasRate * joint.err) * joint.massEff;
    const before = joint.accumulated;
    joint.accumulated += lambda;
    if (joint.kind === 'rope') joint.accumulated = Math.max(0, joint.accumulated);
    lambda = joint.accumulated - before;
    joint.a.applyImpulse(lambda * joint.ux, lambda * joint.uy, joint.rax, joint.ray);
    if (joint.b !== null) joint.b.applyImpulse(-lambda * joint.ux, -lambda * joint.uy, joint.rbx, joint.rby);
  }
}

function shapeContains(body, x, y) {
  if (x < body.aabb.minX || x > body.aabb.maxX || y < body.aabb.minY || y > body.aabb.maxY) return false;
  if (body.shape.kind === 'circle') {
    const dx = x - body.x;
    const dy = y - body.y;
    return dx * dx + dy * dy <= body.shape.radius * body.shape.radius;
  }
  return pointInPolygon(x, y, body, 0) >= 0;
}
