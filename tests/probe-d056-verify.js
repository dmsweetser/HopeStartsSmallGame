// D-056 VERIFY: scrolling bag list on short screens. In landscape
// (780x360, VH~316) the content-sized bag box would not fit, so the
// row list scrolls: the box goes full-height, the visible window
// follows the cursor, and description / note slot / message slot /
// hint stay fixed in flow below the list — the overlap D-055 left
// behind on short screens is gone. Portrait keeps the D-055
// content-sized box with no scrolling.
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

// full live layout, for geometry and window assertions.
async function bagLayout(page) {
  return ev(page, () => {
    const H = window.__HSS, l = H.bagLayout(), g = H.G;
    return { scroll: l.scroll, vis: l.vis, top: l.top, rows: l.rows, bx: l.bx, by: l.by, bw: l.bw, bh: l.bh,
      descY: l.descY, noteY: l.noteY, msgY: l.msgY, hintY: l.hintY, VH: H.VH,
      sel: g.bagSel, hp: g.hp, berries: g.berries, msg: g.bagMsg };
  });
}

// the no-overlap contract at one cursor position: the selected row
// is inside the visible window, and desc / note / message / hint
// are stacked in flow with clear gaps, all inside the box.
async function checkBagAtCursor(page, label, expectSel, expectTop) {
  const L = await bagLayout(page);
  check(label + ': sel=' + expectSel, L.sel === expectSel, 'sel=' + L.sel);
  check(label + ': top=' + expectTop, L.top === expectTop, 'top=' + L.top + ' vis=' + L.vis);
  check(label + ': selected row is visible (top ' + L.top + ' <= sel ' + L.sel + ' < top+vis ' + (L.top + L.vis) + ')',
    L.sel >= L.top && L.sel < L.top + L.vis, 'sel=' + L.sel + ' top=' + L.top + ' vis=' + L.vis);
  check(label + ': box fits the screen (bh ' + L.bh + ' <= VH-12 ' + (L.VH - 12) + ')', L.bh <= L.VH - 12, 'bh=' + L.bh + ' VH=' + L.VH);
  check(label + ': message clears the description by >=30px', L.msgY - L.descY - 22 >= 30, 'msgY=' + L.msgY + ' descY=' + L.descY);
  check(label + ': message clears the note slot by >=8px', L.msgY - L.noteY - 22 >= 8, 'msgY=' + L.msgY + ' noteY=' + L.noteY);
  check(label + ': hint inside the box', L.hintY + 10 <= L.by + L.bh, 'hintY=' + L.hintY + ' bottom=' + (L.by + L.bh));
  return L;
}

