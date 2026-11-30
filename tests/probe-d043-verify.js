// D-043 verify: animal combat + bramble healing in the survival run.
// A) journey forage unchanged: Z near a bramble pays berries, no heal.
// B) unlocks: greet majorities of all six kinds in-page (probe setup;
//    the greeting system itself is verified by probe-d042-verify.js).
// C) per kind: run starts as the animal with its own HP; Lv1 moves are
//    the kind's two (ids + displayed names); a run battle is scaled
//    0.65 (beetle foeMax 9 at the house); winning levels the animal up;
//    the LEAD signature fires its effect (cow heal, chicken skip,
//    sheep calm line, duck escape, goose/moose damage).
// Renders: a battle per kind (cow + moose viewed firsthand).
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, teleport, shot, newGameViaUI, ev, clearDialogue, battleToMenu, battleMenuPick, battleSubPick, fightBattle, tap, approachTile, saveRaw } = lib;

const KINDS = ["cow", "chicken", "sheep", "duck", "goose", "moose"];
const BASE_HP = { cow: 34, chicken: 24, sheep: 30, duck: 26, goose: 28, moose: 38 };
const LV1_MOVES = {
  cow: ["low", "headbutt"], chicken: ["peck", "scratch"], sheep: ["baa", "headbutt"],
  duck: ["quack", "peck"], goose: ["honk", "bite"], moose: ["bellow", "stomp"],
};

