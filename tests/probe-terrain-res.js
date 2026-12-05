// probe-terrain-res.js — Dec 4, 2026 terrain resolution upgrade.
// Verifies: (1) tile canvases now bake at 192px (288 tree tiles),
// (2) the TILE32_CACHE is bounded by the LRU cap under a mass bake,
// (3) re-bakes are deterministic (cross-page dataURL equality),
// (4) grass + water animation frames still differ, (5) water region
// stats unchanged, (6) screenshots: start view, 300% zoom crops of
// the same grass/water/path junction on the OLD (HEAD) and NEW
// builds, a fall-season shot, (7) rough rAF rate on both builds.
// Needs two servers: 8907 = repo root (new), 8908 = /tmp/hss-old.
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const { check, info, summary, ev, teleport, shot, newGameViaUI, st, sleep } = require('./lib');
const EXE = process.env.HOME + '/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome';
const ROOT = process.env.HOME + '/workspace/hope-starts-small-game';

const EXPOSE = '\n;window.__HSS = { G, Input, Music, startBattle, startRun, startIntro, endIntro, loadGame, saveGame, newGame, isSolidTile, tileAt, playerTile, xpNext, alvinMaxHp, alvinAtk, animalMaxHp, animalAtk, fighterName, fighterMaxHp, moveName, knownMoves, shopRows, shopPrice, openShop, doSleep, doWine, seasonKey, fieldTilesList, boxSolid, tryInteract, collectWild, rescuedCount, wildFoundCount, totalGather, areaKeyAt, hasItem, startDialogue, advanceDialogue, journalRows, journalLayout, novelKindsFound, bagRows, bagLayout, slotSummaries, setSlot, STAGE, VW, VH, RES, TEXT, TILE32_CACHE, tileCanvas32 };\nwindow.TEXT = TEXT;\n';
function hooked(file) {
  const src = fs.readFileSync(file, 'utf8');
  const out = src.replace(/\}\)\(\);\s*$/, EXPOSE + '})();');
  if (!out.includes('__HSS')) throw new Error('hook failed for ' + file);
  return out;
}

async function launchAt(browser, url, gameFile) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const loc = (m.location() || {}).url || '';
    if (/zgo\.at|goatcounter/.test(loc)) return;
    errors.push('CONSOLE: ' + m.text() + (loc ? ' @ ' + loc : ''));
  });
  const body = hooked(gameFile);
  await page.route('**/game.js', route => route.fulfill({ contentType: 'application/javascript', body }));
  const origin = url.slice(0, url.indexOf('/', 8) + 1);
  await page.goto(origin);
  await page.evaluate(() => { for (const k of ['hss-save-v1', 'hss-save-slot-1', 'hss-save-slot-2', 'hss-save-slot-3', 'hss-slot', 'hss-music']) localStorage.removeItem(k); });
  await page.goto(url);
  await page.waitForFunction(() => window.__HSS && window.__HSS.G.worldReady, null, { timeout: 30000 });
  await sleep(400);
  return { context, page, errors };
}

