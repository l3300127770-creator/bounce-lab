// Bounce Lab — the lab itself and its four preset scenes. The lab is a bench
// (a wide static slab) inside four static walls, drawn as a wooden workbench
// in a graph-paper room. Each scene clears the world, builds the lab, then
// builds its set piece. All numbers are in world pixels: the stage is
// 1280 x 664 and the bench top sits at y = 606.
import { Body, Joint, boxShape } from './engine.js';
import { makeBall, makeBoulder, makeCrate, makeDomino, makePlank } from './pieces.js';

export const STAGE_W = 1280;
export const STAGE_H = 664;
export const BENCH_TOP = 606;

export function clearWorld(world) {
  world.bodies.length = 0;
  world.joints.length = 0;
  world.contacts = [];
  world.contactCache.clear();
}

function staticBox(world, x, y, width, height, tag, color, angle = 0) {
  const body = new Body(boxShape(width, height), {
    x,
    y,
    angle,
    static: true,
    friction: 0.8,
    restitution: 0.02,
    tag,
    color,
  });
  world.addBody(body);
  return body;
}

/** The bench and the room's walls. Walls sit just outside the visible stage. */
export function buildLab(world) {
  staticBox(world, STAGE_W / 2, BENCH_TOP + 29, STAGE_W + 80, 58, 'bench', '#b07a45');
  staticBox(world, -21, STAGE_H / 2, 42, STAGE_H * 2, 'wall', '#dfe9f5');
  staticBox(world, STAGE_W + 21, STAGE_H / 2, 42, STAGE_H * 2, 'wall', '#dfe9f5');
  staticBox(world, STAGE_W / 2, -21, STAGE_W + 80, 42, 'wall', '#dfe9f5');
}

function buildTowerScene(world) {
  const centreX = 965;
  const storeyH = 78;
  const columnGap = 116;
  for (let storey = 0; storey < 6; storey += 1) {
    const floorY = BENCH_TOP - storey * storeyH;
    for (const side of [-1, 1]) {
      const column = makePlank(centreX + side * (columnGap / 2), floorY - 31, 62, Math.PI / 2);
      world.addBody(column);
    }
    const beam = makePlank(centreX, floorY - 62 - 8, 168, 0);
    world.addBody(beam);
  }
  const topY = BENCH_TOP - 6 * storeyH;
  world.addBody(makeBall(centreX, topY - 20, 19));

  // The crane: a static mast and arm on the left, a wrecking boulder on a
  // rope, already pulled aside so it starts swinging at the tower.
  staticBox(world, 520, (118 + BENCH_TOP) / 2, 18, BENCH_TOP - 118, 'crane', '#5b7a99');
  staticBox(world, 655, 110, 330, 16, 'crane', '#5b7a99');
  const anchor = { x: 772, y: 118 };
  const swing = 0.82;
  const ropeLen = 176;
  const boulder = makeBoulder(
    anchor.x - Math.sin(swing) * ropeLen,
    anchor.y + Math.cos(swing) * ropeLen,
    36,
  );
  world.addBody(boulder);
  world.addJoint(new Joint('rope', boulder, null, { x: boulder.x, y: boulder.y }, anchor, { length: ropeLen }));
}

function buildDominoScene(world) {
  // A static ramp the starting ball rolls down.
  staticBox(world, 252, 516, 310, 14, 'ramp', '#5b7a99', 0.4);
  const ball = makeBall(128, 428, 17);
  world.addBody(ball);
  // Fifteen dominoes in a row along the bench.
  for (let i = 0; i < 15; i += 1) {
    world.addBody(makeDomino(478 + i * 40, BENCH_TOP - 31));
  }
  // The prize at the end: a little pyramid of crates with a ball on top.
  world.addBody(makeCrate(1112, BENCH_TOP - 20, 40));
  world.addBody(makeCrate(1156, BENCH_TOP - 20, 40));
  world.addBody(makeCrate(1134, BENCH_TOP - 60, 40));
  world.addBody(makeBall(1134, BENCH_TOP - 95, 15));
}

function buildPyramidScene(world) {
  const size = 46;
  const rows = 7;
  for (let row = 0; row < rows; row += 1) {
    const count = rows - row;
    const y = BENCH_TOP - size / 2 - row * (size + 1);
    for (let i = 0; i < count; i += 1) {
      const x = 640 + (i - (count - 1) / 2) * (size + 1);
      world.addBody(makeCrate(x, y, size));
    }
  }
  world.addBody(makeBall(150, BENCH_TOP - 21, 21));
  world.addBody(makeBall(1130, BENCH_TOP - 21, 21));
  world.addBody(makeBoulder(240, BENCH_TOP - 30, 30));
}

function buildCradleScene(world) {
  staticBox(world, 640, 118, 500, 16, 'crane', '#5b7a99');
  staticBox(world, 404, (126 + BENCH_TOP) / 2, 14, BENCH_TOP - 126, 'crane', '#5b7a99');
  staticBox(world, 876, (126 + BENCH_TOP) / 2, 14, BENCH_TOP - 126, 'crane', '#5b7a99');
  const barY = 126;
  const ballY = 336;
  const radius = 25;
  for (let i = 0; i < 5; i += 1) {
    const bx = 640 + (i - 2) * 51;
    const ball = makeBall(bx, ballY, radius);
    ball.restitution = 0.96;
    ball.friction = 0.05;
    if (i === 0) {
      // The first ball starts pulled out to the left, mid-swing.
      const pivot = { x: bx, y: barY };
      const drop = ballY - barY;
      const tilt = 0.45;
      ball.x = pivot.x - Math.sin(tilt) * drop;
      ball.y = pivot.y + Math.cos(tilt) * drop;
      ball.angle = tilt;
    }
    world.addBody(ball);
    for (const side of [-1, 1]) {
      const anchorTop = { x: bx + side * 21, y: barY };
      const attach = ball.toWorld(side * 10, -22);
      world.addJoint(new Joint('rod', ball, null, attach, anchorTop));
    }
  }
}

export const SCENE_BUILDERS = {
  tower: buildTowerScene,
  dominoes: buildDominoScene,
  pyramid: buildPyramidScene,
  cradle: buildCradleScene,
};

export function loadScene(world, name) {
  clearWorld(world);
  buildLab(world);
  const build = SCENE_BUILDERS[name] ?? buildTowerScene;
  build(world);
}
