// LANTERN VALE — world.js
// Grows the vale from its seed: terrain queries, buildings, vegetation,
// collectibles, gather nodes, wisps — and paints the great ground canvas
// (regions, fields, roads, river, lake, sea) that the camera glides over.

import { WORLD, SEA_Y, LAKE, RIVER, RIVER_WIDTH, REGIONS, ROADS, TOWNS, LANDMARKS, SHRINES } from './data.js';
import { clamp, lerp, dist, distToPolyline, pointInEllipse, makeRng, fbm, mixHex, rgba, TAU } from './util.js';

export const GROUND_SCALE = 0.5; // ground canvas is half world resolution

export function regionAt(x, y) {
  let best = REGIONS[0], bestScore = Infinity;
  for (const r of REGIONS) {
    const dx = (x - r.x) / r.rx, dy = (y - r.y) / r.ry;
    const score = dx * dx + dy * dy;
    if (score < bestScore) { bestScore = score; best = r; }
  }
  return best;
}
export function isSea(x, y) {
  // The southern sea, with a wavy shoreline; the west has a cliff bay.
  const shore = SEA_Y + Math.sin(x * 0.0016) * 90 + Math.sin(x * 0.004) * 36;
  if (y > shore) return true;
  if (x < 300 + Math.sin(y * 0.002) * 70 && y > 1500) return true;
  return false;
}
export function isLake(x, y) { return pointInEllipse(x, y, LAKE.x, LAKE.y, LAKE.rx, LAKE.ry); }
export function riverDist(x, y) { return distToPolyline(x, y, RIVER); }
export function isWater(x, y) {
  if (isSea(x, y) || isLake(x, y)) return true;
  if (riverDist(x, y) < RIVER_WIDTH / 2) return true;
  // Silverthread Falls plunge pool.
  if (dist(x, y, 2380, 1660) < 120) return true;
  return false;
}
export function roadDist(x, y) {
  let best = Infinity;
  for (const road of ROADS) best = Math.min(best, distToPolyline(x, y, road.pts));
  return best;
}
export function onRoad(x, y) { return roadDist(x, y) < 46; }
export function onBridge(x, y) {
  // Three-Arch Bridge carries the South Road over the river; a plank bridge
  // crosses the falls stream; the Mere Road causeway crosses the marsh.
  if (dist(x, y, 3400, 2760) < 150) return true;
  if (dist(x, y, 2380, 1620) < 90) return true;
  if (dist(x, y, 3520, 1900) < 130) return true;
  return false;
}
export function elevation(x, y) {
  // A gentle height feel: peaks north-east, caldera rim, coastal cliffs.
  let e = fbm(x * 0.0006, y * 0.0006, 41, 3) * 0.5;
  e += Math.max(0, 1 - dist(x, y, 4380, 560) / 900) * 1.4;   // Frostspire
  e += Math.max(0, 1 - dist(x, y, 2920, 560) / 800) * 1.1;   // caldera
  e += Math.max(0, 1 - dist(x, y, 4520, 2820) / 620) * 0.8;  // mesa
  e += Math.max(0, 1 - x / 700) * 0.5;                        // cliffs
  if (isWater(x, y)) e = -0.4;
  return e;
}
export function terrainAt(x, y) {
  if (isWater(x, y)) return isSea(x, y) ? 'sea' : 'water';
  const r = regionAt(x, y);
  if (onRoad(x, y) || onBridge(x, y)) return 'road';
  if (r.id === 'peak') return 'snow';
  if (r.id === 'canyon') return 'sand';
  if (r.id === 'marsh') return 'marsh';
  if (r.id === 'caldera') return 'ash';
  if (y > SEA_Y - 190) return 'beach';
  return 'grass';
}

