// D-043 verify, part 3: bosses in a run (Stag + Barber, Lv5 cow).
// G) Stag: the run-scene dialogue (3 lines, no Frank, the animal
//    plants its feet), the trial at run scale (foeMax 54), win,
//    afterRun line (1 line, no Frank).
// H) Barber: same shape (foeMax 48), after lines reused (Frank-free).
// Setup: unlocks set in-page; the cow is set to Lv5 with full HP
// (probe setup — the run's own XP curve is verified in part 1).
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, teleport, shot, newGameViaUI, ev, clearDialogue, battleToMenu, fightBattle, walkTo } = lib;

async function dialogueLines(page) {
  return ev(page, () => {
    const g = window.__HSS.G;
    return g.dialogue ? g.dialogue.lines.slice() : null;
  });
}
async function crossingRow(page, lx) {
  return ev(page, lx => {
    const H = window.__HSS, g = H.G;
    for (let y = 4; y < g.rows - 4; y++) {
      let ok = true;
      for (let x = lx - 8; x <= lx + 3; x++) if (H.isSolidTile(x, y)) { ok = false; break; }
      if (ok) return y;
    }
    return -1;
  }, lx);
}
// Cow run strategy: CALM-finish a boss below 35%, Graze when hurt,
// Trample (move 2) from Lv5, else Low (move 0).
function runStrategy(maxHp) {
  return (s) => {
    const B = s.battle;
    if (!B) return null;
    if (B.boss && B.foeHp <= B.foeMax * 0.35) return { menu: 3 };
    if (s.hp <= Math.round(maxHp * 0.4)) return { menu: 1 };
    return { move: s.lv >= 5 ? 2 : 0 };
  };
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    await ev(page, () => {
      const H = window.__HSS, g = H.G;
      const seen = {};
      for (const a of g.animals) {
        seen[a.kind] = (seen[a.kind] || 0) + 1;
        if (seen[a.kind] <= 4) g.greeted[a.id] = true;
      }
      H.saveGame(true);
    });
    await ev(page, () => window.__HSS.startRun('cow'));
    await clearDialogue(page);
    await sleep(200);
    // Lv5 cow, full HP, bosses unbeaten, no encounter cooldown
    await ev(page, () => {
      const H = window.__HSS, g = H.G;
      g.lv = 5; g.xp = 0; g.hp = H.animalMaxHp();
      g.bosses = { stag: false, barber: false };
      g.encCooldown = 0;
    });
    const maxHp = await ev(page, () => window.__HSS.animalMaxHp());
    check('setup: Lv5 cow at full HP', maxHp === 46, 'maxHp=' + maxHp);

    // G) Stag
    const row = await crossingRow(page, 245);
    check('G: walkable Stag crossing row', row > 0, 'row=' + row);
    await teleport(page, 251, row);
    await sleep(300);
    let fought = false;
    for (let leg = 0; leg < 4 && !fought; leg++) {
      const r = await walkTo(page, 238, row, { timeout: 60000 });
      let s = await st(page);
      if (r === 'dialogue' || s.dialogue) {
        const lines = await dialogueLines(page);
        check('G: Stag run-scene is 3 lines', lines && lines.length === 3, JSON.stringify(lines));
        check('G: Stag scene names the cow, no Frank', lines && /cow/i.test(lines[2]) && !lines.some(l => /FRANK/i.test(l)), JSON.stringify(lines));
        await clearDialogue(page);
        await sleep(200);
        s = await st(page);
      }
      if (!s.battle) { if (r === 'arrived') break; continue; }
      if (!s.battle.boss) { await fightBattle(page, runStrategy(maxHp), 60); continue; } // random encounter on the leg
      fought = true;
      check('G: Stag trial starts (boss)', s.battle.boss && s.battle.foe === 'stag', JSON.stringify(s.battle));
      check('G: Stag scaled for a run (foeMax 54)', s.battle.foeMax === 54, 'foeMax=' + s.battle.foeMax);
      await shot(page, 'd043-stag-battle.png');
      const fr = await fightBattle(page, runStrategy(maxHp), 90);
      check('G: won the Stag', fr.result === 'ended', fr.result);
      s = await st(page);
      check('G: Stag beaten', s.bosses.stag === true);
      const after = await dialogueLines(page);
      check('G: afterRun is 1 line, no Frank', after && after.length === 1 && !/FRANK/i.test(after[0]), JSON.stringify(after));
      await clearDialogue(page);
      await sleep(200);
    }
    check('G: fought the Stag', fought);

    // H) Barber — a real run reaches the lane at Lv6 (the road's XP:
    // ~11 wins by the barber), so the probe sets Lv6 rather than
    // grinding; heal to full and clear the encounter cooldown.
    await ev(page, () => { const H = window.__HSS, g = H.G; g.lv = 6; g.xp = 0; g.hp = H.animalMaxHp(); g.encCooldown = 0; });
    const preBarber = await ev(page, () => {
      const H = window.__HSS, g = H.G;
      return { lv: g.lv, xp: g.xp, hp: g.hp, maxHp: H.animalMaxHp(), mode: g.mode, run: !!g.run };
    });
    info('H: pre-Barber state ' + JSON.stringify(preBarber));
    const maxHp6 = preBarber.maxHp; // Lv6 cow: 49
    const row2 = await crossingRow(page, 215);
    check('H: walkable Barber crossing row', row2 > 0, 'row=' + row2);
    await teleport(page, 221, row2);
    await sleep(300);
    let fought2 = false;
    for (let leg = 0; leg < 4 && !fought2; leg++) {
      const r = await walkTo(page, 208, row2, { timeout: 60000 });
      let s = await st(page);
      if (r === 'dialogue' || s.dialogue) {
        const lines = await dialogueLines(page);
        check('H: Barber run-scene is 3 lines', lines && lines.length === 3, JSON.stringify(lines));
        check('H: Barber scene names the cow, no Frank', lines && /cow/i.test(lines[2]) && !lines.some(l => /FRANK/i.test(l)), JSON.stringify(lines));
        await clearDialogue(page);
        await sleep(200);
        s = await st(page);
      }
      if (!s.battle) { if (r === 'arrived') break; continue; }
      if (!s.battle.boss) { await fightBattle(page, runStrategy(maxHp6), 60); continue; }
      fought2 = true;
      check('H: Barber trial starts (boss)', s.battle.boss && s.battle.foe === 'barber', JSON.stringify(s.battle));
      check('H: Barber scaled for a run (foeMax 48)', s.battle.foeMax === 48, 'foeMax=' + s.battle.foeMax);
      const fr = await fightBattle(page, runStrategy(maxHp6), 90);
      check('H: won the Barber', fr.result === 'ended', fr.result);
      s = await st(page);
      info('H: post-Barber state mode=' + s.mode + ' hp=' + s.hp + '/' + s.maxHp + ' lv=' + s.lv + ' bosses=' + JSON.stringify(s.bosses));
      check('H: Barber beaten', s.bosses.barber === true);
      const after = await dialogueLines(page);
      check('H: Barber after lines (Frank-free)', after && after.length === 2 && !after.some(l => /FRANK/i.test(l)), JSON.stringify(after));
      await clearDialogue(page);
      await sleep(200);
    }
    check('H: fought the Barber', fought2);

    const r = summary('d043-bosses');
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    if (errors.length) info('errors: ' + errors.join(' | '));
    process.exitCode = r.failCount ? 1 : 0;
  } finally {
    await browser.close();
  }
})();
