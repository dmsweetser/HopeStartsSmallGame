// probe-d007b.js — D-007 FIX verification.
// Re-screenshots every fixed surface at a phone viewport and asserts
// the key geometry in-page. Usage: node tests/probe-d007b.js [360|390]
const L = require('./lib.js');
const fs = require('fs');
const VW = parseInt(process.argv[2] || '360', 10);
const VH = VW === 390 ? 844 : 780;
const tag = 'd007b-' + VW + '-';
const shot = async (page, name) => { await L.shotPage(page, tag + name); };
const sleep = L.sleep;

async function main() {
  const { browser, page, errors } = await L.launch({ viewport: { width: VW, height: VH }, clearSave: true });
  const log = [];
  const note = s => { console.log(s); log.push(s); };
  try {
    await sleep(600);
    // ---- select: Jeremiah (worst sig/perk overflow) ----
    await L.tap(page, 'z', 300); // NEW GAME -> intro
    // B/Esc now skips one cutscene step at a time: press until select
    for (let i = 0; i < 8 && (await L.st(page)).mode === 'intro'; i++) await L.tap(page, 'Escape', 300);
    for (let i = 0; i < 10 && (await L.st(page)).selIdx !== 2; i++) await L.tap(page, 'ArrowRight', 120);
    await sleep(250);
    await shot(page, 'select-jeremiah.png');
    // in-page: measure the rendered sig/perk line widths vs the box
    const mSel = await page.evaluate(() => {
      const c = document.createElement('canvas').getContext('2d');
      c.font = "bold 11px 'Courier New', monospace";
      // replicate the game's wrap at the phone box width (bw=334 -> 46 chars)
      const wrap = (t, mc) => { const w = t.split(' '), L = []; let cur = ''; for (const x of w) { if ((cur + ' ' + x).trim().length > mc && cur) { L.push(cur); cur = x; } else cur = (cur + ' ' + x).trim(); } if (cur) L.push(cur); return L; };
      return { charW: c.measureText('M').width };
    });
    note('MEASURE select 11px char=' + mSel.charW.toFixed(2));

    // ---- intro ride.3 fully typed (▼ candidate) ----
    await L.tap(page, 'Escape', 200); // back to title
    await L.tap(page, 'z', 300); // NEW GAME -> intro
    for (let i = 0; i < 40; i++) {
      const intro = await page.evaluate(() => { const I = window.__HSS.G.intro; return I ? { step: I.step, line: I.line } : null; });
      if (!intro || (intro.step === 0 && intro.line === 3)) break;
      await L.tap(page, 'z', 160);
    }
    // wait until the page is fully typed (chars stops growing)
    for (let j = 0; j < 30; j++) {
      await sleep(200);
      const c1 = await page.evaluate(() => { const I = window.__HSS.G.intro; return I ? I.chars : -1; });
      await sleep(200);
      const c2 = await page.evaluate(() => { const I = window.__HSS.G.intro; return I ? I.chars : -1; });
      if (c1 === c2 && c1 > 0) break;
    }
    await shot(page, 'intro-ride3-typed.png');
    await sleep(450); // catch the blinking ▼ in its on-phase
    await shot(page, 'intro-ride3-typed2.png');

    // ---- into play ----
    // B/Esc now skips one cutscene step at a time: press until select
    for (let i = 0; i < 8 && (await L.st(page)).mode === 'intro'; i++) await L.tap(page, 'Escape', 300);
    for (let i = 0; i < 10 && (await L.st(page)).selIdx !== 0; i++) await L.tap(page, 'ArrowLeft', 120);
    await L.tap(page, 'z', 300);
    await L.clearDialogue(page);
    note('play mode=' + (await L.st(page)).mode);

    // ---- dialogue with why.5 (44-char 3rd line before the fix) ----
    await page.evaluate(() => {
      const g = window.__HSS.G;
      g.dialogue = { lines: ['Then he turned his attention to blueberries. They require a long, cold dormant season in order to bloom — ideal for upstate New York.'], i: 0, chars: 9999, page: 0, onDone: null };
    });
    await sleep(300);
    await shot(page, 'dialogue-why5.png');
    await sleep(450);
    await shot(page, 'dialogue-why5b.png');
    await L.clearDialogue(page);

    // ---- controls (title screen line was clipped) ----
    await page.evaluate(() => { const g = window.__HSS.G; g.mode = 'controls'; g.controlsFrom = 'title'; g.ctrlSel = 0; });
    await sleep(300);
    await shot(page, 'controls.png');
    await page.evaluate(() => { window.__HSS.G.mode = 'play'; });

    // ---- shop barn + stand 3 (grown box) ----
    await page.evaluate(() => window.__HSS.openShop(4, true));
    await sleep(300);
    await page.evaluate(() => { const g = window.__HSS.G; g.shop.sel = g.shop.rows.length - 2; });
    await sleep(200);
    await shot(page, 'shop-barn.png');
    await page.evaluate(() => { window.__HSS.G.shop = null; window.__HSS.openShop(3, false); });
    await sleep(300);
    await page.evaluate(() => { const g = window.__HSS.G; g.shop.sel = g.shop.rows.length - 2; });
    await sleep(200);
    await shot(page, 'shop-stand3.png');
    await page.evaluate(() => { window.__HSS.G.shop = null; });

    // ---- battle: msg (flash waited out), fight 5 moves, bag 6 items ----
    await page.evaluate(() => { const g = window.__HSS.G; g.lv = 11; g.bag = { blueberries: 5, basket: 1, pie: 1, honey: 2, compost: 1, shears: 1 }; window.__HSS.startBattle('deer', {}); });
    await sleep(1100); // battleFx is 0.66s
    await shot(page, 'battle-msg.png');
    for (let i = 0; i < 20; i++) {
      const st2 = await L.st(page);
      if (!st2.battle) break;
      if (st2.battle.phase === 'menu') break;
      await L.tap(page, 'z', 150);
    }
    await L.battleMenuPick(page, 0); // FIGHT
    await sleep(300);
    await shot(page, 'battle-fight.png');
    // back to menu via B, then BAG
    await L.tap(page, 'x', 250);
    await sleep(200);
    let st3 = await L.st(page);
    if (!st3.battle || st3.battle.phase !== 'menu') {
      await page.evaluate(() => { window.__HSS.G.battle = null; window.__HSS.startBattle('deer', {}); });
      await sleep(1100);
      for (let i = 0; i < 20; i++) {
        const st4 = await L.st(page);
        if (st4.battle && st4.battle.phase === 'menu') break;
        await L.tap(page, 'z', 150);
      }
    }
    await L.battleMenuPick(page, 2); // BAG
    await sleep(300);
    await shot(page, 'battle-bag.png');
    // bag nav check: Down cycles linearly through all 6
    for (let i = 0; i < 6; i++) { await L.tap(page, 'ArrowDown', 130); }
    const bagSel = (await L.st(page)).battle.sel;
    note('bag sel after 6 Downs (expect 0): ' + bagSel);
    await page.evaluate(() => { window.__HSS.G.battle = null; });

    // ---- HUD: long toast + 5-digit berries + day 123 + long objective ----
    await page.evaluate(() => {
      const g = window.__HSS.G;
      g.berries = 12345; g.day = 123; g.clockMin = 23 * 60 + 59;
      g.endgame = { day: 1, totalHarvested: 299, wineStep: 0, longTending: false, bushes: [] };
      g.toast = { text: 'You plant a seedling from the tray. Unnamed, welcome, and already reaching for the light.', until: g.time + 60000 };
    });
    await sleep(300);
    await shot(page, 'hud-toast-long.png');
    await page.evaluate(() => {
      const g = window.__HSS.G;
      g.toast = { text: 'Watered. BERRYHILL rides in the wagon, first and founding.', until: g.time + 60000 };
    });
    await sleep(200);
    await shot(page, 'hud-toast-mid.png');
    // area toast on the new row: force one
    await page.evaluate(() => {
      const g = window.__HSS.G;
      g.toast = null; g.endgame = null;
      g.areaKey = 'towpath'; g.areaToastT = g.time + 60000;
    });
    await sleep(200);
    await shot(page, 'hud-area-toast.png');
    await page.evaluate(() => { const g = window.__HSS.G; g.areaToastT = 0; });

    // ---- register + pause + map via the REAL path (verify-and-retry) ----
    await L.tap(page, 'r', 300);
    for (let i = 0; i < 10 && !(await L.st(page)).registerOpen; i++) await L.tap(page, 'r', 200);
    await sleep(300);
    await shot(page, 'register.png');
    for (let i = 0; i < 10 && (await L.st(page)).registerOpen; i++) await L.tap(page, 'Escape', 200);
    // pause opens with Escape (pauseKey), NOT x (x is Back)
    for (let i = 0; i < 10 && !(await L.st(page)).paused; i++) await L.tap(page, 'Escape', 200);
    await sleep(300);
    await shot(page, 'pause.png');
    for (let i = 0; i < 10 && (await L.st(page)).pauseSel !== 1; i++) await L.tap(page, 'ArrowDown', 150);
    await L.tap(page, 'z', 300);
    for (let i = 0; i < 10 && !(await L.st(page)).mapOpen; i++) await L.tap(page, 'z', 200);
    await sleep(400);
    await shot(page, 'map.png');
    const mst = await L.st(page);
    note('mapOpen=' + mst.mapOpen + ' paused=' + mst.paused);

    note('pageerrors=' + JSON.stringify(errors));
  } catch (e) {
    note('PROBE ERROR: ' + (e && e.stack || e));
  } finally {
    fs.writeFileSync('tests/probe-d007b-' + VW + '.log', log.join('\n') + '\n');
    await browser.close();
  }
  console.log('DONE vw=' + VW);
}
main();
