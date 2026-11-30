// probe-d021-verify.js — D-021 verification (copy of probe-d018-20-verify.js):
// (1) the browser's placement must match the Python audit baseline
//     exactly (forage/wild/sites/commercial/props sets);
// (2) commercial district reads at house scale vs the residential shot;
// (3) brambles read along the guide route and at a corridor dead end.
const L = require('./lib.js');
const fs = require('fs');
const path = require('path');
const BASE = JSON.parse(fs.readFileSync(
  path.join(process.env.HOME, 'workspace/goals/hope-starts-small-the-game/hidden_files/map-build/placement_d021.json'), 'utf8'));
(async () => {
  const { browser, page, errors } = await L.launch({ viewport: { width: 360, height: 780 }, clearSave: true });
  await L.newGameViaUI(page, 0);
  const placed = await page.evaluate((base) => {
    const H = window.__HSS, g = H.G;
    const key = (x, y) => x + ',' + y;
    const setEq = (a, b) => {
      const sa = new Set(a.map(p => key(p.x ?? p[0], p.y ?? p[1])));
      const sb = new Set(b.map(p => key(p.x ?? p[0], p.y ?? p[1])));
      const missing = [...sb].filter(k => !sa.has(k));
      const extra = [...sa].filter(k => !sb.has(k));
      return { eq: missing.length === 0 && extra.length === 0, missing: missing.slice(0, 5), extra: extra.slice(0, 5) };
    };
    const out = {};
    out.forage = { n: g.forage.length, ...setEq(g.forage, base.forage) };
    out.wild = { n: g.wild.length, ...setEq(g.wild, base.wild) };
    out.sites = { n: g.sites.length, ...setEq(g.sites, base.sites) };
    out.houses = g.worldHouses.length;
    const comm = g.commercial.map(p => ({ x: p.x, y: p.y, w: p.w, h: p.h, kind: p.kind }));
    const baseComm = base.props.filter(p => p[4] === 'commercial').map(p => ({ x: p[0], y: p[1], w: p[2], h: p[3], kind: p[4] }));
    out.commercial = { n: g.commercial.length, ...setEq(comm, baseComm) };
    out.stands = g.stands.length;
    // brambles paying along the route: forage within 2 tiles of a '-' path tile
    const D4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    let nearPath = 0;
    for (const f of g.forage) {
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > 2) continue;
        if (H.tileAt(f.x + dx, f.y + dy) === '-') { nearPath++; dy = 99; break; }
      }
    }
    out.forageNearPath = nearPath;
    // a corridor dead-end terminus that got a bramble: road tile with
    // exactly 1 road neighbour, an adjacent forage node
    let terminusShot = null;
    outer: for (let y = 2; y < g.rows - 2 && !terminusShot; y++) {
      for (let x = 2; x < g.cols - 2; x++) {
        const c = H.tileAt(x, y);
        if (c !== '-' && c !== '=') continue;
        let n = 0;
        for (const d of D4) { const nc = H.tileAt(x + d[0], y + d[1]); if (nc === '-' || nc === '=') n++; }
        if (n !== 1) continue;
        for (const d of D4) {
          const nx = x + d[0], ny = y + d[1];
          if (g.forage.some(f => f.x === nx && f.y === ny)) { terminusShot = { x, y, bx: nx, by: ny }; break outer; }
        }
      }
    }
    out.terminusShot = terminusShot;
    // a route bramble to photograph: forage beside a '-' tile, mid-journey
    let routeShot = null;
    for (const f of g.forage) {
      if (f.x < 380 || f.x > 520 || f.y < 200 || f.y > 260) continue;
      for (const d of D4) if (H.tileAt(f.x + d[0], f.y + d[1]) === '-') { routeShot = { x: f.x, y: f.y }; break; }
      if (routeShot) break;
    }
    out.routeShot = routeShot;
    // commercial district centre to photograph: the densest cluster
    let best = null, bestN = -1;
    for (const b of g.commercial) {
      let n = 0;
      for (const o of g.commercial) if (Math.abs(o.x - b.x) + Math.abs(o.y - b.y) <= 8) n++;
      if (n > bestN) { bestN = n; best = b; }
    }
    out.commercialShot = best ? { x: best.x + 1, y: best.y + 1, cluster: bestN } : null;
    return out;
  }, BASE);
  console.log('PLACEMENT ' + JSON.stringify(placed, null, 1));
  L.check('forage 310 and set-equal to D-021 placement', placed.forage.n === 310 && placed.forage.eq,
    'n=' + placed.forage.n + ' missing=' + JSON.stringify(placed.forage.missing) + ' extra=' + JSON.stringify(placed.forage.extra));
  L.check('wild 84 and set-equal to baseline', placed.wild.n === 84 && placed.wild.eq,
    'n=' + placed.wild.n + ' missing=' + JSON.stringify(placed.wild.missing));
  L.check('sites 12 and set-equal to baseline', placed.sites.n === 12 && placed.sites.eq,
    'n=' + placed.sites.n + ' missing=' + JSON.stringify(placed.sites.missing));
  L.check('commercial 92 and set-equal to baseline', placed.commercial.n === 92 && placed.commercial.eq,
    'n=' + placed.commercial.n + ' missing=' + JSON.stringify(placed.commercial.missing));
  L.check('world houses 220', placed.houses === 220, 'n=' + placed.houses);
  L.check('stands 4', placed.stands === 4, 'n=' + placed.stands);
  console.log('INFO forage within 2 of a path tile: ' + placed.forageNearPath + ' of 310');
  L.check('route pays: >100 brambles within 2 of a path', placed.forageNearPath > 100, 'n=' + placed.forageNearPath);
  // renders
  if (placed.commercialShot) {
    await L.teleport(page, placed.commercialShot.x, placed.commercialShot.y);
    await L.sleep(600);
    await L.shot(page, 'd018-20-commercial.png');
    console.log('INFO commercial shot at ' + JSON.stringify(placed.commercialShot));
  }
  await L.teleport(page, 689, 210); // near start house, residential scale reference
  await L.sleep(600);
  await L.shot(page, 'd018-20-residential.png');
  if (placed.routeShot) {
    await L.teleport(page, placed.routeShot.x, placed.routeShot.y);
    await L.sleep(600);
    await L.shot(page, 'd018-20-route.png');
    console.log('INFO route shot at ' + JSON.stringify(placed.routeShot));
  }
  if (placed.terminusShot) {
    await L.teleport(page, placed.terminusShot.x, placed.terminusShot.y);
    await L.sleep(600);
    await L.shot(page, 'd018-20-terminus.png');
    console.log('INFO terminus shot at ' + JSON.stringify(placed.terminusShot));
  }
  console.log('errors:', JSON.stringify(errors));
  L.summary('d021-verify');
  await browser.close();
})().catch(e => { console.error('FATAL', e); process.exit(1); });