// Character-free terrain evidence from the tile baker itself: find a
// grass tile whose 3x3 neighbourhood contains water and a path/road
// (a real junction), composite the 3x3 tiles at native bake size,
// and zoom the centre tile to a fixed 384px display with NN scaling
// (old build: 96px x4; new build: 192px x2 — same world tile, same
// display size, so the chunk difference is exactly the bake res).
async function junctionShots(page, tag) {
  const j = await ev(page, () => {
    const H = window.__HSS;
    const ok = c => ['.', 'M', '~', '=', '-', 'F', 'R', 'C', 'S', 'T'].includes(c);
    for (let r = 0; r < 16; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = 672 + dx, y = 204 + dy;
      if (H.tileAt(x, y) !== '.') continue;
      let water = false, path = false, allOk = true;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const c = H.tileAt(x + ox, y + oy);
        if (!ok(c)) allOk = false;
        if (c === '~') water = true;
        if (c === '=' || c === '-') path = true;
      }
      if (allOk && water && path) return { x, y };
    }
    return null;
  });
  if (!j) return null;
  const out = await ev(page, ([cx, cy]) => {
    const H = window.__HSS;
    const TS = H.tileCanvas32('.', cx, cy, 0).width;
    const cv = document.createElement('canvas'); cv.width = TS * 3; cv.height = TS * 3;
    const g = cv.getContext('2d');
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const img = H.tileCanvas32(H.tileAt(cx + dx, cy + dy), cx + dx, cy + dy, 0);
      g.drawImage(img, (dx + 1) * TS, (dy + 1) * TS - (img.height - TS), TS, img.height);
    }
    const centre = H.tileCanvas32(H.tileAt(cx, cy), cx, cy, 0);
    const z = document.createElement('canvas'); z.width = 384; z.height = 384;
    const zg = z.getContext('2d'); zg.imageSmoothingEnabled = false;
    zg.drawImage(centre, 0, 0, 384, 384);
    return { comp: cv.toDataURL('image/png'), zoom: z.toDataURL('image/png'), TS };
  }, [j.x, j.y]);
  fs.writeFileSync(path.join(ROOT, 'tests', 'shots', 'terrain-tiles-' + tag + '.png'), Buffer.from(out.comp.split(',')[1], 'base64'));
  fs.writeFileSync(path.join(ROOT, 'tests', 'shots', 'terrain-zoom-' + tag + '.png'), Buffer.from(out.zoom.split(',')[1], 'base64'));
  console.log('SHOT terrain-tiles-' + tag + '.png (junction at ' + j.x + ',' + j.y + ', tile ' + out.TS + 'px)');
  console.log('SHOT terrain-zoom-' + tag + '.png');
  return j;
}

async function rafRate(page) {
  return page.evaluate(() => new Promise(res => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(+(n / ((performance.now() - t0) / 1000)).toFixed(1)); };
    requestAnimationFrame(tick);
  }));
}

