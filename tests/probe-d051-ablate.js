// D-051 ABLATION (diagnostic): serve the title with one suspect
// disabled at a time (probe-only patched copy; production files
// untouched) and count pale blobs in the yard region. Variants:
// none (control), nomotes (drift loop off), noclusters
// (drawBerryCluster no-op), both. Whichever variant makes the dots
// vanish names the culprit.
const lib = require('./lib');
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const { check, info, summary, sleep, shot } = lib;
const EXE = process.env.HOME + '/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome';
const ROOT = process.env.HOME + '/workspace/hope-starts-small-game';

function patchedSource(variant) {
  let src = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
  if (variant === 'nomotes' || variant === 'both') {
    const a = 'for (let i = 0; i < 5; i++) {\n    const px = v.x0 + ((i * 97 + G.time * drift.pxS)';
    if (!src.includes(a)) throw new Error('drift loop anchor not found');
    src = src.replace(a, 'for (let i = 0; i < 0; i++) {\n    const px = v.x0 + ((i * 97 + G.time * drift.pxS)');
  }
  if (variant === 'noclusters' || variant === 'both') {
    const b = 'function drawBerryCluster(g, cx, cy, s, cols, soft) {';
    if (!src.includes(b)) throw new Error('drawBerryCluster anchor not found');
    src = src.replace(b, 'function drawBerryCluster(g, cx, cy, s, cols, soft) { return;');
  }
  const expose = '\n;window.__HSS = { G, Input, Music, startBattle, startRun, startIntro, endIntro, loadGame, saveGame, newGame, isSolidTile, tileAt, playerTile, xpNext, alvinMaxHp, alvinAtk, animalMaxHp, animalAtk, fighterName, fighterMaxHp, moveName, knownMoves, shopRows, shopPrice, openShop, doSleep, doWine, seasonKey, fieldTilesList, boxSolid, tryInteract, collectWild, rescuedCount, wildFoundCount, totalGather, areaKeyAt, hasItem, startDialogue, advanceDialogue, journalRows, novelKindsFound, slotSummaries, setSlot, TEXT };\nwindow.TEXT = TEXT;\n';
  const out = src.replace(/\}\)\(\);\s*$/, expose + '})();');
  if (!out.includes('__HSS')) throw new Error('hook injection failed');
  return out;
}

function yardBlobs() {
  const cv = document.getElementById('game');
  const g = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const d = g.getImageData(0, 0, W, H).data;
  const y0 = Math.floor(H * 0.28), y1 = Math.floor(H * 0.92);
  const pale = (x, y) => {
    const i = (y * W + x) * 4;
    const r = d[i], gg = d[i + 1], b = d[i + 2];
    return (r + gg + b) / 3 > 172 && Math.max(r, gg, b) - Math.min(r, gg, b) < 42 && Math.min(r, gg, b) > 140;
  };
  let palePx = 0;
  for (let y = y0; y < y1; y += 2) for (let x = 0; x < W; x += 2) if (pale(x, y)) palePx++;
  // blob count (same flood fill as the diag probe, 2px grid)
  const gw = Math.ceil(W / 2), gh = Math.ceil((y1 - y0) / 2);
  const seen = new Uint8Array(gw * gh);
  const at = (gx, gy) => pale(gx * 2, y0 + gy * 2);
  let blobs = 0, small = 0;
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    if (seen[gy * gw + gx] || !at(gx, gy)) continue;
    let n = 0; const stack = [[gx, gy]]; seen[gy * gw + gx] = 1;
    while (stack.length) {
      const [cx, cy] = stack.pop(); n++;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        if (seen[ny * gw + nx] || !at(nx, ny)) continue;
        seen[ny * gw + nx] = 1; stack.push([nx, ny]);
      }
    }
    if (n >= 3) { blobs++; if (n <= 60) small++; }
  }
  return { W, H, palePx, blobs, small };
}

(async () => {
  for (const variant of ['none', 'nomotes', 'noclusters', 'both']) {
    const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });
    try {
      const context = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
      const body = patchedSource(variant);
      await page.route('**/game.js', route => route.fulfill({ contentType: 'application/javascript', body }));
      await page.goto('http://localhost:8907/');
      await page.evaluate(() => { localStorage.clear(); });
      await page.goto('http://localhost:8907/index.html');
      await page.waitForFunction(() => window.__HSS && window.__HSS.G.worldReady, null, { timeout: 30000 });
      await sleep(1200);
      const r = await page.evaluate(yardBlobs);
      info(variant + ': yard palePx=' + r.palePx + ' blobs=' + r.blobs + ' small=' + r.small + ' (canvas ' + r.W + 'x' + r.H + ')');
      await shot(page, 'd051-ablate-' + variant + '.png');
      check(variant + ' 0 page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
    } finally { await browser.close(); }
  }
  summary('d051-ablate');
})();
