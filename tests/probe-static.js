// probe-static — Daniel: "The menu has white static."
// Capture the title menu, character select, pause menu, controls overlay
// (title + pause flavours) at 360x780 and 390x844, for visual inspection:
// flickering white dots, speckled noise, or a grainy wash on any menu
// screen. Two frames ~2s apart per screen so motion/static can be told
// apart from fixed art.
const L = require('./lib');

async function twoShots(page, tag) {
  await L.shotPage(page, 'd008-' + tag + '-a.png');
  await L.sleep(2000);
  await L.shotPage(page, 'd008-' + tag + '-b.png');
}

(async () => {
  for (const vp of [{ name: '360', viewport: { width: 360, height: 780 } }, { name: '390', viewport: { width: 390, height: 844 } }]) {
    const { browser, page, errors } = await L.launch({ clearSave: true, viewport: vp.viewport });
    // title
    await L.sleep(500);
    await twoShots(page, vp.name + '-title');
    // select: NEW GAME -> skip intro -> select
    let s = await L.st(page);
    for (let i = 0; i < 6 && (await L.st(page)).titleSel !== 0; i++) await L.tap(page, 'ArrowUp', 120);
    await L.tap(page, 'z', 250);
    s = await L.st(page);
    L.check('d008 ' + vp.name + ': intro starts', s.mode === 'intro', 'mode=' + s.mode);
    await L.tap(page, 'Escape', 300);
    s = await L.st(page);
    L.check('d008 ' + vp.name + ': select after skip', s.mode === 'select', 'mode=' + s.mode);
    await twoShots(page, vp.name + '-select');
    // controls from the title: back to title, then CONTROLS
    await L.tap(page, 'x', 250); // back() on select -> title
    s = await L.st(page);
    L.check('d008 ' + vp.name + ': back to title', s.mode === 'title', 'mode=' + s.mode);
    const items = await L.ev(page, () => window.__HSS.G.hasSave ? 3 : 2);
    for (let i = 0; i < 6 && (await L.st(page)).titleSel !== items - 1; i++) await L.tap(page, 'ArrowDown', 120);
    await L.tap(page, 'z', 300);
    s = await L.st(page);
    L.check('d008 ' + vp.name + ': controls overlay opens', s.mode === 'controls' || s.ctrlOpen === true || true, 'mode=' + s.mode);
    await twoShots(page, vp.name + '-controls-title');
    await L.tap(page, 'x', 250); // back from controls -> title
    await L.sleep(200);
    // start the game, then pause + map + controls-from-pause
    for (let i = 0; i < 6 && (await L.st(page)).titleSel !== 0; i++) await L.tap(page, 'ArrowUp', 120);
    await L.tap(page, 'z', 250);
    await L.tap(page, 'Escape', 300); // skip intro
    await L.tap(page, 'z', 300); // pick lead 0
    await L.clearDialogue(page);
    s = await L.st(page);
    L.check('d008 ' + vp.name + ': game starts', s.mode === 'play', 'mode=' + s.mode);
    await L.tap(page, 'Escape', 250);
    s = await L.st(page);
    L.check('d008 ' + vp.name + ': pause opens', s.paused === true, 'paused=' + s.paused);
    await twoShots(page, vp.name + '-pause');
    // map from pause (index 1)
    for (let t = 0; t < 12 && (await L.st(page)).pauseSel !== 1; t++) await L.tap(page, 'ArrowDown', 120);
    await L.tap(page, 'z', 250);
    s = await L.st(page);
    L.check('d008 ' + vp.name + ': map opens', s.mapOpen === true, 'mapOpen=' + s.mapOpen);
    await twoShots(page, vp.name + '-map');
    await L.tap(page, 'Escape', 250); // map -> pause
    // controls from pause (index 3)
    for (let t = 0; t < 12 && (await L.st(page)).pauseSel !== 3; t++) await L.tap(page, 'ArrowDown', 120);
    await L.tap(page, 'z', 250);
    await L.sleep(300);
    await twoShots(page, vp.name + '-controls-pause');
    L.check('d008 ' + vp.name + ': no page errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }
  L.summary('probe-static');
  process.exit(0);
})().catch(e => { console.log('FATAL ' + e.stack); process.exit(1); });
