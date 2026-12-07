// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the
// backdrop colour. Canvas shapes and text throughout: the pitch with its marked areas,
// the two goals with nets, readable kits with numbers, a ball that reads at speed, a
// scoreboard with the clock, and a crowd that bounces with the excitement of the game.
import { BALL, BUILD_UP_TARGET, FIELD, FONT, GOAL, PALETTE, PITCH, TEAMS } from './config.js';
import { PHASE_CELEBRATION, PHASE_KICKOFF, PHASE_OVER, PHASE_PLAY, matchClock } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 32, bottom: 76 };
const STAND_TOP = 88;
const STAND_BOTTOM = 652;
const CROWD_COLOURS = ['#f4f6f8', '#f2b705', '#e4572e', '#12a5a4', '#e8b4b8', '#9fb8a6', '#d9c27a'];

function goalCentreY() {
  return PITCH.y + PITCH.h / 2;
}

export function createRenderer(canvas, crowdRandom) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  // The crowd is fixed for a seed: each dot keeps its seat and its bounce phase.
  const crowd = [];
  for (let row = 0; row < 3; row += 1) {
    for (let x = 24; x < FIELD.width - 16; x += 26) {
      crowd.push({ x: x + crowdRandom() * 12, y: 22 + row * 24, phase: crowdRandom() * Math.PI * 2, colour: CROWD_COLOURS[Math.floor(crowdRandom() * CROWD_COLOURS.length)] });
    }
    for (let x = 24; x < FIELD.width - 16; x += 26) {
      crowd.push({ x: x + crowdRandom() * 12, y: STAND_BOTTOM + 16 + row * 20, phase: crowdRandom() * Math.PI * 2, colour: CROWD_COLOURS[Math.floor(crowdRandom() * CROWD_COLOURS.length)] });
    }
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function font(size, bold) {
    const key = `${bold ? 'b' : ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${bold ? '700 ' : ''}${size}px ${FONT}`);
    return fonts.get(key);
  }

  function text(value, x, y, size, color, align, bold = false) {
    context.font = font(size, bold);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawStands(state, now) {
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, 0, FIELD.width, STAND_TOP);
    context.fillRect(0, STAND_BOTTOM, FIELD.width, FIELD.height - STAND_BOTTOM);
    context.fillStyle = PALETTE.standEdge;
    context.fillRect(0, STAND_TOP - 4, FIELD.width, 4);
    context.fillRect(0, STAND_BOTTOM, FIELD.width, 4);
    const bounce = state.excitement;
    for (const dot of crowd) {
      const lift = bounce * Math.abs(Math.sin(now / 260 + dot.phase)) * 7;
      context.fillStyle = dot.colour;
      context.beginPath();
      context.arc(dot.x, dot.y - lift, 4.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPitch() {
    // Mowing stripes.
    for (let i = 0; i < 11; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(PITCH.x + (i * PITCH.w) / 11, PITCH.y, PITCH.w / 11 + 1, PITCH.h);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    // Halfway line, centre circle and spot.
    context.beginPath();
    context.moveTo(PITCH.x + PITCH.w / 2, PITCH.y);
    context.lineTo(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.x + PITCH.w / 2, goalCentreY(), 80, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH.x + PITCH.w / 2, goalCentreY(), 4, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes, goal areas, arcs and corner arcs, both ends.
    for (const side of [0, 1]) {
      const lx = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
      const dir = side === 0 ? 1 : -1;
      context.strokeRect(Math.min(lx, lx + dir * 150), goalCentreY() - 150, 150, 300);
      context.strokeRect(Math.min(lx, lx + dir * 70), goalCentreY() - 90, 70, 180);
      context.beginPath();
      context.arc(lx + dir * 105, goalCentreY(), 4, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(lx + dir * 105, goalCentreY(), 70, side === 0 ? -Math.PI / 3 : Math.PI - Math.PI / 3, side === 0 ? Math.PI / 3 : Math.PI + Math.PI / 3);
      context.stroke();
      for (const cy of [PITCH.y, PITCH.y + PITCH.h]) {
        context.beginPath();
        context.arc(lx, cy, 14, 0, Math.PI * 2);
        context.stroke();
      }
    }
  }

  function drawGoals() {
    const cy = goalCentreY();
    for (const side of [0, 1]) {
      const outer = side === 0 ? PITCH.x - GOAL.depth : PITCH.x + PITCH.w;
      const inner = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
      const x0 = Math.min(outer, inner);
      context.fillStyle = 'rgba(223, 230, 221, 0.16)';
      context.fillRect(x0, cy - GOAL.halfHeight, GOAL.depth, GOAL.halfHeight * 2);
      context.strokeStyle = 'rgba(223, 230, 221, 0.5)';
      context.lineWidth = 1;
      for (let gx = x0 + 6; gx < x0 + GOAL.depth; gx += 8) {
        context.beginPath();
        context.moveTo(gx, cy - GOAL.halfHeight);
        context.lineTo(gx, cy + GOAL.halfHeight);
        context.stroke();
      }
      for (let gy = cy - GOAL.halfHeight + 8; gy < cy + GOAL.halfHeight; gy += 10) {
        context.beginPath();
        context.moveTo(x0, gy);
        context.lineTo(x0 + GOAL.depth, gy);
        context.stroke();
      }
      context.strokeStyle = PALETTE.net;
      context.lineWidth = 4;
      context.strokeRect(x0, cy - GOAL.halfHeight, GOAL.depth, GOAL.halfHeight * 2);
    }
  }

  function drawPlayers(state) {
    const controlled = state.players[state.controlledIndex];
    for (const player of state.players) {
      const team = TEAMS[player.team];
      const kit = player.role === 'GK' ? team.keeperKit : team.kit;
      context.fillStyle = PALETTE.shadow;
      context.beginPath();
      context.ellipse(player.x + 2, player.y + 10, 13, 5, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = kit;
      context.beginPath();
      context.arc(player.x, player.y, 13, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = team.kitDark;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(player.x, player.y, 13, 0, Math.PI * 2);
      context.stroke();
      text(String(player.number), player.x, player.y + 4.5, 12, team.trim, 'center', true);
      if (player === controlled) {
        context.strokeStyle = PALETTE.gold;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(player.x, player.y, 18, 0, Math.PI * 2);
        context.stroke();
        // Stamina bar over the controlled player.
        context.fillStyle = 'rgba(0, 0, 0, 0.55)';
        context.fillRect(player.x - 18, player.y - 30, 36, 5);
        context.fillStyle = player.stamina < 15 ? PALETTE.danger : PALETTE.gold;
        context.fillRect(player.x - 17, player.y - 29, 34 * (player.stamina / 100), 3);
      }
      if (state.carrier === player) {
        context.fillStyle = PALETTE.gold;
        context.beginPath();
        context.moveTo(player.x, player.y - 24);
        context.lineTo(player.x - 5, player.y - 32);
        context.lineTo(player.x + 5, player.y - 32);
        context.closePath();
        context.fill();
      }
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    const speed = Math.hypot(ball.vx, ball.vy);
    // Motion trail on a fast ball, so it reads at speed.
    if (speed > 320 && state.carrier === null) {
      const len = Math.hypot(ball.vx, ball.vy) || 1;
      for (let i = 1; i <= 3; i += 1) {
        context.fillStyle = `rgba(248, 248, 242, ${0.25 - i * 0.06})`;
        context.beginPath();
        context.arc(ball.x - (ball.vx / len) * i * 10, ball.y - (ball.vy / len) * i * 10, BALL.radius - i, 0, Math.PI * 2);
        context.fill();
      }
    }
    const lift = ball.z * 0.9;
    const shadowScale = Math.max(0.4, 1 - ball.z / 260);
    context.fillStyle = PALETTE.shadow;
    context.beginPath();
    context.ellipse(ball.x, ball.y + 6, 9 * shadowScale, 4 * shadowScale, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = BALL.ball;
    context.beginPath();
    context.arc(ball.x, ball.y - lift, BALL.radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#22252a';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(ball.x, ball.y - lift, BALL.radius, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#22252a';
    context.beginPath();
    context.arc(ball.x, ball.y - lift, 2.6, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(ball.x - 4.5, ball.y - lift - 3, 1.6, 0, Math.PI * 2);
    context.arc(ball.x + 4.5, ball.y - lift - 3, 1.6, 0, Math.PI * 2);
    context.arc(ball.x, ball.y - lift + 5, 1.6, 0, Math.PI * 2);
    context.fill();
  }

  function drawConfetti(state) {
    for (const piece of state.confetti) {
      if (!piece.active) continue;
      context.fillStyle = piece.color;
      context.globalAlpha = Math.min(1, piece.life);
      context.fillRect(piece.x - 3, piece.y - 2, 6, 4);
    }
    context.globalAlpha = 1;
  }

  function clockText(state) {
    const clock = matchClock(state.elapsed, state.matchSeconds);
    const mm = String(clock.minute).padStart(2, '0');
    const ss = String(clock.second).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  function drawScoreboard(state) {
    const x = FIELD.width / 2 - 210;
    const y = 6;
    const w = 420;
    const h = 62;
    context.fillStyle = 'rgba(16, 28, 21, 0.92)';
    context.fillRect(x, y, w, h);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, w, h);
    text('GOL', x + 18, y + 30, 22, TEAMS[0].kit, 'left', true);
    text(String(state.scoreHome), x + 108, y + 32, 30, PALETTE.text, 'center', true);
    text('—', FIELD.width / 2, y + 30, 22, PALETTE.muted, 'center', true);
    text(String(state.scoreAway), x + w - 108, y + 32, 30, PALETTE.text, 'center', true);
    text('HAR', x + w - 18, y + 30, 22, TEAMS[1].kit, 'right', true);
    text(clockText(state), FIELD.width / 2, y + 56, 16, PALETTE.gold, 'center', true);
    if (state.buildUp >= 2 && state.phase === PHASE_PLAY) {
      const label = state.buildUp >= BUILD_UP_TARGET ? 'BUILD-UP x' + state.buildUp + ' · SHARP SHOT' : 'Build-up x' + state.buildUp;
      text(label, FIELD.width / 2, y + h + 18, 14, state.buildUp >= BUILD_UP_TARGET ? PALETTE.gold : PALETTE.muted, 'center', true);
    }
  }

  /** Stamina of the controlled player, bottom left, on a board strip. */
  function drawHud(state) {
    drawScoreboard(state);
    context.fillStyle = 'rgba(10, 20, 14, 0.78)';
    context.fillRect(0, FIELD.height - 34, FIELD.width, 34);
    const controlled = state.players[state.controlledIndex];
    text('STAMINA', 24, FIELD.height - 26, 13, PALETTE.muted, 'left', true);
    context.fillStyle = 'rgba(0, 0, 0, 0.55)';
    context.fillRect(24, FIELD.height - 20, 200, 8);
    context.fillStyle = controlled.stamina < 15 ? PALETTE.danger : PALETTE.gold;
    context.fillRect(25, FIELD.height - 19, 198 * (controlled.stamina / 100), 6);
    text('WASD move · Shift sprint · Space pass · X shoot · Click through ball · C switch · P pause · M mute', FIELD.width - 24, FIELD.height - 12, 12, PALETTE.muted, 'right');
  }

  function drawBanner(big, small, color) {
    context.fillStyle = 'rgba(13, 26, 18, 0.55)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const pop = 1 + 0.12 * Math.sin(Date.now() / 90);
    context.save();
    context.translate(FIELD.width / 2, FIELD.height / 2 - 10);
    context.scale(pop, pop);
    text(big, 0, 0, 84, color, 'center', true);
    context.restore();
    if (small) text(small, FIELD.width / 2, FIELD.height / 2 + 52, 24, PALETTE.text, 'center');
  }

  function drawPanel(title, lines, prompt, accent) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(13, 26, 18, 0.72)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = accent || PALETTE.panelEdge;
    context.lineWidth = 3;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 46, PALETTE.text, 'center', true);
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 23, PALETTE.gold, 'center', true);
  }

  function drawTitle(state, lastResult) {
    const lines = [
      'Stadion Senja · Golden Hour FC vs Harbor Rovers',
      '',
      'WASD / arrows — move · Shift — sprint (uses stamina)',
      'Space — pass to a teammate · Click — through ball',
      'X — shoot · C — switch player · P — pause · M — mute',
      'Build three passes in a row and your shot turns sharp.',
    ];
    if (lastResult) lines.push(`Last result at Stadion Senja: ${lastResult}`);
    drawPanel('GOLDEN HOUR FC', lines, 'Press Enter or click to kick off', PALETTE.gold);
  }

  function drawOver(state) {
    const home = state.scoreHome;
    const away = state.scoreAway;
    const result = home > away ? 'Golden Hour FC win the derby!' : away > home ? 'Harbor Rovers take it — run it back.' : 'Honours even at Stadion Senja.';
    const lines = [
      `Golden Hour FC ${home} — ${away} Harbor Rovers`,
      '',
      result,
      '',
    ];
    for (const goal of state.scorers) {
      lines.push(`${goal.minute}′  ${goal.name}  (${goal.team === 0 ? 'GOL' : 'HAR'})`);
    }
    if (state.scorers.length === 0) lines.push('No goals — a goalless derby.');
    drawPanel('FULL TIME', lines, 'Press Space to play again', PALETTE.gold);
  }

  /** Paint one frame: the ground, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, lastResult, now) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawStands(state, now);
    drawPitch();
    drawGoals();
    drawPlayers(state);
    drawBall(state);
    drawConfetti(state);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, lastResult);
      return;
    }
    drawHud(state);
    if (state.phase === PHASE_KICKOFF && screen === SCREEN_PLAY) {
      text('KICK-OFF', FIELD.width / 2, FIELD.height / 2 - 40, 44, PALETTE.text, 'center', true);
    } else if (state.phase === PHASE_CELEBRATION && state.goalFlash > 0) {
      drawBanner('GOAL!', state.lastGoalTeam === 0 ? 'Golden Hour FC score at Stadion Senja!' : 'Harbor Rovers score!', PALETTE.gold);
    }
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The derby waits for you.'], 'Press P to resume', PALETTE.gold);
    } else if (screen === SCREEN_OVER || state.phase === PHASE_OVER) {
      drawOver(state);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, view };
}
