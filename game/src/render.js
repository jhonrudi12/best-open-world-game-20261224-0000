// LANTERN VALE — render.js
// All drawing: the living world (y-sorted buildings, trees, landmarks,
// people, vehicles, wisps), day/night light, weather, and every screen —
// HUD, minimap, full map, inventory, journal, shops, title and endings.
// Pure canvas 2D, painterly shapes, no images.

import { WORLD, REGIONS, LANDMARKS, SHRINES, ITEMS, UPGRADES, RECIPES, ACHIEVEMENTS, LORE, HELP_LINES, WEATHERS, MAIN_QUESTS, SIDE_QUESTS, RACES } from './data.js';
import { clamp, lerp, dist, TAU, PALETTE, panel, text, wrapText, bar, roundRect, circle, ellipse, shadowBlob, rgba, mixHex, fmtTime, fmtClock, hash2 } from './util.js';
import { GROUND_SCALE, regionAt } from './world.js';

export function worldToScreen(G, W, H, x, y) {
  return [(x - G.cam.x) * G.cam.zoom + W / 2, (y - G.cam.y) * G.cam.zoom + H / 2];
}
export function screenToWorld(G, W, H, sx, sy) {
  return [(sx - W / 2) / G.cam.zoom + G.cam.x, (sy - H / 2) / G.cam.zoom + G.cam.y];
}
export function darknessAt(hours) {
  // 0 at noon, 1 in deep night, golden shoulders at dawn and dusk.
  const d = Math.cos((hours - 13) / 24 * TAU); // 1 near 13:00, -1 near 01:00
  return clamp(0.62 - d * 0.72, 0, 0.78);
}
export function goldenAt(hours) {
  const dawn = Math.exp(-Math.pow(hours - 6.6, 2) / 1.4);
  const dusk = Math.exp(-Math.pow(hours - 18.4, 2) / 1.6);
  return clamp(dawn + dusk, 0, 1);
}
function button(ctx, G, x, y, w, h, label, id, opts = {}) {
  const hover = G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
  G.buttons.push({ id, x, y, w, h });
  ctx.save();
  roundRect(ctx, x, y, w, h, 10);
  ctx.fillStyle = opts.primary ? (hover ? '#f6c65c' : '#f2b544') : hover ? 'rgba(246,231,200,0.28)' : 'rgba(246,231,200,0.13)';
  ctx.fill();
  ctx.strokeStyle = opts.primary ? '#a87828' : 'rgba(246,231,200,0.55)';
  ctx.lineWidth = 1.5; ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 6, {
    size: opts.size || 17, align: 'center', weight: 700,
    color: opts.primary ? '#3a2a12' : PALETTE.parchment, shadow: !opts.primary,
  });
  ctx.restore();
  return hover;
}
export { button as drawButton };

