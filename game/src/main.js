// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and full time.
//
// ?seed=N fixes the crowd and the AI's rolls. ?match=S plays a match of S real seconds
// (a short one is how the full-time screen is tested). ?shot=start|play|goal|end (with
// &seed=N) stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { LAST_KEY, PITCH, STEP } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import {
  EVENT_FULLTIME,
  EVENT_GOAL_AWAY,
  EVENT_GOAL_HOME,
  EVENT_KICKOFF,
  EVENT_NEAR_MISS,
  EVENT_PASS,
  EVENT_SAVE,
  EVENT_SHOT,
  EVENT_STEAL,
  PHASE_OVER,
  createWorld,
  matchClock,
} from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PASS, ACTION_PAUSE, ACTION_RESTART, ACTION_SHOOT, ACTION_SWITCH, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const matchParam = Number.parseFloat(params.get('match') ?? '');
const matchSeconds = Number.isFinite(matchParam) && matchParam > 0 ? matchParam : undefined;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const audio = createAudio();
const world = createWorld(createRandom(seed), matchSeconds);
const crowdRandom = createRandom(seed ^ 0x9e3779b9);
const renderer = createRenderer(canvas, crowdRandom);

function readLastResult() {
  try {
    return window.localStorage.getItem(LAST_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveLastResult(value) {
  try {
    window.localStorage.setItem(LAST_KEY, value);
  } catch {
    // Storage can be off (private windows): the result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world, createRandom(seed ^ 0x51ed27b3));
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.lastResult, performance.now());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let lastResult = readLastResult();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    input.takeClicks();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    audio.whistle(1);
    announce('Kick-off. Golden Hour FC versus Harbor Rovers.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const state = world.state;
    lastResult = `GOL ${state.scoreHome} — ${state.scoreAway} HAR`;
    saveLastResult(lastResult);
    announce(`Full time. Golden Hour FC ${state.scoreHome}, Harbor Rovers ${state.scoreAway}.`);
  }

  function handleEvents(events) {
    if (events & EVENT_PASS) audio.pass();
    if (events & EVENT_SHOT) audio.kick();
    if (events & EVENT_SAVE) audio.save();
    if (events & EVENT_STEAL) audio.click();
    if (events & EVENT_NEAR_MISS) audio.murmur();
    if (events & EVENT_KICKOFF) audio.whistle(1);
    if (events & (EVENT_GOAL_HOME | EVENT_GOAL_AWAY)) {
      audio.horn();
      audio.cheer();
      const state = world.state;
      announce(`Goal! Golden Hour FC ${state.scoreHome}, Harbor Rovers ${state.scoreAway}.`);
    }
    if (events & EVENT_FULLTIME) {
      audio.whistle(3);
      endGame();
    }
  }

  /** A click on the pitch, in logical playfield coordinates, or null when off-pitch. */
  function clickToPitch(click) {
    const ratio = window.devicePixelRatio || 1;
    const lx = (click.x * ratio - renderer.view.x) / renderer.view.scale;
    const ly = (click.y * ratio - renderer.view.y) / renderer.view.scale;
    if (lx < PITCH.x - 20 || lx > PITCH.x + PITCH.w + 20 || ly < PITCH.y - 20 || ly > PITCH.y + PITCH.h + 20) return null;
    return { x: Math.max(PITCH.x, Math.min(PITCH.x + PITCH.w, lx)), y: Math.max(PITCH.y, Math.min(PITCH.y + PITCH.h, ly)) };
  }

  /** Screen-level keys (start, pause, mute, restart). One-shot play keys are left
   *  in `flags` for step() to take on its first fixed step of this frame. */
  function handleActions(flags) {
    if (flags & ACTION_MUTE) {
      audio.setMuted(!audio.isMuted());
      announce(audio.isMuted() ? 'Sound off.' : 'Sound on.');
    }
    if (flags & ACTION_RESTART && screen !== SCREEN_TITLE) {
      startGame();
      return;
    }
    if (screen === SCREEN_TITLE) {
      if (flags & ACTION_CONFIRM) startGame();
    } else if (screen === SCREEN_PLAY) {
      if (flags & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      }
    } else if (screen === SCREEN_PAUSED) {
      if (flags & (ACTION_PAUSE | ACTION_CONFIRM)) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    } else if (screen === SCREEN_OVER) {
      if (flags & (ACTION_CONFIRM | ACTION_PASS | ACTION_RESTART)) startGame();
    }
    // Clicks are only through balls, and only while playing with the ball.
    if (screen === SCREEN_PLAY) {
      for (const click of input.takeClicks()) {
        const spot = clickToPitch(click);
        if (spot !== null) {
          world.state.pendingThrough = spot;
        }
      }
    } else {
      input.takeClicks();
    }
  }

  function step(frameActions) {
    const state = world.state;
    if (state.phase === PHASE_OVER) {
      if (screen !== SCREEN_OVER) endGame();
      return;
    }
    const direction = input.direction();
    const control = {
      mx: direction.mx,
      my: direction.my,
      sprint: input.sprinting(),
      pass: false,
      shoot: false,
      shootAim: input.aimY(),
      through: null,
      switchPlayer: false,
    };
    // One-shot presses are read here, once per frame, so none is lost or doubled:
    // the first fixed step of the frame takes them, then clears them.
    const flags = frameActions.flags;
    if (flags & ACTION_PASS) control.pass = true;
    if (flags & ACTION_SHOOT) control.shoot = true;
    if (flags & ACTION_SWITCH) control.switchPlayer = true;
    frameActions.flags &= ~(ACTION_PASS | ACTION_SHOOT | ACTION_SWITCH);
    if (state.pendingThrough) {
      control.through = state.pendingThrough;
      state.pendingThrough = null;
    }
    handleEvents(world.step(STEP, control));
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    // Every press this frame is taken once, here, and shared by the screen
    // handler and the first fixed step below.
    const frameActions = { flags: input.takeActions() };
    handleActions(frameActions.flags);
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step(frameActions);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, lastResult, now);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // A small handle for play-testing: the state, the screen, and two debug helpers
  // the test driver uses to place the ball and shorten a match. Not part of play.
  window.__soccer = {
    state() {
      const state = world.state;
      const clock = matchClock(state.elapsed, state.matchSeconds);
      const controlled = state.players[state.controlledIndex];
      const awayKeeper = state.players.find((p) => p.team === 1 && p.role === 'GK');
      return {
        screen,
        phase: state.phase,
        scoreHome: state.scoreHome,
        scoreAway: state.scoreAway,
        elapsed: state.elapsed,
        clock: `${String(clock.minute).padStart(2, '0')}:${String(clock.second).padStart(2, '0')}`,
        buildUp: state.buildUp,
        carrier: state.carrier ? state.carrier.name : null,
        carrierTeam: state.carrier ? state.carrier.team : null,
        controlled: controlled.name,
        stamina: Math.round(controlled.stamina),
        ball: { x: Math.round(state.ball.x), y: Math.round(state.ball.y), z: Math.round(state.ball.z), vx: Math.round(state.ball.vx), vy: Math.round(state.ball.vy) },
        keeper: { x: Math.round(awayKeeper.x), y: Math.round(awayKeeper.y) },
        scorers: state.scorers.map((s) => `${s.minute}' ${s.name}`),
      };
    },
    screen() {
      return screen;
    },
    debug: {
      /** Give the ball to a team's forward at (x, y), fresh-legged, for testing goals. */
      placeBall(x, y, team) {
        const forward = world.state.players.find((p) => p.team === team && p.role === 'FWD');
        forward.x = x;
        forward.y = y;
        forward.vx = 0;
        forward.vy = 0;
        forward.stamina = 100;
        forward.faceX = team === 0 ? 1 : -1;
        forward.faceY = 0;
        world.state.carrier = forward;
        world.state.lastTouch = forward;
        world.state.ball.x = x + forward.faceX * 17;
        world.state.ball.y = y;
        world.state.ball.z = 0;
        world.state.ball.vx = 0;
        world.state.ball.vy = 0;
        world.state.ball.vz = 0;
        if (team === 0) world.state.controlledIndex = world.state.players.indexOf(forward);
      },
      /** Jump the clock to `seconds` of play (full time follows at the match length). */
      setClock(seconds) {
        world.state.elapsed = seconds;
      },
    },
  };

  announce('Golden Hour FC. Press Enter or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
