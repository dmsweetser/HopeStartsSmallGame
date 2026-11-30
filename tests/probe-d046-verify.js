// probe-d046-verify.js — D-046: field journal + ambient wildlife + novel plants.
// A) novel plants: 12 kinds x 3, all walkable, near a path, clear of sites/stands/thieves.
// B) walk onto a novel plant: first find of a kind shows the journal note dialogue;
//    a second find of the same kind is a toast; totalGather (the 96) is untouched.
// C) journal: opens from the pause menu (7 options, index 4); sections switch;
//    a real HOPE rescue, a cow greeting, and a stand visit all appear as entries.
// D) wildlife: 14 birds / 16 butterflies / 10 fish; a bird flushes on approach and
//    lands elsewhere; nothing blocks movement and no battle opens near wildlife.
// E) migration: an old save (no novel field, with a rescue + a greeting) loads with
//    the journal entries derived and the novel section empty.
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, teleport, shot, newGameViaUI, ev, clearDialogue, approachTile, tap, choose, saveRaw } = lib;
const KIND_NOTES = { raspberry: "Thriving, from Frank's small plot." };

async function novelState(page) {
  return ev(page, () => {
    const H = window.__HSS, g = H.G;
    return (g.novel || []).map(n => ({
      id: n.id, kind: n.kind, x: n.x, y: n.y, found: !!g.novelFound[n.id],
      tile: H.tileAt(n.x, n.y), solid: H.isSolidTile(n.x, n.y),
    }));
  });
}
async function wildlifeState(page) {
  return ev(page, () => {
    const H = window.__HSS, g = H.G, w = g.wildlife || { birds: [], butterflies: [], fish: [] };
    return {
      birds: w.birds.map(b => ({ x: b.x, y: b.y, state: b.state, tile: H.tileAt(b.x, b.y), solid: H.isSolidTile(b.x, b.y) })),
      butterflies: w.butterflies.map(b => ({ x: b.x, y: b.y, tile: H.tileAt(b.x, b.y) })),
      fish: w.fish.map(f => ({ x: f.x, y: f.y, tile: H.tileAt(f.x, f.y) })),
    };
  });
}
async function dialogueLine(page) {
  return ev(page, () => {
    const g = window.__HSS.G;
    if (!g.dialogue) return null;
    return g.dialogue.lines[g.dialogue.i];
  });
}
async function journalState(page) {
  return ev(page, () => {
    const H = window.__HSS;
    return {
      open: !!H.G.journalOpen, sec: H.G.journalSec,
      sec0: H.journalRows(0), sec1: H.journalRows(1), sec2: H.journalRows(2), sec3: H.journalRows(3),
    };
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

    // ---- A) novel plants ----
    const novel = await novelState(page);
    check('A: 36 novel plants (12 kinds x 3)', novel.length === 36, 'got ' + novel.length);
    const kinds = {};
    for (const n of novel) kinds[n.kind] = (kinds[n.kind] || 0) + 1;
    check('A: 3 of each of the 12 kinds', Object.keys(kinds).length === 12 && Object.values(kinds).every(c => c === 3),
      JSON.stringify(kinds));
    check('A: all on grass/meadow/wood', novel.every(n => '.MW'.indexOf(n.tile) >= 0), novel.filter(n => '.MW'.indexOf(n.tile) < 0).slice(0, 3).map(n => n.kind + '@' + n.x + ',' + n.y + ':' + n.tile).join(' '));
    check('A: none on a solid tile', novel.every(n => !n.solid));
    const nearPath = await ev(page, () => {
      const H = window.__HSS, g = H.G;
      return g.novel.every(n => {
        for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
          const t = H.tileAt(n.x + dx, n.y + dy); if (t === '-' || t === '=') return true;
        }
        return false;
      });
    });
    check('A: every novel plant within 6 of a path tile', nearPath);
    const clearances = await ev(page, () => {
      const g = window.__HSS.G;
      for (const n of g.novel) {
        for (const s of g.sites) if (Math.abs(s.x - n.x) + Math.abs(s.y - n.y) < 6) return 'site ' + s.name;
        for (const sd of g.stands) if (Math.abs(sd.x - n.x) + Math.abs(sd.y - n.y) < 6) return 'stand';
        for (const t of g.thieves) if (Math.abs(t.x - n.x) + Math.abs(t.y - n.y) < 4) return 'thief';
        if (Math.abs(n.x - 245) < 6 && Math.abs(n.y - 195) < 6) return 'stag crossing';
        if (Math.abs(n.x - 215) < 6 && Math.abs(n.y - 252) < 6) return 'barber crossing';
      }
      return null;
    });
    check('A: clear of sites/stands/thieves/boss crossings', clearances === null, clearances || '');

    // ---- D) wildlife placement ----
    const wl = await wildlifeState(page);
    check('D: 14 birds', wl.birds.length === 14, 'got ' + wl.birds.length);
    check('D: 16 butterflies', wl.butterflies.length === 16, 'got ' + wl.butterflies.length);
    check('D: 10 fish', wl.fish.length === 10, 'got ' + wl.fish.length);
    check('D: birds on grass/meadow, none solid', wl.birds.every(b => '.M'.indexOf(b.tile) >= 0 && !b.solid));
    check('D: butterflies on meadow', wl.butterflies.every(b => b.tile === 'M'));
    check('D: fish on water', wl.fish.every(f => f.tile === '~'));

    // ---- D) bird flush ----
    const b0 = wl.birds[0];
    const ap0 = await approachTile(page, b0.x, b0.y);
    await teleport(page, ap0.x, ap0.y);
    await sleep(600);
    let bState = await ev(page, () => window.__HSS.G.wildlife.birds[0].state);
    check('D: bird flushes when approached', bState === 'fly', 'state=' + bState);
    let sb = await st(page);
    check('D: no battle opens near the bird', !sb.battle);
    await sleep(3200);
    const bAfter = await ev(page, () => {
      const b = window.__HSS.G.wildlife.birds[0];
      return { state: b.state, x: b.x, y: b.y };
    });
    check('D: bird lands again after ~2.5s', bAfter.state === 'perch', 'state=' + bAfter.state);
    check('D: bird landed somewhere new', bAfter.x !== b0.x || bAfter.y !== b0.y, JSON.stringify(bAfter) + ' was ' + b0.x + ',' + b0.y);
    // walk through the bird's tile: no block, no battle
    await teleport(page, bAfter.x, bAfter.y);
    await sleep(400);
    sb = await st(page);
    check('D: standing on a bird tile is fine', !sb.battle && sb.tx === bAfter.x && sb.ty === bAfter.y);

    // ---- B) novel finds ----
    const rasp = novel.filter(n => n.kind === 'raspberry');
    await teleport(page, rasp[0].x, rasp[0].y);
    await sleep(400);
    let line = await dialogueLine(page);
    check('B: first raspberry shows its journal note', line === KIND_NOTES.raspberry, 'got: ' + line);
    await clearDialogue(page);
    let nv = await novelState(page);
    check('B: first raspberry recorded found', nv.find(n => n.id === rasp[0].id).found);
    let total = await ev(page, () => window.__HSS.totalGather());
    check('B: totalGather still 0 (novel finds do not count to the 96)', total === 0, 'total=' + total);
    await teleport(page, rasp[1].x, rasp[1].y);
    await sleep(400);
    s = await st(page);
    check('B: second raspberry is a toast, not dialogue', !s.dialogue && (s.toast || '').indexOf('Raspberry') >= 0, 'toast=' + s.toast);
    nv = await novelState(page);
    check('B: two raspberry nodes found', nv.filter(n => n.found).length === 2);
    const kindsFound = await ev(page, () => window.__HSS.novelKindsFound());
    check('B: one kind found in the journal', Object.keys(kindsFound).length === 1 && kindsFound.raspberry, JSON.stringify(kindsFound));

    // ---- C) journal: real HOPE rescue + cow greeting + stand visit ----
    const hope = await ev(page, () => {
      const s = window.__HSS.G.sites.find(x => x.name === 'HOPE');
      return { x: s.x, y: s.y };
    });
    const hap = await approachTile(page, hope.x, hope.y);
    await teleport(page, hap.x, hap.y);
    await sleep(300);
    await tap(page, 'z', 250); // start rescue dialogue
    await sleep(300);
    await clearDialogue(page); // find lines
    await sleep(200);
    let chose = await choose(page, 0); // clear the weeds
    check('C: HOPE tend step 1 chosen', chose);
    await sleep(300);
    await clearDialogue(page);
    await sleep(200);
    chose = await choose(page, 0); // water her well
    check('C: HOPE tend step 2 chosen', chose);
    await sleep(400);
    await clearDialogue(page);
    await sleep(200);
    s = await st(page);
    check('C: HOPE rescued for real', s.rescues === 1 && s.rescueNames.includes('HOPE'), 'rescues=' + s.rescues);
    const cowLine = await greetAt(page, 674, 205);
    check('C: cow says Moo.', cowLine === 'Moo.', 'got: ' + cowLine);
    await clearDialogue(page);
    // visit the Deerbrook stand: walk up, open the shop, close it
    const stand0 = await ev(page, () => { const s = window.__HSS.G.stands[0]; return { x: s.x, y: s.y }; });
    const sap = await approachTile(page, stand0.x, stand0.y);
    await teleport(page, sap.x, sap.y);
    await sleep(300);
    await tap(page, 'z', 250);
    await sleep(300);
    s = await st(page);
    check('C: stand shop opens', !!s.shop, 'shop=' + JSON.stringify(s.shop));
    await tap(page, 'x', 250);
    await sleep(300);
    const standVisited = await ev(page, () => window.__HSS.G.stands[0].visited);
    check('C: stand marked visited', standVisited);

    // ---- C) journal UI ----
    await tap(page, 'Escape', 250); // pause
    await sleep(250);
    s = await st(page);
    check('C: paused', s.paused);
    await shot(page, 'd046-pause.png');
    for (let i = 0; i < 4; i++) await tap(page, 'ArrowDown', 120); // pauseSel 4 = Field Journal
    s = await st(page);
    check('C: pauseSel 4 is the journal (7 options)', s.pauseSel === 4, 'pauseSel=' + s.pauseSel);
    await tap(page, 'z', 300);
    await sleep(300);
    let j = await journalState(page);
    check('C: journal opens', j.open && j.sec === 0);
    check('C: journal sec 0 shows HOPE found', j.sec0.find(r => r.name === 'HOPE').found);
    check('C: journal sec 0 shows HOPE note', j.sec0.find(r => r.name === 'HOPE').note === 'First of the twelve, from a windowsill.');
    check('C: journal sec 0 shows LAMPLIGHT not yet', !j.sec0.find(r => r.name === 'LAMPLIGHT').found);
    check('C: journal sec 0 wild line counts 0/84', j.sec0.find(r => r.name === 'Wild Blueberries').note === '0/84 gathered');
    check('C: journal sec 1 shows Cow 1/7 found', j.sec1.find(r => r.name === 'Cow 1/7').found);
    check('C: journal sec 1 shows Moose 0/6 not yet', !j.sec1.find(r => r.name === 'Moose 0/6').found);
    check('C: journal sec 2 shows Home + Deerbrook Stand found', j.sec2.find(r => r.name === 'Home').found && j.sec2.find(r => r.name === 'Deerbrook Stand').found);
    check('C: journal sec 2 shows The Barn not yet', !j.sec2.find(r => r.name === 'The Barn').found);
    check('C: journal sec 3 shows Raspberry found', j.sec3.find(r => r.name === 'Raspberry').found);
    check('C: journal sec 3 shows Forsythia not yet', !j.sec3.find(r => r.name === 'Forsythia').found);
    await shot(page, 'd046-journal-twelve.png');
    await tap(page, 'ArrowRight', 150);
    await tap(page, 'ArrowRight', 150);
    await tap(page, 'ArrowRight', 150); // sec 3: From the Novel
    await sleep(200);
    j = await journalState(page);
    check('C: journal sections switch to 3', j.sec === 3, 'sec=' + j.sec);
    await shot(page, 'd046-journal-novel.png');
    await tap(page, 'x', 250); // back to pause
    await sleep(250);
    j = await journalState(page);
    s = await st(page);
    check('C: journal closes back to pause at sel 4', !j.open && s.paused && s.pauseSel === 4, 'paused=' + s.paused + ' sel=' + s.pauseSel);

    // ---- E) migration: old save without the novel field ----
    const raw = await saveRaw(page);
    const old = JSON.parse(raw);
    delete old.novel;
    check('E: save carries rescues + greetings', !!old.rescues && !!old.rescues.HOPE && !!old.greeted, JSON.stringify(Object.keys(old)));
    const { browser: b2, page: p2, errors: e2 } = await launch({ viewport: { width: 360, height: 780 }, touch: true, seedSave: JSON.stringify(old) });
    try {
      await sleep(600);
      let s2 = await st(p2);
      check('E: title offers CONTINUE', s2.mode === 'title');
      await tap(p2, 'ArrowDown', 150); // CONTINUE
      await tap(p2, 'z', 300);
      await sleep(400);
      s2 = await st(p2);
      check('E: CONTINUE loads into play', s2.mode === 'play', 'mode=' + s2.mode);
      const m = await ev(p2, () => {
        const H = window.__HSS, g = H.G;
        return {
          novelOrder: g.novelOrder.length,
          hope: !!g.rescues.HOPE,
          cowGreeted: Object.keys(g.greeted).some(id => id.indexOf('cow') === 0),
          j0: H.journalRows(0).find(r => r.name === 'HOPE'),
          j1: H.journalRows(1).find(r => r.name === 'Cow 1/7'),
          j3found: H.journalRows(3).filter(r => r.found).length,
        };
      });
      check('E: old save migrates with no novel finds', m.novelOrder === 0, 'novelOrder=' + m.novelOrder);
      check('E: rescue survives the load', m.hope);
      check('E: greeting survives the load', m.cowGreeted);
      check('E: journal derives HOPE found from the old save', m.j0.found);
      check('E: journal derives Cow found from the old save', m.j1.found);
      check('E: journal novel section empty after migration', m.j3found === 0, 'found=' + m.j3found);
      check('E: 0 page errors on the migrated load', e2.length === 0, e2.slice(0, 3).join(' | '));
      if (e2.length) info('E errors: ' + e2.join(' | '));
    } finally {
      await b2.close();
    }

    const r = summary('d046');
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    if (errors.length) info('errors: ' + errors.join(' | '));
    process.exitCode = r.failCount ? 1 : 0;
  } finally {
    await browser.close();
  }
})();
