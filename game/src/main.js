// LANTERN VALE — The Seven Roads
// main.js — game state, input, simulation and screens. An original open
// world: seven regions linked by seven roads, crossed on foot, by horse
// cart, by sailboat and by glider, under a turning sky.

import {
  WORLD, REGIONS, LANDMARKS, landmarkById, SHRINES, NPCS, npcById,
  MAIN_QUESTS, SIDE_QUESTS, ITEMS, SHOPS, UPGRADES, RECIPES, RACES, ENDINGS,
} from './data.js';
import { clamp, lerp, dist, angleLerp, makeRng, store, todaySeed, TAU } from './util.js';
import {
  generateWorld, paintGround, paintMapCanvas, regionAt, isWater, isSea,
  onRoad, onBridge, terrainAt,
} from './world.js';
import {
  drawWorld, drawHUD, drawFullMap, drawInventory, drawJournal, drawShop,
  drawPause, drawHelp, drawSettings, drawRaceBoard, drawFinaleChoice,
  drawEnding, drawPhotoFrame, drawTitle, screenToWorld,
} from './render.js';
import { ValeAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let W = 1280, H = 720;
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.floor(W * dpr); canvas.height = Math.floor(H * dpr);
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const SAVE_KEY = 'lantern-vale-save-v1';
const SETTINGS_KEY = 'lantern-vale-settings-v1';
const audio = new ValeAudio();

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const G = {
  t: 0, timeHours: 17.6, day: 1, weather: 'clear', weatherTimer: 90,
  cam: { x: 980, y: 3050, zoom: 0.72 }, shake: 0,
  mouse: { x: W / 2, y: H / 2, down: false },
  keys: new Set(), buttons: [],
  player: null, vehicles: [], npcs: [],
  world: generateWorld(), groundCanvas: null, mapCanvas: null,
  region: REGIONS[0], lastRegionId: 'port',
  panel: 'title', panelReturn: 'none', journalTab: 'quests',
  inventory: { apple: 2, plum: 1 }, embers: 40,
  upgrades: { boots: 0, lantern: 0, pack: 0, cart: 0, boat: 0, glider: 0, heart: 0 },
  discovered: new Set(), shrinesLit: new Set(['sh-port']),
  mainIdx: 0, sideQuests: {}, sideProgress: {}, trackedSide: null,
  waypoint: null, customWaypoint: null, trackedQuest: null, prompt: null, interact: null,
  dialogue: null, toasts: [], banner: null, shop: null, shopNpc: null,
  race: null, bestTimes: {}, daily: null, dailyGoal: 6,
  achievements: new Set(), stats: { wisps: 0, races: 0, cooked: 0, gathered: 0, distance: 0 },
  festival: false, ending: null, hurtFlash: 0, selectedItem: null,
  settings: { sound: true, volume: 0.8, quality: 'High', shake: true, labels: true },
  hasSave: !!store(SAVE_KEY), started: false, freeRoam: false, ngPlus: 0,
  moveTarget: null, saveTimer: 0, stepTimer: 0,
};
Object.assign(G.settings, store(SETTINGS_KEY) || {});
audio.setVolume(G.settings.volume);
audio.setEnabled(G.settings.sound);

function makePlayer(x, y) {
  return {
    x, y, vx: 0, vy: 0, z: 0, vz: 0, angle: -0.4, face: 1, walk: 0, moving: false,
    hp: 100, maxHp: 100, stam: 100, maxStam: 100, mode: 'foot', swimming: false,
    swingT: 0, swingCd: 0, hurtCd: 0, gliderEnergy: 100,
  };
}
function resetVehicles() {
  G.vehicles = [
    { kind: 'cart', name: 'Horse Cart', x: 1240, y: 2972, vx: 0, vy: 0, angle: 0.15, wheel: 0, z: 0 },
    { kind: 'boat', name: 'The Moth — Sailboat', x: 880, y: 3595, vx: 0, vy: 0, angle: -0.2, wheel: 0, z: 0 },
    { kind: 'glider', name: 'Canvas Glider', x: 4310, y: 660, vx: 0, vy: 0, angle: 2.6, wheel: 0, z: 0, bank: 0 },
  ];
}
function resetNpcs() {
  const rng = makeRng(99);
  G.npcs = NPCS.map(def => ({
    def, x: def.home[0], y: def.home[1], tx: def.home[0], ty: def.home[1],
    face: rng.chance(0.5) ? 1 : -1, walk: rng.range(0, 9), moving: false,
    wait: rng.range(1, 6), lineIdx: 0, marker: null, speed: rng.range(34, 52),
  }));
}
function newGame(keepUpgrades = false) {
  G.player = makePlayer(1010, 3140);
  resetVehicles(); resetNpcs();
  G.world = generateWorld();
  G.inventory = { apple: 2, plum: 1 };
  G.embers = keepUpgrades ? Math.max(120, G.embers) : 40;
  if (!keepUpgrades) G.upgrades = { boots: 0, lantern: 0, pack: 0, cart: 0, boat: 0, glider: 0, heart: 0 };
  G.discovered = new Set(['market', 'clocktower']);
  G.shrinesLit = new Set(['sh-port']);
  G.mainIdx = 0; G.sideQuests = {}; G.sideProgress = {}; G.trackedSide = null;
  G.race = null; G.daily = null; G.ending = null; G.freeRoam = false;
  G.timeHours = 17.6; G.day = 1; G.weather = 'clear'; G.festival = false;
  G.stats = { wisps: 0, races: 0, cooked: 0, gathered: 0, distance: 0 };
  applyUpgradeStats(true);
  updateQuestTracking();
  G.cam.x = G.player.x; G.cam.y = G.player.y; G.cam.zoom = 0.72;
  G.started = true;
  banner('Port Lantern', 'THE SEVEN ROADS', 'Speak with Keeper Mira by the clock tower');
}
function applyUpgradeStats(full = false) {
  const p = G.player;
  p.maxHp = 100 + G.upgrades.heart * 25;
  p.maxStam = 100 + G.upgrades.pack * 30;
  if (full) { p.hp = p.maxHp; p.stam = p.maxStam; }
  p.hp = Math.min(p.hp, p.maxHp); p.stam = Math.min(p.stam, p.maxStam);
}
G.groundCanvas = paintGround();
G.mapCanvas = paintMapCanvas();
G.player = makePlayer(1010, 3140);
resetVehicles(); resetNpcs();
G.discovered = new Set(['market', 'clocktower', 'dock']);
updateQuestTracking();

// ---------------------------------------------------------------------------
// Feedback helpers
// ---------------------------------------------------------------------------
function toast(text, kind = 'info') {
  G.toasts.push({ text, kind, left: 4.2 });
  if (G.toasts.length > 3) G.toasts.shift();
  if (statusEl) statusEl.textContent = text;
}
function banner(small, big, sub = '') {
  G.banner = { small, big, sub, left: 4.2 };
}
function achieve(id, label) {
  if (G.achievements.has(id)) return;
  G.achievements.add(id);
  toast('🏆 Achievement — ' + label, 'quest');
  audio.fanfare();
}
function give(item, n = 1, quiet = false) {
  G.inventory[item] = (G.inventory[item] || 0) + n;
  if (!quiet) toast(`+${n} ${ITEMS[item].name}`);
  if (item === 'shard' && G.inventory.shard >= 12) achieve('shards-12', 'Twelve Shards');
}
function take(item, n = 1) {
  if ((G.inventory[item] || 0) < n) return false;
  G.inventory[item] -= n;
  return true;
}
function earn(n, why = '') {
  G.embers += n;
  toast(`+${n} embers${why ? ' — ' + why : ''}`);
  audio.coin();
  if (G.embers >= 500) achieve('rich', 'Ember-Rich');
}

// ---------------------------------------------------------------------------
// Quests
// ---------------------------------------------------------------------------
function questTargetPoint(quest) {
  if (!quest) return null;
  if (quest.kind === 'talk' || quest.giver && quest.kind === 'talk') {
    const npc = G.npcs.find(n => n.def.id === quest.target);
    if (npc) return { x: npc.x, y: npc.y, label: npc.def.name };
  }
  if (quest.kind === 'goto' || quest.kind === 'deliver' || quest.kind === 'finale') {
    const l = landmarkById[quest.target];
    if (l) return { x: l.x, y: l.y, label: l.name };
  }
  if (quest.kind === 'vehicle') {
    const v = G.vehicles.find(v => v.kind === quest.target);
    if (v) return { x: v.x, y: v.y, label: v.name };
  }
  if (quest.kind === 'collect') {
    // Nearest source of the item.
    let best = null, bestD = Infinity;
    const consider = (x, y, label) => {
      const d = dist(G.player.x, G.player.y, x, y);
      if (d < bestD) { bestD = d; best = { x, y, label }; }
    };
    if (quest.item === 'shard') for (const s of G.world.shards) if (!s.taken) consider(s.x, s.y, 'Lantern Shard');
    else for (const node of G.world.nodes) if (node.kind === quest.item && node.amount > 0) consider(node.x, node.y, ITEMS[quest.item].name);
    return best;
  }
  if (quest.kind === 'defeat') {
    let best = null, bestD = Infinity;
    for (const w of G.world.wisps) if (w.hp > 0) {
      const d = dist(G.player.x, G.player.y, w.x, w.y);
      if (d < bestD) { bestD = d; best = { x: w.x, y: w.y, label: 'Thorn Wisp' }; }
    }
    return best;
  }
  if (quest.kind === 'light') {
    for (const s of SHRINES) if (!G.shrinesLit.has(s.id)) return { x: s.x, y: s.y, label: s.name };
  }
  if (quest.kind === 'discover') {
    let best = null, bestD = Infinity;
    for (const l of LANDMARKS) if (!G.discovered.has(l.id)) {
      const d = dist(G.player.x, G.player.y, l.x, l.y);
      if (d < bestD) { bestD = d; best = { x: l.x, y: l.y, label: 'Undiscovered landmark' }; }
    }
    return best;
  }
  if (quest.kind === 'race') {
    const r = RACES[0];
    return { x: r.board[0], y: r.board[1], label: 'Race board' };
  }
  return null;
}
function questProgressText(quest, side = false) {
  if (!quest) return '';
  if (quest.kind === 'collect') {
    const have = quest.item === 'shard' ? (G.inventory.shard || 0) : (side ? (G.sideProgress[quest.id] || 0) : (G.inventory[quest.item] || 0));
    return `${Math.min(have, quest.count)} / ${quest.count}`;
  }
  if (quest.kind === 'defeat') return `${Math.min(G.sideProgress[quest.id] || 0, quest.count)} / ${quest.count}`;
  if (quest.kind === 'discover') return `${Math.min(G.discovered.size, quest.count)} / ${quest.count}`;
  if (quest.kind === 'light') return `${Math.min(G.shrinesLit.size, quest.count)} / ${quest.count}`;
  return '';
}
function updateQuestTracking() {
  const main = MAIN_QUESTS[G.mainIdx] || null;
  const side = G.trackedSide ? SIDE_QUESTS.find(q => q.id === G.trackedSide) : null;
  const active = side && G.sideQuests[side.id] === 'active' ? side : main;
  if (active) {
    G.trackedQuest = { ...active, side: !!side, progress: questProgressText(active, !!side) };
    G.waypoint = G.customWaypoint || questTargetPoint(active);
  } else if (G.freeRoam || G.mainIdx >= MAIN_QUESTS.length) {
    G.trackedQuest = {
      title: 'Free Roam — the vale is yours', side: false,
      text: 'Discover every landmark, light every shrine, race every road, or begin New Game+ from the pause menu.',
      progress: `${G.discovered.size}/${LANDMARKS.length} landmarks`,
    };
    G.waypoint = G.customWaypoint;
  } else {
    G.trackedQuest = null;
    G.waypoint = G.customWaypoint;
  }
  // NPC markers
  for (const npc of G.npcs) {
    npc.marker = null;
    if (main && main.kind === 'talk' && main.target === npc.def.id) npc.marker = '!';
    else if (npc.def.quest && !G.sideQuests[npc.def.quest]) npc.marker = '!';
    else if (npc.def.quest && G.sideQuests[npc.def.quest] === 'active' && sideQuestReady(npc.def.quest)) npc.marker = '?';
  }
}
function sideQuestReady(id) {
  const q = SIDE_QUESTS.find(q => q.id === id);
  if (!q || G.sideQuests[id] !== 'active') return false;
  if (q.kind === 'collect') return (G.sideProgress[id] || 0) >= q.count || (G.inventory[q.item] || 0) >= q.count;
  if (q.kind === 'defeat') return (G.sideProgress[id] || 0) >= q.count;
  if (q.kind === 'discover') return G.discovered.size >= q.count;
  if (q.kind === 'light') return G.shrinesLit.size >= q.count;
  if (q.kind === 'race') return (G.sideProgress[id] || 0) >= 1;
  return false; // goto/deliver complete on arrival
}
function completeMainQuest() {
  const q = MAIN_QUESTS[G.mainIdx];
  if (!q) return;
  toast('✦ Quest complete — ' + q.title, 'quest');
  if (q.done) setTimeout(() => toast(q.done), 600);
  audio.quest();
  earn(35 + G.mainIdx * 8, q.title);
  G.mainIdx++;
  G.customWaypoint = null;
  if (MAIN_QUESTS[G.mainIdx]) setTimeout(() => toast('New quest — ' + MAIN_QUESTS[G.mainIdx].title, 'quest'), 1400);
  updateQuestTracking();
  saveGame();
}
function completeSideQuest(id) {
  const q = SIDE_QUESTS.find(q => q.id === id);
  if (!q || G.sideQuests[id] !== 'active') return;
  G.sideQuests[id] = 'done';
  if (G.trackedSide === id) G.trackedSide = null;
  toast('✦ Side quest complete — ' + q.title, 'quest');
  if (q.done) setTimeout(() => toast(q.done), 600);
  audio.quest();
  earn(q.reward, q.title);
  updateQuestTracking();
  saveGame();
}
function acceptSideQuest(id) {
  const q = SIDE_QUESTS.find(q => q.id === id);
  if (!q || G.sideQuests[id]) return;
  G.sideQuests[id] = 'active';
  G.sideProgress[id] = q.kind === 'collect' ? Math.min(G.inventory[q.item] || 0, q.count) : 0;
  G.trackedSide = id;
  toast('New side quest — ' + q.title, 'quest');
  audio.discover();
  updateQuestTracking();
}
function checkQuestArrivals() {
  const main = MAIN_QUESTS[G.mainIdx];
  if (main) {
    if ((main.kind === 'goto' || main.kind === 'finale') && landmarkById[main.target]) {
      const l = landmarkById[main.target];
      if (dist(G.player.x, G.player.y, l.x, l.y) < 190) {
        if (main.kind === 'finale') { openPanel('finale'); }
        else completeMainQuest();
      }
    } else if (main.kind === 'vehicle' && G.player.mode === main.target) {
      const v = G.vehicles.find(v => v.kind === main.target);
      if (v && Math.hypot(v.vx, v.vy) > 130) completeMainQuest();
    } else if (main.kind === 'collect' && (G.inventory[main.item] || 0) >= main.count) {
      completeMainQuest();
    }
  }
  for (const q of SIDE_QUESTS) {
    if (G.sideQuests[q.id] !== 'active') continue;
    if ((q.kind === 'goto' || q.kind === 'deliver') && landmarkById[q.target]) {
      const l = landmarkById[q.target];
      if (dist(G.player.x, G.player.y, l.x, l.y) < 180) completeSideQuest(q.id);
    }
  }
}

// ---------------------------------------------------------------------------
// Panels and buttons
// ---------------------------------------------------------------------------
function openPanel(name) {
  if (name !== 'none' && G.panel === 'title' && name !== 'help' && name !== 'settings' && name !== 'races') {
    // Title-screen panels return to the title.
  }
  G.panelReturn = (G.panel === 'title' || G.panel === 'pause') ? G.panel : 'none';
  G.panel = name;
  audio.click();
}
function closePanel() {
  G.panel = G.panelReturn === 'title' ? 'title' : 'none';
  G.panelReturn = 'none';
  audio.click();
}
function handleButton(id) {
  audio.ensure(); audio.click();
  if (id === 'close-panel') return closePanel();
  if (id.startsWith('title:')) {
    const action = id.slice(6);
    if (action === 'new') { newGame(false); G.panel = 'none'; }
    else if (action === 'continue') { if (loadGame()) { G.panel = 'none'; toast('Welcome back, Keeper.'); } }
    else if (action === 'roam') { newGame(false); G.freeRoam = true; G.mainIdx = MAIN_QUESTS.length; G.panel = 'none'; updateQuestTracking(); banner('Free Roam', 'THE VALE IS YOURS', 'Every road, vehicle and landmark is open'); }
    else if (action === 'races') { if (!G.started) newGame(false); openPanel('races'); }
    else if (action === 'help') openPanel('help');
    else if (action === 'settings') openPanel('settings');
    return;
  }
  if (id.startsWith('pause:')) {
    const action = id.slice(6);
    if (action === 'resume') G.panel = 'none';
    else if (action === 'save') { saveGame(); toast('💾 Saved. The roads remember you.'); }
    else if (action === 'title') { saveGame(); G.panel = 'title'; }
    else openPanel(action === 'inv' ? 'inv' : action);
    return;
  }
  if (id.startsWith('tab:')) { G.journalTab = id.slice(4); return; }
  if (id.startsWith('item:')) {
    const itemId = id.slice(5);
    G.selectedItem = itemId;
    const item = ITEMS[itemId];
    if (item.heal && (G.inventory[itemId] || 0) > 0 && G.player.hp < G.player.maxHp) {
      take(itemId);
      G.player.hp = Math.min(G.player.maxHp, G.player.hp + item.heal);
      toast(`Ate ${item.name} (+${item.heal} ♥)`);
      audio.pickup();
    } else if (itemId === 'tonic' && take('tonic')) {
      G.player.stam = G.player.maxStam;
      toast('Stamina restored — second wind!');
      audio.pickup();
    }
    return;
  }
  if (id.startsWith('upgrade:')) {
    const up = UPGRADES.find(u => u.id === id.slice(8));
    const lvl = G.upgrades[up.id] || 0;
    if (lvl >= up.max) return toast(up.name + ' is already at its finest.');
    const cost = up.costs[lvl];
    if (G.embers < cost) return toast(`Not enough embers — ${up.name} costs ◉ ${cost}. Sell fish, ore or honey.`);
    G.embers -= cost;
    G.upgrades[up.id] = lvl + 1;
    applyUpgradeStats();
    toast(`⬆ ${up.name} — level ${lvl + 1}`);
    audio.fanfare();
    saveGame();
    return;
  }
  if (id.startsWith('craft:')) {
    const recipe = RECIPES.find(r => r.id === id.slice(6));
    if (!Object.entries(recipe.needs).every(([i, n]) => (G.inventory[i] || 0) >= n)) {
      return toast('Missing ingredients for ' + recipe.name + '.');
    }
    for (const [i, n] of Object.entries(recipe.needs)) take(i, n);
    give(recipe.makes, 1);
    G.stats.cooked++;
    achieve('cook', 'Road Cook');
    audio.pickup();
    return;
  }
  if (id.startsWith('buy:')) {
    const itemId = id.slice(4), item = ITEMS[itemId];
    if (G.embers < item.price) return toast('Not enough embers for ' + item.name + '.');
    G.embers -= item.price;
    give(itemId, 1);
    audio.coin();
    return;
  }
  if (id.startsWith('sell:')) {
    const itemId = id.slice(5), item = ITEMS[itemId];
    if (!take(itemId)) return;
    earn(Math.floor(item.price * 0.6), 'sold ' + item.name);
    return;
  }
  if (id.startsWith('setting:')) {
    const key = id.slice(8);
    if (key === 'music') { G.settings.sound = !G.settings.sound; audio.setEnabled(G.settings.sound); }
    if (key === 'volume') { G.settings.volume = G.settings.volume >= 0.99 ? 0.2 : Math.round((G.settings.volume + 0.2) * 10) / 10; audio.setVolume(G.settings.volume); }
    if (key === 'quality') G.settings.quality = G.settings.quality === 'High' ? 'Medium' : G.settings.quality === 'Medium' ? 'Low' : 'High';
    if (key === 'shake') G.settings.shake = !G.settings.shake;
    if (key === 'labels') G.settings.labels = !G.settings.labels;
    store(SETTINGS_KEY, G.settings);
    return;
  }
  if (id.startsWith('race:')) { startRace(id.slice(5)); return; }
  if (id === 'daily') { startDaily(); return; }
  if (id.startsWith('ending:')) {
    const choice = id.slice(7);
    if (choice === 'roam') {
      G.panel = 'none'; G.freeRoam = true; updateQuestTracking();
      banner('Free Roam', 'THE VALE IS YOURS', 'Races, shrines and landmarks await');
    } else if (choice === 'ngplus') {
      G.ngPlus++;
      const upgrades = { ...G.upgrades }, embers = G.embers, achievements = new Set(G.achievements);
      newGame(true);
      G.upgrades = upgrades; G.embers = embers; G.achievements = achievements;
      applyUpgradeStats(true);
      G.panel = 'none';
      banner('New Game+', 'THE ROADS AGAIN', 'Your upgrades and embers travel with you');
    } else {
      chooseEnding(choice);
    }
    return;
  }
}
function chooseEnding(choice) {
  G.ending = ENDINGS[choice];
  G.mainIdx = MAIN_QUESTS.length;
  G.panel = 'ending';
  achieve('finale', 'What the Light Is For');
  audio.bell(); setTimeout(() => audio.fanfare(), 500);
  if (choice === 'dawn') { G.timeHours = 7.2; for (const s of SHRINES) G.shrinesLit.add(s.id); }
  if (choice === 'dusk') { G.timeHours = 21.4; G.festival = true; }
  if (choice === 'road') { G.timeHours = 18.4; }
  saveGame();
}

// ---------------------------------------------------------------------------
// Races and the daily challenge
// ---------------------------------------------------------------------------
function startRace(id) {
  const course = RACES.find(r => r.id === id);
  if (!course) return;
  if (!G.started) newGame(false);
  // Place the keeper (and the right vehicle) at the start line.
  const [sx, sy] = course.pts[0];
  if (course.mode !== 'foot') {
    const v = G.vehicles.find(v => v.kind === course.mode);
    v.x = sx; v.y = sy; v.vx = 0; v.vy = 0;
    v.angle = Math.atan2(course.pts[1][1] - sy, course.pts[1][0] - sx);
    if (course.mode === 'glider') v.z = 190;
    G.player.mode = course.mode;
  } else G.player.mode = 'foot';
  G.player.x = sx; G.player.y = sy; G.player.vx = 0; G.player.vy = 0;
  G.race = { course, next: 1, time: 0 };
  G.panel = 'none';
  banner(course.name, 'RACE!', 'Follow the numbered checkpoints');
  audio.fanfare();
}
function finishRace() {
  const { course, time } = G.race;
  G.race = null;
  G.stats.races++;
  achieve('race', 'Dawn Runner');
  const best = G.bestTimes[course.id];
  if (!best || time < best) G.bestTimes[course.id] = time;
  const reward = time <= course.par ? 90 : 45;
  toast(`🏁 ${course.name} finished in ${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}${time <= course.par ? ' — under par!' : ''}`, 'quest');
  earn(reward, 'race prize');
  if (G.sideQuests['side-race'] === 'active') { G.sideProgress['side-race'] = 1; completeSideQuest('side-race'); }
  audio.fanfare();
  saveGame();
}
function startDaily() {
  if (G.daily && G.daily.active) return;
  if (!G.started) newGame(false);
  const rng = makeRng(todaySeed());
  G.dailyGoal = rng.int(5, 8);
  // Refresh a seeded handful of shards so the challenge is always possible.
  const taken = G.world.shards.filter(s => s.taken);
  for (let i = 0; i < Math.min(taken.length, G.dailyGoal + 3); i++) taken[i].taken = false;
  G.daily = { active: true, goal: G.dailyGoal, got: 0, left: 240 };
  G.panel = 'none';
  banner('Daily Challenge', `GATHER ${G.dailyGoal} SHARDS`, 'Four minutes. The dotted route points to the nearest shard.');
  const main = MAIN_QUESTS[G.mainIdx];
  if (!main || main.kind !== 'collect') {
    G.customWaypoint = questTargetPoint({ kind: 'collect', item: 'shard' });
  }
  updateQuestTracking();
}

// ---------------------------------------------------------------------------
// Save / load
// ---------------------------------------------------------------------------
function saveGame() {
  if (!G.started) return;
  store(SAVE_KEY, {
    player: { x: G.player.x, y: G.player.y, hp: G.player.hp, mode: G.player.mode },
    vehicles: G.vehicles.map(v => ({ kind: v.kind, x: v.x, y: v.y, angle: v.angle })),
    inventory: G.inventory, embers: G.embers, upgrades: G.upgrades,
    discovered: [...G.discovered], shrinesLit: [...G.shrinesLit],
    mainIdx: G.mainIdx, sideQuests: G.sideQuests, sideProgress: G.sideProgress,
    trackedSide: G.trackedSide, timeHours: G.timeHours, day: G.day,
    achievements: [...G.achievements], stats: G.stats, bestTimes: G.bestTimes,
    shardsTaken: G.world.shards.filter(s => s.taken).map(s => s.id),
    acornsTaken: G.world.acorns.filter(a => a.taken).map(a => a.id),
    freeRoam: G.freeRoam, ngPlus: G.ngPlus,
  });
  G.hasSave = true;
}
function loadGame() {
  const save = store(SAVE_KEY);
  if (!save) return false;
  newGame(false);
  Object.assign(G.player, save.player);
  for (const sv of save.vehicles) {
    const v = G.vehicles.find(v => v.kind === sv.kind);
    if (v) Object.assign(v, sv);
  }
  G.inventory = save.inventory; G.embers = save.embers; G.upgrades = save.upgrades;
  G.discovered = new Set(save.discovered); G.shrinesLit = new Set(save.shrinesLit);
  G.mainIdx = save.mainIdx; G.sideQuests = save.sideQuests; G.sideProgress = save.sideProgress;
  G.trackedSide = save.trackedSide; G.timeHours = save.timeHours; G.day = save.day;
  G.achievements = new Set(save.achievements); G.stats = save.stats; G.bestTimes = save.bestTimes || {};
  for (const s of G.world.shards) if (save.shardsTaken.includes(s.id)) s.taken = true;
  for (const a of G.world.acorns) if (save.acornsTaken.includes(a.id)) a.taken = true;
  G.freeRoam = save.freeRoam; G.ngPlus = save.ngPlus || 0;
  applyUpgradeStats();
  G.cam.x = G.player.x; G.cam.y = G.player.y;
  updateQuestTracking();
  return true;
}

// ---------------------------------------------------------------------------
// Interaction
// ---------------------------------------------------------------------------
function nearestInteract() {
  const p = G.player;
  if (p.mode !== 'foot') return { label: `Dismount ${p.mode === 'boat' ? 'the Moth' : p.mode === 'cart' ? 'the cart' : 'the glider'}`, action: 'dismount' };
  let best = null, bestD = 120;
  const consider = (d, label, action, data) => { if (d < bestD) { bestD = d; best = { label, action, data }; } };
  for (const npc of G.npcs) consider(dist(p.x, p.y, npc.x, npc.y), `Talk to ${npc.def.name}`, 'talk', npc);
  for (const v of G.vehicles) {
    const label = v.kind === 'cart' ? 'Drive the horse cart' : v.kind === 'boat' ? 'Sail the Moth' : 'Take the glider';
    consider(dist(p.x, p.y, v.x, v.y), label, 'vehicle', v);
  }
  for (const node of G.world.nodes) {
    if (node.amount <= 0) continue;
    const label = node.kind === 'fish' ? 'Fish here' : `Gather ${ITEMS[node.kind].name}`;
    consider(dist(p.x, p.y, node.x, node.y), label, 'gather', node);
  }
  for (const s of SHRINES) {
    if (!G.shrinesLit.has(s.id)) consider(dist(p.x, p.y, s.x, s.y), 'Light ' + s.name, 'shrine', s);
    else consider(dist(p.x, p.y, s.x, s.y) - 30, 'Rest at ' + s.name + ' (heal & save)', 'rest', s);
  }
  for (const r of RACES) consider(dist(p.x, p.y, r.board[0], r.board[1]), 'Race board — time trials & daily', 'races', r);
  const shrineLandmark = landmarkById.shrine;
  if (G.mainIdx === MAIN_QUESTS.length - 1 && dist(p.x, p.y, shrineLandmark.x, shrineLandmark.y) < 220) {
    return { label: 'Stand before the First Lantern', action: 'finale' };
  }
  return best;
}
function doInteract() {
  audio.ensure();
  if (G.dialogue) { advanceDialogue(); return; }
  const it = G.interact;
  if (!it) return;
  const p = G.player;
  if (it.action === 'dismount') {
    const v = G.vehicles.find(v => v.kind === p.mode);
    if (p.mode === 'glider' && v.z > 26) { toast('Too high to let go — flare with Space and land first.'); return; }
    if (p.mode === 'boat' && isWater(p.x, p.y) && !nearShore(p.x, p.y)) {
      toast('Open water — sail to a shore or dock to step off. (You may swim: press E again near land.)');
      p.mode = 'foot'; p.swimming = true;
      return;
    }
    p.mode = 'foot'; p.z = 0; p.vz = 0;
    p.x = v.x + 56; p.y = v.y + 30;
    if (isWater(p.x, p.y)) { p.x = v.x - 56; }
    p.vx = 0; p.vy = 0;
    toast('On foot again.');
    audio.click();
    return;
  }
  if (it.action === 'vehicle') {
    const v = it.data;
    if (v.kind === 'boat' && !isWater(v.x, v.y)) { /* beached boats still launch */ }
    p.mode = v.kind;
    p.x = v.x; p.y = v.y;
    if (v.kind === 'glider') { v.z = Math.max(v.z, 0); toast('Glider taken — run downhill or launch from high ground. Space flares.'); }
    else toast(v.kind === 'cart' ? '🐴 Cart hitched. Roads are fast; fields are slow.' : '⛵ Sails up. The Moth answers the wind.');
    achieve(v.kind, { cart: 'Wheels of the Vale', boat: 'Moth to Water', glider: 'Renting the Sky' }[v.kind]);
    audio.creak();
    updateQuestTracking();
    return;
  }
  if (it.action === 'talk') { talkTo(it.data); return; }
  if (it.action === 'gather') {
    const node = it.data;
    if (node.kind === 'fish') {
      if (Math.random() < 0.82) { give('fish'); audio.splash(); }
      else { toast('A nibble… then nothing. The perch are smug today.'); audio.splash(); }
      node.respawn = 4;
    } else {
      node.amount--;
      give(node.kind);
      G.stats.gathered++;
      audio.pickup();
      for (const q of SIDE_QUESTS) {
        if (G.sideQuests[q.id] === 'active' && q.kind === 'collect' && q.item === node.kind) {
          G.sideProgress[q.id] = (G.sideProgress[q.id] || 0) + 1;
        }
      }
      if (node.amount <= 0) node.respawn = 150;
    }
    updateQuestTracking();
    return;
  }
  if (it.action === 'shrine') {
    G.shrinesLit.add(it.data.id);
    toast('🏮 ' + it.data.name + ' lit — fast travel unlocked (M).', 'quest');
    audio.bell();
    if (G.shrinesLit.size >= 5) achieve('night', 'Night Keeper');
    updateQuestTracking();
    saveGame();
    return;
  }
  if (it.action === 'rest') {
    p.hp = p.maxHp; p.stam = p.maxStam;
    G.timeHours = (G.timeHours + 3) % 24;
    toast('You rest by the lantern light. Healed, and time drifts on.');
    audio.bell();
    saveGame();
    return;
  }
  if (it.action === 'races') { openPanel('races'); return; }
  if (it.action === 'finale') { openPanel('finale'); return; }
}
function nearShore(x, y) {
  for (let a = 0; a < TAU; a += TAU / 12) {
    if (!isWater(x + Math.cos(a) * 90, y + Math.sin(a) * 90)) return true;
  }
  return false;
}
function talkTo(npc) {
  const def = npc.def;
  audio.talk();
  const main = MAIN_QUESTS[G.mainIdx];
  // Main quest conversation
  if (main && main.kind === 'talk' && main.target === def.id) {
    G.dialogue = {
      name: def.name, color: def.color,
      text: def.lines[0] + ' Take my lantern, and follow the dotted gold route. The cart, the boat and the glider are all yours — the vale must be crossed every way it can be.',
      hint: 'E — accept the lantern',
      onDone: () => { give('shard', 1, true); completeMainQuest(); },
    };
    return;
  }
  // Side quest turn-in / accept
  if (def.quest) {
    const q = SIDE_QUESTS.find(q => q.id === def.quest);
    if (G.sideQuests[q.id] === 'active' && sideQuestReady(q.id)) {
      G.dialogue = {
        name: def.name, color: def.color,
        text: q.done || 'You did it. The vale notices things like that.',
        hint: 'E — claim reward',
        onDone: () => completeSideQuest(q.id),
      };
      return;
    }
    if (!G.sideQuests[q.id]) {
      G.dialogue = {
        name: def.name, color: def.color,
        text: def.lines[0] + ` (${q.title}: ${q.text} Reward ◉ ${q.reward}.)`,
        hint: 'E — accept quest · Esc — not now',
        onDone: () => acceptSideQuest(q.id),
      };
      return;
    }
  }
  if (def.role === 'shop') {
    G.dialogue = {
      name: def.name, color: def.color, text: def.lines[npc.lineIdx % def.lines.length],
      hint: 'E — browse the shop',
      onDone: () => { G.shop = SHOPS[def.shop]; G.shopNpc = def; openPanel('shop'); },
    };
    npc.lineIdx++;
    return;
  }
  if (def.role === 'inn') {
    G.dialogue = {
      name: def.name, color: def.color, text: def.lines[npc.lineIdx % def.lines.length],
      hint: 'E — rest & heal (◉ 10)',
      onDone: () => {
        if (G.embers >= 10) { G.embers -= 10; G.player.hp = G.player.maxHp; G.player.stam = G.player.maxStam; toast('Warm soup, warm bed. Fully healed.'); }
        else toast('Berta waves the coin away. “Pay me in stories.” Healed anyway.'),
          G.player.hp = G.player.maxHp;
        saveGame();
      },
    };
    npc.lineIdx++;
    return;
  }
  if (def.role === 'race') {
    G.dialogue = {
      name: def.name, color: def.color, text: def.lines[npc.lineIdx % def.lines.length],
      hint: 'E — see the race board',
      onDone: () => openPanel('races'),
    };
    npc.lineIdx++;
    return;
  }
  G.dialogue = {
    name: def.name, color: def.color,
    text: def.lines[npc.lineIdx % def.lines.length],
    hint: 'E — continue',
  };
  npc.lineIdx++;
}
function advanceDialogue() {
  const d = G.dialogue;
  G.dialogue = null;
  if (d && d.onDone) d.onDone();
  audio.click();
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  audio.ensure();
  const code = e.code;
  if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) e.preventDefault();
  if (e.repeat) { G.keys.add(code); return; }
  G.keys.add(code);
  if (G.panel === 'title') {
    if (code === 'Enter' || code === 'Space') handleButton(G.hasSave ? 'title:continue' : 'title:new');
    return;
  }
  if (code === 'Escape') {
    if (G.dialogue) { G.dialogue = null; return; }
    if (G.panel !== 'none' && G.panel !== 'ending' && G.panel !== 'finale') { closePanel(); return; }
    if (G.panel === 'none') openPanel('pause');
    return;
  }
  if (code === 'KeyM') { G.panel === 'map' ? closePanel() : openPanel('map'); return; }
  if (code === 'Tab' || code === 'KeyI') { G.panel === 'inv' ? closePanel() : openPanel('inv'); return; }
  if (code === 'KeyJ') { G.panel === 'journal' ? closePanel() : openPanel('journal'); return; }
  if (code === 'KeyP') { G.panel === 'photo' ? (G.panel = 'none') : (G.panel = 'photo'); return; }
  if (code === 'KeyH') { openPanel('help'); return; }
  if (G.panel !== 'none') return;
  if (code === 'KeyE' || code === 'Enter') doInteract();
  if (code === 'KeyF') swingLantern();
  if (code === 'Space') jumpOrFlare();
  if (code === 'Digit1') eatItem('apple');
  if (code === 'Digit2') eatItem('honey');
  if (code === 'Digit3') eatItem('stew');
  if (code === 'KeyR') {
    const board = RACES.find(r => dist(G.player.x, G.player.y, r.board[0], r.board[1]) < 260);
    if (board) openPanel('races');
    else toast('Find a race board in a town (or press R near one) for time trials.');
  }
  if (code === 'KeyC') { G.customWaypoint = null; updateQuestTracking(); toast('Waypoint cleared — following the quest route.'); }
});
window.addEventListener('keyup', (e) => G.keys.delete(e.code));
canvas.addEventListener('mousemove', (e) => { G.mouse.x = e.clientX; G.mouse.y = e.clientY; });
canvas.addEventListener('mousedown', (e) => {
  audio.ensure();
  G.mouse.x = e.clientX; G.mouse.y = e.clientY; G.mouse.down = true;
  // Buttons first
  for (let i = G.buttons.length - 1; i >= 0; i--) {
    const b = G.buttons[i];
    if (e.clientX >= b.x && e.clientX <= b.x + b.w && e.clientY >= b.y && e.clientY <= b.y + b.h) {
      handleButton(b.id);
      return;
    }
  }
  if (G.panel === 'map' && G.mapRect) {
    const r = G.mapRect;
    if (e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h) {
      const wx = (e.clientX - r.x) / r.w * WORLD.w;
      const wy = (e.clientY - r.y) / r.h * WORLD.h;
      const shrine = SHRINES.find(s => G.shrinesLit.has(s.id) && dist(wx, wy, s.x, s.y) < 170);
      if (shrine && G.player.mode === 'foot') {
        G.player.x = shrine.x + 40; G.player.y = shrine.y + 60;
        G.cam.x = G.player.x; G.cam.y = G.player.y;
        G.panel = 'none';
        toast('🏮 Lantern-light carries you to ' + shrine.name + '.');
        audio.bell();
        updateQuestTracking();
      } else {
        G.customWaypoint = { x: wx, y: wy, label: 'Your waypoint' };
        updateQuestTracking();
        toast('Waypoint set — follow the dotted gold route. (C clears it.)');
      }
    }
    return;
  }
  if (G.panel !== 'none') return;
  if (G.dialogue) { advanceDialogue(); return; }
  // Click: swing at a nearby wisp, else walk-to point.
  const [wx, wy] = screenToWorld(G, W, H, e.clientX, e.clientY);
  const wispNear = G.world.wisps.some(w => w.hp > 0 && dist(wx, wy, w.x, w.y) < 130);
  if (wispNear && G.player.mode === 'foot') swingLantern(Math.atan2(wy - G.player.y, wx - G.player.x));
  else if (G.player.mode === 'foot') G.moveTarget = { x: wx, y: wy };
});
window.addEventListener('mouseup', () => { G.mouse.down = false; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  G.cam.zoom = clamp(G.cam.zoom * (e.deltaY < 0 ? 1.09 : 0.92), 0.42, 1.35);
}, { passive: false });

