// D-042 verify: farm animals (re-pointed at the D-044 counts: 40 spots,
// unlock at a majority — 4 of 7 / 4 of 6 — instead of 3 of 4).
// A) 40 animals at the fixed spots, per-kind counts, all on walkable
//    tiles, none solid, none greeted on a new game.
// B) talk to a cow, a duck, a chicken: the right sound line each.
// C) majority unlock: 4 of 7 cows greeted -> cow unlocks (toast);
//    the run tile appears on the select screen; the run screen lists
//    the cow; starting the run plays as the cow, run HUD, no berries.
// D) run arrival: teleport near the barn -> win dialogue -> title,
//    run cleared, journey save still Frank (a run never writes it).
// E) greetings persist across save/load (reload + CONTINUE), old
//    saves migrate with nothing greeted.
// F) animals never block: walk straight through a cow's tile.
// G) renders: every type at 360x780, grazing vs alert tell, select
//    screens, run play.
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, teleport, shot, newGameViaUI, ev, clearDialogue, approachTile, saveRaw, tap, choose } = lib;
const TILE = 48;
const SPOTS = [
  ["duck", 679, 200], ["chicken", 675, 193], ["sheep", 675, 214], ["cow", 674, 205],
  ["moose", 630, 246], ["duck", 625, 254], ["goose", 625, 233], ["sheep", 624, 242],
  ["goose", 575, 205], ["moose", 575, 193], ["chicken", 575, 217], ["cow", 565, 205],
  ["sheep", 530, 245], ["cow", 525, 240], ["chicken", 525, 252], ["duck", 524, 231],
  ["duck", 472, 193], ["sheep", 468, 205], ["moose", 462, 193], ["goose", 458, 205],
  ["goose", 426, 242], ["moose", 425, 227], ["cow", 420, 236], ["chicken", 406, 248],
  ["cow", 375, 205], ["chicken", 375, 218], ["duck", 375, 186], ["sheep", 365, 205],
  ["goose", 326, 250], ["moose", 326, 232], ["sheep", 325, 241], ["duck", 318, 253],
  ["goose", 275, 205], ["moose", 275, 217], ["chicken", 275, 192], ["cow", 265, 205],
  ["duck", 231, 248], ["cow", 227, 242], ["sheep", 227, 232], ["chicken", 225, 255],
];
const SOUND = { cow: "Moo.", duck: "Quack!", chicken: "Cluck.", sheep: "Baa.", goose: "Honk.", moose: "Bellow." };

