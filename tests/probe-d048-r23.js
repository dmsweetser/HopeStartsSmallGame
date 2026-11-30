// probe-d048-r23.js — title birds: force G.time so a bird sits mid-sky, screenshot the title.
const lib = require('./lib.js');
const { launch, ev, sleep, shot } = lib;
(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, clearSave: true });
  await ev(page, () => { window.__HSS.G.time = 20000; return 1; });
  await sleep(120);
  await shot(page, 'd048-r23-title-birds.png');
  console.log(errors.length ? 'PAGE ERRORS: ' + errors.join(' | ') : 'PASS 0 page errors');
  await browser.close();
})().catch(e => { console.error('FATAL', e); process.exit(2); });
