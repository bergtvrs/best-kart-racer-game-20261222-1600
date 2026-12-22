// ai-racers.js — the whole race simulation: 8 karts (player + 7 AI), grid
// start, AI lane choice with crate avoidance and gentle rubber-banding, the
// deterministic autopilot that drives the demo and proves the race can be
// won, collisions with the 36 crates, item-box pickups, the alley shortcut,
// slipstream, laps, positions and feat triggers. Pure logic, no DOM: the
// browser loop and the headless Node test both call stepRace().

import {
  buildSegments, segmentAt, segmentIndexAt, RACER_DEFS, CRATES, ITEM_ROWS,
  ITEM_BOX_XS, SHORTCUT, TRACK_LEN, TOTAL_LAPS, SEG_LEN, FEATS, awardFeat,
} from './track-data.js';
import { createKart, stepKartDrive, applyBoost, clamp, mulberry32, MAX_SPEED } from './kart-physics.js';
import { grantItem, useItem, stepItems, hitKart } from './items.js';

// Grid slots behind the start line: two columns, player at the back (8th) so
// a win means overtaking the whole field. progress is negative pre-line.
const GRID = [
  { progress: -5200, x: 0 },     // player, back centre
  { progress: -900, x: -0.45 },  // pole
  { progress: -900, x: 0.45 },
  { progress: -2100, x: -0.45 },
  { progress: -2100, x: 0.45 },
  { progress: -3300, x: -0.45 },
  { progress: -3300, x: 0.45 },
  { progress: -4500, x: -0.45 },
];

export function createRace(seed = 20261222) {
  const state = {
    segments: buildSegments(),
    racers: RACER_DEFS.map((def, i) => createKart(def, i, GRID[i].progress, GRID[i].x)),
    time: 0,
    rng: mulberry32(seed),
    hazards: [],
    projectiles: [],
    particles: [],
    featsEarned: new Array(FEATS.length).fill(false),
    counters: {
      itemsUsed: 0, hits: 0, spins: 0, turbosInRow: 0,
      cratesDodged: 0, driftSeconds: 0, bestPosition: 8,
    },
    toast: null,
    brokenCrates: new Set(), // "lap:crateIndex" the player has smashed
    passedCrates: new Set(), // crate indices already counted as dodged
    lapStartTime: 0,
    lastLapTime: null,
    bestLapTime: null,
    playerLap: 1,
    finished: false,
  };
  state.player = state.racers[0];
  updatePositions(state);
  return state;
}

