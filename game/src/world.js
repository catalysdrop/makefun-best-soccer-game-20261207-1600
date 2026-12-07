// The game's rules and state, with no drawing and no browser in it: the pitch, the two
// teams, the ball, passing, pressing, shooting, stamina, the clock and the goals.
// step() advances one fixed step and returns what happened as bit flags, so the caller
// can react (sound, announcements) without the world knowing about screens or sound.
//
// How a move is rewarded: a pass travels to a teammate who runs to meet it and gets a
// first-touch burst; three completed passes in a row build a move up, and a shot after a
// built-up move is sharper. Sprinting is fast but drains stamina, and an exhausted
// player shoots softer and runs slower. The nearest defender presses the carrier and
// can win the ball back, so chasing the ball alone loses to shaping a move.
import { BALL, BUILD_UP_TARGET, CELEBRATION_SECONDS, FORMATION, GOAL, MATCH_SECONDS, PITCH, PLAYER, TEAMS } from './config.js';

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_CELEBRATION = 'celebration';
export const PHASE_OVER = 'over';

export const EVENT_PASS = 1;
export const EVENT_SHOT = 2;
export const EVENT_GOAL_HOME = 4;
export const EVENT_GOAL_AWAY = 8;
export const EVENT_SAVE = 16;
export const EVENT_STEAL = 32;
export const EVENT_FULLTIME = 64;
export const EVENT_KICKOFF = 128;
export const EVENT_NEAR_MISS = 256;

const HOME = 0;
const AWAY = 1;
const NUMBERS = { GK: 1, DEF: 2, MID: 8, FWD: 9 };

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Match minutes shown on the clock for `elapsed` real seconds of play. */
export function matchClock(elapsed, matchSeconds) {
  const total = Math.min(90 * 60, Math.floor((elapsed / matchSeconds) * 90 * 60));
  return { minute: Math.floor(total / 60), second: total % 60 };
}

