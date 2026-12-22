// main.js — PASAR GRAND PRIX boot and game loop. States: title (autopilot
// demo racing behind it), countdown on the start grid, race, pause, podium.
// The simulation advances in fixed 1/60 steps; rendering is canvas 2D at a
// logical 1280x800 (920 road + 360 side panel), scaled by CSS to the window.
//
// Screenshot staging: ?shot=grid|drift|items|podium builds a deterministic
// scene (fixed seed, fixed animation time, simulation frozen) so the four
// entry screenshots render identically every load. ?seed=N reseeds a race.

import { createRace, stepRace, autopilotInput, updatePositions } from './ai-racers.js';
import { renderScene, ROAD_W } from './road-renderer.js';
import { drawHUD, drawPanel, PANEL_BUTTONS } from './hud.js';
import { drawTitle, drawGridBanner, drawCountdown, drawPaused, drawPodium } from './screens.js';
import { createInput } from './input.js';
import { createSound } from './sound.js';
import { TRACK_LEN, SEG_LEN, POWERUPS, FEATS, awardFeat } from './track-data.js';
import { mulberry32 } from './kart-physics.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed')) || 20261222;
const shot = params.get('shot');

const sound = createSound();
let state = createRace(seed);
let mode = 'title'; // title | grid | countdown | race | podium
let paused = false;
let autopilot = false;      // player-kart autopilot toggle during a race (T)
let countdownT = 0;
let lastCount = 4;
let goFlashT = 0;
let finishDelayT = 0;
let animT = 0;
let accumulator = 0;
let pendingUseItem = false;
let demoSeed = seed;
let emphasizeBoard = false;
let highlightPanel = false;
const frozen = Boolean(shot);

function spawnConfetti(count, rng) {
  const colors = ['#ff2e88', '#22d3ee', '#fde047', '#a78bfa', '#34d399', '#fb923c'];
  state.confetti = Array.from({ length: count }, () => ({
    x: rng() * ROAD_W,
    y: rng() * 560 - 40,
    vx: (rng() - 0.5) * 46,
    vy: 55 + rng() * 95,
    rot: rng() * 6.28,
    vr: (rng() - 0.5) * 7,
    size: 8 + rng() * 9,
    color: colors[Math.floor(rng() * colors.length)],
  }));
}

function updateConfetti(dt) {
  if (!state.confetti) return;
  for (const piece of state.confetti) {
    piece.x += piece.vx * dt + Math.sin(animT * 3 + piece.rot) * 22 * dt;
    piece.y += piece.vy * dt;
    piece.rot += piece.vr * dt;
    if (piece.y > 820) { piece.y = -16; piece.x = Math.random() * ROAD_W; }
  }
}

function startRace() {
  state = createRace(seed);
  mode = 'countdown';
  countdownT = 3.6;
  lastCount = 4;
  goFlashT = 0;
  finishDelayT = 0;
  paused = false;
  autopilot = false;
  emphasizeBoard = false;
  highlightPanel = false;
}

function enterPodium() {
  mode = 'podium';
  spawnConfetti(150, mulberry32(seed + 99));
  sound.fanfare();
  sound.silenceEngine();
}

function handleAction(action) {
  if (action === 'start') {
    if (mode === 'title' || mode === 'podium' || mode === 'race' || mode === 'countdown') startRace();
  } else if (action === 'item') {
    if (mode === 'race') pendingUseItem = true;
  } else if (action === 'pause') {
    if (mode === 'race' || mode === 'countdown') paused = !paused;
  } else if (action === 'sound') {
    sound.toggle();
  }
}

const input = createInput(canvas, (x, y) => {
  const button = PANEL_BUTTONS.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  if (button) { handleAction(button.id); return; }
  if (x < ROAD_W) {
    if (mode === 'title' || mode === 'podium') startRace();
    else if (mode === 'race') pendingUseItem = true; // click the road = use item
  }
});

function handlePressed() {
  for (const code of input.consumePressed()) {
    if (code === 'Enter') {
      if (mode === 'title' || mode === 'podium') startRace();
      else if (mode === 'race') pendingUseItem = true;
    } else if (code === 'KeyE') {
      if (mode === 'race') pendingUseItem = true;
    } else if (code === 'KeyR') {
      startRace();
    } else if (code === 'KeyP' || code === 'Escape') {
      handleAction('pause');
    } else if (code === 'KeyM') {
      sound.toggle();
    } else if (code === 'KeyT') {
      if (mode === 'race') {
        autopilot = !autopilot;
        state.toast = {
          text: autopilot ? 'AUTOPILOT ON — santai dulu' : 'AUTOPILOT OFF — kamu yang nyetir',
          until: state.time + 2,
        };
      }
    }
  }
}

