// D-049 verify: in a survival run the animal IS the lead on foot —
// no Alvin, no wagon trailing it, and the HUD names the animal
// with the animal's real max HP. Journey mode is unchanged.
// A) journey: Alvin follows the player; HUD reads "Alvin Lv N"
//    with alvinMaxHp(); the wagon rides behind him (render).
// B) run (cow, then moose): Alvin's position is frozen while the
//    animal walks (updateAlvin skipped); HUD reads "Cow Lv N" /
//    "Moose Lv N" with the animal's max HP and never "Alvin Lv";
//    renders show the animal alone on foot.
// C) after the run, loading the journey save restores Alvin + wagon.
// Renders: d049-journey.png, d049-run-cow.png, d049-run-moose.png
// (viewed firsthand).
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, shot, newGameViaUI, ev, clearDialogue, walkTo, tap, saveRaw } = lib;

const KINDS = ["cow", "moose"];
const BASE_HP = { cow: 34, moose: 38 };

// Capture every fillText string drawn for ~ms (HUD + menus draw via
// fillText, so the HUD's "Cow Lv 1" / "Alvin Lv 1" shows up here).
async function hudStrings(page, ms = 700) {
  await page.evaluate(() => {
    window.__hudStrings = window.__hudStrings || [];
    if (!window.__hudHooked) {
      window.__hudHooked = true;
      const orig = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (t) {
        window.__hudStrings.push(String(t));
        return orig.apply(this, arguments);
      };
    }
    window.__hudStrings.length = 0;
  });
  await sleep(ms);
  return page.evaluate(() => window.__hudStrings.slice());
}
async function pos(page) {
  return ev(page, () => {
    const g = window.__HSS.G;
    return { px: g.px, py: g.py, ax: g.ax, ay: g.ay, lead: g.lead, run: g.run ? g.run.animal : null };
  });
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    let s = await st(page);
    check('in play after new game', s.mode === 'play');
    // probe setup: random encounters (and thief detection) are gated
    // on encCooldown — park it high so the walks are not interrupted
    const noEncounters = page => ev(page, () => { window.__HSS.G.encCooldown = 1e9; });
    await noEncounters(page);

    // A) journey: Alvin follows, HUD names Alvin
    const start = await pos(page);
    const target = await ev(page, () => {
      const H = window.__HSS, pt = H.playerTile();
      return { x: pt.x - 6, y: pt.y };
    });
    await walkTo(page, target.x, target.y);
    await sleep(600);
    const moved = await pos(page);
    const playerMoved = Math.hypot(moved.px - start.px, moved.py - start.py);
    const alvinMoved = Math.hypot(moved.ax - start.ax, moved.ay - start.ay);
    check('A: player walked west', playerMoved > 100, 'moved=' + Math.round(playerMoved));
    check('A: Alvin followed the player', alvinMoved > 50, 'alvin moved=' + Math.round(alvinMoved));
    const hudJ = await hudStrings(page);
    check('A: HUD reads "Alvin Lv 1"', hudJ.some(t => /^Alvin Lv \d+$/.test(t)), hudJ.filter(t => /Lv/.test(t)).join(' | '));
    check('A: st().maxHp is Alvin\'s (22 at Lv 1)', s.maxHp === 22, 'maxHp=' + s.maxHp);
    await shot(page, 'd049-journey.png');

    // unlock all six kinds in-page (probe setup; the greeting system
    // itself is verified by probe-d042-verify.js)
    await ev(page, () => {
      const H = window.__HSS, g = H.G;
      const seen = {};
      for (const a of g.animals) {
        seen[a.kind] = (seen[a.kind] || 0) + 1;
        if (seen[a.kind] <= 4) g.greeted[a.id] = true;
      }
      H.saveGame(true);
    });

    // B) per-kind run: no Alvin, no wagon, HUD names the animal
    for (const kind of KINDS) {
      await ev(page, kind => window.__HSS.startRun(kind), kind);
      await clearDialogue(page);
      await sleep(200);
      await noEncounters(page);
      s = await st(page);
      check('B[' + kind + ']: run starts as the animal', s.mode === 'play' && s.lead === kind, 'lead=' + s.lead);
      const r0 = await pos(page);
      const rt = await ev(page, () => {
        const H = window.__HSS, pt = H.playerTile();
        return { x: pt.x - 6, y: pt.y };
      });
      await walkTo(page, rt.x, rt.y);
      await sleep(600);
      const r1 = await pos(page);
      const rMoved = Math.hypot(r1.px - r0.px, r1.py - r0.py);
      const aMoved = Math.hypot(r1.ax - r0.ax, r1.ay - r0.ay);
      check('B[' + kind + ']: animal walked west', rMoved > 100, 'moved=' + Math.round(rMoved));
      check('B[' + kind + ']: Alvin did NOT follow (parked)', aMoved < 1, 'alvin moved=' + aMoved.toFixed(2));
      const hudR = await hudStrings(page);
      const name = kind === 'cow' ? 'Cow' : 'Moose';
      check('B[' + kind + ']: HUD reads "' + name + ' Lv 1"', hudR.some(t => new RegExp('^' + name + ' Lv \\d+$').test(t)), hudR.filter(t => /Lv/.test(t)).join(' | '));
      check('B[' + kind + ']: HUD never says "Alvin Lv"', !hudR.some(t => /^Alvin Lv/.test(t)));
      check('B[' + kind + ']: st().maxHp is the animal\'s (' + BASE_HP[kind] + ')', s.maxHp === BASE_HP[kind], 'maxHp=' + s.maxHp);
      await shot(page, 'd049-run-' + kind + '.png');
      // end the run by quitting to title via the run-loss path's
      // sibling: reload the journey save (a run never wrote it)
      await ev(page, () => { const H = window.__HSS; H.G.run = null; H.G.runWon = false; H.G.mode = 'title'; });
      await sleep(300);
    }

    // C) back in the journey: Alvin + wagon again
    s = await st(page);
    check('C: back on title after the runs', s.mode === 'title');
    await ev(page, () => { const H = window.__HSS; if (H.G.worldReady && H.loadGame()) { H.G.mode = 'play'; } });
    await sleep(400);
    await noEncounters(page);
    s = await st(page);
    check('C: journey save loaded (Frank)', s.mode === 'play' && s.lead === 'frank', 'lead=' + s.lead);
    const c0 = await pos(page);
    const ct = await ev(page, () => {
      const H = window.__HSS, pt = H.playerTile();
      return { x: pt.x - 6, y: pt.y };
    });
    await walkTo(page, ct.x, ct.y);
    await sleep(600);
    const c1 = await pos(page);
    check('C: Alvin follows again in the journey', Math.hypot(c1.ax - c0.ax, c1.ay - c0.ay) > 50, 'alvin moved=' + Math.round(Math.hypot(c1.ax - c0.ax, c1.ay - c0.ay)));
    const hudC = await hudStrings(page);
    check('C: HUD reads "Alvin Lv 1" again', hudC.some(t => /^Alvin Lv \d+$/.test(t)));
  } finally {
    await browser.close();
  }
  summary(errors);
})();
