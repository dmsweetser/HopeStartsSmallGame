// t08 — viewports: framed layout + deck placement + no clipped panels at
// 390x844 portrait, 844x390 landscape, 360x780 portrait, 1280x800 desktop.
// Screenshots land in tests/shots/ for visual review after the run.
const L = require('./lib');

const VIEWPORTS = [
  { name: 'phone-portrait', viewport: { width: 390, height: 844 }, landscape: false },
  { name: 'phone-landscape', viewport: { width: 844, height: 390 }, landscape: true },
  { name: 'small-portrait', viewport: { width: 360, height: 780 }, landscape: false },
  { name: 'desktop', viewport: { width: 1280, height: 800 }, landscape: false },
];

async function layoutCheck(page, vp) {
  const lay = await L.ev(page, () => {
    const q = s => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    return {
      vw: window.innerWidth, vh: window.innerHeight,
      unit: q('#unit'), bezel: q('#bezel'), screen: q('#screenwrap'), canvas: q('#game'),
      deck: q('#deck'), stick: q('#stick'), btna: q('#btna'), btnb: q('#btnb'), menubtn: q('#menubtn'),
    };
  });
  return lay;
}

(async () => {
  for (const vp of VIEWPORTS) {
    const { browser, page, errors } = await L.launch({ clearSave: true, viewport: vp.viewport });
    const tag = vp.name;
    // title + layout geometry
    let lay = await layoutCheck(page, vp);
    L.check(tag + ': canvas sits inside the bezel/screen wrap', !!lay.canvas && !!lay.screen && lay.canvas.x >= lay.screen.x && lay.canvas.y >= lay.screen.y && lay.canvas.x + lay.canvas.w <= lay.screen.x + lay.screen.w + 1 && lay.canvas.y + lay.canvas.h <= lay.screen.y + lay.screen.h + 1,
      JSON.stringify({ canvas: lay.canvas, screen: lay.screen }));
    if (vp.landscape) {
      L.check(tag + ': landscape deck flanks the screen (stick left, A/B right)', lay.stick && lay.btna && lay.stick.x + lay.stick.w <= lay.screen.x + 2 && lay.btna.x >= lay.screen.x + lay.screen.w - 2,
        JSON.stringify({ stick: lay.stick, btna: lay.btna, screen: lay.screen }));
    } else {
      L.check(tag + ': portrait deck sits beneath the screen', lay.deck && lay.deck.y >= lay.screen.y + lay.screen.h - 2 && lay.stick && lay.stick.y >= lay.screen.y + lay.screen.h - 2,
        JSON.stringify({ deck: lay.deck, stick: lay.stick, screen: lay.screen }));
    }
    L.check(tag + ': all controls are inside the viewport', [lay.stick, lay.btna, lay.btnb, lay.menubtn].every(b => b && b.x >= 0 && b.y >= 0 && b.x + b.w <= lay.vw + 1 && b.y + b.h <= lay.vh + 1),
      JSON.stringify({ stick: lay.stick, btna: lay.btna, btnb: lay.btnb, menubtn: lay.menubtn, vw: lay.vw, vh: lay.vh }));
    await L.shotPage(page, 't08-' + tag + '-title.png');
    // cutscene: start new game, screenshot mid-intro (step 2)
    let s = await L.st(page);
    for (let i = 0; i < 6 && (await L.st(page)).titleSel !== 0; i++) await L.tap(page, 'ArrowUp', 120);
    await L.tap(page, 'z', 250);
    s = await L.st(page);
    L.check(tag + ': intro starts on NEW GAME', s.mode === 'intro', 'mode=' + s.mode);
    await L.ev(page, () => { const H = window.__HSS; H.G.intro.step = 2; H.G.intro.line = 0; H.G.intro.t = 0; });
    await L.sleep(600);
    await L.shotPage(page, 't08-' + tag + '-intro.png');
    // select screen
    await L.tap(page, 'Escape', 300);
    s = await L.st(page);
    L.check(tag + ': intro skips to select', s.mode === 'select', 'mode=' + s.mode);
    await L.shotPage(page, 't08-' + tag + '-select.png');
    await L.tap(page, 'z', 300);
    await L.clearDialogue(page);
    s = await L.st(page);
    L.check(tag + ': game starts from select', s.mode === 'play', 'mode=' + s.mode);
    await L.shotPage(page, 't08-' + tag + '-overworld.png');
    // battle screen
    await L.ev(page, () => { const H = window.__HSS; H.G.hp = H.alvinMaxHp(); H.startBattle('beetle', {}); });
    await L.battleToMenu(page);
    await L.shotPage(page, 't08-' + tag + '-battle.png');
    await L.fightBattle(page, async () => ({ move: 0 }), 30);
    await L.clearDialogue(page);
    // shop at stand 0
    const stands = await L.standsList(page);
    const st0 = stands[0];
    const spots = [[st0.x, st0.y + 1], [st0.x + 1, st0.y + 1], [st0.x, st0.y - 1]];
    for (const [x, y] of spots) {
      const free = await L.ev(page, ([ax, ay]) => { const H = window.__HSS; return !H.isSolidTile(ax, ay) && !H.boxSolid(ax * 48 + 24, ay * 48 + 47); }, [x, y]);
      if (!free) continue;
      await L.teleport(page, x, y);
      await L.sleep(150);
      await L.tap(page, 'z', 250);
      s = await L.st(page);
      if (s.shop) break;
      if (s.dialogue) await L.clearDialogue(page);
    }
    s = await L.st(page);
    L.check(tag + ': shop opens at stand 0', !!s.shop, JSON.stringify(s.shop));
    if (s.shop) {
      await L.shotPage(page, 't08-' + tag + '-shop.png');
      const leaveIdx = s.shop.rows.length - 1;
      for (let t = 0; t < 16 && (await L.st(page)).shop; t++) {
        const cur = await L.st(page);
        if (!cur.shop) break;
        if (cur.shop.sel === leaveIdx) { await L.tap(page, 'z', 200); break; }
        await L.tap(page, 'ArrowDown', 120);
      }
    }
    // pause + map + register
    await L.tap(page, 'Escape', 250);
    s = await L.st(page);
    L.check(tag + ': pause opens', s.paused === true);
    await L.shotPage(page, 't08-' + tag + '-pause.png');
    for (let t = 0; t < 12 && (await L.st(page)).pauseSel !== 1; t++) await L.tap(page, 'ArrowDown', 120);
    await L.tap(page, 'z', 250);
    s = await L.st(page);
    L.check(tag + ': map opens from pause', s.mapOpen === true);
    await L.shotPage(page, 't08-' + tag + '-map.png');
    await L.tap(page, 'Escape', 250);
    // back in pause with pauseSel still 1 (Map) — the Z below must hit
    // Resume (0), not re-open the map, or R lands on the map (test bug
    // in run 1: the register check failed at all four viewports because
    // the "resume" tap re-opened the map instead)
    for (let t = 0; t < 12 && (await L.st(page)).pauseSel !== 0; t++) await L.tap(page, 'ArrowUp', 120);
    await L.tap(page, 'z', 250); // resume
    await L.tap(page, 'r', 300);
    s = await L.st(page);
    L.check(tag + ': register opens with R', s.registerOpen === true);
    await L.shotPage(page, 't08-' + tag + '-register.png');
    await L.tap(page, 'r', 250);
    L.check(tag + ': no errors (' + tag + ')', errors.length === 0, errors.join(' | '));
    await browser.close();
  }
  L.summary('t08');
  process.exit(0);
})().catch(e => { console.log('FATAL ' + e.stack); process.exit(1); });