// ---------------------------------------------------------------------------
// World generation: everything placed once, deterministically.
// ---------------------------------------------------------------------------
export function generateWorld() {
  const rng = makeRng(WORLD.seed);
  const world = {
    buildings: [], trees: [], rocks: [], flowers: [], lamps: [], stalls: [],
    shards: [], acorns: [], nodes: [], wisps: [], boats: [], crates: [],
    fences: [], haystacks: [], signs: [], fireflies: [],
  };

  // Buildings: ring streets around each town heart, avoiding roads/water.
  for (const town of TOWNS) {
    let placed = 0, guard = 0;
    while (placed < town.houses && guard++ < 900) {
      const a = rng.range(0, TAU);
      const rad = Math.pow(rng(), 0.6) * town.radius;
      const x = town.x + Math.cos(a) * rad * 1.25;
      const y = town.y + Math.sin(a) * rad * 0.85;
      if (isWater(x, y) || roadDist(x, y) < 104) continue;
      if (world.buildings.some(b => dist(x, y, b.x, b.y) < 105)) continue;
      if (LANDMARKS.some(l => dist(x, y, l.x, l.y) < 120)) continue;
      world.buildings.push({
        x, y, w: rng.range(64, 104), h: rng.range(52, 84), tall: rng.range(46, 88),
        roof: rng.pick(town.roof), wall: rng.pick(town.wall), style: town.style,
        seed: rng.int(1, 99999), chimney: rng.chance(0.7), lit: rng.chance(0.8),
      });
      placed++;
    }
    // Market stalls and lamps around the heart.
    for (let i = 0; i < (town.id === 'port' ? 10 : 5); i++) {
      const a = (i / 10) * TAU + rng.range(-0.2, 0.2);
      const x = town.x + Math.cos(a) * rng.range(90, 190);
      const y = town.y + Math.sin(a) * rng.range(70, 150);
      if (!isWater(x, y)) world.stalls.push({ x, y, color: rng.pick(['#c65b4e', '#2e8f86', '#f2b544', '#b5658a', '#4e7d96']), seed: rng.int(1, 9999) });
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      world.lamps.push({ x: town.x + Math.cos(a) * town.radius * 0.55, y: town.y + Math.sin(a) * town.radius * 0.42, town: true });
    }
  }
  // Road lanterns along every road — the lights Sable tends.
  for (const road of ROADS) {
    for (let i = 0; i < road.pts.length - 1; i++) {
      const [ax, ay] = road.pts[i], [bx, by] = road.pts[i + 1];
      const len = dist(ax, ay, bx, by);
      const steps = Math.floor(len / 330);
      for (let s = 1; s <= steps; s++) {
        const t = s / (steps + 1);
        const x = lerp(ax, bx, t) + (rng.chance(0.5) ? 52 : -52);
        const y = lerp(ay, by, t) + rng.range(-16, 16);
        if (!isWater(x, y)) world.lamps.push({ x, y, road: road.id });
      }
    }
    // A carved signpost where each road begins.
    world.signs.push({ x: road.pts[0][0] + 60, y: road.pts[0][1] + 30, name: road.name });
  }
  for (const shrine of SHRINES) world.lamps.push({ x: shrine.x, y: shrine.y, shrine: shrine.id });

  // Vegetation by biome density, kept off roads, water and doorsteps.
  const scatter = (count, accept, make) => {
    let placed = 0, guard = 0;
    while (placed < count && guard++ < count * 30) {
      const x = rng.range(120, WORLD.w - 120), y = rng.range(120, WORLD.h - 120);
      if (!accept(x, y)) continue;
      make(x, y); placed++;
    }
  };
  const clearOfTown = (x, y, d = 130) => !TOWNS.some(t => dist(x, y, t.x, t.y) < d)
    && !world.buildings.some(b => dist(x, y, b.x, b.y) < 74)
    && !LANDMARKS.some(l => dist(x, y, l.x, l.y) < 90);
  scatter(1500, (x, y) => {
    if (isWater(x, y) || onRoad(x, y) || !clearOfTown(x, y, 285)) return false;
    const r = regionAt(x, y);
    const density = { wilds: 0.95, coast: 0.5, port: 0.35, fields: 0.4, marsh: 0.45, canyon: 0.16, peak: 0.4, caldera: 0.12 }[r.id];
    return rng.chance(density) && fbm(x * 0.0011, y * 0.0011, 7, 3) > 0.34;
  }, (x, y) => {
    const r = regionAt(x, y);
    const kind = r.id === 'wilds' || r.id === 'peak' ? 'pine'
      : r.id === 'canyon' ? (rng.chance(0.7) ? 'cactus' : 'dead')
      : r.id === 'marsh' ? (rng.chance(0.5) ? 'reed' : 'willow')
      : r.id === 'caldera' ? 'dead'
      : r.id === 'fields' ? (rng.chance(0.6) ? 'apple' : 'oak')
      : (rng.chance(0.5) ? 'oak' : 'pine');
    world.trees.push({ x, y, kind, s: rng.range(0.75, 1.45), seed: rng.int(1, 99999), sway: rng.range(0, TAU) });
  });
  scatter(420, (x, y) => !isWater(x, y) && !onRoad(x, y) && clearOfTown(x, y, 90),
    (x, y) => world.rocks.push({ x, y, s: rng.range(0.5, 1.7), seed: rng.int(1, 99999), snowy: regionAt(x, y).id === 'peak' }));
  scatter(900, (x, y) => !isWater(x, y) && regionAt(x, y).id !== 'canyon' && regionAt(x, y).id !== 'peak',
    (x, y) => world.flowers.push({ x, y, color: rng.pick(['#f6e7c8', '#f2b544', '#d96a7b', '#b8a8e8', '#ffffff']), seed: rng.int(1, 9999) }));
  scatter(60, (x, y) => regionAt(x, y).id === 'fields' && !onRoad(x, y) && clearOfTown(x, y, 160),
    (x, y) => world.haystacks.push({ x, y, s: rng.range(0.8, 1.3) }));
  scatter(46, (x, y) => isSea(x, y) || isLake(x, y),
    (x, y) => world.boats.push({ x, y, a: rng.range(0, TAU), color: rng.pick(['#c65b4e', '#4e7d96', '#7a9e7e', '#c98a3d']), seed: rng.int(1, 9999) }));
  scatter(70, (x, y) => !isWater(x, y) && TOWNS.some(t => dist(x, y, t.x, t.y) < t.radius + 80),
    (x, y) => world.crates.push({ x, y, s: rng.range(0.7, 1.2), seed: rng.int(1, 9999) }));

  // Collectibles: 60 lantern shards along roads, shores and high places;
  // 24 golden acorns hidden in the wilds and orchards.
  const shardSpots = [];
  for (const road of ROADS) for (let i = 0; i < road.pts.length; i++) shardSpots.push(road.pts[i]);
  for (const l of LANDMARKS) shardSpots.push([l.x + rng.range(-160, 160), l.y + rng.range(-160, 160)]);
  let sid = 0;
  for (const [sx, sy] of shardSpots) {
    if (sid >= 60) break;
    const x = clamp(sx + rng.range(-190, 190), 90, WORLD.w - 90);
    const y = clamp(sy + rng.range(-190, 190), 90, WORLD.h - 90);
    if (isSea(x, y)) continue;
    world.shards.push({ id: 'shard-' + sid++, x, y, taken: false, phase: rng.range(0, TAU) });
  }
  while (world.shards.length < 60) {
    const x = rng.range(200, WORLD.w - 200), y = rng.range(200, WORLD.h - 300);
    if (!isSea(x, y)) world.shards.push({ id: 'shard-' + sid++, x, y, taken: false, phase: rng.range(0, TAU) });
  }
  scatter(24, (x, y) => !isWater(x, y) && ['wilds', 'fields', 'coast'].includes(regionAt(x, y).id),
    (x, y) => world.acorns.push({ id: 'acorn-' + world.acorns.length, x, y, taken: false, phase: rng.range(0, TAU) }));

  // Gather nodes: herbs, ore, apples, honey, wood, fishing spots.
  const nodeKinds = [
    { kind: 'herb', count: 34, regions: ['wilds', 'marsh', 'coast'] },
    { kind: 'ore', count: 26, regions: ['canyon', 'caldera', 'peak'] },
    { kind: 'apple', count: 22, regions: ['fields', 'port'] },
    { kind: 'honey', count: 14, regions: ['fields'] },
    { kind: 'wood', count: 26, regions: ['wilds', 'coast', 'fields'] },
  ];
  for (const spec of nodeKinds) {
    scatter(spec.count, (x, y) => !isWater(x, y) && !onRoad(x, y) && spec.regions.includes(regionAt(x, y).id),
      (x, y) => world.nodes.push({ id: spec.kind + '-' + world.nodes.length, kind: spec.kind, x, y, amount: rng.int(2, 4), respawn: 0, seed: rng.int(1, 9999) }));
  }
  const fishSpots = [[820, 3420], [3240, 2080], [3620, 2380], [3920, 2050], [3400, 2840], [2380, 1720],
    [520, 3180], [430, 1960], [3380, 3300], [2150, 3300], [1200, 3420], [3560, 1760]];
  for (const [x, y] of fishSpots) world.nodes.push({ id: 'fish-' + world.nodes.length, kind: 'fish', x, y, amount: 99, respawn: 0, seed: rng.int(1, 9999) });

  // Thorn wisps haunt the dimmer stretches: falls path, marsh, caldera, ruin.
  const wispHomes = [[2380, 1580], [2620, 1700], [2050, 1560], [3520, 1900], [3760, 1980], [3050, 1280],
    [2920, 640], [4020, 3220], [560, 1560], [1500, 1050], [3300, 660], [430, 2050]];
  for (let i = 0; i < 26; i++) {
    const home = wispHomes[i % wispHomes.length];
    world.wisps.push({
      id: 'wisp-' + i, x: home[0] + rng.range(-260, 260), y: home[1] + rng.range(-260, 260),
      hx: home[0], hy: home[1], hp: 3, phase: rng.range(0, TAU), vx: 0, vy: 0, state: 'drift', hurt: 0,
    });
  }
  for (let i = 0; i < 130; i++) {
    const x = rng.range(200, WORLD.w - 200), y = rng.range(200, WORLD.h - 300);
    world.fireflies.push({ x, y, phase: rng.range(0, TAU), r: rng.range(20, 90) });
  }
  return world;
}

