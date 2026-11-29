// t07 — systems: pause menu + map fog (incl. persistence), save/continue
// round-trip, music toggle persistence, old-save migration (pre-zoom,
// zoom2, unstick into a solid tile, missing fog bitset).
const L = require('./lib');

async function pausePick(page, idx) {
  for (let t = 0; t < 12; t++) {
    const s = await L.st(page);
    if (!s.paused) return false;
    if (s.pauseSel === idx) { await L.tap(page, 'z', 200); return true; }
    await L.tap(page, 'ArrowDown', 120);
  }
  return false;
}
async function openPause(page) {
  await L.tap(page, 'Escape', 250);
  const s = await L.st(page);
  return s.paused === true;
}

(async () => {
  // ---------- pause menu: every entry ----------
  {
    const { browser, page, errors } = await L.launch({ clearSave: true });
    await L.newGameViaUI(page, 0);
    L.check('systems: Escape opens the pause menu', await openPause(page));
    await L.shot(page, 't07-pause.png');
    // Resume
    L.check('systems: pause Resume closes the menu', await pausePick(page, 0) && !(await L.st(page)).paused);
    // Map
    L.check('systems: pause Map opens the valley map', await openPause(page) && await pausePick(page, 1) && (await L.st(page)).mapOpen === true);
    let s = await L.st(page);
    L.check('systems: map fog is lit around the spawn', s.visitedCount > 0, 'visited=' + s.visitedCount);
    await L.shot(page, 't07-map.png');
    const before = s.visitedCount;
    await L.tap(page, 'Escape', 250); // back to pause
    s = await L.st(page);
    L.check('systems: Escape from the map returns to pause', s.mapOpen === false && s.paused === true);
    // walk far west: fog must grow
    await pausePick(page, 0);
    await L.teleport(page, 600, 210);
    await L.walkTo(page, 595, 210, { timeout: 20000 });
    s = await L.st(page);
    L.check('systems: walking lights more map fog', s.visitedCount > before, before + '->' + s.visitedCount);
    // Register from pause
    L.check('systems: pause Register opens the register', await openPause(page) && await pausePick(page, 2) && (await L.st(page)).registerOpen === true);
    await L.tap(page, 'r', 250);
    s = await L.st(page);
    L.check('systems: R closes the register', s.registerOpen === false);
    // Controls from pause; music toggle persists in localStorage
    L.check('systems: pause Controls opens the controls screen', await openPause(page) && await pausePick(page, 3));
    const musicBefore = (await L.st(page)).musicOn;
    await L.tap(page, 'ArrowRight', 200); // ctrlSel 0 = music toggle
    await L.sleep(200);
    const musicAfter = (await L.st(page)).musicOn;
    const stored = await L.ev(page, () => localStorage.getItem('hss-music'));
    L.check('systems: music toggle flips and persists to localStorage', musicAfter !== musicBefore && stored === (musicAfter ? '1' : '0'), musicBefore + '->' + musicAfter + ' stored=' + stored);
    await L.shot(page, 't07-controls.png');
    await L.tap(page, 'x', 250); // back from controls -> pause
    s = await L.st(page);
    L.check('systems: leaving controls returns to pause', s.paused === true);
    // Save & Quit
    L.check('systems: Save & Quit returns to the title', await pausePick(page, 4) && (await L.st(page)).mode === 'title');
    const hasSave = await L.ev(page, () => !!localStorage.getItem('hss-save-v1'));
    L.check('systems: Save & Quit wrote a save', hasSave);
    L.check('systems: no errors in the pause run', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---------- save / continue round-trip + music persistence across reload ----------
  {
    const { browser, page, errors } = await L.launch({ clearSave: true });
    await L.newGameViaUI(page, 0);
    await L.ev(page, () => { const H = window.__HSS; H.G.berries = 123; H.G.lv = 3; H.G.xp = 40; H.saveGame(true); });
    const snap = await L.saveRaw(page);
    // music off, then reload the page in the same browser: toggle must survive
    await openPause(page);
    await pausePick(page, 3); // controls
    const m0 = (await L.st(page)).musicOn;
    if (m0) { await L.tap(page, 'ArrowRight', 200); await L.sleep(200); }
    L.check('systems: music is off before reload', (await L.st(page)).musicOn === false);
    await page.reload();
    await page.waitForFunction(() => window.__HSS && window.__HSS.G.worldReady, null, { timeout: 30000 });
    await L.sleep(400);
    L.check('systems: music stays off after a page reload', (await L.st(page)).musicOn === false);
    // continue from the saved game
    let s = await L.st(page);
    L.check('systems: title shows after reload with a save present', s.mode === 'title');
    for (let i = 0; i < 6 && (await L.st(page)).titleSel !== 1; i++) await L.tap(page, 'ArrowDown', 120);
    await L.tap(page, 'z', 300);
    await L.clearDialogue(page);
    s = await L.st(page);
    L.check('systems: CONTINUE restores berries / level / xp', s.mode === 'play' && s.berries === 123 && s.lv === 3 && s.xp === 40,
      'mode=' + s.mode + ' berries=' + s.berries + ' lv=' + s.lv + ' xp=' + s.xp);
    L.check('systems: no errors in the continue run', errors.length === 0, errors.join(' | '));
    await browser.close();

    // ---------- old-save migration ----------
    const base = JSON.parse(snap);
    // (a) pre-zoom save: 16px units, no zoom flags
    const preZoom = JSON.parse(JSON.stringify(base));
    delete preZoom.zoom3; delete preZoom.zoom2;
    preZoom.px = Math.round(preZoom.px / 3); preZoom.py = Math.round(preZoom.py / 3);
    preZoom.restX = Math.round(preZoom.restX / 3); preZoom.restY = Math.round(preZoom.restY / 3);
    // (b) zoom2 save: 32px units
    const zoom2 = JSON.parse(JSON.stringify(base));
    delete zoom2.zoom3; zoom2.zoom2 = true;
    zoom2.px = Math.round(zoom2.px / 1.5); zoom2.py = Math.round(zoom2.py / 1.5);
    zoom2.restX = Math.round(zoom2.restX / 1.5); zoom2.restY = Math.round(zoom2.restY / 1.5);
    // (c) unstick: position inside the solid HOPE bush tile (684,206)
    const stuck = JSON.parse(JSON.stringify(base));
    stuck.px = 684 * 48 + 24; stuck.py = 206 * 48 + 47;
    // (d) no fog bitset at all
    const noFog = JSON.parse(JSON.stringify(base));
    delete noFog.visited;
    const cases = [
      ['pre-zoom (16px units)', JSON.stringify(preZoom)],
      ['zoom2 (32px units)', JSON.stringify(zoom2)],
      ['position inside a solid tile (unstick)', JSON.stringify(stuck)],
      ['no fog bitset (fog migration)', JSON.stringify(noFog)],
    ];
    for (const [name, raw] of cases) {
      const { browser: b2, page: p2, errors: e2 } = await L.launch({ seedSave: raw });
      let s2 = await L.st(p2);
      let ok = false, detail = '';
      if (s2.mode !== 'title') { detail = 'mode=' + s2.mode; }
      else {
        for (let i = 0; i < 6 && (await L.st(p2)).titleSel !== 1; i++) await L.tap(p2, 'ArrowDown', 120);
        await L.tap(p2, 'z', 300);
        await L.clearDialogue(p2);
        s2 = await L.st(p2);
        const free = await L.ev(p2, () => { const g = window.__HSS.G; return !window.__HSS.boxSolid(g.px, g.py); });
        if (name.startsWith('pre-zoom') || name.startsWith('zoom2')) {
          // migrated position must land within a tile of the original spot
          const d = Math.hypot(s2.px - base.px, s2.py - base.py);
          ok = s2.mode === 'play' && d < 48 && free;
          detail = 'dist=' + Math.round(d) + ' free=' + free;
        } else if (name.startsWith('position')) {
          ok = s2.mode === 'play' && free && !(s2.tx === 684 && s2.ty === 206);
          detail = 'tile=' + s2.tx + ',' + s2.ty + ' free=' + free;
        } else {
          ok = s2.mode === 'play' && s2.visitedCount > 0 && free;
          detail = 'visited=' + s2.visitedCount + ' free=' + free;
        }
      }
      L.check('systems: migration — ' + name + ' loads to a sane state', ok, detail + ' errors=' + e2.length);
      L.check('systems: migration — ' + name + ' has no page errors', e2.length === 0, e2.join(' | '));
      await b2.close();
    }
    // (e) corrupt save: garbage JSON must not crash the title
    {
      const { browser: b3, page: p3, errors: e3 } = await L.launch({ seedSave: '{"lead":"frank",broken' });
      const s3 = await L.st(p3);
      L.check('systems: corrupt save JSON still reaches the title', s3.mode === 'title', 'mode=' + s3.mode);
      L.check('systems: corrupt save has no page errors', e3.length === 0, e3.join(' | '));
      await b3.close();
    }
  }

  L.summary('t07');
  process.exit(0);
})().catch(e => { console.log('FATAL ' + e.stack); process.exit(1); });
