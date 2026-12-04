// probe-tiles-upgrade.js — Dec 4, 2026 tile upgrade verification.
// Verifies: (1) water region classification stats + per-tile kinds,
// (2) grass-kind distribution (hash replicated in Node), (3) grass
// sway animation via an in-page pixel diff across a wframe flip,
// (4) screenshots: grass variety, meadow, start house, world house,
// commercial, stand, brook, pond, river, fall-season grass.
const { launch, check, info, summary, st, ev, teleport, shot, newGameViaUI, sleep } = require('./lib');
const fs = require('fs');
const path = require('path');

function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0; h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0);
}

(async () => {
  // ---- grass/meadow kind distribution over the real world data ----
  const w = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'world.json'), 'utf8'));
  const gk = [0, 0, 0, 0, 0], mk = [0, 0, 0, 0];
  for (let y = 0; y < w.rows; y++) for (let x = 0; x < w.cols; x++) {
    const c = w.tiles[y].charAt(x);
    if (c === '.') gk[hash2(x * 13 + 101, y * 29 + 57) % 5]++;
    else if (c === 'M') mk[hash2(x * 17 + 41, y * 11 + 83) % 4]++;
  }
  info('grass kinds (.): plain=' + gk[0] + ' tufted=' + gk[1] + ' flower=' + gk[2] + ' tall=' + gk[3] + ' mown=' + gk[4]);
  info('meadow kinds (M): classic=' + mk[0] + ' flower=' + mk[1] + ' tall=' + mk[2] + ' clover=' + mk[3]);
  check('all 5 grass kinds used', gk.every(n => n > 1000), JSON.stringify(gk));
  check('all 4 meadow kinds used', mk.every(n => n > 100), JSON.stringify(mk));

  const { browser, page, errors } = await launch({ clearSave: true });
  try {
    await newGameViaUI(page);

    // ---- water classification ----
    const stats = await ev(page, () => window.__HSS.G.waterStats);
    info('waterStats: ' + JSON.stringify(stats));
    check('brook regions = 462', stats.brooks === 462, 'got ' + stats.brooks);
    check('pond regions = 82', stats.ponds === 82, 'got ' + stats.ponds);
    check('river regions = 42', stats.rivers === 42, 'got ' + stats.rivers);
    check('water tiles total = 11854', stats.brookTiles + stats.pondTiles + stats.riverTiles === 11854,
      'got ' + (stats.brookTiles + stats.pondTiles + stats.riverTiles));
    const kinds = await ev(page, () => {
      const G = window.__HSS.G;
      const at = (x, y) => G.waterKind[y * G.cols + x];
      return { brook: at(672, 204), pond: at(749, 359), river: at(312, 210), flowRiver: G.waterFlow[210 * G.cols + 312] };
    });
    info('sample kinds: ' + JSON.stringify(kinds));
    check('tile (672,204) is a brook', kinds.brook === 1, 'got ' + kinds.brook);
    check('tile (749,359) is a pond', kinds.pond === 2, 'got ' + kinds.pond);
    check('tile (312,210) is a river', kinds.river === 3, 'got ' + kinds.river);

    // ---- grass sway: pixel diff across a wframe flip ----
    await teleport(page, 686, 200);
    await sleep(300);
    const diff = await ev(page, async () => {
      const cv = document.querySelector('canvas#game');
      const g = cv.getContext('2d');
      const W = 260, H = 200; // top-left corner: world tiles only, no characters
      const snap = () => g.getImageData(0, 0, W, H).data;
      const wf = () => ((window.__HSS.G.time / 450) | 0) % 2;
      const f0 = wf();
      const a = snap();
      const t0 = Date.now();
      while (wf() === f0 && Date.now() - t0 < 3000) await new Promise(r => setTimeout(r, 60));
      const b = snap();
      let n = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (Math.abs(a[i] - b[i]) > 12 || Math.abs(a[i + 1] - b[i + 1]) > 12 || Math.abs(a[i + 2] - b[i + 2]) > 12) n++;
      }
      return { flipped: wf() !== f0, diffPx: n, region: W * H };
    });
    info('sway diff: ' + JSON.stringify(diff));
    check('wframe flipped during sway test', diff.flipped);
    check('grass corner pixels moved between frames', diff.diffPx > 30, 'diffPx=' + diff.diffPx);

    // ---- screenshots ----
    await teleport(page, 686, 200); await sleep(250);
    await shot(page, 'tiles-grass-start.png');
    await sleep(600); // let wframe flip for the animation pair
    await shot(page, 'tiles-grass-start-b.png');

    await teleport(page, 689, 5); await sleep(250);
    await shot(page, 'tiles-meadow.png');

    const house = await ev(page, () => { const h = window.__HSS.G.worldHouses[0]; return { x: h.x, y: h.y }; });
    info('worldHouse[0] at ' + JSON.stringify(house));
    await teleport(page, house.x + 1, house.y + 3); await sleep(250);
    await shot(page, 'tiles-worldhouse.png');

    const shop = await ev(page, () => { const s = window.__HSS.G.commercial[0]; return { x: s.x, y: s.y }; });
    info('commercial[0] at ' + JSON.stringify(shop));
    await teleport(page, shop.x + 1, shop.y + 3); await sleep(250);
    await shot(page, 'tiles-commercial.png');

    const stand = await ev(page, () => { const s = window.__HSS.G.stands[0]; return { x: s.x, y: s.y }; });
    info('stand[0] at ' + JSON.stringify(stand));
    await teleport(page, stand.x, stand.y + 2); await sleep(250);
    await shot(page, 'tiles-stand.png');

    await teleport(page, 674, 204); await sleep(250);
    await shot(page, 'tiles-brook.png');

    const shore = await ev(page, ([cx, cy]) => {
      const H = window.__HSS, G = H.G;
      for (let r = 0; r < 14; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx, y = cy + dy;
        if (H.tileAt(x, y) === '~') continue;
        if (H.isSolidTile(x, y) || H.boxSolid(x * 48 + 24, y * 48 + 47)) continue;
        let nearWater = false;
        for (let wy = y - 2; wy <= y + 2 && !nearWater; wy++) for (let wx = x - 2; wx <= x + 2; wx++) if (H.tileAt(wx, wy) === '~') nearWater = true;
        if (nearWater) return { x, y };
      }
      return null;
    }, [749, 359]);
    info('pond shore tile: ' + JSON.stringify(shore));
    if (shore) { await teleport(page, shore.x, shore.y); await sleep(250); await shot(page, 'tiles-pond.png'); }
    check('pond shore found', !!shore);

    const rshore = await ev(page, ([cx, cy]) => {
      const H = window.__HSS, G = H.G;
      for (let r = 0; r < 16; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx, y = cy + dy;
        if (H.tileAt(x, y) === '~') continue;
        if (H.isSolidTile(x, y) || H.boxSolid(x * 48 + 24, y * 48 + 47)) continue;
        let nearWater = false;
        for (let wy = y - 2; wy <= y + 2 && !nearWater; wy++) for (let wx = x - 2; wx <= x + 2; wx++) if (H.tileAt(wx, wy) === '~') nearWater = true;
        if (nearWater) return { x, y };
      }
      return null;
    }, [312, 210]);
    info('river shore tile: ' + JSON.stringify(rshore));
    if (rshore) { await teleport(page, rshore.x, rshore.y); await sleep(250); await shot(page, 'tiles-river.png'); }
    check('river shore found', !!rshore);

    // ---- fall season tint (endgame day 31 = fall) ----
    await ev(page, () => {
      const G = window.__HSS.G;
      G.endgame = { day: 31, totalHarvested: 0, wineStep: 0, longTending: false, seedlingsPlanted: 0, scarecrowPlaced: false, frostTonight: false, fieldTiles: [], bushes: [] };
    });
    const sk = await ev(page, () => window.__HSS.seasonKey());
    check('season forced to fall', sk === 'fall', 'got ' + sk);
    await teleport(page, 686, 200); await sleep(400);
    await shot(page, 'tiles-fall-grass.png');
    await ev(page, () => { window.__HSS.G.endgame = null; });

    const s = await st(page);
    check('still in play mode', s.mode === 'play', 'mode=' + s.mode);
  } finally {
    await browser.close();
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' ;; '));
  summary('tiles-upgrade');
  process.exit(0);
})().catch(e => { console.error('PROBE CRASH', e); process.exit(1); });