// Racers sorted by race progress (finished karts by finish time first).
export function updatePositions(state) {
  state.positions = [...state.racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  state.positions.forEach((kart, i) => { kart.position = i + 1; });
  return state.positions;
}

export function lapOf(kart) {
  return clamp(Math.floor(kart.progress / TRACK_LEN) + 1, 1, TOTAL_LAPS);
}

// Crate just ahead of a kart within `segments` segments, or null. Used by AI
// and autopilot lane choice and by the near-miss feat.
function crateAhead(state, kart, segments) {
  const seg = segmentIndexAt(kart.progress);
  for (let i = 0; i < CRATES.length; i++) {
    const crate = CRATES[i];
    let ahead = crate.seg - seg;
    if (ahead < 0) ahead += state.segments.length;
    if (ahead >= 1 && ahead <= segments && Math.abs(crate.x - kart.x) < 0.55) {
      return { crate, index: i, ahead };
    }
  }
  return null;
}

// Lane a kart should aim for: racing line wobble, swerve around crates, and
// (for the autopilot and brave AI) dive into the alley shortcut.
function targetLane(state, kart, brave) {
  const seg = segmentIndexAt(kart.progress);
  if (brave && seg >= SHORTCUT.signSeg - 6 && seg <= SHORTCUT.toSeg) return 1.42;
  const threat = crateAhead(state, kart, 13);
  if (threat) return clamp(threat.crate.x + (kart.x <= threat.crate.x ? -0.85 : 0.85), -0.85, 0.85);
  return Math.sin(state.time * kart.aiFreq + kart.aiPhase) * 0.5;
}

// Deterministic autopilot input for the player kart: full throttle, steer to
// the target lane, drift the hard corners, fire items when they help. This
// drives the title-screen demo and the headless proof that the race is
// winnable from 8th on the grid.
export function autopilotInput(state) {
  const kart = state.player;
  const curve = segmentAt(state.segments, kart.progress).curve;
  const lane = targetLane(state, kart, true);
  const steer = clamp((lane - kart.x) * 1.7, -1, 1);
  const drift = Math.abs(curve) >= 3.6 && kart.speed > MAX_SPEED * 0.55
    && Math.sign(steer) === Math.sign(curve);
  return { throttle: 1, steer, drift, useItem: shouldUseItem(state, kart) };
}

function shouldUseItem(state, kart) {
  if (!kart.item) return false;
  const kind = kart.item.kind;
  if (kind === 'boost' || kind === 'star' || kind === 'shield') {
    return Math.abs(segmentAt(state.segments, kart.progress).curve) < 3;
  }
  if (kind === 'zap' || kind === 'slow') {
    return state.racers.some((o) => o !== kart && o.progress > kart.progress
      && o.progress - kart.progress < 11000);
  }
  if (kind === 'drop') {
    return state.racers.some((o) => o !== kart && o.progress < kart.progress
      && kart.progress - o.progress < 6000);
  }
  return false;
}

// One AI kart's input for this step: chase a target speed (skill-based, with
// mild rubber-banding toward the player so the pack stays honest), steer to
// its lane, drift hard corners, use items after a think delay.
function aiInput(state, kart) {
  const curve = segmentAt(state.segments, kart.progress).curve;
  const gapToPlayer = kart.progress - state.player.progress;
  const rubberBand = clamp(1 - gapToPlayer / 90000, 0.94, 1.05);
  let targetSpeed = MAX_SPEED * kart.skill * rubberBand;
  if (Math.abs(curve) >= 4.5) targetSpeed *= 0.9;
  const lane = targetLane(state, kart, kart.id % 3 === 0);
  const steer = clamp((lane - kart.x) * 1.5, -1, 1);
  const drift = Math.abs(curve) >= 4.2 && kart.speed > MAX_SPEED * 0.6
    && Math.sign(steer) === Math.sign(curve);
  return {
    throttle: kart.speed < targetSpeed ? 1 : 0,
    steer,
    drift,
    useItem: kart.item !== null && kart.itemDelay <= 0 && shouldUseItem(state, kart),
  };
}

// Spawn a few screen-space particles behind the player kart (drift smoke,
// boost flames). The renderer draws them; positions are logical 1280x800.
function spawnPlayerParticles(state, dt) {
  const kart = state.player;
  const rate = kart.drifting ? 90 : kart.boostT > 0 ? 70 : 0;
  if (rate > 0 && state.rng() < rate * dt) {
    state.particles.push({
      x: 460 + (state.rng() - 0.5) * 150 - kart.steerVisual * 40,
      y: 712 + state.rng() * 26,
      vx: (state.rng() - 0.5) * 130 - kart.steerVisual * 160,
      vy: 60 + state.rng() * 90,
      life: 0.55 + state.rng() * 0.4,
      maxLife: 0.95,
      size: kart.drifting ? 13 + state.rng() * 16 : 9 + state.rng() * 10,
      color: kart.drifting ? 'rgba(226,232,240,' : 'rgba(251,146,60,',
    });
  }
  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.size += dt * 26;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
}

// Advance the whole race by dt. playerInput: {throttle, steer, drift,
// useItem} — or pass autopilotInput(state) for demo/proof runs.
export function stepRace(state, dt, playerInput) {
  state.time += dt;
  const player = state.player;

  for (const kart of state.racers) {
    if (kart.finished) {
      // Finished karts cruise past the line and slow down.
      kart.speed = Math.max(0, kart.speed - 3000 * dt);
      kart.progress += kart.speed * dt;
      continue;
    }
    const input = kart.isPlayer ? playerInput : aiInput(state, kart);
    if (kart.itemDelay > 0) kart.itemDelay -= dt;
    if (input.useItem) useItem(state, kart);
    const curve = segmentAt(state.segments, kart.progress).curve;
    const wasDrifting = kart.drifting;
    stepKartDrive(kart, input, dt, curve);

    if (kart.isPlayer) {
      if (kart.justDrifted) awardFeat(state, 'Drift Pertama');
      if (kart.drifting) {
        state.counters.driftSeconds += dt;
        if (kart.driftCharge >= 1.4) awardFeat(state, 'Boost Sempurna');
        if (state.counters.driftSeconds >= 3) awardFeat(state, 'Drift 3 Detik');
        if (state.counters.driftSeconds >= 9) awardFeat(state, 'Raja Drift');
      }
      if (wasDrifting && !kart.drifting && kart.boostT > 0) {
        state.toast = { text: 'DRIFT BOOST!', until: state.time + 1.6 };
      }
    }

    // Alley shortcut: riding the right shoulder through the gang banks
    // bonus distance once per lap.
    const seg = segmentIndexAt(kart.progress);
    if (seg >= SHORTCUT.fromSeg && seg <= SHORTCUT.toSeg && kart.x > SHORTCUT.minX
      && kart.speed > MAX_SPEED * 0.35) {
      kart.progress += kart.speed * dt * 0.85;
      const lap = lapOf(kart);
      if (kart.shortcutLap !== lap) {
        kart.shortcutLap = lap;
        if (kart.isPlayer) {
          awardFeat(state, 'Gang Sempit');
          state.toast = { text: 'GANG SEMPIT! Jalan pintas!', until: state.time + 2 };
        }
      }
    }

    // Item boxes: crossing a row over a box grants a power-up, once per row
    // per lap (the crossing window spans a couple of steps).
    for (const rowSeg of ITEM_ROWS) {
      const lapIndex = Math.floor(kart.progress / TRACK_LEN);
      const rowZ = lapIndex * TRACK_LEN + rowSeg * SEG_LEN;
      const rowKey = `${lapIndex}:${rowSeg}`;
      if (kart.lastItemRow !== rowKey
        && Math.abs(kart.progress - rowZ) < kart.speed * dt * 0.5 + 60
        && ITEM_BOX_XS.some((bx) => Math.abs(kart.x - bx) < 0.42)) {
        kart.lastItemRow = rowKey;
        grantItem(state, kart);
      }
    }

    // Finish: 5 full laps from the line.
    if (kart.progress >= TOTAL_LAPS * TRACK_LEN) {
      kart.finished = true;
      kart.finishTime = state.time;
      if (kart.isPlayer) {
        state.finished = true;
        awardFeat(state, 'Finis 5 Lap');
        if (state.counters.spins === 0) awardFeat(state, 'Tanpa Spin');
      }
    }
  }

  // Player vs the 36 crates: smash through at a speed cost (once per crate
  // per lap), count clean dodges and near misses for feats.
  const playerSeg = segmentIndexAt(player.progress);
  const playerLap = lapOf(player);
  for (let i = 0; i < CRATES.length; i++) {
    const crate = CRATES[i];
    const key = `${playerLap}:${i}`;
    if (crate.seg === playerSeg && Math.abs(player.x - crate.x) < 0.3
      && player.speed > 2000 && !state.brokenCrates.has(key)) {
      state.brokenCrates.add(key);
      if (player.shieldT > 0) {
        player.shieldT = 0;
        state.toast = { text: 'Peti hancur — perisai menahan!', until: state.time + 1.8 };
        awardFeat(state, 'Perisai Aktif');
      } else {
        player.speed *= 0.45;
        state.toast = { text: 'Nabrak peti!', until: state.time + 1.6 };
      }
    }
    let behind = playerSeg - crate.seg;
    if (behind < 0) behind += state.segments.length;
    if (behind === 2 && !state.passedCrates.has(key) && player.speed > 3000) {
      state.passedCrates.add(key);
      if (!state.brokenCrates.has(key)) {
        state.counters.cratesDodged++;
        if (state.counters.cratesDodged >= 10) awardFeat(state, 'Hindari 10 Peti');
        if (Math.abs(player.x - crate.x) < 0.62) awardFeat(state, 'Nyaris Nabrak');
      }
    }
  }

  // Slipstream: sit in a rival's wake to charge a free boost.
  const wake = state.racers.find((o) => o !== player && !o.finished
    && o.progress - player.progress > 700 && o.progress - player.progress < 3000
    && Math.abs(o.x - player.x) < 0.38);
  if (wake && player.speed > MAX_SPEED * 0.5) {
    player.slipCharge = Math.min(1, player.slipCharge + dt / 1.15);
    if (player.slipCharge >= 1) {
      player.slipCharge = 0;
      applyBoost(player, 1.5, 1.24);
      awardFeat(state, 'Slipstream!');
      state.toast = { text: 'SLIPSTREAM BOOST!', until: state.time + 1.8 };
    }
  } else {
    player.slipCharge = Math.max(0, player.slipCharge - dt * 0.7);
  }

  stepItems(state, dt);
  spawnPlayerParticles(state, dt);
  updatePositions(state);

  // Lap / position feats for the player.
  const lap = lapOf(player);
  if (lap !== state.playerLap) {
    state.lastLapTime = state.time - state.lapStartTime;
    state.bestLapTime = state.bestLapTime === null
      ? state.lastLapTime : Math.min(state.bestLapTime, state.lastLapTime);
    state.lapStartTime = state.time;
    state.playerLap = lap;
    if (lap === 3) awardFeat(state, 'Setengah Jalan');
    if (lap === TOTAL_LAPS) awardFeat(state, 'Lap Terakhir');
    if (player.position === 1) awardFeat(state, 'Pemimpin Lap');
    state.toast = { text: lap === TOTAL_LAPS ? 'LAP TERAKHIR!' : `LAP ${lap}/${TOTAL_LAPS}`, until: state.time + 2.2 };
  }
  if (player.position < state.counters.bestPosition) {
    if (state.counters.bestPosition - player.position >= 5) awardFeat(state, 'Comeback 5 Posisi');
    state.counters.bestPosition = player.position;
  }
  if (player.position === 1 && state.time > 4) awardFeat(state, 'Posisi 1');
  if (state.finished && player.position <= 3) awardFeat(state, 'Podium');
  if (state.finished && player.position === 1) awardFeat(state, 'Juara Pasar');
  if (state.toast && state.time > state.toast.until) state.toast = null;
  return state;
}

// Re-exported so screens/tests can spin a kart without importing items.js.
export { hitKart };
