// hud.js — everything drawn over and beside the road: position/lap readout,
// live 8-racer leaderboard, circuit minimap, speedometer, drift and
// slipstream meters, the item slot, toast banners, and the right-hand panel
// listing controls, all 18 power-ups and all 24 feats with earned ticks.
// The panel buttons (START / ITEM / PAUSE / SUARA) are mouse targets whose
// rectangles are exported for input handling in main.js.

import { POWERUPS, FEATS, TRACK_LEN, TOTAL_LAPS, minimapPoint, formatTime } from './track-data.js';
import { clamp, speedKmh } from './kart-physics.js';
import { lapOf } from './ai-racers.js';
import { ROAD_W } from './road-renderer.js';

export const PANEL_X = ROAD_W;       // 920
export const PANEL_W = 1280 - ROAD_W; // 360

export const PANEL_BUTTONS = [
  { id: 'start', x: PANEL_X + 16, y: 738, w: 80, h: 42, label: 'START' },
  { id: 'item', x: PANEL_X + 104, y: 738, w: 80, h: 42, label: 'ITEM' },
  { id: 'pause', x: PANEL_X + 192, y: 738, w: 80, h: 42, label: 'PAUSE' },
  { id: 'sound', x: PANEL_X + 280, y: 738, w: 64, h: 42, label: 'SUARA' },
];

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panelBox(ctx, x, y, w, h, accent = 'rgba(167,139,250,0.55)') {
  ctx.fillStyle = 'rgba(13,8,34,0.78)';
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function drawPositionLap(ctx, state) {
  const player = state.player;
  panelBox(ctx, 14, 14, 202, 122);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#c4b5fd';
  ctx.font = '800 15px Arial, sans-serif';
  ctx.fillText('POSISI', 30, 42);
  ctx.fillStyle = player.position === 1 ? '#fde047' : '#ffffff';
  ctx.font = '900 54px Arial, sans-serif';
  ctx.fillText(`${player.position}`, 28, 96);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '900 26px Arial, sans-serif';
  ctx.fillText('/8', 66, 96);
  ctx.fillStyle = '#67e8f9';
  ctx.font = '900 25px Arial, sans-serif';
  ctx.fillText(`LAP ${lapOf(player)}/${TOTAL_LAPS}`, 112, 62);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 16px Arial, sans-serif';
  ctx.fillText(`Waktu ${formatTime(state.time)}`, 112, 88);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 13px Arial, sans-serif';
  ctx.fillText(state.bestLapTime ? `Lap terbaik ${formatTime(state.bestLapTime)}` : 'Lap terbaik --:--.-', 30, 122);
}

function drawMinimap(ctx, state) {
  const x = ROAD_W - 230, y = 14, w = 216, h = 152;
  panelBox(ctx, x, y, w, h, 'rgba(34,211,238,0.55)');
  ctx.fillStyle = '#a5f3fc';
  ctx.font = '900 15px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('PETA SIRKUIT', x + 14, y + 24);
  const mx = x + 18, my = y + 34, mw = w - 36, mh = h - 48;
  // Circuit loop: thick dark casing, neon centre line.
  for (const [width, color] of [[13, '#1e1b3a'], [7, '#475569'], [2.5, '#22d3ee']]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const [px, py] = minimapPoint(i / 60);
      const sx = mx + px * mw, sy = my + py * mh;
      if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.stroke();
  }
  const [startX, startY] = minimapPoint(0);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(mx + startX * mw - 5, my + startY * mh - 2, 10, 4);
  ctx.font = '800 10px Arial, sans-serif';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText('START', mx + startX * mw - 16, my + startY * mh + 14);
  // Racer dots, player last so it sits on top.
  const sorted = [...state.racers].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const kart of sorted) {
    const fraction = (((kart.progress % TRACK_LEN) + TRACK_LEN) % TRACK_LEN) / TRACK_LEN;
    const [px, py] = minimapPoint(fraction);
    const sx = mx + px * mw, sy = my + py * mh;
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(sx, sy, kart.isPlayer ? 7 : 5, 0, 6.29); ctx.fill();
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(10,6,26,0.8)';
    ctx.lineWidth = kart.isPlayer ? 2.4 : 1.4;
    ctx.stroke();
  }
}

