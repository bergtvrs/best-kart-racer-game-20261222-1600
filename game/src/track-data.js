// track-data.js — PASAR GRAND PRIX static data: the neon night-market circuit,
// its 12 named food stalls, 36 crate obstacles, item-box rows, the narrow-alley
// shortcut, 18 named power-ups, 24 feats, and the 8 racers. Everything here is
// authored data; the simulation (kart-physics.js / ai-racers.js) and the
// renderer (road-renderer.js) only read it. No network, no external assets.

export const SEG_LEN = 200;            // world units per road segment
export const ROAD_HALF = 2000;         // half the road width in world units
export const CAMERA_HEIGHT = 1150;     // camera height above the road surface
export const CAMERA_DEPTH = 0.84;      // 1 / tan(fov/2), fov ~ 100 degrees
export const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH; // camera-to-kart distance
export const DRAW_SEGMENTS = 95;       // segments drawn ahead of the camera
export const TOTAL_LAPS = 5;

// Circuit shape: [segmentCount, curve] sections. Positive curve bends right.
// Curve is eased in over the first segments of each section so the road never
// kinks. The sections sum to 320 segments = 64,000 world units per lap.
const SECTIONS = [
  [24, 0],   // start/finish straight under the gantry
  [18, 2],   // gentle right past the first stalls
  [14, 0],
  [20, -4],  // left hairpin around the ferris wheel
  [16, 0],
  [18, 5],   // right sweep — the big drift corner
  [14, -2],
  [16, 0],   // market straight, stalls both sides
  [20, -5],  // hard left
  [14, 3],
  [18, 0],   // back straight, shortcut alley opens on the right
  [16, 4],
  [14, 0],
  [20, -3],
  [16, 6],   // tightest right — drift or brake
  [14, 0],
  [18, -4],
  [16, 2],
  [14, 0],   // run to the line
];

export const SEG_COUNT = SECTIONS.reduce((sum, [count]) => sum + count, 0);
export const TRACK_LEN = SEG_COUNT * SEG_LEN;

// Gentle hills: two sine waves with whole cycles per lap, so the height wraps
// seamlessly at the start line (heightAt(0) === heightAt(SEG_COUNT) === 0).
function heightAt(segmentIndex) {
  const t = segmentIndex / SEG_COUNT;
  return 520 * Math.sin(2 * Math.PI * 2 * t) + 240 * Math.sin(2 * Math.PI * 5 * t);
}

// Build the segment list the renderer projects each frame. Each segment keeps
// its two edge points (p1 near, p2 far) in world space; camera/screen space is
// filled in by the renderer.
export function buildSegments() {
  const curves = [];
  let previousCurve = 0;
  for (const [count, curve] of SECTIONS) {
    for (let i = 0; i < count; i++) {
      const ease = Math.min(1, (i + 1) / 8); // ramp into the section's curve
      curves.push(previousCurve + (curve - previousCurve) * ease);
    }
    previousCurve = curve;
  }
  const segments = [];
  for (let i = 0; i < SEG_COUNT; i++) {
    segments.push({
      index: i,
      curve: curves[i],
      p1: { world: { x: 0, y: heightAt(i), z: i * SEG_LEN }, camera: {}, screen: {} },
      p2: { world: { x: 0, y: heightAt(i + 1), z: (i + 1) * SEG_LEN }, camera: {}, screen: {} },
      fog: 0,
      clip: 0,
      looped: false,
    });
  }
  return segments;
}

