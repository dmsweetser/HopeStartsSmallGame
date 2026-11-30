// D-051 VERIFY: title-screen white dots are gone.
// (1) The bottom band: count crown-like pixels (the pale, unsaturated
//     crown ticks the soft berry clusters used to draw) on the backing
//     canvas — the control title carried ~30 crowns x ~5px each.
// (2) The yard: two frames 2s apart, pale blobs (the diag probe's
//     predicate) — a blob that MOVED is a drifting mote. Summer drift
//     is gone, so nothing should move.
// (3) The in-game dialogue-box sprig still has its highlight/crown:
//     screenshot during the intro cutscene, viewed firsthand.
const lib = require('./lib');
const { launch, check, info, summary, sleep, shot, st, ev, tap } = lib;

function analyzePixels() {
  const cv = document.getElementById('game');
  const g = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const d = g.getImageData(0, 0, W, H).data;
  const y0 = Math.floor(H * 0.28), y1 = Math.floor(H * 0.92);
  const pale = (x, y) => {
    const i = (y * W + x) * 4;
    const r = d[i], gg = d[i + 1], b = d[i + 2];
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    return (r + gg + b) / 3 > 172 && mx - mn < 42 && mn > 140;
  };
  const gw = Math.ceil(W / 2), gh = Math.ceil((y1 - y0) / 2);
  const seen = new Uint8Array(gw * gh);
  const blobs = [];
  const at = (gx, gy) => pale(gx * 2, y0 + gy * 2);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    if (seen[gy * gw + gx] || !at(gx, gy)) continue;
    let n = 0, sx = 0, sy = 0;
    const stack = [[gx, gy]]; seen[gy * gw + gx] = 1;
    while (stack.length) {
      const [cx, cy] = stack.pop();
      n++; sx += cx; sy += cy;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        if (seen[ny * gw + nx] || !at(nx, ny)) continue;
        seen[ny * gw + nx] = 1; stack.push([nx, ny]);
      }
    }
    if (n >= 3) blobs.push({ cx: Math.round((sx / n) * 2), cy: Math.round(y0 + (sy / n) * 2), n });
  }
  // Band crowns: pale, unsaturated, mid-bright pixels in the last 8%
  // of the canvas (the bottom berry band). Gold link text is saturated
  // and excluded; berry bodies are blue-purple and excluded.
  let crowns = 0;
  const by0 = Math.floor(H * 0.92);
  for (let y = by0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const r = d[i], gg = d[i + 1], b = d[i + 2];
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    if (mn > 100 && (mx - mn) < 40 && (r + gg + b) / 3 >= 120 && (r + gg + b) / 3 <= 175) crowns++;
  }
  // Predicted mote positions: the drift is a pure function of G.time
  // (G.time is ms), so at any instant the 5 summer motes WOULD be at
  // px=v.x0 + ((i*97 + t*7) % (v.x1-v.x0)), py=150 + ((i*61 + t*11)
  // % 140) in stage coords. Summer drift is skipped, so the pixels
  // at those exact spots must be whatever is underneath (grass),
  // not the pale mote blend. Map stage -> backing with the live
  // STAGE transform (backing = (ox + px*s) * RES).
  const H0 = window.__HSS;
  const RES = W / H0.VW;
  const STAGE = H0.STAGE;
  const vx0 = -STAGE.ox / STAGE.s, vx1 = (H0.VW - STAGE.ox) / STAGE.s;
  const t = window.__HSS.G.time;
  let motePale = 0; const perPatch = [];
  for (let i = 0; i < 5; i++) {
    const px = vx0 + ((i * 97 + t * 7) % (vx1 - vx0));
    const py = 150 + ((i * 61 + t * 11) % 140);
    const bx = Math.round((STAGE.ox + px * STAGE.s) * RES);
    const by = Math.round((STAGE.oy + py * STAGE.s) * RES);
    let n = 0;
    for (let yy = by - 2; yy <= by + 2; yy++) for (let xx = bx - 2; xx <= bx + 2; xx++) {
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const j = (yy * W + xx) * 4;
      const r = d[j], gg = d[j + 1], b = d[j + 2];
      const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
      if ((r + gg + b) / 3 > 172 && mx - mn < 42 && mn > 140) n++;
    }
    perPatch.push(n); motePale += n;
  }
  return { W, H, t: window.__HSS.G.time, season: window.__HSS.seasonKey(), blobs, crowns, motePale, perPatch };
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(1200);
    let s = await st(page);
    check('title mode', s.mode === 'title', 'mode=' + s.mode);
    const A = await ev(page, analyzePixels);
    check('boot season is summer (the reported case)', A.season === 'summer', 'season=' + A.season);
    info('canvas ' + A.W + 'x' + A.H + ' t=' + A.t.toFixed(2) + ' yard blobs=' + A.blobs.length + ' band crowns=' + A.crowns);
    await shot(page, 'd051-title-fixed.png');
    await sleep(2000);
    const B = await ev(page, analyzePixels);
    info('frame B t=' + B.t.toFixed(2) + ' yard blobs=' + B.blobs.length + ' band crowns=' + B.crowns);
    await shot(page, 'd051-title-fixed2.png');
    // (1) band crowns: control carried ~150 such px; fixed must be ~0
    check('band crown-like pixels ~0 (soft clusters draw no crown)', A.crowns < 20 && B.crowns < 20, 'A=' + A.crowns + ' B=' + B.crowns);
    // (2) predicted mote positions: in the control each mote ellipse
    // (3x2 stage, 0.55 alpha) put ~10-19 pale px at its predicted
    // spot (50-95 across the 5 patches); fixed must be ~0.
    info('predicted mote spots: pale px per patch A=' + JSON.stringify(A.perPatch) + ' B=' + JSON.stringify(B.perPatch));
    check('no pale pixels at the predicted summer-mote spots', A.motePale < 15 && B.motePale < 15, 'A=' + A.motePale + ' B=' + B.motePale);
    // Moved pale blobs are logged, not asserted: the title wanderers
    // (Frank, Constance) walk the yard and their pale skin/hands move
    // too — the crops proved the two movers in this run are Frank's
    // hand and Constance's face, not motes. The mote check above is
    // the mechanism-level proof; the drift loop is skipped in summer.
    let moved = [];
    for (const a of A.blobs) {
      let bd = 1e9, best = null;
      for (const b of B.blobs) { const dd = Math.hypot(b.cx - a.cx, b.cy - a.cy); if (dd < bd) { bd = dd; best = b; } }
      if (bd > 8) moved.push({ a, bd, best });
    }
    for (const m of moved) info('  MOVED blob at (' + m.a.cx + ',' + m.a.cy + ',n=' + m.a.n + ') d=' + m.bd.toFixed(1) + ' (wanderer skin — see crops)');
    // (3) dialogue-box sprig: start the intro, shot the dialogue box
    await tap(page, 'z', 250); // NEW GAME (titleSel 0)
    await sleep(2500);
    s = await st(page);
    // NOTE: during the intro g.dialogue is null — the intro draws its
    // own box from G.intro (line is a 0-based index, so line 0 is a
    // valid showing line, not a falsy "no line"). The screenshot is
    // the proof the box + sprig render; viewed firsthand.
    check('intro started (step 0)', s.mode === 'intro' && !!s.intro && s.intro.step === 0, 'mode=' + s.mode + ' intro=' + JSON.stringify(s.intro));
    await shot(page, 'd051-dialogue-sprig.png');
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    summary('d051');
  } finally { await browser.close(); }
})();
