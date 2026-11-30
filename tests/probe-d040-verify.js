// D-040 verify: the thief's walk sheet + D-041 title speckles.
// A) thief.png loads (no failed request, resource present) and the
//    sheet is the one drawn: overworld post shot + battle shot.
// B) chase still animates: distPx grows while he chases.
// C) title screen after the D-041 softening (compare against the
//    pre-D-041 inspired-title.png by eye).
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, teleport, shot, shotPage, newGameViaUI, ev, battleToMenu, battleMenuPick, tap } = lib;

async function walkUntil(page, key, ms, pred) {
  await page.keyboard.down(key);
  const t0 = Date.now();
  let out = null;
  try {
    while (Date.now() - t0 < ms) {
      await sleep(120);
      out = await pred();
      if (out) break;
      const s = await st(page);
      if (s.battle && s.battle.foe !== 'thief') {
        await page.keyboard.up(key);
        await battleToMenu(page, 8000);
        await battleMenuPick(page, 4);
        await battleToMenu(page, 8000);
        await page.keyboard.down(key);
      }
    }
  } finally {
    await page.keyboard.up(key);
  }
  return out;
}

async function advanceDialogue(page, timeout = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const s = await st(page);
    if (!s.dialogue) return true;
    await tap(page, 'z', 150);
    await sleep(120);
  }
  return false;
}

// RUN is a chance roll, not a guarantee: keep trying until the battle
// is actually over (D-039 probe's helper — a single failed RUN pick
// leaves the battle open and cascades through every later check).
async function runFromBattle(page, maxTries = 8) {
  for (let i = 0; i < maxTries; i++) {
    const ph = await battleToMenu(page, 8000);
    if (ph === 'ended') return true;
    if (ph === 'timeout') return false;
    await battleMenuPick(page, 4); // RUN
    await sleep(1500);
    const s = await st(page);
    if (!s.battle) return true;
  }
  const s = await st(page);
  return !s.battle;
}

(async () => {
  const { browser, page, errors, failed } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });

  // A) the sheet loads
  const res = await ev(page, () => {
    const e = performance.getEntriesByType('resource').filter(r => r.name.indexOf('walk/thief.png') >= 0);
    return e.map(r => ({ status: r.responseStatus, bytes: r.transferSize }));
  });
  info('thief.png resources: ' + JSON.stringify(res));
  check('A: thief.png requested and delivered', res.length === 1 && res[0].bytes > 1000);
  // the GoatCounter analytics script is external and unreachable from
  // this sandbox (the lib filters its console errors the same way);
  // only same-origin failures count here
  const localFailed = failed.filter(f => f.indexOf('localhost') >= 0);
  if (localFailed.length) info('failed same-origin: ' + JSON.stringify(localFailed));
  check('A: no failed same-origin requests', localFailed.length === 0);
  check('A: 0 page errors so far', errors.length === 0);

  // title screen first, for the D-041 after-shot (before leaving it)
  await sleep(1500);
  await shotPage(page, 'd041-title-after.png');

  await newGameViaUI(page, 0);
  let s = await st(page);
  check('in play after new game', s.mode === 'play');

  // thief 2's post (478,234), from the east — on screen, outside the radius
  await teleport(page, 482, 234);
  await sleep(500);
  await shot(page, 'd040-thief-post.png');
  const warned = await walkUntil(page, 'ArrowLeft', 6000, async () => {
    const stt = await st(page);
    return stt.dialogue ? 'dialogue' : (stt.battle ? 'battle' : null);
  });
  check('B: warning dialogue on entering the radius', warned === 'dialogue');
  await advanceDialogue(page);
  await sleep(900);
  s = await st(page);
  check('B: thief battle starts', !!s.battle && s.battle.foe === 'thief');
  await shot(page, 'd040-thief-battle.png');

  // B) chase animates on the sheet: run from this battle (retrying
  // RUN until it lands), then walk into thief 3's radius and sample
  // distPx while he chases
  const ran = await runFromBattle(page);
  s = await st(page);
  check('B: ran from the thief battle', ran && !s.battle);
  // clear the 8s post-battle grace (D-039 probe does the same) so the
  // next radius entry can chase immediately
  await ev(page, () => { window.__HSS.G.encCooldown = 0; return 1; });
  await teleport(page, 400, 227); // 4 tiles east of thief 3 (396,227)
  await sleep(400);
  const d0 = await ev(page, () => window.__HSS.G.thieves[3].distPx);
  await walkUntil(page, 'ArrowLeft', 4000, async () => {
    const t = await ev(page, () => window.__HSS.G.thieves[3]);
    return t.state === 'chase' ? 'chasing' : null;
  });
  const d1 = await ev(page, () => window.__HSS.G.thieves[3].distPx);
  await sleep(700);
  const d2 = await ev(page, () => window.__HSS.G.thieves[3].distPx);
  info(`thief 3 distPx: ${d0} -> ${d1} -> ${d2}`);
  check('B: distPx grows while chasing (walk cycle advances)', d2 > d1 && d1 >= d0);
  await shot(page, 'd040-thief-chase.png');

  check('0 page errors', errors.length === 0);
  if (errors.length) info('errors: ' + JSON.stringify(errors));
  summary('d040-verify');
  await browser.close();
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
