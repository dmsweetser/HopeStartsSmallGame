// probe-d045-verify.js — D-045: the fall shawl restyle.
// BEFORE (d045-1280-*.png, d045-*.png): a solid trapezoid to ±0.36 dw,
// chin+0.10 to chin+0.27, read as a dress on Frank and Constance.
// AFTER: a shoulder band + two front tails, centre of the chest bare.
// Checks: (1) shawl-orange coverage across Frank's mid-torso is now
// the two tails only (centre bare); (2) after-renders at 1280 + 360.
const L = require('./lib');

async function jump(page, step, t, line) {
  await page.evaluate(({ step, t, line }) => {
    const g = window.__HSS.G;
    g.intro.step = step; g.intro.t = t; g.intro.line = line;
    g.intro.chars = 0; g.intro.page = 0; g.intro.tail = 0;
  }, { step, t, line });
  await L.sleep(400);
}

// Frank in seeds-still stands at stage (330, 252), drawn 22 wide.
// His sheet union ratio is 0.985 (measured from the PNG), so his
// drawn height is 22 * 0.985 = 21.66 stage px. Measure shawl-orange
// in the band BELOW the new shoulder band (which ends at chin+0.15)
// and ABOVE the old hem (chin+0.27): the old solid shawl covered the
// centre of the chest here; the new one leaves the centre bare
// (tails only at the sides, ending at chin+0.23). The centre sample
// is the middle fifth (±0.10 dw) so the tails (±0.15–0.27 dw) can
// never count as centre.
async function shawlCoverage(page) {
  return page.evaluate(() => {
    const cv = document.querySelector('canvas#game');
    const RES = 2;
    const VW = cv.width / RES, VH = cv.height / RES;
    const fit = Math.min(VW / 480, VH / 320);
    const mz = fit >= 1.2 ? 1 : 1; // desktop: menuZoom is 1
    const s = fit * mz * 1.3; // intro zoom, seeds pan 245
    const ox = VW / 2 - 245 * s, oy = (VH - 320 * s) / 2;
    const cx = ox + 330 * s, feetY = oy + 252 * s;
    const dw = 22 * s, dh = 21.66 * s;
    const g = cv.getContext('2d');
    // the discriminating band: BELOW the shoulder band (which ends at
    // chin+0.15 = feetY-0.52dh) and ABOVE the old hem (chin+0.27 =
    // feetY-0.40dh). The old solid shawl covered the centre here; the
    // new one leaves the centre bare (tails only at the sides, ending
    // at chin+0.23 = feetY-0.44dh).
    const x0 = Math.round((cx - dw / 2) * RES), x1 = Math.round((cx + dw / 2) * RES);
    const y0 = Math.round((feetY - 0.50 * dh) * RES), y1 = Math.round((feetY - 0.42 * dh) * RES);
    const data = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
    const isOrange = (r, gr, b) => {
      // shawl #b85a2a / #c98a2a, fringe #d98a4a
      for (const [sr, sg, sb] of [[184, 90, 42], [201, 138, 42], [217, 138, 74]])
        if (Math.abs(r - sr) < 28 && Math.abs(gr - sg) < 28 && Math.abs(b - sb) < 28) return true;
      return false;
    };
    const w = x1 - x0, h = y1 - y0;
    let total = 0, centre = 0, centreN = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (data[i + 3] < 200) continue;
      if (isOrange(data[i], data[i + 1], data[i + 2])) {
        total++;
        if (x >= w * 0.4 && x <= w * 0.6) centre++;
      }
      if (x >= w * 0.4 && x <= w * 0.6) centreN++;
    }
    return { coverage: total / (w * h), centreFrac: centreN ? centre / centreN : 0, centreOrange: centre, centreN, w, h };
  });
}

(async () => {
  const { browser, page, errors } = await L.launch({ clearSave: true, viewport: { width: 1280, height: 800 } });
  let s0 = await L.st(page);
  if (s0.mode !== 'title') throw new Error('not on title: ' + s0.mode);
  for (let i = 0; i < 6 && (await L.st(page)).titleSel !== 0; i++) await L.tap(page, 'ArrowUp', 120);
  await L.tap(page, 'z', 250);
  L.check('v: intro started', (await L.st(page)).mode === 'intro');
  await jump(page, 2, 2, 0);
  await L.shot(page, 'd045-after-why.png');
  await jump(page, 3, 6, 0);
  await L.shot(page, 'd045-after-seeds-still.png');
  const cov = await shawlCoverage(page);
  L.info('shawl coverage: ' + JSON.stringify(cov));
  L.check('v: mid-torso shawl coverage is tails-only (< 0.40)', cov.coverage < 0.40, 'coverage=' + cov.coverage.toFixed(2));
  L.check('v: centre of the chest is bare shirt (< 0.10 orange)', cov.centreFrac < 0.10, 'centreFrac=' + cov.centreFrac.toFixed(2));
  await jump(page, 4, 2, 2);
  await L.shot(page, 'd045-after-sprouts-water.png');
  await jump(page, 4, 2, 0);
  await L.shot(page, 'd045-after-sprouts-still.png');
  L.check('v: 0 page errors', errors.length === 0, errors.join(' | '));
  L.summary('d045-verify');
  await browser.close();
})().catch(e => { console.error('FATAL', e); process.exit(1); });
