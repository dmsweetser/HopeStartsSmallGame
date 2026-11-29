// probe-walk2 — D-006 walk diagnosis (before/after).
// Traces a straight walk at phone viewport (390x844) per frame:
// lead px, walkDist, frame col (from walkDist), Alvin offset/moving.
// Derives: dpx smoothness, frame dwell (frames per pose), step rate,
// bob/lean max per-frame deltas (from the formulas in game.js), and
// the planted-foot slide implied by the art stride vs step length.
// Saves a mid-walk screenshot per direction.
const L = require('./lib');
const STEP = 48 * 0.55; // STEP_LEN in game.js after the D-006 fix
const bob = d => 1 * (0.5 - 0.5 * Math.cos(2 * Math.PI * d / STEP));
const lean = d => 0.03 * Math.sin(Math.PI * d / STEP);
const colOf = d => [1, 2][Math.floor(d / STEP) % 2];

async function walkDir(page, key, dir, ms) {
  await page.evaluate(() => { window.__TRACE = []; window.__TRACE_ON = true; });
  await page.keyboard.down(key);
  await L.sleep(ms);
  await page.screenshot({ path: `shots/walk2-${dir}.png` });
  await L.sleep(500);
  await page.keyboard.up(key);
  await page.evaluate(() => { window.__TRACE_ON = false; });
  return page.evaluate(() => window.__TRACE);
}

function analyze(name, trace, axis) {
  console.log('--- ' + name + ': frames=' + trace.length);
  const keep = [];
  for (let i = 60; i < trace.length; i++) {
    if (trace[i].t - trace[i - 1].t > 30) continue;
    keep.push(i);
  }
  console.log('INFO steady frames: ' + keep.length);
  // d-axis per frame along the walk axis
  const dpos = [];
  for (let k = 1; k < keep.length; k++) {
    if (keep[k] === keep[k - 1] + 1) dpos.push(+(trace[keep[k]][axis] - trace[keep[k - 1]][axis]).toFixed(2));
  }
  console.log('INFO d' + axis + ' range=[' + Math.min(...dpos) + '..' + Math.max(...dpos) + '] mean=' + (dpos.reduce((a, b) => a + b, 0) / dpos.length).toFixed(2));
  // frame dwell: run lengths of the col sequence
  const cols = keep.map(i => colOf(trace[i].wd));
  const runs = [];
  for (const c of cols) {
    if (runs.length && runs[runs.length - 1].c === c) runs[runs.length - 1].n++;
    else runs.push({ c, n: 1 });
  }
  const dwells = runs.map(r => r.n);
  console.log('INFO frame runs=' + runs.length + ' dwell mean=' + (dwells.reduce((a, b) => a + b, 0) / dwells.length).toFixed(2) + ' min=' + Math.min(...dwells) + ' max=' + Math.max(...dwells));
  const stepRate = 264 / STEP; // steps per second at WALK_SPEED 264
  console.log('INFO step rate=' + stepRate.toFixed(1) + ' steps/s (stepLen ' + STEP + 'px at 264px/s)');
  // bob/lean max deltas
  const bobs = keep.map(i => bob(trace[i].wd)), leans = keep.map(i => lean(trace[i].wd));
  let maxDb = 0, maxDl = 0;
  for (let k = 1; k < keep.length; k++) {
    if (keep[k] !== keep[k - 1] + 1) continue;
    maxDb = Math.max(maxDb, Math.abs(bobs[k] - bobs[k - 1]));
    maxDl = Math.max(maxDl, Math.abs(leans[k] - leans[k - 1]));
  }
  console.log('INFO bob range=[' + Math.min(...bobs).toFixed(2) + '..' + Math.max(...bobs).toFixed(2) + '] maxDelta=' + maxDb.toFixed(2));
  console.log('INFO lean range=[' + Math.min(...leans).toFixed(3) + '..' + Math.max(...leans).toFixed(3) + '] maxDelta=' + maxDl.toFixed(3));
  // Alvin (offset along the walk axis)
  const off = keep.map(i => +(trace[i][axis === 'px' ? 'ax' : 'ay'] - trace[i][axis]).toFixed(1));
  console.log('INFO alvin off range=[' + Math.min(...off) + '..' + Math.max(...off) + ']');
  console.log('INFO alvinMoving=0 frames=' + keep.filter(i => trace[i].am === 0).length + ' of ' + keep.length);
  // Planted-foot slide per step: the art's foot spread (Frank 24.8px game
  // scale) minus the step length — 0 means the planted foot stays planted.
  console.log('INFO planted-foot slide/step: Frank ' + (24.8 - STEP).toFixed(1) + 'px (was ' + (24.8 - 48 * 0.35).toFixed(1) + 'px)');
}

(async () => {
  const { browser, page, errors } = await L.launch({ clearSave: true, viewport: { width: 390, height: 844 } });
  await L.newGameViaUI(page, 0);
  await L.teleport(page, 600, 206);
  await L.sleep(300);
  await page.evaluate(() => {
    window.__TRACE = [];
    window.__TRACE_ON = false;
    const H = window.__HSS, g = H.G;
    const loop = () => {
      if (window.__TRACE_ON) {
        window.__TRACE.push({
          t: Math.round(g.time), px: +g.px.toFixed(2), py: +g.py.toFixed(2),
          ax: +g.ax.toFixed(2), ay: +g.ay.toFixed(2),
          wd: +g.walkDist.toFixed(2), ad: +g.alvinDist.toFixed(2),
          mv: g.moving ? 1 : 0, am: g.alvinMoving ? 1 : 0,
        });
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const right = await walkDir(page, 'ArrowRight', 'right', 4000);
  analyze('walk RIGHT', right, 'px');
  const down = await walkDir(page, 'ArrowDown', 'down', 4000);
  analyze('walk DOWN', down, 'py');
  console.log('INFO errors=' + errors.length + ' ' + errors.join(' | '));
  await browser.close();
  process.exit(0);
})().catch(e => { console.log('FATAL ' + e.stack); process.exit(1); });