function eatItem(id) {
  const item = ITEMS[id];
  if (!item || !(G.inventory[id] > 0)) { toast('No ' + (item ? item.name : id) + ' in your pack.'); return; }
  if (G.player.hp >= G.player.maxHp) { toast('You are already full of health and soup.'); return; }
  take(id);
  G.player.hp = Math.min(G.player.maxHp, G.player.hp + (item.heal || 10));
  toast(`Ate ${item.name} (+${item.heal} ♥)`);
  audio.pickup();
}
function jumpOrFlare() {
  const p = G.player;
  if (p.mode === 'glider') {
    const v = G.vehicles.find(v => v.kind === 'glider');
    if (v.z > 6) { v.z = Math.max(0, v.z - 46); v.vx *= 0.82; v.vy *= 0.82; toast('Flare! A soft, slow descent.'); }
    else launchGlider();
    return;
  }
  if (p.mode !== 'foot' || p.z > 0 || p.swimming) return;
  if (p.stam < 8) return;
  p.stam -= 8;
  p.vz = 340;
  audio.noise(0.08, 0.03, 900);
}
function launchGlider() {
  const v = G.vehicles.find(v => v.kind === 'glider');
  const p = G.player;
  const speed = Math.hypot(v.vx, v.vy);
  if (speed < 150) { toast('The glider needs speed — steer downhill (W) to launch.'); return; }
  v.z = Math.max(v.z, 60);
  toast('🪂 Airborne! Steer with A/D, dive with W, climb gently with S.');
  audio.noise(0.4, 0.06, 1200);
}
function swingLantern(angle = null) {
  const p = G.player;
  if (p.mode !== 'foot' || p.swingCd > 0) return;
  p.swingT = 0.32; p.swingCd = 0.42;
  if (angle !== null) p.angle = angle;
  audio.swing();
  const reach = 118 + G.upgrades.lantern * 22;
  let hitAny = false;
  for (const w of G.world.wisps) {
    if (w.hp <= 0) continue;
    const d = dist(p.x, p.y, w.x, w.y);
    if (d < reach) {
      w.hp -= 1 + (G.upgrades.lantern >= 2 ? 1 : 0);
      w.hurt = 0.35;
      const a = Math.atan2(w.y - p.y, w.x - p.x);
      w.vx += Math.cos(a) * 330; w.vy += Math.sin(a) * 330;
      hitAny = true;
      if (w.hp <= 0) {
        G.stats.wisps++;
        earn(9, 'wisp scattered');
        if (G.stats.wisps >= 10) achieve('wisps', 'Wisp-Scatterer');
        for (const q of SIDE_QUESTS) {
          if (G.sideQuests[q.id] === 'active' && q.kind === 'defeat') {
            G.sideProgress[q.id] = (G.sideProgress[q.id] || 0) + 1;
            if (sideQuestReady(q.id)) toast('Return to Ranger Fen — ' + q.title + ' is done.', 'quest');
          }
        }
        setTimeout(() => { w.hp = 3; w.x = w.hx; w.y = w.hy; }, 45000);
      }
    }
  }
  if (hitAny) { audio.hit(); if (G.settings.shake) G.shake = Math.max(G.shake, 3); }
  updateQuestTracking();
}

