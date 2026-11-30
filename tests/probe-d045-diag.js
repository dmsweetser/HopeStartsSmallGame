// probe-d045-diag.js — D-045 diagnosis: Frank/Constance "dresses" in the
// house cutscene (seeds, step 3) and the next step (sprouts, step 4),
// plus the yard step (why, step 2) for comparison. Jumps the intro
// clock directly per step and screenshots each pose.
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
  L.check('diag: intro started', (await L.st(page)).mode === 'intro');

  // why (step 2): Constance + Frank in the yard, fall shawl on
  await jump(page, 2, 2, 0);
  await L.shot(page, 'd045-why.png');
  // seeds (step 3): Frank mid-walk with the towel, Constance standing
  await jump(page, 3, 3, 0);
  await L.shot(page, 'd045-seeds-walk.png');
  // seeds: Frank arrived at the cabinet, standing
  await jump(page, 3, 6, 0);
  await L.shot(page, 'd045-seeds-still.png');
  // sprouts (step 4): Frank watering, Constance at the cabinet
  await jump(page, 4, 2, 2);
  await L.shot(page, 'd045-sprouts-water.png');
  // sprouts: before the watering (Frank standing)
  await jump(page, 4, 2, 0);
  await L.shot(page, 'd045-sprouts-still.png');

  L.check('diag: 0 page errors', errors.length === 0, errors.join(' | '));
  L.summary('d045-diag');
  await browser.close();
})().catch(e => { console.error('FATAL', e); process.exit(1); });
