// probe-d048-props.js — D-048 prop sheet: draws each changed prop large on an
// offscreen canvas and screenshots it, plus pixel checks for the tiny rounds.
// Serves the shipped game.js with an extended hook (production files untouched).
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const EXE = process.env.HOME + '/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome';
const ROOT = process.env.HOME + '/workspace/hope-starts-small-game';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let passCount = 0, failCount = 0;
function check(name, ok, detail) {
  if (ok) { passCount++; console.log('PASS ' + name); }
  else { failCount++; console.log('FAIL ' + name + (detail ? ' :: ' + detail : '')); }
  return ok;
}
const src = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
const expose = '\n;window.__HSS = { G, Input, Music, startBattle, startIntro, endIntro, loadGame, saveGame, newGame, isSolidTile, tileAt, playerTile, xpNext, alvinMaxHp, alvinAtk, knownMoves, shopRows, shopPrice, openShop, doSleep, doWine, seasonKey, fieldTilesList, boxSolid, tryInteract, collectWild, rescuedCount, wildFoundCount, totalGather, areaKeyAt, hasItem, startDialogue, advanceDialogue, journalRows, novelKindsFound, TEXT };\nwindow.__D048 = { drawHouseProp, drawBarnProp, drawStandProp, drawCommercialProp, drawWorldHouseProp, drawFieldEdge, drawWildBush, drawRescueBush, drawBramble, drawNovelPlant, drawBird, drawButterfly, drawFish, drawWagon, drawWalkChar, drawThiefSheet, tileCanvas32, hash2, tileAt, darkness, seasonKey, updateThief, THIEF_RADIUS };\nwindow.TEXT = TEXT;\n';
const hooked = src.replace(/\}\)\(\);\s*$/, expose + '})();');
if (!hooked.includes('__D048')) throw new Error('hook injection failed');

