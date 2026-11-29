// lib.js — shared harness for the Hope Starts Small E2E playtest.
// The game ships as an IIFE with no debug surface, so the harness
// serves the EXACT shipped game.js with one inert line injected
// before the closing `})();` exposing internals as window.__HSS.
// Production files are never modified by the harness.
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const EXE = process.env.HOME + '/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome';
const ROOT = process.env.HOME + '/workspace/hope-starts-small-game';
const URL = 'http://localhost:8907/index.html';
const TILE = 48;
const sleep = ms => new Promise(r => setTimeout(r, ms));

let _hook = null;
function hookSource() {
  if (_hook) return _hook;
  const src = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
  const expose = '\n;window.__HSS = { G, Input, Music, startBattle, startIntro, endIntro, loadGame, saveGame, newGame, isSolidTile, tileAt, playerTile, xpNext, alvinMaxHp, alvinAtk, knownMoves, shopRows, shopPrice, openShop, doSleep, doWine, seasonKey, fieldTilesList, boxSolid, tryInteract, collectWild, rescuedCount, wildFoundCount, totalGather, areaKeyAt, hasItem };\n';
  _hook = src.replace(/\}\)\(\);\s*$/, expose + '})();');
  if (!_hook.includes('__HSS')) throw new Error('hook injection failed');
  return _hook;
}

// ---------- result bookkeeping ----------
let passCount = 0, failCount = 0;
const failures = [];
function check(name, ok, detail) {
  if (ok) { passCount++; console.log('PASS ' + name); }
  else { failCount++; failures.push(name + (detail ? ' :: ' + detail : '')); console.log('FAIL ' + name + (detail ? ' :: ' + detail : '')); }
  return ok;
}
function info(msg) { console.log('INFO ' + msg); }
function summary(tag) {
  console.log('== ' + tag + ': ' + passCount + ' passed, ' + failCount + ' failed ==');
  return { passCount, failCount, failures };
}

// ---------- browser ----------
async function launch(opts = {}) {
  const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });
  const context = await browser.newContext({
    viewport: opts.viewport || { width: 1280, height: 800 },
    hasTouch: !!opts.touch, isMobile: !!opts.touch,
    deviceScaleFactor: opts.dsf || 1,
  });
  const page = await context.newPage();
  const errors = [], failed = [], extErrors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const loc = (m.location() || {}).url || '';
    // the GoatCounter analytics script is external and unreachable from this
    // sandbox; its load failures are environment noise, not game errors
    if (/zgo\.at|goatcounter/.test(loc)) { extErrors.push('EXT: ' + m.text() + ' @ ' + loc); return; }
    errors.push('CONSOLE: ' + m.text() + (loc ? ' @ ' + loc : ''));
  });
  page.on('requestfailed', r => failed.push('REQFAIL ' + r.url() + ' :: ' + ((r.failure() || {}).errorText || '')));
  page.on('response', r => { if (r.status() >= 400) failed.push('HTTP' + r.status() + ' ' + r.url()); });
  await page.route('**/game.js', route => route.fulfill({ contentType: 'application/javascript', body: hookSource() }));
  if (opts.seedSave !== undefined) {
    await page.goto('http://localhost:8907/'); // directory listing: any same-origin page
    await page.evaluate(s => { if (s === null) localStorage.removeItem('hss-save-v1'); else localStorage.setItem('hss-save-v1', s); }, opts.seedSave);
  } else if (opts.clearSave) {
    await page.goto('http://localhost:8907/');
    await page.evaluate(() => { localStorage.removeItem('hss-save-v1'); localStorage.removeItem('hss-music'); });
  }
  await page.goto(URL);
  await page.waitForFunction(() => window.__HSS && window.__HSS.G.worldReady, null, { timeout: 30000 });
  await sleep(400);
  return { browser, context, page, errors, failed, extErrors };
}

