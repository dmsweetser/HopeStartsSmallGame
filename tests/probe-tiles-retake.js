// probe-tiles-retake.js — Dec 4, 2026: re-shoots after the river
// streak fix, with better framing for the stand, an interior
// commercial shop, and a world house away from the map edge.
const { launch, check, info, summary, st, ev, teleport, shot, newGameViaUI, sleep } = require('./lib');

(async () => {
  const { browser, page, errors } = await launch({ clearSave: true });
  try {
    await newGameViaUI(page);

    const river = await ev(page, ([cx, cy]) => {
      const H = window.__HSS;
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
    await teleport(page, river.x, river.y); await sleep(300);
    await shot(page, 'tiles-river.png');

    const stand = await ev(page, () => { const s = window.__HSS.G.stands[0]; return { x: s.x, y: s.y }; });
    await teleport(page, stand.x, stand.y + 1); await sleep(300);
    await shot(page, 'tiles-stand.png');

    const shop = await ev(page, () => {
      const cs = window.__HSS.G.commercial;
      const c = cs.find(s => s.x >= 12 && s.y >= 4) || cs[0];
      return { x: c.x, y: c.y, name: c.name };
    });
    info('commercial pick: ' + JSON.stringify(shop));
    await teleport(page, shop.x + 1, shop.y + 3); await sleep(300);
    await shot(page, 'tiles-commercial.png');

    const house = await ev(page, () => {
      const hs = window.__HSS.G.worldHouses;
      const h = hs.find(s => s.y >= 5 && s.x >= 8) || hs[0];
      return { x: h.x, y: h.y };
    });
    info('worldhouse pick: ' + JSON.stringify(house));
    await teleport(page, house.x + 1, house.y + 3); await sleep(300);
    await shot(page, 'tiles-worldhouse.png');

    const s = await st(page);
    check('still in play mode', s.mode === 'play', 'mode=' + s.mode);
  } finally {
    await browser.close();
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' ;; '));
  summary('tiles-retake');
  process.exit(0);
})().catch(e => { console.error('PROBE CRASH', e); process.exit(1); });
