// D-052 VERIFY: Field Journal Animals section shows "x out of y" per kind.
// Setup greets 3 cows + 1 chicken (via the save state), then the probe
// greets a 4th cow for real and watches the count move 3/7 -> 4/7.
// Also asserts every animal row fits the 51-char / one-line layout:
// measured with the journal's own font (bold 10px Courier New) the
// full rendered line must fit the 332px available in the 376px box.
const lib = require('./lib');
const { launch, check, info, summary, sleep, shot, st, ev, tap, clearDialogue, newGameViaUI, approachTile, teleport } = lib;

async function dialogueLine(page) {
  return ev(page, () => {
    const g = window.__HSS.G;
    if (!g.dialogue) return null;
    return g.dialogue.lines[g.dialogue.i];
  });
}

// greet the animal at tile (ax,ay) for real (same helper as d046)
async function greetAt(page, ax, ay) {
  const ap = await approachTile(page, ax, ay);
  if (!ap) return null;
  await teleport(page, ap.x, ap.y);
  await sleep(350);
  await tap(page, 'z', 200);
  await sleep(250);
  return dialogueLine(page);
}

const EXPECTED = [
  { name: 'Cow 3/7', found: true },
  { name: 'Chicken 1/7', found: true },
  { name: 'Sheep 0/7', found: false },
  { name: 'Duck 0/7', found: false },
  { name: 'Goose 0/6', found: false },
  { name: 'Moose 0/6', found: false },
];

async function journalRows(page, sec) {
  return ev(page, s => window.__HSS.journalRows(s), sec);
}
async function openJournalAnimals(page) {
  await tap(page, 'Escape', 250); // pause
  await sleep(200);
  let s = await st(page);
  check('paused', s.paused);
  for (let i = 0; i < 4; i++) await tap(page, 'ArrowDown', 120); // pauseSel 4 = Field Journal
  s = await st(page);
  check('pauseSel 4 is the journal', s.pauseSel === 4, 'pauseSel=' + s.pauseSel);
  await tap(page, 'z', 250);
  await sleep(200);
  await tap(page, 'ArrowRight', 150); // sec 1: Animals
  await sleep(200);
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
    // greet 3 cows + 1 chicken via state (the greeting path itself is
    // covered by d042); pick the 4th cow as the one farthest from any
    // thief post, for the real greeting below.
    const setup = await ev(page, () => {
      const H = window.__HSS, g = H.G;
      const cows = g.animals.filter(a => a.kind === 'cow');
      cows.slice(0, 3).forEach(a => { g.greeted[a.id] = true; });
      const chk = g.animals.find(a => a.kind === 'chicken');
      g.greeted[chk.id] = true;
      let best = null, bestD = -1;
      for (const c of cows.slice(3)) {
        const d = Math.min(...g.thieves.map(t => Math.abs(t.x - c.x) + Math.abs(t.y - c.y)));
        if (d > bestD) { bestD = d; best = c; }
      }
      return { cow4: { x: best.x, y: best.y }, cow4thiefDist: bestD };
    });
    info('4th cow at ' + setup.cow4.x + ',' + setup.cow4.y + ' (nearest thief ' + setup.cow4thiefDist + ' tiles)');
    await openJournalAnimals(page);
    let rows = await journalRows(page, 1);
    check('Animals section lists all six kinds', rows.length === 6, 'got ' + rows.length);
    for (const exp of EXPECTED) {
      const r = rows.find(x => x.name === exp.name);
      check('row "' + exp.name + '" present, found=' + exp.found, !!r && r.found === exp.found, r ? JSON.stringify(r) : 'missing; rows=' + JSON.stringify(rows.map(x => x.name)));
    }
    // rendered width of every animal row, journal font. The budget is
    // the CLAMPED box, not the nominal 376: clampBox shrinks the
    // journal box to min(376, VW-12) = 304 on a 360x780 phone, so
    // the text gets 304 - 18 (margin) - 26 (leaf tick) = 260 units.
    // (D-052 finding: the old 51-char / 332-unit cap assumed the
    // unclamped box — the Twelve section already clips on this phone;
    // see the playtest log. The animal notes are trimmed to the true
    // budget here; the other sections are flagged, not rewritten.)
    const widths = await ev(page, () => {
      const H = window.__HSS, cv = document.createElement('canvas');
      const c = cv.getContext('2d');
      c.font = "bold 10px 'Courier New', monospace";
      const bw = Math.min(376, H.VW - 12);
      const avail = bw - 18 - 26;
      return { avail, rows: H.journalRows(1).map(r => {
        const line = r.name + ' — ' + (r.found ? r.note : H.TEXT.journal.notYet);
        return { name: r.name, chars: line.length, px: Math.round(c.measureText(line).width) };
      }) };
    });
    for (const w of widths.rows) {
      check('row "' + w.name + '" fits one line (' + w.chars + ' chars, ' + w.px + 'px <= ' + widths.avail + ')', w.px <= widths.avail, w.chars + ' chars / ' + w.px + 'px');
      info('  ' + w.name + ': ' + w.chars + ' chars, ' + w.px + 'px');
    }
    await shot(page, 'd052-journal-animals.png');
    await closeJournal(page);
    // greet the 4th cow for real: the count must move 3/7 -> 4/7
    const line = await greetAt(page, setup.cow4.x, setup.cow4.y);
    check('4th cow greets with Moo.', line === 'Moo.', 'got: ' + line);
    await clearDialogue(page);
    await sleep(200);
    await openJournalAnimals(page);
    rows = await journalRows(page, 1);
    const cow = rows.find(x => x.name.indexOf('Cow ') === 0);
    check('real greeting moves the count to Cow 4/7', !!cow && cow.name === 'Cow 4/7' && cow.found, cow ? cow.name : 'no Cow row');
    await shot(page, 'd052-journal-animals-4.png');
    await closeJournal(page);
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    summary('d052');
  } finally { await browser.close(); }
})();