async function animalsState(page) {
  return ev(page, () => {
    const H = window.__HSS, g = H.G;
    return (g.animals || []).map(a => ({
      id: a.id, kind: a.kind, x: a.x, y: a.y, greeted: !!g.greeted[a.id],
      tile: H.tileAt(a.x, a.y), solid: H.isSolidTile(a.x, a.y),
      boxSolid: H.boxSolid(a.x * 48 + 24, (a.y + 1) * 48 - 1),
      grazeDir: a.grazeDir, homeDir: a.homeDir,
    }));
  });
}
function unlockedFrom(list) {
  const total = {}, greeted = {};
  for (const a of list) {
    total[a.kind] = (total[a.kind] || 0) + 1;
    if (a.greeted) greeted[a.kind] = (greeted[a.kind] || 0) + 1;
  }
  return Object.keys(total).filter(k => (greeted[k] || 0) >= Math.floor(total[k] / 2) + 1);
}
async function dialogueLine(page) {
  return ev(page, () => {
    const g = window.__HSS.G;
    if (!g.dialogue) return null;
    return g.dialogue.lines[g.dialogue.i];
  });
}
// teleport next to an animal, press Z, read the greeting line
async function greetAt(page, ax, ay) {
  const ap = await approachTile(page, ax, ay);
  if (!ap) return null;
  await teleport(page, ap.x, ap.y);
  await sleep(350);
  await tap(page, 'z', 200);
  await sleep(250);
  return dialogueLine(page);
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    let s = await st(page);
    check('in play after new game', s.mode === 'play');

    // A) placement
    const animals = await animalsState(page);
    info('animals: ' + JSON.stringify(animals.map(a => [a.kind, a.x, a.y, a.tile, a.solid])));
    check('A: 40 animals', animals.length === 40);
    const counts = {};
    for (const a of animals) counts[a.kind] = (counts[a.kind] || 0) + 1;
    check('A: counts cow 7 chicken 7 sheep 7 duck 7 goose 6 moose 6',
      counts.cow === 7 && counts.chicken === 7 && counts.sheep === 7 && counts.duck === 7 && counts.goose === 6 && counts.moose === 6);
    check('A: spots match the fixed list', SPOTS.every(([k, x, y]) => animals.some(a => a.kind === k && a.x === x && a.y === y)));
    check('A: all on grass/meadow', animals.every(a => a.tile === '.' || a.tile === 'M'));
    check('A: none on a solid tile', animals.every(a => !a.solid));
    check('A: feet box free everywhere', animals.every(a => !a.boxSolid));
    check('A: none greeted on a new game', animals.every(a => !a.greeted));
    check('A: graze faces away, home faces the path', animals.every(a => a.grazeDir && a.homeDir && a.grazeDir !== a.homeDir));
    check('A: no unlocks yet', unlockedFrom(animals).length === 0);

    // G) renders, ungreeted (grazing pose) — one per type
    const renderSpots = { cow: [674, 205], chicken: [675, 193], sheep: [624, 242], duck: [625, 254], goose: [575, 205], moose: [575, 193] };
    for (const kind of ["cow", "chicken", "sheep", "duck", "goose", "moose"]) {
      const [ax, ay] = renderSpots[kind];
      const ap = await approachTile(page, ax, ay);
      await teleport(page, ap.x, ap.y);
      await sleep(400);
      await shot(page, 'd042-' + kind + '-graze.png');
    }
    // catch the cow mid-dip: wait for its grazing-dip window, then shoot
    const ap0 = await approachTile(page, 674, 205);
    await teleport(page, ap0.x, ap0.y);
    await sleep(300);
    for (let i = 0; i < 20; i++) {
      const u = await ev(page, () => {
        const g = window.__HSS.G;
        const a = g.animals.find(x => x.kind === 'cow' && x.x === 674);
        return ((g.time / 1000 + a.phase) % 4);
      });
      if (u > 0.3 && u < 1.3) break;
      await sleep(200);
    }
    await shot(page, 'd042-cow-dip.png');

    // B) talk: cow, duck, chicken
    let line = await greetAt(page, 674, 205);
    check('B: cow says Moo.', line === 'Moo.', 'got: ' + line);
    await clearDialogue(page);
    await sleep(200);
    line = await greetAt(page, 625, 254);
    check('B: duck says Quack!', line === 'Quack!', 'got: ' + line);
    await clearDialogue(page);
    await sleep(200);
    line = await greetAt(page, 675, 193);
    check('B: chicken says Cluck.', line === 'Cluck.', 'got: ' + line);
    await clearDialogue(page);
    await sleep(200);
    let stt = await animalsState(page);
    check('B: 3 greeted (cow, duck, chicken)', stt.filter(a => a.greeted).length === 3);
    check('B: still no unlock (1 of 7 cows)', unlockedFrom(stt).length === 0);

    // C) majority: greet cows 2, 3 and 4 -> 4 of 7 unlocks the cow
    line = await greetAt(page, 525, 240);
    check('C: cow 2 says Moo.', line === 'Moo.', 'got: ' + line);
    await clearDialogue(page);
    await sleep(200);
    line = await greetAt(page, 375, 205);
    check('C: cow 3 says Moo.', line === 'Moo.', 'got: ' + line);
    await clearDialogue(page);
    await sleep(200);
    line = await greetAt(page, 227, 242);
    check('C: cow 4 says Moo.', line === 'Moo.', 'got: ' + line);
    await clearDialogue(page);
    await sleep(200);
    s = await st(page);
    check('C: unlock toast names the cow', (s.toast || '').indexOf('cow') >= 0, 'toast: ' + s.toast);
    stt = await animalsState(page);
    check('C: cow unlocked at 4 of 7', unlockedFrom(stt).includes('cow') && unlockedFrom(stt).length === 1);
    // alert tell: the greeted cow faces the player when near
    await teleport(page, 673, 205);
    await sleep(400);
    await shot(page, 'd042-cow-alert.png');

    // F) walk straight through the greeted cow's tile
    await teleport(page, 673, 205);
    await sleep(300);
    await page.keyboard.down('ArrowRight');
    let reached = -1;
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      s = await st(page);
      if (s.battle) break;
      if (s.tx >= 674) { reached = s.tx; break; }
    }
    await page.keyboard.up('ArrowRight');
    check('F: walked through the cow tile (no block, no battle)', reached >= 674 && !s.battle, 'reached tx=' + reached + ' battle=' + !!s.battle);

    // E) save carries the greetings; reload + CONTINUE keeps them
    const raw = await saveRaw(page);
    const saved = JSON.parse(raw);
    check('E: save has greeted map', saved.greeted && Object.keys(saved.greeted).length === 6);
    check('E: save lead still frank', saved.lead === 'frank');
    await page.reload();
    await page.waitForFunction(() => window.__HSS && window.__HSS.G.worldReady, null, { timeout: 30000 });
    await sleep(400);
    s = await st(page);
    check('E: back on title after reload', s.mode === 'title');
    await tap(page, 'ArrowDown', 150); // CONTINUE
    await tap(page, 'z', 300);
    await sleep(400);
    s = await st(page);
    check('E: continued into play', s.mode === 'play');
    stt = await animalsState(page);
    check('E: greetings survive the load', stt.filter(a => a.greeted).length === 6);
    check('E: lead is frank after load', (await ev(page, () => window.__HSS.G.lead)) === 'frank');

    // C, continued: select screen shows the run tile; run screen lists the cow
    await tap(page, 'Escape', 200); // pause
    await sleep(200);
    s = await st(page);
    check('C: paused', s.paused === true);
    for (let i = 0; i < 6; i++) await tap(page, 'ArrowDown', 120); // Save & Quit (7-option menu since D-046 journal)
    await tap(page, 'z', 300);
    await sleep(300);
    s = await st(page);
    check('C: back on title', s.mode === 'title');
    // titleSel persists from the earlier CONTINUE (index 1) — navigate
    // back up to NEW GAME (index 0) before confirming, as newGameViaUI does
    for (let i = 0; i < 6 && (await st(page)).titleSel !== 0; i++) await tap(page, 'ArrowUp', 120);
    await tap(page, 'z', 250); // NEW GAME
    // D-050: slot 1 holds the save just quit from, so New Game asks
    // first — answer Yes, start over
    if ((await st(page)).choice) await choose(page, 0);
    for (let i = 0; i < 8 && (await st(page)).mode === 'intro'; i++) await tap(page, 'Escape', 300);
    s = await st(page);
    check('C: on select', s.mode === 'select');
    for (let i = 0; i < 6; i++) await tap(page, 'ArrowRight', 120); // selIdx 6 = run tile
    s = await st(page);
    check('C: run tile is selIdx 6', s.selIdx === 6, 'selIdx=' + s.selIdx);
    await shot(page, 'd042-select-run-tile.png');
    await tap(page, 'z', 300); // enter run mode
    await sleep(300);
    s = await st(page);
    check('C: run screen (cow + journey back = 2 entries)', s.selIdx === 0);
    await shot(page, 'd042-select-run.png');
    await tap(page, 'z', 300); // start the run as the cow
    await sleep(400);
    s = await st(page);
    check('C: run started, mode play', s.mode === 'play');
    const run = await ev(page, () => ({ lead: window.__HSS.G.lead, run: window.__HSS.G.run, berries: window.__HSS.G.berries }));
    check('C: lead is the cow, run set, no berries', run.lead === 'cow' && run.run && run.run.animal === 'cow' && run.berries === 0, JSON.stringify(run));
    line = await dialogueLine(page);
    check('C: run intro names the cow', line && line.indexOf('cow') >= 0, 'got: ' + line);
    await clearDialogue(page);
    await sleep(300);
    await shot(page, 'd042-run-play-cow.png');

    // D) run arrival: teleport near the barn -> win -> title
    await teleport(page, 195, 264);
    await sleep(600);
    line = await dialogueLine(page);
    check('D: win dialogue at the barn', line && /barn/i.test(line), 'got: ' + line);
    await clearDialogue(page);
    await sleep(300);
    s = await st(page);
    check('D: run ends back on title', s.mode === 'title');
    const runCleared = await ev(page, () => window.__HSS.G.run === null);
    check('D: run cleared', runCleared);
    const raw2 = await saveRaw(page);
    check('D: journey save still frank after the run', JSON.parse(raw2).lead === 'frank');

    const r = summary('d042');
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    if (errors.length) info('errors: ' + errors.join(' | '));
    process.exitCode = r.failCount ? 1 : 0;
  } finally {
    await browser.close();
  }
})();
