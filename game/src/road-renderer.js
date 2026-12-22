// road-renderer.js — pseudo-3D canvas rendering of the neon night-market
// circuit: dusk sky with ferris wheel and string lights, projected road
// segments with neon rumble strips, the 12 named stalls as billboards, 36
// crates, floating item boxes, rival karts, hazards, the start gantry and
// the player's own kart with drift smoke and boost flames. The road viewport
// is the left 920x800 of the 1280x800 canvas; hud.js draws the rest.

import {
  SEG_LEN, SEG_COUNT, TRACK_LEN, ROAD_HALF, CAMERA_HEIGHT, CAMERA_DEPTH,
  PLAYER_Z, DRAW_SEGMENTS, STALLS, CRATES, ITEM_ROWS, ITEM_BOX_XS, SHORTCUT,
  segmentAt, segmentIndexAt,
} from './track-data.js';
import { clamp, lerp, mulberry32 } from './kart-physics.js';

export const ROAD_W = 920;
export const ROAD_H = 800;

const COLORS = {
  groundA: '#2a1844', groundB: '#221238',
  rumbleA: '#ff2e88', rumbleB: '#22d3ee',
  roadA: '#363a63', roadB: '#2e3157',
  lane: '#fde68a',
  fog: '38,20,72',
};

// Fixed starfield (seeded, so screenshots are deterministic).
const STARS = (() => {
  const rng = mulberry32(777);
  return Array.from({ length: 130 }, () => ({
    x: rng() * ROAD_W, y: rng() * 300, r: 0.6 + rng() * 1.6, tw: rng() * 6.28,
  }));
})();

// Skyline silhouette blocks along the horizon, with lit windows.
const SKYLINE = (() => {
  const rng = mulberry32(4242);
  const blocks = [];
  let x = -20;
  while (x < ROAD_W + 20) {
    const w = 34 + rng() * 60;
    const h = 34 + rng() * 96;
    const windows = [];
    for (let i = 0; i < 14; i++) windows.push([rng(), rng(), rng() > 0.45]);
    blocks.push({ x, w, h, windows });
    x += w + 4;
  }
  return blocks;
})();

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Project one segment edge point from world to screen space.
function project(point, cameraX, cameraY, cameraZ) {
  point.camera.x = point.world.x - cameraX;
  point.camera.y = point.world.y - cameraY;
  point.camera.z = point.world.z - cameraZ;
  point.screen.scale = CAMERA_DEPTH / Math.max(1, point.camera.z);
  point.screen.x = Math.round(ROAD_W / 2 + point.screen.scale * point.camera.x * (ROAD_W / 2));
  point.screen.y = Math.round(ROAD_H / 2 - point.screen.scale * point.camera.y * (ROAD_H / 2));
  point.screen.w = Math.round(point.screen.scale * ROAD_HALF * (ROAD_W / 2));
}

