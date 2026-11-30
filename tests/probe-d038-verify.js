// D-038 verify: Berry Thieves.
// A) 6 thieves at fixed posts, on '-' route tiles, not solid, all unbeaten on a new game.
// B) walk into thief 2's radius: warning dialogue -> thief battle; overworld + battle renders.
// C) win thief 2's battle: beaten, stays beaten on re-walk; persists across save/load.
// D) lose thief 0's battle: berries -10%, wake at the last rest, thief still at post.
// E) no trigger from across the map (house) and none while the pause menu is open.
// F) old save without a thieves field migrates: all 6 present, unbeaten.
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, teleport, shot, newGameViaUI, ev, battleToMenu, battleMenuPick, fightBattle, tap } = lib;
const TILE = 48;
const THIEVES = [[661, 213], [575, 237], [478, 234], [396, 227], [300, 207], [238, 204]];

async function walkUntil(page, key, ms, pred) {
  await page.keyboard.down(key);
  const t0 = Date.now();
  let out = null;
  try {
    while (Date.now() - t0 < ms) {
      await sleep(120);
      out = await pred();
      if (out) break;
      // a random encounter on the way: run from it and keep walking
      const s = await st(page);
      if (s.battle && s.battle.foe !== 'thief') {
        await page.keyboard.up(key);
        await battleToMenu(page, 8000);
        await battleMenuPick(page, 4);
        await battleToMenu(page, 8000);
        await page.keyboard.down(key);
      }
    }
  } finally {
    await page.keyboard.up(key);
  }
  return out;
}