// Sound cues from player-kart state transitions.
let prevItem = null;
let prevBoostT = 0;
let prevSpinT = 0;
function soundCues() {
  const player = state.player;
  if (player.item && !prevItem) sound.pickup();
  if (player.boostT > 0 && prevBoostT <= 0) sound.boost();
  if (player.spinT > 0 && prevSpinT <= 0) sound.spin();
  prevItem = player.item;
  prevBoostT = player.boostT;
  prevSpinT = player.spinT;
}

function stepSimulation(dt) {
  accumulator += dt;
  const step = 1 / 60;
  while (accumulator >= step) {
    accumulator -= step;
    if (mode === 'title') {
      stepRace(state, step, { ...autopilotInput(state), useItem: autopilotInput(state).useItem });
      if (state.finished) {
        demoSeed += 1;
        state = createRace(demoSeed); // fresh demo race behind the title
      }
    } else if (mode === 'race') {
      const drive = autopilot ? autopilotInput(state) : input.driveInput();
      if (pendingUseItem) { drive.useItem = true; pendingUseItem = false; }
      stepRace(state, step, drive);
      if (state.finished && finishDelayT === 0) {
        finishDelayT = 1.4;
        state.toast = { text: 'FINIS!', until: state.time + 1.6 };
      }
    }
  }
  if (mode === 'race' && finishDelayT > 0) {
    finishDelayT -= dt;
    if (finishDelayT <= 0) enterPodium();
  }
}

function render() {
  renderScene(ctx, state, animT);
  // Title and podium have their own full overlays; HUD would ghost behind them.
  if (mode !== 'title' && mode !== 'podium') {
    drawHUD(ctx, state, { emphasizeBoard, autopilot });
  }
  drawPanel(ctx, state, {
    highlight: highlightPanel,
    soundOn: sound.enabled,
    paused,
    racing: mode === 'race' || mode === 'countdown',
  });
  if (mode === 'title') drawTitle(ctx, animT);
  else if (mode === 'grid') drawGridBanner(ctx, 2);
  else if (mode === 'countdown') {
    drawGridBanner(ctx, Math.max(0, 4 - Math.ceil(countdownT)));
    drawCountdown(ctx, Math.max(1, Math.ceil(countdownT)));
  } else if (mode === 'race' && goFlashT > 0) {
    drawGridBanner(ctx, 5);
    drawCountdown(ctx, 0);
  } else if (mode === 'podium') {
    drawPodium(ctx, state, animT);
  }
  if (paused && (mode === 'race' || mode === 'countdown')) drawPaused(ctx);
}

let lastTimestamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  if (!frozen) {
    animT += dt;
    handlePressed();
    if (!paused) {
      if (mode === 'countdown') {
        countdownT -= dt;
        const count = Math.ceil(countdownT);
        if (count !== lastCount && count >= 1 && count <= 3) {
          lastCount = count;
          sound.countBeep(false);
        }
        if (countdownT <= 0) {
          mode = 'race';
          goFlashT = 0.85;
          awardFeat(state, 'Start Bersih');
          state.toast = { text: 'GO! Gas pol!', until: state.time + 1.6 };
          sound.countBeep(true);
        }
      } else {
        if (goFlashT > 0) goFlashT -= dt;
        stepSimulation(dt);
        if (mode === 'podium') updateConfetti(dt);
      }
    }
    soundCues();
    if (mode === 'race' && !paused) {
      sound.engine(Math.min(1.25, state.player.speed / 10500), state.player.drifting);
    } else if (mode !== 'race') {
      sound.silenceEngine();
    }
  }
  render();
  requestAnimationFrame(frame);
}

// ---- Deterministic screenshot staging (?shot=...) --------------------------

function setFeats(names) {
  for (const name of names) {
    const idx = FEATS.indexOf(name);
    if (idx >= 0) state.featsEarned[idx] = true;
  }
}

function placeKart(kart, progress, x, speed) {
  kart.progress = progress;
  kart.x = x;
  kart.speed = speed;
}

