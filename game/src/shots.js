// The screenshot scenes behind ?shot=start|play|goal|end. Each one sets a real world
// state — the same state a live match reaches — and returns the screen to draw over
// it, so the frame is what the game really looks like and the same seed always gives
// the same frame. No scene is painted by hand; the renderer draws the staged state.
import { GOAL, PITCH } from './config.js';
import { PHASE_CELEBRATION, PHASE_OVER, PHASE_PLAY } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** Place a player (by index in state.players) at a spot, facing the attack. */
function place(state, index, x, y, faceX = 1) {
  const player = state.players[index];
  player.x = x;
  player.y = y;
  player.vx = 0;
  player.vy = 0;
  player.faceX = faceX;
  player.faceY = 0;
  player.stamina = 100;
}

/** Light up the confetti around a goal, the way a real goal does. */
function burstConfetti(state, x, y, random) {
  const colours = ['#f2b705', '#12a5a4', '#f4f6f8', '#e4572e', '#7b2fbe'];
  let spawned = 0;
  for (const piece of state.confetti) {
    if (piece.active) continue;
    piece.active = true;
    piece.x = x + (random() * 2 - 1) * 90;
    piece.y = y + (random() * 2 - 1) * 60;
    piece.vx = (random() * 2 - 1) * 140;
    piece.vy = -40 - random() * 120;
    piece.color = colours[Math.floor(random() * colours.length)];
    piece.life = 1.2 + random() * 0.8;
    spawned += 1;
    if (spawned >= 80) break;
  }
}

/**
 * Set `world` to the named scene (start, play, goal or end; any other name is start)
 * and return the screen to draw over it and the last result to show.
 */
export function stageShot(name, world, random) {
  const state = world.state;
  world.reset();
  if (name === 'play') {
    // Mid-match, 34:12 on the clock, Golden Hour ahead 1-0 and building a move:
    // three passes strung together, the midfielder carrying the ball up-field.
    state.scoreHome = 1;
    state.elapsed = 57;
    state.phase = PHASE_PLAY;
    state.buildUp = 3;
    state.excitement = 0.55;
    place(state, 0, 128, 370);
    place(state, 1, 380, 220);
    place(state, 2, 380, 520);
    place(state, 3, 700, 350);
    place(state, 4, 920, 300);
    place(state, 5, 1150, 370, -1);
    place(state, 6, 880, 260, -1);
    place(state, 7, 860, 520, -1);
    place(state, 8, 640, 420, -1);
    place(state, 9, 500, 300, -1);
    state.carrier = state.players[3];
    state.controlledIndex = 3;
    state.lastTouch = state.players[3];
    state.ball.x = 717;
    state.ball.y = 350;
    state.ball.z = 0;
    return { screen: SCREEN_PLAY, lastResult: '' };
  }
  if (name === 'goal') {
    // The moment after a goal: 67:24, 2-1, the ball in the net, the crowd up.
    state.scoreHome = 2;
    state.scoreAway = 1;
    state.elapsed = 112.3;
    state.phase = PHASE_CELEBRATION;
    state.phaseT = 1.3;
    state.goalFlash = 1.3;
    state.lastGoalTeam = 0;
    state.excitement = 1;
    state.scorers = [
      { team: 0, name: 'Raka', minute: 23 },
      { team: 1, name: 'Tomas', minute: 41 },
      { team: 0, name: 'Sena', minute: 58 },
    ];
    place(state, 0, 128, 370);
    place(state, 1, 700, 300);
    place(state, 2, 700, 440);
    place(state, 3, 980, 420);
    place(state, 4, 1100, 340);
    place(state, 5, 1150, 410, -1);
    place(state, 6, 1000, 300, -1);
    place(state, 7, 1020, 470, -1);
    place(state, 8, 860, 380, -1);
    place(state, 9, 700, 370, -1);
    state.carrier = null;
    state.ball.x = PITCH.x + PITCH.w + GOAL.depth - 6;
    state.ball.y = PITCH.y + PITCH.h / 2 + 2;
    state.ball.z = 0;
    state.ball.vx = 0;
    state.ball.vy = 0;
    burstConfetti(state, state.ball.x - 60, state.ball.y - 40, random);
    return { screen: SCREEN_PLAY, lastResult: '' };
  }
  if (name === 'end') {
    // Full time: the derby ends 3-2 to Golden Hour, scorers on the board.
    state.scoreHome = 3;
    state.scoreAway = 2;
    state.elapsed = state.matchSeconds;
    state.phase = PHASE_OVER;
    state.scorers = [
      { team: 0, name: 'Raka', minute: 23 },
      { team: 1, name: 'Tomas', minute: 41 },
      { team: 0, name: 'Sena', minute: 58 },
      { team: 0, name: 'Bimo', minute: 74 },
      { team: 1, name: 'Petter', minute: 86 },
    ];
    return { screen: SCREEN_OVER, lastResult: 'GOL 3 — 2 HAR' };
  }
  // start: the title over a fresh kick-off.
  return { screen: SCREEN_TITLE, lastResult: 'GOL 2 — 1 HAR' };
}
