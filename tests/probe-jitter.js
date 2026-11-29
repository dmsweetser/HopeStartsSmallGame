// probe-jitter — Daniel: "strong jitter whenever you walk, for the
// character and for Alvin." Measure, don't guess:
// (a) the walk-sheet cell centroids (does the character's visual mass
//     shift inside its cell from frame to frame?),
// (b) a per-frame state trace during a straight walk: player px/py,
//     Alvin ax/ay, walkDist, alvinDist, moving flags.
const L = require('./lib');
(async () => {
  const { browser, page, errors } = await L.launch({ clearSave: true });
  await L.newGameViaUI(page, 0);
  // (a) cell centroids for the frank + alvin walk sheets (load by URL)
  const centroids = await L.ev(page, async () => {
    const out = {};
    for (const key of ['frank', 'alvin']) {
      const im = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('load failed: ' + key));
        img.src = 'assets/sprites/walk/' + key + '.png';
      });
      const c = document.createElement('canvas');
      c.width = im.naturalWidth; c.height = im.naturalHeight;
      const g = c.getContext('2d');
      g.drawImage(im, 0, 0);
      const data = g.getImageData(0, 0, c.width, c.height).data;
      const cw = im.naturalWidth / 3, ch = im.naturalHeight / 4;
      const cells = [];
      for (let row = 0; row < 4; row++) for (let col = 0; col < 3; col++) {
        let sx = 0, sy = 0, n = 0;
        const x0 = Math.round(col * cw), y0 = Math.round(row * ch);
        const x1 = Math.round((col + 1) * cw), y1 = Math.round((row + 1) * ch);
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          if (data[(y * c.width + x) * 4 + 3] > 8) { sx += x - x0; sy += y - y0; n++; }
        }
        cells.push({ row, col, cx: n ? +(sx / n).toFixed(2) : null, cy: n ? +(sy / n).toFixed(2) : null, n });
      }
      out[key] = cells;
    }
    return out;
  });
  console.log('INFO cell centroids (x,y within cell, px): ' + JSON.stringify(centroids));
  // (b) straight walk right along the road west of HOPE, 4s, per-frame trace
  await L.teleport(page, 600, 206);
  await L.sleep(300);
  await page.evaluate(() => {
    window.__TRACE = [];
    window.__TRACE_ON = true;
    const H = window.__HSS, g = H.G;
    const loop = () => {
      if (!window.__TRACE_ON) return;
      window.__TRACE.push({
        t: Math.round(g.time), px: +g.px.toFixed(2), py: +g.py.toFixed(2),
        ax: +g.ax.toFixed(2), ay: +g.ay.toFixed(2),
        wd: +g.walkDist.toFixed(2), ad: +g.alvinDist.toFixed(2),
        mv: g.moving ? 1 : 0, am: g.alvinMoving ? 1 : 0,
      });
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  await page.keyboard.down('ArrowRight');
  await L.sleep(4000);
  await page.keyboard.up('ArrowRight');
  await page.evaluate(() => { window.__TRACE_ON = false; });
  const trace = await page.evaluate(() => window.__TRACE);
  console.log('INFO frames recorded: ' + trace.length);
  // analyze: player px deltas, Alvin offset from player, reversals
  const rows = [];
  for (let i = 1; i < trace.length; i++) {
    const a = trace[i - 1], b = trace[i];
    rows.push({
      i, dt: b.t - a.t,
      dpx: +(b.px - a.px).toFixed(2), dax: +(b.ax - a.ax).toFixed(2),
      offx: +(b.ax - b.px).toFixed(2), offy: +(b.ay - b.py).toFixed(2),
      am: b.am, frame: [1, 2][Math.floor(b.wd / (48 * 0.35)) % 2],
    });
  }
  // player: count px-delta sign reversals while moving (should be ~0)
  const moving = rows.filter(r => r.dpx !== 0);
  let pxRev = 0;
  for (let i = 1; i < moving.length; i++) if (Math.sign(moving[i].dpx) !== Math.sign(moving[i - 1].dpx)) pxRev++;
  const dpxVals = moving.map(r => r.dpx);
  const dpxMin = Math.min(...dpxVals), dpxMax = Math.max(...dpxVals);
  console.log('INFO player: frames=' + moving.length + ' dpx range=[' + dpxMin + '..' + dpxMax + '] sign-reversals=' + pxRev);
  // walk frames while moving must be only 1/2 (stand col 0 is idle-only)
  const walkCols = [...new Set(rows.map(r => r.frame))];
  console.log('INFO walk frame columns seen while moving: [' + walkCols.join(',') + '] (want only 1,2)');
  // Alvin: offset from player over time — sawtooth amplitude + reversals
  const offx = rows.map(r => r.offx);
  console.log('INFO alvin offx range=[' + Math.min(...offx).toFixed(1) + '..' + Math.max(...offx).toFixed(1) + ']');
  const daxVals = rows.map(r => r.dax);
  let axRev = 0;
  for (let i = 1; i < daxVals.length; i++) if (daxVals[i] !== 0 && daxVals[i - 1] !== 0 && Math.sign(daxVals[i]) !== Math.sign(daxVals[i - 1])) axRev++;
  console.log('INFO alvin: dax sign-reversals=' + axRev + ' of ' + daxVals.length + ' frames; alvinMoving=0 frames=' + rows.filter(r => r.am === 0).length);
  // print a 40-frame sample: i, dpx, dax, offx, offy, am, walkFrame
  console.log('INFO sample (i dpx dax offx offy am frame):');
  for (let i = 0; i < Math.min(40, rows.length); i++) {
    const r = rows[i];
    console.log('  ' + r.i + ' dpx=' + r.dpx + ' dax=' + r.dax + ' offx=' + r.offx + ' offy=' + r.offy + ' am=' + r.am + ' frame=' + r.frame);
  }
  console.log('INFO errors=' + errors.length + ' ' + errors.join(' | '));
  await browser.close();
  process.exit(0);
})().catch(e => { console.log('FATAL ' + e.stack); process.exit(1); });
