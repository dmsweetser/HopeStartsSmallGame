// D-051 DIAGNOSTIC (not a pass/fail probe): which element draws the
// white dots on the title screen? Captures two title frames 2s apart,
// finds pale blobs in the yard region (below the title strip, above
// the bottom band), and reports which blobs MOVED between frames.
// Moving pale dots = the drifting petals ("motes", pure function of
// G.time); static pale blobs = berry clusters / house trim / sun.
// Also saves both frames for firsthand viewing.
const lib = require('./lib');
const { launch, check, info, summary, sleep, shot, ev } = lib;

function analyzePixels() {
  const cv = document.getElementById('game');
  const g = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const d = g.getImageData(0, 0, W, H).data;
  // Yard region only: skip the sky/logo strip (top 28%) and the
  // bottom berry band (last 8%). The sky gradient is pale by design.
  const y0 = Math.floor(H * 0.28), y1 = Math.floor(H * 0.92);
  const pale = (x, y) => {
    const i = (y * W + x) * 4;
    const r = d[i], gg = d[i + 1], b = d[i + 2];
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    return (r + gg + b) / 3 > 172 && mx - mn < 42 && mn > 140;
  };
  // Flood-fill blobs on a 2px grid for speed.
  const gw = Math.ceil(W / 2), gh = Math.ceil((y1 - y0) / 2);
  const seen = new Uint8Array(gw * gh);
  const blobs = [];
  const at = (gx, gy) => pale(gx * 2, y0 + gy * 2);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    if (seen[gy * gw + gx] || !at(gx, gy)) continue;
    // BFS
    let n = 0, sx = 0, sy = 0, minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    const stack = [[gx, gy]]; seen[gy * gw + gx] = 1;
    while (stack.length) {
      const [cx, cy] = stack.pop();
      n++; sx += cx; sy += cy;
      if (cx < minx) minx = cx; if (cx > maxx) maxx = cx;
      if (cy < miny) miny = cy; if (cy > maxy) maxy = cy;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        if (seen[ny * gw + nx] || !at(nx, ny)) continue;
        seen[ny * gw + nx] = 1; stack.push([nx, ny]);
      }
    }
    if (n >= 3) blobs.push({ cx: Math.round((sx / n) * 2), cy: Math.round(y0 + (sy / n) * 2), n, w: (maxx - minx + 1) * 2, h: (maxy - miny + 1) * 2 });
  }
  return { W, H, t: window.__HSS.G.time, blobs };
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(1200);
    const s0 = await st0(page);
    check('title mode', s0.mode === 'title', 'mode=' + s0.mode);
    info('canvas ' + s0.W + 'x' + s0.H + ' time=' + s0.t.toFixed(2) + ' season=' + s0.season);
    const A = await ev(page, analyzePixels);
    await shot(page, 'd051-title-before.png');
    await sleep(2000);
    const B = await ev(page, analyzePixels);
    await shot(page, 'd051-title-before2.png');
    info('frame A t=' + A.t.toFixed(2) + ' blobs=' + A.blobs.length);
    for (const b of A.blobs) info('  A blob at (' + b.cx + ',' + b.cy + ') px=' + b.n + ' ' + b.w + 'x' + b.h);
    info('frame B t=' + B.t.toFixed(2) + ' blobs=' + B.blobs.length);
    for (const b of B.blobs) info('  B blob at (' + b.cx + ',' + b.cy + ') px=' + b.n + ' ' + b.w + 'x' + b.h);
    // match: for each A blob, nearest B blob; moved = distance > 8 backing px
    for (const a of A.blobs) {
      let best = null, bd = 1e9;
      for (const b of B.blobs) { const dd = Math.hypot(b.cx - a.cx, b.cy - a.cy); if (dd < bd) { bd = dd; best = b; } }
      info('  A(' + a.cx + ',' + a.cy + ',n=' + a.n + ') -> nearest B d=' + bd.toFixed(1) + (best ? ' at (' + best.cx + ',' + best.cy + ',n=' + best.n + ')' : ' NONE') + (bd > 8 ? ' MOVED' : ' static'));
    }
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    summary('d051-diag');
  } finally { await browser.close(); }
  async function st0(page) {
    return ev(page, () => {
      const H = window.__HSS, g = H.G, cv = document.getElementById('game');
      return { mode: g.mode, W: cv.width, H: cv.height, t: g.time, season: H.seasonKey() };
    });
  }
})();
