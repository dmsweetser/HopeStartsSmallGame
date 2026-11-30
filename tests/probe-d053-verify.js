// D-053 VERIFY: feed individual berries to Alvin, +1 HP per berry,
// from THE WAGON'S STORES (the out-of-battle bag). The feed row is an
// action row after the item rows; Z feeds one berry at a time.
// Also: the bag's blueberry ITEM still heals +10 out of battle, the
// in-battle blueberry still heals +10, and the feed row is hidden in
// a run (Alvin isn't the fighter there).
const lib = require('./lib');
const { launch, check, info, summary, sleep, shot, st, ev, tap, newGameViaUI, battleToMenu, battleMenuPick, battleSubPick, fightSmart } = lib;

async function bagState(page) {
  return ev(page, () => {
    const H = window.__HSS, g = H.G;
    return { hp: g.hp, maxHp: H.alvinMaxHp(), berries: g.berries, bag: { ...g.bag }, rows: H.bagRows(), sel: g.bagSel, msg: g.bagMsg, open: g.bagOpen };
  });
}
async function openBag(page) {
  await tap(page, 'Escape', 250); // pause
  await sleep(200);
  let s = await st(page);
  check('paused', s.paused);
  await tap(page, 'ArrowDown', 120); // pauseSel 1 = Bag
  s = await st(page);
  check('pauseSel 1 is the bag', s.pauseSel === 1, 'pauseSel=' + s.pauseSel);
  await tap(page, 'z', 250);
  await sleep(200);
  const b = await bagState(page);
  check('bag overlay open', b.open);
  return b;
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    let s = await st(page);
    check('in play after new game', s.mode === 'play');
    await ev(page, () => {
      const g = window.__HSS.G;
      g.hp = 10; g.berries = 20; g.bag.blueberries = 1; g.bag.basket = 1;
    });
    let b = await openBag(page);
    check('max HP is 22 at Lv 1', b.maxHp === 22, 'maxHp=' + b.maxHp);
    // a new game starts with a watering-can in the bag, so the rows
    // are [blueberries, basket, watering-can, feed] — the feed row
    // is last, whatever the bag holds; never hardcode its index.
    check('feed row is last, after the item rows', b.rows[b.rows.length - 1] === 'feed', 'rows=' + JSON.stringify(b.rows));
    // select the feed row and feed once
    await ev(page, () => { const H = window.__HSS; H.G.bagSel = H.bagRows().indexOf('feed'); });
    await shot(page, 'd053-bag.png');
    await tap(page, 'z', 200);
    b = await bagState(page);
    check('feed 1: +1 HP and -1 berry', b.hp === 11 && b.berries === 19, 'hp=' + b.hp + ' berries=' + b.berries);
    check('feed message is the TEXT.bag.fed line', b.msg === 'Alvin eats a berry. +1 HP.', 'msg=' + b.msg);
    // feed repeatedly to full
    for (let i = 0; i < 11; i++) await tap(page, 'z', 150);
    b = await bagState(page);
    check('feed to full: HP 22, berries 8', b.hp === 22 && b.berries === 8, 'hp=' + b.hp + ' berries=' + b.berries);
    await tap(page, 'z', 200);
    b = await bagState(page);
    check('full-HP feed refuses without consuming', b.hp === 22 && b.berries === 8 && b.msg === 'Alvin is already at full strength. Save it for the road.', 'hp=' + b.hp + ' berries=' + b.berries + ' msg=' + b.msg);
    // 0 berries refuses
    await ev(page, () => { const g = window.__HSS.G; g.hp = 15; g.berries = 0; });
    await tap(page, 'z', 200);
    b = await bagState(page);
    check('0-berry feed refuses without consuming', b.hp === 15 && b.berries === 0 && b.msg === 'No loose berries to feed Alvin.', 'hp=' + b.hp + ' berries=' + b.berries + ' msg=' + b.msg);
    // the blueberry ITEM still heals +10 out of battle
    await ev(page, () => {
      const g = window.__HSS.G;
      g.hp = 12; g.berries = 5; g.bag.blueberries = 1; g.bagSel = 0; // blueberries row
    });
    await tap(page, 'z', 200);
    b = await bagState(page);
    check('blueberry item still heals +10, consumed', b.hp === 22 && b.bag.blueberries === 0, 'hp=' + b.hp + ' blueberries=' + b.bag.blueberries);
    check('item message is the battle eat line', b.msg === 'Alvin scarfs the blueberries. +10 HP.', 'msg=' + b.msg);
    // feed row hidden in a run (Alvin isn't the fighter there)
    const runRows = await ev(page, () => {
      const H = window.__HSS, g = H.G;
      const saved = g.run;
      g.run = { kind: 'cow' };
      const rows = H.bagRows();
      g.run = saved;
      return rows;
    });
    check('no feed row while a run is active', runRows.indexOf('feed') === -1, 'rows=' + JSON.stringify(runRows));
    // close the bag, then the in-battle blueberry still heals +10
    await tap(page, 'x', 250); // back to pause
    await sleep(200);
    await tap(page, 'Escape', 250); // resume play
    await sleep(200);
    s = await st(page);
    check('back in play', s.mode === 'play' && !s.paused);
    await ev(page, () => { const g = window.__HSS.G; g.hp = 12; g.bag.blueberries = 1; window.__HSS.startBattle('beetle'); });
    const ph = await battleToMenu(page);
    check('battle reaches a menu', ph === 'menu', 'phase=' + ph);
    const picked = await battleMenuPick(page, 2); // BAG
    check('battle BAG picked', picked);
    s = await st(page);
    check('battle bag phase', s.battle && s.battle.phase === 'bag', 'phase=' + (s.battle && s.battle.phase));
    const used = await battleSubPick(page, 0); // blueberries (only usable item)
    check('battle blueberry picked', used);
    await sleep(250);
    s = await st(page);
    check('in-battle blueberry still heals +10, consumed', s.hp === 22 && s.bag.blueberries === 0, 'hp=' + s.hp + ' blueberries=' + s.bag.blueberries);
    // end the battle: RUN (75% as Frank), then fight it out if needed
    let ended = false;
    for (let i = 0; i < 3 && !ended; i++) {
      await battleToMenu(page);
      s = await st(page);
      if (!s.battle) { ended = true; break; }
      await battleMenuPick(page, 4); // RUN
      await sleep(400);
      await battleToMenu(page);
      s = await st(page);
      if (!s.battle) ended = true;
    }
    if (!ended) { await fightSmart(page); s = await st(page); ended = !s.battle; }
    check('battle ends after the bag test', ended);
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    summary('d053');
  } finally { await browser.close(); }
})();
