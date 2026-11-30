// probe-d045-diag1280.js — D-045 diagnosis at desktop size so the cutscene
// figures are big enough to read: why / seeds / sprouts steps.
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
  const { browser, page, errors } = await L.launch({ clearSave: true, viewport: { width: 1280, height: 800 } });
  let s0 = await L.st(page);
  if (s0.mode !== 'title') throw new Error('not on title: ' + s0.mode);
  for (let i = 0; i < 6 && (await L.st(page)).titleSel !== 0; i++) await L.tap(page, 'ArrowUp', 120);
  await L.tap(page, 'z', 250);
  L.check('diag: intro started', (await L.st(page)).mode === 'intro');
  await jump(page, 2, 2, 0);
  await L.shot(page, 'd045-1280-why.png');
  await jump(page, 3, 6, 0);
  await L.shot(page, 'd045-1280-seeds-still.png');
  await jump(page, 4, 2, 2);
  await L.shot(page, 'd045-1280-sprouts-water.png');
  await jump(page, 4, 2, 0);
  await L.shot(page, 'd045-1280-sprouts-still.png');
  L.check('diag: 0 page errors', errors.length === 0, errors.join(' | '));
  L.summary('d045-diag1280');
  await browser.close();
})().catch(e => { console.error('FATAL', e); process.exit(1); });
