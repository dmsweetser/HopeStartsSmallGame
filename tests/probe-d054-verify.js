// D-054 VERIFY: Field Journal redesign — every entry is two lines
// (name over its note) so no row can clip in any section. The probe
// marks EVERYTHING found, opens each section through the real UI,
// and measures every row with the journal's own font against the
// real in-page box budget. A landscape leg checks the short-screen
// fallback (one-line rows, exactly as before) per section.
const lib = require('./lib');
const { launch, check, info, summary, sleep, shot, st, ev, tap, newGameViaUI } = lib;

async function markAllFound(page) {
  await ev(page, () => {
    const H = window.__HSS, g = H.G, T = H.TEXT;
    for (const p of T.plants) g.rescues[p.name] = true;
    for (const a of g.animals) g.greeted[a.id] = true;
    for (const s of g.stands) s.visited = true;
    g.arrived = true; g.bosses = { stag: true, barber: true };
    g.novelOrder = g.novel.map(n => n.id);
    g.novelFound = {}; g.novel.forEach(n => { g.novelFound[n.id] = true; });
  });
}

async function openJournal(page) {
  await tap(page, 'Escape', 250); // pause
  await sleep(200);
  let s = await st(page);
  check('paused', s.paused);
  for (let i = 0; i < 4; i++) await tap(page, 'ArrowDown', 120); // pauseSel 4 = Field Journal
  s = await st(page);
  check('pauseSel 4 is the journal', s.pauseSel === 4, 'pauseSel=' + s.pauseSel);
  await tap(page, 'z', 250);
  await sleep(200);
  check('journal open on sec 0', await ev(page, () => window.__HSS.G.journalOpen && window.__HSS.G.journalSec === 0));
}

async function gotoSection(page, sec) {
  const cur = await ev(page, () => window.__HSS.G.journalSec);
  const steps = (sec - cur + 4) % 4;
  for (let i = 0; i < steps; i++) { await tap(page, 'ArrowRight', 150); await sleep(150); }
  check('journal on sec ' + sec, await ev(page, () => window.__HSS.G.journalSec) === sec);
}

async function checkSection(page, sec, expectTwoLine) {
  const L = await ev(page, s => {
    const H = window.__HSS, l = H.journalLayout(s);
    return { twoLine: l.twoLine, bx: l.bx, by: l.by, bw: l.bw, bh: l.bh, pitch: l.pitch, noteDy: l.noteDy, rows: l.rows.length, VH: H.VH, VW: H.VW };
  }, sec);
  check('sec ' + sec + ' twoLine=' + expectTwoLine, L.twoLine === expectTwoLine, 'twoLine=' + L.twoLine + ' VH=' + L.VH);
  check('sec ' + sec + ' box fits the screen (bh ' + L.bh + ' <= VH-12 ' + (L.VH - 12) + ')', L.bh <= L.VH - 12, 'bh=' + L.bh + ' VH=' + L.VH);
  // every row: name fits its budget (tick reserve), note fits its
  // budget (full width), last note ends above the hint line.
  const w = await ev(page, s => {
    const H = window.__HSS, cv = document.createElement('canvas');
    const c = cv.getContext('2d');
    const l = H.journalLayout(s);
    c.font = "bold 10px 'Courier New', monospace";
    return {
      nameBudget: l.bw - 18 - 26, noteBudget: l.bw - 36,
      hintY: l.by + l.bh - 16,
      lastNoteBottom: l.by + 58 + (l.rows.length - 1) * l.pitch + l.noteDy + 10,
      rows: l.rows.map(r => ({
        name: r.name, found: r.found,
        namePx: Math.round(c.measureText(r.name).width),
        notePx: Math.round(c.measureText(r.found ? r.note : H.TEXT.journal.notYet).width),
        // fallback (one-line) rows are drawn whole: measure the line
        linePx: Math.round(c.measureText(r.name + ' — ' + (r.found ? r.note : H.TEXT.journal.notYet)).width),
      })),
    };
  }, sec);
  for (const r of w.rows) {
    check('sec ' + sec + ' name "' + r.name + '" fits (' + r.namePx + ' <= ' + w.nameBudget + ')', r.namePx <= w.nameBudget, r.namePx + 'px');
    check('sec ' + sec + ' note for "' + r.name + '" fits (' + r.notePx + ' <= ' + w.noteBudget + ')', r.notePx <= w.noteBudget, r.notePx + 'px');
    if (!L.twoLine) {
      check('sec ' + sec + ' one-line row "' + r.name + '" fits (' + r.linePx + ' <= ' + w.nameBudget + ')', r.linePx <= w.nameBudget, r.linePx + 'px');
    }
  }
  check('sec ' + sec + ' last note ends above the hint (bottom ' + w.lastNoteBottom + ' <= hint ' + w.hintY + ')', w.lastNoteBottom <= w.hintY - 4, 'bottom=' + w.lastNoteBottom + ' hintY=' + w.hintY);
  info('sec ' + sec + ': ' + w.rows.length + ' rows, box ' + L.bw + 'x' + L.bh + ', worst name ' +
    Math.max(...w.rows.map(r => r.namePx)) + 'px, worst note ' + Math.max(...w.rows.map(r => r.notePx)) + 'px');
  return w;
}