function setupShot(name) {
  state = createRace(seed);
  animT = 8.2;
  const player = state.player;
  if (name === 'grid') {
    mode = 'grid';
    state.time = 0;
  } else if (name === 'drift') {
    mode = 'race';
    state.time = 47.3;
    // Lap 3, entering the tight right-hander: mid-drift with boost flames,
    // crate slalom and an item row ahead, SINTA just in front. The staging
    // steps below carry the kart ~10 segments, into the corner itself.
    placeKart(player, 2 * TRACK_LEN + 238 * SEG_LEN, 0.3, 9900);
    player.drifting = true;
    player.driftDir = 1;
    player.driftCharge = 0.95;
    player.boostT = 1.4;
    player.slipCharge = 0.45;
    player.item = POWERUPS[0]; // Cabai Turbo
    const gaps = [2600, -1700, -3400, -5200, -7400, -10100, -13600];
    const lanes = [-0.2, -0.55, 0.5, -0.35, 0.25, -0.6, 0.45];
    state.racers.slice(1).forEach((kart, i) => {
      placeKart(kart, player.progress + gaps[i], lanes[i], 9300 - i * 220);
    });
    setFeats(['Start Bersih', 'Drift Pertama', 'Boost Sempurna', 'Posisi 1',
      'Setengah Jalan', 'Hindari 10 Peti', 'Pakai 3 Item', 'Nyaris Nabrak']);
    for (let i = 0; i < 12; i++) stepRace(state, 1 / 60, { throttle: 1, steer: 0.85, drift: true, useItem: false });
    // Normalise the staged moment: flat-out mid-drift, boost flames lit.
    player.drifting = true;
    player.driftDir = 1;
    player.driftCharge = Math.max(player.driftCharge, 0.95);
    player.boostT = Math.max(player.boostT, 1.2);
    player.speed = 9850;
    player.x = 0.32;
    player.steerVisual = 0.85;
    state.toast = { text: 'DRIFT BOOST!', until: state.time + 99 };
  } else if (name === 'items') {
    mode = 'race';
    state.time = 78.6;
    // Lap 4 in the lead, shield up, item row ahead; panel + board emphasised.
    placeKart(player, 3 * TRACK_LEN + 88 * SEG_LEN, -0.1, 9350);
    player.item = POWERUPS[1]; // Payung Shield
    player.shieldT = 6;
    const gaps = [-2600, -4300, -6100, -8200, -10600, -13300, -16400];
    const lanes = [0.4, -0.5, 0.15, -0.35, 0.55, -0.2, 0.3];
    state.racers.slice(1).forEach((kart, i) => {
      placeKart(kart, player.progress + gaps[i], lanes[i], 9100 - i * 240);
    });
    setFeats(['Start Bersih', 'Drift Pertama', 'Drift 3 Detik', 'Boost Sempurna',
      'Slipstream!', 'Gang Sempit', 'Hindari 10 Peti', 'Pakai 3 Item',
      'Kena Target', 'Perisai Aktif', 'Posisi 1', 'Setengah Jalan',
      'Lap Terakhir', 'Comeback 5 Posisi', 'Turbo Beruntun', 'Pemimpin Lap']);
    emphasizeBoard = true;
    highlightPanel = true;
    for (let i = 0; i < 20; i++) stepRace(state, 1 / 60, autopilotInput(state));
    if (!player.item) player.item = POWERUPS[1];
    player.shieldT = Math.max(player.shieldT, 5);
    state.toast = { text: 'ITEM BARU: Payung Shield — tekan E', until: state.time + 99 };
  } else if (name === 'podium') {
    mode = 'podium';
    state.time = 104.2;
    placeKart(player, 5 * TRACK_LEN + 900, 0, 6200);
    player.finished = true;
    player.finishTime = 96.4;
    const times = [98.1, 99.7, 101.3, 103.0, 105.2, 107.6, 110.4];
    const lanes = [-0.4, 0.45, -0.15, 0.3, -0.55, 0.1, -0.3];
    state.racers.slice(1).forEach((kart, i) => {
      placeKart(kart, 5 * TRACK_LEN - 1400 - i * 1900, lanes[i], 8800 - i * 260);
      kart.finished = true;
      kart.finishTime = times[i];
    });
    state.finished = true;
    setFeats(FEATS.slice(0, 22));
    spawnConfetti(150, mulberry32(seed + 99));
    state.toast = null;
  }
  updatePositions(state);
}

if (shot) setupShot(shot);
requestAnimationFrame(frame);
