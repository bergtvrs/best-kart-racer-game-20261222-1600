// kart-physics.js — one kart's motion: throttle/brake, steering, drift with
// charge-and-release boost, slipstream charge, spin-out, shield and boost
// timers, off-road slowdown and centrifugal push in corners. Pure logic with
// no DOM, so the same code runs in the browser and in headless Node tests.

export const MAX_SPEED = 10500;        // world units per second, flat out
const ACCEL = 6200;                    // throttle acceleration
const BRAKE = 11000;                   // braking deceleration
const COAST_DRAG = 2600;               // rolling drag with no throttle
const OFFROAD_MAX = MAX_SPEED * 0.42;  // shoulder / market-ground speed cap
const STEER_RATE = 2.35;               // road-half units per second at speed
const DRIFT_STEER_BONUS = 1.55;        // steering multiplier while drifting
const CENTRIFUGAL = 0.31;              // corner push strength

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Deterministic seeded RNG (mulberry32) — same seed, same race, every time.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fresh kart state from a racer definition (see RACER_DEFS in track-data.js).
// progress is total race distance in world units (negative on the start grid),
// x is lateral position in road-half units (-1..1 on the road).
export function createKart(def, index, progress, x) {
  return {
    id: index,
    name: def.name,
    color: def.color,
    accent: def.accent,
    skill: def.skill,
    isPlayer: index === 0,
    progress,
    x,
    speed: 0,
    steerVisual: 0,     // smoothed steering for sprite tilt
    drifting: false,
    driftCharge: 0,     // seconds of drift banked toward a boost
    driftDir: 0,
    boostT: 0,          // seconds of boost remaining
    boostPower: 1,      // top-speed multiplier while boosting
    shieldT: 0,         // seconds of shield remaining
    spinT: 0,           // seconds of spin-out remaining
    spinAngle: 0,       // sprite rotation while spinning
    slipCharge: 0,      // slipstream charge 0..1 behind a rival
    item: null,         // held power-up object or null
    itemDelay: 0,       // AI pause before using a held item
    finished: false,
    finishTime: Infinity,
    shortcutLap: -1,    // last lap the alley shortcut was taken
    aiPhase: index * 1.7,
    aiFreq: 0.35 + index * 0.045,
    justBoosted: false, // transient event flags, read by the race step
    justDrifted: false,
  };
}

export function applyBoost(kart, seconds, power = 1.22) {
  kart.boostT = Math.max(kart.boostT, seconds);
  kart.boostPower = Math.max(kart.boostPower, power);
  kart.justBoosted = true;
}

// Spin the kart out once: it rotates, scrubs most of its speed, and cannot
// steer until the spin ends. A shield absorbs the hit instead (handled by
// the caller in items.js, which checks shieldT first).
export function applySpin(kart, seconds = 1.1) {
  if (kart.spinT > 0) return;
  kart.spinT = seconds;
  kart.drifting = false;
  kart.driftCharge = 0;
  kart.speed *= 0.32;
}

export function speedKmh(kart) {
  return Math.round((kart.speed / MAX_SPEED) * 168);
}

// Advance one kart by dt seconds.
// input: { throttle: -1..1, steer: -1..1, drift: boolean }
// curve: road curve at the kart's segment (pushes the kart outward).
export function stepKartDrive(kart, input, dt, curve) {
  kart.justBoosted = false;
  kart.justDrifted = false;
  if (kart.boostT > 0) kart.boostT -= dt; else kart.boostPower = 1;
  if (kart.shieldT > 0) kart.shieldT -= dt;

  const speedRatio = kart.speed / MAX_SPEED;
  const offroad = Math.abs(kart.x) > 1.04;
  let topSpeed = MAX_SPEED * kart.skill * kart.boostPower;
  if (offroad) topSpeed = Math.min(topSpeed, OFFROAD_MAX * kart.boostPower);
  if (kart.drifting) topSpeed *= 0.94;

  if (kart.spinT > 0) {
    // Spinning: no control, heavy drag, sprite rotates two full turns.
    kart.spinT -= dt;
    kart.spinAngle += dt * Math.PI * 4;
    kart.speed = Math.max(0, kart.speed - BRAKE * 0.55 * dt);
    kart.steerVisual = lerp(kart.steerVisual, 0, dt * 6);
  } else {
    kart.spinAngle = 0;
    if (input.throttle > 0) {
      kart.speed += ACCEL * input.throttle * dt * (kart.boostT > 0 ? 1.5 : 1);
    } else if (input.throttle < 0) {
      kart.speed += BRAKE * input.throttle * dt; // brake, then gentle reverse
    } else {
      kart.speed -= COAST_DRAG * dt;
    }
    kart.speed = clamp(kart.speed, -MAX_SPEED * 0.18, topSpeed);

    // Drift: hold drift while steering at speed to bank charge; releasing
    // with enough charge fires a boost. Drifting turns sharper but the kart
    // slides outward a little, which is the risk/reward of the corner.
    const wantsDrift = input.drift && Math.abs(input.steer) > 0.25 && kart.speed > MAX_SPEED * 0.38;
    if (wantsDrift && !kart.drifting) {
      kart.drifting = true;
      kart.driftDir = Math.sign(input.steer);
      kart.justDrifted = true;
    }
    if (kart.drifting) {
      if (!input.drift || kart.speed < MAX_SPEED * 0.3) {
        if (kart.driftCharge >= 0.55) {
          applyBoost(kart, 0.7 + Math.min(1.1, kart.driftCharge * 0.55), 1.2);
        }
        kart.drifting = false;
        kart.driftCharge = 0;
      } else {
        kart.driftCharge += dt;
        kart.x += kart.driftDir * 0.22 * dt; // slide outward
      }
    }

    const steerAuthority = STEER_RATE * clamp(speedRatio * 1.6, 0.12, 1)
      * (kart.drifting ? DRIFT_STEER_BONUS : 1);
    kart.x += input.steer * steerAuthority * dt;
    // Centrifugal push: fast cornering shoves the kart to the outside.
    kart.x -= curve * speedRatio * speedRatio * CENTRIFUGAL * dt;
    kart.x = clamp(kart.x, -2.1, 2.1);
    kart.steerVisual = lerp(kart.steerVisual, input.steer, dt * 8);
  }

  kart.progress += kart.speed * dt;
  return kart;
}
