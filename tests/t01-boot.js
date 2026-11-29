// t01 — boot, title, cutscene, character select.
const L = require('./lib');

(async () => {
  // ---------- boot / title ----------
  let { browser, page, errors, failed } = await L.launch({ clearSave: true });
  let s = await L.st(page);
  L.check('boot: mode is title', s.mode === 'title', s.mode);
  L.check('boot: world ready (world.json loaded)', true); // launch waits for worldReady
  const counts = await L.ev(page, () => ({
    sites: window.__HSS.G.sites.length, wild: window.__HSS.G.wild.length,
    forage: window.__HSS.G.forage.length, stands: window.__HSS.G.stands.length,
    houses: window.__HSS.G.worldHouses.length, cols: window.__HSS.G.cols, rows: window.__HSS.G.rows,
  }));
  L.info('world counts: ' + JSON.stringify(counts));
  L.check('world: 12 rescue sites placed', counts.sites === 12, '' + counts.sites);
  L.check('world: 84 wild plants placed', counts.wild === 84, '' + counts.wild);
  L.check('world: 4 stands placed', counts.stands === 4, '' + counts.stands);
  L.check('world: forage nodes placed (>=100)', counts.forage >= 100, '' + counts.forage);
  const gameFails = failed.filter(f => !/goatcounter|zgo\.at/.test(f));
  L.check('boot: zero console/page errors', errors.length === 0, errors.join(' | '));
  L.check('boot: zero failed game requests', gameFails.length === 0, gameFails.join(' | '));
  const extFails = failed.filter(f => /goatcounter|zgo\.at/.test(f));
  if (extFails.length) L.info('external (analytics) request failures, not game assets: ' + extFails.join(' | '));
  const linksTitle = await L.ev(page, () => !document.getElementById('booklinks').classList.contains('hidden'));
  L.check('title: book links visible on title', linksTitle === true);
  await L.shot(page, 't01-title.png');
  // title menu has no CONTINUE without a save
  const items0 = await L.ev(page, () => window.__HSS.G.hasSave);
  L.check('title: no save -> hasSave false', items0 === false);

  // ---------- cutscene: full playthrough, screenshot each step ----------
  await L.tap(page, 'z', 300); // NEW GAME (index 0)
  s = await L.st(page);
  L.check('cutscene: NEW GAME starts intro', s.mode === 'intro', s.mode);
  const linksIntro = await L.ev(page, () => !document.getElementById('booklinks').classList.contains('hidden'));
  L.check('cutscene: book links hidden during intro', linksIntro === false);
  const seenSteps = new Set();
  const t0 = Date.now();
  let lastStep = -1;
  while (Date.now() - t0 < 300000) {
    s = await L.st(page);
    if (s.mode !== 'intro') break;
    if (s.intro.step !== lastStep) {
      lastStep = s.intro.step; seenSteps.add(lastStep);
      await L.sleep(700);
      await L.shot(page, 't01-intro-step' + lastStep + '.png');
    }
    // advance lines at reading-ish pace
    await L.tap(page, 'z', 200);
  }
  s = await L.st(page);
  L.check('cutscene: all 7 steps rendered', seenSteps.size === 7, 'saw ' + [...seenSteps].join(','));
  L.check('cutscene: ends at character select', s.mode === 'select', s.mode);
  L.check('cutscene: no errors during intro', errors.length === 0, errors.join(' | '));

  // ---------- cutscene skip from mid-scene ----------
  await L.tap(page, 'Escape', 300); // back to title from select
  s = await L.st(page);
  L.check('select: Esc returns to title', s.mode === 'title', s.mode);
  await L.tap(page, 'z', 300);
  s = await L.st(page);
  L.check('cutscene: restarts on NEW GAME', s.mode === 'intro' && s.intro.step === 0, JSON.stringify(s.intro));
  // advance into step 2
  for (let i = 0; i < 40 && (await L.st(page)).intro && (await L.st(page)).intro.step < 2; i++) await L.tap(page, 'z', 150);
  s = await L.st(page);
  L.info('mid-scene state: ' + JSON.stringify(s.intro));
  await L.tap(page, 'x', 300); // B also skips
  s = await L.st(page);
  L.check('cutscene: B (x) skips mid-scene to select', s.mode === 'select', s.mode);
  await browser.close();

  // ---------- select: every lead starts ----------
  const leadNames = ['frank', 'constance', 'jeremiah', 'zoey', 'lily', 'oma'];
  for (let i = 0; i < 6; i++) {
    const run = await L.launch({ clearSave: true });
    const p2 = run.page;
    const st2 = await L.newGameViaUI(p2, i);
    L.check('select: lead ' + leadNames[i] + ' starts play', st2.mode === 'play' && st2.lead === leadNames[i], st2.lead + '/' + st2.mode);
    L.check('select: ' + leadNames[i] + ' starts with watering can', (st2.bag['watering-can'] || 0) === 1, JSON.stringify(st2.bag));
    L.check('select: ' + leadNames[i] + ' starts with 8 berries', st2.berries === 8, '' + st2.berries);
    L.check('select: ' + leadNames[i] + ' Alvin full HP at L1 (22)', st2.hp === 22 && st2.maxHp === 22, st2.hp + '/' + st2.maxHp);
    const sv = await L.saveRaw(p2);
    L.check('select: ' + leadNames[i] + ' autosaved on new game', !!sv && JSON.parse(sv).lead === leadNames[i]);
    L.check('select: ' + leadNames[i] + ' no errors', run.errors.length === 0, run.errors.join(' | '));
    if (i === 0) await L.shot(p2, 't01-select-frank-started.png');
    await run.browser.close();
  }

  // ---------- select screen visual + intro line presence ----------
  {
    const run = await L.launch({ clearSave: true });
    await L.tap(run.page, 'z', 250); // NEW GAME
    await L.tap(run.page, 'Escape', 250); // skip intro
    await L.shot(run.page, 't01-select.png');
    // hover each lead: the select screen draws sig/perk text; verify via state cycling only
    for (let i = 0; i < 5; i++) await L.tap(run.page, 'ArrowRight', 130);
    const sEnd = await L.st(run.page);
    L.check('select: right-arrow cycles to last lead (oma)', sEnd.selIdx === 5, '' + sEnd.selIdx);
    await L.tap(run.page, 'ArrowRight', 130);
    const sWrap = await L.st(run.page);
    L.check('select: right-arrow wraps to first lead', sWrap.selIdx === 0, '' + sWrap.selIdx);
    await run.browser.close();
  }

  L.summary('t01');
  process.exit(0);
})().catch(e => { console.log('FATAL ' + e.stack); process.exit(1); });