function drawLeaderboard(ctx, state, emphasize) {
  const x = ROAD_W - 230, y = 176, w = 216, rowH = 25, h = 36 + rowH * 8;
  panelBox(ctx, x, y, w, h, emphasize ? '#fde047' : 'rgba(255,46,136,0.55)');
  ctx.fillStyle = '#fbcfe8';
  ctx.font = '900 15px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('LEADERBOARD LIVE', x + 14, y + 24);
  const leader = state.positions[0];
  state.positions.forEach((kart, i) => {
    const ry = y + 34 + i * rowH;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(253,224,71,0.18)';
      roundRect(ctx, x + 6, ry + 2, w - 12, rowH - 3, 7);
      ctx.fill();
    }
    ctx.fillStyle = i === 0 ? '#fde047' : '#e2e8f0';
    ctx.font = '900 16px Arial, sans-serif';
    ctx.fillText(`${i + 1}`, x + 14, ry + 18);
    ctx.fillStyle = kart.color;
    roundRect(ctx, x + 36, ry + 5, 16, 14, 4);
    ctx.fill();
    ctx.fillStyle = kart.isPlayer ? '#fef9c3' : '#f1f5f9';
    ctx.font = `${kart.isPlayer ? '900' : '700'} 15px Arial, sans-serif`;
    ctx.fillText(kart.name.replace(' (KAMU)', ''), x + 59, ry + 18);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 13px Arial, sans-serif';
    let gapText;
    if (kart.finished) gapText = formatTime(kart.finishTime);
    else if (i === 0) gapText = 'LEADER';
    else gapText = `+${((leader.progress - kart.progress) / Math.max(3200, kart.speed)).toFixed(1)}s`;
    ctx.fillText(gapText, x + w - 12, ry + 18);
    ctx.textAlign = 'left';
  });
}

function drawMeters(ctx, state) {
  const player = state.player;
  const x = 14, y = 452, w = 202, h = 118;
  panelBox(ctx, x, y, w, h);
  // Drift meter with the boost-ready threshold marked.
  ctx.fillStyle = '#fbcfe8';
  ctx.font = '900 15px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('DRIFT METER', x + 14, y + 26);
  const barX = x + 14, barW = w - 28;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, barX, y + 34, barW, 17, 8); ctx.fill();
  const driftFill = clamp(player.driftCharge / 1.4, 0, 1);
  if (driftFill > 0) {
    const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    grad.addColorStop(0, '#22d3ee');
    grad.addColorStop(0.55, '#ff2e88');
    grad.addColorStop(1, '#fde047');
    ctx.fillStyle = grad;
    roundRect(ctx, barX, y + 34, Math.max(14, barW * driftFill), 17, 8); ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(barX + barW * (0.55 / 1.4), y + 31, 2.4, 23);
  ctx.font = '700 11px Arial, sans-serif';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(player.drifting
    ? (player.driftCharge >= 0.55 ? 'LEPAS = BOOST!' : 'tahan drift...')
    : 'Shift/Space + belok', x + 14, y + 66);
  // Slipstream meter.
  ctx.fillStyle = '#a5f3fc';
  ctx.font = '900 13px Arial, sans-serif';
  ctx.fillText('SLIPSTREAM', x + 14, y + 88);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, barX, y + 94, barW, 11, 5); ctx.fill();
  if (player.slipCharge > 0) {
    ctx.fillStyle = '#22d3ee';
    roundRect(ctx, barX, y + 94, Math.max(10, barW * player.slipCharge), 11, 5); ctx.fill();
  }
}

function drawSpeedometer(ctx, state) {
  const player = state.player;
  const cx = 112, cy = 692, r = 82;
  ctx.fillStyle = 'rgba(13,8,34,0.78)';
  ctx.beginPath(); ctx.arc(cx, cy, r + 12, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(167,139,250,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  const startAngle = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  const kmh = speedKmh(player);
  const ratio = clamp(kmh / 200, 0, 1);
  // Dial arc: background, then filled portion.
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 13;
  ctx.beginPath(); ctx.arc(cx, cy, r - 12, startAngle, startAngle + sweep); ctx.stroke();
  const grad = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
  grad.addColorStop(0, '#22d3ee');
  grad.addColorStop(0.6, '#ff2e88');
  grad.addColorStop(1, '#fde047');
  ctx.strokeStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy, r - 12, startAngle, startAngle + sweep * ratio); ctx.stroke();
  ctx.lineCap = 'butt';
  for (let v = 40; v <= 160; v += 40) {
    const a = startAngle + sweep * (v / 200);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '800 12px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(v), cx + Math.cos(a) * (r - 34), cy + Math.sin(a) * (r - 34) + 4);
  }
  const needle = startAngle + sweep * ratio;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needle) * (r - 26), cy + Math.sin(needle) * (r - 26));
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(cx, cy, 7, 0, 6.29); ctx.fill();
  ctx.font = '900 34px Arial, sans-serif';
  ctx.fillText(String(kmh), cx, cy + 48);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '800 13px Arial, sans-serif';
  ctx.fillText(player.boostT > 0 ? 'km/j — BOOST!' : 'km/j', cx, cy + 68);
  ctx.textAlign = 'left';
}

