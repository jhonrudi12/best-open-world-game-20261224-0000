// LANTERN VALE — The Seven Roads
// util.js — deterministic random, math, geometry and canvas helpers.
// Everything in the game is procedural: no libraries, no network, no assets.

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
export const dist2 = (ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay; return dx * dx + dy * dy; };
export const angleTo = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax);
export function angleLerp(a, b, t) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return a + d * clamp(t, 0, 1);
}
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInOut = (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

// Mulberry32: small, fast, seedable — the whole vale is grown from one seed,
// so every player explores the same hand-tuned-but-procedurally-dressed world.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  const next = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (a, b) => a + next() * (b - a);
  next.int = (a, b) => Math.floor(next.range(a, b + 1));
  next.pick = (arr) => arr[Math.floor(next() * arr.length)];
  next.chance = (p) => next() < p;
  next.sign = () => next() < 0.5 ? -1 : 1;
  return next;
}

// Value noise over a hashed lattice, used for ground mottling, tree density,
// cloud shadows and the height feel of the hills.
export function hash2(x, y, seed = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function valueNoise(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function fbm(x, y, seed = 0, octaves = 4) {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq, seed + i * 101);
    norm += amp; amp *= 0.5; freq *= 2.03;
  }
  return sum / norm;
}

export function pointInEllipse(px, py, cx, cy, rx, ry) {
  const dx = (px - cx) / rx, dy = (py - cy) / ry;
  return dx * dx + dy * dy <= 1;
}
export function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
export function distToPolyline(px, py, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distToSegment(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d < best) best = d;
  }
  return best;
}
export function polylineLength(pts) {
  let n = 0;
  for (let i = 0; i < pts.length - 1; i++) n += dist(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
  return n;
}
export function pointAlongPolyline(pts, t) {
  const total = polylineLength(pts);
  let want = clamp(t, 0, 1) * total;
  for (let i = 0; i < pts.length - 1; i++) {
    const seg = dist(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (want <= seg) {
      const k = seg ? want / seg : 0;
      return [lerp(pts[i][0], pts[i + 1][0], k), lerp(pts[i][1], pts[i + 1][1], k)];
    }
    want -= seg;
  }
  return pts[pts.length - 1].slice();
}

// Colour helpers: hex <-> rgb, mixing, alpha, and a tiny named palette so
// every biome speaks the same warm storybook language.
export function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function mixHex(a, b, t) {
  const A = hexRgb(a), B = hexRgb(b);
  const c = A.map((v, i) => Math.round(lerp(v, B[i], clamp(t, 0, 1))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
export function rgba(hex, alpha) {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}
export const PALETTE = {
  ink: '#2b2135', parchment: '#f6e7c8', parchmentDim: '#e8d3a8', gold: '#f2b544',
  ember: '#ff8a3d', lantern: '#ffd97a', teal: '#2e8f86', deepTeal: '#175e63',
  plum: '#5b3a6e', rose: '#d96a7b', sky: '#9fd8e8', cream: '#fff6e0',
  bark: '#6b4632', stone: '#8d8a96', moss: '#5f8f4e',
};

// Canvas helpers shared by the world painter, the entity renderer and the HUD.
export function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
export function panel(ctx, x, y, w, h, opts = {}) {
  const { fill = 'rgba(32,24,44,0.82)', stroke = 'rgba(246,231,200,0.55)', radius = 14, lineWidth = 1.5 } = opts;
  ctx.save();
  ctx.shadowColor = 'rgba(10,6,20,0.45)';
  ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
  roundRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill; ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke();
  roundRect(ctx, x + 4, y + 4, w - 8, h - 8, Math.max(4, radius - 4));
  ctx.strokeStyle = 'rgba(246,231,200,0.16)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
}
export function text(ctx, str, x, y, opts = {}) {
  const { size = 16, color = PALETTE.parchment, align = 'left', weight = 600,
    font = 'Georgia, "Times New Roman", serif', alpha = 1, shadow = true, baseline = 'alphabetic' } = opts;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align; ctx.textBaseline = baseline;
  if (shadow) { ctx.shadowColor = 'rgba(12,8,24,0.65)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2; }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.restore();
}
export function wrapText(ctx, str, x, y, maxWidth, lineHeight, opts = {}) {
  const words = String(str).split(/\s+/);
  const lines = [];
  let line = '';
  ctx.save();
  ctx.font = `${opts.weight || 500} ${opts.size || 16}px ${opts.font || 'Georgia, serif'}`;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; }
    else line = test;
  }
  if (line) lines.push(line);
  ctx.restore();
  lines.forEach((l, i) => text(ctx, l, x, y + i * lineHeight, opts));
  return lines.length;
}
export function bar(ctx, x, y, w, h, frac, fill, back = 'rgba(20,14,32,0.72)') {
  ctx.save();
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = back; ctx.fill();
  const fw = Math.max(0, Math.min(1, frac)) * (w - 4);
  if (fw > 2) {
    roundRect(ctx, x + 2, y + 2, fw, h - 4, (h - 4) / 2);
    const grad = ctx.createLinearGradient(x, y, x + w, y);
    grad.addColorStop(0, fill); grad.addColorStop(1, mixHex(fill.startsWith('#') ? fill : '#f2b544', '#ffffff', 0.35));
    ctx.fillStyle = grad; ctx.fill();
  }
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.strokeStyle = 'rgba(246,231,200,0.5)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
}
export function ellipse(ctx, x, y, rx, ry, fill) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fillStyle = fill; ctx.fill();
}
export function circle(ctx, x, y, r, fill) { ellipse(ctx, x, y, r, r, fill); }
export function shadowBlob(ctx, x, y, rx, ry, alpha = 0.28) {
  ellipse(ctx, x, y, rx, ry, `rgba(24,16,38,${alpha})`);
}
export function fmtTime(hours) {
  const h = Math.floor(hours) % 24, m = Math.floor((hours % 1) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
export function fmtClock(seconds) {
  const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
export function compassPoint(angle) {
  const names = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
  const idx = Math.round(((angle % TAU) + TAU) % TAU / (TAU / 8)) % 8;
  return names[idx];
}
export function todaySeed(date = new Date()) {
  return date.getFullYear() * 372 + (date.getMonth() + 1) * 31 + date.getDate();
}
export function store(key, value) {
  try {
    if (value === undefined) {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    }
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch { return null; }
  return value;
}