async function advanceDialogue(page, timeout = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const s = await st(page);
    if (!s.dialogue) return true;
    await tap(page, 'z', 150);
    await sleep(120);
  }
  return false;
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    let s = await st(page);
    check('in play after new game', s.mode === 'play');

    // A) posts
    const posts = await ev(page, () => {
      const H = window.__HSS, g = H.G;
      return (g.thieves || []).map(t => ({
        x: t.x, y: t.y, beaten: t.beaten,
        tile: H.tileAt(t.x, t.y), solid: H.isSolidTile(t.x, t.y),
      }));
    });
    info('thief posts: ' + JSON.stringify(posts.map(p => [p.x, p.y, p.tile, p.solid, p.beaten])));
    check('A: 6 thieves', posts.length === 6);
    check('A: all on route path tiles', posts.every(p => p.tile === '-'));
    check('A: none solid', posts.every(p => !p.solid));
    check('A: all unbeaten on a new game', posts.every(p => !p.beaten));

    // B) walk into thief 2's radius (478,234) from the east
    // (482 is 4 tiles off: on screen, outside the 3-tile radius)
    await teleport(page, 482, 234);
    await sleep(400);
    await shot(page, 'd038-thief-post.png');
    const warned = await walkUntil(page, 'ArrowLeft', 6000, async () => {
      const stt = await st(page);
      return stt.dialogue ? 'dialogue' : (stt.battle ? 'battle' : null);
    });
    check('B: warning dialogue on entering the radius', warned === 'dialogue');
    const spotLines = await ev(page, () => (window.__HSS.G.dialogue || {}).lines || []);
    info('spot lines: ' + JSON.stringify(spotLines));
    check('B: warning names the Berry Thief', spotLines.join(' ').indexOf('Berry Thief') >= 0);
    await advanceDialogue(page);
    await sleep(900); // encounter flash
    s = await st(page);
    check('B: thief battle starts', !!s.battle && s.battle.foe === 'thief');
    await shot(page, 'd038-thief-battle.png');
    info('thief battle: foeLv=' + (s.battle && s.battle.foeLv) + ' foeHp=' + (s.battle && s.battle.foeHp) + ' foeAtk=' + (s.battle && s.battle.foeAtk));

    // C) win thief 2: Lv6 + full HP, bark it down
    await ev(page, () => { const H = window.__HSS, g = H.G; g.lv = 6; g.hp = H.alvinMaxHp(); return 1; });
    const win = await fightBattle(page, async (stt) => {
      if (stt.hp <= 10 && (stt.bag.blueberries || 0) > 0) return { bag: 0 };
      return { move: 0 };
    });
    info('C win result: ' + win.result);
    check('C: thief battle ended', win.result === 'ended');
    await advanceDialogue(page); // XP messages, then the beaten line
    const beaten = await ev(page, () => window.__HSS.G.thieves[2].beaten);
    check('C: thief 2 beaten', beaten === true);
    // re-walk into the radius: no trigger
    await teleport(page, 483, 234);
    await sleep(300);
    await walkUntil(page, 'ArrowLeft', 3000, async () => {
      const stt = await st(page);
      return stt.dialogue ? 'dialogue' : (stt.battle ? 'battle' : null);
    });
    s = await st(page);
    check('C: beaten thief does not re-trigger', !s.dialogue && !s.battle);
    // save/load round-trip keeps it beaten
    await ev(page, () => { window.__HSS.saveGame(true); return window.__HSS.loadGame(); });
    const beatenAfterLoad = await ev(page, () => window.__HSS.G.thieves[2].beaten);
    check('C: beaten persists across save/load', beatenAfterLoad === true);

    // D) lose thief 0's battle: 100 berries, 1 HP
    // (reset encCooldown first: check C's win leaves an 8s
    // post-battle grace that would otherwise let the player walk
    // straight past the post — the gate working as designed)
    await ev(page, () => { const H = window.__HSS, g = H.G; g.berries = 100; g.hp = 1; g.encCooldown = 0; return 1; });
    await teleport(page, 666, 213);
    await sleep(300);
    await walkUntil(page, 'ArrowLeft', 6000, async () => {
      const stt = await st(page);
      return stt.dialogue ? 'dialogue' : (stt.battle ? 'battle' : null);
    });
    await advanceDialogue(page);
    await sleep(900);
    s = await st(page);
    check('D: thief 0 battle starts', !!s.battle && s.battle.foe === 'thief');
    const restBefore = await ev(page, () => ({ x: window.__HSS.G.restX, y: window.__HSS.G.restY }));
    const loss = await fightBattle(page, async () => ({ move: 0 }));
    info('D loss result: ' + loss.result);
    check('D: thief battle ended', loss.result === 'ended');
    await advanceDialogue(page, 12000); // flag + robbed + wake lines
    s = await st(page);
    check('D: berries cut by 10% (100 -> 90)', s.berries === 90, 'berries=' + s.berries);
    const px = s.px, py = s.py;
    const atRest = Math.hypot(px - restBefore.x, py - restBefore.y) < 60;
    check('D: woke at the last rest', atRest, 'px=' + Math.round(px) + ' py=' + Math.round(py) + ' rest=' + Math.round(restBefore.x) + ',' + Math.round(restBefore.y));
    const thief0 = await ev(page, () => window.__HSS.G.thieves[0].beaten);
    check('D: thief 0 still at post after winning', thief0 === false);

    // E) no trigger from across the map, none while paused
    await teleport(page, 689, 204); // the house
    await sleep(2000);
    s = await st(page);
    check('E: no trigger from across the map', !s.dialogue && !s.battle);
    await ev(page, () => { window.__HSS.G.paused = true; return 1; });
    await teleport(page, 397, 227); // 1 tile from thief 3
    await sleep(1500);
    s = await st(page);
    check('E: no trigger while the pause menu is open', !s.dialogue && !s.battle);
    await ev(page, () => { window.__HSS.G.paused = false; window.__HSS.G.encCooldown = 0; return 1; });
    const warned3 = await walkUntil(page, 'ArrowLeft', 4000, async () => {
      const stt = await st(page);
      return stt.dialogue ? 'dialogue' : (stt.battle ? 'battle' : null);
    });
    check('E: trigger fires once the menu closes', warned3 === 'dialogue');
    await advanceDialogue(page);
    await sleep(900);
    s = await st(page);
    check('E: it is a thief battle', !!s.battle && s.battle.foe === 'thief');
    // run away to leave thief 3 unbeaten for the migration check
    await battleToMenu(page, 8000);
    await battleMenuPick(page, 4);
    await battleToMenu(page, 8000);

    // F) old save without a thieves field migrates: all 6 present, unbeaten
    // (D-050: the journey save lives in slot 1 now, not the legacy key)
    const oldSave = await ev(page, () => {
      const raw = localStorage.getItem('hss-save-slot-1');
      const d = JSON.parse(raw);
      delete d.thieves;
      localStorage.setItem('hss-save-slot-1', JSON.stringify(d));
      return Object.keys(d).includes('thieves');
    });
    check('F: migration save has no thieves field', oldSave === false);
    await page.reload();
    await page.waitForFunction(() => window.__HSS && window.__HSS.G.worldReady, null, { timeout: 30000 });
    await sleep(400);
    const migrated = await ev(page, () => {
      const H = window.__HSS;
      const ok = H.loadGame();
      if (ok) H.G.mode = 'play';
      return { ok, n: (H.G.thieves || []).length, beaten: (H.G.thieves || []).map(t => t.beaten) };
    });
    info('migrated: ' + JSON.stringify(migrated));
    check('F: old save loads', migrated.ok === true);
    check('F: all 6 thieves present after migration', migrated.n === 6);
    check('F: all unbeaten after migration', migrated.beaten.every(b => b === false));

    summary('d038-verify');
    info('page errors: ' + JSON.stringify(errors));
    check('0 page errors', errors.length === 0);
  } catch (e) {
    console.log('PROBE ERROR: ' + (e && e.stack || e));
  } finally {
    await browser.close();
  }
})();