// ---------------------------------------------------------------------------
// The ground canvas: painted once at half resolution, then blitted.
// ---------------------------------------------------------------------------
export function paintGround() {
  const cv = document.createElement('canvas');
  cv.width = WORLD.w * GROUND_SCALE; cv.height = WORLD.h * GROUND_SCALE;
  const ctx = cv.getContext('2d');
  const S = GROUND_SCALE;
  const rng = makeRng(WORLD.seed ^ 0x5eed);
  ctx.save(); ctx.scale(S, S);

  // Base meadow with broad tonal drift.
  const base = ctx.createLinearGradient(0, 0, 0, WORLD.h);
  base.addColorStop(0, '#6d9a5e'); base.addColorStop(0.55, '#7fae5c'); base.addColorStop(1, '#8ab06a');
  ctx.fillStyle = base; ctx.fillRect(0, 0, WORLD.w, WORLD.h);

  // Region washes: soft radial pools of biome colour.
  for (const r of REGIONS) {
    const g = ctx.createRadialGradient(r.x, r.y, 60, r.x, r.y, Math.max(r.rx, r.ry) * 1.25);
    g.addColorStop(0, rgba(r.ground, 0.95));
    g.addColorStop(0.65, rgba(r.ground2, 0.75));
    g.addColorStop(1, rgba(r.ground2, 0));
    ctx.fillStyle = g;
    ctx.save(); ctx.translate(r.x, r.y); ctx.scale(1, r.ry / r.rx); ctx.translate(-r.x, -r.y);
    ctx.beginPath(); ctx.arc(r.x, r.y, r.rx * 1.25, 0, TAU); ctx.fill(); ctx.restore();
  }
  // Mottling: thousands of soft dabs so no field reads flat.
  for (let i = 0; i < 5200; i++) {
    const x = rng.range(0, WORLD.w), y = rng.range(0, WORLD.h);
    const r = regionAt(x, y);
    const n = fbm(x * 0.0016, y * 0.0016, 13, 3);
    ctx.fillStyle = rgba(n > 0.52 ? r.ground : r.ground2, rng.range(0.10, 0.30));
    ctx.beginPath();
    ctx.ellipse(x, y, rng.range(24, 130), rng.range(14, 70), rng.range(0, TAU), 0, TAU);
    ctx.fill();
  }
  // Amberfields patchwork: ploughed and golden rectangles with hedgerows.
  for (let i = 0; i < 46; i++) {
    const x = 2150 + rng.range(-780, 780), y = 2920 + rng.range(-500, 500);
    if (isWater(x, y) || onRoad(x, y)) continue;
    const w = rng.range(150, 330), h = rng.range(90, 210), a = rng.pick([0, 0, 0.12, -0.1, Math.PI / 2]);
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = rng.pick(['#d9b85c', '#c8a84e', '#a8b95e', '#8aa34e', '#b98a52']);
    ctx.globalAlpha = 0.85; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.globalAlpha = 0.35; ctx.strokeStyle = '#6d7f3a'; ctx.lineWidth = 5;
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.globalAlpha = 0.22; ctx.strokeStyle = '#7a6438'; ctx.lineWidth = 3;
    for (let ly = -h / 2 + 14; ly < h / 2; ly += 17) { ctx.beginPath(); ctx.moveTo(-w / 2 + 6, ly); ctx.lineTo(w / 2 - 6, ly); ctx.stroke(); }
    ctx.restore(); ctx.globalAlpha = 1;
  }
  // Canyon strata bands and snow sparkle fields.
  for (let i = 0; i < 90; i++) {
    const x = 4250 + rng.range(-820, 820), y = 3050 + rng.range(-600, 600);
    ctx.strokeStyle = rgba(rng.pick(['#b56545', '#c47a4d', '#e8b878']), rng.range(0.25, 0.55));
    ctx.lineWidth = rng.range(6, 22);
    ctx.beginPath(); ctx.moveTo(x - rng.range(60, 220), y);
    ctx.quadraticCurveTo(x, y + rng.range(-30, 30), x + rng.range(60, 220), y + rng.range(-16, 16)); ctx.stroke();
  }
  for (let i = 0; i < 700; i++) {
    const x = 4250 + rng.range(-850, 850), y = 720 + rng.range(-640, 640);
    ctx.fillStyle = `rgba(255,255,255,${rng.range(0.25, 0.8)})`;
    ctx.fillRect(x, y, rng.range(2, 6), rng.range(2, 4));
  }
  // Caldera warm cracks.
  for (let i = 0; i < 60; i++) {
    const x = 2850 + rng.range(-700, 700), y = 620 + rng.range(-480, 480);
    ctx.strokeStyle = `rgba(255,138,61,${rng.range(0.15, 0.5)})`; ctx.lineWidth = rng.range(2, 5);
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + rng.range(-90, 90), y + rng.range(-40, 40));
    ctx.lineTo(x + rng.range(-160, 160), y + rng.range(-70, 70)); ctx.stroke();
  }

  // Beaches, then water: sea, lake, river — layered blues with shore foam.
  const waterPath = (draw) => { ctx.beginPath(); draw(); };
  ctx.fillStyle = '#e8d3a0';
  ctx.beginPath();
  ctx.moveTo(0, SEA_Y - 130);
  for (let x = 0; x <= WORLD.w; x += 130) ctx.lineTo(x, SEA_Y - 120 + Math.sin(x * 0.0016) * 90 + Math.sin(x * 0.004) * 36);
  ctx.lineTo(WORLD.w, WORLD.h); ctx.lineTo(0, WORLD.h); ctx.closePath(); ctx.fill();
  const seaGrad = ctx.createLinearGradient(0, SEA_Y - 60, 0, WORLD.h);
  seaGrad.addColorStop(0, '#5fb5c4'); seaGrad.addColorStop(0.35, '#2e8fa8'); seaGrad.addColorStop(1, '#175e7d');
  ctx.fillStyle = seaGrad;
  ctx.beginPath();
  ctx.moveTo(0, SEA_Y);
  for (let x = 0; x <= WORLD.w; x += 90) ctx.lineTo(x, SEA_Y + Math.sin(x * 0.0016) * 90 + Math.sin(x * 0.004) * 36);
  ctx.lineTo(WORLD.w, WORLD.h); ctx.lineTo(0, WORLD.h); ctx.closePath(); ctx.fill();
  // West bay.
  ctx.fillStyle = seaGrad;
  ctx.beginPath(); ctx.moveTo(0, 1400);
  for (let y = 1400; y <= WORLD.h; y += 120) ctx.lineTo(300 + Math.sin(y * 0.002) * 70, y);
  ctx.lineTo(0, WORLD.h); ctx.closePath(); ctx.fill();
  // Lake Mistmere with a reed-fringed shore.
  const lakeGrad = ctx.createRadialGradient(LAKE.x, LAKE.y, 60, LAKE.x, LAKE.y, LAKE.rx);
  lakeGrad.addColorStop(0, '#7fc4c8'); lakeGrad.addColorStop(0.7, '#4a9db0'); lakeGrad.addColorStop(1, '#2e7d94');
  ctx.fillStyle = '#c9d8a8';
  ctx.beginPath(); ctx.ellipse(LAKE.x, LAKE.y, LAKE.rx + 46, LAKE.ry + 40, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = lakeGrad;
  ctx.beginPath(); ctx.ellipse(LAKE.x, LAKE.y, LAKE.rx, LAKE.ry, 0, 0, TAU); ctx.fill();
  // River: banks, then water, then a bright centre thread.
  const strokeRiver = (width, style) => {
    ctx.strokeStyle = style; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(RIVER[0][0], RIVER[0][1]);
    for (let i = 1; i < RIVER.length - 1; i++) {
      const mx = (RIVER[i][0] + RIVER[i + 1][0]) / 2, my = (RIVER[i][1] + RIVER[i + 1][1]) / 2;
      ctx.quadraticCurveTo(RIVER[i][0], RIVER[i][1], mx, my);
    }
    ctx.lineTo(RIVER[RIVER.length - 1][0], RIVER[RIVER.length - 1][1]); ctx.stroke();
  };
  strokeRiver(RIVER_WIDTH + 44, '#d8c493');
  strokeRiver(RIVER_WIDTH + 14, '#4a9db0');
  strokeRiver(RIVER_WIDTH - 18, '#6db8c8');
  strokeRiver(16, 'rgba(230,250,252,0.5)');
  // Falls plunge pool.
  ctx.fillStyle = '#6db8c8';
  ctx.beginPath(); ctx.ellipse(2380, 1660, 130, 84, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(240,252,252,0.65)';
  ctx.beginPath(); ctx.ellipse(2380, 1640, 76, 42, 0, 0, TAU); ctx.fill();
  // Foam flecks on all water.
  for (let i = 0; i < 900; i++) {
    const x = rng.range(0, WORLD.w), y = rng.range(0, WORLD.h);
    if (!isWater(x, y)) continue;
    ctx.strokeStyle = `rgba(240,252,252,${rng.range(0.15, 0.5)})`;
    ctx.lineWidth = rng.range(2, 4);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rng.range(14, 46), y + rng.range(-4, 4)); ctx.stroke();
  }

  // Town plazas: warm packed earth under the houses.
  for (const town of TOWNS) {
    const g = ctx.createRadialGradient(town.x, town.y, 40, town.x, town.y, town.radius * 1.15);
    g.addColorStop(0, 'rgba(232,211,168,0.85)'); g.addColorStop(0.7, 'rgba(222,199,152,0.5)'); g.addColorStop(1, 'rgba(222,199,152,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(town.x, town.y, town.radius * 1.3, town.radius * 0.95, 0, 0, TAU); ctx.fill();
    // Cobble speckle.
    for (let i = 0; i < 260; i++) {
      const a = rng.range(0, TAU), rad = Math.pow(rng(), 0.6) * town.radius;
      const x = town.x + Math.cos(a) * rad * 1.25, y = town.y + Math.sin(a) * rad * 0.85;
      ctx.fillStyle = `rgba(160,140,105,${rng.range(0.2, 0.5)})`;
      ctx.beginPath(); ctx.ellipse(x, y, rng.range(4, 11), rng.range(3, 7), rng.range(0, TAU), 0, TAU); ctx.fill();
    }
  }

  // The Seven Roads: dark edge, packed tan body, pale centre, wheel ruts.
  const strokeRoad = (pts, width, style) => {
    ctx.strokeStyle = style; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]); ctx.stroke();
  };
  for (const road of ROADS) {
    strokeRoad(road.pts, 74, 'rgba(122,96,64,0.85)');
    strokeRoad(road.pts, 60, '#d8bd8e');
    strokeRoad(road.pts, 44, '#e6cf9f');
    strokeRoad(road.pts, 5, 'rgba(160,128,84,0.55)');
  }
  // Bridges drawn over water: stone deck with arch shadows.
  const bridge = (x, y, angle, len) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    ctx.fillStyle = 'rgba(30,40,60,0.35)'; ctx.fillRect(-len / 2, -34, len, 84);
    ctx.fillStyle = '#b8b0a0'; ctx.fillRect(-len / 2, -42, len, 84);
    ctx.fillStyle = '#cbc2ae'; ctx.fillRect(-len / 2, -34, len, 68);
    ctx.strokeStyle = 'rgba(110,100,84,0.7)'; ctx.lineWidth = 3;
    for (let i = -len / 2 + 18; i < len / 2; i += 34) { ctx.beginPath(); ctx.moveTo(i, -34); ctx.lineTo(i, 34); ctx.stroke(); }
    ctx.fillStyle = '#9a8f78'; ctx.fillRect(-len / 2, -48, len, 10); ctx.fillRect(-len / 2, 38, len, 10);
    ctx.restore();
  };
  bridge(3400, 2760, 0.12, 330);
  bridge(2380, 1620, 0.5, 210);
  bridge(3520, 1900, -0.9, 280);

  // Dock planks reaching into the harbour.
  ctx.save(); ctx.translate(820, 3380); ctx.rotate(0.25);
  ctx.fillStyle = '#8a6d4a'; ctx.fillRect(-26, -30, 52, 300);
  ctx.strokeStyle = 'rgba(90,64,40,0.8)'; ctx.lineWidth = 3;
  for (let y = -30; y < 270; y += 26) { ctx.beginPath(); ctx.moveTo(-26, y); ctx.lineTo(26, y); ctx.stroke(); }
  ctx.restore();

  // Cliff shading along the west and the mesa rim.
  for (let i = 0; i < 130; i++) {
    const y = rng.range(900, 3300);
    const x = 340 + Math.sin(y * 0.002) * 70 + rng.range(-30, 90);
    ctx.strokeStyle = `rgba(240,238,228,${rng.range(0.3, 0.7)})`; ctx.lineWidth = rng.range(4, 12);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rng.range(-16, 16), y + rng.range(40, 120)); ctx.stroke();
  }
  ctx.restore();
  return cv;
}

