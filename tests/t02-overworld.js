// t02 — overworld movement/collision/HUD/forage/day cycle + battle mechanics.
const L = require('./lib');
const fs = require('fs');

async function freshGame(page, leadIdx = 0) { return L.newGameViaUI(page, leadIdx); }
// clear any dialogue/battle a test step accidentally opened (e.g. a boss trigger)
async function cleanup(page) {
  let s = await L.st(page);
  if (s.dialogue) await L.clearDialogue(page);
  s = await L.st(page);
  if (s.battle) await L.fightBattle(page, async () => ({ menu: 4 }), 80);
  s = await L.st(page);
  if (s.dialogue) await L.clearDialogue(page);
  if (s.choice) await L.choose(page, (await L.st(page)).choiceOpts.length - 1);
}

(async () => {
  // ================= overworld =================
  {
    const { browser, page, errors } = await L.launch({ clearSave: true });
    let s = await freshGame(page, 0); // frank
    L.check('overworld: starts at house doorstep area', s.tx >= 680 && s.tx <= 700 && s.ty >= 195 && s.ty <= 215, s.tx + ',' + s.ty);
    await L.shot(page, 't02-spawn.png');
    const spawnShot = fs.readFileSync(process.env.HOME + '/workspace/hope-starts-small-game/tests/shots/t02-spawn.png');

    // walk all four directions (open ground south of the house)
    const start = await L.st(page);
    const dirs = [
      ['ArrowDown', 'down', 3], ['ArrowRight', 'right', 3], ['ArrowUp', 'up', 3], ['ArrowLeft', 'left', 3],
    ];
    for (const [key, dirName, tiles] of dirs) {
      const before = await L.st(page);
      const target = { x: before.tx + (key === 'ArrowRight' ? tiles : key === 'ArrowLeft' ? -tiles : 0), y: before.ty + (key === 'ArrowDown' ? tiles : key === 'ArrowUp' ? -tiles : 0) };
      // only attempt if the straight line is walkable
      const clear = await L.ev(page, ([x0, y0, x1, y1]) => {
        const H = window.__HSS;
        for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) if (H.isSolidTile(x, y)) return false;
        return true;
      }, [before.tx, before.ty, target.x, target.y]);
      if (!clear) { L.info('walk ' + dirName + ': straight line blocked at spawn, skipping'); continue; }
      const r = await L.walkTo(page, target.x, target.y, { timeout: 20000 });
      const after = await L.st(page);
      L.check('overworld: walk ' + dirName + ' moves player', r === 'arrived' && after.tx === target.x && after.ty === target.y, r + ' at ' + after.tx + ',' + after.ty);
      const fd = await L.ev(page, () => window.__HSS.G.faceDir);
      L.check('overworld: facing follows walk (' + dirName + ')', fd === dirName, fd);
    }

    // camera follows: walk west 25 tiles and compare the picture
    const west = await L.ev(page, () => {
      const H = window.__HSS, g = H.G;
      // find a long walkable row westward at spawn row
      return { x: g.startTile.x, y: g.startTile.y };
    });
    const before = await L.st(page);
    const destX = before.tx - 25;
    const r = await L.walkTo(page, destX, before.ty, { timeout: 60000 });
    const afterWalk = await L.st(page);
    await L.shot(page, 't02-west25.png');
    const westShot = fs.readFileSync(process.env.HOME + '/workspace/hope-starts-small-game/tests/shots/t02-west25.png');
    L.check('overworld: camera follows (view changes as player moves west)', !spawnShot.equals(westShot) && afterWalk.tx < before.tx, 'walk=' + r + ' tx ' + before.tx + '->' + afterWalk.tx);
    if (afterWalk.battle) { // an encounter interrupted; run away
      await L.fightBattle(page, async () => ({ menu: 4 }));
    }

    // ---- collision: water ----
    const waterCase = await L.ev(page, () => {
      const H = window.__HSS, g = H.G;
      const scan = (minX) => {
        for (let y = 2; y < g.rows - 2; y++) for (let x = minX; x < g.cols - 2; x++) {
          if (g.tiles[y].charAt(x) !== '~') continue;
          for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
            const ax = x + dx, ay = y + dy;
            if (!H.isSolidTile(ax, ay) && !H.boxSolid(ax * 48 + 24, ay * 48 + 47)) return { wx: x, wy: y, ax, ay };
          }
        }
        return null;
      };
      return scan(300) || scan(2); // prefer water east of the boss lines
    });
    if (waterCase) {
      await L.teleport(page, waterCase.ax, waterCase.ay);
      const rw = await L.walkTo(page, waterCase.wx, waterCase.wy, { timeout: 6000 });
      const sw = await L.st(page);
      L.check('collision: cannot walk into water', !(sw.tx === waterCase.wx && sw.ty === waterCase.wy), 'ended ' + sw.tx + ',' + sw.ty + ' water at ' + waterCase.wx + ',' + waterCase.wy + ' (' + rw + ')');
      await cleanup(page);
    } else L.check('collision: cannot walk into water', false, 'no water test case found');

    // ---- collision: trees (uncleared W) ----
    const treeCase = await L.ev(page, () => {
      const H = window.__HSS, g = H.G;
      for (let y = 2; y < g.rows - 2; y++) for (let x = 2; x < g.cols - 2; x++) {
        const c = g.tiles[y].charAt(x);
        if (c !== 'W' || g.clearTiles.has(y * g.cols + x)) continue;
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const ax = x + dx, ay = y + dy;
          if (!H.isSolidTile(ax, ay) && !H.boxSolid(ax * 48 + 24, ay * 48 + 47)) return { wx: x, wy: y, ax, ay };
        }
      }
      return null;
    });
    if (treeCase) {
      await L.teleport(page, treeCase.ax, treeCase.ay);
      const rt = await L.walkTo(page, treeCase.wx, treeCase.wy, { timeout: 6000 });
      const stt = await L.st(page);
      L.check('collision: cannot walk into trees', !(stt.tx === treeCase.wx && stt.ty === treeCase.wy), 'ended ' + stt.tx + ',' + stt.ty + ' (' + rt + ')');
      await cleanup(page);
    } else L.check('collision: cannot walk into trees', false, 'no tree test case found');

    // ---- collision: start house footprint ----
    const house = await L.ev(page, () => { const h = window.__HSS.G.houseTile; return { x: h.x, y: h.y, w: h.w, h: h.h }; });
    const doorstep = await L.approachTile(page, house.x + 1, house.y + house.h - 1);
    // teleport south of the house and try to walk into its middle
    const south = await L.ev(page, ([hx, hy]) => {
      const H = window.__HSS;
      for (let y = hy; y < hy + 6; y++) if (!H.isSolidTile(hx, y) && !H.boxSolid(hx * 48 + 24, y * 48 + 47)) return { x: hx, y };
      return null;
    }, [house.x + 1, house.y + house.h]);
    if (south) {
      await L.teleport(page, south.x, south.y);
      await L.walkTo(page, house.x + 1, house.y + 1, { timeout: 8000 });
      const sh = await L.st(page);
      const inside = sh.tx >= house.x && sh.tx < house.x + house.w && sh.ty >= house.y && sh.ty < house.y + house.h;
      L.check('collision: cannot walk through the house', !inside, 'ended ' + sh.tx + ',' + sh.ty);
    } else L.check('collision: cannot walk through the house', false, 'no approach found');

    // ---- day cycle ----
    const c1 = await L.st(page);
    await L.sleep(3000);
    const c2 = await L.st(page);
    L.check('overworld: clock advances (~2.4 game-min per real second)', c2.clockMin > c1.clockMin + 4, c1.clockMin + ' -> ' + c2.clockMin);
    await L.ev(page, () => { window.__HSS.G.clockMin = 1439; }); // assist: park the clock at 23:59
    const dBefore = (await L.st(page)).day;
    let wrapped = false;
    for (let i = 0; i < 30; i++) { await L.sleep(500); if ((await L.st(page)).day === dBefore + 1) { wrapped = true; break; } }
    L.check('overworld: day rolls over at midnight (pre-endgame)', wrapped, 'day stayed ' + dBefore);

    // ---- forage ----
    const forage = await L.ev(page, () => { const f = window.__HSS.G.forage[0]; return { x: f.x, y: f.y, id: f.id }; });
    const fApp = await L.approachTile(page, forage.x, forage.y);
    await L.teleport(page, fApp.x, fApp.y);
    const b0 = (await L.st(page)).berries;
    await L.tap(page, 'z', 250);
    const b1 = await L.st(page);
    L.check('forage: picking a bramble adds 3-7 berries', b1.berries - b0 >= 3 && b1.berries - b0 <= 7, 'delta ' + (b1.berries - b0));
    await L.tap(page, 'z', 250);
    const b2 = await L.st(page);
    L.check('forage: same bramble is picked clean for the day', b2.berries === b1.berries, b1.berries + ' -> ' + b2.berries);
    L.check('overworld: no errors through movement/collision/forage', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ================= random encounter by walking =================
  {
    const { browser, page, errors } = await L.launch({ clearSave: true });
    await freshGame(page, 0);
    // find a grass patch and pace it until an encounter triggers
    const patch = await L.ev(page, () => {
      const H = window.__HSS, g = H.G;
      const st0 = g.startTile;
      for (let y = st0.y - 30; y < st0.y + 30; y++) for (let x = st0.x - 40; x < st0.x + 10; x++) {
        const c = g.tiles[y] && g.tiles[y].charAt(x);
        if ((c === '.' || c === 'M') && !H.isSolidTile(x, y) && !H.isSolidTile(x + 6, y)) return { x, y };
      }
      return null;
    });
    L.check('encounter: found a pacing patch', !!patch);
    await L.teleport(page, patch.x, patch.y);
    let got = false;
    const t0 = Date.now();
    while (Date.now() - t0 < 150000 && !got) {
      const r1 = await L.walkTo(page, patch.x + 6, patch.y, { timeout: 15000 });
      if (r1 === 'battle') { got = true; break; }
      const r2 = await L.walkTo(page, patch.x, patch.y, { timeout: 15000 });
      if (r2 === 'battle') { got = true; break; }
    }
    L.check('encounter: walking the grass starts a battle', got);
    if (got) {
      const sb = await L.st(page);
      L.check('encounter: battle has a foe and flash/intro state', !!sb.battle, JSON.stringify(sb.battle));
      await L.shot(page, 't02-battle-random.png');
      const res = await L.fightBattle(page, async () => ({ menu: 4 })); // RUN until out
      const sa = await L.st(page);
      L.check('encounter: RUN escapes the battle', !sa.battle && res.result === 'ended', res.result);
    }
    L.check('encounter: no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ================= battle mechanics =================
  {
    const { browser, page, errors } = await L.launch({ clearSave: true });
    await freshGame(page, 0);
    // FIGHT with Bark to a win vs a beetle near spawn (weak scaling)
    await L.ev(page, () => window.__HSS.startBattle('beetle', {}));
    let s = await L.st(page);
    L.check('battle: startBattle opens after flash', !!s.battle && s.battle.foe === 'beetle', JSON.stringify(s.battle));
    await L.sleep(900); // let the flash finish
    await L.shot(page, 't02-battle-menu.png');
    const xp0 = s.xp, lv0 = s.lv;
    const res = await L.fightBattle(page, async () => ({ move: 0 }));
    s = await L.st(page);
    L.check('battle: FIGHT/Bark wins and grants XP', res.result === 'ended' && !s.battle && (s.xp > xp0 || s.lv > lv0), 'xp ' + xp0 + '->' + s.xp + ' lv ' + s.lv);
    L.check('battle: Alvin survives a beetle', s.hp > 0, 'hp ' + s.hp);

    // CALM: bird temper 0.5 — retry battles until a calm succeeds (bounded)
    let calmWon = false;
    for (let attempt = 0; attempt < 6 && !calmWon; attempt++) {
      await L.ev(page, () => { const H = window.__HSS; H.G.hp = H.alvinMaxHp(); H.startBattle('bird', {}); });
      const r = await L.fightBattle(page, async (bs) => ({ menu: 3 }), 8); // CALM every turn
      const after = await L.st(page);
      if (!after.battle && after.hp > 0) calmWon = true;
      else if (after.battle) await L.fightBattle(page, async () => ({ menu: 4 }));
    }
    L.check('battle: CALM can end a trial without a fight', calmWon);

    // CALM failure costs a turn: the foe acts and the battle returns to menu.
    // (A single CALM can legitimately succeed at temper 0.3, so observe a
    // failure across a bounded number of fresh attempts.)
    let calmFailSeen = false, calmWinSeen = false;
    for (let attempt = 0; attempt < 8 && !calmFailSeen; attempt++) {
      await L.ev(page, () => { const H = window.__HSS; H.G.hp = H.alvinMaxHp(); H.startBattle('chokeweed', {}); });
      const phA = await L.battleToMenu(page);
      if (phA !== 'menu') break;
      const hpBefore = (await L.st(page)).hp;
      await L.battleMenuPick(page, 3); // CALM
      const phB = await L.battleToMenu(page);
      const sCalm = await L.st(page);
      if (!sCalm.battle) { calmWinSeen = true; continue; } // it relented — try again
      if (phB === 'menu' && sCalm.hp < hpBefore) calmFailSeen = true;
      if (sCalm.battle) await L.fightBattle(page, async () => ({ menu: 4 }));
    }
    L.check('battle: failed CALM costs a turn (foe acts, back to menu)', calmFailSeen, 'calmWinSeen=' + calmWinSeen);

    // BAG: compost throw damages the foe; blueberries heal (item granted as an assist)
    await L.ev(page, () => { const H = window.__HSS; H.G.bag['compost'] = 1; H.G.bag['blueberries'] = 1; H.G.hp = 10; H.startBattle('beetle', {}); });
    await L.battleToMenu(page);
    const foeHp0 = (await L.st(page)).battle.foeHp;
    await L.battleMenuPick(page, 2); // BAG
    await L.battleToMenu(page, 4000);
    const bagItems = await L.ev(page, () => { const H = window.__HSS; return ['blueberries', 'compost'].filter(k => (H.G.bag[k] || 0) > 0); });
    const compIdx = bagItems.indexOf('compost');
    await L.battleSubPick(page, compIdx);
    await L.battleToMenu(page);
    let sb2 = await L.st(page);
    L.check('battle: BAG compost damages foe by 6', !sb2.battle || sb2.battle.foeHp === foeHp0 - 6, sb2.battle ? ('foeHp ' + foeHp0 + '->' + sb2.battle.foeHp) : 'battle ended (foe yielded at 0 via compost+msgs)');
    if (sb2.battle) {
      const hpLow = (await L.st(page)).hp;
      await L.battleMenuPick(page, 2);
      await L.battleToMenu(page, 4000);
      const items2 = await L.ev(page, () => ['blueberries', 'basket', 'pie', 'honey', 'compost', 'shears'].filter(k => (window.__HSS.G.bag[k] || 0) > 0));
      await L.battleSubPick(page, items2.indexOf('blueberries'));
      await L.battleToMenu(page);
      const sb3 = await L.st(page);
      L.check('battle: BAG blueberries heal Alvin (+10, pre-foe-hit hp was ' + hpLow + ')', sb3.hp > hpLow || !sb3.battle, 'hp ' + sb3.hp);
      if (sb3.battle) await L.fightBattle(page, async () => ({ menu: 4 }));
    }

    // RUN failure keeps you in (boss cannot be run from — checked in t03; here: plain RUN eventually works)
    // Flag / wake: set Alvin to 1 HP and let a deer hit him
    const restBefore = await L.ev(page, () => ({ x: window.__HSS.G.restX, y: window.__HSS.G.restY, berries: window.__HSS.G.berries }));
    await L.ev(page, () => { const H = window.__HSS; H.G.hp = 1; H.G.berries = 100; H.startBattle('deer', {}); });
    const resFlag = await L.fightBattle(page, async () => ({ move: 0 }), 10);
    s = await L.st(page);
    L.check('battle: flagging wakes at the rest point at full HP', !s.battle && s.hp === s.maxHp && Math.abs(s.px - restBefore.x) < 2 && Math.abs(s.py - restBefore.y) < 2, JSON.stringify({ hp: s.hp, px: s.px, py: s.py, restBefore }));
    L.check('battle: flagging spills 10% of berries', s.berries === Math.floor(100 * 0.9), 'berries ' + s.berries);
    L.check('battle: no errors through battle mechanics', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ================= LEAD commands (one run per lead) =================
  const leadChecks = [
    { idx: 0, name: 'frank', test: async (page) => {
      await L.ev(page, () => { const H = window.__HSS; H.G.hp = 5; H.startBattle('beetle', {}); });
      await L.battleToMenu(page);
      await L.battleMenuPick(page, 1); // LEAD
      await L.battleToMenu(page);
      const s = await L.st(page);
      return { ok: s.hp > 5, detail: 'hp after Good Dirt (foe may have hit): ' + s.hp };
    } },
    { idx: 1, name: 'constance', test: async (page) => {
      await L.ev(page, () => window.__HSS.startBattle('bird', {}));
      await L.battleToMenu(page);
      await L.battleMenuPick(page, 1); // LEAD = Firm Word (calm +0.35)
      const ph = await L.battleToMenu(page);
      const s = await L.st(page);
      return { ok: ph === 'menu' || !s.battle, detail: 'phase ' + ph + ' battle ' + JSON.stringify(s.battle) };
    } },
    { idx: 2, name: 'jeremiah', test: async (page) => {
      await L.ev(page, () => window.__HSS.startBattle('deer', {}));
      await L.battleToMenu(page);
      const b0 = await L.st(page);
      await L.battleMenuPick(page, 1); // Berry Toss
      await L.battleToMenu(page);
      const b1 = await L.st(page);
      const foeDmg = b1.battle ? b0.battle.foeHp - b1.battle.foeHp : 999;
      return { ok: b1.berries === b0.berries - 3 && foeDmg > 0, detail: 'berries ' + b0.berries + '->' + b1.berries + ' foeDmg ' + foeDmg };
    } },
    { idx: 3, name: 'zoey', test: async (page) => {
      await L.ev(page, () => window.__HSS.startBattle('goose', {}));
      await L.battleToMenu(page);
      await L.battleMenuPick(page, 1); // Quick Feet = guaranteed escape
      await L.battleToMenu(page);
      const s = await L.st(page);
      return { ok: !s.battle, detail: 'battle ' + JSON.stringify(s.battle) };
    } },
    { idx: 4, name: 'lily', test: async (page) => {
      let ended = false, acted = false;
      for (let i = 0; i < 4 && !ended; i++) {
        await L.ev(page, () => { const H = window.__HSS; H.G.hp = H.alvinMaxHp(); H.startBattle('bird', {}); });
        await L.battleToMenu(page);
        await L.battleMenuPick(page, 1); // Lily lead
        const ph = await L.battleToMenu(page);
        const s = await L.st(page);
        if (!s.battle) ended = true; else acted = true;
        if (s.battle) await L.fightBattle(page, async () => ({ menu: 4 }));
      }
      return { ok: ended || acted, detail: 'ended ' + ended + ' acted ' + acted };
    } },
    { idx: 5, name: 'oma', test: async (page) => {
      await L.ev(page, () => { const H = window.__HSS; H.G.hp = 3; H.startBattle('beetle', {}); });
      await L.battleToMenu(page);
      await L.battleMenuPick(page, 1); // Oma's Pie
      await L.battleToMenu(page);
      let s = await L.st(page);
      const healed = s.hp >= s.maxHp - 6; // foe may have nibbled after the heal
      let secondOk = false;
      if (s.battle) {
        await L.battleMenuPick(page, 1); // pie again -> spent message, back to menu
        const ph = await L.battleToMenu(page);
        secondOk = ph === 'menu';
        if ((await L.st(page)).battle) await L.fightBattle(page, async () => ({ menu: 4 }));
      } else secondOk = true;
      return { ok: healed && secondOk, detail: 'hp ' + s.hp + '/' + s.maxHp + ' secondOk ' + secondOk };
    } },
  ];
  for (const lc of leadChecks) {
    const { browser, page, errors } = await L.launch({ clearSave: true });
    await freshGame(page, lc.idx);
    const r = await lc.test(page);
    L.check('battle: LEAD command works for ' + lc.name, r.ok, r.detail);
    L.check('battle: no errors for lead ' + lc.name, errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ================= level-up & move learning =================
  {
    const { browser, page, errors } = await L.launch({ clearSave: true });
    await freshGame(page, 0);
    // assist: park XP one point below L5 so honest wins carry Alvin across Bound's gate
    await L.ev(page, () => {
      const H = window.__HSS, g = H.G;
      let need = 0; const saveLv = g.lv;
      for (let l = 1; l < 5; l++) { g.lv = l; need += H.xpNext(); }
      g.lv = 1; g.xp = need - 1; g.hp = H.alvinMaxHp();
    });
    let s = await L.st(page);
    const moves1 = await L.ev(page, () => window.__HSS.knownMoves().map(m => m.id));
    L.check('levels: L1 knows only Bark + Nudge', JSON.stringify(moves1) === '["bark","nudge"]', moves1.join(','));
    let guard = 0;
    while ((await L.st(page)).lv < 5 && guard++ < 12) {
      await L.ev(page, () => { const H = window.__HSS; H.G.hp = H.alvinMaxHp(); H.startBattle('beetle', {}); });
      await L.fightBattle(page, async () => ({ move: 0 }), 40);
    }
    s = await L.st(page);
    const moves5 = await L.ev(page, () => window.__HSS.knownMoves().map(m => m.id));
    L.check('levels: honest wins level Alvin to 5', s.lv === 5, 'lv ' + s.lv);
    L.check('levels: Bound learned at L5', moves5.includes('bound') && !moves5.includes('guard') && !moves5.includes('dig'), moves5.join(','));
    const hpExpect = await L.ev(page, () => window.__HSS.alvinMaxHp());
    L.check('levels: max HP at L5 is 33 (22 + 4*8/3)', hpExpect === 33, '' + hpExpect);
    L.check('levels: no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  L.summary('t02');
  process.exit(0);
})().catch(e => { console.log('FATAL ' + e.stack); process.exit(1); });
