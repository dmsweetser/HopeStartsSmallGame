// probe-d045-after360.js — D-045 after-renders at 360x780 (the phone size
// Daniel plays at): why / seeds / sprouts steps, same poses as the
// BEFORE shots in probe-d045-diag.js.
const L = require('./lib');

async function jump(page, step, t, line) {
  await page.evaluate(({ step, t, line }) => {
    const g = window.__HSS.G;
    g.intro.step = step; g.intro.t = t; g.intro.line = line;
    g.intro.chars = 0; g.intro.page = 0; g.intro.tail = 0;
  }, { step, t, line });
  await L.sleep(400);
}

(async () => {
  const { browser, page, errors } = await L.launch({ clearSave: true, viewport: { width: 360, height: 780 }, touch: true });
  let s0 = await L.st(page);
  if (s0.mode !== 'title') throw new Error('not on title: ' + s0.mode);
  for (let i = 0; i < 6 && (await L.st(page)).titleSel !== 0; i++) await L.tap(page, 'ArrowUp', 120);
  await L.tap(page, 'z', 250);
  L.check('v: intro started', (await L.st(page)).mode === 'intro');
  await jump(page, 2, 2, 0);
  await L.shot(page, 'd045-after360-why.png');
  await jump(page, 3, 6, 0);
  await L.shot(page, 'd045-after360-seeds-still.png');
  await jump(page, 4, 2, 2);
  await L.shot(page, 'd045-after360-sprouts-water.png');
  L.check('v: 0 page errors', errors.length === 0, errors.join(' | '));
  L.summary('d045-after360');
  await browser.close();
})().catch(e => { console.error('FATAL', e); process.exit(1); });
