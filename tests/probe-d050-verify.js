// D-050 verify: three save slots.
// A) migration: a save in the OLD single-key format (hss-save-v1)
//    appears as slot 1's Continue after boot, progress intact;
//    slots 2 and 3 start empty.
// B) slots are independent: separate journeys progress apart;
//    loading slot 2 does not touch slot 1's save.
// C) New Game into an occupied slot asks first: No keeps the save,
//    Yes overwrites it (slot 1 untouched throughout).
// D) SAVE SLOT cycles the active slot from the title; the cursor
//    stays legal when Continue appears/vanishes.
// E) the music toggle stays global across slot switches.
// F) a run never writes any slot.
// Renders: d050-title-slots.png, d050-overwrite.png,
// d050-slot2-journey.png (viewed firsthand).
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, shot, newGameViaUI, ev, clearDialogue, tap, pressUntil, choose, saveRaw } = lib;

async function quitToTitle(page) {
  await tap(page, 'Escape', 250);
  let s = await st(page);
  check('quit: pause opened', s.paused, 'paused=' + s.paused);
  for (let i = 0; i < 12 && (await st(page)).pauseSel !== 6; i++) await tap(page, 'ArrowDown', 130);
  s = await st(page);
  check('quit: Save & Quit selected', s.pauseSel === 6, 'pauseSel=' + s.pauseSel);
  await tap(page, 'z', 300);
  s = await st(page);
  check('quit: back on title', s.mode === 'title', 'mode=' + s.mode);
}
async function slotState(page) {
  return ev(page, () => {
    const H = window.__HSS, g = H.G;
    return { slot: g.slot, hasSave: g.hasSave, slots: H.slotSummaries(), titleSel: g.titleSel };
  });
}
async function rawSlot(page, n) {
  const raw = await saveRaw(page, n);
  return raw ? JSON.parse(raw) : null;
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    let s = await st(page);
    check('in play after new game', s.mode === 'play');

    // distinctive progress, then save it as the OLD single key
    await ev(page, () => {
      const H = window.__HSS, g = H.G;
      g.berries = 123; g.day = 4;
      H.saveGame(true);
    });
    const oldRaw = await saveRaw(page, 1);
    check('A: slot 1 holds the journey (berries 123, day 4)', !!oldRaw && JSON.parse(oldRaw).berries === 123 && JSON.parse(oldRaw).day === 4);
    await ev(page, raw => {
      localStorage.setItem('hss-save-v1', raw);
      localStorage.removeItem('hss-save-slot-1'); localStorage.removeItem('hss-save-slot-2'); localStorage.removeItem('hss-save-slot-3');
      localStorage.removeItem('hss-slot');
    }, oldRaw);
    await page.reload();
    await page.waitForFunction(() => window.__HSS && window.__HSS.G.worldReady, null, { timeout: 30000 });
    await sleep(400);
    let ss = await slotState(page);
    check('A: legacy save migrated to slot 1', ss.slots[0].has && ss.slots[0].summary && ss.slots[0].summary.day === 4 && ss.slots[0].summary.berries === 123 && ss.slots[0].summary.plants === 0, JSON.stringify(ss.slots[0]));
    check('A: slots 2 and 3 start empty', !ss.slots[1].has && !ss.slots[2].has, JSON.stringify(ss.slots));
    check('A: active slot is 1, Continue offered', ss.slot === 1 && ss.hasSave, 'slot=' + ss.slot + ' hasSave=' + ss.hasSave);
    await shot(page, 'd050-title-slots.png');

    // Continue loads slot 1's journey
    await pressUntil(page, 'ArrowDown', async () => (await st(page)).titleSel === 1, 10, 150);
    await tap(page, 'z', 300);
    s = await st(page);
    check('A: Continue loads slot 1 (berries 123, day 4)', s.mode === 'play' && s.berries === 123 && s.day === 4, 'mode=' + s.mode + ' berries=' + s.berries + ' day=' + s.day);
    await quitToTitle(page);

    // B) slot 2: an independent journey
    await ev(page, () => window.__HSS.setSlot(2));
    ss = await slotState(page);
    check('B: slot 2 active, no save yet', ss.slot === 2 && !ss.hasSave, JSON.stringify(ss));
    await newGameViaUI(page, 0);
    await ev(page, () => { const H = window.__HSS; H.G.berries = 50; H.saveGame(true); });
    const r2 = await rawSlot(page, 2), r1 = await rawSlot(page, 1);
    check('B: slot 2 saved (berries 50)', !!r2 && r2.berries === 50, JSON.stringify(r2 && { berries: r2.berries, day: r2.day }));
    check('B: slot 1 untouched (berries 123)', !!r1 && r1.berries === 123 && r1.day === 4);
    await ev(page, () => window.__HSS.loadGame(1));
    s = await st(page);
    check('B: load slot 1 restores berries 123, slot 1', s.berries === 123 && s.slot === 1, 'berries=' + s.berries + ' slot=' + s.slot);
    await ev(page, () => window.__HSS.loadGame(2));
    s = await st(page);
    check('B: load slot 2 restores berries 50, slot 2', s.berries === 50 && s.slot === 2, 'berries=' + s.berries + ' slot=' + s.slot);
    await shot(page, 'd050-slot2-journey.png');
    await quitToTitle(page);

    // C) New Game into occupied slot 2 asks first
    ss = await slotState(page);
    check('C: on title, slot 2 active with a save', ss.slot === 2 && ss.hasSave, JSON.stringify(ss));
    await pressUntil(page, 'ArrowUp', async () => (await st(page)).titleSel === 0, 10, 150);
    await tap(page, 'z', 300);
    s = await st(page);
    check('C: overwrite confirm opened', !!s.choice && /Slot 2/.test(s.choicePrompt || '') && /50 berries/.test(s.choicePrompt || ''), 'prompt=' + s.choicePrompt + ' opts=' + JSON.stringify(s.choiceOpts));
    check('C: options are Yes / No', JSON.stringify(s.choiceOpts) === JSON.stringify(['Yes, start over', 'No, keep it']), JSON.stringify(s.choiceOpts));
    await shot(page, 'd050-overwrite.png');
    await choose(page, 1); // No
    s = await st(page);
    check('C: No keeps the title and the save', s.mode === 'title' && !s.choice, 'mode=' + s.mode);
    const r2kept = await rawSlot(page, 2);
    check('C: slot 2 save intact after No', !!r2kept && r2kept.berries === 50);
    await tap(page, 'z', 300); // NEW GAME again
    s = await st(page);
    check('C: confirm opens again', !!s.choice, 'choice=' + !!s.choice);
    await choose(page, 0); // Yes
    s = await st(page);
    check('C: Yes starts the intro', s.mode === 'intro', 'mode=' + s.mode);
    for (let i = 0; i < 8 && (await st(page)).mode === 'intro'; i++) await tap(page, 'Escape', 300);
    s = await st(page);
    check('C: select screen after Yes', s.mode === 'select', 'mode=' + s.mode);
    await tap(page, 'z', 300); // Frank (selIdx 0)
    s = await st(page);
    check('C: fresh journey in slot 2 (berries 8, day 1)', s.mode === 'play' && s.berries === 8 && s.day === 1 && s.slot === 2, 'mode=' + s.mode + ' berries=' + s.berries + ' day=' + s.day + ' slot=' + s.slot);
    const r2new = await rawSlot(page, 2), r1still = await rawSlot(page, 1);
    check('C: slot 2 overwritten (berries 8)', !!r2new && r2new.berries === 8);
    check('C: slot 1 still berries 123', !!r1still && r1still.berries === 123);
    await clearDialogue(page); // the fresh lead's intro lines — Escape must pause, not close dialogue
    await quitToTitle(page);

    // D) SAVE SLOT cycles from the title (items: NEW, CONTINUE, SLOT, CONTROLS)
    ss = await slotState(page);
    check('D: on title, slot 2 active', ss.slot === 2, 'slot=' + ss.slot);
    for (let i = 0; i < 12 && (await st(page)).titleSel !== 2; i++) await tap(page, 'ArrowDown', 130);
    s = await st(page);
    check('D: SAVE SLOT item selected', s.titleSel === 2, 'titleSel=' + s.titleSel);
    await tap(page, 'z', 250);
    ss = await slotState(page);
    check('D: slot cycled 2 -> 3 (empty, no Continue)', ss.slot === 3 && !ss.hasSave, 'slot=' + ss.slot + ' hasSave=' + ss.hasSave);
    check('D: cursor stayed on SAVE SLOT (index 1 of 3)', ss.titleSel === 1, 'titleSel=' + ss.titleSel);
    await tap(page, 'z', 250);
    ss = await slotState(page);
    check('D: slot cycled 3 -> 1 (has save, Continue back)', ss.slot === 1 && ss.hasSave, 'slot=' + ss.slot + ' hasSave=' + ss.hasSave);
    check('D: cursor stayed on SAVE SLOT (index 2 of 4)', ss.titleSel === 2, 'titleSel=' + ss.titleSel);

    // E) music toggle is global, not per slot
    await ev(page, () => window.__HSS.Music.setOn(false));
    let mus = await ev(page, () => ({ on: window.__HSS.Music.on, stored: localStorage.getItem('hss-music') }));
    check('E: music off persists', mus.on === false && mus.stored === '0', JSON.stringify(mus));
    await ev(page, () => window.__HSS.setSlot(2));
    mus = await ev(page, () => ({ on: window.__HSS.Music.on, stored: localStorage.getItem('hss-music') }));
    check('E: switching slots leaves music off', mus.on === false && mus.stored === '0', JSON.stringify(mus));
    await ev(page, () => window.__HSS.setSlot(1));
    await ev(page, () => window.__HSS.Music.setOn(true));

    // F) a run never writes any slot (startRun needs no unlock here —
    // the run screen's unlock is verified by probe-d042-verify.js)
    const before1 = await rawSlot(page, 1), before2 = await rawSlot(page, 2);
    await ev(page, () => window.__HSS.startRun('cow'));
    await clearDialogue(page);
    await sleep(200);
    await ev(page, () => window.__HSS.saveGame(true));
    const after1 = await rawSlot(page, 1), after2 = await rawSlot(page, 2);
    check('F: run saveGame is a no-op (slot 1)', JSON.stringify(after1) === JSON.stringify(before1));
    check('F: run saveGame is a no-op (slot 2)', JSON.stringify(after2) === JSON.stringify(before2));
  } finally {
    await browser.close();
  }
  summary(errors);
})();
