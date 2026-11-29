// Bounce Lab — the renderer. Draws the lab and everything in it on a 2D
// canvas: graph-paper walls, a wooden bench, soft shadows, then joints and
// bodies with per-kind details (a smiley on every ball, bracing on crates,
// pips on dominoes, speckles on boulders). It reads the world; it never
// changes it. The `view` argument carries the transient interaction state
// (ghost previews, the mouse, a half-drawn rope) owned by the tools module.
import { BENCH_TOP, STAGE_H, STAGE_W } from './scenes.js';

function drawBackground(ctx) {
  ctx.fillStyle = '#f2f8ff';
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  ctx.strokeStyle = 'rgba(80, 130, 200, 0.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 32; x < STAGE_W; x += 32) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, BENCH_TOP);
  }
  for (let y = 32; y < BENCH_TOP; y += 32) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(STAGE_W, y + 0.5);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(80, 130, 200, 0.20)';
  ctx.beginPath();
  for (let x = 160; x < STAGE_W; x += 160) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, BENCH_TOP);
  }
  for (let y = 160; y < BENCH_TOP; y += 160) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(STAGE_W, y + 0.5);
  }
  ctx.stroke();
}

function drawBench(ctx) {
  const gradient = ctx.createLinearGradient(0, BENCH_TOP, 0, STAGE_H);
  gradient.addColorStop(0, '#c98d54');
  gradient.addColorStop(0.18, '#b57f47');
  gradient.addColorStop(1, '#96683a');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, BENCH_TOP, STAGE_W, STAGE_H - BENCH_TOP);
  ctx.fillStyle = '#e0aa6a';
  ctx.fillRect(0, BENCH_TOP, STAGE_W, 5);
  ctx.strokeStyle = 'rgba(90, 55, 20, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 110; x < STAGE_W; x += 150) {
    ctx.moveTo(x, BENCH_TOP + 8);
    ctx.lineTo(x, STAGE_H - 4);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(90, 55, 20, 0.4)';
  for (let x = 60; x < STAGE_W; x += 150) {
    ctx.beginPath();
    ctx.arc(x, BENCH_TOP + 30, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function bodyPath(ctx, body) {
  ctx.beginPath();
  if (body.shape.kind === 'circle') {
    ctx.arc(body.x, body.y, body.shape.radius, 0, Math.PI * 2);
    return;
  }
  const verts = body.shape.verts;
  for (let i = 0; i < verts.length; i += 1) {
    const w = body.toWorld(verts[i].x, verts[i].y);
    if (i === 0) ctx.moveTo(w.x, w.y);
    else ctx.lineTo(w.x, w.y);
  }
  ctx.closePath();
}

function drawShadow(ctx, body) {
  ctx.save();
  ctx.translate(5, 8);
  ctx.fillStyle = 'rgba(35, 50, 75, 0.15)';
  bodyPath(ctx, body);
  ctx.fill();
  ctx.restore();
}

/** Deterministic speckle pattern from a body id, so boulders look stony. */
function speckles(id, count) {
  const out = [];
  let seed = id * 2654435761 % 4294967296;
  for (let i = 0; i < count; i += 1) {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    const a = (seed / 4294967296) * Math.PI * 2;
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    const r = (seed / 4294967296) * 0.72;
    out.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return out;
}

function drawBallDetails(ctx, body) {
  const r = body.shape.radius;
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  // Highlight.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.34, -r * 0.4, r * 0.3, r * 0.18, -0.6, 0, Math.PI * 2);
  ctx.fill();
  if (r >= 15) {
    // A cheerful face that rolls with the ball.
    ctx.fillStyle = '#402222';
    ctx.beginPath();
    ctx.arc(-r * 0.32, -r * 0.12, Math.max(1.6, r * 0.09), 0, Math.PI * 2);
    ctx.arc(r * 0.32, -r * 0.12, Math.max(1.6, r * 0.09), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#402222';
    ctx.lineWidth = Math.max(1.4, r * 0.07);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, r * 0.08, r * 0.42, Math.PI * 0.25, Math.PI * 0.75);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCrateDetails(ctx, body) {
  const half = body.shape.localMax.x;
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  ctx.strokeStyle = 'rgba(120, 72, 25, 0.75)';
  ctx.lineWidth = 3;
  ctx.strokeRect(-half + 4, -half + 4, half * 2 - 8, half * 2 - 8);
  ctx.beginPath();
  ctx.moveTo(-half + 4, -half + 4);
  ctx.lineTo(half - 4, half - 4);
  ctx.moveTo(half - 4, -half + 4);
  ctx.lineTo(-half + 4, half - 4);
  ctx.stroke();
  ctx.restore();
}

function drawPlankDetails(ctx, body) {
  const max = body.shape.localMax;
  const min = body.shape.localMin;
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  ctx.strokeStyle = 'rgba(140, 95, 40, 0.45)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(min.x + 6, -3);
  ctx.lineTo(max.x - 6, -3);
  ctx.moveTo(min.x + 6, 3.5);
  ctx.lineTo(max.x - 6, 3.5);
  ctx.stroke();
  ctx.restore();
}

function drawDominoDetails(ctx, body) {
  const max = body.shape.localMax;
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  ctx.strokeStyle = '#3c4450';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-max.x + 2, 0);
  ctx.lineTo(max.x - 2, 0);
  ctx.stroke();
  ctx.fillStyle = '#3c4450';
  ctx.beginPath();
  ctx.arc(0, -max.y * 0.48, 2.4, 0, Math.PI * 2);
  ctx.arc(-2.8, max.y * 0.42, 2.2, 0, Math.PI * 2);
  ctx.arc(2.8, max.y * 0.6, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBoulderDetails(ctx, body) {
  const r = body.shape.radius;
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  ctx.fillStyle = 'rgba(60, 66, 80, 0.35)';
  for (const s of speckles(body.id, 7)) {
    ctx.beginPath();
    ctx.arc(s.x * r, s.y * r, 2 + (body.id % 3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(60, 66, 80, 0.4)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-r * 0.5, -r * 0.2);
  ctx.lineTo(-r * 0.1, r * 0.1);
  ctx.lineTo(-r * 0.3, r * 0.5);
  ctx.stroke();
  ctx.restore();
}

function drawBody(ctx, body) {
  if (body.tag === 'bench') return; // the bench is drawn as scenery
  bodyPath(ctx, body);
  ctx.fillStyle = body.color;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(40, 45, 60, 0.35)';
  if (body.tag === 'wall') {
    ctx.fillStyle = '#e6eef8';
    ctx.fill();
    return;
  }
  ctx.stroke();
  if (body.sleeping) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    bodyPath(ctx, body);
    ctx.fill();
  }
  switch (body.tag) {
    case 'ball':
      drawBallDetails(ctx, body);
      break;
    case 'boulder':
      drawBoulderDetails(ctx, body);
      break;
    case 'crate':
      drawCrateDetails(ctx, body);
      break;
    case 'plank':
      drawPlankDetails(ctx, body);
      break;
    case 'domino':
      drawDominoDetails(ctx, body);
      break;
    default:
      break;
  }
}

function drawJoint(ctx, joint) {
  const a = joint.anchorAWorld();
  const b = joint.anchorBWorld();
  if (joint.kind === 'rope' || joint.kind === 'rod') {
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    if (joint.kind === 'rope') {
      const slack = Math.max(0, joint.length - dist);
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2 + Math.min(46, slack * 0.45);
      ctx.strokeStyle = '#8a5a2b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(midX, midY, b.x, b.y);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#67788c';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.fillStyle = '#54616f';
    ctx.beginPath();
    ctx.arc(a.x, a.y, 3.6, 0, Math.PI * 2);
    ctx.arc(b.x, b.y, 3.6, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (joint.kind === 'spring') {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const coils = 9;
    const amp = 7;
    ctx.strokeStyle = '#e07a3f';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    for (let i = 1; i < coils * 2; i += 1) {
      const t = i / (coils * 2);
      const side = i % 2 === 0 ? 1 : -1;
      ctx.lineTo(a.x + dx * t - uy * amp * side, a.y + dy * t + ux * amp * side);
    }
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    return;
  }
  // pin: a brass pivot disc at the anchor.
  ctx.fillStyle = '#d9a441';
  ctx.strokeStyle = '#8a6420';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(b.x, b.y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(b.x - 4, b.y);
  ctx.lineTo(b.x + 4, b.y);
  ctx.moveTo(b.x, b.y - 4);
  ctx.lineTo(b.x, b.y + 4);
  ctx.stroke();
}

function drawGhost(ctx, ghost) {
  if (ghost === null) return;
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = ghost.color;
  ctx.strokeStyle = 'rgba(40, 45, 60, 0.6)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  if (ghost.kind === 'circle') {
    ctx.arc(ghost.x, ghost.y, ghost.r, 0, Math.PI * 2);
  } else if (ghost.kind === 'rect') {
    ctx.save();
    ctx.translate(ghost.x, ghost.y);
    ctx.rotate(ghost.angle);
    ctx.rect(-ghost.w / 2, -ghost.h / 2, ghost.w, ghost.h);
    ctx.restore();
  } else if (ghost.kind === 'wedge') {
    ctx.save();
    ctx.translate(ghost.x, ghost.y);
    ctx.rotate(ghost.angle ?? 0);
    ctx.moveTo(-ghost.w / 2, ghost.h / 2);
    ctx.lineTo(ghost.w / 2, ghost.h / 2);
    ctx.lineTo(ghost.w / 2, -ghost.h / 2);
    ctx.closePath();
    ctx.restore();
  } else if (ghost.kind === 'line') {
    ctx.moveTo(ghost.x1, ghost.y1);
    ctx.lineTo(ghost.x2, ghost.y2);
  }
  if (ghost.kind === 'line') ctx.stroke();
  else {
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function render(ctx, world, view) {
  ctx.save();
  if (view.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * view.shake, (Math.random() - 0.5) * view.shake);
  }
  drawBackground(ctx);
  drawBench(ctx);
  for (const body of world.bodies) {
    if (!body.isStatic) drawShadow(ctx, body);
  }
  for (const body of world.bodies) drawBody(ctx, body);
  for (const joint of world.joints) drawJoint(ctx, joint);
  if (view.pendingLine !== null) {
    ctx.strokeStyle = 'rgba(90, 90, 120, 0.65)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(view.pendingLine.x1, view.pendingLine.y1);
    ctx.lineTo(view.pendingLine.x2, view.pendingLine.y2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (view.vortex !== null) {
    ctx.strokeStyle = 'rgba(124, 92, 214, 0.55)';
    ctx.lineWidth = 3;
    for (let ring = 0; ring < 3; ring += 1) {
      const r = 34 + ring * 30 + Math.sin(view.time * 6 + ring) * 5;
      ctx.beginPath();
      ctx.arc(view.vortex.x, view.vortex.y, r, view.time * 3 + ring * 2.1, view.time * 3 + ring * 2.1 + 4.2);
      ctx.stroke();
    }
  }
  drawGhost(ctx, view.ghost);
  if (view.particles !== null) view.particles.draw(ctx);
  ctx.restore();
}