(async () => {
  // Landscape leg: the short screen where scrolling must engage.
  const { browser, page, errors } = await launch({ viewport: { width: 780, height: 360 }, touch: true, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    await ev(page, (items) => {
      const g = window.__HSS.G;
      g.hp = 10; g.berries = 20;
      for (const k of items) g.bag[k] = 1;
    }, ALL_ITEMS);
    await openBag(page);
    let L = await bagLayout(page);
    check('full bag has 13 rows (12 items + feed)', L.rows.length === 13, 'rows=' + JSON.stringify(L.rows));
    check('feed row is last', L.rows[L.rows.length - 1] === 'feed');
    check('scroll engages on the short screen', L.scroll === true, 'scroll=' + L.scroll + ' VH=' + L.VH);
    check('box is full-height (bh = VH-12)', L.bh === L.VH - 12, 'bh=' + L.bh + ' VH=' + L.VH);
    const expectVis = Math.max(1, Math.floor((L.bh - 164) / 16));
    check('visible rows = floor((bh-164)/16) = ' + expectVis, L.vis === expectVis, 'vis=' + L.vis + ' bh=' + L.bh);
    check('window starts at the top on open (sel 0, top 0)', L.sel === 0 && L.top === 0, 'sel=' + L.sel + ' top=' + L.top);
    info('landscape: VH=' + L.VH + ' bh=' + L.bh + ' vis=' + L.vis + ' of ' + L.rows.length + ' rows');
    await shot(page, 'd056-bag-top.png');

    // Walk down through every row, then back up: every row must be
    // reachable, the window must follow, and nothing may overlap
    // at any cursor position. vis=8 of 13: top stays 0 until sel 8,
    // then top = sel - vis + 1.
    const visited = new Set([0]);
    await checkBagAtCursor(page, 'landscape sel 0', 0, 0);
    for (let sel = 1; sel <= 12; sel++) {
      await tap(page, 'ArrowDown', 150);
      await sleep(120);
      visited.add(sel);
      const expectTop = sel < L.vis ? 0 : sel - L.vis + 1;
      await checkBagAtCursor(page, 'landscape down to sel ' + sel, sel, expectTop);
    }
    check('every row visited on the way down (0..12)', visited.size === 13, 'visited=' + [...visited].sort((a, b) => a - b).join(','));
    // the feed row is the last one: feed from the scrolled position.
    L = await bagLayout(page);
    check('feed row visible at the bottom (top ' + L.top + ', vis ' + L.vis + ')', L.sel === 12 && L.sel >= L.top && L.sel < L.top + L.vis);
    await shot(page, 'd056-bag-bottom.png');
    await tap(page, 'z', 200);
    await sleep(200);
    L = await bagLayout(page);
    check('feed works mid-scroll: +1 HP and -1 berry', L.hp === 11 && L.berries === 19, 'hp=' + L.hp + ' berries=' + L.berries);
    check('feed message shows', L.msg === 'Alvin eats a berry. +1 HP.', 'msg=' + L.msg);
    await checkBagAtCursor(page, 'landscape sel 12 with message', 12, 12 - L.vis + 1);
    // walk back up to the top. The window is sticky: it only moves
    // when the cursor would leave it, so coming up the top stays
    // where the down-walk left it (5) until sel drops below it,
    // then top follows sel down.
    let expectTopUp = 12 - L.vis + 1;
    for (let sel = 11; sel >= 0; sel--) {
      await tap(page, 'ArrowUp', 150);
      await sleep(120);
      visited.add(sel);
      expectTopUp = Math.min(expectTopUp, sel);
      await checkBagAtCursor(page, 'landscape up to sel ' + sel, sel, expectTopUp);
    }
    // wrap: one more Down from the last row returns to the top, and
    // one Up from the top wraps to the last row, window included.
    await ev(page, () => { const H = window.__HSS; H.G.bagSel = H.bagRows().length - 1; });
    await sleep(200);
    L = await bagLayout(page);
    check('setup: at last row, window at bottom', L.sel === 12 && L.top === 12 - L.vis + 1, 'sel=' + L.sel + ' top=' + L.top);
    await tap(page, 'ArrowDown', 150);
    await sleep(200);
    await checkBagAtCursor(page, 'landscape wrap down to sel 0', 0, 0);
    await tap(page, 'ArrowUp', 150);
    await sleep(200);
    await checkBagAtCursor(page, 'landscape wrap up to sel 12', 12, 12 - L.vis + 1);
    // a non-heal row mid-list shows desc + note with clear separation.
    // (The window is still at top 5 from the wrap-up; sel 5 is
    // visible there, so the window correctly stays put.)
    await ev(page, () => { const H = window.__HSS; H.G.bagSel = H.bagRows().indexOf('shears'); });
    await sleep(200);
    await checkBagAtCursor(page, 'landscape shears selected', 5, 5);
    await closeBag(page);
    // typical small bag in landscape: no scrolling, opens fine.
    await ev(page, () => {
      const g = window.__HSS.G;
      g.bag = { blueberries: 1, basket: 1, 'watering-can': 1 };
      g.bagMsg = null; g.bagSel = 0;
    });
    await openBag(page);
    L = await bagLayout(page);
    check('typical landscape bag has 4 rows', L.rows.length === 4, 'rows=' + JSON.stringify(L.rows));
    check('typical landscape bag does not scroll', L.scroll === false, 'scroll=' + L.scroll);
    await checkBagAtCursor(page, 'landscape typical bag', 0, 0);
    await shot(page, 'd056-bag-typical-landscape.png');
    await closeBag(page);
    check('0 page errors (landscape)', errors.length === 0, errors.slice(0, 3).join(' | '));
    summary('d056-landscape');
  } finally { await browser.close(); }

  // Portrait leg: the D-055 content-sized box, no scrolling.
  const pb = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    const page2 = pb.page;
    await sleep(600);
    await newGameViaUI(page2, 0);
    await ev(page2, (items) => {
      const g = window.__HSS.G;
      g.hp = 10; g.berries = 20;
      for (const k of items) g.bag[k] = 1;
    }, ALL_ITEMS);
    await openBag(page2);
    const L2 = await bagLayout(page2);
    check('portrait full bag has 13 rows', L2.rows.length === 13, 'rows=' + JSON.stringify(L2.rows));
    check('portrait full bag does not scroll', L2.scroll === false, 'scroll=' + L2.scroll);
    check('portrait vis covers all rows', L2.vis === 13, 'vis=' + L2.vis);
    check('portrait hint is 16px above the box bottom', L2.hintY === L2.by + L2.bh - 16, 'hintY=' + L2.hintY + ' bottom=' + (L2.by + L2.bh));
    await checkBagAtCursor(page2, 'portrait full bag', 0, 0);
    await closeBag(page2);
    check('0 page errors (portrait)', pb.errors.length === 0, pb.errors.slice(0, 3).join(' | '));
    summary('d056-portrait');
  } finally { await pb.browser.close(); }
})();