// ---------------------------------------------------------------------------
// Simulation
// ---------------------------------------------------------------------------
function inputVector() {
  let x = 0, y = 0;
  const k = G.keys;
  if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
  if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
  if (k.has('KeyW') || k.has('ArrowUp')) y -= 1;
  if (k.has('KeyS') || k.has('ArrowDown')) y += 1;
  if (x && y) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
  return { x, y };
}
function collide(x, y, radius, mode) {
  // World bounds
  x = clamp(x, 60, WORLD.w - 60);
  y = clamp(y, 60, WORLD.h - 60);
  if (mode === 'foot') {
    // Buildings and landmarks block; water is swimmable.
    for (const b of G.world.buildings) {
      const left = b.x - b.w / 2 - radius, right = b.x + b.w / 2 + radius;
      const top = b.y - b.tall * 0.4 - radius, bottom = b.y + radius;
      if (x > left && x < right && y > top && y < bottom) {
        // Push out through the nearest wall so walkers slide around houses.
        const pushes = [[x - left, 'left'], [right - x, 'right'], [y - top, 'top'], [bottom - y, 'bottom']]
          .sort((a, b2) => a[0] - b2[0]);
        if (pushes[0][1] === 'left') x = left;
        else if (pushes[0][1] === 'right') x = right;
        else if (pushes[0][1] === 'top') y = top;
        else y = bottom;
      }
    }
  }
  if (mode === 'cart') {
    if (isWater(x, y) && !onBridge(x, y)) return null; // carts do not swim
    for (const b of G.world.buildings) {
      if (Math.abs(x - b.x) < b.w / 2 + 16 && y > b.y - 34 && y < b.y + 30) return null;
    }
  }
  if (mode === 'boat') {
    if (!isWater(x, y)) return null; // the Moth stays afloat
  }
  return { x, y };
}
function updatePlayer(dt) {
  const p = G.player;
  const input = inputVector();
  const running = G.keys.has('ShiftLeft') || G.keys.has('ShiftRight');
  p.swingT = Math.max(0, p.swingT - dt);
  p.swingCd = Math.max(0, p.swingCd - dt);
  p.hurtCd = Math.max(0, p.hurtCd - dt);
  G.hurtFlash = Math.max(0, G.hurtFlash - dt * 2.2);

  if (p.mode === 'foot') {
    p.swimming = isWater(p.x, p.y) && !onBridge(p.x, p.y) && p.z <= 0;
    if (p.swimming) achieve('swim', 'Mistmere Swimmer');
    let speed = 235 * (1 + G.upgrades.boots * 0.12);
    if (p.swimming) speed = 128;
    else if (terrainAt(p.x, p.y) === 'snow') speed *= 0.82;
    else if (terrainAt(p.x, p.y) === 'sand') speed *= 0.88;
    else if (terrainAt(p.x, p.y) === 'marsh') speed *= 0.86;
    if (running && p.stam > 1 && (input.x || input.y)) {
      speed *= 1.62;
      p.stam = Math.max(0, p.stam - dt * (p.swimming ? 15 : 10));
    } else {
      p.stam = Math.min(p.maxStam, p.stam + dt * 13);
    }
    let mx = input.x, my = input.y;
    if (!mx && !my && G.moveTarget) {
      const d = dist(p.x, p.y, G.moveTarget.x, G.moveTarget.y);
      if (d < 26) G.moveTarget = null;
      else { mx = (G.moveTarget.x - p.x) / d; my = (G.moveTarget.y - p.y) / d; }
    } else if (mx || my) G.moveTarget = null;
    p.moving = !!(mx || my);
    if (p.moving) {
      p.angle = angleLerp(p.angle, Math.atan2(my, mx), dt * 14);
      p.face = mx < -0.1 ? -1 : mx > 0.1 ? 1 : p.face;
      p.walk += dt * (running ? 13 : 9.5);
      const nx = p.x + mx * speed * dt, ny = p.y + my * speed * dt;
      const solved = collide(nx, ny, 20, 'foot');
      if (solved) {
        G.stats.distance += dist(p.x, p.y, solved.x, solved.y);
        p.x = solved.x; p.y = solved.y;
      }
      p.vx = mx * speed; p.vy = my * speed;
      G.stepTimer -= dt;
      if (G.stepTimer <= 0) { G.stepTimer = running ? 0.26 : 0.36; if (!p.swimming) audio.step(); else audio.splash(); }
    } else { p.vx *= 0.8; p.vy *= 0.8; }
    // Jump arc
    if (p.vz !== 0 || p.z > 0) {
      p.z += p.vz * dt;
      p.vz -= 980 * dt;
      if (p.z <= 0) { p.z = 0; p.vz = 0; if (p.swimming) audio.splash(); }
    }
  } else {
    const v = G.vehicles.find(v => v.kind === p.mode);
    updateVehicle(v, input, running, dt);
    p.x = v.x; p.y = v.y; p.vx = v.vx; p.vy = v.vy;
    p.angle = v.angle;
    p.face = Math.cos(v.angle) >= 0 ? 1 : -1;
    p.moving = Math.hypot(v.vx, v.vy) > 24;
    p.swimming = false;
    p.stam = Math.min(p.maxStam, p.stam + dt * 9);
    G.stats.distance += Math.hypot(v.vx, v.vy) * dt;
  }
  // Slow regeneration when safe and fed by daylight
  if (p.hurtCd <= 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + dt * 1.1);
  // Region + discovery
  G.region = regionAt(p.x, p.y);
  if (G.region.id !== G.lastRegionId && G.started && G.panel === 'none') {
    G.lastRegionId = G.region.id;
    banner(G.region.sub, G.region.name.toUpperCase(), G.region.blurb.split('.')[0] + '.');
    if (G.region.id !== 'port') achieve('first-steps', 'First Steps');
  }
  for (const l of LANDMARKS) {
    if (!G.discovered.has(l.id) && dist(p.x, p.y, l.x, l.y) < 330) {
      G.discovered.add(l.id);
      toast('✦ Landmark discovered — ' + l.name, 'quest');
      banner('Landmark discovered', l.name, l.desc);
      audio.discover();
      earn(12, 'discovery');
      if (G.discovered.size >= 5) achieve('landmarks-5', 'Wayfarer');
      if (G.discovered.size >= LANDMARKS.length) achieve('landmarks-all', 'Keeper of the Map');
      updateQuestTracking();
    }
  }
  // Shards and acorns
  for (const s of G.world.shards) {
    if (!s.taken && dist(p.x, p.y, s.x, s.y) < 58) {
      s.taken = true;
      give('shard', 1, true);
      toast(`◆ Lantern shard gathered (${G.inventory.shard} carried)`);
      audio.shard();
      if (G.daily && G.daily.active) {
        G.daily.got++;
        if (G.daily.got >= G.daily.goal) {
          G.daily.active = false;
          toast('☀ Daily challenge complete!', 'quest');
          earn(80, 'daily challenge');
          audio.fanfare();
        } else {
          G.customWaypoint = questTargetPoint({ kind: 'collect', item: 'shard' });
        }
      }
      updateQuestTracking();
    }
  }
  for (const a of G.world.acorns) {
    if (!a.taken && dist(p.x, p.y, a.x, a.y) < 52) {
      a.taken = true;
      give('acorn', 1, true);
      toast('⬤ Golden acorn found — the Great Tree approves.');
      audio.shard();
    }
  }
  G.interact = G.panel === 'none' && !G.dialogue ? nearestInteract() : null;
  G.prompt = G.interact ? G.interact.label : null;
  checkQuestArrivals();
}
function updateVehicle(v, input, boost, dt) {
  const p = G.player;
  if (v.kind === 'cart') {
    const onRoadNow = onRoad(v.x, v.y) || onBridge(v.x, v.y);
    const maxSpeed = (onRoadNow ? 470 : 285) * (1 + G.upgrades.cart * 0.15);
    const accel = 540;
    if (input.x || input.y) {
      const targetAngle = Math.atan2(input.y, input.x);
      v.angle = angleLerp(v.angle, targetAngle, dt * 2.6);
      v.vx += Math.cos(v.angle) * accel * dt;
      v.vy += Math.sin(v.angle) * accel * dt;
    }
    const drag = onRoadNow ? 0.36 : 1.0;
    v.vx -= v.vx * drag * dt; v.vy -= v.vy * drag * dt;
    const speed = Math.hypot(v.vx, v.vy);
    if (speed > maxSpeed) { v.vx *= maxSpeed / speed; v.vy *= maxSpeed / speed; }
    const nx = v.x + v.vx * dt, ny = v.y + v.vy * dt;
    const solved = collide(nx, ny, 44, 'cart') || collide(nx, v.y, 44, 'cart') || collide(v.x, ny, 44, 'cart');
    if (solved) { v.x = solved.x; v.y = solved.y; }
    else { v.vx *= 0.25; v.vy *= 0.25; if (speed > 180) toast('The cart cannot cross deep water — find a bridge or the ferry.'); }
    v.wheel += speed * dt / 21 * (Math.cos(v.angle) >= 0 ? 1 : -1);
    if (speed > 60 && Math.random() < dt * 2) audio.creak();
  } else if (v.kind === 'boat') {
    const maxSpeed = 430 * (1 + G.upgrades.boat * 0.15);
    // Wind favours eastward sailing; the Moth still answers any heading.
    if (input.x || input.y) {
      const targetAngle = Math.atan2(input.y, input.x);
      v.angle = angleLerp(v.angle, targetAngle, dt * (1.5 + G.upgrades.boat * 0.25));
      const windBonus = 1 + Math.max(0, Math.cos(v.angle)) * 0.22;
      v.vx += Math.cos(v.angle) * 255 * windBonus * dt;
      v.vy += Math.sin(v.angle) * 255 * windBonus * dt;
    }
    v.vx -= v.vx * 0.42 * dt; v.vy -= v.vy * 0.42 * dt;
    const speed = Math.hypot(v.vx, v.vy);
    if (speed > maxSpeed) { v.vx *= maxSpeed / speed; v.vy *= maxSpeed / speed; }
    const nx = v.x + v.vx * dt, ny = v.y + v.vy * dt;
    const solved = collide(nx, ny, 40, 'boat') || collide(nx, v.y, 40, 'boat') || collide(v.x, ny, 40, 'boat');
    if (solved) { v.x = solved.x; v.y = solved.y; }
    else { v.vx *= 0.3; v.vy *= 0.3; if (speed > 160) toast('Shallows! The Moth grounds softly — steer back to deep water.'); }
    if (speed > 90 && Math.random() < dt * 1.4) audio.splash();
  } else if (v.kind === 'glider') {
    const airborne = v.z > 4;
    const maxSpeed = airborne ? 560 : 330;
    if (input.x || input.y) {
      const targetAngle = Math.atan2(input.y, input.x);
      const turn = airborne ? 1.7 : 2.4;
      const before = v.angle;
      v.angle = angleLerp(v.angle, targetAngle, dt * turn);
      v.bank = clamp((v.angle - before) / Math.max(dt, 0.001) * 0.14, -0.4, 0.4);
      const accel = airborne ? 300 : 380;
      v.vx += Math.cos(v.angle) * accel * dt;
      v.vy += Math.sin(v.angle) * accel * dt;
    } else v.bank = lerp(v.bank || 0, 0, dt * 3);
    const drag = airborne ? 0.16 : 0.9;
    v.vx -= v.vx * drag * dt; v.vy -= v.vy * drag * dt;
    const speed = Math.hypot(v.vx, v.vy);
    if (speed > maxSpeed) { v.vx *= maxSpeed / speed; v.vy *= maxSpeed / speed; }
    v.x = clamp(v.x + v.vx * dt, 60, WORLD.w - 60);
    v.y = clamp(v.y + v.vy * dt, 60, WORLD.h - 60);
    if (airborne) {
      // Sink, softened by canvas upgrades and by speed; S climbs, W dives.
      let sink = 26 - G.upgrades.glider * 5 - speed * 0.022;
      if (input.y > 0 && input.x === 0) sink -= 15;      // gentle climb on S alone is odd; use Shift
      if (boost) sink -= 17;                              // Shift rides a thermal
      if (G.keys.has('KeyW') && !input.x) sink += 12;
      v.z -= sink * dt;
      if (v.z <= 0) {
        v.z = 0;
        if (isWater(v.x, v.y)) { toast('A splashy landing! The glider floats, more or less.'); audio.splash(); }
        else toast('Touchdown. Canvas, courage, and a soft field.');
      }
    } else if (speed > 265 && (terrainAt(v.x, v.y) === 'snow' || v.y < 1500 || boost)) {
      v.z = 46;
      toast('🪂 Airborne! Shift rides thermals, Space flares to land.');
    }
    p.z = v.z;
  }
}
function updateNpcs(dt) {
  const night = G.timeHours > 21.5 || G.timeHours < 5.5;
  for (const npc of G.npcs) {
    const dHome = dist(npc.x, npc.y, npc.def.home[0], npc.def.home[1]);
    const dPlayer = dist(npc.x, npc.y, G.player.x, G.player.y);
    if (dPlayer < 130 && G.player.mode === 'foot') {
      npc.moving = false;
      npc.face = G.player.x >= npc.x ? 1 : -1;
      continue;
    }
    npc.wait -= dt;
    if (npc.wait <= 0) {
      const rng = Math.random;
      const radius = night ? 60 : 210;
      npc.tx = npc.def.home[0] + (rng() - 0.5) * radius * 2;
      npc.ty = npc.def.home[1] + (rng() - 0.5) * radius * 1.4;
      if (isWater(npc.tx, npc.ty)) { npc.tx = npc.def.home[0]; npc.ty = npc.def.home[1]; }
      npc.wait = 3 + rng() * 7;
    }
    const d = dist(npc.x, npc.y, npc.tx, npc.ty);
    if (d > 14) {
      const speed = npc.speed * (night ? 0.55 : 1);
      npc.x += (npc.tx - npc.x) / d * speed * dt;
      npc.y += (npc.ty - npc.y) / d * speed * dt;
      npc.face = npc.tx >= npc.x ? 1 : -1;
      npc.walk += dt * 8;
      npc.moving = true;
    } else npc.moving = false;
    if (dHome > 520) { npc.x = npc.def.home[0]; npc.y = npc.def.home[1]; }
  }
}
function updateWisps(dt) {
  const p = G.player;
  const nightFactor = (G.timeHours > 18.5 || G.timeHours < 6) ? 1.35 : 0.8;
  for (const w of G.world.wisps) {
    if (w.hp <= 0) continue;
    w.hurt = Math.max(0, w.hurt - dt);
    const d = dist(w.x, w.y, p.x, p.y);
    let ax = 0, ay = 0;
    if (d < 430 && p.mode === 'foot') {
      ax = (p.x - w.x) / (d || 1) * 150 * nightFactor;
      ay = (p.y - w.y) / (d || 1) * 150 * nightFactor;
      w.state = 'chase';
    } else {
      const dh = dist(w.x, w.y, w.hx, w.hy);
      if (dh > 60) { ax = (w.hx - w.x) / dh * 60; ay = (w.hy - w.y) / dh * 60; }
      ax += Math.sin(G.t * 0.9 + w.phase) * 34;
      ay += Math.cos(G.t * 1.1 + w.phase) * 34;
      w.state = 'drift';
    }
    w.vx += ax * dt; w.vy += ay * dt;
    w.vx -= w.vx * 1.7 * dt; w.vy -= w.vy * 1.7 * dt;
    w.x += w.vx * dt; w.y += w.vy * dt;
    if (d < 52 && p.mode === 'foot' && p.hurtCd <= 0 && p.z <= 0) {
      p.hp -= 9;
      p.hurtCd = 0.9;
      G.hurtFlash = 1;
      if (G.settings.shake) G.shake = Math.max(G.shake, 6);
      audio.hurt();
      toast('A thorn wisp stings! Swing your lantern (F / click).');
      if (p.hp <= 0) {
        p.hp = Math.ceil(p.maxHp * 0.55);
        const shrine = SHRINES.filter(s => G.shrinesLit.has(s.id))
          .sort((a, b) => dist(p.x, p.y, a.x, a.y) - dist(p.x, p.y, b.x, b.y))[0] || SHRINES[0];
        p.x = shrine.x + 50; p.y = shrine.y + 70;
        G.cam.x = p.x; G.cam.y = p.y;
        banner('The lantern relights you', shrine.name.toUpperCase(), 'Keepers fall down. Keepers get up.');
        audio.bell();
      }
    }
  }
}
function updateWorld(dt) {
  // Clock: a full day in about twelve minutes.
  const before = G.timeHours;
  G.timeHours += dt * (24 / 720);
  if (G.timeHours >= 24) { G.timeHours -= 24; G.day++; toast('☀ Day ' + G.day + ' in Lantern Vale.'); }
  if (before < 18.2 && G.timeHours >= 18.2) toast('🌇 Golden hour — the vale shows off.');
  if (before < 20.4 && G.timeHours >= 20.4) {
    G.festival = G.day % 2 === 1;
    if (G.festival) {
      toast('🏮 Festival of Lanterns tonight in Port Lantern!');
      if (dist(G.player.x, G.player.y, 980, 3050) < 900) achieve('festival', 'Festival of Lanterns');
    }
  }
  if (G.timeHours > 5 && G.timeHours < 17) G.festival = false;
  // Weather follows the region, changing slowly.
  G.weatherTimer -= dt;
  if (G.weatherTimer <= 0) {
    G.weatherTimer = 75 + Math.random() * 90;
    const options = G.region.weather || ['clear'];
    G.weather = options[Math.floor(Math.random() * options.length)];
  }
  for (const node of G.world.nodes) {
    if (node.respawn > 0) {
      node.respawn -= dt;
      if (node.respawn <= 0 && node.kind !== 'fish') node.amount = 3;
    }
  }
  if (G.race) {
    G.race.time += dt;
    const [cx, cy] = G.race.course.pts[G.race.next];
    if (dist(G.player.x, G.player.y, cx, cy) < 105) {
      G.race.next++;
      audio.discover();
      if (G.race.next >= G.race.course.pts.length) finishRace();
      else toast(`Checkpoint ${G.race.next}/${G.race.course.pts.length}`);
    }
  }
  if (G.daily && G.daily.active) {
    G.daily.left -= dt;
    if (G.daily.left <= 0) {
      G.daily.active = false;
      toast('☀ Daily challenge ended — ' + G.daily.got + '/' + G.daily.goal + ' shards. Tomorrow, another seed.');
    }
  }
  for (const toastItem of G.toasts) toastItem.left -= dt;
  G.toasts = G.toasts.filter(t => t.left > 0);
  if (G.banner) { G.banner.left -= dt; if (G.banner.left <= 0) G.banner = null; }
  G.saveTimer += dt;
  if (G.saveTimer > 25 && G.started && G.panel === 'none') { G.saveTimer = 0; saveGame(); }
}
function updateCamera(dt) {
  if (G.shotMode) return; // staged screenshot scenes keep their framing
  const p = G.player;
  let tx = p.x, ty = p.y;
  if (G.panel === 'title') {
    // Slow golden drift over Port Lantern behind the title.
    const a = G.t * 0.045;
    tx = 980 + Math.cos(a) * 260;
    ty = 3020 + Math.sin(a * 0.8) * 150;
    G.cam.zoom = lerp(G.cam.zoom, 0.62, dt * 1.5);
    G.timeHours = 18.35;
    G.weather = 'petals';
    G.festival = false;
  } else if (G.panel === 'photo') {
    const input = inputVector();
    G.cam.x += input.x * 520 * dt;
    G.cam.y += input.y * 520 * dt;
    return;
  } else {
    // Look ahead in the direction of travel.
    tx += clamp(p.vx * 0.32, -190, 190);
    ty += clamp(p.vy * 0.32, -140, 140);
  }
  const k = 1 - Math.pow(0.0018, dt);
  G.cam.x = lerp(G.cam.x, tx, k);
  G.cam.y = lerp(G.cam.y, ty, k);
  G.shake = Math.max(0, G.shake - dt * 26);
}