function drawSky(ctx, animT) {
  const sky = ctx.createLinearGradient(0, 0, 0, 430);
  sky.addColorStop(0, '#0d0621');
  sky.addColorStop(0.45, '#33105c');
  sky.addColorStop(0.78, '#8b2a6b');
  sky.addColorStop(1, '#f59e0b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, ROAD_W, ROAD_H);

  for (const star of STARS) {
    ctx.globalAlpha = 0.35 + 0.4 * (0.5 + 0.5 * Math.sin(animT * 1.7 + star.tw));
    ctx.fillStyle = '#e0e7ff';
    ctx.beginPath(); ctx.arc(star.x, star.y, star.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Crescent moon, top right of the road view.
  ctx.fillStyle = '#fef9c3';
  ctx.beginPath(); ctx.arc(822, 74, 34, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#1b0b3d';
  ctx.beginPath(); ctx.arc(842, 64, 30, 0, 6.29); ctx.fill();

  // Ferris wheel silhouette with lit cabins, slowly turning.
  const fx = 138, fy = 296, fr = 104;
  ctx.strokeStyle = 'rgba(15,8,38,0.92)';
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(fx, fy, fr, 0, 6.29); ctx.stroke();
  ctx.lineWidth = 4;
  for (let i = 0; i < 8; i++) {
    const a = animT * 0.06 + (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(a) * fr, fy + Math.sin(a) * fr);
    ctx.stroke();
    ctx.fillStyle = ['#ff2e88', '#22d3ee', '#facc15', '#a78bfa'][i % 4];
    ctx.beginPath();
    ctx.arc(fx + Math.cos(a) * fr, fy + Math.sin(a) * fr, 7, 0, 6.29);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(15,8,38,0.92)';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(fx, fy); ctx.lineTo(fx - 52, fy + fr + 14);
  ctx.moveTo(fx, fy); ctx.lineTo(fx + 52, fy + fr + 14);
  ctx.stroke();

  // Skyline with lit windows along the horizon.
  for (const block of SKYLINE) {
    ctx.fillStyle = '#170b33';
    ctx.fillRect(block.x, 408 - block.h, block.w, block.h + 6);
    for (const [wx, wy, lit] of block.windows) {
      if (!lit) continue;
      ctx.fillStyle = 'rgba(253,224,71,0.85)';
      ctx.fillRect(block.x + 4 + wx * (block.w - 9), 408 - block.h + 5 + wy * (block.h - 12), 3.4, 4.6);
    }
  }

  // Strings of festival bulbs sagging across the top of the frame.
  const bulbColors = ['#ff2e88', '#facc15', '#22d3ee', '#a78bfa', '#34d399'];
  for (let row = 0; row < 3; row++) {
    const yBase = 26 + row * 44;
    const sag = 34 + row * 10;
    ctx.strokeStyle = 'rgba(10,6,26,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-10, yBase);
    ctx.quadraticCurveTo(ROAD_W / 2, yBase + sag * 2, ROAD_W + 10, yBase - 8);
    ctx.stroke();
    for (let i = 0; i <= 22; i++) {
      const t = i / 22;
      const x = lerp(-10, ROAD_W + 10, t);
      const y = (1 - t) * (1 - t) * yBase + 2 * (1 - t) * t * (yBase + sag * 2) + t * t * (yBase - 8);
      ctx.fillStyle = bulbColors[(i + row) % bulbColors.length];
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 9;
      ctx.beginPath(); ctx.arc(x, y + 5, 3.6, 0, 6.29); ctx.fill();
    }
    ctx.shadowBlur = 0;
  }
}

function drawSegment(ctx, segment) {
  const p1 = segment.p1.screen;
  const p2 = segment.p2.screen;
  const alt = Math.floor(segment.index / 3) % 2 === 0;
  const r1 = p1.w / 5.5;
  const r2 = p2.w / 5.5;

  // Market ground, neon rumble strips, asphalt.
  ctx.fillStyle = alt ? COLORS.groundA : COLORS.groundB;
  ctx.fillRect(0, p2.y, ROAD_W, p1.y - p2.y);
  polygon(ctx, p1.x - p1.w - r1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w - r2, p2.y,
    alt ? COLORS.rumbleA : COLORS.rumbleB);
  polygon(ctx, p1.x + p1.w + r1, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x + p2.w + r2, p2.y,
    alt ? COLORS.rumbleB : COLORS.rumbleA);
  polygon(ctx, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
    alt ? COLORS.roadA : COLORS.roadB);

  // Alley shortcut opening on the right shoulder.
  if (segment.index >= SHORTCUT.fromSeg && segment.index <= SHORTCUT.toSeg) {
    polygon(ctx, p1.x + p1.w + r1, p1.y, p1.x + p1.w * 2.05, p1.y,
      p2.x + p2.w * 2.05, p2.y, p2.x + p2.w + r2, p2.y, '#150c2c');
    polygon(ctx, p1.x + p1.w * 2.0, p1.y, p1.x + p1.w * 2.08, p1.y,
      p2.x + p2.w * 2.08, p2.y, p2.x + p2.w * 2.0, p2.y, '#22d3ee');
  }

  if (segment.index === 0) {
    // Chequered start/finish line across the road.
    const cols = 10;
    for (let c = 0; c < cols; c++) {
      const t1 = c / cols, t2 = (c + 1) / cols;
      const bx1 = lerp(p1.x - p1.w, p1.x + p1.w, t1);
      const bx2 = lerp(p1.x - p1.w, p1.x + p1.w, t2);
      const tx1 = lerp(p2.x - p2.w, p2.x + p2.w, t1);
      const tx2 = lerp(p2.x - p2.w, p2.x + p2.w, t2);
      const midY1 = lerp(p1.y, p2.y, 0.5);
      polygon(ctx, bx1, p1.y, bx2, p1.y, lerp(bx2, tx2, 0.5), midY1, lerp(bx1, tx1, 0.5), midY1,
        c % 2 ? '#0f172a' : '#f8fafc');
      polygon(ctx, lerp(bx1, tx1, 0.5), midY1, lerp(bx2, tx2, 0.5), midY1, tx2, p2.y, tx1, p2.y,
        c % 2 ? '#f8fafc' : '#0f172a');
    }
  } else if (alt) {
    // Centre dashes on alternate segment groups.
    const l1 = p1.w / 28, l2 = p2.w / 28;
    polygon(ctx, p1.x - l1, p1.y, p1.x + l1, p1.y, p2.x + l2, p2.y, p2.x - l2, p2.y, COLORS.lane);
    const o1 = p1.w * 0.52, o2 = p2.w * 0.52;
    polygon(ctx, p1.x - o1 - l1 * 0.7, p1.y, p1.x - o1 + l1 * 0.7, p1.y,
      p2.x - o2 + l2 * 0.7, p2.y, p2.x - o2 - l2 * 0.7, p2.y, 'rgba(226,232,240,0.55)');
    polygon(ctx, p1.x + o1 - l1 * 0.7, p1.y, p1.x + o1 + l1 * 0.7, p1.y,
      p2.x + o2 + l2 * 0.7, p2.y, p2.x + o2 - l2 * 0.7, p2.y, 'rgba(226,232,240,0.55)');
  }

  if (segment.fog > 0.01) {
    ctx.fillStyle = `rgba(${COLORS.fog},${(segment.fog * 0.88).toFixed(3)})`;
    ctx.fillRect(0, p2.y, ROAD_W, p1.y - p2.y);
  }
}

// A night-market stall billboard: striped canopy, name sign, lanterns, counter
// piled with goods. cx/bottomY/w are screen space.
function drawStall(ctx, cx, bottomY, w, stall, animT) {
  if (w < 26) return;
  const h = w * 0.82;
  const topY = bottomY - h;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, bottomY, w * 0.52, w * 0.07, 0, 0, 6.29); ctx.fill();
  // Back wall and posts.
  ctx.fillStyle = '#2d1b4e';
  ctx.fillRect(cx - w * 0.44, topY + h * 0.3, w * 0.88, h * 0.7);
  ctx.fillStyle = '#4a2c14';
  ctx.fillRect(cx - w * 0.47, topY + h * 0.24, w * 0.05, h * 0.76);
  ctx.fillRect(cx + w * 0.42, topY + h * 0.24, w * 0.05, h * 0.76);
  // Counter with piles of goods.
  ctx.fillStyle = '#6b4423';
  ctx.fillRect(cx - w * 0.46, bottomY - h * 0.3, w * 0.92, h * 0.3);
  ctx.fillStyle = '#8a5a2b';
  ctx.fillRect(cx - w * 0.46, bottomY - h * 0.34, w * 0.92, h * 0.06);
  for (let i = 0; i < 5; i++) {
    const gx = cx - w * 0.34 + i * w * 0.17;
    ctx.fillStyle = stall.goods;
    ctx.beginPath(); ctx.arc(gx, bottomY - h * 0.36, w * 0.075, Math.PI, 0); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(gx - w * 0.02, bottomY - h * 0.41, w * 0.028, 0, 6.29); ctx.fill();
  }
  // Striped canopy with scalloped edge.
  const canopyY = topY + h * 0.1;
  const canopyH = h * 0.24;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.56, canopyY + canopyH);
  ctx.lineTo(cx - w * 0.4, canopyY);
  ctx.lineTo(cx + w * 0.4, canopyY);
  ctx.lineTo(cx + w * 0.56, canopyY + canopyH);
  ctx.closePath(); ctx.clip();
  const stripes = 8;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? '#f8fafc' : stall.canopy;
    ctx.fillRect(cx - w * 0.56 + (i * w * 1.12) / stripes, canopyY, (w * 1.12) / stripes + 1, canopyH);
  }
  ctx.restore();
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = i % 2 ? '#f8fafc' : stall.canopy;
    ctx.beginPath();
    ctx.arc(cx - w * 0.5 + i * w * 0.125, canopyY + canopyH, w * 0.062, 0, Math.PI);
    ctx.fill();
  }
  // Hanging lanterns.
  for (let i = 0; i < 3; i++) {
    const lx = cx - w * 0.3 + i * w * 0.3;
    const ly = canopyY + canopyH + h * 0.09 + Math.sin(animT * 2 + i + stall.seg) * w * 0.008;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = Math.max(1, w * 0.008);
    ctx.beginPath(); ctx.moveTo(lx, canopyY + canopyH); ctx.lineTo(lx, ly - w * 0.05); ctx.stroke();
    ctx.fillStyle = ['#facc15', '#ff2e88', '#22d3ee'][i];
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = w * 0.06;
    ctx.beginPath(); ctx.ellipse(lx, ly, w * 0.045, w * 0.06, 0, 0, 6.29); ctx.fill();
    ctx.shadowBlur = 0;
  }
  // Name sign above the canopy.
  if (w > 90) {
    const signW = Math.min(w * 0.94, Math.max(w * 0.6, stall.name.length * w * 0.052));
    const signH = Math.max(17, w * 0.13);
    const signY = topY - signH * 0.55;
    ctx.fillStyle = '#12082e';
    roundRect(ctx, cx - signW / 2, signY, signW, signH, signH * 0.3);
    ctx.fill();
    ctx.strokeStyle = stall.canopy;
    ctx.lineWidth = Math.max(1.5, w * 0.012);
    ctx.stroke();
    ctx.fillStyle = '#fef9c3';
    ctx.font = `800 ${Math.min(signH * 0.66, (signW * 1.7) / stall.name.length)}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stall.name.toUpperCase(), cx, signY + signH / 2 + 1);
  }
}

function drawCrate(ctx, cx, bottomY, w) {
  if (w < 8) return;
  const h = w * 0.92;
  const x = cx - w / 2, y = bottomY - h;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, bottomY, w * 0.55, w * 0.1, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#9a6a35';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#b57f42';
  ctx.beginPath();
  ctx.moveTo(x, y); ctx.lineTo(x + w * 0.16, y - h * 0.16);
  ctx.lineTo(x + w * 1.16, y - h * 0.16); ctx.lineTo(x + w, y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#6b4423';
  ctx.lineWidth = Math.max(1, w * 0.045);
  ctx.strokeRect(x, y, w, h);
  ctx.beginPath();
  ctx.moveTo(x, y); ctx.lineTo(x + w, y + h);
  ctx.moveTo(x + w, y); ctx.lineTo(x, y + h);
  ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2);
  ctx.stroke();
  if (w > 64) {
    ctx.fillStyle = '#3f2712';
    ctx.font = `800 ${w * 0.2}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PETI', cx, y + h * 0.5);
  }
}

function drawItemBox(ctx, cx, bottomY, w, animT, phase) {
  if (w < 10) return;
  const bob = Math.sin(animT * 3.2 + phase) * w * 0.09;
  const cy = bottomY - w * 0.72 + bob;
  ctx.fillStyle = 'rgba(34,211,238,0.25)';
  ctx.beginPath(); ctx.ellipse(cx, bottomY, w * 0.42, w * 0.1, 0, 0, 6.29); ctx.fill();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.sin(animT * 2 + phase) * 0.16);
  const grad = ctx.createLinearGradient(-w / 2, -w / 2, w / 2, w / 2);
  grad.addColorStop(0, '#ff2e88');
  grad.addColorStop(0.55, '#a78bfa');
  grad.addColorStop(1, '#22d3ee');
  ctx.fillStyle = grad;
  ctx.shadowColor = '#ff2e88';
  ctx.shadowBlur = w * 0.22;
  roundRect(ctx, -w / 2, -w / 2, w, w, w * 0.18);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = Math.max(1.5, w * 0.045);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${w * 0.68}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, w * 0.04);
  ctx.restore();
  if (w > 58) {
    ctx.fillStyle = '#e0f2fe';
    ctx.font = `800 ${Math.max(11, w * 0.2)}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('ITEM', cx, bottomY + w * 0.22);
  }
}

function drawHazard(ctx, cx, bottomY, w, hazard) {
  if (w < 8) return;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, bottomY, w * 0.5, w * 0.1, 0, 0, 6.29); ctx.fill();
  if (hazard.name === 'Bom Bau') {
    ctx.fillStyle = '#1f2937';
    ctx.beginPath(); ctx.arc(cx, bottomY - w * 0.34, w * 0.36, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#84cc16';
    ctx.lineWidth = Math.max(1.5, w * 0.05);
    ctx.beginPath();
    ctx.moveTo(cx, bottomY - w * 0.68);
    ctx.quadraticCurveTo(cx + w * 0.2, bottomY - w * 0.95, cx + w * 0.34, bottomY - w * 0.86);
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.beginPath(); ctx.arc(cx + w * 0.36, bottomY - w * 0.85, w * 0.09, 0, 6.29); ctx.fill();
  } else {
    // Banana peel: three yellow arcs fanning from a centre point.
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = Math.max(2, w * 0.13);
    ctx.lineCap = 'round';
    for (const dir of [-1, 0, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx, bottomY - w * 0.08);
      ctx.quadraticCurveTo(cx + dir * w * 0.34, bottomY - w * 0.3, cx + dir * w * 0.46, bottomY - w * 0.52);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }
}

function drawShortcutSign(ctx, cx, bottomY, w) {
  if (w < 40) return;
  const h = w * 1.15;
  ctx.fillStyle = '#4a2c14';
  ctx.fillRect(cx - w * 0.035, bottomY - h, w * 0.07, h);
  const boardW = w * 1.9, boardH = w * 0.52;
  ctx.fillStyle = '#082f3a';
  roundRect(ctx, cx - boardW / 2, bottomY - h, boardW, boardH, boardH * 0.18);
  ctx.fill();
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = Math.max(2, w * 0.03);
  ctx.stroke();
  ctx.fillStyle = '#a5f3fc';
  ctx.font = `900 ${boardH * 0.42}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GANG SEMPIT >>', cx, bottomY - h + boardH / 2);
}

