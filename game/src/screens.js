// screens.js — full-screen states over the road view: title (with the
// autopilot demo racing behind it), start-grid banner with lights, countdown,
// pause, and the finish podium with the full 8-racer results table.

import { TOTAL_LAPS, TRACK_LEN, formatTime } from './track-data.js';
import { ROAD_W, drawKart } from './road-renderer.js';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function dimRoad(ctx, alpha = 0.45) {
  ctx.fillStyle = `rgba(8,4,24,${alpha})`;
  ctx.fillRect(0, 0, ROAD_W, 800);
}

export function drawTitle(ctx, animT) {
  dimRoad(ctx, 0.38);
  const cx = ROAD_W / 2;
  ctx.textAlign = 'center';
  // Neon title with layered glow.
  ctx.font = '900 92px Arial, sans-serif';
  ctx.shadowColor = '#ff2e88';
  ctx.shadowBlur = 34;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('PASAR', cx, 168);
  ctx.shadowColor = '#22d3ee';
  ctx.fillText('GRAND PRIX', cx, 262);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fde047';
  ctx.font = '900 25px Arial, sans-serif';
  ctx.fillText('drift 12 lapak • hindari 36 peti • 8 pembalap • 5 lap', cx, 308);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '800 20px Arial, sans-serif';
  ctx.fillText('18 power-up • 24 feats • shortcut gang sempit • slipstream', cx, 340);

  // Start prompt, gently pulsing.
  const pulse = 0.82 + 0.18 * Math.sin(animT * 4);
  ctx.fillStyle = `rgba(124,58,237,${pulse})`;
  roundRect(ctx, cx - 240, 378, 480, 62, 31);
  ctx.fill();
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 27px Arial, sans-serif';
  ctx.fillText('ENTER / klik START untuk balapan', cx, 418);

  ctx.fillStyle = 'rgba(13,8,34,0.82)';
  roundRect(ctx, cx - 300, 466, 600, 118, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(167,139,250,0.6)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 19px Arial, sans-serif';
  ctx.fillText('WASD / panah: gas, rem, belok', cx, 500);
  ctx.fillText('Shift / Space: drift — lepas untuk boost', cx, 530);
  ctx.fillText('E: pakai item • P: pause • R: restart', cx, 560);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 15px Arial, sans-serif';
  ctx.fillText('Demo autopilot sedang balapan di belakang layar ini', cx, 618);
  ctx.textAlign = 'left';
}

// Banner + start lights over the grid. lights: 0..4 reds lit, 5 = green.
export function drawGridBanner(ctx, lights) {
  const cx = ROAD_W / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(13,8,34,0.85)';
  roundRect(ctx, cx - 232, 26, 464, 104, 18);
  ctx.fill();
  ctx.strokeStyle = '#ff2e88';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 42px Arial, sans-serif';
  ctx.fillText('GRID START', cx, 76);
  ctx.fillStyle = '#f9a8d4';
  ctx.font = '800 17.5px Arial, sans-serif';
  ctx.fillText('8 kart • 5 lap • 12 lapak • 36 peti', cx, 108);
  // Start lights.
  const ly = 162;
  ctx.fillStyle = 'rgba(13,8,34,0.9)';
  roundRect(ctx, cx - 128, ly - 26, 256, 52, 26);
  ctx.fill();
  ctx.strokeStyle = 'rgba(226,232,240,0.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const lx = cx - 88 + i * 44;
    const lit = lights >= 5 || i < lights;
    ctx.fillStyle = lit ? (lights >= 5 ? '#22c55e' : '#ef4444') : '#334155';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = lit ? 16 : 0;
    ctx.beginPath(); ctx.arc(lx, ly, 15, 0, 6.29); ctx.fill();
  }
  ctx.shadowBlur = 0;
  ctx.textAlign = 'left';
}

export function drawCountdown(ctx, value) {
  const cx = ROAD_W / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(13,8,34,0.72)';
  ctx.beginPath(); ctx.arc(cx, 330, 92, 0, 6.29); ctx.fill();
  ctx.strokeStyle = value === 0 ? '#22c55e' : '#fde047';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 96px Arial, sans-serif';
  ctx.fillText(value === 0 ? 'GO!' : String(value), cx, 366);
  ctx.textAlign = 'left';
}

export function drawPaused(ctx) {
  dimRoad(ctx, 0.55);
  const cx = ROAD_W / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 64px Arial, sans-serif';
  ctx.fillText('PAUSE', cx, 360);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '800 22px Arial, sans-serif';
  ctx.fillText('P untuk lanjut • R untuk restart', cx, 404);
  ctx.textAlign = 'left';
}