function drawItemSlot(ctx, state) {
  const player = state.player;
  const x = ROAD_W - 158, y = 628, w = 144, h = 144;
  panelBox(ctx, x, y, w, h, player.item ? player.item.color : 'rgba(148,163,184,0.5)');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#c4b5fd';
  ctx.font = '900 14px Arial, sans-serif';
  ctx.fillText('ITEM SLOT', x + w / 2, y + 24);
  if (player.item) {
    ctx.fillStyle = player.item.color;
    roundRect(ctx, x + 32, y + 34, w - 64, 52, 12);
    ctx.fill();
    ctx.fillStyle = '#12082e';
    ctx.font = '900 30px Arial, sans-serif';
    ctx.fillText(player.item.code, x + w / 2, y + 71);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 17px Arial, sans-serif';
    ctx.fillText(player.item.name, x + w / 2, y + 108);
    ctx.fillStyle = '#fde047';
    ctx.font = '800 14px Arial, sans-serif';
    ctx.fillText('tekan E / klik ITEM', x + w / 2, y + 130);
  } else {
    ctx.strokeStyle = 'rgba(226,232,240,0.5)';
    ctx.setLineDash([6, 6]);
    roundRect(ctx, x + 32, y + 34, w - 64, 52, 12);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '900 30px Arial, sans-serif';
    ctx.fillText('?', x + w / 2, y + 71);
    ctx.font = '800 15px Arial, sans-serif';
    ctx.fillText('ITEM KOSONG', x + w / 2, y + 108);
    ctx.font = '700 13px Arial, sans-serif';
    ctx.fillText('ambil kotak ? di jalan', x + w / 2, y + 130);
  }
  ctx.textAlign = 'left';
}

function drawToast(ctx, state) {
  if (!state.toast) return;
  const text = state.toast.text;
  // Shrink long toasts so the banner never covers the position/minimap panels.
  let fontSize = 27;
  ctx.font = `900 ${fontSize}px Arial, sans-serif`;
  while (ctx.measureText(text).width > 430 && fontSize > 16) {
    fontSize -= 1;
    ctx.font = `900 ${fontSize}px Arial, sans-serif`;
  }
  const textW = ctx.measureText(text).width;
  const x = ROAD_W / 2 - textW / 2 - 22;
  const y = 22;
  ctx.fillStyle = 'rgba(88,28,135,0.88)';
  roundRect(ctx, x, y, textW + 44, 48, 24);
  ctx.fill();
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(text, ROAD_W / 2, y + 33);
  ctx.textAlign = 'left';
}

// Status chips under the toast: shield / boost / spin / off-road / autopilot.
function drawStatusChips(ctx, state, autopilot) {
  const player = state.player;
  const chips = [];
  if (player.shieldT > 0) chips.push(['PERISAI AKTIF', '#38bdf8']);
  if (player.boostT > 0) chips.push(['BOOST!', '#fb923c']);
  if (player.spinT > 0) chips.push(['SPIN-OUT!', '#ef4444']);
  if (Math.abs(player.x) > 1.04 && player.speed > 2000) chips.push(['LUAR JALAN — LAMBAT', '#facc15']);
  if (autopilot) chips.push(['AUTOPILOT DEMO', '#34d399']);
  let x = ROAD_W / 2 - chips.length * 86;
  ctx.font = '900 14px Arial, sans-serif';
  for (const [label, color] of chips) {
    const w = ctx.measureText(label).width + 26;
    ctx.fillStyle = 'rgba(13,8,34,0.85)';
    roundRect(ctx, x, 82, w, 30, 15);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, 102);
    x += w + 10;
  }
  ctx.textAlign = 'left';
}

export function drawHUD(ctx, state, options = {}) {
  drawPositionLap(ctx, state);
  drawMinimap(ctx, state);
  drawLeaderboard(ctx, state, options.emphasizeBoard);
  drawMeters(ctx, state);
  drawSpeedometer(ctx, state);
  drawItemSlot(ctx, state);
  drawToast(ctx, state);
  drawStatusChips(ctx, state, options.autopilot);
}

