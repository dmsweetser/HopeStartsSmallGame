// probe-tiles-retake2.js — Dec 4, 2026: final framing pass for the
// tall props (houses/shops/stand art extends above their tiles).
const { launch, check, info, summary, st, ev, teleport, shot, newGameViaUI, sleep } = require('./lib');

(async () => {
  const { browser, page, errors } = await launch({ clearSave: true, viewport: { width: 1000, height: 1100 } });
  try {
    await newGameViaUI(page);

    const house = await ev(page, () => {
      const hs = window.__HSS.G.worldHouses;
      const h = hs.find(s => s.y >= 5 && s.x >= 8) || hs[0];
      return { x: h.x, y: h.y };
    });
    info('worldhouse pick: ' + JSON.stringify(house));
    await teleport(page, house.x + 1, house.y + 2); await sleep(300);
    await shot(page, 'tiles-worldhouse.png');

    const shop = await ev(page, () => {
      const cs = window.__HSS.G.commercial;
      const c = cs.find(s => s.x >= 12 && s.y >= 4) || cs[0];
      return { x: c.x, y: c.y, name: c.name };
    });
    info('commercial pick: ' + JSON.stringify(shop));
    await teleport(page, shop.x + 1, shop.y + 2); await sleep(300);
    await shot(page, 'tiles-commercial.png');

    const stand = await ev(page, () => { const s = window.__HSS.G.stands[0]; return { x: s.x, y: s.y }; });
    await teleport(page, stand.x, stand.y + 1); await sleep(300);
    await shot(page, 'tiles-stand.png');

    const s = await st(page);
    check('still in play mode', s.mode === 'play', 'mode=' + s.mode);
  } finally {
    await browser.close();
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' ;; '));
  summary('tiles-retake2');
  process.exit(0);
})().catch(e => { console.error('PROBE CRASH', e); process.exit(1); });