// A tiny parchment version of the vale for the full map and minimap.
export function paintMapCanvas() {
  const cv = document.createElement('canvas');
  cv.width = 1040; cv.height = 780;
  const ctx = cv.getContext('2d');
  const sx = cv.width / WORLD.w, sy = cv.height / WORLD.h;
  const rng = makeRng(4242);
  ctx.fillStyle = '#e9d9ae'; ctx.fillRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = `rgba(180,150,100,${rng.range(0.04, 0.14)})`;
    ctx.fillRect(rng.range(0, cv.width), rng.range(0, cv.height), rng.range(2, 9), rng.range(2, 6));
  }
  ctx.save(); ctx.scale(sx, sy);
  for (const r of REGIONS) {
    const g = ctx.createRadialGradient(r.x, r.y, 40, r.x, r.y, Math.max(r.rx, r.ry) * 1.15);
    g.addColorStop(0, rgba(r.ground, 0.9)); g.addColorStop(1, rgba(r.ground2, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(r.x, r.y, r.rx * 1.12, r.ry * 1.12, 0, 0, TAU); ctx.fill();
  }
  // Water in ink-blue.
  ctx.fillStyle = '#7fb8c9';
  ctx.beginPath(); ctx.moveTo(0, SEA_Y);
  for (let x = 0; x <= WORLD.w; x += 160) ctx.lineTo(x, SEA_Y + Math.sin(x * 0.0016) * 90);
  ctx.lineTo(WORLD.w, WORLD.h); ctx.lineTo(0, WORLD.h); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.ellipse(LAKE.x, LAKE.y, LAKE.rx, LAKE.ry, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#7fb8c9'; ctx.lineWidth = RIVER_WIDTH; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(RIVER[0][0], RIVER[0][1]);
  for (const p of RIVER.slice(1)) ctx.lineTo(p[0], p[1]);
  ctx.stroke();
  // Roads as inked double lines.
  for (const road of ROADS) {
    ctx.strokeStyle = 'rgba(122,90,54,0.9)'; ctx.lineWidth = 26; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(road.pts[0][0], road.pts[0][1]);
    for (const p of road.pts.slice(1)) ctx.lineTo(p[0], p[1]);
    ctx.stroke();
    ctx.strokeStyle = '#f2e2ba'; ctx.lineWidth = 13;
    ctx.beginPath(); ctx.moveTo(road.pts[0][0], road.pts[0][1]);
    for (const p of road.pts.slice(1)) ctx.lineTo(p[0], p[1]);
    ctx.stroke();
  }
  // Little tree and peak glyphs, cartographer style.
  for (let i = 0; i < 420; i++) {
    const x = rng.range(150, WORLD.w - 150), y = rng.range(150, WORLD.h - 250);
    if (isWater(x, y)) continue;
    const r = regionAt(x, y);
    ctx.fillStyle = r.id === 'peak' ? 'rgba(255,255,255,0.85)' : r.id === 'canyon' ? 'rgba(178,101,69,0.7)' : 'rgba(60,102,61,0.55)';
    ctx.beginPath();
    if (r.id === 'peak' || r.id === 'canyon') { ctx.moveTo(x, y - 46); ctx.lineTo(x + 40, y + 30); ctx.lineTo(x - 40, y + 30); }
    else ctx.arc(x, y, 26, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  // Compass rose.
  ctx.save(); ctx.translate(cv.width - 74, 74);
  ctx.strokeStyle = '#7a5a36'; ctx.fillStyle = '#7a5a36'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 40, 0, TAU); ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, len = i % 2 ? 24 : 38;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len); ctx.stroke();
  }
  ctx.font = '700 20px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('N', 0, -48);
  ctx.restore();
  return cv;
}