// The right-hand panel: title, controls, 18 power-ups, 24 feats, buttons.
export function drawPanel(ctx, state, options = {}) {
  const x = PANEL_X;
  const grad = ctx.createLinearGradient(x, 0, x + PANEL_W, 800);
  grad.addColorStop(0, '#1b1038');
  grad.addColorStop(1, '#12082a');
  ctx.fillStyle = grad;
  ctx.fillRect(x, 0, PANEL_W, 800);
  ctx.fillStyle = options.highlight ? '#fde047' : '#ff2e88';
  ctx.fillRect(x, 0, 4, 800);
  if (options.highlight) {
    ctx.strokeStyle = 'rgba(253,224,71,0.9)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 7, 7, PANEL_W - 14, 786);
  }

  const left = x + 18;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 29px Arial, sans-serif';
  ctx.fillText('PASAR GRAND PRIX', left, 40);
  ctx.fillStyle = '#f9a8d4';
  ctx.font = '800 15.5px Arial, sans-serif';
  ctx.fillText('12 lapak • 36 peti • 8 pembalap • 5 lap', left, 64);
  ctx.fillStyle = '#a5f3fc';
  ctx.font = '700 13.5px Arial, sans-serif';
  ctx.fillText('drift 12 lapak, hindari 36 peti, rebut 18 power-up', left, 84);

  // Controls.
  let y = 112;
  ctx.fillStyle = '#fde047';
  ctx.font = '900 16px Arial, sans-serif';
  ctx.fillText('KONTROL', left, y);
  y += 8;
  const controls = [
    'W / Atas  gas      S / Bawah  rem',
    'A D / Kiri Kanan  belok',
    'Shift / Space  drift (lepas = boost)',
    'E / Enter  pakai item',
    'P pause • R restart • M suara • T autopilot',
    'Mouse: tombol di bawah / klik jalan = item',
  ];
  ctx.font = '700 14px Arial, sans-serif';
  ctx.fillStyle = '#e2e8f0';
  for (const line of controls) {
    y += 18;
    ctx.fillText(line, left, y);
  }

  // 18 power-ups in two columns.
  y += 28;
  ctx.fillStyle = '#fde047';
  ctx.font = '900 16px Arial, sans-serif';
  ctx.fillText('18 POWER-UP', left, y);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 12.5px Arial, sans-serif';
  ctx.fillText('ambil kotak ? di jalan', left + 128, y);
  y += 8;
  POWERUPS.forEach((powerup, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const px = left + col * 172;
    const py = y + row * 20;
    const held = state.player.item && state.player.item.name === powerup.name;
    if (held) {
      ctx.fillStyle = 'rgba(253,224,71,0.22)';
      roundRect(ctx, px - 4, py + 2, 168, 19, 6);
      ctx.fill();
    }
    ctx.fillStyle = powerup.color;
    roundRect(ctx, px, py + 4, 27, 15, 4);
    ctx.fill();
    ctx.fillStyle = '#12082e';
    ctx.font = '900 10.5px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(powerup.code, px + 13.5, py + 15.5);
    ctx.textAlign = 'left';
    ctx.fillStyle = held ? '#fef9c3' : '#e2e8f0';
    ctx.font = `${held ? '900' : '700'} 13.5px Arial, sans-serif`;
    ctx.fillText(powerup.name, px + 33, py + 16);
  });
  y += 9 * 20 + 16;

  // 24 feats in two columns with earned ticks.
  const earned = state.featsEarned.filter(Boolean).length;
  ctx.fillStyle = '#fde047';
  ctx.font = '900 16px Arial, sans-serif';
  ctx.fillText(`24 FEATS  (${earned}/24)`, left, y);
  y += 8;
  FEATS.forEach((feat, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const px = left + col * 172;
    const py = y + row * 19;
    const done = state.featsEarned[i];
    ctx.strokeStyle = done ? '#34d399' : 'rgba(148,163,184,0.6)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(px + 7, py + 11, 6.5, 0, 6.29); ctx.stroke();
    if (done) {
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(px + 3.5, py + 11);
      ctx.lineTo(px + 6, py + 14);
      ctx.lineTo(px + 11, py + 7);
      ctx.stroke();
    }
    ctx.fillStyle = done ? '#bbf7d0' : '#cbd5e1';
    ctx.font = `${done ? '800' : '600'} 13px Arial, sans-serif`;
    ctx.fillText(feat, px + 19, py + 15.5);
  });
  y += 12 * 19 + 14;

  ctx.fillStyle = '#a5f3fc';
  ctx.font = '700 13.5px Arial, sans-serif';
  ctx.fillText('Shortcut: gang sempit di kanan • slipstream di', left, y);
  ctx.fillText('belakang rival = boost gratis', left, y + 18);

  // Mouse buttons.
  for (const button of PANEL_BUTTONS) {
    const active = (button.id === 'sound' && options.soundOn)
      || (button.id === 'pause' && options.paused);
    ctx.fillStyle = active ? '#7c3aed' : '#2a1b52';
    roundRect(ctx, button.x, button.y, button.w, button.h, 11);
    ctx.fill();
    ctx.strokeStyle = active ? '#fde047' : 'rgba(167,139,250,0.8)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 15px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(button.id === 'start' && options.racing ? 'RESTART' : button.label,
      button.x + button.w / 2, button.y + 27);
    ctx.textAlign = 'left';
  }
}