function drawGantry(ctx, segment) {
  const p = segment.p1.screen;
  if (p.w < 30) return;
  const postH = p.w * 1.5;
  const topY = p.y - postH;
  ctx.fillStyle = '#1e1b3a';
  ctx.fillRect(p.x - p.w * 1.28, topY, Math.max(3, p.w * 0.07), postH);
  ctx.fillRect(p.x + p.w * 1.21, topY, Math.max(3, p.w * 0.07), postH);
  const bannerH = Math.max(16, p.w * 0.34);
  const grad = ctx.createLinearGradient(p.x - p.w * 1.3, 0, p.x + p.w * 1.3, 0);
  grad.addColorStop(0, '#ff2e88');
  grad.addColorStop(0.5, '#7c3aed');
  grad.addColorStop(1, '#0891b2');
  ctx.fillStyle = grad;
  roundRect(ctx, p.x - p.w * 1.32, topY - bannerH * 0.4, p.w * 2.64, bannerH, bannerH * 0.22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = Math.max(1.5, p.w * 0.02);
  ctx.stroke();
  if (p.w > 70) {
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${bannerH * 0.58}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PASAR GRAND PRIX', p.x, topY - bannerH * 0.4 + bannerH / 2 + 1);
  }
  // Chequered flags on the posts.
  for (const side of [-1, 1]) {
    const fx = p.x + side * p.w * 1.28;
    const fw = p.w * 0.3, fh = p.w * 0.2;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = (r + c) % 2 ? '#0f172a' : '#f8fafc';
        ctx.fillRect(fx + (side > 0 ? c : c - 4) * (fw / 4), topY - bannerH * 0.4 - fh + r * (fh / 3), fw / 4, fh / 3);
      }
    }
  }
}