// ---------------------------------------------------------------------------
// Screenshot staging (?shot=1..4) — exact scenes for the entry screenshots.
// These set up real game state; the renders are the game's own code.
// ---------------------------------------------------------------------------
function stageShot(n) {
  newGame(false);
  G.shotMode = true;
  G.panelShiftX = 0;
  G.panel = 'none';
  G.embers = 386;
  G.inventory = { shard: 7, apple: 4, honey: 2, fish: 3, herb: 3, ore: 2, acorn: 3, plum: 2, stew: 1, tonic: 1 };
  G.upgrades = { boots: 1, lantern: 2, pack: 1, cart: 1, boat: 1, glider: 0, heart: 1 };
  applyUpgradeStats(true);
  if (n === 1) {
    // Cover: golden hour in Port Lantern, cart ready, clock tower, market,
    // lighthouse over the harbour, quest card + minimap route.
    G.timeHours = 18.35; G.weather = 'petals'; G.day = 3;
    G.mainIdx = 3; // Grandmother's Flour — route east across Amberfields
    G.lastRegionId = 'port';
    G.discovered = new Set(['market', 'clocktower', 'dock', 'lighthouse', 'windmill']);
    G.shrinesLit = new Set(['sh-port', 'sh-fields']);
    G.player.x = 984; G.player.y = 3342; G.player.angle = -0.25; G.player.face = 1;
    const cart = G.vehicles.find(v => v.kind === 'cart');
    cart.x = 1152; cart.y = 3302; cart.angle = 0.1;
    const boat = G.vehicles.find(v => v.kind === 'boat');
    boat.x = 862; boat.y = 3572; boat.angle = 0.2;
    G.cam.x = 905; G.cam.y = 3140; G.cam.zoom = 0.57;
    for (const s of G.world.shards) if (dist(s.x, s.y, G.player.x, G.player.y) < 300) s.taken = true;
    banner('', '', '');
    G.banner = null;
  } else if (n === 2) {
    // Full map: regions, landmarks, dotted route to the windmill.
    G.timeHours = 11.2; G.weather = 'clear'; G.day = 3;
    G.mainIdx = 3; G.lastRegionId = 'fields';
    G.discovered = new Set(['market', 'clocktower', 'dock', 'lighthouse', 'windmill', 'orchard', 'great-tree', 'lodge', 'falls', 'stones', 'stilts', 'bridge']);
    G.shrinesLit = new Set(['sh-port', 'sh-fields', 'sh-wilds', 'sh-marsh']);
    G.player.x = 1240; G.player.y = 2980;
    G.cam.x = G.player.x; G.cam.y = G.player.y; G.cam.zoom = 0.7;
    G.panel = 'map';
    G.banner = null;
  } else if (n === 3) {
    // Sailing Mistmere in the rain toward the Sunken Bell, stilt village
    // and Reedwater behind, quest card + minimap.
    G.timeHours = 15.4; G.weather = 'rain'; G.day = 4;
    G.mainIdx = 6; G.lastRegionId = 'marsh'; // The Sunken Bell
    G.discovered = new Set(['market', 'clocktower', 'dock', 'lighthouse', 'windmill', 'orchard', 'great-tree', 'lodge', 'falls', 'stones', 'stilts', 'sunken', 'bridge', 'ferry']);
    G.shrinesLit = new Set(['sh-port', 'sh-fields', 'sh-wilds', 'sh-marsh']);
    const boat = G.vehicles.find(v => v.kind === 'boat');
    boat.x = 3430; boat.y = 2140; boat.angle = -0.18; boat.vx = 105; boat.vy = -18;
    G.player.mode = 'boat';
    G.player.x = boat.x; G.player.y = boat.y; G.player.angle = boat.angle;
    G.cam.x = 3570; G.cam.y = 2090; G.cam.zoom = 0.57;
    for (const s of G.world.shards) if (dist(s.x, s.y, boat.x, boat.y) < 520) s.taken = true;
    G.banner = null;
  } else if (n === 4) {
    // Night festival in Port Lantern with the pack/upgrades panel open
    // over the living, lantern-lit town.
    G.timeHours = 20.9; G.lastRegionId = 'port'; G.weather = 'clear'; G.day = 5; G.festival = true;
    G.mainIdx = 4;
    G.discovered = new Set(['market', 'clocktower', 'dock', 'lighthouse', 'windmill', 'orchard', 'great-tree', 'lodge', 'falls', 'stones']);
    G.shrinesLit = new Set(['sh-port', 'sh-fields', 'sh-wilds']);
    G.player.x = 1006; G.player.y = 3096;
    const cart = G.vehicles.find(v => v.kind === 'cart');
    cart.x = 1140; cart.y = 3060; cart.angle = 0.2;
    G.cam.x = 855; G.cam.y = 3040; G.cam.zoom = 0.46;
    G.panel = 'inv'; G.panelShiftX = 118;
    G.banner = null;
  }
  updateQuestTracking();
  G.toasts = [];
  if (n === 4) G.toasts.push({ text: '🏮 Festival of Lanterns — Port Lantern tonight', kind: 'quest', left: 9 });
  
}