async function runState(page) {
  return ev(page, () => {
    const H = window.__HSS, g = H.G;
    return {
      run: g.run ? g.run.animal : null, lead: g.lead, hp: g.hp, maxHp: g.run ? H.animalMaxHp() : H.alvinMaxHp(),
      lv: g.lv, xp: g.xp, berries: g.berries, mode: g.mode,
      moves: g.run ? H.knownMoves().map(m => m.id) : [],
      moveNames: g.run ? H.knownMoves().map(m => H.moveName(m.id)) : [],
    };
  });
}
async function battleState(page) {
  return ev(page, () => {
    const H = window.__HSS, g = H.G, B = g.battle;
    return B ? { foe: B.foe, foeHp: B.foeHp, foeMax: B.foeMax, boss: B.boss, phase: B.phase, msg0: (B.msgQueue || [])[0] || null, foeSkip: !!B.foeSkip } : null;
  });
}
async function setHp(page, hp) { await ev(page, hp => { window.__HSS.G.hp = hp; }, hp); }

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    let s = await st(page);
    check('in play after new game', s.mode === 'play');

    // A) journey forage unchanged: Z next to a bramble pays berries, no heal
    const forageSpot = await ev(page, () => {
      const H = window.__HSS, g = H.G, pt = H.playerTile();
      for (const n of g.forage) {
        const d = Math.abs(n.x - pt.x) + Math.abs(n.y - pt.y);
        if (d > 3 && d < 12) {
          // no animal/site/stand within 1 tile, so Z reaches the bramble,
          // and at least one orthogonal neighbour is walkable to stand on
          let clear = true;
          for (const a of g.animals) if (Math.abs(a.x - n.x) + Math.abs(a.y - n.y) <= 1) clear = false;
          for (const si of g.sites) if (Math.abs(si.x - n.x) + Math.abs(si.y - n.y) <= 1) clear = false;
          for (const st2 of g.stands) if (Math.abs(st2.x - n.x) + Math.abs(st2.y - n.y) <= 1) clear = false;
          const ortho = [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => !H.isSolidTile(n.x + dx, n.y + dy));
          if (clear && ortho) return { x: n.x, y: n.y, id: n.id };
        }
      }
      return null;
    });
    check('A: found an isolated bramble near the house', !!forageSpot, JSON.stringify(forageSpot));
    if (forageSpot) {
      const ap = await approachTile(page, forageSpot.x, forageSpot.y);
      await teleport(page, ap.x, ap.y);
      await sleep(350);
      const before = await st(page);
      await tap(page, 'z', 200);
      await sleep(300);
      s = await st(page);
      // newGame starts with 8 berries — the forage is the delta, 3-7
      check('A: journey forage pays 3-7 berries', s.berries - before.berries >= 3 && s.berries - before.berries <= 7, 'berries ' + before.berries + ' -> ' + s.berries);
      check('A: journey forage does not heal', s.hp === before.hp, 'hp ' + before.hp + ' -> ' + s.hp);
    }

    // B) unlock all six kinds in-page (probe setup)
    await ev(page, () => {
      const H = window.__HSS, g = H.G;
      const seen = {};
      for (const a of g.animals) {
        seen[a.kind] = (seen[a.kind] || 0) + 1;
        if (seen[a.kind] <= 4) g.greeted[a.id] = true;
      }
      H.saveGame(true);
    });
    const unlocked = await ev(page, () => {
      const g = window.__HSS.G, total = {}, greeted = {};
      for (const a of g.animals) {
        total[a.kind] = (total[a.kind] || 0) + 1;
        if (g.greeted[a.id]) greeted[a.kind] = (greeted[a.kind] || 0) + 1;
      }
      return Object.keys(total).filter(k => (greeted[k] || 0) >= Math.floor(total[k] / 2) + 1).sort();
    });
    check('B: all six kinds unlocked', JSON.stringify(unlocked) === JSON.stringify(KINDS.slice().sort()), unlocked.join(','));

    // C) per-kind combat
    for (const kind of KINDS) {
      await ev(page, kind => window.__HSS.startRun(kind), kind);
      await clearDialogue(page);
      await sleep(200);
      let rs = await runState(page);
      check('C[' + kind + ']: run starts as the animal', rs.run === kind && rs.lead === kind, JSON.stringify(rs));
      check('C[' + kind + ']: own max HP ' + BASE_HP[kind], rs.hp === BASE_HP[kind] && rs.maxHp === BASE_HP[kind], 'hp=' + rs.hp + '/' + rs.maxHp);
      check('C[' + kind + ']: Lv1, no berries', rs.lv === 1 && rs.berries === 0, 'lv=' + rs.lv + ' berries=' + rs.berries);
      check('C[' + kind + ']: Lv1 moves are its own', JSON.stringify(rs.moves) === JSON.stringify(LV1_MOVES[kind]), rs.moves.join(','));
      const namesOk = await ev(page, kind => {
        const H = window.__HSS;
        return H.knownMoves().every(m => H.moveName(m.id) === H.TEXT.animalMoves[kind].moves[m.id]);
      }, kind);
      check('C[' + kind + ']: move names come from TEXT.animalMoves', namesOk);

      // battle 1: scaling + win + level-up
      await ev(page, () => window.__HSS.startBattle('beetle', {}));
      let bs = await battleState(page);
      check('C[' + kind + ']: run battle scaled 0.65 (beetle foeMax 9)', bs && bs.foeMax === 9, 'foeMax=' + (bs && bs.foeMax));
      const ph = await battleToMenu(page);
      check('C[' + kind + ']: battle reaches menu', ph === 'menu', 'ph=' + ph);
      await shot(page, 'd043-battle-' + kind + '.png');
      const fr = await fightBattle(page, () => ({ move: 0 }), 60);
      check('C[' + kind + ']: won the beetle battle', fr.result === 'ended', fr.result);
      rs = await runState(page);
      check('C[' + kind + ']: win levels the animal to Lv2', rs.lv === 2 && rs.xp === 0, 'lv=' + rs.lv + ' xp=' + rs.xp);
      check('C[' + kind + ']: run still going after the win', rs.run === kind && rs.mode === 'play');

      // LEAD signature
      await ev(page, () => window.__HSS.startBattle('beetle', {}));
      await battleToMenu(page);
      if (kind === 'cow') await setHp(page, 5);
      const picked = await battleMenuPick(page, 1);
      check('C[' + kind + ']: LEAD picked', picked);
      await sleep(300);
      bs = await battleState(page);
      const sig = await ev(page, kind => window.__HSS.TEXT.battle.animalSig[kind], kind);
      check('C[' + kind + ']: sig line shows first', bs && bs.msg0 === sig, 'msg0=' + (bs && bs.msg0));
      if (kind === 'cow') {
        rs = await runState(page);
        // Lv2 cow max is 37; Graze heals 35% = 13, so 5 -> 18
        check('C[cow]: Graze heals 35% max (5 -> 18)', rs.hp === 18, 'hp=' + rs.hp);
      } else if (kind === 'chicken') {
        check('C[chicken]: Flap sets foeSkip', bs && bs.foeSkip === true);
      } else if (kind === 'goose' || kind === 'moose') {
        check('C[' + kind + ']: sig damages the foe', bs && bs.foeHp < bs.foeMax, 'foeHp=' + (bs && bs.foeHp) + '/' + (bs && bs.foeMax));
      }
      // finish the sig battle however it resolves
      let end = await battleToMenu(page, 8000);
      if (end === 'menu' || end === 'fight' || end === 'bag') {
        const fr2 = await fightBattle(page, () => ({ move: 0 }), 60);
        check('C[' + kind + ']: sig battle ends', fr2.result === 'ended', fr2.result);
      } else {
        check('C[' + kind + ']: sig battle ends', end === 'ended', 'end=' + end);
      }
      if (kind === 'chicken') {
        // the foe's skipped turn cost no HP: re-check via the sig battle's end state is hard to
        // isolate, so the foeSkip flag above is the assertion; the no-damage path is the D-037 chain.
      }
      if (kind === 'duck') {
        rs = await runState(page);
        check('C[duck]: Paddle Away escapes (run still going, no battle)', rs.run === kind && rs.mode === 'play');
      }
      await clearDialogue(page);
      await sleep(200);
    }

    const r = summary('d043');
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    if (errors.length) info('errors: ' + errors.join(' | '));
    process.exitCode = r.failCount ? 1 : 0;
  } finally {
    await browser.close();
  }
})();
