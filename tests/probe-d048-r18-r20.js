// probe-d048-r18-r20.js — R18 wagon shadow (in-game, on grass) + R20 goose shadow (scatter step).
const lib = require('./lib.js');
const { launch, check, summary, st, ev, tap, sleep, teleport, shot, newGameViaUI } = lib;
(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 1280, height: 800 }, clearSave: true });
  await newGameViaUI(page, 0);
  // walk right a few steps so the wagon trails visibly in side view on grass
  await page.keyboard.down('ArrowRight');
  await sleep(900);
  await page.keyboard.up('ArrowRight');
  await sleep(400);
  await shot(page, 'd048-r18-wagon.png');
  // scatter step: step 5, t=4.6 — goose arrived at x~404 (in frame), Alvin mid-chase
  await ev(page, () => {
    const H = window.__HSS, G = H.G;
    H.startIntro();
    G.intro.step = 5; G.intro.t = 4.6; G.intro.line = 0; G.intro.chars = 999; G.intro.page = 0;
    return 1;
  });
  await sleep(400);
  await shot(page, 'd048-r20-scatter.png');
  const s = await st(page);
  check('scatter step showing', s.mode === 'intro' && s.intro && s.intro.step === 5, 'mode=' + s.mode + ' step=' + (s.intro && s.intro.step));
  console.log(errors.length ? 'PAGE ERRORS: ' + errors.join(' | ') : 'PASS 0 page errors');
  summary('probe-d048-r18-r20');
  await browser.close();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