// ---------------------------------------------------------------------------
// Frame loop
// ---------------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  G.t += dt;
  const playing = G.panel === 'none' || G.panel === 'photo';
  if (G.panel === 'title') {
    updateNpcs(dt);
    updateCamera(dt);
  } else if (playing && !G.dialogue) {
    updatePlayer(dt);
    updateNpcs(dt);
    updateWisps(dt);
    updateWorld(dt);
    updateCamera(dt);
  } else if (G.dialogue) {
    updateNpcs(dt);
    updateWorld(dt);
  }
  audio.setMood(G.region.id, G.timeHours > 19.5 || G.timeHours < 6);
  audio.update();

  G.buttons = [];
  ctx.save();
  if (G.shake > 0 && G.settings.shake) {
    ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
  }
  drawWorld(ctx, W, H, G);
  ctx.restore();

  if (G.panel === 'title') drawTitle(ctx, W, H, G);
  else if (G.panel === 'photo') drawPhotoFrame(ctx, W, H, G);
  else if (G.panel === 'map') { drawHUD(ctx, W, H, G); drawFullMap(ctx, W, H, G); }
  else if (G.panel === 'inv') { drawHUD(ctx, W, H, G); drawInventory(ctx, W, H, G); }
  else if (G.panel === 'journal') { drawHUD(ctx, W, H, G); drawJournal(ctx, W, H, G); }
  else if (G.panel === 'shop') { drawHUD(ctx, W, H, G); drawShop(ctx, W, H, G); }
  else if (G.panel === 'pause') { drawHUD(ctx, W, H, G); drawPause(ctx, W, H, G); }
  else if (G.panel === 'help') { if (G.started) drawHUD(ctx, W, H, G); drawHelp(ctx, W, H, G); }
  else if (G.panel === 'settings') { if (G.started) drawHUD(ctx, W, H, G); drawSettings(ctx, W, H, G); }
  else if (G.panel === 'races') { drawHUD(ctx, W, H, G); drawRaceBoard(ctx, W, H, G); }
  else if (G.panel === 'finale') { drawHUD(ctx, W, H, G); drawFinaleChoice(ctx, W, H, G); }
  else if (G.panel === 'ending') { drawHUD(ctx, W, H, G); drawEnding(ctx, W, H, G); }
  else drawHUD(ctx, W, H, G);
}

// Boot: shot staging, or the title over golden Port Lantern.
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) stageShot(Number(shot) || 1);
else {
  G.panel = 'title';
  G.timeHours = 18.35;
  G.weather = 'petals';
  G.cam.x = 980; G.cam.y = 3020; G.cam.zoom = 0.62;
  updateQuestTracking();
}
requestAnimationFrame(frame);

// A small handle for automated playtests (and curious keepers in the console).
window.__LANTERN__ = {
  G, newGame, loadGame, saveGame, stageShot, handleButton, doInteract,
  swingLantern, startRace, startDaily, chooseEnding, updateQuestTracking,
  version: 'lantern-vale-1.0',
};
