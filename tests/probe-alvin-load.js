// probe-alvin-load.js — Alvin must start WITH the player on Continue.
// Bug (Daniel, Dec 4, 2026): "When you load a game, Alvin isn't there
// with the cart. He shows up eventually but he doesn't start with you."
// Root cause (code): saveGame never stores G.ax/G.ay; newGame, the run
// start, and the battle-loss wake all re-seat Alvin with
// `G.ax = G.px - 54; G.ay = G.py`, but loadGame restored px/py and
// cleared the trail WITHOUT re-seating him — so on a fresh page he
// kept the G-literal default (0, 0) and updateAlvin walked him in
// from the top-left corner of the world.
// A) journey far from home: save, reload, Continue — on the FIRST
//    frame in play, Alvin is within 1.5 tiles of the player, and he
//    settles/stays there (follow behaviour unchanged).
// B) edge case: player saved where px-54 is inside something solid —
//    the load must seat Alvin on a standable tile beside the player
//    (his usual rest spot is exempt: Alvin has no collision of his
//    own and settles there by design, as after any walk).
// First-frame positions are captured with a rAF recorder armed on the
// title screen, so the seat is measured before follow movement blurs
// it (one frame of follow is <= ~7px at 405px/s).
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, shot, newGameViaUI, ev, clearDialogue, tap, saveRaw } = lib;

