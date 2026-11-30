// probe-d048-r39-r40.js — R39 scatter evening shadows + R40 intro-map compass rose.
const lib = require('./lib.js');
const { launch, check, summary, ev, sleep, shot } = lib;
(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, clearSave: true });
  // scatter step: step 5, t=4.6 — goose arrived at x~404 (in frame), Alvin mid-chase
  await ev(page, () => {
    const H = window.__HSS, G = H.G;
    H.startIntro();
    G.intro.step = 5; G.intro.t = 4.6; G.intro.line = 0; G.intro.chars = 999; G.intro.page = 0;
    return 1;
  });
  await sleep(400);
  await shot(page, 'd048-r39-scatter.png');
  // map step: step 6
  await ev(page, () => {
    const H = window.__HSS, G = H.G;
    G.intro.step = 6; G.intro.t = 0.5; G.intro.line = 0; G.intro.chars = 999; G.intro.page = 0;
    return 1;
  });
  await sleep(400);
  await shot(page, 'd048-r40-map.png');
  const s = await ev(page, () => window.__HSS.G.intro.step);
  check('map step showing', s === 6, 'step=' + s);
  console.log(errors.length ? 'PAGE ERRORS: ' + errors.join(' | ') : 'PASS 0 page errors');
  summary('probe-d048-r39-r40');
  await browser.close();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