// ---------------------------------------------------------------------------
// Small painters
// ---------------------------------------------------------------------------
function drawTree(ctx, t, time, night) {
  const s = t.s;
  shadowBlob(ctx, t.x + 14 * s, t.y + 6 * s, 34 * s, 13 * s, 0.22);
  const sway = Math.sin(time * 0.9 + t.sway) * 2.2 * s;
  if (t.kind === 'pine') {
    ctx.fillStyle = '#5d4230'; ctx.fillRect(t.x - 4 * s, t.y - 26 * s, 8 * s, 28 * s);
    const greens = ['#2f5d3a', '#386b42', '#437a4c'];
    for (let i = 0; i < 3; i++) {
      const w = (46 - i * 11) * s, y = t.y - (22 + i * 30) * s;
      ctx.fillStyle = greens[i];
      ctx.beginPath();
      ctx.moveTo(t.x - w + sway * i * 0.4, y);
      ctx.quadraticCurveTo(t.x + sway, y - 44 * s, t.x + w + sway * i * 0.4, y);
      ctx.quadraticCurveTo(t.x, y + 12 * s, t.x - w + sway * i * 0.4, y);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    if (hash2(t.seed, 3) > 0.55) { ctx.beginPath(); ctx.ellipse(t.x + sway, t.y - 108 * s, 12 * s, 6 * s, 0, 0, TAU); ctx.fill(); }
  } else if (t.kind === 'cactus') {
    ctx.strokeStyle = '#4e7d4a'; ctx.lineCap = 'round';
    ctx.lineWidth = 17 * s;
    ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(t.x, t.y - 66 * s); ctx.stroke();
    ctx.lineWidth = 12 * s;
    ctx.beginPath(); ctx.moveTo(t.x, t.y - 38 * s); ctx.quadraticCurveTo(t.x - 26 * s, t.y - 40 * s, t.x - 26 * s, t.y - 62 * s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(t.x, t.y - 48 * s); ctx.quadraticCurveTo(t.x + 24 * s, t.y - 50 * s, t.x + 24 * s, t.y - 70 * s); ctx.stroke();
    circle(ctx, t.x, t.y - 72 * s, 6 * s, '#d96a7b');
  } else if (t.kind === 'dead') {
    ctx.strokeStyle = '#6f6058'; ctx.lineCap = 'round'; ctx.lineWidth = 9 * s;
    ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.quadraticCurveTo(t.x + 6 * s, t.y - 40 * s, t.x - 4 * s, t.y - 72 * s); ctx.stroke();
    ctx.lineWidth = 5 * s;
    for (const [dx, dy] of [[-30, -66], [26, -78], [-16, -92]]) {
      ctx.beginPath(); ctx.moveTo(t.x, t.y - 52 * s); ctx.quadraticCurveTo(t.x + dx * 0.6 * s, t.y + dy * 0.8 * s, t.x + dx * s, t.y + dy * s); ctx.stroke();
    }
  } else if (t.kind === 'reed') {
    ctx.strokeStyle = '#6d9a5e'; ctx.lineWidth = 3.5 * s; ctx.lineCap = 'round';
    for (let i = -3; i <= 3; i++) {
      const bx = t.x + i * 9 * s;
      ctx.beginPath(); ctx.moveTo(bx, t.y);
      ctx.quadraticCurveTo(bx + sway, t.y - 30 * s, bx + sway * 2 + i * 3 * s, t.y - (46 + Math.abs(i) * -4) * s);
      ctx.stroke();
      if (i % 2 === 0) { ctx.fillStyle = '#8a6d3b'; ctx.fillRect(bx + sway * 2 - 3 * s, t.y - 56 * s, 6 * s, 15 * s); }
    }
  } else {
    // oak / apple / willow: trunk + layered canopy blobs
    ctx.fillStyle = '#6b4632';
    ctx.beginPath();
    ctx.moveTo(t.x - 7 * s, t.y); ctx.quadraticCurveTo(t.x - 3 * s, t.y - 34 * s, t.x - 10 * s, t.y - 48 * s);
    ctx.lineTo(t.x + 12 * s, t.y - 48 * s); ctx.quadraticCurveTo(t.x + 4 * s, t.y - 30 * s, t.x + 8 * s, t.y);
    ctx.closePath(); ctx.fill();
    const base = t.kind === 'willow' ? '#7fae6a' : t.kind === 'apple' ? '#5f9a4e' : '#4e7d4a';
    const blobs = [[0, -78, 44], [-34, -60, 32], [34, -62, 34], [-16, -92, 30], [18, -94, 28]];
    for (const [dx, dy, r] of blobs) {
      circle(ctx, t.x + dx * s + sway, t.y + dy * s, r * s, mixHex(base, '#2f5d3a', hash2(t.seed, dx) * 0.45));
    }
    for (const [dx, dy, r] of blobs) {
      circle(ctx, t.x + (dx - 8) * s + sway, t.y + (dy - 10) * s, r * 0.55 * s, 'rgba(190,230,160,0.35)');
    }
    if (t.kind === 'apple') {
      for (let i = 0; i < 9; i++) {
        const a = hash2(t.seed, i) * TAU, rr = hash2(i, t.seed) * 40 * s;
        circle(ctx, t.x + Math.cos(a) * rr + sway, t.y - 74 * s + Math.sin(a) * rr * 0.7, 4.5 * s, '#d95b4e');
      }
    }
    if (t.kind === 'willow') {
      ctx.strokeStyle = 'rgba(127,174,106,0.7)'; ctx.lineWidth = 3 * s;
      for (let i = -4; i <= 4; i++) {
        ctx.beginPath(); ctx.moveTo(t.x + i * 11 * s + sway, t.y - 84 * s);
        ctx.quadraticCurveTo(t.x + i * 14 * s + sway * 2, t.y - 40 * s, t.x + i * 12 * s + sway * 2, t.y - 8 * s);
        ctx.stroke();
      }
    }
  }
  if (night > 0.35 && hash2(t.seed, 9) > 0.8) {
    const fx = t.x + Math.sin(time * 1.7 + t.seed) * 30 * s;
    const fy = t.y - 50 * s + Math.cos(time * 2.3 + t.seed) * 14 * s;
    circle(ctx, fx, fy, 3.2, 'rgba(255,233,150,0.9)');
  }
}
function drawRock(ctx, r) {
  shadowBlob(ctx, r.x + 8 * r.s, r.y + 4 * r.s, 26 * r.s, 10 * r.s, 0.22);
  const pts = [[-26, 0], [-16, -20], [2, -30], [20, -18], [27, 0]];
  ctx.beginPath();
  pts.forEach(([dx, dy], i) => i ? ctx.lineTo(r.x + dx * r.s, r.y + dy * r.s) : ctx.moveTo(r.x + dx * r.s, r.y + dy * r.s));
  ctx.closePath();
  ctx.fillStyle = r.snowy ? '#aebfcc' : '#8d8a96'; ctx.fill();
  ctx.fillStyle = r.snowy ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.moveTo(r.x - 16 * r.s, r.y - 20 * r.s); ctx.lineTo(r.x + 2 * r.s, r.y - 30 * r.s);
  ctx.lineTo(r.x + 12 * r.s, r.y - 14 * r.s); ctx.lineTo(r.x - 4 * r.s, r.y - 12 * r.s);
  ctx.closePath(); ctx.fill();
}
function drawBuilding(ctx, b, time, night) {
  const { x, y, w, h, tall } = b;
  shadowBlob(ctx, x + 16, y + 10, w * 0.62, 18, 0.26);
  if (b.style === 'stilt') {
    ctx.strokeStyle = '#6b5138'; ctx.lineWidth = 6;
    for (const dx of [-w / 2 + 8, 0, w / 2 - 8]) { ctx.beginPath(); ctx.moveTo(x + dx, y + 34); ctx.lineTo(x + dx, y - 6); ctx.stroke(); }
  }
  // Walls with a warm gradient and timber framing.
  const wallGrad = ctx.createLinearGradient(x, y - tall, x, y);
  wallGrad.addColorStop(0, mixHex(b.wall, '#ffffff', 0.18));
  wallGrad.addColorStop(1, mixHex(b.wall, '#8a6d4a', 0.22));
  ctx.fillStyle = wallGrad;
  ctx.fillRect(x - w / 2, y - tall, w, tall);
  ctx.strokeStyle = 'rgba(107,70,50,0.55)'; ctx.lineWidth = 3;
  ctx.strokeRect(x - w / 2, y - tall, w, tall);
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y - tall * 0.45); ctx.lineTo(x + w / 2, y - tall * 0.45);
  ctx.moveTo(x, y - tall); ctx.lineTo(x, y);
  ctx.stroke();
  // Roof: generous storybook gable with ridge highlight.
  const roofH = h * 0.72;
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 13, y - tall + 4);
  ctx.lineTo(x, y - tall - roofH);
  ctx.lineTo(x + w / 2 + 13, y - tall + 4);
  ctx.quadraticCurveTo(x, y - tall + 16, x - w / 2 - 13, y - tall + 4);
  ctx.closePath();
  const roofGrad = ctx.createLinearGradient(x - w / 2, y - tall - roofH, x + w / 2, y - tall);
  roofGrad.addColorStop(0, mixHex(b.roof, '#ffffff', 0.22));
  roofGrad.addColorStop(0.55, b.roof);
  roofGrad.addColorStop(1, mixHex(b.roof, '#3a2a3a', 0.28));
  ctx.fillStyle = roofGrad; ctx.fill();
  ctx.strokeStyle = 'rgba(58,38,44,0.5)'; ctx.lineWidth = 2.5; ctx.stroke();
  if (b.style === 'chalet') { // snow cap
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(x - w / 2 - 8, y - tall - roofH * 0.42);
    ctx.lineTo(x, y - tall - roofH - 3);
    ctx.lineTo(x + w / 2 + 8, y - tall - roofH * 0.42);
    ctx.quadraticCurveTo(x, y - tall - roofH * 0.2, x - w / 2 - 8, y - tall - roofH * 0.42);
    ctx.fill();
  }
  if (b.chimney) {
    const cx = x + w * 0.28, cy = y - tall - roofH * 0.55;
    ctx.fillStyle = '#9a8f84'; ctx.fillRect(cx - 7, cy - 26, 14, 30);
    ctx.fillStyle = '#7d7468'; ctx.fillRect(cx - 9, cy - 30, 18, 7);
    for (let i = 0; i < 4; i++) {
      const ph = (time * 0.22 + hash2(b.seed, i)) % 1;
      circle(ctx, cx + Math.sin(ph * 9 + b.seed) * 9 + ph * 26, cy - 36 - ph * 64, 6 + ph * 15,
        `rgba(245,242,238,${0.34 * (1 - ph)})`);
    }
  }
  // Door and glowing windows.
  const doorX = x + (hash2(b.seed, 5) - 0.5) * w * 0.5;
  ctx.fillStyle = '#6b4632';
  roundRect(ctx, doorX - 10, y - 38, 20, 38, 8); ctx.fill();
  circle(ctx, doorX + 5, y - 19, 2.6, PALETTE.gold);
  const lit = b.lit && night > 0.12;
  for (const dx of [-w * 0.32, w * 0.32]) {
    const wx = x + dx, wy = y - tall * 0.62;
    ctx.fillStyle = lit ? '#ffd97a' : '#bfe0ea';
    roundRect(ctx, wx - 9, wy - 11, 18, 22, 4); ctx.fill();
    ctx.strokeStyle = '#6b4632'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx, wy - 11); ctx.lineTo(wx, wy + 11);
    ctx.moveTo(wx - 9, wy); ctx.lineTo(wx + 9, wy); ctx.stroke();
    if (lit) circle(ctx, wx, wy, 26, 'rgba(255,217,122,0.16)');
    // Flower box
    ctx.fillStyle = '#7a4a3a'; ctx.fillRect(wx - 11, wy + 12, 22, 6);
    for (let i = 0; i < 4; i++) circle(ctx, wx - 8 + i * 5.5, wy + 11, 3, ['#d96a7b', '#f2b544', '#ffffff'][i % 3]);
  }
}
function drawStall(ctx, s, time) {
  shadowBlob(ctx, s.x + 10, s.y + 6, 40, 12, 0.24);
  ctx.fillStyle = '#8a6d4a'; ctx.fillRect(s.x - 36, s.y - 26, 72, 28);
  ctx.fillStyle = '#a8845c'; ctx.fillRect(s.x - 36, s.y - 30, 72, 8);
  for (let i = 0; i < 6; i++) circle(ctx, s.x - 28 + i * 11.5, s.y - 34, 6.5,
    ['#d95b4e', '#f2b544', '#a8b95e', '#b5658a', '#e8c85a', '#7ab5c8'][(i + s.seed) % 6]);
  ctx.strokeStyle = '#6b5138'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(s.x - 38, s.y); ctx.lineTo(s.x - 38, s.y - 62);
  ctx.moveTo(s.x + 38, s.y); ctx.lineTo(s.x + 38, s.y - 62); ctx.stroke();
  // Striped awning, breathing in the breeze.
  const lift = Math.sin(time * 2 + s.seed) * 3;
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#f6e7c8' : s.color;
    ctx.beginPath();
    ctx.moveTo(s.x - 46 + i * 15.3, s.y - 58 + lift);
    ctx.lineTo(s.x - 46 + (i + 1) * 15.3, s.y - 58 + lift);
    ctx.lineTo(s.x - 40 + (i + 1) * 15.3, s.y - 84);
    ctx.lineTo(s.x - 40 + i * 15.3, s.y - 84);
    ctx.closePath(); ctx.fill();
  }
}
function drawLamp(ctx, lamp, time, night, lit) {
  ctx.strokeStyle = '#4a3a30'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(lamp.x, lamp.y); ctx.lineTo(lamp.x, lamp.y - 52);
  ctx.quadraticCurveTo(lamp.x, lamp.y - 62, lamp.x + 13, lamp.y - 60); ctx.stroke();
  const glow = lit ? (0.55 + night * 0.9) : 0.12;
  if (glow > 0.2) {
    const g = ctx.createRadialGradient(lamp.x + 15, lamp.y - 50, 2, lamp.x + 15, lamp.y - 50, 74);
    g.addColorStop(0, `rgba(255,217,122,${0.5 * glow})`);
    g.addColorStop(1, 'rgba(255,217,122,0)');
    ctx.fillStyle = g; circle(ctx, lamp.x + 15, lamp.y - 50, 74, g);
  }
  ctx.fillStyle = '#3a2d3a'; roundRect(ctx, lamp.x + 7, lamp.y - 62, 16, 22, 4); ctx.fill();
  const flick = 0.85 + Math.sin(time * 11 + lamp.x) * 0.15;
  ctx.fillStyle = lit ? `rgba(255,${Math.floor(205 * flick)},110,1)` : '#c9c2b2';
  roundRect(ctx, lamp.x + 10, lamp.y - 59, 10, 16, 3); ctx.fill();
}
function drawPerson(ctx, x, y, opts) {
  const { color = '#d96a7b', hat = 'none', face = 1, walk = 0, moving = false,
    scale = 1, lantern = false, night = 0, swim = false, name = null, marker = null, time = 0 } = opts;
  const s = scale;
  if (!swim) shadowBlob(ctx, x + 6 * s, y + 3 * s, 17 * s, 6 * s, 0.3);
  const bob = moving ? Math.abs(Math.sin(walk)) * 4 * s : Math.sin(time * 2 + x) * 1.2 * s;
  const baseY = y - bob;
  if (swim) {
    ctx.strokeStyle = 'rgba(240,252,252,0.75)'; ctx.lineWidth = 3 * s;
    ctx.beginPath(); ctx.ellipse(x, y + 4 * s, 24 * s, 9 * s, 0, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x, y + 4 * s, 15 * s, 6 * s, 0, 0, TAU); ctx.stroke();
  }
  // Legs
  if (!swim) {
    ctx.strokeStyle = '#4a3a4a'; ctx.lineWidth = 7 * s; ctx.lineCap = 'round';
    const swing = moving ? Math.sin(walk) * 11 * s : 4 * s;
    ctx.beginPath(); ctx.moveTo(x, baseY - 22 * s); ctx.lineTo(x - swing * face, baseY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, baseY - 22 * s); ctx.lineTo(x + swing * face, baseY); ctx.stroke();
    ctx.fillStyle = '#5d4230';
    ellipse(ctx, x - swing * face + 3 * face * s, baseY, 6 * s, 3.5 * s, '#5d4230');
    ellipse(ctx, x + swing * face + 3 * face * s, baseY, 6 * s, 3.5 * s, '#5d4230');
  }
  // Cloak body
  const bodyGrad = ctx.createLinearGradient(x, baseY - 58 * s, x, baseY - 14 * s);
  bodyGrad.addColorStop(0, mixHex(color, '#ffffff', 0.22));
  bodyGrad.addColorStop(1, mixHex(color, '#2b2135', 0.25));
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(x - 15 * s, baseY - 14 * s);
  ctx.quadraticCurveTo(x - 17 * s, baseY - 46 * s, x - 8 * s, baseY - 56 * s);
  ctx.lineTo(x + 8 * s, baseY - 56 * s);
  ctx.quadraticCurveTo(x + 17 * s, baseY - 46 * s, x + 15 * s, baseY - 14 * s);
  ctx.quadraticCurveTo(x, baseY - 8 * s, x - 15 * s, baseY - 14 * s);
  ctx.fill();
  ctx.strokeStyle = 'rgba(43,33,53,0.45)'; ctx.lineWidth = 2 * s; ctx.stroke();
  // Belt + satchel
  ctx.fillStyle = '#6b4632'; ctx.fillRect(x - 13 * s, baseY - 30 * s, 26 * s, 5 * s);
  ctx.fillStyle = '#8a6d4a'; roundRect(ctx, x - 19 * s, baseY - 28 * s, 11 * s, 13 * s, 3 * s); ctx.fill();
  // Arms; the front arm carries the lantern
  ctx.strokeStyle = mixHex(color, '#2b2135', 0.15); ctx.lineWidth = 6.5 * s; ctx.lineCap = 'round';
  const armSwing = moving ? Math.sin(walk) * 8 * s : 0;
  ctx.beginPath(); ctx.moveTo(x - 10 * s, baseY - 50 * s);
  ctx.lineTo(x - 17 * s - armSwing * face, baseY - 30 * s); ctx.stroke();
  const handX = x + 19 * face * s, handY = baseY - 32 * s + (moving ? Math.sin(walk * 2) * 2 * s : 0);
  ctx.beginPath(); ctx.moveTo(x + 10 * s, baseY - 50 * s); ctx.lineTo(handX, handY); ctx.stroke();
  circle(ctx, handX, handY, 4 * s, '#f0c8a0');
  if (lantern) {
    const lx = handX + 4 * face * s, ly = handY + 13 * s;
    if (night > 0.1) {
      const g = ctx.createRadialGradient(lx, ly, 2, lx, ly, 120 * s);
      g.addColorStop(0, `rgba(255,217,122,${0.55 * night})`); g.addColorStop(1, 'rgba(255,217,122,0)');
      ctx.fillStyle = g; circle(ctx, lx, ly, 120 * s, g);
    }
    ctx.strokeStyle = '#3a2d3a'; ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.moveTo(handX, handY); ctx.lineTo(lx, ly - 9 * s); ctx.stroke();
    ctx.fillStyle = '#3a2d3a'; roundRect(ctx, lx - 7 * s, ly - 10 * s, 14 * s, 19 * s, 4 * s); ctx.fill();
    ctx.fillStyle = '#ffd97a'; roundRect(ctx, lx - 4.5 * s, ly - 7 * s, 9 * s, 13 * s, 3 * s); ctx.fill();
  }
  // Head, hair, face
  const hy = baseY - 66 * s;
  circle(ctx, x, hy, 12.5 * s, '#f0c8a0');
  ctx.fillStyle = '#6b4632';
  ctx.beginPath(); ctx.arc(x - 2 * face * s, hy - 3 * s, 12 * s, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  circle(ctx, x + 5 * face * s, hy + 1 * s, 1.9 * s, '#2b2135');
  circle(ctx, x + 8 * face * s, hy + 5 * s, 3 * s, 'rgba(217,106,123,0.55)');
  ctx.strokeStyle = '#a86a4a'; ctx.lineWidth = 1.8 * s;
  ctx.beginPath(); ctx.arc(x + 4 * face * s, hy + 4 * s, 4 * s, 0.2, 1.5); ctx.stroke();
  // Hats
  ctx.fillStyle = mixHex(color, '#2b2135', 0.3);
  if (hat === 'lantern' || hat === 'hood') {
    ctx.beginPath();
    ctx.moveTo(x - 14 * s, hy + 6 * s);
    ctx.quadraticCurveTo(x - 12 * s, hy - 20 * s, x + 2 * s, hy - 22 * s);
    ctx.quadraticCurveTo(x + 15 * s, hy - 18 * s, x + 13 * s, hy + 6 * s);
    ctx.quadraticCurveTo(x, hy - 2 * s, x - 14 * s, hy + 6 * s);
    ctx.fill();
    if (hat === 'lantern') circle(ctx, x + 2 * s, hy - 24 * s, 4.5 * s, PALETTE.lantern);
  } else if (hat === 'straw' || hat === 'reed') {
    ellipse(ctx, x, hy - 8 * s, 20 * s, 6 * s, hat === 'straw' ? '#e8c85a' : '#97a05a');
    ctx.beginPath(); ctx.arc(x, hy - 8 * s, 11 * s, Math.PI, 0); ctx.fillStyle = hat === 'straw' ? '#d9b84e' : '#7a8b4f'; ctx.fill();
  } else if (hat === 'cap' || hat === 'flat') {
    ctx.beginPath(); ctx.arc(x, hy - 5 * s, 12.5 * s, Math.PI, 0); ctx.fill();
    ellipse(ctx, x + 11 * face * s, hy - 6 * s, 10 * s, 3.5 * s, mixHex(color, '#2b2135', 0.3));
  } else if (hat === 'scarf') {
    ctx.beginPath(); ctx.arc(x, hy - 3 * s, 13 * s, Math.PI * 0.9, Math.PI * 2.1); ctx.fill();
    ctx.fillRect(x - 13 * s, hy - 2 * s, 6 * s, 20 * s);
  } else if (hat === 'feather') {
    ctx.beginPath(); ctx.arc(x, hy - 5 * s, 12.5 * s, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#2e8f86'; ctx.lineWidth = 4 * s;
    ctx.beginPath(); ctx.moveTo(x - 8 * s, hy - 14 * s);
    ctx.quadraticCurveTo(x - 20 * s, hy - 30 * s, x - 14 * s, hy - 40 * s); ctx.stroke();
  } else if (hat === 'veil') {
    ellipse(ctx, x, hy - 8 * s, 19 * s, 6 * s, '#e8c85a');
    ctx.fillStyle = 'rgba(246,231,200,0.5)';
    ctx.fillRect(x - 12 * s, hy - 8 * s, 24 * s, 20 * s);
  }
  if (name) {
    text(ctx, name, x, y - 96 * s, { size: 15, align: 'center', weight: 700, color: '#fff6e0' });
  }
  if (marker) {
    const my = y - 118 * s + Math.sin(time * 3.2) * 5;
    circle(ctx, x, my, 13, marker === '!' ? '#f2b544' : '#2e8f86');
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x, my, 13, 0, TAU); ctx.stroke();
    text(ctx, marker, x, my + 6, { size: 17, align: 'center', weight: 900, color: '#2b2135', shadow: false });
  }
}
function drawCart(ctx, v, time, night, driver) {
  const { x, y } = v;
  const face = Math.cos(v.angle) >= 0 ? 1 : -1;
  const speed = Math.hypot(v.vx, v.vy);
  shadowBlob(ctx, x + 12, y + 10, 86, 20, 0.28);
  ctx.save(); ctx.translate(x, y); ctx.scale(face, 1);
  const bounce = Math.min(1, speed / 300) * Math.abs(Math.sin(time * 9)) * 3;
  ctx.translate(0, -bounce);
  // Horse
  const hx = 78, hy = -34;
  const gallop = speed > 30 ? Math.sin(time * (4 + speed * 0.03)) : 0;
  ctx.strokeStyle = '#7a5238'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  for (const [lx, ph] of [[hx - 26, 0], [hx - 14, Math.PI], [hx + 24, Math.PI], [hx + 34, 0]]) {
    ctx.beginPath(); ctx.moveTo(lx, hy + 16);
    ctx.lineTo(lx + gallop * 16 * Math.cos(ph), hy + 52); ctx.stroke();
  }
  const bodyGrad = ctx.createLinearGradient(hx, hy - 24, hx, hy + 22);
  bodyGrad.addColorStop(0, '#a87850'); bodyGrad.addColorStop(1, '#7a5238');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath(); ctx.ellipse(hx, hy, 46, 23, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(74,48,32,0.5)'; ctx.lineWidth = 2.5; ctx.stroke();
  // Neck, head, mane, tail
  ctx.strokeStyle = '#8a623f'; ctx.lineWidth = 19;
  ctx.beginPath(); ctx.moveTo(hx + 36, hy - 8); ctx.quadraticCurveTo(hx + 58, hy - 30, hx + 66, hy - 40); ctx.stroke();
  ctx.fillStyle = '#9a6f47';
  ctx.beginPath(); ctx.ellipse(hx + 76, hy - 38, 21, 11, 0.5, 0, TAU); ctx.fill();
  ctx.fillStyle = '#5d4230';
  ctx.beginPath(); ctx.moveTo(hx + 52, hy - 58); ctx.lineTo(hx + 60, hy - 74); ctx.lineTo(hx + 66, hy - 56); ctx.closePath(); ctx.fill();
  circle(ctx, hx + 70, hy - 44, 3, '#2b2135');
  ctx.strokeStyle = '#4a3428'; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(hx + 34, hy - 26);
  ctx.quadraticCurveTo(hx + 48, hy - 48, hx + 58, hy - 60); ctx.stroke();
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(hx - 44, hy - 8);
  ctx.quadraticCurveTo(hx - 62, hy + 16 + gallop * 6, hx - 56, hy + 42); ctx.stroke();
  // Saddle blanket + harness shafts to the cart
  ctx.fillStyle = '#c65b4e'; roundRect(ctx, hx - 18, hy - 26, 38, 22, 6); ctx.fill();
  ctx.fillStyle = '#f2b544'; ctx.fillRect(hx - 18, hy - 10, 38, 5);
  ctx.strokeStyle = '#6b5138'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(hx - 30, hy + 8); ctx.lineTo(18, -18); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(hx - 30, hy + 18); ctx.lineTo(18, -2); ctx.stroke();
  // Cart bed, rails, cargo, canopy
  ctx.fillStyle = '#8a6d4a'; roundRect(ctx, -78, -44, 104, 40, 7); ctx.fill();
  ctx.strokeStyle = '#6b5138'; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = 'rgba(107,81,56,0.8)'; ctx.lineWidth = 2.5;
  for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-78, -44 + i * 8); ctx.lineTo(26, -44 + i * 8); ctx.stroke(); }
  circle(ctx, -52, -52, 17, '#d9b85c'); circle(ctx, -24, -56, 19, '#c8a84e'); circle(ctx, 0, -50, 15, '#e8c85a');
  ctx.fillStyle = '#b5658a'; roundRect(ctx, -70, -66, 30, 20, 6); ctx.fill();
  ctx.strokeStyle = '#6b5138'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(-72, -44); ctx.lineTo(-72, -92); ctx.moveTo(20, -44); ctx.lineTo(20, -92); ctx.stroke();
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#f6e7c8' : '#2e8f86';
    ctx.beginPath();
    ctx.moveTo(-82 + i * 18.6, -88); ctx.lineTo(-82 + (i + 1) * 18.6, -88);
    ctx.lineTo(-76 + (i + 1) * 18.6, -110); ctx.lineTo(-76 + i * 18.6, -110);
    ctx.closePath(); ctx.fill();
  }
  // Wheels with spokes, turning with travel
  for (const wx of [-52, 6]) {
    ctx.save(); ctx.translate(wx, 2); ctx.rotate(v.wheel || 0);
    ctx.strokeStyle = '#5d4230'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(0, 0, 21, 0, TAU); ctx.stroke();
    ctx.lineWidth = 3.5;
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 20, Math.sin(a) * 20); ctx.stroke();
    }
    circle(ctx, 0, 0, 5.5, '#f2b544');
    ctx.restore();
  }
  // Lantern on the cart corner
  if (night > 0.1) {
    const g = ctx.createRadialGradient(28, -58, 2, 28, -58, 110);
    g.addColorStop(0, `rgba(255,217,122,${0.5 * night})`); g.addColorStop(1, 'rgba(255,217,122,0)');
    ctx.fillStyle = g; circle(ctx, 28, -58, 110, g);
  }
  ctx.fillStyle = '#3a2d3a'; roundRect(ctx, 21, -68, 14, 19, 4); ctx.fill();
  ctx.fillStyle = '#ffd97a'; roundRect(ctx, 24, -65, 8, 13, 3); ctx.fill();
  ctx.restore();
  if (driver) drawPerson(ctx, x - 6 * face, y - 34, { color: '#2e8f86', hat: 'hood', face, lantern: true, night, time, scale: 0.92 });
}
function drawBoat(ctx, v, time, night, driver) {
  const { x, y } = v;
  const face = Math.cos(v.angle) >= 0 ? 1 : -1;
  const bob = Math.sin(time * 1.8 + x * 0.01) * 3;
  const speed = Math.hypot(v.vx, v.vy);
  ctx.strokeStyle = 'rgba(240,252,252,0.55)'; ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(x - face * (30 + i * 26), y + 16 + i * 5, 34 + i * 16 + speed * 0.08, 8 + i * 3, 0, 0, TAU);
    ctx.globalAlpha = 0.5 - i * 0.13; ctx.stroke(); ctx.globalAlpha = 1;
  }
  shadowBlob(ctx, x + 8, y + 18, 78, 16, 0.22);
  ctx.save(); ctx.translate(x, y + bob); ctx.scale(face, 1);
  ctx.rotate(Math.sin(time * 1.4) * 0.02 + clamp(speed / 900, 0, 0.05));
  // Hull
  const hull = ctx.createLinearGradient(0, -30, 0, 24);
  hull.addColorStop(0, '#a87850'); hull.addColorStop(1, '#6b4632');
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(-84, -22); ctx.quadraticCurveTo(-70, 18, -30, 24);
  ctx.lineTo(52, 24); ctx.quadraticCurveTo(88, 10, 96, -30);
  ctx.quadraticCurveTo(40, -12, -84, -22);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(74,48,32,0.6)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#2e8f86'; ctx.fillRect(-80, -24, 168, 8);
  ctx.fillStyle = '#c65b4e'; ctx.fillRect(-80, -15, 168, 4);
  // Name board: the Moth
  text(ctx, 'MOTH', 6, 12, { size: 15, align: 'center', weight: 900, color: '#f6e7c8' });
  // Mast and great cream sail, belly full of wind
  ctx.strokeStyle = '#6b5138'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(4, -18); ctx.lineTo(4, -158); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(4, -26); ctx.lineTo(72, -20); ctx.stroke();
  const belly = 26 + Math.min(30, speed * 0.09) + Math.sin(time * 2.2) * 4;
  const sailGrad = ctx.createLinearGradient(0, -158, 80, -20);
  sailGrad.addColorStop(0, '#fff6e0'); sailGrad.addColorStop(1, '#e8d3a8');
  ctx.fillStyle = sailGrad;
  ctx.beginPath();
  ctx.moveTo(8, -154);
  ctx.quadraticCurveTo(8 + belly + 34, -92, 70, -24);
  ctx.quadraticCurveTo(34, -34, 8, -30);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(160,128,84,0.7)'; ctx.lineWidth = 2.5; ctx.stroke();
  // Lantern emblem painted on the sail
  circle(ctx, 34, -92, 17, 'rgba(242,181,68,0.9)');
  ctx.fillStyle = '#8a5a28'; roundRect(ctx, 27, -104, 14, 24, 5); ctx.fill();
  ctx.fillStyle = '#fff6e0'; roundRect(ctx, 30.5, -100, 7, 16, 3); ctx.fill();
  // Jib
  ctx.fillStyle = 'rgba(246,231,200,0.92)';
  ctx.beginPath();
  ctx.moveTo(0, -150); ctx.quadraticCurveTo(-38, -88, -72, -26); ctx.quadraticCurveTo(-30, -36, 0, -34);
  ctx.closePath(); ctx.fill();
  // Pennant
  ctx.fillStyle = '#d96a7b';
  ctx.beginPath();
  ctx.moveTo(4, -158); ctx.lineTo(38 + Math.sin(time * 6) * 5, -150); ctx.lineTo(4, -142);
  ctx.closePath(); ctx.fill();
  // Crates, rope coil, stern lantern
  ctx.fillStyle = '#a8845c'; ctx.fillRect(-66, -40, 26, 20); ctx.fillRect(-44, -36, 20, 16);
  ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(48, -24, 13, 6, 0, 0, TAU); ctx.stroke();
  if (night > 0.1) {
    const g = ctx.createRadialGradient(-84, -46, 2, -84, -46, 100);
    g.addColorStop(0, `rgba(255,217,122,${0.5 * night})`); g.addColorStop(1, 'rgba(255,217,122,0)');
    ctx.fillStyle = g; circle(ctx, -84, -46, 100, g);
  }
  ctx.fillStyle = '#3a2d3a'; roundRect(ctx, -91, -56, 14, 19, 4); ctx.fill();
  ctx.fillStyle = '#ffd97a'; roundRect(ctx, -88, -53, 8, 13, 3); ctx.fill();
  ctx.restore();
  if (driver) drawPerson(ctx, x - 26 * face, y - 16 + bob, { color: '#2e8f86', hat: 'hood', face, lantern: true, night, time, scale: 0.92 });
}
function drawGlider(ctx, v, time, night, driver) {
  const { x, y } = v;
  const z = v.z || 0;
  const face = Math.cos(v.angle) >= 0 ? 1 : -1;
  shadowBlob(ctx, x + z * 0.35, y + 26 + z * 0.2, 74 - z * 0.12, 15, clamp(0.3 - z * 0.0006, 0.08, 0.3));
  const gy = y - z;
  ctx.save(); ctx.translate(x, gy + Math.sin(time * 2.4) * 3); ctx.scale(face, 1);
  ctx.rotate(clamp(v.bank || 0, -0.35, 0.35) * face);
  // Great canvas wing, striped like a festival kite
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = ['#d96a7b', '#f2b544', '#2e8f86', '#f6e7c8', '#2e8f86', '#f2b544', '#d96a7b'][i];
    ctx.beginPath();
    const x0 = -105 + i * 30, x1 = x0 + 30;
    ctx.moveTo(x0, -6 + Math.abs(i - 3) * 7);
    ctx.quadraticCurveTo((x0 + x1) / 2, -34 + Math.abs(i - 3) * 4, x1, -6 + Math.abs(i - 3) * 7);
    ctx.quadraticCurveTo((x0 + x1) / 2, 8, x0, -6 + Math.abs(i - 3) * 7);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(90,64,40,0.75)'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(-108, 8); ctx.quadraticCurveTo(0, -40, 108, 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-108, 8); ctx.lineTo(0, 34); ctx.lineTo(108, 8); ctx.stroke();
  ctx.lineWidth = 2;
  for (const dx of [-70, -35, 35, 70]) { ctx.beginPath(); ctx.moveTo(dx, -2); ctx.lineTo(0, 34); ctx.stroke(); }
  // Streamers
  for (const dx of [-104, 104]) {
    ctx.strokeStyle = '#f2b544'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(dx, 8);
    ctx.quadraticCurveTo(dx - 18, 26 + Math.sin(time * 7 + dx) * 6, dx - 34, 20 + Math.cos(time * 6 + dx) * 8);
    ctx.stroke();
  }
  ctx.restore();
  if (driver) drawPerson(ctx, x, gy + 66, { color: '#2e8f86', hat: 'hood', face, lantern: true, night, time, scale: 0.95 });
  else if (z < 4) { // parked glider rests on trestles
    ctx.strokeStyle = '#6b5138'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x - 40, y + 26); ctx.lineTo(x, y - 6); ctx.lineTo(x + 40, y + 26); ctx.stroke();
  }
}
function drawWisp(ctx, w, time) {
  const bob = Math.sin(time * 2.6 + w.phase) * 9;
  const x = w.x, y = w.y - 44 + bob;
  const hurt = w.hurt > 0;
  const g = ctx.createRadialGradient(x, y, 2, x, y, 52);
  g.addColorStop(0, hurt ? 'rgba(255,150,120,0.75)' : 'rgba(120,90,180,0.65)');
  g.addColorStop(1, 'rgba(90,60,150,0)');
  ctx.fillStyle = g; circle(ctx, x, y, 52, g);
  shadowBlob(ctx, w.x, w.y + 6, 20, 7, 0.25);
  // Thorn body: a knot of dusk with spikes
  ctx.fillStyle = hurt ? '#8a4a5a' : '#3a2d52';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + time * 0.7 + w.phase;
    const r = i % 2 ? 15 : 27;
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.88;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath(); ctx.fill();
  circle(ctx, x, y, 16, hurt ? '#a85a6a' : '#4a3a6e');
  // Eyes
  const look = Math.sin(time * 1.3 + w.phase) * 3;
  circle(ctx, x - 6 + look, y - 3, 3.4, '#ffd97a');
  circle(ctx, x + 6 + look, y - 3, 3.4, '#ffd97a');
  ctx.strokeStyle = '#ffd97a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y + 7, 5, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  if (w.hp < 3) bar(ctx, x - 20, y - 40, 40, 6, w.hp / 3, '#d96a7b');
}
function drawShrine(ctx, shrine, lit, time, night) {
  const { x, y } = shrine;
  shadowBlob(ctx, x + 8, y + 6, 34, 11, 0.26);
  ctx.fillStyle = '#8d8a96';
  ctx.beginPath(); ctx.moveTo(x - 24, y); ctx.lineTo(x - 15, y - 58); ctx.lineTo(x + 15, y - 58); ctx.lineTo(x + 24, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a8a4b2'; ctx.fillRect(x - 19, y - 66, 38, 10);
  ctx.beginPath(); ctx.moveTo(x - 24, y - 66); ctx.lineTo(x, y - 92); ctx.lineTo(x + 24, y - 66); ctx.closePath();
  ctx.fillStyle = '#6f6a7d'; ctx.fill();
  if (lit) {
    const g = ctx.createRadialGradient(x, y - 40, 2, x, y - 40, 130);
    g.addColorStop(0, `rgba(255,217,122,${0.4 + night * 0.45})`); g.addColorStop(1, 'rgba(255,217,122,0)');
    ctx.fillStyle = g; circle(ctx, x, y - 40, 130, g);
  }
  ctx.fillStyle = '#3a2d3a'; roundRect(ctx, x - 11, y - 54, 22, 28, 5); ctx.fill();
  const flick = 0.85 + Math.sin(time * 9 + x) * 0.15;
  ctx.fillStyle = lit ? `rgba(255,${Math.floor(210 * flick)},115,1)` : '#7d7468';
  roundRect(ctx, x - 7, y - 50, 14, 20, 4); ctx.fill();
  // Offering flowers
  for (let i = 0; i < 5; i++) circle(ctx, x - 20 + i * 10, y + 4, 3.5, ['#d96a7b', '#f2b544', '#ffffff'][i % 3]);
}

// Landmarks: each type gets its own silhouette so the map reads at a glance.
function drawLandmark(ctx, l, time, night, discovered) {
  const { x, y } = l;
  ctx.save();
  switch (l.type) {
    case 'lighthouse': {
      shadowBlob(ctx, x + 20, y + 12, 60, 18, 0.28);
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i % 2 ? '#c65b4e' : '#f6e7c8';
        const w0 = 54 - i * 6, w1 = 48 - i * 6, y0 = y - i * 52, y1 = y - (i + 1) * 52;
        ctx.beginPath();
        ctx.moveTo(x - w0 / 2, y0); ctx.lineTo(x - w1 / 2, y1); ctx.lineTo(x + w1 / 2, y1); ctx.lineTo(x + w0 / 2, y0);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#3a2d3a'; ctx.fillRect(x - 30, y - 278, 60, 12);
      const beamA = time * 0.35;
      if (night > 0.08) {
        for (const dir of [0, Math.PI]) {
          const a = beamA + dir;
          const grad = ctx.createLinearGradient(x, y - 292, x + Math.cos(a) * 560, y - 292 + Math.sin(a) * 150);
          grad.addColorStop(0, `rgba(255,233,150,${0.4 * night})`); grad.addColorStop(1, 'rgba(255,233,150,0)');
          ctx.fillStyle = grad;
          ctx.beginPath(); ctx.moveTo(x, y - 292);
          ctx.lineTo(x + Math.cos(a - 0.09) * 560, y - 292 + Math.sin(a - 0.09) * 560);
          ctx.lineTo(x + Math.cos(a + 0.09) * 560, y - 292 + Math.sin(a + 0.09) * 560);
          ctx.closePath(); ctx.fill();
        }
      }
      circle(ctx, x, y - 292, 17, '#ffd97a');
      ctx.strokeStyle = '#3a2d3a'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y - 292, 17, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#c65b4e';
      ctx.beginPath(); ctx.moveTo(x - 26, y - 306); ctx.lineTo(x, y - 344); ctx.lineTo(x + 26, y - 306); ctx.closePath(); ctx.fill();
      break;
    }
    case 'clocktower': {
      shadowBlob(ctx, x + 18, y + 12, 56, 17, 0.28);
      ctx.fillStyle = '#e8d3ae'; ctx.fillRect(x - 34, y - 230, 68, 230);
      ctx.strokeStyle = 'rgba(107,70,50,0.5)'; ctx.lineWidth = 3; ctx.strokeRect(x - 34, y - 230, 68, 230);
      ctx.fillStyle = '#c9b088';
      for (let i = 0; i < 6; i++) ctx.fillRect(x - 34, y - 40 - i * 34, 68, 5);
      circle(ctx, x, y - 186, 27, '#fff6e0');
      ctx.strokeStyle = '#6b4632'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y - 186, 27, 0, TAU); ctx.stroke();
      const ha = ((time / 60) % 12) / 12 * TAU - Math.PI / 2;
      const ma = ((time / 5) % 60) / 60 * TAU - Math.PI / 2;
      ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x, y - 186); ctx.lineTo(x + Math.cos(ha) * 15, y - 186 + Math.sin(ha) * 15); ctx.stroke();
      ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y - 186); ctx.lineTo(x + Math.cos(ma) * 22, y - 186 + Math.sin(ma) * 22); ctx.stroke();
      ctx.fillStyle = '#2e8f86';
      ctx.beginPath(); ctx.moveTo(x - 46, y - 230); ctx.lineTo(x, y - 306); ctx.lineTo(x + 46, y - 230); ctx.closePath(); ctx.fill();
      circle(ctx, x, y - 312, 7, PALETTE.gold);
      ctx.fillStyle = '#ffd97a'; roundRect(ctx, x - 9, y - 130, 18, 26, 8); ctx.fill();
      ctx.fillStyle = '#6b4632'; roundRect(ctx, x - 13, y - 52, 26, 52, 10); ctx.fill();
      break;
    }
    case 'windmill': {
      shadowBlob(ctx, x + 24, y + 12, 66, 18, 0.28);
      ctx.fillStyle = '#f0dcb4';
      ctx.beginPath(); ctx.moveTo(x - 46, y); ctx.lineTo(x - 28, y - 190); ctx.lineTo(x + 28, y - 190); ctx.lineTo(x + 46, y); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(107,70,50,0.5)'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#8a6d3b';
      ctx.beginPath(); ctx.moveTo(x - 38, y - 188); ctx.lineTo(x, y - 248); ctx.lineTo(x + 38, y - 188); ctx.closePath(); ctx.fill();
      const a0 = time * 0.55;
      for (let i = 0; i < 4; i++) {
        const a = a0 + i * Math.PI / 2;
        ctx.save(); ctx.translate(x, y - 196); ctx.rotate(a);
        ctx.fillStyle = 'rgba(246,231,200,0.94)';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(118, -15); ctx.lineTo(126, 12); ctx.lineTo(8, 9); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 3; ctx.stroke();
        ctx.restore();
      }
      circle(ctx, x, y - 196, 11, '#6b4632');
      ctx.fillStyle = '#ffd97a'; roundRect(ctx, x - 10, y - 118, 20, 26, 5); ctx.fill();
      ctx.fillStyle = '#6b4632'; roundRect(ctx, x - 14, y - 56, 28, 56, 10); ctx.fill();
      break;
    }
    case 'great-tree': {
      shadowBlob(ctx, x + 30, y + 16, 120, 30, 0.3);
      ctx.fillStyle = '#5d4230';
      ctx.beginPath();
      ctx.moveTo(x - 34, y); ctx.quadraticCurveTo(x - 22, y - 130, x - 44, y - 190);
      ctx.lineTo(x - 12, y - 150); ctx.lineTo(x, y - 220); ctx.lineTo(x + 14, y - 150);
      ctx.lineTo(x + 46, y - 196); ctx.quadraticCurveTo(x + 24, y - 120, x + 36, y);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(60,40,26,0.6)'; ctx.lineWidth = 4;
      for (const dx of [-18, -6, 8, 20]) { ctx.beginPath(); ctx.moveTo(x + dx, y - 6); ctx.quadraticCurveTo(x + dx * 0.7, y - 80, x + dx * 0.5, y - 150); ctx.stroke(); }
      // A door and tiny windows in the trunk: someone lives here.
      ctx.fillStyle = '#ffd97a'; roundRect(ctx, x - 13, y - 58, 26, 58, 12); ctx.fill();
      ctx.strokeStyle = '#5d4230'; ctx.lineWidth = 3; ctx.stroke();
      circle(ctx, x - 20, y - 108, 9, '#ffd97a'); circle(ctx, x + 22, y - 128, 8, '#ffd97a');
      const sway = Math.sin(time * 0.7) * 4;
      const blobs = [[0, -268, 104], [-92, -216, 76], [92, -220, 80], [-46, -312, 72], [52, -316, 68], [0, -348, 62]];
      for (const [dx, dy, r] of blobs) circle(ctx, x + dx + sway, y + dy, r, mixHex('#3c663d', '#5f9a4e', hash2(dx, dy)));
      for (const [dx, dy, r] of blobs) circle(ctx, x + dx - 18 + sway, y + dy - 22, r * 0.55, 'rgba(190,230,160,0.4)');
      for (let i = 0; i < 26; i++) {
        const a = hash2(i, 4) * TAU, rr = 60 + hash2(4, i) * 130;
        circle(ctx, x + Math.cos(a) * rr + sway, y - 268 + Math.sin(a) * rr * 0.62, 5, i % 3 ? '#d96a7b' : '#ffd97a');
      }
      // Rope swing
      ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 3.5;
      const swingA = Math.sin(time * 1.1) * 0.22;
      const sx = x + 118 + Math.sin(swingA) * 84, sy = y - 196 + Math.cos(swingA) * 84;
      ctx.beginPath(); ctx.moveTo(x + 118, y - 196); ctx.lineTo(sx, sy); ctx.stroke();
      ctx.fillStyle = '#8a6d4a'; ctx.fillRect(sx - 17, sy, 34, 7);
      break;
    }
    case 'waterfall': {
      ctx.fillStyle = '#8d8a96';
      ctx.beginPath();
      ctx.moveTo(x - 150, y + 60); ctx.lineTo(x - 110, y - 190); ctx.lineTo(x - 30, y - 250);
      ctx.lineTo(x + 70, y - 235); ctx.lineTo(x + 140, y - 120); ctx.lineTo(x + 160, y + 60);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#a8a4b2';
      ctx.beginPath(); ctx.moveTo(x - 110, y - 190); ctx.lineTo(x - 30, y - 250); ctx.lineTo(x + 20, y - 160); ctx.lineTo(x - 60, y - 90); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#4e7d4a';
      for (let i = 0; i < 7; i++) circle(ctx, x - 120 + i * 40, y - 228 + Math.sin(i * 2.1) * 16, 26, '#4e7d4a');
      // The falling silver thread, animated streaks
      const grad = ctx.createLinearGradient(x, y - 230, x, y + 70);
      grad.addColorStop(0, 'rgba(200,240,248,0.95)'); grad.addColorStop(1, 'rgba(140,210,228,0.85)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x - 34, y - 228); ctx.quadraticCurveTo(x - 20, y - 60, x - 44, y + 66);
      ctx.lineTo(x + 44, y + 66); ctx.quadraticCurveTo(x + 22, y - 60, x + 34, y - 228);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3.5;
      for (let i = 0; i < 7; i++) {
        const lx = x - 28 + i * 9.5;
        const off = (time * 260 + i * 47) % 290;
        ctx.beginPath(); ctx.moveTo(lx, y - 226 + off); ctx.lineTo(lx + 3, y - 196 + off); ctx.stroke();
      }
      for (let i = 0; i < 10; i++) {
        const ph = (time * 0.7 + hash2(i, 8)) % 1;
        circle(ctx, x + (hash2(8, i) - 0.5) * 130, y + 62 - ph * 44, 8 + ph * 22, `rgba(240,252,252,${0.4 * (1 - ph)})`);
      }
      // Rainbow in the spray
      ctx.globalAlpha = 0.4; ctx.lineWidth = 9;
      ['#d96a7b', '#f2b544', '#a8b95e', '#4a9db0'].forEach((c, i) => {
        ctx.strokeStyle = c;
        ctx.beginPath(); ctx.arc(x + 66, y + 60, 74 - i * 10, Math.PI * 1.05, Math.PI * 1.72); ctx.stroke();
      });
      ctx.globalAlpha = 1;
      break;
    }
    case 'castle': {
      shadowBlob(ctx, x + 26, y + 14, 130, 26, 0.3);
      ctx.fillStyle = '#9a94a4';
      ctx.fillRect(x - 118, y - 168, 236, 168);
      ctx.fillStyle = '#8d8798'; ctx.fillRect(x - 118, y - 60, 236, 60);
      // Broken battlements
      ctx.fillStyle = '#a8a2b2';
      for (let i = 0; i < 9; i++) if (i !== 3 && i !== 6) ctx.fillRect(x - 118 + i * 27, y - 192, 18, 26);
      // Towers, one roofless
      ctx.fillStyle = '#9a94a4'; ctx.fillRect(x - 152, y - 238, 58, 238); ctx.fillRect(x + 94, y - 208, 58, 208);
      ctx.fillStyle = '#5b3a6e';
      ctx.beginPath(); ctx.moveTo(x - 162, y - 238); ctx.lineTo(x - 123, y - 322); ctx.lineTo(x - 84, y - 238); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#a8a2b2';
      for (let i = 0; i < 3; i++) ctx.fillRect(x + 94 + i * 20, y - 230, 13, 24);
      // Ivy and swallows
      for (let i = 0; i < 30; i++) {
        const ix = x - 110 + hash2(i, 2) * 220, iy = y - hash2(2, i) * 150;
        circle(ctx, ix, iy, 9 + hash2(i, i) * 12, 'rgba(78,125,74,0.75)');
      }
      ctx.strokeStyle = '#2b2135'; ctx.lineWidth = 2.6;
      for (let i = 0; i < 6; i++) {
        const a = time * 0.9 + i * 1.13;
        const bx = x + Math.cos(a) * (120 + i * 16), by = y - 260 + Math.sin(a * 1.7) * 34;
        const flap = Math.sin(time * 14 + i) * 6;
        ctx.beginPath();
        ctx.moveTo(bx - 11, by - flap); ctx.quadraticCurveTo(bx, by + 4, bx + 11, by - flap);
        ctx.stroke();
      }
      ctx.fillStyle = '#3a2d3a'; roundRect(ctx, x - 24, y - 86, 48, 86, 22); ctx.fill();
      ctx.fillStyle = '#ffd97a';
      roundRect(ctx, x - 132, y - 190, 16, 26, 7); ctx.fill();
      roundRect(ctx, x + 114, y - 160, 16, 26, 7); ctx.fill();
      // Banner still flying
      ctx.strokeStyle = '#5d4230'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x - 123, y - 322); ctx.lineTo(x - 123, y - 366); ctx.stroke();
      ctx.fillStyle = '#d96a7b';
      ctx.beginPath(); ctx.moveTo(x - 123, y - 366);
      ctx.quadraticCurveTo(x - 92, y - 360 + Math.sin(time * 5) * 4, x - 84, y - 348);
      ctx.quadraticCurveTo(x - 104, y - 344, x - 123, y - 348); ctx.closePath(); ctx.fill();
      break;
    }
    case 'observatory': {
      shadowBlob(ctx, x + 22, y + 12, 84, 20, 0.3);
      ctx.fillStyle = '#e8ddc8'; ctx.fillRect(x - 62, y - 120, 124, 120);
      ctx.strokeStyle = 'rgba(107,70,50,0.5)'; ctx.lineWidth = 3; ctx.strokeRect(x - 62, y - 120, 124, 120);
      // Brass dome with an open slit
      const dome = ctx.createLinearGradient(x - 70, y - 210, x + 70, y - 120);
      dome.addColorStop(0, '#c9a86a'); dome.addColorStop(0.5, '#a8845c'); dome.addColorStop(1, '#7d6238');
      ctx.fillStyle = dome;
      ctx.beginPath(); ctx.arc(x, y - 120, 72, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2b2135';
      ctx.beginPath(); ctx.moveTo(x + 6, y - 192); ctx.lineTo(x + 30, y - 192); ctx.lineTo(x + 40, y - 120); ctx.lineTo(x + 12, y - 120); ctx.closePath(); ctx.fill();
      // Telescope poking out
      ctx.save(); ctx.translate(x + 22, y - 168); ctx.rotate(-0.62);
      ctx.fillStyle = '#5b6ea8'; roundRect(ctx, -8, -66, 17, 84, 7); ctx.fill();
      ctx.fillStyle = '#c9a86a'; ctx.fillRect(-10, -72, 21, 12); ctx.fillRect(-10, 8, 21, 9);
      ctx.restore();
      if (night > 0.4) for (let i = 0; i < 14; i++) {
        const sx2 = x - 150 + hash2(i, 6) * 300, sy2 = y - 330 + hash2(6, i) * 130;
        const tw = 0.5 + Math.sin(time * 3 + i * 2) * 0.5;
        circle(ctx, sx2, sy2, 2.4, `rgba(255,246,224,${tw})`);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.ellipse(x - 34, y - 176, 34, 13, -0.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd97a'; roundRect(ctx, x - 40, y - 84, 20, 28, 5); ctx.fill();
      roundRect(ctx, x + 22, y - 84, 20, 28, 5); ctx.fill();
      ctx.fillStyle = '#6b4632'; roundRect(ctx, x - 14, y - 58, 28, 58, 10); ctx.fill();
      break;
    }
    case 'shrine': {
      // The First Lantern: a great flame in a stone lantern house.
      shadowBlob(ctx, x + 20, y + 12, 84, 20, 0.3);
      ctx.fillStyle = '#8d8a96';
      ctx.beginPath(); ctx.moveTo(x - 58, y); ctx.lineTo(x - 40, y - 96); ctx.lineTo(x + 40, y - 96); ctx.lineTo(x + 58, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#6f6a7d';
      ctx.beginPath(); ctx.moveTo(x - 74, y - 96); ctx.quadraticCurveTo(x, y - 176, x + 74, y - 96);
      ctx.quadraticCurveTo(x, y - 122, x - 74, y - 96); ctx.fill();
      circle(ctx, x, y - 168, 9, PALETTE.gold);
      const g = ctx.createRadialGradient(x, y - 62, 4, x, y - 62, 230);
      g.addColorStop(0, `rgba(255,205,110,${0.55 + night * 0.4})`); g.addColorStop(1, 'rgba(255,160,70,0)');
      ctx.fillStyle = g; circle(ctx, x, y - 62, 230, g);
      ctx.fillStyle = '#3a2d3a'; roundRect(ctx, x - 30, y - 96, 60, 66, 10); ctx.fill();
      const fl = Math.sin(time * 7) * 4;
      const flame = ctx.createRadialGradient(x, y - 58, 2, x, y - 58, 30);
      flame.addColorStop(0, '#fff6e0'); flame.addColorStop(0.45, '#ffd97a'); flame.addColorStop(1, '#ff8a3d');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(x - 17, y - 36);
      ctx.quadraticCurveTo(x - 20, y - 74, x + fl, y - 96);
      ctx.quadraticCurveTo(x + 20, y - 74, x + 17, y - 36);
      ctx.quadraticCurveTo(x, y - 28, x - 17, y - 36);
      ctx.fill();
      for (let i = 0; i < 12; i++) {
        const ph = (time * 0.32 + hash2(i, 3)) % 1;
        circle(ctx, x + Math.sin(ph * 12 + i) * 34, y - 70 - ph * 150, 3.4 * (1 - ph) + 1,
          `rgba(255,190,100,${0.8 * (1 - ph)})`);
      }
      break;
    }
    case 'mesa': {
      ctx.fillStyle = '#c47a4d';
      ctx.beginPath();
      ctx.moveTo(x - 190, y + 40); ctx.lineTo(x - 150, y - 120); ctx.lineTo(x + 150, y - 120); ctx.lineTo(x + 196, y + 40);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#d98f57'; ctx.fillRect(x - 150, y - 132, 300, 16);
      ctx.fillStyle = 'rgba(150,84,52,0.65)';
      for (let i = 0; i < 4; i++) ctx.fillRect(x - 168 + i * 8, y - 92 + i * 34, 336 - i * 16, 9);
      // Race flags on the table top
      for (let i = 0; i < 5; i++) {
        const fx = x - 120 + i * 60;
        ctx.strokeStyle = '#6b5138'; ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.moveTo(fx, y - 132); ctx.lineTo(fx, y - 172); ctx.stroke();
        ctx.fillStyle = ['#d96a7b', '#f2b544', '#2e8f86', '#f6e7c8', '#b5658a'][i];
        ctx.beginPath(); ctx.moveTo(fx, y - 172);
        ctx.quadraticCurveTo(fx + 22, y - 168 + Math.sin(time * 6 + i) * 3, fx + 30, y - 158);
        ctx.lineTo(fx, y - 154); ctx.closePath(); ctx.fill();
      }
      break;
    }
    case 'sunken': {
      ctx.strokeStyle = 'rgba(240,252,252,0.7)'; ctx.lineWidth = 3.5;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.ellipse(x, y + 16, 66 + i * 30 + Math.sin(time * 1.6 + i) * 6, 15 + i * 6, 0, 0, TAU);
        ctx.globalAlpha = 0.6 - i * 0.16; ctx.stroke(); ctx.globalAlpha = 1;
      }
      ctx.save(); ctx.rotate(0.045);
      ctx.fillStyle = '#8d94a0'; ctx.fillRect(x - 34, y - 118, 68, 134);
      ctx.fillStyle = '#6d9a72';
      for (let i = 0; i < 16; i++) circle(ctx, x - 30 + hash2(i, 1) * 60, y - 110 + hash2(1, i) * 110, 8, 'rgba(109,154,114,0.8)');
      ctx.fillStyle = '#4a6d7a';
      ctx.beginPath(); ctx.moveTo(x - 44, y - 118); ctx.lineTo(x, y - 186); ctx.lineTo(x + 44, y - 118); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2b2135'; roundRect(ctx, x - 17, y - 112, 34, 48, 15); ctx.fill();
      ctx.fillStyle = '#c9a86a';
      ctx.beginPath(); ctx.arc(x, y - 84, 15, Math.PI, 0); ctx.lineTo(x + 18, y - 66); ctx.lineTo(x - 18, y - 66); ctx.closePath(); ctx.fill();
      ctx.restore();
      break;
    }
    case 'stones': {
      shadowBlob(ctx, x, y + 14, 130, 22, 0.25);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + 0.4;
        const sx2 = x + Math.cos(a) * 104, sy2 = y + Math.sin(a) * 44;
        const hgt = 74 + hash2(i, 7) * 44;
        ctx.fillStyle = '#8d8a96';
        ctx.beginPath();
        ctx.moveTo(sx2 - 17, sy2); ctx.lineTo(sx2 - 13, sy2 - hgt);
        ctx.quadraticCurveTo(sx2, sy2 - hgt - 14, sx2 + 13, sy2 - hgt);
        ctx.lineTo(sx2 + 17, sy2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.fillRect(sx2 - 13, sy2 - hgt, 9, hgt);
        if (night > 0.3) circle(ctx, sx2, sy2 - hgt * 0.55, 4, `rgba(255,217,122,${night})`);
      }
      circle(ctx, x, y - 6, 13, '#a8a4b2');
      break;
    }
    case 'arch': {
      ctx.fillStyle = '#e8e2d2';
      ctx.beginPath();
      ctx.moveTo(x - 130, y + 40); ctx.lineTo(x - 96, y - 170);
      ctx.quadraticCurveTo(x, y - 238, x + 96, y - 170);
      ctx.lineTo(x + 130, y + 40); ctx.lineTo(x + 62, y + 40);
      ctx.quadraticCurveTo(x + 52, y - 110, x, y - 138);
      ctx.quadraticCurveTo(x - 52, y - 110, x - 62, y + 40);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(160,150,130,0.7)'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#86b06a';
      ctx.beginPath(); ctx.ellipse(x, y - 196, 96, 22, 0, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = '#2b2135'; ctx.lineWidth = 2.6;
      for (let i = 0; i < 5; i++) {
        const a = time * 0.7 + i * 1.35;
        const bx = x + Math.cos(a) * 130, by = y - 220 + Math.sin(a * 1.6) * 26;
        const flap = Math.sin(time * 12 + i * 2) * 6;
        ctx.beginPath(); ctx.moveTo(bx - 12, by - flap); ctx.quadraticCurveTo(bx, by + 4, bx + 12, by - flap); ctx.stroke();
      }
      break;
    }
    case 'mine': {
      ctx.fillStyle = '#a86a4a';
      ctx.beginPath();
      ctx.moveTo(x - 140, y + 30); ctx.lineTo(x - 70, y - 130); ctx.lineTo(x + 60, y - 150); ctx.lineTo(x + 140, y + 30);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2b1f24'; roundRect(ctx, x - 42, y - 104, 84, 108, 36); ctx.fill();
      ctx.strokeStyle = '#6b5138'; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(x - 52, y + 4); ctx.lineTo(x - 52, y - 104); ctx.lineTo(x + 52, y - 104); ctx.lineTo(x + 52, y + 4); ctx.stroke();
      ctx.fillStyle = '#ff8a3d';
      for (let i = 0; i < 8; i++) circle(ctx, x - 30 + hash2(i, 5) * 60, y - 90 + hash2(5, i) * 80, 3.4, `rgba(255,160,80,${0.5 + Math.sin(time * 3 + i) * 0.4})`);
      // Rails and a cart of ore
      ctx.strokeStyle = '#7d7468'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x - 16, y + 6); ctx.lineTo(x - 30, y + 74); ctx.moveTo(x + 16, y + 6); ctx.lineTo(x + 26, y + 74); ctx.stroke();
      ctx.fillStyle = '#6b5138'; roundRect(ctx, x - 30, y + 34, 62, 30, 5); ctx.fill();
      circle(ctx, x - 12, y + 36, 11, '#ff8a3d'); circle(ctx, x + 10, y + 33, 13, '#c47a4d');
      circle(ctx, x - 16, y + 70, 9, '#4a3a30'); circle(ctx, x + 18, y + 70, 9, '#4a3a30');
      break;
    }
    case 'chapel': {
      shadowBlob(ctx, x + 16, y + 10, 66, 17, 0.28);
      ctx.fillStyle = '#f0e6d2'; ctx.fillRect(x - 56, y - 104, 112, 104);
      ctx.fillStyle = '#7a4a3a';
      ctx.beginPath(); ctx.moveTo(x - 68, y - 104); ctx.lineTo(x, y - 168); ctx.lineTo(x + 68, y - 104); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath(); ctx.moveTo(x - 44, y - 128); ctx.lineTo(x, y - 170); ctx.lineTo(x + 44, y - 128);
      ctx.quadraticCurveTo(x, y - 112, x - 44, y - 128); ctx.fill();
      ctx.fillStyle = '#e8ddc8'; ctx.fillRect(x - 18, y - 216, 36, 66);
      ctx.fillStyle = '#7a4a3a';
      ctx.beginPath(); ctx.moveTo(x - 26, y - 216); ctx.lineTo(x, y - 268); ctx.lineTo(x + 26, y - 216); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2b2135'; roundRect(ctx, x - 12, y - 208, 24, 38, 11); ctx.fill();
      ctx.fillStyle = '#c9a86a';
      ctx.beginPath(); ctx.arc(x, y - 188, 10, Math.PI, 0); ctx.lineTo(x + 12, y - 176); ctx.lineTo(x - 12, y - 176); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd97a'; roundRect(ctx, x - 10, y - 76, 20, 36, 9); ctx.fill();
      break;
    }
    case 'market': case 'dock': case 'lodge': case 'stilts': case 'orchard': case 'cove': case 'bridge': case 'ferry': {
      // Town-heart landmarks: a festival pole / sign / jetty dressing.
      if (l.type === 'market' || l.type === 'stilts' || l.type === 'lodge') {
        ctx.strokeStyle = '#6b5138'; ctx.lineWidth = 6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 168); ctx.stroke();
        for (let sIdx = 0; sIdx < 6; sIdx++) {
          const a = (sIdx / 6) * TAU + time * 0.12;
          const ex = x + Math.cos(a) * 118, ey = y - 168 + Math.abs(Math.sin(a)) * 40 + 26;
          ctx.strokeStyle = 'rgba(246,231,200,0.8)'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(x, y - 168); ctx.quadraticCurveTo((x + ex) / 2, ey + 16, ex, ey); ctx.stroke();
          for (let i = 1; i < 6; i++) {
            const t = i / 6;
            const px = lerp(x, ex, t), py = lerp(y - 168, ey, t) + Math.sin(t * Math.PI) * 15;
            ctx.fillStyle = ['#d96a7b', '#f2b544', '#2e8f86', '#f6e7c8', '#b5658a'][(i + sIdx) % 5];
            ctx.beginPath(); ctx.moveTo(px - 8, py); ctx.lineTo(px + 8, py); ctx.lineTo(px, py + 16); ctx.closePath(); ctx.fill();
          }
          circle(ctx, ex, ey + 8, 7, '#ffd97a');
        }
        circle(ctx, x, y - 176, 11, PALETTE.gold);
      } else if (l.type === 'orchard') {
        for (let i = 0; i < 5; i++) drawTree(ctx, { x: x - 130 + i * 66, y: y + (i % 2) * 44 - 10, kind: 'apple', s: 1.15, seed: 50 + i, sway: i }, time, night);
      } else if (l.type === 'cove') {
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = '#a8845c';
          ctx.save(); ctx.translate(x - 70 + i * 27, y - (i % 3) * 14); ctx.rotate(hash2(i, 3) * 0.5 - 0.25);
          ctx.fillRect(-15, -15, 30, 30);
          ctx.strokeStyle = '#7d6238'; ctx.lineWidth = 3; ctx.strokeRect(-15, -15, 30, 30);
          ctx.restore();
        }
      } else if (l.type === 'ferry') {
        ctx.fillStyle = '#8a6d4a'; ctx.fillRect(x - 10, y - 8, 150, 20);
        ctx.strokeStyle = 'rgba(90,64,40,0.8)'; ctx.lineWidth = 3;
        for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(x + i * 26, y - 8); ctx.lineTo(x + i * 26, y + 12); ctx.stroke(); }
        ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(x + 140, y - 30); ctx.quadraticCurveTo(x + 320, y - 6, x + 470, y - 44); ctx.stroke();
      }
      break;
    }
    default: break;
  }
  ctx.restore();
  if (discovered) {
    // Name plate, readable in screenshots, gentle in play.
    ctx.save();
    ctx.font = '700 17px Georgia, serif';
    const w = ctx.measureText(l.name).width + 26;
    panel(ctx, x - w / 2, y + 26, w, 30, { fill: 'rgba(32,24,44,0.62)', radius: 9 });
    text(ctx, l.name, x, y + 47, { size: 17, align: 'center', weight: 700, color: '#fff6e0' });
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// The world frame
// ---------------------------------------------------------------------------
export function drawWorld(ctx, W, H, G) {
  const { cam } = G;
  const night = darknessAt(G.timeHours);
  const golden = goldenAt(G.timeHours);
  // Ground
  const viewW = W / cam.zoom, viewH = H / cam.zoom;
  const gx = clamp(cam.x - viewW / 2, 0, WORLD.w - viewW);
  const gy = clamp(cam.y - viewH / 2, 0, WORLD.h - viewH);
  ctx.fillStyle = '#5d8a52'; ctx.fillRect(0, 0, W, H);
  ctx.drawImage(G.groundCanvas,
    gx * GROUND_SCALE, gy * GROUND_SCALE, viewW * GROUND_SCALE, viewH * GROUND_SCALE,
    (gx - cam.x) * cam.zoom + W / 2, (gy - cam.y) * cam.zoom + H / 2, viewW * cam.zoom, viewH * cam.zoom);
  // Animated water sparkle over the painted sea/lake/river.
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.x, -cam.y);
  const left = cam.x - viewW / 2 - 80, right = cam.x + viewW / 2 + 80;
  const top = cam.y - viewH / 2 - 160, bottom = cam.y + viewH / 2 + 80;
  ctx.strokeStyle = 'rgba(240,252,252,0.5)'; ctx.lineWidth = 3 / cam.zoom + 1.6; ctx.lineCap = 'round';
  for (let i = 0; i < 130; i++) {
    const seedX = hash2(i, 21), seedY = hash2(21, i);
    const wx = left + seedX * (right - left);
    const wy = top + seedY * (bottom - top);
    // Only sparkle where the ground is water: sample the region heuristics.
    const inSea = wy > 3420 || (wx < 330 && wy > 1500);
    const inLake = Math.pow((wx - 3620) / 560, 2) + Math.pow((wy - 2050) / 380, 2) < 1;
    if (!inSea && !inLake) continue;
    const ph = Math.sin(G.t * 1.8 + i * 1.7) * 14;
    ctx.globalAlpha = 0.25 + 0.3 * Math.abs(Math.sin(G.t + i));
    ctx.beginPath(); ctx.moveTo(wx + ph, wy); ctx.lineTo(wx + ph + 34, wy); ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Dotted golden route toward the current waypoint, on the ground itself.
  if (G.waypoint && G.panel !== 'map') {
    const p = G.player;
    const d = dist(p.x, p.y, G.waypoint.x, G.waypoint.y);
    const steps = Math.min(26, Math.floor(d / 105));
    for (let i = 1; i <= steps; i++) {
      const t = i / (steps + 1);
      const bend = Math.sin(t * Math.PI) * Math.min(160, d * 0.08);
      const dx = G.waypoint.x - p.x, dy = G.waypoint.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      const px = p.x + dx * t + (-dy / len) * bend;
      const py = p.y + dy * t + (dx / len) * bend;
      const pulse = 0.55 + Math.sin(G.t * 4 - i * 0.7) * 0.4;
      circle(ctx, px, py, 7.5, `rgba(255,217,122,${pulse})`);
      circle(ctx, px, py, 3.6, 'rgba(255,246,224,0.95)');
    }
    // Waypoint beacon
    const wy = G.waypoint.y - 120 + Math.sin(G.t * 2.6) * 12;
    const beam = ctx.createLinearGradient(G.waypoint.x, wy, G.waypoint.x, G.waypoint.y);
    beam.addColorStop(0, 'rgba(255,217,122,0.55)'); beam.addColorStop(1, 'rgba(255,217,122,0)');
    ctx.fillStyle = beam; ctx.fillRect(G.waypoint.x - 7, wy, 14, G.waypoint.y - wy);
    ctx.save(); ctx.translate(G.waypoint.x, wy); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#f2b544'; ctx.fillRect(-15, -15, 30, 30);
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 3.5; ctx.strokeRect(-15, -15, 30, 30);
    ctx.fillStyle = '#2b2135'; ctx.fillRect(-5, -5, 10, 10);
    ctx.restore();
    if (G.waypoint.label) text(ctx, G.waypoint.label, G.waypoint.x, wy - 34, { size: 19, align: 'center', weight: 800, color: '#ffe9b0' });
  }

  // Race checkpoints
  if (G.race) {
    G.race.course.pts.forEach(([px, py], i) => {
      const active = i === G.race.next;
      const done = i < G.race.next;
      ctx.strokeStyle = active ? '#ffd97a' : done ? 'rgba(160,220,160,0.7)' : 'rgba(246,231,200,0.55)';
      ctx.lineWidth = active ? 7 : 4;
      ctx.beginPath(); ctx.ellipse(px, py, 62, 30, 0, 0, TAU); ctx.stroke();
      if (active) {
        const by = py - 130 + Math.sin(G.t * 3) * 10;
        ctx.fillStyle = '#f2b544';
        ctx.beginPath(); ctx.moveTo(px - 20, by); ctx.lineTo(px + 20, by); ctx.lineTo(px, by + 34); ctx.closePath(); ctx.fill();
      }
      text(ctx, String(i + 1), px, py - 66, { size: 24, align: 'center', weight: 900, color: active ? '#ffe9b0' : '#f6e7c8' });
    });
  }

  // Collectibles and gather nodes (under entities)
  for (const shard of G.world.shards) {
    if (shard.taken || shard.x < left || shard.x > right || shard.y < top || shard.y > bottom) continue;
    const bobY = shard.y - 26 + Math.sin(G.t * 2.4 + shard.phase) * 7;
    const g = ctx.createRadialGradient(shard.x, bobY, 2, shard.x, bobY, 46);
    g.addColorStop(0, 'rgba(255,217,122,0.75)'); g.addColorStop(1, 'rgba(255,217,122,0)');
    ctx.fillStyle = g; circle(ctx, shard.x, bobY, 46, g);
    ctx.save(); ctx.translate(shard.x, bobY); ctx.rotate(Math.sin(G.t * 1.8 + shard.phase) * 0.4);
    ctx.fillStyle = '#ffd97a';
    ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(10, 0); ctx.lineTo(0, 17); ctx.lineTo(-10, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff6e0';
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(5, 0); ctx.lineTo(0, 10); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  for (const acorn of G.world.acorns) {
    if (acorn.taken || acorn.x < left || acorn.x > right || acorn.y < top || acorn.y > bottom) continue;
    const bobY = acorn.y - 16 + Math.sin(G.t * 2 + acorn.phase) * 5;
    ellipse(ctx, acorn.x, bobY + 6, 10, 13, '#e8c85a');
    ctx.fillStyle = '#8a6d3b'; ctx.beginPath(); ctx.ellipse(acorn.x, bobY - 5, 11, 6, 0, Math.PI, 0); ctx.fill();
  }
  for (const node of G.world.nodes) {
    if (node.x < left || node.x > right || node.y < top || node.y > bottom) continue;
    if (node.kind === 'fish') {
      const ph = Math.sin(G.t * 2.2 + node.seed) * 8;
      ctx.strokeStyle = 'rgba(240,252,252,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(node.x + ph, node.y, 30, 12, 0, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(node.x + ph, node.y, 16, 7, 0, 0, TAU); ctx.stroke();
      text(ctx, '><>', node.x + ph, node.y - 22, { size: 17, align: 'center', weight: 900, color: '#bfe8f2' });
      continue;
    }
    if (node.amount <= 0) continue;
    if (node.kind === 'herb') {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        circle(ctx, node.x + Math.cos(a) * 13, node.y - 8 + Math.sin(a) * 6, 7, '#b8a8e8');
      }
      circle(ctx, node.x, node.y - 10, 6, '#fff6e0');
    } else if (node.kind === 'ore') {
      drawRock(ctx, { x: node.x, y: node.y, s: 0.85 });
      for (let i = 0; i < 5; i++) circle(ctx, node.x - 14 + hash2(node.seed, i) * 28, node.y - 12 - hash2(i, node.seed) * 16, 4.2, '#ff8a3d');
    } else if (node.kind === 'apple') {
      drawTree(ctx, { x: node.x, y: node.y, kind: 'apple', s: 0.95, seed: node.seed, sway: node.seed }, G.t, night);
    } else if (node.kind === 'honey') {
      ctx.fillStyle = '#f6e7c8'; roundRect(ctx, node.x - 20, node.y - 44, 40, 44, 6); ctx.fill();
      ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#f2b544'; ctx.beginPath(); ctx.moveTo(node.x - 26, node.y - 44); ctx.lineTo(node.x, node.y - 66); ctx.lineTo(node.x + 26, node.y - 44); ctx.closePath(); ctx.fill();
      for (let i = 0; i < 4; i++) {
        const a = G.t * 2.4 + i * 1.7;
        circle(ctx, node.x + Math.cos(a) * 34, node.y - 52 + Math.sin(a * 1.6) * 12, 3.6, '#3a2d3a');
        circle(ctx, node.x + Math.cos(a) * 34, node.y - 52 + Math.sin(a * 1.6) * 12, 2.2, '#f2b544');
      }
    } else if (node.kind === 'wood') {
      ctx.fillStyle = '#a87850';
      for (let i = 0; i < 3; i++) { roundRect(ctx, node.x - 30, node.y - 12 - i * 13, 60, 12, 6); ctx.fill(); }
      circle(ctx, node.x + 30, node.y - 6, 7, '#e8d3a8'); circle(ctx, node.x + 30, node.y - 32, 7, '#e8d3a8');
    }
  }
  for (const f of G.world.flowers) {
    if (f.x < left || f.x > right || f.y < top || f.y > bottom) continue;
    circle(ctx, f.x, f.y, 3.4, f.color);
    circle(ctx, f.x + 8, f.y + 5, 2.6, f.color);
  }
  for (const hs of G.world.haystacks) {
    if (hs.x < left || hs.x > right || hs.y < top || hs.y > bottom) continue;
    shadowBlob(ctx, hs.x + 10, hs.y + 6, 36 * hs.s, 12 * hs.s, 0.22);
    ctx.fillStyle = '#d9b85c';
    ctx.beginPath(); ctx.ellipse(hs.x, hs.y - 16 * hs.s, 34 * hs.s, 30 * hs.s, 0, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = 'rgba(160,128,60,0.7)'; ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(hs.x, hs.y, (30 - i * 7) * hs.s, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); }
  }
  for (const c of G.world.crates) {
    if (c.x < left || c.x > right || c.y < top || c.y > bottom) continue;
    ctx.fillStyle = '#a8845c'; ctx.fillRect(c.x - 15 * c.s, c.y - 26 * c.s, 30 * c.s, 26 * c.s);
    ctx.strokeStyle = '#7d6238'; ctx.lineWidth = 3; ctx.strokeRect(c.x - 15 * c.s, c.y - 26 * c.s, 30 * c.s, 26 * c.s);
    ctx.beginPath(); ctx.moveTo(c.x - 15 * c.s, c.y - 26 * c.s); ctx.lineTo(c.x + 15 * c.s, c.y); ctx.stroke();
  }
  for (const sign of G.world.signs) {
    if (sign.x < left || sign.x > right || sign.y < top || sign.y > bottom) continue;
    ctx.strokeStyle = '#6b5138'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(sign.x, sign.y); ctx.lineTo(sign.x, sign.y - 56); ctx.stroke();
    ctx.fillStyle = '#8a6d4a'; roundRect(ctx, sign.x - 44, sign.y - 82, 88, 28, 6); ctx.fill();
    text(ctx, sign.name, sign.x, sign.y - 63, { size: 14.5, align: 'center', weight: 800, color: '#fff6e0' });
  }
  // Decorative moored boats
  for (const b of G.world.boats) {
    if (b.x < left || b.x > right || b.y < top || b.y > bottom) continue;
    ctx.save(); ctx.translate(b.x, b.y + Math.sin(G.t * 1.6 + b.seed) * 3); ctx.rotate(Math.sin(b.a) * 0.4);
    ctx.fillStyle = b.color;
    ctx.beginPath(); ctx.moveTo(-42, -8); ctx.quadraticCurveTo(0, 16, 46, -10); ctx.quadraticCurveTo(0, -2, -42, -8); ctx.fill();
    ctx.strokeStyle = '#6b5138'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, -58); ctx.stroke();
    ctx.fillStyle = 'rgba(246,231,200,0.9)';
    ctx.beginPath(); ctx.moveTo(2, -56); ctx.lineTo(30, -12); ctx.lineTo(2, -12); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // Y-sorted living layer
  const ents = [];
  const push = (y, fn) => ents.push({ y, fn });
  for (const b of G.world.buildings) if (b.x > left && b.x < right && b.y > top && b.y < bottom) push(b.y, () => drawBuilding(ctx, b, G.t, night));
  for (const t of G.world.trees) if (t.x > left && t.x < right && t.y > top && t.y < bottom) push(t.y, () => drawTree(ctx, t, G.t, night));
  for (const r of G.world.rocks) if (r.x > left && r.x < right && r.y > top && r.y < bottom) push(r.y, () => drawRock(ctx, r));
  for (const s of G.world.stalls) if (s.x > left && s.x < right && s.y > top && s.y < bottom) push(s.y, () => drawStall(ctx, s, G.t));
  for (const lamp of G.world.lamps) if (lamp.x > left && lamp.x < right && lamp.y > top && lamp.y < bottom) {
    const lit = !lamp.shrine || G.shrinesLit.has(lamp.shrine);
    push(lamp.y, () => drawLamp(ctx, lamp, G.t, night, lit));
  }
  for (const shrine of SHRINES) if (shrine.x > left && shrine.x < right && shrine.y > top && shrine.y < bottom) {
    push(shrine.y, () => drawShrine(ctx, shrine, G.shrinesLit.has(shrine.id), G.t, night));
  }
  for (const l of LANDMARKS) if (l.x > left - 200 && l.x < right + 200 && l.y > top - 200 && l.y < bottom + 200) {
    push(l.y + 6, () => drawLandmark(ctx, l, G.t, night, G.discovered.has(l.id) && G.settings.labels && dist(l.x, l.y, G.player.x, G.player.y) < 540));
  }
  for (const w of G.world.wisps) if (w.hp > 0 && w.x > left && w.x < right && w.y > top && w.y < bottom) push(w.y, () => drawWisp(ctx, w, G.t));
  for (const npc of G.npcs) {
    if (npc.x < left || npc.x > right || npc.y < top || npc.y > bottom) continue;
    const near = dist(npc.x, npc.y, G.player.x, G.player.y) < 235;
    push(npc.y, () => drawPerson(ctx, npc.x, npc.y, {
      color: npc.def.color, hat: npc.def.hat, face: npc.face, walk: npc.walk,
      moving: npc.moving, lantern: night > 0.3, night, time: G.t,
      name: near ? npc.def.name : null, marker: npc.marker, scale: 1.12,
    }));
  }
  for (const v of G.vehicles) {
    const occupied = G.player.mode === v.kind;
    push(v.y + (v.kind === 'glider' ? 400 : 4), () => {
      if (v.kind === 'cart') drawCart(ctx, v, G.t, night, occupied);
      else if (v.kind === 'boat') drawBoat(ctx, v, G.t, night, occupied);
      else drawGlider(ctx, v, G.t, night, occupied);
      if (!occupied && dist(v.x, v.y, G.player.x, G.player.y) < 420) {
        text(ctx, v.name, v.x, v.y - (v.kind === 'glider' ? 150 : 128), { size: 16, align: 'center', weight: 800, color: '#ffe9b0' });
      }
    });
  }
  if (G.player.mode === 'foot') {
    const p = G.player;
    push(p.y + 2, () => {
      ctx.strokeStyle = 'rgba(255,217,122,0.9)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 4, 30 + Math.sin(G.t * 3.4) * 3, 12, 0, 0, TAU); ctx.stroke();
      drawPerson(ctx, p.x, p.y - (p.z || 0), {
        color: '#2e8f86', hat: 'hood', face: p.face, walk: p.walk, moving: p.moving,
        lantern: true, night, time: G.t, swim: p.swimming, scale: 1.3,
      });
      if (p.swingT > 0) {
        ctx.strokeStyle = `rgba(255,217,122,${p.swingT * 2.4})`;
        ctx.lineWidth = 9; ctx.lineCap = 'round';
        const a0 = p.angle - 1.1 + (0.32 - p.swingT) * 6;
        ctx.beginPath(); ctx.arc(p.x, p.y - 40, 74, a0, a0 + 1.5); ctx.stroke();
      }
    });
  }
  ents.sort((a, b) => a.y - b.y);
  for (const e of ents) e.fn();

  // Festival: strings of lanterns over Port Lantern, paper boats on the quay.
  if (G.festival) {
    const cx = 980, cy = 3050;
    for (let ring = 0; ring < 3; ring++) {
      const rad = 190 + ring * 130;
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * TAU + ring * 0.14;
        const lx = cx + Math.cos(a) * rad * 1.25, ly = cy + Math.sin(a) * rad * 0.8 - 120 - Math.sin(a * 3 + G.t) * 8;
        const g = ctx.createRadialGradient(lx, ly, 2, lx, ly, 54);
        g.addColorStop(0, 'rgba(255,205,110,0.75)'); g.addColorStop(1, 'rgba(255,160,70,0)');
        ctx.fillStyle = g; circle(ctx, lx, ly, 54, g);
        ellipse(ctx, lx, ly, 11, 14, ['#d96a7b', '#f2b544', '#2e8f86', '#f6e7c8'][(i + ring) % 4]);
      }
    }
    for (let i = 0; i < 16; i++) {
      const bx = 560 + i * 62 + Math.sin(G.t * 0.8 + i) * 12, by = 3520 + Math.sin(i * 2.3) * 40;
      ellipse(ctx, bx, by, 15, 7, '#f6e7c8');
      circle(ctx, bx, by - 9, 6, '#ffd97a');
    }
  }
  // Fireflies
  if (night > 0.3) {
    for (const f of G.world.fireflies) {
      if (f.x < left || f.x > right || f.y < top || f.y > bottom) continue;
      const fx = f.x + Math.sin(G.t * 0.7 + f.phase) * f.r;
      const fy = f.y - 30 + Math.cos(G.t * 0.9 + f.phase * 2) * 22;
      const tw = Math.max(0, Math.sin(G.t * 2.2 + f.phase * 5));
      circle(ctx, fx, fy, 3.2, `rgba(255,233,150,${tw * night})`);
    }
  }
  ctx.restore();

  // Light: golden wash, night veil, vignette.
  if (golden > 0.03) {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, `rgba(255,170,80,${0.20 * golden})`);
    g.addColorStop(0.55, `rgba(255,130,90,${0.10 * golden})`);
    g.addColorStop(1, `rgba(120,70,140,${0.14 * golden})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // Low sun glow from the west
    const sun = ctx.createRadialGradient(W * 0.08, H * 0.32, 10, W * 0.08, H * 0.32, W * 0.55);
    sun.addColorStop(0, `rgba(255,214,140,${0.5 * golden})`); sun.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = sun; ctx.fillRect(0, 0, W, H);
  }
  if (night > 0.02) {
    const veil = ctx.createLinearGradient(0, 0, 0, H);
    veil.addColorStop(0, `rgba(24,20,58,${night * 0.72})`);
    veil.addColorStop(1, `rgba(16,18,48,${night * 0.6})`);
    ctx.fillStyle = veil; ctx.fillRect(0, 0, W, H);
    // Stars in the upper veil
    if (night > 0.4) {
      for (let i = 0; i < 90; i++) {
        const sx2 = hash2(i, 31) * W, sy2 = hash2(31, i) * H * 0.5;
        const tw = 0.4 + Math.sin(G.t * 2 + i * 1.9) * 0.4;
        circle(ctx, sx2, sy2, 1.6, `rgba(255,246,224,${tw * (night - 0.35)})`);
      }
      // Moon
      const mx = W * 0.86, my = H * 0.13;
      circle(ctx, mx, my, 30, 'rgba(246,240,220,0.95)');
      circle(ctx, mx - 13, my - 8, 26, `rgba(24,20,58,${night * 0.85})`);
    }
    // Re-light the player's lantern over the veil.
    const [px, py] = worldToScreen(G, W, H, G.player.x, G.player.y - 40);
    const radius = (190 + G.upgrades.lantern * 55) * G.cam.zoom + 90;
    const g = ctx.createRadialGradient(px, py, 8, px, py, radius);
    g.addColorStop(0, `rgba(255,214,140,${0.34 * night})`); g.addColorStop(1, 'rgba(255,190,100,0)');
    ctx.fillStyle = g; circle(ctx, px, py, radius, g);
  }
  drawWeather(ctx, W, H, G);
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vig.addColorStop(0, 'rgba(20,12,34,0)'); vig.addColorStop(1, 'rgba(20,12,34,0.34)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
  if (G.hurtFlash > 0) {
    ctx.fillStyle = `rgba(200,60,60,${G.hurtFlash * 0.32})`;
    ctx.fillRect(0, 0, W, H);
  }
}
function drawWeather(ctx, W, H, G) {
  const w = G.weather;
  if (w === 'clear') return;
  const t = G.t;
  if (w === 'rain') {
    ctx.strokeStyle = 'rgba(190,225,245,0.55)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 170; i++) {
      const x = ((hash2(i, 41) * (W + 200) + t * 260) % (W + 200)) - 100;
      const y = ((hash2(41, i) * (H + 120) + t * 780) % (H + 120)) - 60;
      ctx.moveTo(x, y); ctx.lineTo(x - 7, y + 26);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(70,90,130,0.16)'; ctx.fillRect(0, 0, W, H);
  } else if (w === 'snow' || w === 'ash' || w === 'petals' || w === 'dust') {
    const colors = { snow: 'rgba(255,255,255,0.9)', ash: 'rgba(255,170,100,0.8)', petals: 'rgba(246,190,205,0.9)', dust: 'rgba(232,200,150,0.55)' };
    for (let i = 0; i < 150; i++) {
      const speed = w === 'dust' ? 190 : 52;
      const x = ((hash2(i, 43) * (W + 160) + t * speed + Math.sin(t * 1.6 + i) * 34) % (W + 160)) - 80;
      const y = ((hash2(43, i) * (H + 80) + t * (w === 'dust' ? 26 : 74)) % (H + 80)) - 40;
      if (w === 'petals') ellipse(ctx, x, y, 6, 3.6, colors[w]);
      else circle(ctx, x, y, w === 'snow' ? 3.2 : 2.4, colors[w]);
    }
    if (w === 'dust') { ctx.fillStyle = 'rgba(217,160,95,0.14)'; ctx.fillRect(0, 0, W, H); }
  } else if (w === 'fog') {
    for (let i = 0; i < 16; i++) {
      const x = ((hash2(i, 47) * (W + 700) + t * 26) % (W + 700)) - 350;
      const y = hash2(47, i) * H;
      const g = ctx.createRadialGradient(x, y, 10, x, y, 300);
      g.addColorStop(0, 'rgba(232,240,242,0.30)'); g.addColorStop(1, 'rgba(232,240,242,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(x, y, 330, 120, 0, 0, TAU); ctx.fill();
    }
  }
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
export function drawHUD(ctx, W, H, G) {
  const p = G.player;
  // Top-left: keeper card
  panel(ctx, 18, 16, 292, 104);
  circle(ctx, 52, 52, 24, '#2e8f86');
  ctx.strokeStyle = '#f6e7c8'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(52, 52, 24, 0, TAU); ctx.stroke();
  text(ctx, '✦', 52, 61, { size: 24, align: 'center', weight: 900, color: '#ffd97a' });
  text(ctx, 'Lantern Keeper', 88, 44, { size: 19, weight: 800, color: '#fff6e0' });
  text(ctx, G.region.name + ' · ' + G.region.sub, 88, 65, { size: 14.5, weight: 600, color: '#e8d3a8' });
  bar(ctx, 88, 74, 196, 13, p.hp / p.maxHp, '#d96a7b');
  text(ctx, `♥ ${Math.ceil(p.hp)}/${p.maxHp}`, 88, 85, { size: 12.5, weight: 800, color: '#fff6e0' });
  bar(ctx, 88, 93, 196, 11, p.stam / p.maxStam, '#7ab86a');
  text(ctx, '⚡', 88, 103, { size: 11, weight: 800, color: '#eaffea' });
  // Currency row under the card
  panel(ctx, 18, 128, 292, 40, { radius: 12 });
  text(ctx, `◉ ${G.embers} embers`, 34, 154, { size: 16.5, weight: 800, color: '#ffd97a' });
  text(ctx, `◆ ${G.inventory.shard || 0} shards`, 158, 154, { size: 16.5, weight: 800, color: '#ffe9b0' });
  text(ctx, `⬤ ${G.inventory.acorn || 0}`, 258, 154, { size: 16.5, weight: 800, color: '#e8c85a' });

  // Top-centre: compass, clock, weather
  const cw = 430;
  panel(ctx, W / 2 - cw / 2, 16, cw, 58, { radius: 14 });
  const heading = Math.atan2(Math.sin(p.angle), Math.cos(p.angle));
  ctx.save();
  ctx.beginPath(); roundRect(ctx, W / 2 - cw / 2 + 10, 22, cw - 20, 30, 8); ctx.clip();
  const points = [['N', -Math.PI / 2], ['NE', -Math.PI / 4], ['E', 0], ['SE', Math.PI / 4],
    ['S', Math.PI / 2], ['SW', 3 * Math.PI / 4], ['W', Math.PI], ['NW', -3 * Math.PI / 4]];
  for (const [label, a] of points) {
    let d = a - heading;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    const x = W / 2 + d * 150;
    if (x < W / 2 - cw / 2 + 16 || x > W / 2 + cw / 2 - 16) continue;
    text(ctx, label, x, 45, { size: label.length > 1 ? 14 : 17, align: 'center', weight: 900, color: label === 'N' ? '#ffd97a' : '#f6e7c8' });
    ctx.fillStyle = 'rgba(246,231,200,0.6)'; ctx.fillRect(x - 1, 48, 2, 6);
  }
  ctx.restore();
  ctx.fillStyle = '#ffd97a';
  ctx.beginPath(); ctx.moveTo(W / 2 - 7, 20); ctx.lineTo(W / 2 + 7, 20); ctx.lineTo(W / 2, 31); ctx.closePath(); ctx.fill();
  const winfo = WEATHERS[G.weather] || WEATHERS.clear;
  const dayPart = G.timeHours < 5 ? 'Deep Night' : G.timeHours < 7.5 ? 'Dawn' : G.timeHours < 12 ? 'Morning'
    : G.timeHours < 17 ? 'Afternoon' : G.timeHours < 19.5 ? 'Golden Hour' : G.timeHours < 22 ? 'Dusk' : 'Night';
  text(ctx, `${fmtTime(G.timeHours)} · ${dayPart} · ${winfo.icon} ${winfo.name} · Day ${G.day}`,
    W / 2, 68, { size: 15.5, align: 'center', weight: 700, color: '#e8d3a8' });

  drawMinimap(ctx, W, H, G);

  // Bottom-left: quest card (the task, always visible)
  const quest = G.trackedQuest;
  if (quest) {
    const qh = quest.side ? 118 : 132;
    panel(ctx, 18, H - qh - 18, 404, qh);
    ctx.fillStyle = quest.side ? '#2e8f86' : '#f2b544';
    roundRect(ctx, 18, H - qh - 18, 404, 34, 14); ctx.fill();
    ctx.fillRect(18, H - qh + 2, 404, 14);
    text(ctx, quest.side ? '✦ SIDE QUEST' : '✦ MAIN QUEST — THE SEVEN ROADS', 36, H - qh + 5,
      { size: 14.5, weight: 900, color: '#2b2135', shadow: false });
    text(ctx, quest.title, 36, H - qh + 42, { size: 21, weight: 800, color: '#fff6e0' });
    wrapText(ctx, quest.text, 36, H - qh + 66, 372, 20, { size: 15.5, weight: 600, color: '#e8d3a8' });
    if (G.waypoint) {
      const d = Math.round(dist(p.x, p.y, G.waypoint.x, G.waypoint.y));
      text(ctx, `◆ ${G.waypoint.label || 'Waypoint'} · ${d} paces`, 36, H - 32, { size: 15.5, weight: 800, color: '#ffd97a' });
    }
    if (quest.progress) text(ctx, quest.progress, 404, H - 32, { size: 15.5, align: 'right', weight: 800, color: '#bfe3d8' });
  }
  // Bottom-right: mode + controls whisper
  panel(ctx, W - 330, H - 92, 312, 74, { radius: 14 });
  const modeName = { foot: p.swimming ? '🏊 Swimming' : '🚶 On foot', cart: '🐴 Horse cart', boat: '⛵ The Moth (sailboat)', glider: '🪂 Glider' }[p.mode];
  text(ctx, modeName, W - 312, H - 62, { size: 17.5, weight: 800, color: '#fff6e0' });
  const speed = Math.round(Math.hypot(p.vx, p.vy));
  text(ctx, p.mode === 'foot' ? 'WASD walk · Shift run · E use · M map'
    : `Speed ${speed} · WASD steer · E dismount · M map`,
    W - 312, H - 38, { size: 14, weight: 600, color: '#e8d3a8' });
  if (G.race) {
    panel(ctx, W / 2 - 170, 88, 340, 64, { fill: 'rgba(90,52,20,0.88)' });
    text(ctx, `🏁 ${G.race.course.name}`, W / 2, 114, { size: 17, align: 'center', weight: 900, color: '#ffe9b0' });
    text(ctx, `${fmtClock(G.race.time)} · checkpoint ${Math.min(G.race.next + 1, G.race.course.pts.length)}/${G.race.course.pts.length} · par ${fmtClock(G.race.course.par)}`,
      W / 2, 140, { size: 15.5, align: 'center', weight: 700, color: '#f6e7c8' });
  }
  if (G.daily && G.daily.active) {
    panel(ctx, W / 2 - 170, G.race ? 162 : 88, 340, 52, { fill: 'rgba(32,64,70,0.88)' });
    text(ctx, `☀ Daily: gather ${G.daily.goal} shards · ${G.daily.got}/${G.daily.goal} · ${fmtClock(Math.max(0, G.daily.left))}`,
      W / 2, (G.race ? 162 : 88) + 33, { size: 15.5, align: 'center', weight: 800, color: '#bfe8f2' });
  }
  // Interact prompt
  if (G.prompt && !G.dialogue) {
    ctx.font = '700 17px Georgia, serif';
    const w = ctx.measureText(G.prompt).width + 92;
    panel(ctx, W / 2 - w / 2, H - 148, w, 46, { fill: 'rgba(32,24,44,0.88)', radius: 23 });
    circle(ctx, W / 2 - w / 2 + 30, H - 125, 15, '#f2b544');
    text(ctx, 'E', W / 2 - w / 2 + 30, H - 119, { size: 17, align: 'center', weight: 900, color: '#2b2135', shadow: false });
    text(ctx, G.prompt, W / 2 - w / 2 + 56, H - 119, { size: 17, weight: 700, color: '#fff6e0' });
  }
  // Toasts
  let ty = 190;
  for (const toast of G.toasts) {
    const alpha = clamp(toast.left, 0, 1);
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.font = '700 16px Georgia, serif';
    const w = Math.min(560, ctx.measureText(toast.text).width + 44);
    panel(ctx, W / 2 - w / 2, ty, w, 42, { fill: toast.kind === 'quest' ? 'rgba(90,62,16,0.92)' : 'rgba(32,24,44,0.88)', radius: 12 });
    text(ctx, toast.text, W / 2, ty + 27, { size: 16, align: 'center', weight: 700, color: toast.kind === 'quest' ? '#ffe9b0' : '#f6e7c8' });
    ctx.restore();
    ty += 50;
  }
  // Big banner (region / landmark discovery)
  if (G.banner && G.banner.left > 0) {
    const a = clamp(Math.min(G.banner.left, 4.2 - G.banner.left), 0, 1);
    ctx.save(); ctx.globalAlpha = a;
    text(ctx, G.banner.small || '', W / 2, 238, { size: 17, align: 'center', weight: 800, color: '#ffd97a' });
    text(ctx, G.banner.big, W / 2, 282, { size: 46, align: 'center', weight: 900, color: '#fff6e0' });
    ctx.strokeStyle = 'rgba(242,181,68,0.9)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(W / 2 - 190, 300); ctx.lineTo(W / 2 - 26, 300);
    ctx.moveTo(W / 2 + 26, 300); ctx.lineTo(W / 2 + 190, 300); ctx.stroke();
    ctx.save(); ctx.translate(W / 2, 300); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#f2b544'; ctx.fillRect(-8, -8, 16, 16); ctx.restore();
    if (G.banner.sub) text(ctx, G.banner.sub, W / 2, 332, { size: 17, align: 'center', weight: 600, color: '#e8d3a8' });
    ctx.restore();
  }
  if (G.dialogue) drawDialogue(ctx, W, H, G);
}
function drawDialogue(ctx, W, H, G) {
  const d = G.dialogue;
  panel(ctx, W / 2 - 430, H - 196, 860, 150, { fill: 'rgba(28,20,42,0.94)' });
  circle(ctx, W / 2 - 372, H - 140, 34, d.color || '#d96a7b');
  ctx.strokeStyle = '#f6e7c8'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(W / 2 - 372, H - 140, 34, 0, TAU); ctx.stroke();
  text(ctx, '✦', W / 2 - 372, H - 129, { size: 30, align: 'center', weight: 900, color: '#fff6e0' });
  text(ctx, d.name, W / 2 - 322, H - 158, { size: 21, weight: 900, color: '#ffe9b0' });
  wrapText(ctx, d.text, W / 2 - 322, H - 128, 700, 24, { size: 17.5, weight: 600, color: '#f6e7c8' });
  text(ctx, d.hint || 'E / Click — continue', W / 2 + 396, H - 66, { size: 14.5, align: 'right', weight: 700, color: '#c9b8d8' });
}
export function drawMinimap(ctx, W, H, G) {
  const cx = W - 128, cy = 128, r = 104;
  ctx.save();
  ctx.shadowColor = 'rgba(10,6,20,0.5)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
  circle(ctx, cx, cy, r + 7, '#3a2d4a');
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
  const span = 1750; // world paces across the minimap
  const sx = (G.player.x - span / 2) / WORLD.w * G.mapCanvas.width;
  const sy = (G.player.y - span / 2) / WORLD.h * G.mapCanvas.height;
  const sw = span / WORLD.w * G.mapCanvas.width;
  const sh = span / WORLD.h * G.mapCanvas.height;
  ctx.drawImage(G.mapCanvas, sx, sy, sw, sh, cx - r, cy - r, r * 2, r * 2);
  const toMap = (x, y) => [cx + (x - G.player.x) / span * r * 2, cy + (y - G.player.y) / span * r * 2];
  // Route dots to waypoint
  if (G.waypoint) {
    const [wx, wy] = toMap(G.waypoint.x, G.waypoint.y);
    ctx.strokeStyle = 'rgba(255,217,122,0.95)'; ctx.lineWidth = 3.5;
    ctx.setLineDash([2, 9]); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo((cx + wx) / 2, (cy + wy) / 2 - 16, wx, wy);
    ctx.stroke(); ctx.setLineDash([]);
    const clampedX = clamp(wx, cx - r + 14, cx + r - 14), clampedY = clamp(wy, cy - r + 14, cy + r - 14);
    ctx.save(); ctx.translate(clampedX, clampedY); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#f2b544'; ctx.fillRect(-8, -8, 16, 16);
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5; ctx.strokeRect(-8, -8, 16, 16);
    ctx.restore();
  }
  for (const l of LANDMARKS) {
    if (!G.discovered.has(l.id)) continue;
    const [lx, ly] = toMap(l.x, l.y);
    if (dist(lx, ly, cx, cy) > r - 8) continue;
    circle(ctx, lx, ly, 4.5, '#fff6e0');
    circle(ctx, lx, ly, 2.6, '#c65b4e');
  }
  for (const s of SHRINES) {
    const [lx, ly] = toMap(s.x, s.y);
    if (dist(lx, ly, cx, cy) > r - 8) continue;
    circle(ctx, lx, ly, 5, G.shrinesLit.has(s.id) ? '#ffd97a' : 'rgba(246,231,200,0.6)');
  }
  for (const npc of G.npcs) {
    const [lx, ly] = toMap(npc.x, npc.y);
    if (dist(lx, ly, cx, cy) > r - 6) continue;
    circle(ctx, lx, ly, 3.4, npc.marker ? '#f2b544' : 'rgba(255,246,224,0.85)');
  }
  // Player arrow
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(G.player.angle);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-8, -8); ctx.lineTo(-4, 0); ctx.lineTo(-8, 8); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#2e8f86'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = 'rgba(246,231,200,0.75)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(cx, cy, r + 7, 0, TAU); ctx.stroke();
  text(ctx, 'N', cx, cy - r - 14, { size: 17, align: 'center', weight: 900, color: '#ffe9b0' });
  text(ctx, 'M — full map', cx, cy + r + 30, { size: 13.5, align: 'center', weight: 700, color: 'rgba(246,231,200,0.9)' });
}

// ---------------------------------------------------------------------------
// Full map screen
// ---------------------------------------------------------------------------
export function drawFullMap(ctx, W, H, G) {
  ctx.fillStyle = 'rgba(18,12,30,0.72)'; ctx.fillRect(0, 0, W, H);
  const mw = 852, mh = 568, mx = (W - (mw + 228)) / 2 + 16, my = (H - mh) / 2 + 8;
  panel(ctx, mx - 16, my - 58, mw + 32, mh + 92, { fill: 'rgba(42,32,54,0.97)', radius: 18 });
  text(ctx, '🗺  LANTERN VALE — The Seven Roads', mx + 6, my - 20, { size: 26, weight: 900, color: '#ffe9b0' });
  text(ctx, 'Click a lit shrine to fast-travel · click anywhere to set a waypoint · M / Esc to close',
    mx + 6, my + mh + 26, { size: 14.5, weight: 600, color: '#c9b8d8' });
  ctx.save();
  roundRect(ctx, mx, my, mw, mh, 12); ctx.clip();
  ctx.drawImage(G.mapCanvas, mx, my, mw, mh);
  const toMap = (x, y) => [mx + x / WORLD.w * mw, my + y / WORLD.h * mh];
  G.mapRect = { x: mx, y: my, w: mw, h: mh };
  // Region names
  for (const r of REGIONS) {
    const [rx, ry] = toMap(r.x, r.y - r.ry * 0.52);
    text(ctx, r.name.toUpperCase(), rx, ry, { size: 17, align: 'center', weight: 900, color: 'rgba(58,42,32,0.88)', shadow: false });
    text(ctx, r.sub, rx, ry + 19, { size: 13, align: 'center', weight: 700, color: 'rgba(90,64,44,0.85)', shadow: false });
  }
  // Dotted route: player -> waypoint, bending like a road
  if (G.waypoint) {
    const [px, py] = toMap(G.player.x, G.player.y);
    const [wx, wy] = toMap(G.waypoint.x, G.waypoint.y);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.setLineDash([1, 15]);
    ctx.beginPath(); ctx.moveTo(px, py);
    ctx.quadraticCurveTo((px + wx) / 2, (py + wy) / 2 - 34, wx, wy); ctx.stroke();
    ctx.strokeStyle = '#e89a2e'; ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(px, py);
    ctx.quadraticCurveTo((px + wx) / 2, (py + wy) / 2 - 34, wx, wy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.save(); ctx.translate(wx, wy - 16 + Math.sin(G.t * 3) * 4); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#f2b544'; ctx.fillRect(-11, -11, 22, 22);
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 3; ctx.strokeRect(-11, -11, 22, 22);
    ctx.restore();
    if (G.waypoint.label) text(ctx, G.waypoint.label, wx, wy - 40, { size: 16.5, align: 'center', weight: 900, color: '#7a4a12', shadow: false });
  }
  // Landmarks
  for (const l of LANDMARKS) {
    const [lx, ly] = toMap(l.x, l.y);
    const known = G.discovered.has(l.id);
    const hover = dist(G.mouse.x, G.mouse.y, lx, ly) < 16;
    circle(ctx, lx, ly, hover ? 11 : 8.5, known ? '#c65b4e' : 'rgba(120,105,90,0.75)');
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(lx, ly, hover ? 11 : 8.5, 0, TAU); ctx.stroke();
    text(ctx, known ? '✦' : '?', lx, ly + 4.5, { size: 12, align: 'center', weight: 900, color: '#fff6e0', shadow: false });
    if (known || hover) {
      ctx.font = '700 13.5px Georgia, serif';
      const tw = ctx.measureText(known ? l.name : 'Undiscovered').width + 18;
      panel(ctx, lx - tw / 2, ly + 13, tw, 24, { fill: 'rgba(32,24,44,0.85)', radius: 7 });
      text(ctx, known ? l.name : 'Undiscovered', lx, ly + 30, { size: 13.5, align: 'center', weight: 700, color: '#fff6e0' });
    }
  }
  // Shrines (fast travel)
  for (const s of SHRINES) {
    const [lx, ly] = toMap(s.x, s.y);
    const lit = G.shrinesLit.has(s.id);
    const hover = dist(G.mouse.x, G.mouse.y, lx, ly) < 18;
    if (lit) {
      const g = ctx.createRadialGradient(lx, ly, 2, lx, ly, 34);
      g.addColorStop(0, 'rgba(255,217,122,0.8)'); g.addColorStop(1, 'rgba(255,217,122,0)');
      ctx.fillStyle = g; circle(ctx, lx, ly, 34, g);
    }
    ctx.save(); ctx.translate(lx, ly); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = lit ? '#ffd97a' : 'rgba(160,150,140,0.8)';
    const sz = hover && lit ? 11 : 8.5;
    ctx.fillRect(-sz, -sz, sz * 2, sz * 2);
    ctx.strokeStyle = '#7a5a28'; ctx.lineWidth = 2; ctx.strokeRect(-sz, -sz, sz * 2, sz * 2);
    ctx.restore();
    if (hover) text(ctx, lit ? s.name + ' — click to travel' : s.name + ' (unlit)', lx, ly - 22,
      { size: 14.5, align: 'center', weight: 800, color: '#5a3a14', shadow: false });
  }
  // Vehicles and player
  for (const v of G.vehicles) {
    const [lx, ly] = toMap(v.x, v.y);
    text(ctx, { cart: '🐴', boat: '⛵', glider: '🪂' }[v.kind], lx, ly + 6, { size: 19, align: 'center', shadow: false });
  }
  const [px, py] = toMap(G.player.x, G.player.y);
  ctx.save(); ctx.translate(px, py); ctx.rotate(G.player.angle);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-10, -10); ctx.lineTo(-5, 0); ctx.lineTo(-10, 10); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#2e8f86'; ctx.lineWidth = 3; ctx.stroke();
  ctx.restore();
  circle(ctx, px, py, 24 + Math.sin(G.t * 3) * 4, 'rgba(46,143,134,0.18)');
  ctx.restore();
  ctx.strokeStyle = 'rgba(122,90,54,0.9)'; ctx.lineWidth = 3;
  roundRect(ctx, mx, my, mw, mh, 12); ctx.stroke();
  // Side legend
  const lx = mx + mw + 34;
  panel(ctx, lx, my - 58, 196, mh + 92, { fill: 'rgba(42,32,54,0.97)', radius: 18 });
  text(ctx, 'Legend', lx + 20, my - 22, { size: 21, weight: 900, color: '#ffe9b0' });
  const rows = [
    ['◆', '#f2b544', 'Quest waypoint'], ['✦', '#c65b4e', 'Landmark'],
    ['◆', '#ffd97a', 'Lit shrine (travel)'], ['🐴', '#fff', 'Horse cart'],
    ['⛵', '#fff', 'The Moth'], ['🪂', '#fff', 'Glider'],
  ];
  rows.forEach(([icon, color, label], i) => {
    text(ctx, icon, lx + 24, my + 22 + i * 34, { size: 18, align: 'center', weight: 900, color });
    text(ctx, label, lx + 48, my + 22 + i * 34, { size: 15, weight: 700, color: '#f6e7c8' });
  });
  text(ctx, 'Discovered', lx + 20, my + 248, { size: 16, weight: 900, color: '#ffe9b0' });
  text(ctx, `${G.discovered.size} / ${LANDMARKS.length} landmarks`, lx + 20, my + 274, { size: 15, weight: 700, color: '#e8d3a8' });
  text(ctx, `${G.shrinesLit.size} / ${SHRINES.length} shrines lit`, lx + 20, my + 298, { size: 15, weight: 700, color: '#e8d3a8' });
  text(ctx, `${G.world.shards.filter(s => s.taken).length} / 60 shards found`, lx + 20, my + 322, { size: 15, weight: 700, color: '#e8d3a8' });
  text(ctx, 'The route', lx + 20, my + 366, { size: 16, weight: 900, color: '#ffe9b0' });
  wrapText(ctx, G.waypoint ? `Dotted gold leads to ${G.waypoint.label || 'your waypoint'}, ${Math.round(dist(G.player.x, G.player.y, G.waypoint.x, G.waypoint.y))} paces away. Roads are faster by cart; water is faster by sail; everything is faster by glider.`
    : 'No waypoint set. Click the map to mark one.',
    lx + 20, my + 392, 158, 21, { size: 14.5, weight: 600, color: '#e8d3a8' });
  button(ctx, G, lx + 20, my + mh - 8, 156, 42, 'Close map', 'close-panel');
}

// ---------------------------------------------------------------------------
// Panels: inventory / journal / shop / pause / help / settings / races
// ---------------------------------------------------------------------------
function dimmed(ctx, W, H) { ctx.fillStyle = 'rgba(18,12,30,0.66)'; ctx.fillRect(0, 0, W, H); }
export function drawInventory(ctx, W, H, G) {
  dimmed(ctx, W, H);
  const pw = 1020, ph = 620, px = (W - pw) / 2 + (G.panelShiftX || 0), py = (H - ph) / 2;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(40,30,54,0.94)', radius: 18 });
  text(ctx, '🎒  Pack, Upgrades & Crafting', px + 30, py + 46, { size: 27, weight: 900, color: '#ffe9b0' });
  text(ctx, `◉ ${G.embers} embers`, px + pw - 30, py + 46, { size: 20, align: 'right', weight: 900, color: '#ffd97a' });
  // Items grid
  text(ctx, 'Carried', px + 30, py + 84, { size: 17, weight: 900, color: '#bfe3d8' });
  const owned = Object.entries(G.inventory).filter(([, n]) => n > 0);
  owned.forEach(([id, n], i) => {
    const item = ITEMS[id];
    const gx = px + 30 + (i % 4) * 128, gy = py + 100 + Math.floor(i / 4) * 104;
    const hover = G.mouse.x >= gx && G.mouse.x <= gx + 118 && G.mouse.y >= gy && G.mouse.y <= gy + 94;
    G.buttons.push({ id: 'item:' + id, x: gx, y: gy, w: 118, h: 94 });
    panel(ctx, gx, gy, 118, 94, { fill: hover ? 'rgba(246,231,200,0.20)' : 'rgba(246,231,200,0.09)', radius: 12 });
    text(ctx, item.icon, gx + 59, gy + 40, { size: 27, align: 'center', weight: 900, color: item.color });
    text(ctx, item.name, gx + 59, gy + 64, { size: 13.5, align: 'center', weight: 800, color: '#fff6e0' });
    text(ctx, '× ' + n + (item.heal ? ' · click to eat' : ''), gx + 59, gy + 83, { size: 12.5, align: 'center', weight: 700, color: '#e8d3a8' });
  });
  if (!owned.length) wrapText(ctx, 'Your pack is empty. Gather apples, herbs, ore and fish along the roads.', px + 30, py + 130, 470, 22, { size: 15.5, weight: 600, color: '#e8d3a8' });
  const sel = G.selectedItem && ITEMS[G.selectedItem];
  if (sel) wrapText(ctx, sel.name + ' — ' + sel.desc, px + 30, py + ph - 58, 500, 21, { size: 15, weight: 600, color: '#c9b8d8' });
  // Upgrades
  const ux = px + 560;
  text(ctx, 'Upgrades (click to buy)', ux, py + 84, { size: 17, weight: 900, color: '#bfe3d8' });
  UPGRADES.forEach((up, i) => {
    const lvl = G.upgrades[up.id] || 0;
    const uy = py + 98 + i * 50;
    const maxed = lvl >= up.max;
    const cost = maxed ? null : up.costs[lvl];
    const afford = cost !== null && G.embers >= cost;
    G.buttons.push({ id: 'upgrade:' + up.id, x: ux, y: uy, w: 430, h: 44 });
    panel(ctx, ux, uy, 430, 44, { fill: maxed ? 'rgba(120,190,140,0.16)' : afford ? 'rgba(242,181,68,0.16)' : 'rgba(246,231,200,0.07)', radius: 11 });
    text(ctx, up.name, ux + 16, uy + 20, { size: 16, weight: 800, color: '#fff6e0' });
    text(ctx, up.desc, ux + 16, uy + 37, { size: 13, weight: 600, color: '#c9b8d8' });
    for (let s = 0; s < up.max; s++) circle(ctx, ux + 300 + s * 20, uy + 22, 7, s < lvl ? '#ffd97a' : 'rgba(246,231,200,0.3)');
    text(ctx, maxed ? 'MAX' : `◉ ${cost}`, ux + 414, uy + 28, { size: 16, align: 'right', weight: 900, color: maxed ? '#a8e0b8' : afford ? '#ffd97a' : '#9a8aa8' });
  });
  // Crafting
  const cy = py + 98 + UPGRADES.length * 50 + 12;
  text(ctx, 'Crafting (click to cook)', ux, cy, { size: 17, weight: 900, color: '#bfe3d8' });
  RECIPES.forEach((recipe, i) => {
    const ry = cy + 12 + i * 42;
    const can = Object.entries(recipe.needs).every(([id, n]) => (G.inventory[id] || 0) >= n);
    G.buttons.push({ id: 'craft:' + recipe.id, x: ux, y: ry, w: 430, h: 38 });
    panel(ctx, ux, ry, 430, 38, { fill: can ? 'rgba(46,143,134,0.25)' : 'rgba(246,231,200,0.06)', radius: 10 });
    const needs = Object.entries(recipe.needs).map(([id, n]) => `${ITEMS[id].name} ×${n}`).join(' + ');
    text(ctx, `${recipe.name}  ←  ${needs}`, ux + 16, ry + 25, { size: 14.5, weight: 700, color: can ? '#fff6e0' : '#9a8aa8' });
  });
  button(ctx, G, px + 30, py + ph - 52, 170, 40, 'Close (Tab)', 'close-panel');
}
export function drawJournal(ctx, W, H, G) {
  dimmed(ctx, W, H);
  const pw = 1020, ph = 620, px = (W - pw) / 2, py = (H - ph) / 2;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(40,30,54,0.97)', radius: 18 });
  text(ctx, '📖  Journal of the Seven Roads', px + 30, py + 46, { size: 27, weight: 900, color: '#ffe9b0' });
  const tabs = [['quests', 'Quests'], ['codex', 'Codex & Lore'], ['achievements', 'Achievements']];
  tabs.forEach(([id, label], i) => {
    const tx = px + 30 + i * 190;
    G.buttons.push({ id: 'tab:' + id, x: tx, y: py + 64, w: 178, h: 40 });
    panel(ctx, tx, py + 64, 178, 40, { fill: G.journalTab === id ? 'rgba(242,181,68,0.85)' : 'rgba(246,231,200,0.12)', radius: 11 });
    text(ctx, label, tx + 89, py + 90, { size: 16.5, align: 'center', weight: 900, color: G.journalTab === id ? '#2b2135' : '#f6e7c8', shadow: G.journalTab !== id });
  });
  const bodyY = py + 128;
  if (G.journalTab === 'quests') {
    text(ctx, 'Main quest — carry the light along the Seven Roads', px + 30, bodyY, { size: 17, weight: 900, color: '#ffd97a' });
    MAIN_QUESTS.forEach((q, i) => {
      const done = i < G.mainIdx, current = i === G.mainIdx;
      const colY = bodyY + 26 + (i % 7) * 34, colX = px + 30 + Math.floor(i / 7) * 490;
      text(ctx, done ? '✓' : current ? '◆' : '·', colX + 8, colY, { size: 17, align: 'center', weight: 900, color: done ? '#a8e0b8' : current ? '#ffd97a' : '#9a8aa8' });
      text(ctx, `${i + 1}. ${q.title}`, colX + 28, colY, { size: 15.5, weight: current ? 900 : 600, color: done ? '#a8c8b0' : current ? '#fff6e0' : '#c9b8d8' });
    });
    const sy = bodyY + 282;
    text(ctx, 'Side quests — talk to the people of the vale', px + 30, sy, { size: 17, weight: 900, color: '#bfe3d8' });
    SIDE_QUESTS.forEach((q, i) => {
      const state = G.sideQuests[q.id] || 'unknown';
      const colY = sy + 26 + (i % 8) * 30, colX = px + 30 + Math.floor(i / 8) * 490;
      const icon = state === 'done' ? '✓' : state === 'active' ? '◆' : '·';
      const color = state === 'done' ? '#a8e0b8' : state === 'active' ? '#7ad8c8' : '#9a8aa8';
      text(ctx, icon, colX + 8, colY, { size: 16, align: 'center', weight: 900, color });
      text(ctx, q.title + (state === 'active' ? ' — ' + q.text : ''), colX + 28, colY,
        { size: 14.5, weight: state === 'active' ? 800 : 600, color: state === 'unknown' ? '#9a8aa8' : '#f6e7c8' });
    });
  } else if (G.journalTab === 'codex') {
    const discoveredLore = LORE.slice(0, 2 + Math.min(LORE.length - 2, G.discovered.size));
    discoveredLore.forEach((entry, i) => {
      const colX = px + 30 + (i % 2) * 490, colY = bodyY + Math.floor(i / 2) * 104;
      text(ctx, '✦ ' + entry.title, colX, colY, { size: 16.5, weight: 900, color: '#ffe9b0' });
      wrapText(ctx, entry.text, colX, colY + 24, 460, 20, { size: 14.5, weight: 600, color: '#e8d3a8' });
    });
    text(ctx, `Discover landmarks to unlock more of the codex (${G.discovered.size}/${LANDMARKS.length}).`,
      px + 30, py + ph - 76, { size: 15, weight: 700, color: '#c9b8d8' });
  } else {
    ACHIEVEMENTS.forEach((a, i) => {
      const got = G.achievements.has(a.id);
      const colX = px + 30 + (i % 3) * 330, colY = bodyY + Math.floor(i / 3) * 82;
      panel(ctx, colX, colY - 24, 314, 70, { fill: got ? 'rgba(242,181,68,0.18)' : 'rgba(246,231,200,0.06)', radius: 12 });
      text(ctx, got ? '🏆' : '☆', colX + 26, colY + 8, { size: 24, align: 'center', shadow: false });
      text(ctx, a.name, colX + 52, colY - 2, { size: 15.5, weight: 900, color: got ? '#ffe9b0' : '#9a8aa8' });
      wrapText(ctx, a.desc, colX + 52, colY + 20, 248, 18, { size: 13, weight: 600, color: got ? '#e8d3a8' : '#8a7a98' });
    });
  }
  button(ctx, G, px + pw - 200, py + ph - 52, 170, 40, 'Close (J)', 'close-panel');
}
export function drawShop(ctx, W, H, G) {
  dimmed(ctx, W, H);
  const shop = G.shop;
  const pw = 760, ph = 560, px = (W - pw) / 2, py = (H - ph) / 2;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(40,30,54,0.97)', radius: 18 });
  text(ctx, '🛒  ' + shop.name, px + 30, py + 48, { size: 26, weight: 900, color: '#ffe9b0' });
  text(ctx, `You carry ◉ ${G.embers} embers`, px + pw - 30, py + 48, { size: 17, align: 'right', weight: 800, color: '#ffd97a' });
  text(ctx, 'Buy', px + 30, py + 90, { size: 17, weight: 900, color: '#bfe3d8' });
  shop.stock.forEach((id, i) => {
    const item = ITEMS[id];
    const iy = py + 106 + i * 62;
    G.buttons.push({ id: 'buy:' + id, x: px + 30, y: iy, w: 430, h: 54 });
    const afford = G.embers >= item.price;
    panel(ctx, px + 30, iy, 430, 54, { fill: afford ? 'rgba(242,181,68,0.14)' : 'rgba(246,231,200,0.06)', radius: 11 });
    text(ctx, item.icon, px + 58, iy + 37, { size: 24, align: 'center', weight: 900, color: item.color });
    text(ctx, item.name, px + 92, iy + 24, { size: 16.5, weight: 800, color: '#fff6e0' });
    text(ctx, item.desc, px + 92, iy + 44, { size: 13, weight: 600, color: '#c9b8d8' });
    text(ctx, `◉ ${item.price}`, px + 444, iy + 34, { size: 17, align: 'right', weight: 900, color: afford ? '#ffd97a' : '#9a8aa8' });
  });
  text(ctx, 'Sell (click an item)', px + 500, py + 90, { size: 17, weight: 900, color: '#bfe3d8' });
  const sellable = Object.entries(G.inventory).filter(([id, n]) => n > 0 && ITEMS[id].price > 0);
  sellable.slice(0, 7).forEach(([id, n], i) => {
    const item = ITEMS[id];
    const iy = py + 106 + i * 52;
    G.buttons.push({ id: 'sell:' + id, x: px + 500, y: iy, w: 230, h: 45 });
    panel(ctx, px + 500, iy, 230, 45, { fill: 'rgba(46,143,134,0.18)', radius: 10 });
    text(ctx, `${item.name} ×${n}`, px + 516, iy + 29, { size: 14.5, weight: 800, color: '#fff6e0' });
    text(ctx, `+◉ ${Math.floor(item.price * 0.6)}`, px + 714, iy + 29, { size: 15, align: 'right', weight: 900, color: '#a8e0b8' });
  });
  if (!sellable.length) wrapText(ctx, 'Nothing to sell yet. Fish, ore and honey fetch good prices.', px + 500, py + 130, 220, 21, { size: 14.5, weight: 600, color: '#c9b8d8' });
  wrapText(ctx, 'Upgrades for boots, cart, boat and glider live in your pack (Tab) — any shopkeeper will fit them.', px + 30, py + ph - 78, 690, 21, { size: 14.5, weight: 600, color: '#c9b8d8' });
  button(ctx, G, px + pw - 200, py + ph - 52, 170, 40, 'Leave shop', 'close-panel');
}
export function drawPause(ctx, W, H, G) {
  dimmed(ctx, W, H);
  const pw = 460, ph = 520, px = (W - pw) / 2, py = (H - ph) / 2;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(40,30,54,0.97)', radius: 18 });
  text(ctx, '🏮 Lantern Vale', px + pw / 2, py + 58, { size: 30, align: 'center', weight: 900, color: '#ffe9b0' });
  text(ctx, 'The Seven Roads · paused', px + pw / 2, py + 86, { size: 15.5, align: 'center', weight: 700, color: '#c9b8d8' });
  const items = [
    ['resume', '▶  Continue'], ['map', '🗺  Map'], ['inv', '🎒  Pack & upgrades'],
    ['journal', '📖  Journal'], ['help', '❓  How to play'], ['settings', '⚙  Settings'],
    ['save', '💾  Save now'], ['title', '🏠  Title screen'],
  ];
  items.forEach(([id, label], i) => {
    button(ctx, G, px + 60, py + 112 + i * 48, pw - 120, 40, label, 'pause:' + id, { size: 17 });
  });
}
export function drawHelp(ctx, W, H, G) {
  dimmed(ctx, W, H);
  const pw = 880, ph = 620, px = (W - pw) / 2, py = (H - ph) / 2;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(40,30,54,0.97)', radius: 18 });
  text(ctx, '❓  How to play Lantern Vale', px + 32, py + 48, { size: 27, weight: 900, color: '#ffe9b0' });
  wrapText(ctx, 'You are the new Lantern Keeper. The Seven Roads are dimming: carry the light from Port Lantern across farmland, pine forest, lake, canyon, snow peak and ash caldera to the Shrine of the First Lantern. Cross the world on foot, by horse cart, by sailboat and by glider. Follow the dotted gold route, discover landmarks, help the people of the vale, and choose what the light is for.',
    px + 32, py + 82, pw - 64, 23, { size: 16, weight: 600, color: '#f6e7c8' });
  HELP_LINES.forEach(([key, desc], i) => {
    const colX = px + 32 + (i % 2) * 430, colY = py + 196 + Math.floor(i / 2) * 44;
    panel(ctx, colX, colY - 24, 150, 34, { fill: 'rgba(242,181,68,0.85)', radius: 8 });
    text(ctx, key, colX + 75, colY - 1, { size: 14.5, align: 'center', weight: 900, color: '#2b2135', shadow: false });
    wrapText(ctx, desc, colX + 162, colY - 6, 252, 18, { size: 14, weight: 600, color: '#e8d3a8' });
  });
  wrapText(ctx, 'Modes: the story campaign, free roam after any ending, four time-trial races (foot / cart / sail / glider), a seeded daily shard challenge, photo mode (P), and New Game+ with your upgrades kept. Progress saves automatically in your browser.',
    px + 32, py + ph - 92, pw - 64, 22, { size: 15, weight: 600, color: '#c9b8d8' });
  button(ctx, G, px + pw - 200, py + ph - 52, 168, 40, 'Close', 'close-panel');
}
export function drawSettings(ctx, W, H, G) {
  dimmed(ctx, W, H);
  const pw = 560, ph = 480, px = (W - pw) / 2, py = (H - ph) / 2;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(40,30,54,0.97)', radius: 18 });
  text(ctx, '⚙  Settings', px + 32, py + 52, { size: 27, weight: 900, color: '#ffe9b0' });
  const rows = [
    ['music', 'Music & sound', G.settings.sound ? 'On' : 'Off'],
    ['volume', 'Volume', Math.round(G.settings.volume * 100) + '%'],
    ['quality', 'Effects quality', G.settings.quality],
    ['shake', 'Camera shake', G.settings.shake ? 'On' : 'Off'],
    ['labels', 'Landmark labels', G.settings.labels ? 'On' : 'Off'],
  ];
  rows.forEach(([id, label, value], i) => {
    const ry = py + 92 + i * 58;
    text(ctx, label, px + 32, ry + 26, { size: 17.5, weight: 800, color: '#f6e7c8' });
    button(ctx, G, px + pw - 192, ry, 160, 40, value, 'setting:' + id, { size: 16 });
  });
  wrapText(ctx, 'Click a value to change it. Settings and progress are stored locally in your browser — no account, no network.',
    px + 32, py + ph - 86, pw - 64, 22, { size: 15, weight: 600, color: '#c9b8d8' });
  button(ctx, G, px + pw - 200, py + ph - 52, 168, 40, 'Close', 'close-panel');
}
export function drawRaceBoard(ctx, W, H, G) {
  dimmed(ctx, W, H);
  const pw = 820, ph = 560, px = (W - pw) / 2, py = (H - ph) / 2;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(40,30,54,0.97)', radius: 18 });
  text(ctx, '🏁  Time Trials & Daily Challenge', px + 32, py + 50, { size: 26, weight: 900, color: '#ffe9b0' });
  RACES.forEach((race, i) => {
    const ry = py + 86 + i * 78;
    const best = G.bestTimes[race.id];
    panel(ctx, px + 32, ry, pw - 64, 66, { fill: 'rgba(246,231,200,0.09)', radius: 12 });
    text(ctx, { foot: '🚶', cart: '🐴', boat: '⛵', glider: '🪂' }[race.mode], px + 70, ry + 44, { size: 30, align: 'center', shadow: false });
    text(ctx, race.name, px + 112, ry + 30, { size: 18.5, weight: 900, color: '#fff6e0' });
    text(ctx, `${race.pts.length} checkpoints · par ${fmtClock(race.par)}${best ? ' · your best ' + fmtClock(best) : ''}`,
      px + 112, ry + 54, { size: 14.5, weight: 700, color: '#c9b8d8' });
    button(ctx, G, px + pw - 192, ry + 13, 140, 40, 'Start race', 'race:' + race.id, { primary: true, size: 16 });
  });
  const dy = py + 86 + RACES.length * 78 + 10;
  panel(ctx, px + 32, dy, pw - 64, 66, { fill: 'rgba(46,143,134,0.22)', radius: 12 });
  text(ctx, '☀', px + 70, dy + 44, { size: 28, align: 'center', shadow: false });
  text(ctx, 'Daily Challenge (seeded by today’s date)', px + 112, dy + 30, { size: 18.5, weight: 900, color: '#fff6e0' });
  text(ctx, G.daily && G.daily.active ? `Running: ${G.daily.got}/${G.daily.goal} shards, ${fmtClock(Math.max(0, G.daily.left))} left`
    : `Gather ${G.dailyGoal} lantern shards before the timer ends. Same challenge for every keeper today.`,
    px + 112, dy + 54, { size: 14.5, weight: 700, color: '#bfe8f2' });
  button(ctx, G, px + pw - 192, dy + 13, 140, 40, G.daily && G.daily.active ? 'Running…' : 'Start daily', 'daily', { primary: true, size: 16 });
  button(ctx, G, px + pw - 200, py + ph - 52, 168, 40, 'Close', 'close-panel');
}
export function drawFinaleChoice(ctx, W, H, G) {
  ctx.fillStyle = 'rgba(18,10,28,0.55)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 520, 92, 1040, 150, { fill: 'rgba(40,26,48,0.95)', radius: 18 });
  text(ctx, '🏮  What the Light Is For', W / 2, 142, { size: 34, align: 'center', weight: 900, color: '#ffe9b0' });
  wrapText(ctx, 'Ember steps back. The First Lantern burns steady, waiting. Twelve shards sing in your pack. Choose, Keeper — the vale will remember.',
    W / 2 - 460, 176, 920, 24, { size: 17, align: 'center', weight: 600, color: '#f6e7c8' });
  const choices = [
    ['dawn', '🌅  DAWN', 'Feed every shard to the flame.\nThe Seven Roads blaze with sunrise,\nfor everyone, all at once.'],
    ['dusk', '🌙  DUSK', 'Dim the flame to a coal.\nNight returns as a friend:\nfireflies, stars, lit windows.'],
    ['road', '🛤  THE OPEN ROAD', 'Hang the lantern on your cart.\nThe light will travel, and every\ntown will take its turn keeping it.'],
  ];
  choices.forEach(([id, title, body], i) => {
    const cx = W / 2 - 500 + i * 340;
    G.buttons.push({ id: 'ending:' + id, x: cx, y: 300, w: 320, h: 240 });
    const hover = G.mouse.x >= cx && G.mouse.x <= cx + 320 && G.mouse.y >= 300 && G.mouse.y <= 540;
    panel(ctx, cx, 300, 320, 240, { fill: hover ? 'rgba(90,62,20,0.96)' : 'rgba(40,30,54,0.95)', radius: 18 });
    text(ctx, title, cx + 160, 356, { size: 23, align: 'center', weight: 900, color: '#ffe9b0' });
    body.split('\n').forEach((line, li) => {
      text(ctx, line, cx + 160, 402 + li * 27, { size: 16, align: 'center', weight: 600, color: '#f6e7c8' });
    });
    text(ctx, 'Click to choose', cx + 160, 512, { size: 14.5, align: 'center', weight: 800, color: '#c9b8d8' });
  });
}
export function drawEnding(ctx, W, H, G) {
  ctx.fillStyle = 'rgba(14,10,26,0.62)'; ctx.fillRect(0, 0, W, H);
  const pw = 920, ph = 480, px = (W - pw) / 2, py = (H - ph) / 2;
  panel(ctx, px, py, pw, ph, { fill: 'rgba(40,28,52,0.97)', radius: 20 });
  text(ctx, '🏮', W / 2, py + 84, { size: 52, align: 'center', shadow: false });
  text(ctx, G.ending.title, W / 2, py + 140, { size: 34, align: 'center', weight: 900, color: '#ffe9b0' });
  wrapText(ctx, G.ending.text, px + 70, py + 186, pw - 140, 27, { size: 18, align: 'center', weight: 600, color: '#f6e7c8' });
  const stats = `Landmarks ${G.discovered.size}/${LANDMARKS.length} · Shrines ${G.shrinesLit.size}/${SHRINES.length} · ` +
    `Shards ${G.world.shards.filter(s => s.taken).length}/60 · Days ${G.day} · Embers ${G.embers}`;
  text(ctx, stats, W / 2, py + ph - 128, { size: 16, align: 'center', weight: 800, color: '#bfe3d8' });
  button(ctx, G, W / 2 - 330, py + ph - 92, 300, 52, '🌄  Free roam the vale', 'ending:roam', { primary: true, size: 18 });
  button(ctx, G, W / 2 + 30, py + ph - 92, 300, 52, '↻  New Game+ (keep upgrades)', 'ending:ngplus', { size: 17 });
}
export function drawPhotoFrame(ctx, W, H, G) {
  ctx.strokeStyle = 'rgba(255,246,224,0.9)'; ctx.lineWidth = 3;
  const m = 34, len = 64;
  for (const [x, y, dx, dy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(x + dx * len, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * len);
    ctx.stroke();
  }
  panel(ctx, W / 2 - 330, H - 86, 660, 52, { fill: 'rgba(28,20,42,0.88)', radius: 14 });
  text(ctx, '📷 Photo mode — WASD pan · wheel zoom · P / Esc to exit · the vale poses for you',
    W / 2, H - 53, { size: 16.5, align: 'center', weight: 800, color: '#ffe9b0' });
}

// ---------------------------------------------------------------------------
// Title screen: the vale itself, golden, behind the name.
// ---------------------------------------------------------------------------
export function drawTitle(ctx, W, H, G) {
  // Soft darkening at the edges so type sits on the painting.
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(24,16,44,0.42)');
  grad.addColorStop(0.45, 'rgba(24,16,44,0.05)');
  grad.addColorStop(1, 'rgba(24,16,44,0.55)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  text(ctx, '🏮', W / 2, 108, { size: 54, align: 'center', shadow: false });
  text(ctx, 'LANTERN VALE', W / 2, 178, { size: 84, align: 'center', weight: 900, color: '#fff6e0' });
  text(ctx, '— The Seven Roads —', W / 2, 222, { size: 30, align: 'center', weight: 700, color: '#ffd97a' });
  text(ctx, 'An open world crossed on foot, by horse cart, by sailboat and by glider.',
    W / 2, 258, { size: 18.5, align: 'center', weight: 600, color: '#f6e7c8' });
  const bx = W / 2 - 190;
  const items = [
    ['new', G.hasSave ? '🌄  New journey' : '🌄  Begin the journey', true],
    ...(G.hasSave ? [['continue', '▶  Continue', false]] : []),
    ['roam', '🗺  Free roam', false],
    ['races', '🏁  Time trials & daily', false],
    ['help', '❓  How to play', false],
    ['settings', '⚙  Settings', false],
  ];
  items.forEach(([id, label, primary], i) => {
    button(ctx, G, bx, 292 + i * 58, 380, 48, label, 'title:' + id, { primary, size: 19 });
  });
  text(ctx, 'WASD walk · E talk & drive · M map · Tab pack · J journal · P photo',
    W / 2, H - 64, { size: 16, align: 'center', weight: 700, color: '#e8d3a8' });
  text(ctx, 'Harbor town · farmland · pine forest · lake & marsh · desert canyon · snow peak · volcano shrine',
    W / 2, H - 36, { size: 15, align: 'center', weight: 600, color: 'rgba(246,231,200,0.85)' });
}