// Segment containing world distance z (wraps around the lap, z may be negative
// while karts sit on the start grid behind the line).
export function segmentAt(segments, z) {
  const wrapped = ((z % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
  return segments[Math.floor(wrapped / SEG_LEN) % SEG_COUNT];
}

export function segmentIndexAt(z) {
  const wrapped = ((z % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
  return Math.floor(wrapped / SEG_LEN) % SEG_COUNT;
}

// The 12 named night-market stalls lining the circuit, alternating sides.
// `seg` is the segment the stall stands beside; `goods` tints the food piles.
export const STALLS = [
  { name: 'Sate Bara',     seg: 314, side: -1, canopy: '#e11d48', goods: '#f59e0b' },
  { name: 'Es Kelapa',     seg: 8,   side: 1,  canopy: '#0891b2', goods: '#a7f3d0' },
  { name: 'Bakso Peluru',  seg: 34,  side: -1, canopy: '#7c3aed', goods: '#fca5a5' },
  { name: 'Kopi Tubruk',   seg: 60,  side: 1,  canopy: '#b45309', goods: '#fde68a' },
  { name: 'Martabak Bulan', seg: 86, side: -1, canopy: '#db2777', goods: '#fbcfe8' },
  { name: 'Sosis Bakar',   seg: 112, side: 1,  canopy: '#dc2626', goods: '#fdba74' },
  { name: 'Jagung Serut',  seg: 138, side: -1, canopy: '#ca8a04', goods: '#fef08a' },
  { name: 'Teh Poci',      seg: 164, side: 1,  canopy: '#059669', goods: '#bbf7d0' },
  { name: 'Roti Bakar',    seg: 190, side: -1, canopy: '#9333ea', goods: '#e9d5ff' },
  { name: 'Pisang Epe',    seg: 216, side: 1,  canopy: '#ea580c', goods: '#fed7aa' },
  { name: 'Nasi Kucing',   seg: 242, side: -1, canopy: '#2563eb', goods: '#bfdbfe' },
  { name: 'Wedang Ronde',  seg: 268, side: 1,  canopy: '#0d9488', goods: '#99f6e4' },
];

// 36 wooden crates scattered on the racing surface as obstacles. A few are
// placed by hand (the drift corner at segment ~248 gets a slalom), the rest
// follow a fixed stride pattern so every lap is identical and learnable.
// x is in road-half units: -1 = left edge, 0 = centre, 1 = right edge.
function buildCrates() {
  const crates = [
    { seg: 254, x: 0.45 }, { seg: 259, x: -0.45 }, { seg: 264, x: 0.1 },
    { seg: 46, x: -0.4 }, { seg: 52, x: 0.5 }, { seg: 118, x: 0 },
    { seg: 176, x: -0.55 }, { seg: 182, x: 0.55 },
  ];
  const lanes = [-0.7, -0.35, 0, 0.35, 0.7, -0.5, 0.5, -0.15, 0.15];
  let seg = 20;
  let i = 0;
  while (crates.length < 36) {
    seg += 7 + ((i * 5) % 6); // stride 7..12 segments
    if (seg > 302) seg -= 282;
    i++;
    if (seg < 16 || seg >= 286) continue;             // keep grid + gantry clear
    if (ITEM_ROWS.some((row) => Math.abs(row - seg) <= 1)) continue;
    if (crates.some((c) => Math.abs(c.seg - seg) <= 2)) continue;
    crates.push({ seg, x: lanes[i % lanes.length] });
  }
  return crates.sort((a, b) => a.seg - b.seg);
}

// Item-box rows: six rows per lap, three boxes across the road each.
export const ITEM_ROWS = [40, 95, 150, 205, 260, 310];
export const ITEM_BOX_XS = [-0.6, 0, 0.6];

export const CRATES = buildCrates();

// The narrow alley ("gang sempit") shortcut: ride the right shoulder between
// these segments and the alley cuts the corner, banking bonus distance.
export const SHORTCUT = { signSeg: 194, fromSeg: 198, toSeg: 214, minX: 1.12 };

// 18 named power-ups. kind drives the effect in items.js:
// boost = self speed, shield = block one hit, drop = hazard behind,
// zap = spin the kart ahead, slow = bog down everyone ahead, star = both.
export const POWERUPS = [
  { name: 'Cabai Turbo',    code: 'CT', color: '#ef4444', kind: 'boost' },
  { name: 'Payung Shield',  code: 'PS', color: '#38bdf8', kind: 'shield' },
  { name: 'Pisang Licin',   code: 'PL', color: '#facc15', kind: 'drop' },
  { name: 'Petasan',        code: 'PT', color: '#fb7185', kind: 'zap' },
  { name: 'Kembang Api',    code: 'KA', color: '#f472b6', kind: 'zap' },
  { name: 'Es Batu',        code: 'EB', color: '#a5f3fc', kind: 'slow' },
  { name: 'Sambal Buta',    code: 'SB', color: '#f97316', kind: 'slow' },
  { name: 'Kipas Angin',    code: 'KG', color: '#6ee7b7', kind: 'boost' },
  { name: 'Magnet Koin',    code: 'MK', color: '#fbbf24', kind: 'boost' },
  { name: 'Bintang Pasar',  code: 'BP', color: '#fde047', kind: 'star' },
  { name: 'Roda Cadangan',  code: 'RC', color: '#94a3b8', kind: 'shield' },
  { name: 'Sirup Boost',    code: 'SR', color: '#e879f9', kind: 'boost' },
  { name: 'Ketapel',        code: 'KT', color: '#a78bfa', kind: 'zap' },
  { name: 'Jaring Ikan',    code: 'JI', color: '#2dd4bf', kind: 'slow' },
  { name: 'Lampion Terang', code: 'LT', color: '#fda4af', kind: 'shield' },
  { name: 'Bom Bau',        code: 'BB', color: '#84cc16', kind: 'drop' },
  { name: 'Perisai Wajan',  code: 'PW', color: '#cbd5e1', kind: 'shield' },
  { name: 'Angin Ribut',    code: 'AR', color: '#7dd3fc', kind: 'slow' },
];

// 24 feats (achievements) shown in the side panel; earned ones get a tick.
export const FEATS = [
  'Start Bersih', 'Drift Pertama', 'Drift 3 Detik', 'Boost Sempurna',
  'Slipstream!', 'Gang Sempit', 'Hindari 10 Peti', 'Pakai 3 Item',
  'Kena Target', 'Perisai Aktif', 'Posisi 1', 'Setengah Jalan',
  'Lap Terakhir', 'Tanpa Spin', 'Comeback 5 Posisi', 'Nyaris Nabrak',
  'Item Langka', 'Turbo Beruntun', 'Pemimpin Lap', 'Finis 5 Lap',
  'Podium', 'Juara Pasar', 'Raja Drift', 'Bintang Pasar!',
];

// Mark a feat earned by name and toast it. Safe to call repeatedly.
export function awardFeat(state, name) {
  const idx = FEATS.indexOf(name);
  if (idx < 0 || state.featsEarned[idx]) return false;
  state.featsEarned[idx] = true;
  state.toast = { text: `FEAT: ${name}`, until: state.time + 2.4 };
  return true;
}

// The 8 racers. Index 0 is the player; skill scales AI top speed (the player
// kart is the fastest on paper — winning still takes clean lines and items).
export const RACER_DEFS = [
  { name: 'BARA (KAMU)', color: '#ef4444', accent: '#fde047', skill: 1.0 },
  { name: 'SINTA',       color: '#ff5da2', accent: '#ffffff', skill: 0.945 },
  { name: 'JOKO',        color: '#22d3ee', accent: '#0f172a', skill: 0.93 },
  { name: 'RARA',        color: '#a78bfa', accent: '#fde68a', skill: 0.918 },
  { name: 'DIMAS',       color: '#34d399', accent: '#064e3b', skill: 0.905 },
  { name: 'PUTRI',       color: '#fb923c', accent: '#7c2d12', skill: 0.892 },
  { name: 'BIMO',        color: '#60a5fa', accent: '#eff6ff', skill: 0.878 },
  { name: 'TANIA',       color: '#facc15', accent: '#713f12', skill: 0.862 },
];

// Minimap loop outline (normalised 0..1 points, start at the bottom straight).
export const MINIMAP_POINTS = [
  [0.30, 0.88], [0.62, 0.90], [0.84, 0.78], [0.90, 0.55], [0.78, 0.36],
  [0.86, 0.16], [0.64, 0.06], [0.42, 0.14], [0.30, 0.30], [0.12, 0.34],
  [0.08, 0.58], [0.16, 0.80],
];

// Point on the minimap loop for a lap fraction 0..1 (linear between corners).
export function minimapPoint(fraction) {
  const pts = MINIMAP_POINTS;
  const scaled = (((fraction % 1) + 1) % 1) * pts.length;
  const i = Math.floor(scaled) % pts.length;
  const j = (i + 1) % pts.length;
  const t = scaled - Math.floor(scaled);
  return [pts[i][0] + (pts[j][0] - pts[i][0]) * t, pts[i][1] + (pts[j][1] - pts[i][1]) * t];
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
