// R36: capture the battle flash mid-bloom (battleFx pinned at 0.08 -> t=0.58, u=0.33).
const lib = require('./lib.js');
const { launch, check, summary, ev, sleep, shot, newGameViaUI, teleport } = lib;
(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, clearSave: true });
  await newGameViaUI(page, 0);
  await teleport(page, 689, 204);
  await ev(page, () => { window.__HSS.startBattle('beetle'); return 1; });
  await sleep(300);
  await ev(page, () => {
    window.__pin = setInterval(() => { window.__HSS.G.battleFx = 0.08; }, 16);
    return 1;
  });
  await sleep(200);
  await shot(page, 'd048-r36-flash.png');
  const fx = await ev(page, () => { clearInterval(window.__pin); return window.__HSS.G.battleFx; });
  check('flash pinned mid-bloom for the shot', fx > 0 && fx <= 0.1, 'battleFx=' + fx);
  console.log(errors.length ? 'PAGE ERRORS: ' + errors.join(' | ') : 'PASS 0 page errors');
  summary('probe-d048-r36-flash');
  await browser.close();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