// ---------- state ----------
const ev = (page, fn, arg) => page.evaluate(fn, arg);
function st(page) {
  return page.evaluate(() => {
    const H = window.__HSS, g = H.G;
    const pt = H.playerTile();
    return {
      mode: g.mode, lead: g.lead, px: g.px, py: g.py, tx: pt.x, ty: pt.y,
      berries: g.berries, lv: g.lv, xp: g.xp, hp: g.hp, maxHp: H.alvinMaxHp(),
      day: g.day, clockMin: g.clockMin, arrived: g.arrived,
      rescues: Object.keys(g.rescues).length, rescueNames: Object.keys(g.rescues),
      bosses: { ...g.bosses }, wild: g.wildOrder.length, fullGather: g.fullGatherDone,
      dialogue: !!g.dialogue, choice: !!g.choice,
      choiceOpts: g.choice ? g.choice.options.slice() : null, choiceSel: g.choice ? g.choice.sel : -1,
      shop: g.shop ? { sel: g.shop.sel, isBarn: g.shop.isBarn, rows: g.shop.rows.map(r => r.type + (r.key ? ':' + r.key : '')) } : null,
      battle: g.battle ? { foe: g.battle.foe, phase: g.battle.phase, sel: g.battle.sel, foeHp: g.battle.foeHp, foeMax: g.battle.foeMax, boss: g.battle.boss, msg: (g.battle.msgQueue || [])[0] || '' } : null,
      battleFx: g.battleFx, paused: g.paused, registerOpen: g.registerOpen, mapOpen: g.mapOpen,
      intro: g.intro ? { step: g.intro.step, line: g.intro.line, t: g.intro.t } : null,
      titleSel: g.titleSel, selIdx: g.selIdx, pauseSel: g.pauseSel,
      toast: g.toast ? g.toast.text : null,
      eg: g.endgame ? {
        day: g.endgame.day, totalHarvested: g.endgame.totalHarvested, wineStep: g.endgame.wineStep,
        longTending: g.endgame.longTending, scarecrowPlaced: g.endgame.scarecrowPlaced,
        frostTonight: g.endgame.frostTonight, bushes: g.endgame.bushes.length,
        seedlingsPlanted: g.endgame.seedlingsPlanted,
      } : null,
      bag: { ...g.bag }, hasSave: g.hasSave, musicOn: H.Music.on,
      visitedCount: g.visited ? g.visited.reduce((a, b) => a + b, 0) : 0,
    };
  });
}
const sites = page => page.evaluate(() => window.__HSS.G.sites.map(s => ({ name: s.name, x: s.x, y: s.y, done: s.done, type: s.def.type, foe: s.def.foe || null })));
const wildList = page => page.evaluate(() => window.__HSS.G.wild.map(w => ({ id: w.id, x: w.x, y: w.y, found: !!window.__HSS.G.wildFound[w.id] })));
const standsList = page => page.evaluate(() => window.__HSS.G.stands.map(s => ({ x: s.x, y: s.y, idx: s.idx, name: s.name, visited: s.visited })));
const fieldTiles = page => page.evaluate(() => window.__HSS.fieldTilesList());
const bushes = page => page.evaluate(() => window.__HSS.G.endgame ? window.__HSS.G.endgame.bushes.map(b => ({ name: b.name, x: b.x, y: b.y, stage: b.stage, needsWater: b.needsWater, weeds: b.weeds, blanket: b.blanket, wildId: b.wildId != null ? b.wildId : null })) : null);
const saveRaw = page => page.evaluate(() => localStorage.getItem('hss-save-v1'));

// ---------- input ----------
async function tap(page, key, ms = 150) { await page.keyboard.press(key); await sleep(ms); }
async function pressUntil(page, key, pred, tries = 30, gap = 170) {
  for (let i = 0; i < tries; i++) { if (await pred()) return true; await tap(page, key, gap); }
  return pred();
}
// advance any dialogue to completion (real Z presses)
async function clearDialogue(page, maxPresses = 60) {
  for (let i = 0; i < maxPresses; i++) {
    const s = await st(page);
    if (!s.dialogue) return true;
    await tap(page, 'z', 130);
  }
  return !(await st(page)).dialogue;
}
// choose index i in an open choice menu (verify-and-retry on sel)
async function choose(page, idx, tries = 12) {
  for (let t = 0; t < tries; t++) {
    const s = await st(page);
    if (!s.choice) return false;
    if (s.choiceSel === idx) { await tap(page, 'z', 180); return true; }
    const n = s.choiceOpts.length;
    const fwd = (idx - s.choiceSel + n) % n;
    await tap(page, fwd <= n / 2 ? 'ArrowDown' : 'ArrowUp', 130);
  }
  return false;
}
// select index i in the battle main menu (cycles linearly)
async function battleMenuPick(page, idx, tries = 14) {
  for (let t = 0; t < tries; t++) {
    const s = await st(page);
    if (!s.battle || s.battle.phase !== 'menu') return false;
    if (s.battle.sel === idx) { await tap(page, 'z', 180); return true; }
    const n = 5, fwd = (idx - s.battle.sel + n) % n;
    await tap(page, fwd <= n / 2 ? 'ArrowDown' : 'ArrowUp', 120);
  }
  return false;
}
async function battleSubPick(page, idx, tries = 14) { // fight/bag submenus
  for (let t = 0; t < tries; t++) {
    const s = await st(page);
    if (!s.battle || (s.battle.phase !== 'fight' && s.battle.phase !== 'bag')) return false;
    if (s.battle.sel === idx) { await tap(page, 'z', 180); return true; }
    await tap(page, 'ArrowDown', 120);
  }
  return false;
}
// wait out the encounter flash, then advance battle messages to a menu phase
async function battleToMenu(page, timeout = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const s = await st(page);
    if (!s.battle) return 'ended';
    if (s.battleFx > 0) { await sleep(150); continue; }
    if (s.battle.phase === 'menu' || s.battle.phase === 'fight' || s.battle.phase === 'bag') return s.battle.phase;
    await tap(page, 'z', 110); // advance message
  }
  return 'timeout';
}
// Fight the current battle with a strategy fn(page)->action until it ends.
// strategy returns one of: {menu:idx} main-menu pick, {move:idx}, {bag:idx}, or null for default bark.
// Returns {result:'ended', before, after}
async function fightBattle(page, strategy, maxTurns = 60) {
  const before = await st(page);
  for (let turn = 0; turn < maxTurns; turn++) {
    const ph = await battleToMenu(page);
    if (ph === 'ended') return { result: 'ended', before, after: await st(page) };
    if (ph === 'timeout') return { result: 'timeout', before, after: await st(page) };
    const s = await st(page);
    if (!s.battle) return { result: 'ended', before, after: s };
    const act = strategy ? await strategy(s, turn) : { move: 0 };
    if (!act) return { result: 'noaction', before, after: s };
    if (act.move !== undefined) {
      await battleMenuPick(page, 0);
      const ph2 = await battleToMenu(page, 4000);
      if (ph2 === 'ended') return { result: 'ended', before, after: await st(page) };
      await battleSubPick(page, act.move);
    } else if (act.bag !== undefined) {
      await battleMenuPick(page, 2);
      const ph2 = await battleToMenu(page, 4000);
      if (ph2 === 'ended') return { result: 'ended', before, after: await st(page) };
      await battleSubPick(page, act.bag);
    } else if (act.menu !== undefined) {
      await battleMenuPick(page, act.menu);
    }
  }
  return { result: 'maxturns', before, after: await st(page) };
}