const TILE = 48;
async function alvinState(page) {
  return ev(page, () => {
    const H = window.__HSS, g = H.G;
    return {
      mode: g.mode, px: g.px, py: g.py, ax: g.ax, ay: g.ay,
      dist: Math.hypot(g.ax - g.px, g.ay - g.py),
      alvinSolid: H.boxSolid(g.ax, g.ay),
      hasSave: g.hasSave, slot: g.slot, choice: !!g.choice,
    };
  });
}
async function armFirstFrameRecorder(page) {
  await ev(page, () => {
    window.__alvinFirst = null;
    const rec = () => {
      const H = window.__HSS, g = H.G;
      if (g.mode === 'play') {
        window.__alvinFirst = {
          px: g.px, py: g.py, ax: g.ax, ay: g.ay,
          dist: Math.hypot(g.ax - g.px, g.ay - g.py),
          alvinSolid: H.boxSolid(g.ax, g.ay),
        };
        return;
      }
      requestAnimationFrame(rec);
    };
    requestAnimationFrame(rec);
  });
}
async function continueViaUI(page) {
  await armFirstFrameRecorder(page);
  for (let attempt = 0; attempt < 2; attempt++) {
    for (let i = 0; i < 8; i++) {
      const s = await st(page);
      if (s.titleSel === 1) break;
      await tap(page, 'ArrowDown', 150);
    }
    await tap(page, 'z', 200);
    const s = await st(page);
    if (s.mode === 'play') break;
    if (s.choice) { await tap(page, 'Escape', 200); } // backed into the overwrite confirm — back out and retry
  }
  await sleep(120);
  return ev(page, () => window.__alvinFirst);
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(500);
    await newGameViaUI(page, 0);
    await clearDialogue(page);
    let a = await alvinState(page);
    info('new game: player=(' + a.px + ',' + a.py + ') alvin=(' + a.ax + ',' + a.ay + ') dist=' + a.dist.toFixed(1));
    check('baseline: new game starts with Alvin beside the player (<=1.5 tiles)', a.dist <= 1.5 * TILE, 'dist=' + a.dist);

    // ---- A) travel far from home, save, reload, Continue ----
    const far = await ev(page, () => {
      const H = window.__HSS, g = H.G;
      for (let r = 0; r < 60; r++) {
        for (let ty = 235 - r; ty <= 235 + r; ty++) for (let tx = 450 - r; tx <= 450 + r; tx++) {
          if (Math.max(Math.abs(tx - 450), Math.abs(ty - 235)) !== r) continue;
          const x = tx * 48 + 24, y = ty * 48 + 47;
          if (!H.boxSolid(x, y)) return { tx, ty, x, y, startTiles: Math.hypot(tx - g.startTile.x, ty - g.startTile.y) };
        }
      }
      return null;
    });
    check('A: found a far standable tile', !!far, JSON.stringify(far));
    info('A: far tile ' + JSON.stringify(far));
    await ev(page, ([x, y]) => {
      const g = window.__HSS.G;
      g.px = x; g.py = y; g.restX = x; g.restY = y; g.trail = [];
      g.ax = g.px - 54; g.ay = g.py; // as if he had followed you there
      window.__HSS.saveGame(true);
    }, [far.x, far.y]);
    const raw = await saveRaw(page, 1);
    const saved = raw ? JSON.parse(raw) : null;
    check('A: save holds the far position', !!saved && saved.px === far.x && saved.py === far.y, saved && ('px=' + saved.px + ' py=' + saved.py));
    check('A: save format stores no Alvin position (by design)', !!saved && !('ax' in saved) && !('ay' in saved));

    await page.reload();
    await page.waitForFunction(() => window.__HSS && window.__HSS.G.worldReady, null, { timeout: 30000 });
    await sleep(400);
    a = await alvinState(page);
    info('A: after reload, before Continue: mode=' + a.mode + ' alvin=(' + a.ax + ',' + a.ay + ')');
    check('A: fresh page has Alvin at the (0,0) default before load', a.mode === 'title' && a.ax === 0 && a.ay === 0, 'ax=' + a.ax + ' ay=' + a.ay);
    const firstA = await continueViaUI(page);
    info('A: first frame in play: ' + JSON.stringify(firstA));
    check('A: Continue enters play (first frame captured)', !!firstA);
    if (firstA) {
      check('A: Alvin starts WITH the player on load (<=1.5 tiles, first frame)', firstA.dist <= 1.5 * TILE, 'dist=' + firstA.dist);
      check('A: Alvin is not stranded at (0,0)', !(firstA.ax === 0 && firstA.ay === 0));
      check('A: Alvin stands on a free tile', !firstA.alvinSolid);
    }
    await shot(page, 'alvin-load-continue.png');
    await sleep(1500);
    a = await alvinState(page);
    check('A: Alvin stays with the player while idle (follow/rest unchanged)', a.mode === 'play' && a.dist <= 1.5 * TILE, 'dist=' + a.dist);

    // ---- B) edge case: the spot beside the player is solid ----
    const edge = await ev(page, () => {
      const H = window.__HSS;
      for (let ty = 100; ty <= 360; ty++) for (let tx = 150; tx <= 810; tx++) {
        const x = tx * 48 + 24, y = ty * 48 + 47;
        if (!H.boxSolid(x, y) && H.boxSolid(x - 54, y)) return { tx, ty, x, y };
      }
      return null;
    });
    check('B: found a tile whose west spot (px-54) is solid', !!edge, JSON.stringify(edge));
    info('B: edge tile ' + JSON.stringify(edge));
    if (edge) {
      await ev(page, ([x, y]) => {
        const g = window.__HSS.G;
        g.px = x; g.py = y; g.restX = x; g.restY = y; g.trail = [];
        window.__HSS.saveGame(true);
      }, [edge.x, edge.y]);
      await page.reload();
      await page.waitForFunction(() => window.__HSS && window.__HSS.G.worldReady, null, { timeout: 30000 });
      await sleep(400);
      const firstB = await continueViaUI(page);
      info('B: first frame in play: ' + JSON.stringify(firstB));
      check('B: Continue enters play (first frame captured)', !!firstB);
      if (firstB) {
        check('B: load seat is a standable tile (not inside the solid)', !firstB.alvinSolid, 'alvin=(' + firstB.ax + ',' + firstB.ay + ')');
        check('B: load seat is beside the player (<=3 tiles)', firstB.dist <= 3 * TILE, 'dist=' + firstB.dist);
      }
      await sleep(1500);
      a = await alvinState(page);
      check('B: Alvin settles with the player (rest behaviour unchanged)', a.mode === 'play' && a.dist <= 1.5 * TILE, 'dist=' + a.dist);
    }
    check('no page errors', errors.length === 0, errors.join(' | '));
  } catch (e) {
    check('probe completed without exception', false, e.message);
    console.log(e.stack);
  } finally {
    summary('alvin-load');
    await browser.close();
  }
})();
