// items.js — the 18 power-ups in play: picking one up from an item box,
// using it (boost / shield / drop / zap / slow / star), and stepping the
// hazards and projectiles left on the track. Effects are deliberately
// readable: a zap spins the kart ahead once, a shield eats exactly one hit.

import { POWERUPS, awardFeat } from './track-data.js';
import { applyBoost, applySpin } from './kart-physics.js';

// Hand a random power-up to a kart with an empty slot. The Bintang Pasar
// (star) is rare: it only drops on a 1-in-18 roll of the full list, and the
// feat panel notices when the player gets one.
export function grantItem(state, kart) {
  if (kart.item || kart.finished) return null;
  const roll = Math.floor(state.rng() * POWERUPS.length);
  kart.item = POWERUPS[roll];
  kart.itemDelay = 1.2 + state.rng() * 2.4; // AI thinks before using it
  if (kart.isPlayer) {
    state.toast = { text: `ITEM BARU: ${kart.item.name} — tekan E`, until: state.time + 2.2 };
    if (kart.item.kind === 'star') awardFeat(state, 'Item Langka');
  }
  return kart.item;
}

// Nearest rival strictly ahead of `kart` within maxGap world units.
function rivalAhead(state, kart, maxGap) {
  let best = null;
  let bestGap = maxGap;
  for (const other of state.racers) {
    if (other === kart || other.finished) continue;
    const gap = other.progress - kart.progress;
    if (gap > 0 && gap < bestGap) { best = other; bestGap = gap; }
  }
  return best;
}

// Hit a kart with a spin unless its shield absorbs it. Returns true on a hit.
export function hitKart(state, target, attacker) {
  if (target.shieldT > 0) {
    target.shieldT = 0;
    if (target.isPlayer) {
      state.toast = { text: 'Perisai menahan serangan!', until: state.time + 2 };
      awardFeat(state, 'Perisai Aktif');
    }
    return false;
  }
  applySpin(target, 1.15);
  if (attacker && attacker.isPlayer) {
    state.counters.hits++;
    awardFeat(state, 'Kena Target');
    state.toast = { text: `${target.name} spin-out!`, until: state.time + 2 };
  }
  if (target.isPlayer) {
    state.counters.spins++;
    state.toast = { text: 'Kena serangan — spin-out!', until: state.time + 2 };
  }
  return true;
}

// Use the held power-up. Returns the power-up used, or null if slot was empty.
export function useItem(state, kart) {
  const item = kart.item;
  if (!item || kart.finished || kart.spinT > 0) return null;
  kart.item = null;
  if (kart.isPlayer) {
    state.counters.itemsUsed++;
    if (state.counters.itemsUsed >= 3) awardFeat(state, 'Pakai 3 Item');
    if (item.kind === 'boost' || item.kind === 'star') {
      state.counters.turbosInRow++;
      if (state.counters.turbosInRow >= 2) awardFeat(state, 'Turbo Beruntun');
    } else {
      state.counters.turbosInRow = 0;
    }
  }

  switch (item.kind) {
    case 'boost':
      applyBoost(kart, 2.1, 1.26);
      if (kart.isPlayer) state.toast = { text: `${item.name}! Turbo!`, until: state.time + 1.8 };
      break;
    case 'shield':
      kart.shieldT = 9;
      if (kart.isPlayer) state.toast = { text: `${item.name} aktif`, until: state.time + 1.8 };
      break;
    case 'star':
      applyBoost(kart, 3.0, 1.34);
      kart.shieldT = 3.0;
      if (kart.isPlayer) {
        awardFeat(state, 'Bintang Pasar!');
        state.toast = { text: 'BINTANG PASAR! Tak terhentikan!', until: state.time + 2.2 };
      }
      break;
    case 'drop':
      // Hazard left on the racing line just behind the kart.
      state.hazards.push({
        progress: kart.progress - 700, x: kart.x, owner: kart.id,
        name: item.name, color: item.color, ttl: 26,
      });
      if (kart.isPlayer) state.toast = { text: `${item.name} dijatuhkan!`, until: state.time + 1.8 };
      break;
    case 'zap': {
      const target = rivalAhead(state, kart, 15000);
      if (target) {
        // A visible projectile streaks to the target, then spins it.
        state.projectiles.push({
          progress: kart.progress + 500, x: kart.x, owner: kart.id,
          targetId: target.id, name: item.name, color: item.color, speed: 26000,
        });
      } else if (kart.isPlayer) {
        state.toast = { text: `${item.name} meleset — tak ada target`, until: state.time + 1.8 };
      }
      break;
    }
    case 'slow': {
      let slowed = 0;
      for (const other of state.racers) {
        if (other === kart || other.finished) continue;
        const gap = other.progress - kart.progress;
        if (gap > 0 && gap < 17000) {
          if (other.shieldT > 0) { other.shieldT = 0; continue; }
          other.speed *= 0.52;
          slowed++;
        }
      }
      if (kart.isPlayer) {
        state.toast = { text: `${item.name}! ${slowed} rival melambat`, until: state.time + 2 };
        if (slowed > 0) awardFeat(state, 'Kena Target');
      }
      break;
    }
    default:
      break;
  }
  return item;
}

// Advance hazards (dropped peels/bombs) and zap projectiles; resolve hits.
export function stepItems(state, dt) {
  for (const hazard of state.hazards) {
    hazard.ttl -= dt;
    for (const kart of state.racers) {
      if (kart.id === hazard.owner || kart.finished || kart.spinT > 0) continue;
      const dz = kart.progress - hazard.progress;
      if (Math.abs(dz) < 420 && Math.abs(kart.x - hazard.x) < 0.32 && kart.speed > 1500) {
        hazard.ttl = 0;
        hitKart(state, kart, state.racers[hazard.owner]);
        break;
      }
    }
  }
  state.hazards = state.hazards.filter((h) => h.ttl > 0);

  for (const shot of state.projectiles) {
    shot.progress += shot.speed * dt;
    const target = state.racers[shot.targetId];
    if (!target || target.finished) { shot.done = true; continue; }
    shot.x += (target.x - shot.x) * Math.min(1, dt * 5); // home in
    if (shot.progress >= target.progress - 200) {
      shot.done = true;
      hitKart(state, target, state.racers[shot.owner]);
    }
  }
  state.projectiles = state.projectiles.filter((p) => !p.done);
}
