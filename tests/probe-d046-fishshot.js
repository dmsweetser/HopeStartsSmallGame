const lib = require('./lib');
const { launch, sleep, teleport, newGameViaUI, ev } = lib;
(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 1280, height: 800 }, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    const f0 = await ev(page, () => { const f = window.__HSS.G.wildlife.fish[0]; return { x: f.x, y: f.y, seed: f.seed }; });
    await teleport(page, f0.x + 2, f0.y);
    await sleep(300);
    // mid-arc: cyc 0.4 of the 5s cycle (rise near max), then let frames draw
    await ev(page, ([seed]) => { const g = window.__HSS.G; let t = (0.4 - seed * 5) % 5; if (t < 0) t += 5; g.time = t * 1000; }, [f0.seed]);
    await sleep(300);
    const pos = await ev(page, ([fx, fy, seed]) => {
      const H = window.__HSS, g = H.G;
      const cv = document.getElementById('game');
      const r = cv.getBoundingClientRect();
      const VW = r.width, VH = r.height;
      const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
      const S = clamp(Math.min(VW / (8 * 48), VH / (6 * 48)), 0.6, 2);
      const viewW = VW / S, viewH = VH / S;
      const camX = clamp(g.px - viewW / 2, 0, Math.max(0, g.cols * 48 - viewW));
      const camY = clamp(g.py - viewH / 2, 0, Math.max(0, g.rows * 48 - viewH));
      const cyc = (g.time / 1000 + seed * 5) % 5;
      const u = Math.min(1, cyc / 0.8);
      const wx = fx * 48 + 24 + (u - 0.5) * 16;
      const wy = (fy + 1) * 48 - 6 - Math.sin(Math.PI * u) * 12;
      return { x: r.left + (wx - camX) * S, y: r.top + (wy - camY) * S, cyc: +cyc.toFixed(2) };
    }, [f0.x, f0.y, f0.seed]);
    console.log('fish page pos:', JSON.stringify(pos));
    await page.screenshot({ path: 'tests/shots/d046w-fish-jump2.png', clip: { x: Math.max(0, pos.x - 150), y: Math.max(0, pos.y - 150), width: 300, height: 300 } });
    console.log('errors:', errors.length);
  } finally { await browser.close(); }
})();