// One kart, rear view. cx/bottomY/w in screen space. opts: tilt (radians),
// flame, shield, label (name tag), number (plate), spinAngle.
export function drawKart(ctx, cx, bottomY, w, kart, opts = {}) {
  if (w < 14) return;
  const h = w * 0.66;
  ctx.save();
  ctx.translate(cx, bottomY - h / 2);
  ctx.rotate((opts.tilt || 0) + (opts.spinAngle || 0));
  ctx.translate(-cx, -(bottomY - h / 2));

  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath(); ctx.ellipse(cx, bottomY, w * 0.52, w * 0.09, 0, 0, 6.29); ctx.fill();

  // Boost flames from the exhausts.
  if (opts.flame) {
    for (const side of [-1, 1]) {
      const ex = cx + side * w * 0.17;
      const ey = bottomY - h * 0.16;
      const flameLen = h * (0.5 + 0.18 * Math.sin(opts.animT * 40 + side));
      const grad = ctx.createLinearGradient(ex, ey, ex, ey + flameLen);
      grad.addColorStop(0, '#fef9c3');
      grad.addColorStop(0.4, '#fb923c');
      grad.addColorStop(1, 'rgba(239,68,68,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(ex - w * 0.055, ey);
      ctx.lineTo(ex + w * 0.055, ey);
      ctx.lineTo(ex, ey + flameLen);
      ctx.closePath(); ctx.fill();
    }
  }

  // Rear wheels (big) and front wheels peeking out.
  ctx.fillStyle = '#111827';
  roundRect(ctx, cx - w * 0.52, bottomY - h * 0.42, w * 0.2, h * 0.42, w * 0.06); ctx.fill();
  roundRect(ctx, cx + w * 0.32, bottomY - h * 0.42, w * 0.2, h * 0.42, w * 0.06); ctx.fill();
  roundRect(ctx, cx - w * 0.46, bottomY - h * 0.52, w * 0.14, h * 0.3, w * 0.05); ctx.fill();
  roundRect(ctx, cx + w * 0.32, bottomY - h * 0.52, w * 0.14, h * 0.3, w * 0.05); ctx.fill();
  ctx.fillStyle = '#e5e7eb';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + side * w * 0.42, bottomY - h * 0.21, w * 0.055, 0, 6.29);
    ctx.fill();
  }

  // Body shell with a lighter top deck.
  ctx.fillStyle = kart.color;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.4, bottomY - h * 0.08);
  ctx.lineTo(cx - w * 0.34, bottomY - h * 0.52);
  ctx.quadraticCurveTo(cx, bottomY - h * 0.66, cx + w * 0.34, bottomY - h * 0.52);
  ctx.lineTo(cx + w * 0.4, bottomY - h * 0.08);
  ctx.quadraticCurveTo(cx, bottomY + h * 0.02, cx - w * 0.4, bottomY - h * 0.08);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.34, bottomY - h * 0.52);
  ctx.quadraticCurveTo(cx, bottomY - h * 0.66, cx + w * 0.34, bottomY - h * 0.52);
  ctx.lineTo(cx + w * 0.3, bottomY - h * 0.4);
  ctx.quadraticCurveTo(cx, bottomY - h * 0.52, cx - w * 0.3, bottomY - h * 0.4);
  ctx.closePath(); ctx.fill();
  // Racing stripe.
  ctx.fillStyle = kart.accent;
  ctx.fillRect(cx - w * 0.05, bottomY - h * 0.58, w * 0.1, h * 0.5);

  // Spoiler on two struts.
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(cx - w * 0.3, bottomY - h * 0.78, w * 0.06, h * 0.24);
  ctx.fillRect(cx + w * 0.24, bottomY - h * 0.78, w * 0.06, h * 0.24);
  ctx.fillStyle = kart.color;
  roundRect(ctx, cx - w * 0.46, bottomY - h * 0.9, w * 0.92, h * 0.15, h * 0.06); ctx.fill();
  ctx.fillStyle = kart.accent;
  ctx.fillRect(cx - w * 0.46, bottomY - h * 0.9, w * 0.92, h * 0.045);

  // Driver: suit, arms, helmet with visor stripe.
  ctx.fillStyle = '#1e293b';
  roundRect(ctx, cx - w * 0.17, bottomY - h * 0.78, w * 0.34, h * 0.4, w * 0.1); ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = w * 0.075;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.14, bottomY - h * 0.66);
  ctx.lineTo(cx - w * 0.3, bottomY - h * 0.48);
  ctx.moveTo(cx + w * 0.14, bottomY - h * 0.66);
  ctx.lineTo(cx + w * 0.3, bottomY - h * 0.48);
  ctx.stroke();
  ctx.lineCap = 'butt';
  const helmetR = w * 0.155;
  const helmetY = bottomY - h * 0.92;
  ctx.fillStyle = kart.accent;
  ctx.beginPath(); ctx.arc(cx, helmetY, helmetR, 0, 6.29); ctx.fill();
  ctx.fillStyle = kart.color;
  ctx.beginPath(); ctx.arc(cx, helmetY, helmetR, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
  ctx.fillStyle = 'rgba(15,23,42,0.9)';
  roundRect(ctx, cx - helmetR * 0.92, helmetY - helmetR * 0.28, helmetR * 1.84, helmetR * 0.42, helmetR * 0.2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.arc(cx - helmetR * 0.4, helmetY - helmetR * 0.55, helmetR * 0.22, 0, 6.29); ctx.fill();

  // Number plate.
  if (opts.number && w > 60) {
    ctx.fillStyle = '#f8fafc';
    roundRect(ctx, cx - w * 0.11, bottomY - h * 0.34, w * 0.22, h * 0.24, w * 0.04);
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.font = `900 ${h * 0.2}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(opts.number), cx, bottomY - h * 0.21);
  }

  // Shield bubble.
  if (opts.shield) {
    ctx.strokeStyle = 'rgba(56,189,248,0.9)';
    ctx.lineWidth = Math.max(2, w * 0.02);
    ctx.fillStyle = 'rgba(56,189,248,0.13)';
    ctx.beginPath(); ctx.ellipse(cx, bottomY - h * 0.45, w * 0.58, h * 0.62, 0, 0, 6.29);
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();

  // Name tag above the kart (not rotated).
  if (opts.label && w > 66) {
    const fontSize = clamp(w * 0.115, 11, 21);
    ctx.font = `800 ${fontSize}px Arial, sans-serif`;
    const textW = ctx.measureText(opts.label).width;
    const tagY = bottomY - h - fontSize * 1.5;
    ctx.fillStyle = 'rgba(10,6,26,0.78)';
    roundRect(ctx, cx - textW / 2 - 8, tagY, textW + 16, fontSize * 1.45, fontSize * 0.5);
    ctx.fill();
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(cx - textW / 2 - 1, tagY + fontSize * 0.72, fontSize * 0.3, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.label, cx + fontSize * 0.35, tagY + fontSize * 0.75);
  }
}

// Screen position/size for a billboard at (progress, x) inside its segment.
function spritePlacement(segment, progress, x, worldWidth) {
  const percent = (((progress % SEG_LEN) + SEG_LEN) % SEG_LEN) / SEG_LEN;
  const scale = lerp(segment.p1.screen.scale, segment.p2.screen.scale, percent);
  const destX = lerp(segment.p1.screen.x, segment.p2.screen.x, percent)
    + scale * (x * ROAD_HALF) * (ROAD_W / 2);
  const destY = lerp(segment.p1.screen.y, segment.p2.screen.y, percent);
  const destW = scale * worldWidth * (ROAD_W / 2);
  return { destX, destY, destW };
}

// Draw with the segment's hill-crest clip applied (sprites behind a crest are
// cut off at the crest line, like the road itself).
function withClip(ctx, segment, draw) {
  if (segment.clip <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, ROAD_W, segment.clip);
  ctx.clip();
  draw();
  ctx.restore();
}

export function renderScene(ctx, state, animT) {
  const player = state.player;
  drawSky(ctx, animT);

  // Segment world z is lap-relative (0..TRACK_LEN), so the camera distance
  // must wrap into the current lap too; the loop offset below then unwraps
  // segments that belong to the next lap.
  const cameraZ = (((player.progress - PLAYER_Z) % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
  const baseSegment = segmentAt(state.segments, cameraZ);
  const basePercent = (((cameraZ % SEG_LEN) + SEG_LEN) % SEG_LEN) / SEG_LEN;
  const playerSegment = segmentAt(state.segments, player.progress);
  const playerPercent = (((player.progress % SEG_LEN) + SEG_LEN) % SEG_LEN) / SEG_LEN;
  const playerY = lerp(playerSegment.p1.world.y, playerSegment.p2.world.y, playerPercent);
  const cameraY = CAMERA_HEIGHT + playerY;
  const cameraX = player.x * ROAD_HALF;

  let maxY = ROAD_H;
  let x = 0;
  let dx = -(baseSegment.curve * basePercent);
  const drawn = [];
  for (let n = 0; n < DRAW_SEGMENTS; n++) {
    const segment = state.segments[(baseSegment.index + n) % SEG_COUNT];
    segment.looped = segment.index < baseSegment.index;
    segment.fog = clamp(1 - Math.exp(-Math.pow(n / DRAW_SEGMENTS, 2) * 3.4), 0, 0.94);
    segment.clip = maxY;
    const loopOffset = segment.looped ? TRACK_LEN : 0;
    project(segment.p1, cameraX - x, cameraY, cameraZ - loopOffset);
    project(segment.p2, cameraX - x - dx, cameraY, cameraZ - loopOffset);
    x += dx;
    dx += segment.curve;
    drawn.push(segment);
    if (segment.p1.camera.z <= CAMERA_DEPTH
      || segment.p2.screen.y >= segment.p1.screen.y
      || segment.p2.screen.y >= maxY) {
      continue;
    }
    drawSegment(ctx, segment);
    maxY = segment.p1.screen.y;
  }

  // Billboards far-to-near so nearer sprites paint over farther ones.
  const playerLap = clamp(Math.floor(player.progress / TRACK_LEN) + 1, 1, 5);
  for (let n = drawn.length - 1; n >= 0; n--) {
    const segment = drawn[n];
    const idx = segment.index;

    for (const stall of STALLS) {
      if (stall.seg !== idx) continue;
      const place = spritePlacement(segment, idx * SEG_LEN, stall.side * 2.08, 3050);
      withClip(ctx, segment, () => drawStall(ctx, place.destX, place.destY, place.destW, stall, animT));
    }
    if (idx === SHORTCUT.signSeg) {
      const place = spritePlacement(segment, idx * SEG_LEN, 1.62, 1250);
      withClip(ctx, segment, () => drawShortcutSign(ctx, place.destX, place.destY, place.destW));
    }
    if (idx === 0) withClip(ctx, segment, () => drawGantry(ctx, segment));

    for (let i = 0; i < CRATES.length; i++) {
      const crate = CRATES[i];
      if (crate.seg !== idx || state.brokenCrates.has(`${playerLap}:${i}`)) continue;
      const place = spritePlacement(segment, idx * SEG_LEN + SEG_LEN / 2, crate.x, 560);
      withClip(ctx, segment, () => drawCrate(ctx, place.destX, place.destY, place.destW));
    }
    if (ITEM_ROWS.includes(idx)) {
      for (const boxX of ITEM_BOX_XS) {
        const place = spritePlacement(segment, idx * SEG_LEN + SEG_LEN / 2, boxX, 560);
        withClip(ctx, segment, () => drawItemBox(ctx, place.destX, place.destY, place.destW, animT, idx + boxX * 3));
      }
    }
    for (const hazard of state.hazards) {
      if (segmentIndexAt(hazard.progress) !== idx) continue;
      const place = spritePlacement(segment, hazard.progress, hazard.x, 620);
      withClip(ctx, segment, () => drawHazard(ctx, place.destX, place.destY, place.destW, hazard));
    }
    for (const shot of state.projectiles) {
      if (segmentIndexAt(shot.progress) !== idx) continue;
      const place = spritePlacement(segment, shot.progress, shot.x, 520);
      withClip(ctx, segment, () => {
        if (place.destW < 8) return;
        ctx.fillStyle = shot.color;
        ctx.shadowColor = shot.color;
        ctx.shadowBlur = place.destW * 0.4;
        ctx.beginPath();
        ctx.arc(place.destX, place.destY - place.destW * 0.5, place.destW * 0.3, 0, 6.29);
        ctx.fill();
        ctx.shadowBlur = 0;
      });
    }
    for (const kart of state.racers) {
      if (kart.isPlayer || segmentIndexAt(kart.progress) !== idx) continue;
      const place = spritePlacement(segment, kart.progress, kart.x, 1080);
      withClip(ctx, segment, () => drawKart(ctx, place.destX, place.destY, place.destW, kart, {
        tilt: kart.steerVisual * 0.07 + (kart.drifting ? kart.driftDir * 0.15 : 0),
        spinAngle: kart.spinT > 0 ? kart.spinAngle : 0,
        flame: kart.boostT > 0,
        shield: kart.shieldT > 0,
        label: kart.name,
        number: kart.position,
        animT,
      }));
    }
  }

  // Drift smoke / boost particles behind the player kart.
  for (const p of state.particles) {
    const alpha = clamp(p.life / p.maxLife, 0, 1) * 0.55;
    ctx.fillStyle = `${p.color}${alpha.toFixed(3)})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.29); ctx.fill();
  }

  // The player's kart, big at the bottom centre, leaning with steering and
  // sliding sideways in a drift.
  const speedRatio = clamp(player.speed / 10500, 0, 1.3);
  const bounce = Math.sin(animT * 26) * 2.2 * speedRatio
    + (Math.abs(player.x) > 1.04 ? Math.sin(animT * 47) * 3.4 * speedRatio : 0);
  drawKart(ctx, ROAD_W / 2, ROAD_H - 14 + bounce, 332, player, {
    tilt: player.steerVisual * 0.055 + (player.drifting ? player.driftDir * 0.17 : 0),
    spinAngle: player.spinT > 0 ? player.spinAngle : 0,
    flame: player.boostT > 0,
    shield: player.shieldT > 0,
    number: player.position,
    animT,
  });

  // Boost speed-lines at the frame edges.
  if (player.boostT > 0) {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      const side = i % 2 ? 1 : -1;
      const y = ((i * 173 + animT * 2600) % ROAD_H);
      const len = 60 + (i % 4) * 34;
      const xEdge = side > 0 ? ROAD_W - 8 : 8;
      ctx.beginPath();
      ctx.moveTo(xEdge, y);
      ctx.lineTo(xEdge - side * len * 0.24, y + len);
      ctx.stroke();
    }
  }

  // Soft vignette to seat the scene.
  const vignette = ctx.createRadialGradient(ROAD_W / 2, ROAD_H / 2, ROAD_H * 0.42, ROAD_W / 2, ROAD_H / 2, ROAD_H * 0.95);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(5,2,18,0.42)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, ROAD_W, ROAD_H);
}
