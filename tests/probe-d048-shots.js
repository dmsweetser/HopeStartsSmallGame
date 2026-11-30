// probe-d048-shots.js — D-048 baseline renders: every screen the 50-round
// cosmetic run will touch, at 360x780 (phone) and 1280x800 (world).
// Render-only probe: each shot is wrapped so one miss does not kill the rest.
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, teleport, shot, ev, tap, clearDialogue, battleToMenu, startBattle } = lib;

async function nearFree(page, tx, ty) {
  return await ev(page, ([x, y]) => {
    const H = window.__HSS;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [2, 0], [-2, 0]]) {
      if (!H.isSolidTile(x + dx, y + dy)) return { x: x + dx, y: y + dy };
    }
    return null;
  }, [tx, ty]);
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(900);
    let s = await st(page);
    check('title', s.mode === 'title', 'mode=' + s.mode);
    await shot(page, 'd048-title.png');

    // ---- intro steps (Escape advances one step) ----
    for (let i = 0; i < 6 && (await st(page)).titleSel !== 0; i++) await tap(page, 'ArrowUp', 120);
    await tap(page, 'z', 250);
    s = await st(page);
    check('intro started', s.mode === 'intro', 'mode=' + s.mode);
    await sleep(500);
    await shot(page, 'd048-intro-drive.png');
    await tap(page, 'Escape', 300); await sleep(400);
    await shot(page, 'd048-intro-why.png');
    await tap(page, 'Escape', 300); await sleep(400);
    await shot(page, 'd048-intro-seeds.png');
    await tap(page, 'Escape', 300); await sleep(400);
    await shot(page, 'd048-intro-sprouts.png');
    await tap(page, 'Escape', 300); await sleep(400);
    await shot(page, 'd048-intro-scatter.png');
    for (let i = 0; i < 4 && (await st(page)).mode === 'intro'; i++) await tap(page, 'Escape', 300);
    s = await st(page);
    check('select', s.mode === 'select', 'mode=' + s.mode);
    await sleep(400);
    await shot(page, 'd048-select.png');
    await tap(page, 'z', 300);
    s = await st(page);
    check('play', s.mode === 'play', 'mode=' + s.mode);
    await clearDialogue(page);
    await sleep(500);
    await shot(page, 'd048-world-house.png');

    // ---- meadow with an animal ----
    const a0 = await ev(page, () => { const a = window.__HSS.G.animals[0]; return { x: a.x, y: a.y }; });
    const ap = await nearFree(page, a0.x, a0.y);
    if (ap) { await teleport(page, ap.x, ap.y); await sleep(600); await shot(page, 'd048-world-meadow.png'); }

    // ---- road tile ----
    const road = await ev(page, () => {
      const H = window.__HSS;
      for (let y = 190; y < 270; y++) for (let x = 500; x < 700; x++) {
        if (H.tileAt(x, y) === '-' && !H.isSolidTile(x + 1, y)) return { x: x + 1, y };
      }
      return null;
    });
    if (road) { await teleport(page, road.x, road.y); await sleep(600); await shot(page, 'd048-world-road.png'); }

    // ---- water / fish ----
    const f0 = await ev(page, () => { const f = window.__HSS.G.wildlife.fish[0]; return { x: f.x, y: f.y }; });
    const fp = await nearFree(page, f0.x, f0.y);
    if (fp) { await teleport(page, fp.x, fp.y); await sleep(600); await shot(page, 'd048-world-water.png'); }

    // ---- pause, journal, map, register, bag (direct state sets: render-only) ----
    await tap(page, 'Escape', 250); s = await st(page);
    check('paused', s.paused, 'paused=' + s.paused);
    await sleep(300);
    await shot(page, 'd048-pause.png');
    await ev(page, () => { const g = window.__HSS.G; g.paused = false; g.journalOpen = true; g.journalSec = 0; return 1; });
    await sleep(300);
    await shot(page, 'd048-journal.png');
    await ev(page, () => { const g = window.__HSS.G; g.journalOpen = false; g.mapOpen = true; return 1; });
    await sleep(300);
    await shot(page, 'd048-map.png');
    await ev(page, () => { const g = window.__HSS.G; g.mapOpen = false; g.registerOpen = true; return 1; });
    await sleep(300);
    await shot(page, 'd048-register.png');
    await ev(page, () => { const g = window.__HSS.G; g.registerOpen = false; g.bagOpen = true; g.bagSel = 0; g.bagMsg = null; return 1; });
    await sleep(300);
    await shot(page, 'd048-bag.png');
    await ev(page, () => { const g = window.__HSS.G; g.bagOpen = false; return 1; });

    // ---- shop at stand 0 ----
    await ev(page, () => { window.__HSS.openShop(0, false); return 1; });
    s = await st(page);
    check('shop open', !!s.shop, JSON.stringify(s.shop));
    await sleep(300);
    await shot(page, 'd048-shop.png');
    await tap(page, 'Escape', 250);
    await clearDialogue(page);

    // ---- battle ----
    await ev(page, () => { window.__HSS.startBattle('beetle', {}); return 1; });
    const ph = await battleToMenu(page, 10000);
    check('battle menu', ph === 'menu' || ph === 'fight' || ph === 'bag', 'ph=' + ph);
    await sleep(300);
    await shot(page, 'd048-battle.png');
    // RUN from the battle so later shots are the overworld, not the battle
    const { battleMenuPick } = lib;
    await battleMenuPick(page, 4);
    await battleToMenu(page, 8000);
    await clearDialogue(page);
    s = await st(page);
    check('battle ended', !s.battle, 'battle=' + JSON.stringify(s.battle));

    // ---- dialogue with an animal ----
    const a1 = await ev(page, () => { const a = window.__HSS.G.animals[1]; return { x: a.x, y: a.y }; });
    const a1p = await nearFree(page, a1.x, a1.y);
    if (a1p) {
      await teleport(page, a1p.x, a1p.y);
      await sleep(400);
      await ev(page, () => { window.__HSS.tryInteract(); return 1; });
      await sleep(400);
      await shot(page, 'd048-dialogue.png');
      await clearDialogue(page);
    }

    // ---- wide world shots at 1280 ----
    await page.setViewportSize({ width: 1280, height: 800 });
    await sleep(500);
    if (ap) { await teleport(page, ap.x, ap.y); await sleep(600); await shot(page, 'd048-wide-meadow.png'); }
    const barn = await ev(page, () => { const b = window.__HSS.G.barnTile; return { x: b.x, y: b.y }; });
    const bp = await nearFree(page, barn.x + 2, barn.y + 4);
    if (bp) { await teleport(page, bp.x, bp.y); await sleep(600); await shot(page, 'd048-wide-barn.png'); }
    const wood = await ev(page, () => {
      const H = window.__HSS;
      for (let y = 150; y < 300; y++) for (let x = 300; x < 600; x++) {
        if (H.tileAt(x, y) === 'W' && !H.isSolidTile(x + 2, y)) return { x: x + 2, y };
      }
      return null;
    });
    if (wood) { await teleport(page, wood.x, wood.y); await sleep(600); await shot(page, 'd048-wide-woods.png'); }

    const r = summary('d048-shots');
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    if (errors.length) info('errors: ' + errors.join(' | '));
    process.exitCode = r.failCount ? 1 : 0;
  } finally {
    await browser.close();
  }
})();