// ---------- movement ----------
// BFS path over the game's own collision (in-page), 4-directional.
function computePath(page, tx, ty) {
  return page.evaluate(([tx, ty]) => {
    const H = window.__HSS, g = H.G;
    const W = g.cols, Hh = g.rows, N = W * Hh;
    const start = H.playerTile();
    const sIdx = start.y * W + start.x, tIdx = ty * W + tx;
    if (sIdx === tIdx) return [];
    const prev = new Int32Array(N).fill(-1);
    const seen = new Uint8Array(N);
    const q = [sIdx]; seen[sIdx] = 1;
    const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    let found = false;
    while (q.length) {
      const cur = q.shift();
      if (cur === tIdx) { found = true; break; }
      const cx = cur % W, cy = (cur / W) | 0;
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= Hh) continue;
        const ni = ny * W + nx;
        if (seen[ni]) continue;
        seen[ni] = 1;
        if (H.isSolidTile(nx, ny) && ni !== tIdx) continue;
        prev[ni] = cur; q.push(ni);
      }
    }
    if (!found && prev[tIdx] === -1 && tIdx !== sIdx) return null;
    const path = [];
    let cur = tIdx;
    while (cur !== sIdx && cur !== -1) { path.push({ x: cur % W, y: (cur / W) | 0 }); cur = prev[cur]; }
    path.reverse();
    return path;
  }, [tx, ty]);
}
// Walk the real map tile-by-tile. Stops early if a battle/dialogue/shop/choice opens.
// Returns 'arrived' | 'blocked' | 'battle' | 'dialogue' | 'choice' | 'shop' | 'timeout'
async function walkTo(page, tx, ty, opts = {}) {
  const timeout = opts.timeout || 120000;
  const t0 = Date.now();
  let path = await computePath(page, tx, ty);
  if (path === null) return 'blocked';
  let stuckSince = Date.now(), lastPos = '';
  while (Date.now() - t0 < timeout) {
    const s = await st(page);
    if (s.battle) return 'battle';
    if (s.dialogue) return 'dialogue';
    if (s.choice) return 'choice';
    if (s.shop) return 'shop';
    if (s.tx === tx && s.ty === ty) return 'arrived';
    // find current position in remaining path
    let idx = path.findIndex(p => p.x === s.tx && p.y === s.ty);
    if (idx === -1) { // drifted off path: replan
      path = await computePath(page, tx, ty);
      if (path === null) return 'blocked';
      idx = -1;
    }
    const next = path[idx + 1];
    if (!next) return 'arrived';
    const key = next.x > s.tx ? 'ArrowRight' : next.x < s.tx ? 'ArrowLeft' : next.y > s.ty ? 'ArrowDown' : 'ArrowUp';
    await page.keyboard.down(key);
    // poll until we are near the CENTRE of the next tile (or something interrupts)
    // NOTE (probe-straddle): stopping the instant the tile changes leaves the
    // player 0-11px into the tile, where the 12px-tall collision box still
    // overlaps the row above — a solid bush/tree there then blocks sideways
    // movement (e.g. HOPE at 684,206 blocks westward from 685,207). Driving
    // to the tile centre clears the box into the current row, as a human
    // holding the key naturally does.
    const cx = next.x * TILE + 24, cy = next.y * TILE + 24;
    const t1 = Date.now();
    let moved = false;
    while (Date.now() - t1 < 3000) {
      await sleep(60);
      const s2 = await st(page);
      if (s2.battle || s2.dialogue || s2.choice || s2.shop) { await page.keyboard.up(key); return s2.battle ? 'battle' : s2.dialogue ? 'dialogue' : s2.choice ? 'choice' : 'shop'; }
      const pastCentre = key === 'ArrowLeft' ? s2.px <= cx + 6 : key === 'ArrowRight' ? s2.px >= cx - 6
        : key === 'ArrowUp' ? s2.py <= cy + 6 : s2.py >= cy - 6;
      if (pastCentre && s2.tx === next.x && s2.ty === next.y) { moved = true; break; }
      if (s2.tx === tx && s2.ty === ty) { moved = true; break; }
    }
    await page.keyboard.up(key);
    const posKey = s.tx + ',' + s.ty;
    if (!moved) {
      if (posKey === lastPos && Date.now() - stuckSince > 4000) {
        path = await computePath(page, tx, ty);
        if (path === null) return 'blocked';
        if (Date.now() - stuckSince > 12000) return 'blocked';
      }
    } else { stuckSince = Date.now(); }
    lastPos = posKey;
  }
  return 'timeout';
}
function teleport(page, tx, ty) {
  return page.evaluate(([tx, ty]) => {
    const H = window.__HSS, g = H.G;
    g.px = tx * 48 + 24; g.py = ty * 48 + 47; g.trail = [];
    g.ax = g.px - 54; g.ay = g.py;
    return H.playerTile();
  }, [tx, ty]);
}
// find a walkable tile adjacent to (tx,ty), preferring south
function approachTile(page, tx, ty) {
  return page.evaluate(([tx, ty]) => {
    const H = window.__HSS;
    const cand = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]];
    for (const [dx, dy] of cand) {
      const x = tx + dx, y = ty + dy;
      // the tile itself must not be solid AND the player box standing there must be free
      if (!H.isSolidTile(x, y) && !H.boxSolid(x * 48 + 24, y * 48 + 47)) return { x, y };
    }
    return null;
  }, [tx, ty]);
}
async function shot(page, name) {
  const cv = await page.$('canvas#game');
  await cv.screenshot({ path: path.join(ROOT, 'tests', 'shots', name) });
  console.log('SHOT ' + name);
}
async function shotPage(page, name) {
  await page.screenshot({ path: path.join(ROOT, 'tests', 'shots', name) });
  console.log('SHOT ' + name);
}
// start a fresh game through the real title -> intro-skip -> select path
async function newGameViaUI(page, leadIdx = 0) {
  let s = await st(page);
  if (s.mode !== 'title') throw new Error('not on title: ' + s.mode);
  // NEW GAME is always index 0
  for (let i = 0; i < 6 && (await st(page)).titleSel !== 0; i++) await tap(page, 'ArrowUp', 120);
  await tap(page, 'z', 250);
  s = await st(page);
  if (s.mode !== 'intro') throw new Error('intro did not start: ' + s.mode);
  await tap(page, 'Escape', 300); // B/Esc skips the cutscene
  s = await st(page);
  if (s.mode !== 'select') throw new Error('not on select after skip: ' + s.mode);
  // navigate to lead: grid is 4 + 2 (down adds 4 from row 0)
  for (let i = 0; i < 10 && (await st(page)).selIdx !== leadIdx; i++) {
    const cur = (await st(page)).selIdx;
    if (leadIdx >= 4 && cur < 4) await tap(page, 'ArrowDown', 120);
    else if (leadIdx < cur) await tap(page, 'ArrowLeft', 120);
    else await tap(page, 'ArrowRight', 120);
  }
  await tap(page, 'z', 300);
  s = await st(page);
  if (s.mode !== 'play') throw new Error('game did not start: ' + s.mode);
  await clearDialogue(page); // lead intro lines
  return st(page);
}

module.exports = {
  launch, check, info, summary, st, ev, sites, wildList, standsList, fieldTiles, bushes, saveRaw,
  tap, pressUntil, clearDialogue, choose, battleMenuPick, battleSubPick, battleToMenu, fightBattle,
  computePath, walkTo, teleport, approachTile, shot, shotPage, newGameViaUI, sleep, TILE,
};
