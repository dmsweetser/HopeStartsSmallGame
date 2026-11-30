// D-039 verify: Berry Thieves close the distance (Daniel, Nov 30, 2026).
// A) entering thief 2's radius starts a chase: the thief walks toward the
//    player tile by tile (state "chase", position moves toward the player
//    at ~160 px/s), 0 page errors; mid-chase render.
// B) catch (within 1 tile): warning dialogue names the Berry Thief, then
//    the thief battle starts; battle render.
// C) running away out of the radius before the catch: no battle, the
//    thief gives up and walks back to his post (state "return" -> "watch",
//    position back on the post).
// D) mid-chase pause: opening the pause menu freezes the thief; closing
//    it resumes the chase to a catch.
// E) beaten thief 2 never chases on a re-walk through the radius.
// F) the thief never stands on a solid tile (boxSolid false at every
//    sampled position, chase and return alike).
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, teleport, shot, newGameViaUI, ev, battleToMenu, battleMenuPick, fightBattle, tap } = lib;
const TILE = 48;
const POST = { x: 478, y: 234 }; // thief 2, just east of Midway Stand

async function thief(page, i) {
  return ev(page, (idx) => {
    const H = window.__HSS, t = H.G.thieves[idx];
    return { px: t.px, py: t.py, state: t.state, face: t.face, beaten: t.beaten, solid: H.boxSolid(t.px, t.py) };
  }, i);
}
async function resetCooldown(page) {
  await ev(page, () => { window.__HSS.G.encCooldown = 0; return 1; });
}
// RUN is a chance roll, not a guarantee: keep trying until the battle
// is actually over (a single pick that fails leaves the battle open,
// which cascaded through every later check in the first run).
async function runFromBattle(page, maxTries = 8) {
  for (let i = 0; i < maxTries; i++) {
    const ph = await battleToMenu(page, 8000);
    if (ph === 'ended') return true;
    if (ph === 'timeout') return false;
    await battleMenuPick(page, 4); // RUN
    await sleep(1500); // the RUN resolves: success ends the battle, failure plays the foe turn
    const s = await st(page);
    if (!s.battle) return true;
  }
  const s = await st(page);
  return !s.battle;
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
// poll fn until it returns a truthy value (or timeout); returns the value or null
async function pollUntil(ms, fn, gap = 120) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = await fn();
    if (v) return v;
    await sleep(gap);
  }
  return null;
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 1280, height: 800 }, clearSave: true });
  const solidSamples = []; // every sampled thief position must be walkable
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    let s = await st(page);
    check('in play after new game', s.mode === 'play');
    await resetCooldown(page);

    // A) chase movement: stand still inside thief 2's radius and watch him walk to you
    await teleport(page, 481, 234); // 3 tiles east of the post, inside the radius
    await resetCooldown(page);
    await sleep(150);
    const samples = [];
    const chased = await pollUntil(4000, async () => {
      const t = await thief(page, 2);
      solidSamples.push(t.solid);
      samples.push({ px: t.px, t: Date.now(), state: t.state });
      const s2 = await st(page);
      if (s2.dialogue || s2.battle) return 'caught';
      return t.state === 'chase' && samples.length >= 3 ? 'chasing' : null;
    });
    info('chase samples: ' + JSON.stringify(samples.map(p => Math.round(p.px))));
    check('A: thief 2 starts chasing on radius entry', chased === 'chasing' || chased === 'caught');
    // the thief must have MOVED toward the player (east, px increasing) across the samples
    const movedEast = samples.length >= 3 && samples[samples.length - 1].px - samples[0].px > 20;
    check('A: thief walks toward the player (px grows eastward)', movedEast,
      'first=' + (samples[0] && Math.round(samples[0].px)) + ' last=' + (samples[samples.length - 1] && Math.round(samples[samples.length - 1].px)));
    // chase speed from real timestamps: ~160 px/s, just under the player's 192
    const spanMs = samples.length >= 2 ? samples[samples.length - 1].t - samples[0].t : 0;
    const speed = spanMs > 0 ? (samples[samples.length - 1].px - samples[0].px) / (spanMs / 1000) : 0;
    info('measured chase speed: ~' + Math.round(speed) + ' px/s (WALK_SPEED 192)');
    check('A: chase speed is under the player walk speed (192) but over 100', speed > 100 && speed < 192, 'speed=' + Math.round(speed));
    await shot(page, 'd039-thief-chase.png');

    // B) catch: keep standing still; the warning dialogue, then the battle
    const caught = await pollUntil(4000, async () => {
      const s2 = await st(page);
      return s2.dialogue ? 'dialogue' : (s2.battle ? 'battle' : null);
    });
    check('B: warning dialogue on catch', caught === 'dialogue');
    const spotLines = await ev(page, () => (window.__HSS.G.dialogue || {}).lines || []);
    check('B: warning names the Berry Thief', spotLines.join(' ').indexOf('Berry Thief') >= 0);
    await advanceDialogue(page);
    await sleep(900); // encounter flash
    s = await st(page);
    check('B: thief battle starts after the catch', !!s.battle && s.battle.foe === 'thief');
    await shot(page, 'd039-thief-battle.png');
    // run from the battle so thief 2 stays unbeaten for the escape/pause checks
    const ranB = await runFromBattle(page);
    check('B: ran from the battle', ranB);
    // walk away and let him return home before the next check
    await teleport(page, 689, 204); // the house, far from every post
    await resetCooldown(page);
    const home = await pollUntil(6000, async () => {
      const t = await thief(page, 2);
      solidSamples.push(t.solid);
      return (t.state === 'watch' && Math.abs(t.px - (POST.x * TILE + TILE / 2)) < 3) ? 'home' : null;
    });
    check('B: thief walks back to his post after the run-away', home === 'home');

    // C) escape: enter the radius 2 tiles out, let him chase in earnest,
    // then run east out of it (the player at 192 outruns him at 160)
    await teleport(page, 480, 234);
    await resetCooldown(page);
    const postPx = POST.x * TILE + TILE / 2;
    const chasing2 = await pollUntil(4000, async () => {
      const t = await thief(page, 2);
      solidSamples.push(t.solid);
      return (t.state === 'chase' && t.px - postPx > 15) ? 'chasing' : null;
    });
    check('C: chase starts again on re-entry', chasing2 === 'chasing');
    // run east (away from the post) for ~1.2s: the player at 192 outruns him at 160
    await page.keyboard.down('ArrowRight');
    let sawThiefFight = false;
    const runT0 = Date.now();
    try {
      while (Date.now() - runT0 < 1200) {
        await sleep(150);
        const s2 = await st(page);
        if (s2.dialogue || (s2.battle && s2.battle.foe === 'thief')) { sawThiefFight = true; break; }
        if (s2.battle && s2.battle.foe !== 'thief') {
          // a random road encounter: run from it and keep running east
          await page.keyboard.up('ArrowRight');
          await runFromBattle(page);
          await page.keyboard.down('ArrowRight');
        }
      }
    } finally {
      await page.keyboard.up('ArrowRight');
    }
    check('C: no thief battle while running away', !sawThiefFight);
    s = await st(page);
    check('C: no warning dialogue while running away', !s.dialogue);
    // he gives up and walks home (or is already home)
    const home2 = await pollUntil(6000, async () => {
      const t = await thief(page, 2);
      solidSamples.push(t.solid);
      return (t.state === 'watch' && Math.abs(t.px - (POST.x * TILE + TILE / 2)) < 3) ? 'home' : null;
    });
    check('C: thief returns to his post after the escape', home2 === 'home');

    // D) mid-chase pause: the thief freezes while the menu is open, resumes after
    await teleport(page, 481, 234);
    await resetCooldown(page);
    const chasing3 = await pollUntil(4000, async () => {
      const t = await thief(page, 2);
      solidSamples.push(t.solid);
      return t.state === 'chase' ? 'chasing' : null;
    });
    check('D: chase starts for the pause check', chasing3 === 'chasing');
    await tap(page, 'Escape', 150);
    await sleep(200);
    s = await st(page);
    check('D: pause menu opens mid-chase', s.paused === true);
    const p1 = await thief(page, 2);
    await sleep(1000);
    const p2 = await thief(page, 2);
    check('D: thief frozen while paused (px unchanged)', Math.abs(p2.px - p1.px) < 0.5 && Math.abs(p2.py - p1.py) < 0.5,
      'px ' + Math.round(p1.px) + ' -> ' + Math.round(p2.px));
    check('D: no trigger while paused', !s.dialogue && !s.battle);
    await tap(page, 'Escape', 150);
    await sleep(200);
    s = await st(page);
    check('D: pause menu closes', s.paused === false);
    const caught2 = await pollUntil(4000, async () => {
      const s2 = await st(page);
      return s2.dialogue ? 'dialogue' : (s2.battle ? 'battle' : null);
    });
    check('D: chase resumes to a catch after unpausing', caught2 === 'dialogue');
    await advanceDialogue(page);
    await sleep(900);
    s = await st(page);
    check('D: thief battle starts after the resumed catch', !!s.battle && s.battle.foe === 'thief');
    // run from this one too, then beat him properly in E
    const ranD = await runFromBattle(page);
    check('D: ran from the battle', ranD);
    await teleport(page, 689, 204);
    await resetCooldown(page);
    await pollUntil(6000, async () => {
      const t = await thief(page, 2);
      return (t.state === 'watch' && Math.abs(t.px - (POST.x * TILE + TILE / 2)) < 3) ? 'home' : null;
    });

    // E) beat thief 2, then walk through his radius: no chase
    await teleport(page, 481, 234);
    await resetCooldown(page);
    await pollUntil(4000, async () => {
      const s2 = await st(page);
      return s2.dialogue ? 'dialogue' : null;
    });
    await advanceDialogue(page);
    await sleep(900);
    s = await st(page);
    check('E: thief battle starts for the win', !!s.battle && s.battle.foe === 'thief');
    await ev(page, () => { const H = window.__HSS, g = H.G; g.lv = 6; g.hp = H.alvinMaxHp(); return 1; });
    const win = await fightBattle(page, async (stt) => {
      if (stt.hp <= 10 && (stt.bag.blueberries || 0) > 0) return { bag: 0 };
      return { move: 0 };
    });
    info('E win result: ' + win.result);
    check('E: thief battle ended', win.result === 'ended');
    await advanceDialogue(page); // XP messages, then the beaten line
    const beaten = await ev(page, () => window.__HSS.G.thieves[2].beaten);
    check('E: thief 2 beaten', beaten === true);
    await teleport(page, 483, 234);
    await resetCooldown(page);
    await sleep(300);
    await page.keyboard.down('ArrowLeft');
    await sleep(2500);
    await page.keyboard.up('ArrowLeft');
    s = await st(page);
    const t2 = await thief(page, 2);
    // a beaten thief keeps whatever chase state it had (here "return") —
    // the state is meaningless once beaten; what matters is that it never
    // chases or triggers again.
    check('E: beaten thief never chases on a re-walk', !s.dialogue && !s.battle && t2.beaten === true,
      'state=' + t2.state + ' dialogue=' + !!s.dialogue + ' battle=' + !!s.battle);

    // F) walkability across every sampled position
    check('F: thief never on a solid tile (' + solidSamples.length + ' samples)', solidSamples.every(v => v === false));

    summary('d039-verify');
    info('page errors: ' + JSON.stringify(errors));
    check('0 page errors', errors.length === 0);
  } catch (e) {
    console.log('PROBE ERROR: ' + (e && e.stack || e));
  } finally {
    await browser.close();
  }
})();
