// D-055 VERIFY: THE WAGON'S STORES reflow — the box sizes to its
// contents (rows, description, reserved note slot, reserved message
// slot, hint in flow), so the description can never reach the
// message line. Checked in-page against the real bagLayout()
// geometry, at the 13-row maximum and at a typical 3-item bag, plus
// a landscape leg for the short-screen scroll layout (D-056).
const lib = require('./lib');
const { launch, check, info, summary, sleep, shot, st, ev, tap, newGameViaUI } = lib;

const ALL_ITEMS = ['blueberries', 'basket', 'pie', 'honey', 'watering-can', 'shears', 'trowel', 'frost-blanket', 'compost', 'seedlings', 'scarecrow', 'lantern'];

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
  check('bag overlay open', await ev(page, () => window.__HSS.G.bagOpen));
}

async function closeBag(page) {
  await tap(page, 'x', 250); // back to pause at sel 1
  await sleep(200);
  let s = await st(page);
  check('bag closes back to pause at sel 1', !await ev(page, () => window.__HSS.G.bagOpen) && s.paused && s.pauseSel === 1);
  await tap(page, 'Escape', 250); // resume play
  await sleep(200);
  s = await st(page);
  check('back in play', s.mode === 'play' && !s.paused, 'mode=' + s.mode + ' paused=' + s.paused);
}

// the geometry contract, read from the live layout: description
// (2 lines) ends above the note slot, the note slot ends above the
// message slot, the hint sits inside the box, the box fits. The
// same contract holds in scroll mode (D-056): the list area is
// shorter but desc/note/message/hint are still stacked in flow.
// (D-056: the "hint 16px above the box bottom" check only holds in
// the content-sized mode — in scroll mode the box is full-height
// and vis is floored, so up to 15px of slack sits below the hint.)
async function checkBagGeometry(page, label, expectScroll) {
  const L = await ev(page, () => {
    const H = window.__HSS, l = H.bagLayout();
    return { scroll: l.scroll, vis: l.vis, top: l.top, rows: l.rows.length, bx: l.bx, by: l.by, bw: l.bw, bh: l.bh,
      descY: l.descY, noteY: l.noteY, msgY: l.msgY, hintY: l.hintY, VH: H.VH };
  });
  check(label + ': scroll=' + expectScroll, L.scroll === expectScroll, 'scroll=' + L.scroll + ' VH=' + L.VH);
  check(label + ': box fits the screen (bh ' + L.bh + ' <= VH-12 ' + (L.VH - 12) + ')', L.bh <= L.VH - 12, 'bh=' + L.bh + ' VH=' + L.VH);
  check(label + ': message clears the description (' + L.msgY + ' - ' + (L.descY + 22) + ' = ' + (L.msgY - L.descY - 22) + 'px)', L.msgY - L.descY - 22 >= 30, 'msgY=' + L.msgY + ' descY=' + L.descY);
  check(label + ': message clears the note slot (' + L.msgY + ' - ' + (L.noteY + 22) + ' = ' + (L.msgY - L.noteY - 22) + 'px)', L.msgY - L.noteY - 22 >= 8, 'msgY=' + L.msgY + ' noteY=' + L.noteY);
  check(label + ': hint sits inside the box (hint ' + L.hintY + ' + 10 <= bottom ' + (L.by + L.bh) + ')', L.hintY + 10 <= L.by + L.bh, 'hintY=' + L.hintY + ' bottom=' + (L.by + L.bh));
  if (!expectScroll) {
    check(label + ': hint is 16px above the box bottom', L.hintY === L.by + L.bh - 16, 'hintY=' + L.hintY + ' bottom=' + (L.by + L.bh));
  }
  info(label + ': ' + L.rows + ' rows, box ' + L.bw + 'x' + L.bh + ', descY=' + L.descY + ' msgY=' + L.msgY + ' hintY=' + L.hintY + (L.scroll ? ' vis=' + L.vis + ' top=' + L.top : ''));
  return L;
}

