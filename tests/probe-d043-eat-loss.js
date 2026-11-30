// D-043 verify, part 2: bramble eating, run loss, thief in a run.
// D) bramble eating: a hurt animal next to a bramble eats (+8 HP,
//    berries stay 0, once per bramble); a full-HP animal leaves the
//    bramble alone (no eat, no toast waste).
// E) run loss: a flagged animal ends the run back on the run screen
//    (select mode "run"), journey save untouched (still Frank).
// F) thief in a run: the spot dialogue is one line (no Frank), the
//    trial fights, winning keeps the run going with the thief beaten.
// Setup: unlocks are set in-page (probe setup; greetings are verified
// by probe-d042-verify.js). Runs as the cow.
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, teleport, shot, newGameViaUI, ev, clearDialogue, battleToMenu, battleMenuPick, battleSubPick, fightBattle, tap, approachTile, saveRaw } = lib;

async function dialogueLines(page) {
  return ev(page, () => {
    const g = window.__HSS.G;
    return g.dialogue ? g.dialogue.lines.slice() : null;
  });
}
async function unlockAll(page) {
  await ev(page, () => {
    const H = window.__HSS, g = H.G;
    const seen = {};
    for (const a of g.animals) {
      seen[a.kind] = (seen[a.kind] || 0) + 1;
      if (seen[a.kind] <= 4) g.greeted[a.id] = true;
    }
    H.saveGame(true);
  });
}
async function startCowRun(page) {
  await ev(page, () => window.__HSS.startRun('cow'));
  await clearDialogue(page);
  await sleep(200);
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    await unlockAll(page);

    // D) bramble eating
    await startCowRun(page);
    let s = await st(page);
    check('D: cow run started at 34 HP', s.hp === 34, 'hp=' + s.hp);
    // find an uneaten bramble with a walkable orthogonal neighbour
    const node = await ev(page, () => {
      const H = window.__HSS, g = H.G;
      for (const n of g.forage) {
        if (g.forageDay[n.id] === g.day) continue;
        const ortho = [[0, 1], [0, -1], [1, 0], [-1, 0]].find(([dx, dy]) => !H.isSolidTile(n.x + dx, n.y + dy));
        if (ortho) return { x: n.x, y: n.y, id: n.id, ax: n.x + ortho[0], ay: n.y + ortho[1] };
      }
      return null;
    });
    check('D: found an uneaten bramble', !!node, JSON.stringify(node));
    if (node) {
      await ev(page, () => { window.__HSS.G.hp = 5; });
      await teleport(page, node.ax, node.ay);
      await sleep(700); // a few frames for the walk-over eat
      s = await st(page);
      check('D: hurt animal eats (+8 HP: 5 -> 13)', s.hp === 13, 'hp=' + s.hp);
      check('D: eating pays no berries', s.berries === 0, 'berries=' + s.berries);
      check('D: eat toast names the cow', (s.toast || '').indexOf('cow') >= 0 && (s.toast || '').indexOf('+8') >= 0, 'toast: ' + s.toast);
      await shot(page, 'd043-bramble-eat.png');
      const eaten = await ev(page, id => window.__HSS.G.forageDay[id] === window.__HSS.G.day, node.id);
      check('D: bramble marked eaten for the day', eaten);
      // same bramble again: no second eat
      await teleport(page, node.ax + 2, node.ay);
      await sleep(300);
      await teleport(page, node.ax, node.ay);
      await sleep(700);
      s = await st(page);
      check('D: no second eat from the same bramble', s.hp === 13, 'hp=' + s.hp);
      // full HP: a fresh bramble is left alone
      const node2 = await ev(page, () => {
        const H = window.__HSS, g = H.G;
        for (const n of g.forage) {
          if (g.forageDay[n.id] === g.day) continue;
          const ortho = [[0, 1], [0, -1], [1, 0], [-1, 0]].find(([dx, dy]) => !H.isSolidTile(n.x + dx, n.y + dy));
          if (ortho) return { x: n.x, y: n.y, id: n.id, ax: n.x + ortho[0], ay: n.y + ortho[1] };
        }
        return null;
      });
      check('D: found a second uneaten bramble', !!node2, JSON.stringify(node2));
      if (node2) {
        await ev(page, () => { const H = window.__HSS; H.G.hp = H.animalMaxHp(); });
        await teleport(page, node2.ax, node2.ay);
        await sleep(700);
        s = await st(page);
        const maxHp = await ev(page, () => window.__HSS.animalMaxHp());
        check('D: full-HP animal does not eat', s.hp === maxHp, 'hp=' + s.hp + '/' + maxHp);
        const eaten2 = await ev(page, id => window.__HSS.G.forageDay[id] === window.__HSS.G.day, node2.id);
        check('D: full-HP bramble stays uneaten', !eaten2);
      }
    }

    // E) run loss — read the lost lines from the battle message queue
    // (they are battleMsg lines, not G.dialogue), then let them play out
    await ev(page, () => { const g = window.__HSS.G; g.hp = 1; g.encCooldown = 0; });
    await ev(page, () => window.__HSS.startBattle('beetle', {}));
    const ph = await battleToMenu(page);
    check('E: loss battle reaches menu', ph === 'menu', 'ph=' + ph);
    // one move: the beetle answers and flags the 1-HP cow
    await battleMenuPick(page, 0); // FIGHT
    await battleSubPick(page, 0); // move 0
    await sleep(400);
    let lostLines = null;
    for (let i = 0; i < 12 && !lostLines; i++) {
      const q = await ev(page, () => { const B = window.__HSS.G.battle; return B ? B.msgQueue.slice() : null; });
      if (q && q.length === 2 && /flags/i.test(q[0])) lostLines = q;
      else if (q) await tap(page, 'z', 150);
      else await sleep(200);
    }
    check('E: run-lost dialogue shows (2 lines)', lostLines && lostLines.length === 2, JSON.stringify(lostLines));
    check('E: lost line names the cow', lostLines && /cow/i.test(lostLines[0]), lostLines && lostLines[0]);
    check('E: lost line says the run is over', lostLines && /run is over/i.test(lostLines[1]), lostLines && lostLines[1]);
    const end = await battleToMenu(page, 8000);
    check('E: lost dialogue plays out', end === 'ended', 'end=' + end);
    s = await st(page);
    check('E: loss ends the run (mode select)', s.mode === 'select', 'mode=' + s.mode);
    const selMode = await ev(page, () => window.__HSS.G.selectMode);
    check('E: back on the run screen', selMode === 'run', 'selectMode=' + selMode);
    const runGone = await ev(page, () => window.__HSS.G.run === null);
    check('E: run cleared', runGone);
    const raw = await saveRaw(page);
    check('E: journey save still Frank after the lost run', raw && JSON.parse(raw).lead === 'frank', raw ? JSON.parse(raw).lead : 'no save');

    // F) thief in a run
    await startCowRun(page);
    await ev(page, () => { window.__HSS.G.encCooldown = 0; });
    await teleport(page, 481, 234); // 3 tiles east of the post at (478,234), inside the radius
    let caught = null;
    for (let i = 0; i < 40; i++) {
      await sleep(300);
      const lines = await dialogueLines(page);
      if (lines) { caught = lines; break; }
      const sb = await st(page);
      if (sb.battle) break;
    }
    check('F: thief catches the animal (spot dialogue)', !!caught, 'caught=' + JSON.stringify(caught));
    if (caught) {
      check('F: spot dialogue is one line, no Frank', caught.length === 1 && !/FRANK/i.test(caught[0]), JSON.stringify(caught));
      await clearDialogue(page);
      await sleep(200);
      s = await st(page);
      check('F: thief trial starts', !!s.battle && s.battle.foe === 'thief', JSON.stringify(s.battle));
      const fr2 = await fightBattle(page, () => ({ move: 0 }), 60);
      check('F: won the thief trial', fr2.result === 'ended', fr2.result);
      await clearDialogue(page); // the beaten-thief line
      await sleep(200);
      const beaten = await ev(page, () => {
        const g = window.__HSS.G;
        const t = g.thieves.find(x => x.x === 478 && x.y === 234);
        return { beaten: !!(t && t.beaten), run: !!g.run, mode: g.mode };
      });
      check('F: thief beaten, run still going', beaten.beaten && beaten.run && beaten.mode === 'play', JSON.stringify(beaten));
    }

    const r = summary('d043-eat-loss');
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    if (errors.length) info('errors: ' + errors.join(' | '));
    process.exitCode = r.failCount ? 1 : 0;
  } finally {
    await browser.close();
  }
})();