// Finish screen: podium for the top 3, results table for all 8, confetti.
export function drawPodium(ctx, state, animT) {
  dimRoad(ctx, 0.62);
  const player = state.player;
  const won = player.position === 1;
  ctx.textAlign = 'center';
  ctx.font = '900 66px Arial, sans-serif';
  ctx.shadowColor = won ? '#fde047' : '#22d3ee';
  ctx.shadowBlur = 28;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(won ? 'JUARA 1 — MENANG!' : `FINIS POSISI ${player.position}`, ROAD_W / 2, 92);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f9a8d4';
  ctx.font = '800 21px Arial, sans-serif';
  const earned = state.featsEarned.filter(Boolean).length;
  ctx.fillText(`5 lap selesai • waktu ${formatTime(player.finishTime)} • feats ${earned}/24`, ROAD_W / 2, 128);

  // Podium blocks: 2nd left, 1st centre (tallest), 3rd right.
  const top3 = state.positions.slice(0, 3);
  const slots = [
    { kart: top3[1], cx: 208, blockTop: 470, label: '2', color: '#cbd5e1' },
    { kart: top3[0], cx: 408, blockTop: 392, label: '1', color: '#fde047' },
    { kart: top3[2], cx: 608, blockTop: 516, label: '3', color: '#fdba74' },
  ];
  for (const slot of slots) {
    if (!slot.kart) continue;
    const blockW = 184;
    const grad = ctx.createLinearGradient(0, slot.blockTop, 0, 680);
    grad.addColorStop(0, '#3b2a6e');
    grad.addColorStop(1, '#1b1038');
    ctx.fillStyle = grad;
    roundRect(ctx, slot.cx - blockW / 2, slot.blockTop, blockW, 680 - slot.blockTop, 10);
    ctx.fill();
    ctx.strokeStyle = slot.color;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    drawKart(ctx, slot.cx, slot.blockTop + 6, 168, slot.kart, {
      number: slot.kart.position, animT, flame: slot.label === '1',
    });
    ctx.fillStyle = slot.color;
    ctx.font = '900 54px Arial, sans-serif';
    ctx.fillText(slot.label, slot.cx, slot.blockTop + 72);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 21px Arial, sans-serif';
    ctx.fillText(slot.kart.name, slot.cx, slot.blockTop + 104);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 17px Arial, sans-serif';
    ctx.fillText(formatTime(slot.kart.finishTime), slot.cx, slot.blockTop + 130);
  }

  // Full results table, right side of the road view.
  const tx = 716, ty = 168, tw = 192, rowH = 44;
  ctx.fillStyle = 'rgba(13,8,34,0.88)';
  roundRect(ctx, tx, ty, tw, 44 + rowH * 8, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(253,224,71,0.7)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = '#fde047';
  ctx.font = '900 18px Arial, sans-serif';
  ctx.fillText('HASIL AKHIR', tx + tw / 2, ty + 29);
  state.positions.forEach((kart, i) => {
    const ry = ty + 44 + i * rowH;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(253,224,71,0.2)';
      roundRect(ctx, tx + 6, ry + 3, tw - 12, rowH - 6, 8);
      ctx.fill();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = i === 0 ? '#fde047' : '#e2e8f0';
    ctx.font = '900 19px Arial, sans-serif';
    ctx.fillText(`${i + 1}`, tx + 14, ry + 29);
    ctx.fillStyle = kart.color;
    roundRect(ctx, tx + 38, ry + 12, 18, 15, 4);
    ctx.fill();
    ctx.fillStyle = kart.isPlayer ? '#fef9c3' : '#f1f5f9';
    ctx.font = `${kart.isPlayer ? '900' : '700'} 16px Arial, sans-serif`;
    ctx.fillText(kart.name.replace(' (KAMU)', ''), tx + 63, ry + 24);
    // Projected time for karts still on track when the player finished.
    const remaining = TOTAL_LAPS * TRACK_LEN - kart.progress;
    const timeText = kart.finished
      ? formatTime(kart.finishTime)
      : `~${formatTime(state.time + remaining / Math.max(4200, kart.speed))}`;
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 14px Arial, sans-serif';
    ctx.fillText(timeText, tx + 63, ry + 41);
    ctx.textAlign = 'center';
  });

  // Confetti (positions owned by main.js; frozen in screenshot mode).
  if (state.confetti) {
    for (const piece of state.confetti) {
      ctx.save();
      ctx.translate(piece.x, piece.y);
      ctx.rotate(piece.rot);
      ctx.fillStyle = piece.color;
      ctx.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
      ctx.restore();
    }
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 23px Arial, sans-serif';
  ctx.fillText('ENTER / R — balapan lagi', ROAD_W / 2, 736);
  ctx.textAlign = 'left';
}
