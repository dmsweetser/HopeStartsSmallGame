// probe-d044-verify.js — D-044: 40 animals (doubled from D-042's 20).
// A) 40 at the fixed spots, per-kind counts 7/7/7/7/6/6, all walkable.
// B) greet one NEW-spot animal of each kind: the right sound line.
// C) majority unlock at the new threshold: 4 of 6 geese -> goose unlocks.
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, teleport, shot, newGameViaUI, ev, clearDialogue, approachTile, tap, choose } = lib;
const SOUND = { cow: "Moo.", duck: "Quack!", chicken: "Cluck.", sheep: "Baa.", goose: "Honk.", moose: "Bellow." };
const NEW_SPOTS = { cow: [565, 205], chicken: [575, 217], sheep: [675, 214], duck: [679, 200], goose: [625, 233], moose: [630, 246] };
const GOOSE_SPOTS = [[625, 233], [575, 205], [458, 205], [426, 242]];

async function animalsState(page) {
  return ev(page, () => {
    const H = window.__HSS, g = H.G;
    return (g.animals || []).map(a => ({
      id: a.id, kind: a.kind, x: a.x, y: a.y, greeted: !!g.greeted[a.id],
      tile: H.tileAt(a.x, a.y), solid: H.isSolidTile(a.x, a.y),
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

    const animals = await animalsState(page);
    check('A: 40 animals', animals.length === 40);
    const counts = {};
    for (const a of animals) counts[a.kind] = (counts[a.kind] || 0) + 1;
    check('A: counts cow 7 chicken 7 sheep 7 duck 7 goose 6 moose 6',
      counts.cow === 7 && counts.chicken === 7 && counts.sheep === 7 && counts.duck === 7 && counts.goose === 6 && counts.moose === 6);
    check('A: all on grass/meadow', animals.every(a => a.tile === '.' || a.tile === 'M'));
    check('A: none on a solid tile', animals.every(a => !a.solid));
    check('A: no unlocks yet', unlockedFrom(animals).length === 0);

    // B) one new-spot animal of each kind, right sound
    for (const kind of ["cow", "chicken", "sheep", "duck", "goose", "moose"]) {
      const [ax, ay] = NEW_SPOTS[kind];
      const line = await greetAt(page, ax, ay);
      check('B: new ' + kind + ' says ' + SOUND[kind], line === SOUND[kind], 'got: ' + line);
      await clearDialogue(page);
      await sleep(200);
    }
    let stt = await animalsState(page);
    check('B: 6 greeted, still no unlock (1 of 6/7 each)', stt.filter(a => a.greeted).length === 6 && unlockedFrom(stt).length === 0);

    // C) goose: 3 more greetings -> 4 of 6 unlocks (one goose was greeted in B)
    for (const [ax, ay] of GOOSE_SPOTS.slice(1)) {
      const line = await greetAt(page, ax, ay);
      check('C: goose says Honk.', line === 'Honk.', 'got: ' + line);
      await clearDialogue(page);
      await sleep(200);
    }
    s = await st(page);
    check('C: unlock toast names the goose', (s.toast || '').indexOf('goose') >= 0, 'toast: ' + s.toast);
    stt = await animalsState(page);
    check('C: goose unlocked at 4 of 6', unlockedFrom(stt).includes('goose') && unlockedFrom(stt).length === 1);

    // C, continued: run entry still works (goose run)
    await tap(page, 'Escape', 200);
    await sleep(200);
    for (let i = 0; i < 6; i++) await tap(page, 'ArrowDown', 120); // Save & Quit (7-option menu since D-046 journal)
    await tap(page, 'z', 300);
    await sleep(300);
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
    await tap(page, 'z', 300); // enter run mode
    await sleep(300);
    await tap(page, 'z', 300); // start the run as the goose (first unlocked)
    await sleep(400);
    s = await st(page);
    check('C: run started, mode play', s.mode === 'play');
    const run = await ev(page, () => ({ lead: window.__HSS.G.lead, run: window.__HSS.G.run, berries: window.__HSS.G.berries }));
    check('C: lead is the goose, run set, no berries', run.lead === 'goose' && run.run && run.run.animal === 'goose' && run.berries === 0, JSON.stringify(run));

    const r = summary('d044');
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    if (errors.length) info('errors: ' + errors.join(' | '));
    process.exitCode = r.failCount ? 1 : 0;
  } finally {
    await browser.close();
  }
})();