export function createWorld(random, matchSeconds = MATCH_SECONDS) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let index = 0; index < FORMATION.length; index += 1) {
      const slot = FORMATION[index];
      const anchorX = team === HOME ? slot.x : PITCH.x + PITCH.w - (slot.x - PITCH.x);
      players.push({
        team,
        role: slot.role,
        number: slot.role === 'DEF' ? 2 + index : NUMBERS[slot.role],
        name: TEAMS[team].names[index],
        x: anchorX,
        y: slot.y,
        homeX: anchorX,
        homeY: slot.y,
        vx: 0,
        vy: 0,
        faceX: team === HOME ? 1 : -1,
        faceY: 0,
        stamina: 100,
        sprinting: false,
        stealCooldown: 0,
        boost: 0,
        /** The keeper's dive target while a fast ball comes in; null when not diving. */
        diveY: null,
        targetX: anchorX,
        targetY: slot.y,
      });
    }
  }

  const ball = { x: (PITCH.x + PITCH.w) / 2, y: (PITCH.y + PITCH.h) / 2, z: 0, vx: 0, vy: 0, vz: 0 };
  const confetti = [];
  for (let i = 0; i < 120; i += 1) {
    confetti.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, color: '#ffffff', life: 0 });
  }

  const state = {
    players,
    ball,
    confetti,
    carrier: null,
    passTarget: null,
    passFromTeam: -1,
    lastTouch: null,
    scoreHome: 0,
    scoreAway: 0,
    elapsed: 0,
    matchSeconds,
    phase: PHASE_KICKOFF,
    phaseT: 1.2,
    buildUp: 0,
    scorers: [],
    excitement: 0.15,
    goalFlash: 0,
    lastGoalTeam: -1,
    kickoffTeam: HOME,
    dangerNearGoal: false,
    controlledIndex: 3,
    aiClock: 0,
    /** Seconds the current keeper has held the ball; keepers distribute, never stall. */
    gkHoldT: 0,
    /** Seconds after a kick-off during which nobody may tackle the taker. */
    protectT: 0,
  };

  function attackDirection(team) {
    return team === HOME ? 1 : -1;
  }

  function goalLineX(team) {
    // The goal the team attacks: home attacks the right line, away the left.
    return team === HOME ? PITCH.x + PITCH.w : PITCH.x;
  }

  function ownGoalLineX(team) {
    return team === HOME ? PITCH.x : PITCH.x + PITCH.w;
  }

  function goalCentreY() {
    return PITCH.y + PITCH.h / 2;
  }

  function resetPositions(kickoffTeam) {
    for (const player of players) {
      player.x = player.homeX;
      player.y = player.homeY;
      player.vx = 0;
      player.vy = 0;
      player.faceX = attackDirection(player.team);
      player.faceY = 0;
      player.stealCooldown = 0;
      player.boost = 0;
      player.diveY = null;
      player.targetX = player.homeX;
      player.targetY = player.homeY;
    }
    // The kick-off team's midfielder takes the ball at the centre spot.
    const taker = players.find((p) => p.team === kickoffTeam && p.role === 'MID');
    ball.x = (PITCH.x + PITCH.w) / 2;
    ball.y = goalCentreY();
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    state.carrier = taker;
    state.passTarget = null;
    state.passFromTeam = -1;
    state.lastTouch = taker;
    state.buildUp = 0;
    state.controlledIndex = players.indexOf(taker);
    state.phase = PHASE_KICKOFF;
    state.phaseT = 1.2;
    state.protectT = 1.2;
    state.dangerNearGoal = false;
  }

  function reset() {
    state.scoreHome = 0;
    state.scoreAway = 0;
    state.elapsed = 0;
    state.scorers = [];
    state.excitement = 0.15;
    state.goalFlash = 0;
    state.lastGoalTeam = -1;
    state.kickoffTeam = HOME;
    for (const player of players) player.stamina = 100;
    for (const piece of confetti) piece.active = false;
    resetPositions(HOME);
  }

  function speedOf(player) {
    let speed = PLAYER.speed;
    if (player.role === 'GK') speed *= 0.92;
    if (player.boost > 0) speed *= 1.2;
    if (player.sprinting && player.stamina > 0) speed *= PLAYER.sprintMultiplier;
    else if (player.stamina < PLAYER.tiredLine) speed *= PLAYER.tiredMultiplier;
    return speed;
  }

  /** Steer a player toward (tx, ty) at its current speed, with smooth acceleration. */
  function steer(player, tx, ty, dt) {
    const dx = tx - player.x;
    const dy = ty - player.y;
    const dist = Math.hypot(dx, dy);
    const speed = speedOf(player);
    let wantX = 0;
    let wantY = 0;
    if (dist > 4) {
      wantX = (dx / dist) * speed;
      wantY = (dy / dist) * speed;
    }
    const blend = Math.min(1, dt * 10);
    player.vx += (wantX - player.vx) * blend;
    player.vy += (wantY - player.vy) * blend;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    player.x = clamp(player.x, PITCH.x - GOAL.depth, PITCH.x + PITCH.w + GOAL.depth);
    player.y = clamp(player.y, PITCH.y - 14, PITCH.y + PITCH.h + 14);
    if (Math.hypot(player.vx, player.vy) > 20) {
      const len = Math.hypot(player.vx, player.vy);
      player.faceX = player.vx / len;
      player.faceY = player.vy / len;
    }
  }

  function updateStamina(player, dt) {
    if (player.sprinting && player.stamina > 0) {
      player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * dt);
    } else {
      const moving = Math.hypot(player.vx, player.vy) > 30;
      player.stamina = Math.min(100, player.stamina + (moving ? PLAYER.staminaRegen : PLAYER.staminaRegenIdle) * dt);
    }
    if (player.stealCooldown > 0) player.stealCooldown -= dt;
    if (player.boost > 0) player.boost -= dt;
  }

  /** The best teammate for the carrier to pass to, given the carrier's facing. */
  function bestPassReceiver(carrier) {
    let best = null;
    let bestScore = -Infinity;
    const dir = attackDirection(carrier.team);
    for (const mate of players) {
      if (mate.team !== carrier.team || mate === carrier || mate.role === 'GK') continue;
      const dx = mate.x - carrier.x;
      const dy = mate.y - carrier.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 30) continue;
      const align = (dx * carrier.faceX + dy * carrier.faceY) / dist;
      const forward = (dx * dir) / 1000;
      let nearestOpponent = 400;
      for (const foe of players) {
        if (foe.team === carrier.team) continue;
        nearestOpponent = Math.min(nearestOpponent, distance(mate.x, mate.y, foe.x, foe.y));
      }
      const score = align * 2 + forward * 1.5 + Math.min(nearestOpponent, 200) / 200 * 1.2 - dist * 0.0012;
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    return best;
  }

  function nearestTeammateToBall(team, exclude) {
    let best = null;
    let bestDist = Infinity;
    for (const player of players) {
      if (player.team !== team || player === exclude || player.role === 'GK') continue;
      const dist = distance(player.x, player.y, ball.x, ball.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = player;
      }
    }
    return best;
  }

  function kickBall(from, tx, ty, speed, rise) {
    const dx = tx - from.x;
    const dy = ty - from.y;
    const dist = Math.hypot(dx, dy) || 1;
    ball.x = from.x + (dx / dist) * 18;
    ball.y = from.y + (dy / dist) * 18;
    ball.vx = (dx / dist) * speed;
    ball.vy = (dy / dist) * speed;
    ball.vz = rise;
    ball.z = Math.max(ball.z, 2);
  }

  function doPass(carrier) {
    const receiver = bestPassReceiver(carrier);
    if (receiver === null) return 0;
    const lead = 0.22;
    kickBall(carrier, receiver.x + receiver.vx * lead, receiver.y + receiver.vy * lead, BALL.passSpeed, 0);
    state.passTarget = receiver;
    state.passFromTeam = carrier.team;
    state.lastTouch = carrier;
    state.carrier = null;
    return EVENT_PASS;
  }

  function doThroughPass(carrier, tx, ty) {
    kickBall(carrier, tx, ty, BALL.throughSpeed, 0);
    state.passTarget = nearestTeammateToBall(carrier.team, carrier);
    state.passFromTeam = carrier.team;
    state.lastTouch = carrier;
    state.carrier = null;
    return EVENT_PASS;
  }

  function doShoot(carrier, aimY) {
    const targetX = goalLineX(carrier.team);
    const staminaFactor = 0.7 + 0.3 * (carrier.stamina / 100);
    const error = Math.max(3, 10 + (100 - carrier.stamina) * 0.22 - state.buildUp * 2.5);
    const targetY = goalCentreY() + aimY * 42 + (random() * 2 - 1) * error;
    kickBall(carrier, targetX, targetY, BALL.shotSpeed * staminaFactor, BALL.shotRise * staminaFactor);
    state.passTarget = null;
    state.passFromTeam = -1;
    state.lastTouch = carrier;
    state.carrier = null;
    return EVENT_SHOT;
  }

  function spawnConfetti(x, y) {
    const colours = ['#f2b705', '#12a5a4', '#f4f6f8', '#e4572e', '#7b2fbe'];
    let spawned = 0;
    for (const piece of confetti) {
      if (piece.active) continue;
      piece.active = true;
      piece.x = x + (random() * 2 - 1) * 40;
      piece.y = y + (random() * 2 - 1) * 30;
      piece.vx = (random() * 2 - 1) * 160;
      piece.vy = -120 - random() * 160;
      piece.color = colours[Math.floor(random() * colours.length)];
      piece.life = 1.6 + random() * 0.8;
      spawned += 1;
      if (spawned >= 90) break;
    }
  }

  function awardGoal(scoringTeam, scorer) {
    if (scoringTeam === HOME) state.scoreHome += 1;
    else state.scoreAway += 1;
    const clock = matchClock(state.elapsed, state.matchSeconds);
    state.scorers.push({ team: scoringTeam, name: scorer ? scorer.name : '—', minute: clock.minute });
    state.lastGoalTeam = scoringTeam;
    state.goalFlash = CELEBRATION_SECONDS;
    state.excitement = 1;
    state.phase = PHASE_CELEBRATION;
    state.phaseT = CELEBRATION_SECONDS;
    state.carrier = null;
    spawnConfetti(ball.x, ball.y);
    return scoringTeam === HOME ? EVENT_GOAL_HOME : EVENT_GOAL_AWAY;
  }

  function updateConfetti(dt) {
    for (const piece of confetti) {
      if (!piece.active) continue;
      piece.life -= dt;
      if (piece.life <= 0) {
        piece.active = false;
        continue;
      }
      piece.vy += 420 * dt;
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
    }
  }

  /** Where each AI player wants to be this step, given who has the ball. */
  function aiTargets() {
    const carrier = state.carrier;
    const carrierTeam = carrier ? carrier.team : -1;
    const ballLoose = carrier === null;
    for (const player of players) {
      const isControlled = players.indexOf(player) === state.controlledIndex && player.team === HOME;
      if (isControlled) continue;
      player.sprinting = false;
      if (player.role === 'GK') {
        // Guard the line from near the middle of the mouth: a keeper who stands
        // central leaves the corners open, and must read a shot to get there.
        const lineX = ownGoalLineX(player.team) + (player.team === HOME ? 26 : -26);
        let targetY = clamp(ball.y, goalCentreY() - 30, goalCentreY() + 30);
        let targetX = lineX;
        // A fast ball heading for this goal: dive at its predicted crossing point,
        // with a keeper's guess that can be wrong — a shot placed in a corner beats
        // a dive, which is what makes shooting worth aiming.
        const incoming = state.carrier === null && Math.hypot(ball.vx, ball.vy) > 420
          && Math.sign(ball.vx) === (player.team === HOME ? -1 : 1);
        const distToLine = Math.abs(ball.x - ownGoalLineX(player.team));
        if (incoming && distToLine < 360) {
          if (player.diveY === null) {
            const t = (ownGoalLineX(player.team) - ball.x) / ball.vx;
            const crossY = ball.y + ball.vy * t;
            player.diveY = clamp(crossY + (random() * 2 - 1) * 55, goalCentreY() - 70, goalCentreY() + 70);
          }
          targetY = player.diveY;
          targetX = lineX;
          player.sprinting = true;
        } else {
          player.diveY = null;
        }
        if (ballLoose && ball.z < 20 && Math.hypot(ball.vx, ball.vy) < 200
          && distance(ball.x, ball.y, ownGoalLineX(player.team), goalCentreY()) < 170) {
          targetX = ball.x;
          targetY = ball.y;
        }
        player.targetX = targetX;
        player.targetY = targetY;
        continue;
      }
      if (ballLoose) {
        if (state.passTarget === player) {
          // Run to meet the pass: aim at where the ball will be.
          const speed = Math.hypot(ball.vx, ball.vy);
          const t = speed > 60 ? clamp(distance(player.x, player.y, ball.x, ball.y) / speed, 0, 0.8) : 0;
          player.targetX = ball.x + ball.vx * t;
          player.targetY = ball.y + ball.vy * t;
          player.sprinting = true;
          continue;
        }
        // The nearest outfield player of each team chases the loose ball.
        let nearest = null;
        let nearestDist = Infinity;
        for (const mate of players) {
          if (mate.team !== player.team || mate.role === 'GK') continue;
          const d = distance(mate.x, mate.y, ball.x, ball.y);
          if (d < nearestDist) {
            nearestDist = d;
            nearest = mate;
          }
        }
        if (nearest === player) {
          player.targetX = ball.x;
          player.targetY = ball.y;
          player.sprinting = nearestDist > 120;
        } else {
          player.targetX = player.homeX;
          player.targetY = player.homeY;
        }
        continue;
      }
      if (player.team === carrierTeam) {
        if (player === carrier) {
          // Carry the ball toward goal, keeping a lane open.
          const gx = goalLineX(player.team);
          const spread = player.role === 'FWD' ? 0 : (player.y < goalCentreY() ? -46 : 46);
          player.targetX = gx - attackDirection(player.team) * 60;
          player.targetY = clamp(goalCentreY() + spread, PITCH.y + 60, PITCH.y + PITCH.h - 60);
          player.sprinting = distance(player.x, player.y, gx, goalCentreY()) > 320;
        } else {
          // Support: push up-field of the ball and spread wide, ready for a pass.
          const dir = attackDirection(player.team);
          const ahead = clamp(player.homeX + (ball.x - player.homeX) * 0.45, PITCH.x + 40, PITCH.x + PITCH.w - 40);
          player.targetX = ahead + dir * 30;
          player.targetY = clamp(player.homeY + (ball.y - player.homeY) * 0.3, PITCH.y + 40, PITCH.y + PITCH.h - 40);
        }
      } else {
        // Defending: the nearest outfield player presses the carrier, the rest go goalside.
        let nearest = null;
        let nearestDist = Infinity;
        for (const mate of players) {
          if (mate.team !== player.team || mate.role === 'GK') continue;
          const d = distance(mate.x, mate.y, carrier.x, carrier.y);
          if (d < nearestDist) {
            nearestDist = d;
            nearest = mate;
          }
        }
        if (nearest === player) {
          player.targetX = carrier.x;
          player.targetY = carrier.y;
          player.sprinting = nearestDist > 60;
        } else {
          const gx = ownGoalLineX(player.team);
          player.targetX = carrier.x + (gx - carrier.x) * 0.35;
          player.targetY = clamp(player.homeY * 0.6 + carrier.y * 0.4, PITCH.y + 40, PITCH.y + PITCH.h - 40);
        }
      }
    }
  }

  /** The away carrier's decisions: shoot in range, pass when pressed, dribble otherwise. */
  function aiCarrierDecision(carrier, dt) {
    if (carrier.team === HOME) return 0;
    const gx = goalLineX(AWAY);
    const distGoal = distance(carrier.x, carrier.y, gx, goalCentreY());
    let nearestFoe = Infinity;
    for (const foe of players) {
      if (foe.team === carrier.team) continue;
      nearestFoe = Math.min(nearestFoe, distance(foe.x, foe.y, carrier.x, carrier.y));
    }
    if (distGoal < 340 && Math.abs(carrier.y - goalCentreY()) < 160 && random() < 1.6 * dt) {
      return doShoot(carrier, (random() * 2 - 1) * 0.8);
    }
    if (nearestFoe < 46 && random() < 1.4 * dt) {
      return doPass(carrier);
    }
    return 0;
  }

  function updateBall(dt) {
    if (state.carrier !== null) {
      const carrier = state.carrier;
      ball.x = carrier.x + carrier.faceX * 17;
      ball.y = carrier.y + carrier.faceY * 17;
      ball.z = 0;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      return 0;
    }
    const friction = ball.z > 4 ? BALL.airFriction : BALL.friction;
    const damp = Math.exp(-friction * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.z > 0 || ball.vz > 0) {
      ball.vz -= BALL.gravity * dt;
      ball.z += ball.vz * dt;
      if (ball.z <= 0) {
        ball.z = 0;
        ball.vz = 0;
      }
    }
    let events = 0;
    const speedNow = Math.hypot(ball.vx, ball.vy);
    const centreY = goalCentreY();
    const inMouth = ball.y > centreY - GOAL.halfHeight && ball.y < centreY + GOAL.halfHeight;
    // Goals: the ball crossing a line inside the mouth scores; outside it, it bounces.
    if (ball.x - BALL.radius <= PITCH.x) {
      if (inMouth && ball.vx < 0) {
        ball.x = PITCH.x - 10;
        return awardGoal(AWAY, state.lastTouch);
      }
      ball.x = PITCH.x + BALL.radius;
      ball.vx = Math.abs(ball.vx) * 0.55;
    } else if (ball.x + BALL.radius >= PITCH.x + PITCH.w) {
      if (inMouth && ball.vx > 0) {
        ball.x = PITCH.x + PITCH.w + 10;
        return awardGoal(HOME, state.lastTouch);
      }
      ball.x = PITCH.x + PITCH.w - BALL.radius;
      ball.vx = -Math.abs(ball.vx) * 0.55;
    }
    if (ball.y - BALL.radius <= PITCH.y) {
      ball.y = PITCH.y + BALL.radius;
      ball.vy = Math.abs(ball.vy) * 0.55;
    } else if (ball.y + BALL.radius >= PITCH.y + PITCH.h) {
      ball.y = PITCH.y + PITCH.h - BALL.radius;
      ball.vy = -Math.abs(ball.vy) * 0.55;
    }
    // The keeper claims a fast ball it gets a glove to.
    for (const player of players) {
      if (player.role !== 'GK') continue;
      if (speedNow > 380 && ball.z < 30 && distance(player.x, player.y, ball.x, ball.y) < 26) {
        state.carrier = player;
        state.passTarget = null;
        state.lastTouch = player;
        state.buildUp = 0;
        ball.vx = 0;
        ball.vy = 0;
        ball.vz = 0;
        ball.z = 0;
        events |= EVENT_SAVE;
        break;
      }
    }
    // A loose ball is trapped by the first player close enough while it is slow and
    // low. The pass's intended receiver traps it first-time at any pass speed, so a
    // short pass arrives at feet instead of flying past; anyone else must wait for
    // the ball to slow down, which is what makes interceptions a chase.
    if (state.carrier === null && ball.z < 14) {
      let best = null;
      let bestDist = Infinity;
      for (const player of players) {
        const isTarget = state.passTarget === player;
        const radius = isTarget ? 30 : PLAYER.takeRadius;
        const maxSpeed = isTarget ? 640 : BALL.trapSpeed;
        if (speedNow > maxSpeed) continue;
        const d = distance(player.x, player.y, ball.x, ball.y);
        if (d < radius && d < bestDist) {
          bestDist = d;
          best = player;
        }
      }
      if (best !== null) {
        const sameTeam = state.passFromTeam === best.team;
        state.carrier = best;
        state.lastTouch = best;
        if (sameTeam && state.passTarget === best) {
          state.buildUp += 1;
          best.boost = PLAYER.firstTouchBoost;
        } else {
          state.buildUp = 0;
        }
        state.passTarget = null;
        state.passFromTeam = -1;
        if (best.team === HOME && best.role !== 'GK') state.controlledIndex = players.indexOf(best);
      }
    }
    // Danger zone: the crowd murmurs the first time an attack reaches a goal.
    const nearGoal = Math.min(ball.x - PITCH.x, PITCH.x + PITCH.w - ball.x) < 210;
    if (nearGoal && !state.dangerNearGoal) events |= EVENT_NEAR_MISS;
    state.dangerNearGoal = nearGoal;
    return events;
  }

  function updateTackles(dt) {
    if (state.carrier === null || state.protectT > 0) return 0;
    const carrier = state.carrier;
    for (const foe of players) {
      if (foe.team === carrier.team || foe.stealCooldown > 0) continue;
      if (distance(foe.x, foe.y, carrier.x, carrier.y) > PLAYER.tackleRadius) continue;
      foe.stealCooldown = PLAYER.tackleCooldown;
      // One attempt each cooldown window: about a one-in-three chance to win it,
      // so a defender glued to the carrier takes the ball in a couple of seconds.
      if (random() < PLAYER.tackleChance) {
        state.carrier = foe;
        state.lastTouch = foe;
        state.buildUp = 0;
        state.passTarget = null;
        ball.vx = foe.faceX * 60;
        ball.vy = foe.faceY * 60;
        if (foe.team === HOME && foe.role !== 'GK') state.controlledIndex = players.indexOf(foe);
        return EVENT_STEAL;
      }
    }
    return 0;
  }

  /**
   * One fixed step. `control` is the human input for the controlled player:
   * { mx, my, sprint, pass, shoot, shootAim, through, switchPlayer }.
   */
  function step(dt, control) {
    let events = 0;
    updateConfetti(dt);
    if (state.goalFlash > 0) state.goalFlash -= dt;
    if (state.phase === PHASE_OVER) return 0;

    if (state.phase === PHASE_KICKOFF) {
      state.phaseT -= dt;
      if (state.phaseT <= 0) {
        state.phase = PHASE_PLAY;
        events |= EVENT_KICKOFF;
      }
      return events;
    }
    if (state.phase === PHASE_CELEBRATION) {
      state.phaseT -= dt;
      // The ball settles in the net while the crowd celebrates.
      ball.vx *= 0.9;
      ball.vy *= 0.9;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      if (state.phaseT <= 0) {
        state.kickoffTeam = state.lastGoalTeam === HOME ? AWAY : HOME;
        resetPositions(state.kickoffTeam);
      }
      return events;
    }

    // PHASE_PLAY: the clock runs, and the match can end.
    state.elapsed += dt;
    if (state.protectT > 0) state.protectT -= dt;
    if (state.elapsed >= state.matchSeconds) {
      state.elapsed = state.matchSeconds;
      state.phase = PHASE_OVER;
      state.carrier = null;
      return EVENT_FULLTIME;
    }

    const controlled = players[state.controlledIndex];
    const carrier = state.carrier;

    // The human's one-shot actions.
    if (carrier === controlled && control) {
      if (control.pass) events |= doPass(carrier);
      else if (control.shoot) events |= doShoot(carrier, control.shootAim || 0);
      else if (control.through) events |= doThroughPass(carrier, control.through.x, control.through.y);
    }
    if (control && control.switchPlayer && carrier !== controlled) {
      const next = nearestTeammateToBall(HOME, controlled);
      if (next !== null) state.controlledIndex = players.indexOf(next);
    }

    // The away carrier thinks, then everyone steers. A keeper of either side
    // distributes after a short hold instead of standing on the ball.
    if (state.carrier !== null && state.carrier.role === 'GK') {
      state.gkHoldT += dt;
      if (state.gkHoldT > 0.8) {
        state.gkHoldT = 0;
        events |= doPass(state.carrier);
      }
    } else {
      state.gkHoldT = 0;
    }
    if (state.carrier !== null) events |= aiCarrierDecision(state.carrier, dt);
    aiTargets();
    state.aiClock += dt;
    for (const player of players) {
      const isControlled = player === players[state.controlledIndex] && player.team === HOME;
      if (isControlled && control) {
        const len = Math.hypot(control.mx, control.my);
        player.sprinting = control.sprint && len > 0;
        if (len > 0) {
          const speed = speedOf(player);
          const wantX = (control.mx / len) * speed;
          const wantY = (control.my / len) * speed;
          const blend = Math.min(1, dt * 12);
          player.vx += (wantX - player.vx) * blend;
          player.vy += (wantY - player.vy) * blend;
          player.faceX = control.mx / len;
          player.faceY = control.my / len;
        } else {
          player.vx *= Math.max(0, 1 - dt * 10);
          player.vy *= Math.max(0, 1 - dt * 10);
          player.sprinting = false;
        }
        player.x = clamp(player.x + player.vx * dt, PITCH.x - GOAL.depth, PITCH.x + PITCH.w + GOAL.depth);
        player.y = clamp(player.y + player.vy * dt, PITCH.y - 14, PITCH.y + PITCH.h + 14);
      } else {
        steer(player, player.targetX, player.targetY, dt);
      }
      updateStamina(player, dt);
    }

    events |= updateTackles(dt);
    events |= updateBall(dt);

    // The crowd: excited near a goal, roaring after one, settling otherwise.
    const nearGoal = Math.min(ball.x - PITCH.x, PITCH.x + PITCH.w - ball.x) < 260;
    const target = state.goalFlash > 0 ? 1 : nearGoal ? 0.55 : 0.15;
    state.excitement += (target - state.excitement) * Math.min(1, dt * (target > state.excitement ? 2.5 : 0.5));
    return events;
  }

  reset();
  return { state, reset, step };
}