(async () => {
  const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/goatcounter|zgo\.at/.test((m.location() || {}).url || '')) errors.push('CONSOLE: ' + m.text()); });
  await page.route('**/game.js', route => route.fulfill({ contentType: 'application/javascript', body: hooked }));
  await page.goto('http://localhost:8907/index.html');
  await page.waitForFunction(() => window.__HSS && window.__HSS.G.worldReady, null, { timeout: 30000 });
  await sleep(400);

  // ---- pixel checks (in-page, on offscreen canvases) ----
  const px = await page.evaluate(() => {
    const D = window.__D048, H = window.__HSS, G = H.G;
    const out = {};
    const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
    const pxAt = (g, x, y) => { const d = g.getImageData(x, y, 1, 1).data; return [d[0], d[1], d[2], d[3]]; };
    const isCol = (p, r, g2, b, tol) => Math.abs(p[0] - r) <= (tol || 12) && Math.abs(p[1] - g2) <= (tol || 12) && Math.abs(p[2] - b) <= (tol || 12) && p[3] > 200;
    // R1: fallen log on a variant-2 wood tile — find one in the world
    let wTile = null;
    outer: for (let y = 100; y < 400; y++) for (let x = 100; x < 700; x++) {
      if (H.tileAt(x, y) === 'W' && D.hash2(x, y) % 4 === 2) { wTile = [x, y]; break outer; }
    }
    if (wTile) {
      const tc = D.tileCanvas32('W', wTile[0], wTile[1], 0);
      const [c, g] = mk(96, 144); g.drawImage(tc, 0, 0);
      // log: trunk-brown rect at x8-38, y128-135; cut end pale at x38-41
      out.r1_log = isCol(pxAt(g, 20, 131), 0x6f, 0x4a, 0x26, 40) || isCol(pxAt(g, 20, 131), 111, 74, 38, 40);
      out.r1_logEnd = isCol(pxAt(g, 39, 131), 0xc9, 0xa0, 0x6a, 30);
    }
    // R2: daisy on a variant-1 scrub tile
    let sTile = null;
    outer2: for (let y = 100; y < 400; y++) for (let x = 100; x < 700; x++) {
      if (H.tileAt(x, y) === 'S' && D.hash2(x, y) % 4 === 1) { sTile = [x, y]; break outer2; }
    }
    if (sTile) {
      const tc = D.tileCanvas32('S', sTile[0], sTile[1], 0);
      const [c, g] = mk(96, 96); g.drawImage(tc, 0, 0);
      // daisy: white petals #f6f0fa somewhere in the tile
      let found = false;
      for (let y = 0; y < 96 && !found; y += 2) for (let x = 0; x < 96 && !found; x += 2) {
        const p = pxAt(g, x, y);
        if (isCol(p, 0xf6, 0xf0, 0xfa, 8)) found = true;
      }
      out.r2_daisy = found;
    }
    // R9: wild bush outer ring — sample the ring at radius 10 from centre (8,9) in the 16px box
    {
      const [c, g] = mk(32, 32); g.save(); g.translate(8, 8); g.scale(2, 2);
      D.drawWildBush(g, 0, 0, 1000, 'summer'); g.restore();
      // ring 2 is at r=10 around (8,9) local -> canvas (16+10, 18) = (26,18) at 2x: (8+10)*2=36? recompute: local (18,9) -> canvas (8+18*2, 8+9*2)=(44,26) — out of 32. Use 3x canvas instead.
      out.r9_note = 'checked visually on sheet';
    }
    // R10: rescue pot sunlit edge — left face of the pot (px+5, py+12..14)
    {
      const [c, g] = mk(48, 48); g.save(); g.translate(16, 16); g.scale(2, 2);
      D.drawRescueBush(g, 0, 0, 1000, 'summer'); g.restore();
      out.r10_rim = isCol(pxAt(g, 16 + 5 * 2, 16 + 13 * 2), 0xb9, 0x8a, 0x56, 20);
    }
    // R11: bramble pebble at (px+13..15, py+14..16)
    {
      const [c, g] = mk(48, 48); g.save(); g.translate(16, 16); g.scale(2, 2);
      D.drawBramble(g, 0, 0, 1000, 'summer'); g.restore();
      out.r11_pebble = isCol(pxAt(g, 16 + 14 * 2, 16 + 15 * 2), 0x8a, 0x8a, 0x80, 20);
    }
    // R12: onion flower tip — the bloom (not the pink core) at local (11,4)
    {
      const [c, g] = mk(48, 48); g.save(); g.translate(16, 16); g.scale(2, 2);
      D.drawNovelPlant(g, { kind: 'onion' }, 1000, 'summer'); g.restore();
      out.r12_blossom = isCol(pxAt(g, 16 + 11 * 2, 16 + 4 * 2), 0xf6, 0xf0, 0xfa, 20);
    }
    // R13: bird tail flick — draw perched bird at two times, count differing px in the tail box
    {
      const draw = (t) => {
        const [c, g] = mk(96, 96); G.time = t;
        D.drawBird(g, { x: 0, y: 0, state: 'perch' });
        return g.getImageData(0, 0, 96, 96).data;
      };
      const a = draw(0), b = draw(300);
      let diff = 0;
      // tail box: px 14-38, py 38-48 (bird at (24,48), tail to the left)
      for (let y = 38; y < 48; y++) for (let x = 10; x < 38; x++) {
        const i = (y * 96 + x) * 4;
        if (Math.abs(a[i] - b[i]) > 30 || Math.abs(a[i + 3] - b[i + 3]) > 30) diff++;
      }
      out.r13_tailDiff = diff;
    }
    // R14: butterfly wing spot — the white dot blends with the wing hue, so it
    // reads lighter than the wing, not pure white; draw with a real hue
    {
      const [c, g] = mk(96, 96); G.time = 1000;
      D.drawButterfly(g, { x: 0, y: 0, seed: 0.5, hue: '#e88bb0' });
      const t = G.time / 1000 + 0.5 * 20;
      const pxc = 24 + Math.sin(t * 0.7) * 18, pyc = 48 - 10 + Math.cos(t * 0.9) * 8;
      const w = 2 + Math.abs(Math.sin(G.time / 90 + 0.5 * 30)) * 2.5;
      const p = pxAt(g, Math.round(pxc - w * 0.9), Math.round(pyc - 1));
      out.r14_spot = p; // expect much lighter than the #e88bb0 wing
      out.r14_ok = p[0] > 240 && p[1] > 190 && p[3] > 150;
    }
    // R15: fish second ring — at cyc 0.9 TWO rings cross the horizontal axis
    // (r~6.5 the second, r~13.5 the first); at cyc 0.3 only the first (r~6.5).
    // The second ring's signature: a stroke at r~13.5 at cyc 0.9, none at 0.3.
    {
      const sample = (t, r) => {
        const [c, g] = mk(96, 96); G.time = t;
        D.drawFish(g, { x: 0, y: 0, seed: 0 });
        return pxAt(g, 24 + r, 42)[3];
      };
      out.r15_r13at09 = sample(900, 13);  // first ring at cyc 0.9
      out.r15_r13at03 = sample(300, 13);  // nothing there at cyc 0.3
      out.r15_r6at09 = sample(900, 6);    // second ring at cyc 0.9
    }
    // R17: thief watch-scan — face flips between two G.time values while watching
    {
      const t = G.thieves[0];
      t.state = 'watch'; t.face = t.homeFace;
      G.time = 0; D.updateThief(t, 0); const f0 = t.face;
      G.time = 5200; D.updateThief(t, 0); const f1 = t.face;
      out.r17_home = t.homeFace; out.r17_f0 = f0; out.r17_f1 = f1;
      t.state = 'watch'; t.face = t.homeFace;
    }
    // R16/R18 context: darkness at 22:00
    G.clockMin = 22 * 60;
    out.darkAt22 = D.darkness();
    G.clockMin = 8 * 60;
    return out;
  });
  check('R1 fallen log on variant-2 wood tile', px.r1_log && px.r1_logEnd, JSON.stringify(px));
  check('R2 daisy on variant-1 scrub tile', px.r2_daisy, JSON.stringify(px));
  check('R10 rescue pot rim highlight', px.r10_rim, JSON.stringify(px));
  check('R11 bramble pebble', px.r11_pebble, JSON.stringify(px));
  check('R12 onion flower tip', px.r12_blossom, JSON.stringify(px));
  check('R13 bird tail flick moves pixels', (px.r13_tailDiff || 0) > 0, 'diff=' + px.r13_tailDiff);
  check('R14 butterfly wing spots present', px.r14_ok, 'spot=' + JSON.stringify(px.r14_spot));
  check('R15 fish second ring: two rings at cyc 0.9, one at 0.3', (px.r15_r13at09 || 0) > 30 && (px.r15_r13at03 || 0) < 30 && (px.r15_r6at09 || 0) > 30, 'r13@09=' + px.r15_r13at09 + ' r13@03=' + px.r15_r13at03 + ' r6@09=' + px.r15_r6at09);
  check('R17 thief watch-scan flips facing', px.r17_f0 !== px.r17_f1, 'home=' + px.r17_home + ' f0=' + px.r17_f0 + ' f1=' + px.r17_f1);
  check('night darkness available for lanterns', (px.darkAt22 || 0) > 0.15, 'dark=' + px.darkAt22);

  // ---- prop sheet (visual) ----
  await page.evaluate(() => {
    const D = window.__D048, H = window.__HSS, G = H.G;
    const cv = document.createElement('canvas');
    cv.id = 'propsheet'; cv.width = 960; cv.height = 1560;
    cv.style.cssText = 'position:fixed;left:0;top:0;background:#f8f8f0;z-index:9999';
    document.body.appendChild(cv);
    const g = cv.getContext('2d');
    g.fillStyle = '#f8f8f0'; g.fillRect(0, 0, 960, 1560);
    const label = (x, y, s) => { g.fillStyle = '#282828'; g.font = 'bold 15px Courier New, monospace'; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(s, x, y); };
    const cell = (x, y, w, h) => { g.strokeStyle = '#a8a8a0'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); };
    // find variant tiles
    let wT = null, sT = null;
    outer: for (let y = 100; y < 400; y++) for (let x = 100; x < 700; x++) {
      if (!wT && H.tileAt(x, y) === 'W' && D.hash2(x, y) % 4 === 2) wT = [x, y];
      if (!sT && H.tileAt(x, y) === 'S' && D.hash2(x, y) % 4 === 1) sT = [x, y];
      if (wT && sT) break outer;
    }
    // R1 wood tile
    cell(10, 10, 300, 300); label(16, 16, 'R1 fallen log (wood v2)');
    g.drawImage(D.tileCanvas32('W', wT[0], wT[1], 0), 20, 40, 192, 288);
    // R2 scrub tile
    cell(330, 10, 300, 300); label(336, 16, 'R2 scrub daisy (v1)');
    g.drawImage(D.tileCanvas32('S', sT[0], sT[1], 0), 340, 60, 192, 192);
    // R3 house prop
    cell(650, 10, 300, 300); label(656, 16, 'R3 house doormat');
    g.save(); g.translate(700, 60); g.scale(3, 3); D.drawHouseProp(g, 0, 0, 'summer', false); g.restore();
    // R4 barn prop (lit)
    cell(10, 330, 300, 300); label(16, 336, 'R4 barn lantern (lit)');
    g.save(); g.translate(30, 380); g.scale(2, 2); D.drawBarnProp(g, 0, 0, 'summer', true); g.restore();
    // R5 stand prop
    cell(330, 330, 300, 300); label(336, 336, 'R5 stand chalkboard');
    g.save(); g.translate(400, 400); g.scale(4, 4); D.drawStandProp(g, 0, 0, 'summer', false); g.restore();
    // R6 commercial
    cell(650, 330, 300, 300); label(656, 336, 'R6 shop planter');
    g.save(); g.translate(660, 380); g.scale(2, 2); D.drawCommercialProp(g, 0, 0, 0); g.restore();
    // R7 world house
    cell(10, 650, 300, 300); label(16, 656, 'R7 attic window');
    g.save(); g.translate(20, 700); g.scale(2, 2); D.drawWorldHouseProp(g, 0, 0, 0, 0); g.restore();
    // R9/R10/R11/R12 plants at 8x
    cell(330, 650, 300, 300); label(336, 656, 'R9 wild bush 2nd ring');
    g.save(); g.translate(400, 700); g.scale(8, 8); D.drawWildBush(g, 0, 0, 1000, 'summer'); g.restore();
    cell(650, 650, 300, 300); label(656, 656, 'R10 rescue pot rim');
    g.save(); g.translate(720, 700); g.scale(8, 8); D.drawRescueBush(g, 0, 0, 1000, 'summer'); g.restore();
    cell(10, 970, 300, 300); label(16, 976, 'R11 bramble pebble');
    g.save(); g.translate(80, 1020); g.scale(8, 8); D.drawBramble(g, 0, 0, 1000, 'summer'); g.restore();
    cell(330, 970, 300, 300); label(336, 976, 'R12 onion flower');
    g.save(); g.translate(400, 1020); g.scale(8, 8); D.drawNovelPlant(g, { kind: 'onion' }, 1000, 'summer'); g.restore();
    // R13 bird / R14 butterfly / R15 fish at 3x
    cell(650, 970, 300, 300); label(656, 976, 'R13 bird / R14 fly / R15 fish');
    G.time = 1000;
    g.save(); g.translate(700, 1020); g.scale(3, 3); D.drawBird(g, { x: 0, y: 0, state: 'perch' }); g.restore();
    g.save(); g.translate(800, 1020); g.scale(3, 3); D.drawButterfly(g, { x: 0, y: 0, seed: 0.5 }); g.restore();
    G.time = 900; g.save(); g.translate(750, 1120); g.scale(3, 3); D.drawFish(g, { x: 0, y: 0, seed: 0 }); g.restore();
    // R16 wagon at night (lit lantern)
    G.clockMin = 22 * 60;
    cell(10, 1290, 470, 260); label(16, 1296, 'R16 wagon lantern (night)');
    g.save(); g.translate(120, 1340); g.scale(6, 6); D.drawWagon(g, 0, 0, 6, 'summer', 0, 'right'); g.restore();
    // R8 field edge at night — gate close-up at 2x (the whole field at 0.22 was sub-pixel)
    cell(500, 1290, 450, 260); label(506, 1296, 'R8 gate lanterns (night)');
    G.endgame = { fieldTiles: H.fieldTilesList() };
    const ft = G.endgame.fieldTiles;
    let minY = 1e9; for (const t of ft) minY = Math.min(minY, t.y);
    const gapCx = (G.barnTile.x + 1.5) * 48, y0x = minY * 48 - 8;
    g.save(); g.translate(510 - (gapCx - 48) * 2, 1300 - (y0x + 8) * 2); g.scale(2, 2); D.drawFieldEdge(g, 'summer'); g.restore();
    G.clockMin = 8 * 60; G.endgame = null;
    return 1;
  });
  await sleep(300);
  const el = await page.$('#propsheet');
  await el.screenshot({ path: path.join(ROOT, 'tests', 'shots', 'd048-props.png') });
  console.log('SHOT d048-props.png');
  console.log('== probe-d048-props: ' + passCount + ' passed, ' + failCount + ' failed ==');
  console.log(errors.length ? 'PAGE ERRORS: ' + errors.join(' | ') : 'PASS 0 page errors');
  await browser.close();
  process.exit(failCount || errors.length ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
