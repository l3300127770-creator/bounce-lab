// Bounce Lab — screenshot staging. The competition's shots.json loads the
// game with ?shot=start|play|end&seed=1; each name builds a real scene and
// plays the actual physics forward a fixed number of fixed steps, so the
// frame is a true moment of play and the same seed always lands on the same
// frame. Nothing here is drawn by hand: it is the game, stepped.
import { loadScene } from './scenes.js';

const STEP = 1 / 60;

function stepTimes(world, count) {
  for (let i = 0; i < count; i += 1) world.step(STEP);
}

/**
 * Stage the named shot in `world`. Returns whether the title card should be
 * left up over the frame (only the start shot keeps it).
 */
export function stageShot(world, name) {
  if (name === 'play') {
    // The domino run, caught mid-chain: nine dominoes down, six still
    // standing, the ball rolling back for another look.
    loadScene(world, 'dominoes');
    stepTimes(world, 150);
    return { title: false };
  }
  if (name === 'end') {
    // The tower in the moment of impact: the boulder is inside it and the
    // planks are in the air.
    loadScene(world, 'tower');
    stepTimes(world, 84);
    return { title: false };
  }
  // start: the tower scene at rest with the boulder just beginning its
  // swing, under the title card — the cover.
  loadScene(world, 'tower');
  stepTimes(world, 42);
  return { title: true };
}