async function bagState(page) {
  return ev(page, () => {
    const H = window.__HSS, g = H.G;
    return { hp: g.hp, berries: g.berries, rows: H.bagRows(), sel: g.bagSel, msg: g.bagMsg };
  });
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    let s = await st(page);
    check('in play after new game', s.mode === 'play');
    // maximum realistic bag: every item + the feed row = 13 rows.
    await ev(page, (items) => {
      const g = window.__HSS.G;
      g.hp = 10; g.berries = 20;
      for (const k of items) g.bag[k] = 1;
    }, ALL_ITEMS);
    await openBag(page);
    let b = await bagState(page);
    check('full bag has 13 rows (12 items + feed)', b.rows.length === 13, 'rows=' + JSON.stringify(b.rows));
    check('feed row is last', b.rows[b.rows.length - 1] === 'feed');
    await checkBagGeometry(page, 'full bag', false);
    // feed once: behaviour unchanged, and the message now shows in
    // the reserved message slot — the case that used to collide.
    await ev(page, () => { const H = window.__HSS; H.G.bagSel = H.bagRows().indexOf('feed'); });
    await tap(page, 'z', 200);
    b = await bagState(page);
    check('feed still works: +1 HP and -1 berry', b.hp === 11 && b.berries === 19, 'hp=' + b.hp + ' berries=' + b.berries);
    check('feed message shows', b.msg === 'Alvin eats a berry. +1 HP.', 'msg=' + b.msg);
    await checkBagGeometry(page, 'full bag with message', false);
    await shot(page, 'd055-bag-full.png');
    // a non-heal row shows the note line under the description.
    await ev(page, () => { const H = window.__HSS; H.G.bagSel = H.bagRows().indexOf('shears'); });
    await sleep(200);
    await checkBagGeometry(page, 'full bag, shears selected', false);
    await shot(page, 'd055-bag-full-note.png');
    await closeBag(page);
    // typical bag: 3 items + feed = 4 rows.
    await ev(page, () => {
      const g = window.__HSS.G;
      g.bag = { blueberries: 1, basket: 1, 'watering-can': 1 };
      g.bagMsg = null; g.bagSel = 0;
    });
    await openBag(page);
    b = await bagState(page);
    check('typical bag has 4 rows', b.rows.length === 4, 'rows=' + JSON.stringify(b.rows));
    await checkBagGeometry(page, 'typical bag', false);
    await shot(page, 'd055-bag-typical.png');
    await closeBag(page);
    check('0 page errors (portrait)', errors.length === 0, errors.slice(0, 3).join(' | '));
    summary('d055-portrait');
  } finally { await browser.close(); }

  // Landscape leg (D-056): short screen — the content-sized box
  // would not fit, so the list SCROLLS now; the old fixed 300 box
  // and its 9+-row overlap are gone. Same geometry contract as
  // portrait, with scroll engaged.
  const lb = await launch({ viewport: { width: 780, height: 360 }, touch: true, clearSave: true });
  try {
    const page2 = lb.page;
    await sleep(600);
    await newGameViaUI(page2, 0);
    await ev(page2, (items) => {
      const g = window.__HSS.G;
      g.hp = 10; g.berries = 20;
      for (const k of items) g.bag[k] = 1;
    }, ALL_ITEMS);
    await openBag(page2);
    const b2 = await bagState(page2);
    check('landscape full bag has 13 rows', b2.rows.length === 13, 'rows=' + JSON.stringify(b2.rows));
    await checkBagGeometry(page2, 'landscape full bag', true);
    await shot(page2, 'd055-bag-full-landscape.png');
    await closeBag(page2);
    check('0 page errors (landscape)', lb.errors.length === 0, lb.errors.slice(0, 3).join(' | '));
    summary('d055-landscape');
  } finally { await lb.browser.close(); }
})();
