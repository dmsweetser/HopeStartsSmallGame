// probe-d046-fish.js — D-046: prove the fish draws, with pixels not vibes.
// Sets the clock so fish 0 is mid-jump, waits one frame for the draw,
// then reads the canvas backing pixels at the fish's computed screen
// position (same camera math as drawWorld) and counts silver fish pixels.
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, teleport, newGameViaUI, ev } = lib;

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 1280, height: 800 }, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    let s = await st(page);
    check('in play', s.mode === 'play');
    const f0 = await ev(page, () => {
      const f = window.__HSS.G.wildlife.fish[0];
      return { x: f.x, y: f.y, seed: f.seed };
    });
    await teleport(page, f0.x + 2, f0.y);
    await sleep(300);
    // set the clock so this fish is 0.1s into its 5s cycle (mid-jump window is 0-0.8s)
    await ev(page, ([seed]) => {
      const g = window.__HSS.G;
      let t = (0.1 - seed * 5) % 5; if (t < 0) t += 5;
      g.time = t * 1000;
    }, [f0.seed]);
    await sleep(60); // let one frame draw with the new clock
    const px = await ev(page, ([fx, fy, seed]) => {
      const H = window.__HSS, g = H.G;
      const cv = document.getElementById('game');
      const VW = cv.clientWidth, VH = cv.clientHeight, RES = 2;
      const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
      const S = clamp(Math.min(VW / (8 * 48), VH / (6 * 48)), 0.6, 2);
      const viewW = VW / S, viewH = VH / S;
      const camX = clamp(g.px - viewW / 2, 0, Math.max(0, g.cols * 48 - viewW));
      const camY = clamp(g.py - viewH / 2, 0, Math.max(0, g.rows * 48 - viewH));
      const cyc = (g.time / 1000 + seed * 5) % 5;
      const u = Math.min(1, cyc / 0.8);
      const wx = fx * 48 + 24 + (u - 0.5) * 16;
      const wy = (fy + 1) * 48 - 6 - Math.sin(Math.PI * u) * 12;
      const sx = (wx - camX) * S, sy = (wy - camY) * S;
      const ctx = cv.getContext('2d');
      // whole-canvas silver scan: does ANY fish body draw anywhere?
      const full = ctx.getImageData(0, 0, cv.width, cv.height);
      let silverAll = 0, minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
      const d = full.data, W = cv.width;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], gg = d[i + 1], b = d[i + 2];
        if (Math.abs(r - 224) <= 18 && Math.abs(gg - 236) <= 18 && Math.abs(b - 250) <= 18) {
          silverAll++;
          const p = (i / 4) | 0, x = p % W, y = (p / W) | 0;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
      const img = ctx.getImageData(Math.max(0, (sx - 20) * RES), Math.max(0, (sy - 15) * RES), 40 * RES, 30 * RES);
      let silver = 0, water = 0;
      const dd = img.data;
      for (let i = 0; i < dd.length; i += 4) {
        const r = dd[i], gg = dd[i + 1], b = dd[i + 2];
        if (Math.abs(r - 224) <= 18 && Math.abs(gg - 236) <= 18 && Math.abs(b - 250) <= 18) silver++;
        if (b > 120 && b > r + 40) water++;
      }
      return { cyc: +cyc.toFixed(2), sx: Math.round(sx), sy: Math.round(sy), silver, water, S: +S.toFixed(2),
        silverAll, silverBox: silverAll ? [minX, minY, maxX, maxY].join(',') : 'none',
        px: g.px, py: g.py, camX: Math.round(camX), camY: Math.round(camY) };
    }, [f0.x, f0.y, f0.seed]);
    info('fish at screen ' + px.sx + ',' + px.sy + ' cyc=' + px.cyc + ' S=' + px.S + ' silver=' + px.silver + ' water=' + px.water + ' silverAll=' + px.silverAll + ' box=' + px.silverBox + ' player=(' + px.px + ',' + px.py + ') cam=(' + px.camX + ',' + px.camY + ')');
    check('fish is mid-jump when read', px.cyc < 0.8, 'cyc=' + px.cyc);
    check('fish sits over water', px.water > 200, 'water=' + px.water);
    check('silver fish pixels present at the jump spot', px.silver >= 15, 'silver=' + px.silver);
    const r = summary('d046-fish');
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    process.exitCode = r.failCount ? 1 : 0;
  } finally {
    await browser.close();
  }
})();