(async () => {
  const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });
  try {
    // ---------- NEW build ----------
    const N = await launchAt(browser, 'http://localhost:8907/index.html', path.join(ROOT, 'game.js'));
    await newGameViaUI(N.page);

    // (1) canvas sizes straight from the baker
    const sizes = await ev(N.page, () => {
      const H = window.__HSS;
      let tree = null;
      outer: for (let y = 0; y < H.G.rows; y += 3) for (let x = 0; x < H.G.cols; x += 3) {
        if (H.tileAt(x, y) === 'W') { tree = { x, y }; break outer; }
      }
      const g = H.tileCanvas32('.', 686, 200, 0);
      const w = H.tileCanvas32('~', 672, 204, 0);
      const t = tree ? H.tileCanvas32('W', tree.x, tree.y, 0) : null;
      return { grass: [g.width, g.height], water: [w.width, w.height], tree: t ? [t.width, t.height] : null, treeAt: tree };
    });
    info('tile canvas sizes: ' + JSON.stringify(sizes));
    check('grass tile bakes at 192x192', sizes.grass[0] === 192 && sizes.grass[1] === 192, JSON.stringify(sizes.grass));
    check('water tile bakes at 192x192', sizes.water[0] === 192 && sizes.water[1] === 192, JSON.stringify(sizes.water));
    check('tree tile bakes at 192x288', !!sizes.tree && sizes.tree[0] === 192 && sizes.tree[1] === 288, JSON.stringify(sizes.tree));

    // (4) animation frames differ at the canvas level (grass sway + water shimmer)
    const anim = await ev(N.page, () => {
      const H = window.__HSS;
      const g0 = H.tileCanvas32('.', 686, 200, 0).toDataURL(), g1 = H.tileCanvas32('.', 686, 200, 1).toDataURL();
      const w0 = H.tileCanvas32('~', 672, 204, 0).toDataURL(), w1 = H.tileCanvas32('~', 672, 204, 1).toDataURL();
      return { grassFramesDiffer: g0 !== g1, waterFramesDiffer: w0 !== w1 };
    });
    info('anim: ' + JSON.stringify(anim));
    check('grass sway frames differ', anim.grassFramesDiffer);
    check('water frames differ', anim.waterFramesDiffer);

    // (5) water region classification unchanged
    const stats = await ev(N.page, () => window.__HSS.G.waterStats);
    check('water stats unchanged (462/82/42)', stats.brooks === 462 && stats.ponds === 82 && stats.rivers === 42, JSON.stringify(stats));

    // (3) determinism reference: bake one far-away tile now
    const refA = await ev(N.page, () => window.__HSS.tileCanvas32('.', 300, 120, 0).toDataURL());

    // (2) mass bake -> cache must stay bounded by the cap
    await teleport(N.page, 650, 190);
    let mass = null;
    for (let y0 = 150; y0 < 230; y0 += 20) {
      mass = await ev(N.page, ([yy0]) => {
        const H = window.__HSS, G = H.G;
        for (let y = yy0; y < yy0 + 20; y++) for (let x = 580; x < 720; x++) {
          const ch = H.tileAt(x, y);
          H.tileCanvas32(ch, x, y, 0);
          if (ch === '~' || ch === '.' || ch === 'M') H.tileCanvas32(ch, x, y, 1);
        }
        const keys = Object.keys(H.TILE32_CACHE);
        let bytes = 0;
        for (const k of keys) { const c = H.TILE32_CACHE[k]; bytes += c.width * c.height * 4; }
        return { entries: keys.length, mb: +(bytes / 1048576).toFixed(1) };
      }, [y0]);
    }
    info('after mass bake (11,200 tiles): ' + JSON.stringify(mass));
    check('cache bounded by cap (<=1200 entries)', mass.entries <= 1200, 'entries=' + mass.entries);
    check('cache memory bounded (<=210MB)', mass.mb <= 210, 'mb=' + mass.mb);

    // (3b) re-bake of the reference tile after the mass bake (it was
    // evicted by the cap) must be pixel-identical
    const refB = await ev(N.page, () => window.__HSS.tileCanvas32('.', 300, 120, 0).toDataURL());
    check('re-bake after eviction is pixel-identical', refA === refB);

    // (6) screenshots: start view + zoom pair at the brook junction
    await teleport(N.page, 686, 200); await sleep(300);
    await shot(N.page, 'terrain-start.png');
    const fpsNew = await rafRate(N.page);
    info('rAF rate, new build, start area: ' + fpsNew + '/s');
    await teleport(N.page, 674, 204); await sleep(300);
    await shot(N.page, 'terrain-brook.png');
    const jN = await junctionShots(N.page, 'after');
    check('junction found for zoom evidence (new)', !!jN, JSON.stringify(jN));

    // fall season at the start area
    await ev(N.page, () => {
      const G = window.__HSS.G;
      G.endgame = { day: 31, totalHarvested: 0, wineStep: 0, longTending: false, seedlingsPlanted: 0, scarecrowPlaced: false, frostTonight: false, fieldTiles: [], bushes: [] };
    });
    const sk = await ev(N.page, () => window.__HSS.seasonKey());
    check('season forced to fall', sk === 'fall', 'got ' + sk);
    await teleport(N.page, 686, 200); await sleep(400);
    await shot(N.page, 'terrain-fall.png');
    await ev(N.page, () => { window.__HSS.G.endgame = null; });

    const sN = await st(N.page);
    check('new build still in play mode', sN.mode === 'play', 'mode=' + sN.mode);
    check('no page errors (new build)', N.errors.length === 0, N.errors.slice(0, 3).join(' ;; '));
    await N.context.close();

    // ---------- OLD build (HEAD) for the before zoom ----------
    const O = await launchAt(browser, 'http://localhost:8908/index.html', '/tmp/hss-old/game.js');
    await newGameViaUI(O.page);
    const oldSize = await ev(O.page, () => { const c = window.__HSS.tileCanvas32('.', 686, 200, 0); return [c.width, c.height]; });
    info('old build grass tile size: ' + JSON.stringify(oldSize));
    check('old build baked at 96x96 (baseline)', oldSize[0] === 96 && oldSize[1] === 96, JSON.stringify(oldSize));
    await teleport(O.page, 674, 204); await sleep(300);
    const jO = await junctionShots(O.page, 'before');
    check('junction found for zoom evidence (old)', !!jO, JSON.stringify(jO));
    check('same junction on both builds', !!jN && !!jO && jN.x === jO.x && jN.y === jO.y, JSON.stringify({ jN, jO }));
    await teleport(O.page, 686, 200); await sleep(200);
    const fpsOld = await rafRate(O.page);
    info('rAF rate, old build, start area: ' + fpsOld + '/s');
    check('no page errors (old build)', O.errors.length === 0, O.errors.slice(0, 3).join(' ;; '));
    await O.context.close();
  } finally {
    await browser.close();
  }
  summary('terrain-res');
  process.exit(0);
})().catch(e => { console.error('PROBE CRASH', e); process.exit(1); });