async function closeJournal(page) {
  await tap(page, 'x', 250); // back to pause at sel 4
  await sleep(200);
  let s = await st(page);
  check('journal closes back to pause at sel 4', !await ev(page, () => window.__HSS.G.journalOpen) && s.paused && s.pauseSel === 4);
  await tap(page, 'Escape', 250); // resume play
  await sleep(200);
  s = await st(page);
  check('back in play', s.mode === 'play' && !s.paused, 'mode=' + s.mode + ' paused=' + s.paused);
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    let s = await st(page);
    check('in play after new game', s.mode === 'play');
    await markAllFound(page);
    // Animals rows keep their D-052 counts, now all greeted.
    const animals = await ev(page, () => window.__HSS.journalRows(1).map(r => r.name));
    for (const exp of ['Cow 7/7', 'Chicken 7/7', 'Sheep 7/7', 'Duck 7/7', 'Goose 6/6', 'Moose 6/6']) {
      check('Animals row still reads "' + exp + '"', animals.includes(exp), 'rows=' + JSON.stringify(animals));
    }
    await openJournal(page);
    const shots = ['d054-journal-twelve.png', 'd054-journal-animals.png', 'd054-journal-places.png', 'd054-journal-novel.png'];
    for (let sec = 0; sec < 4; sec++) {
      await gotoSection(page, sec);
      await checkSection(page, sec, true);
      await shot(page, shots[sec]);
    }
    await closeJournal(page);
    check('0 page errors (portrait)', errors.length === 0, errors.slice(0, 3).join(' | '));
    summary('d054-portrait');
  } finally { await browser.close(); }

  // Landscape leg: short screen — the two-line layout fits only
  // the short sections; Twelve/Novel fall back to one-line rows.
  const lb = await launch({ viewport: { width: 780, height: 360 }, touch: true, clearSave: true });
  try {
    const page2 = lb.page;
    await sleep(600);
    await newGameViaUI(page2, 0);
    await markAllFound(page2);
    await openJournal(page2);
    // per-section fallback: Animals (6 rows) and Places (8) fit
    // two-line even here; Twelve (13) and Novel (12) do not.
    await gotoSection(page2, 0);
    await checkSection(page2, 0, false);
    await shot(page2, 'd054-journal-twelve-landscape.png');
    await gotoSection(page2, 1);
    await checkSection(page2, 1, true);
    await gotoSection(page2, 3);
    await checkSection(page2, 3, false);
    // and the one-line rows still fit the wider landscape box:
    // longest one-line row is 324 units, budget is bw-44.
    const fit = await ev(page2, () => {
      const H = window.__HSS, cv = document.createElement('canvas');
      const c = cv.getContext('2d');
      c.font = "bold 10px 'Courier New', monospace";
      const l = H.journalLayout(0);
      let worst = 0;
      for (const r of l.rows) worst = Math.max(worst, c.measureText(r.name + ' — ' + (r.found ? r.note : H.TEXT.journal.notYet)).width);
      return { worst: Math.round(worst), budget: l.bw - 18 - 26 };
    });
    check('landscape one-line rows fit the wider box (' + fit.worst + ' <= ' + fit.budget + ')', fit.worst <= fit.budget);
    await closeJournal(page2);
    check('0 page errors (landscape)', lb.errors.length === 0, lb.errors.slice(0, 3).join(' | '));
    summary('d054-landscape');
  } finally { await lb.browser.close(); }
})();
