// t06 — endgame: arrival, the honest tend cycle, sleep/seasons, frost,
// deer/scarecrow, harvest thresholds, wine batches 1 + 2, the Tasting,
// Long Tending, the 96-bush field, seedlings, winter rest, save round-trip.
const L = require('./lib');

function barnTile(page) {
  return L.ev(page, () => { const b = window.__HSS.G.barnTile; return { x: b.x, y: b.y, w: b.w, h: b.h }; });
}
async function openBarnMenu(page) {
  const barn = await barnTile(page);
  const app = await L.approachTile(page, barn.x + 2, barn.y + barn.h - 1);
  if (!app) return null;
  await L.teleport(page, app.x, app.y);
  await L.sleep(200);
  await L.tap(page, 'z', 250);
  let s = await L.st(page);
  if (s.dialogue) { await L.clearDialogue(page); s = await L.st(page); }
  if (!s.choice) { await L.tap(page, 'z', 250); s = await L.st(page); }
  if (s.dialogue) { await L.clearDialogue(page); s = await L.st(page); }
  return s.choice ? s : null;
}
async function barnPick(page, label) { // pick a barn-menu option by its text
  const s = await L.st(page);
  if (!s.choice) return false;
  const idx = s.choiceOpts.indexOf(label);
  if (idx < 0) return false;
  return L.choose(page, idx);
}
async function sleepAtBarn(page) {
  const s = await openBarnMenu(page);
  if (!s) return false;
  const sleepLabel = await L.ev(page, () => window.TEXT.tend.sleep);
  if (!await barnPick(page, sleepLabel)) return false;
  await L.sleep(250);
  const s2 = await L.st(page);
  if (!s2.choice) return false;
  await L.choose(page, 0); // "Sleep" over "Stay"
  await L.sleep(400);
  return true;
}
// collect the text of every dialogue line that plays while clearing
async function clearDialogueCollect(page, maxPresses = 120) {
  const seen = [];
  for (let i = 0; i < maxPresses; i++) {
    const s = await L.st(page);
    if (!s.dialogue) break;
    const lines = await L.ev(page, () => {
      const d = window.__HSS.G.dialogue;
      return d ? d.lines.slice(d.i) : [];
    });
    for (const l of lines) if (!seen.includes(l)) seen.push(l);
    await L.tap(page, 'z', 130);
  }
  return seen;
}
async function tendBushAt(page, bush) { // stand adjacent, press Z once
  const app = await L.approachTile(page, bush.x, bush.y);
  if (!app) return false;
  await L.teleport(page, app.x, app.y);
  await L.sleep(150);
  await L.tap(page, 'z', 250);
  await L.sleep(150);
  return true;
}

(async () => {
  const { browser, page, errors } = await L.launch({ clearSave: true });
  await L.newGameViaUI(page, 0); // Frank
  const end = await L.ev(page, () => ({ ...window.__HSS.G.endTile }));

  // ---- arrival ----
  const app = await L.approachTile(page, end.x, end.y);
  await L.teleport(page, app.x, app.y);
  await L.sleep(400);
  let s = await L.st(page);
  if (s.dialogue) { // arrival scene
    const lines = await clearDialogueCollect(page);
    L.check('endgame: arrival dialogue plays', lines.length > 0, lines.length + ' lines');
  }
  s = await L.st(page);
  L.check('endgame: arrival registers at the barn land', s.arrived === true, 'arrived=' + s.arrived);
  L.check('endgame: field plants 12 named bushes at arrival', s.eg && s.eg.bushes === 12, 'bushes=' + (s.eg && s.eg.bushes));
  const tiles = await L.fieldTiles(page);
  L.check('endgame: field has room for 96 (12x8)', tiles.length >= 96, '' + tiles.length);
  await L.shot(page, 't06-arrival-field.png');

  // ---- rest at the barn ----
  await L.ev(page, () => { window.__HSS.G.hp = 3; });
  {
    const m = await openBarnMenu(page);
    L.check('endgame: barn menu opens', !!m, JSON.stringify(m && m.choiceOpts));
    const restLabel = await L.ev(page, () => window.TEXT.shop.restRow);
    const ok = m && await barnPick(page, restLabel);
    s = await L.st(page);
    L.check('endgame: barn rest restores Alvin to full HP', ok && s.hp === s.maxHp, 'hp ' + s.hp + '/' + s.maxHp);
  }

  // ---- the honest tend cycle: water/weed/grow one bush to ripe, harvest it ----
  let honestHarvest = false, daysUsed = 0;
  for (let d = 0; d < 45 && !honestHarvest; d++) {
    daysUsed++;
    let bs = await L.bushes(page);
    let b = bs[0];
    if (b.weeds || b.needsWater || b.stage === 4) await tendBushAt(page, b);
    await L.sleep(200);
    s = await L.st(page);
    if (s.eg && s.eg.totalHarvested > 0) { honestHarvest = true; break; }
    if (!await sleepAtBarn(page)) { L.info('sleep failed on day loop ' + d); break; }
  }
  s = await L.st(page);
  L.check('endgame: honest tend cycle grows a bush to ripe and harvests it', honestHarvest, 'days=' + daysUsed + ' totalHarvested=' + (s.eg && s.eg.totalHarvested));
  L.check('endgame: harvested bush drops back to stage 2 and needs water', (await L.bushes(page))[0].stage === 2 && (await L.bushes(page))[0].needsWater === true);
  L.info('honest cycle took ' + daysUsed + ' sleeps; totalHarvested=' + s.eg.totalHarvested + ' berries=' + s.berries);

  // ---- winter rest: tending is refused in winter ----
  await L.ev(page, () => { window.__HSS.G.endgame.day = 61; }); // winter
  {
    const bs = await L.bushes(page);
    const before = JSON.stringify(bs[0]);
    await tendBushAt(page, bs[0]);
    await L.sleep(300);
    const after = JSON.stringify((await L.bushes(page))[0]);
    const toast = (await L.st(page)).toast;
    L.check('endgame: winter tending is refused, bush unchanged', before === after, 'toast=' + toast);
  }
  await L.ev(page, () => { window.__HSS.G.endgame.day = 1; }); // back to summer

  // ---- frost: blanket protects, unblanketed bushes get bitten ----
  await L.ev(page, () => {
    const H = window.__HSS, eg = H.G.endgame;
    eg.day = 31; // fall
    eg.frostTonight = true;
    H.G.bag['frost-blanket'] = 1;
    eg.bushes.forEach((b, i) => { b.stage = 3; b.needsWater = false; b.weeds = false; b.blanket = false; });
  });
  {
    const bs = await L.bushes(page);
    await tendBushAt(page, bs[0]); // blanket toggle on bush 0 (frost tonight + blanket item)
    const b0 = (await L.bushes(page))[0];
    L.check('endgame: frost blanket toggles on before a frost night', b0.blanket === true, JSON.stringify(b0));
    const beforeStages = (await L.bushes(page)).map(b => b.stage);
    await sleepAtBarn(page);
    const after = await L.bushes(page);
    const bitten = after.filter((b, i) => i > 0 && b.stage < beforeStages[i]).length;
    L.check('endgame: frost night bites unblanketed bushes', bitten > 0, 'bitten=' + bitten + '/11');
    L.check('endgame: blanketed bush survives the frost night (not bitten)', after[0].stage >= 3 && after[0].blanket === false, 'stage=' + after[0].stage + ' blanket=' + after[0].blanket);
  }
  await L.ev(page, () => { window.__HSS.G.endgame.day = 1; });

  // ---- deer: stage-4 bushes get nipped without a scarecrow ----
  await L.ev(page, () => {
    const eg = window.__HSS.G.endgame;
    eg.bushes.forEach(b => { b.stage = 4; b.needsWater = false; b.weeds = false; });
  });
  {
    let nipped = 0;
    for (let d = 0; d < 15 && nipped === 0; d++) {
      const before = (await L.bushes(page)).map(b => b.stage);
      await sleepAtBarn(page);
      const after = (await L.bushes(page)).map(b => b.stage);
      nipped = after.filter((st, i) => before[i] === 4 && st === 3).length;
    }
    L.check('endgame: deer nip ripe bushes without a scarecrow', nipped > 0, 'nipped=' + nipped);
  }
  // ---- scarecrow: place it, then ripe bushes stop getting nipped ----
  await L.ev(page, () => {
    const H = window.__HSS, eg = H.G.endgame;
    H.G.bag['scarecrow'] = 1;
    eg.bushes.forEach(b => { b.stage = 4; b.needsWater = false; b.weeds = false; });
  });
  {
    const m = await openBarnMenu(page);
    const label = await L.ev(page, () => window.TEXT.items.scarecrow.name);
    const ok = m && await barnPick(page, label);
    s = await L.st(page);
    L.check('endgame: scarecrow places from the barn menu', ok && s.eg.scarecrowPlaced === true, 'placed=' + (s.eg && s.eg.scarecrowPlaced));
    let nipped = 0;
    for (let d = 0; d < 10; d++) {
      const before = (await L.bushes(page)).map(b => b.stage);
      await sleepAtBarn(page);
      const after = (await L.bushes(page)).map(b => b.stage);
      nipped += after.filter((st, i) => before[i] === 4 && st === 3).length;
    }
    L.check('endgame: scarecrow stops deer nips over 10 nights', nipped === 0, 'nipped=' + nipped);
  }

  // ---- seedlings ----
  await L.ev(page, () => { window.__HSS.G.bag['seedlings'] = 1; });
  {
    const before = (await L.bushes(page)).length;
    const m = await openBarnMenu(page);
    const label = await L.ev(page, () => window.TEXT.items.seedlings.name);
    const ok = m && await barnPick(page, label);
    s = await L.st(page);
    L.check('endgame: seedling plants from the barn menu', ok && s.eg.bushes === before + 1 && s.eg.seedlingsPlanted === 1, 'bushes ' + before + '->' + s.eg.bushes);
  }

  // ---- wine batch 1 (threshold 300 + 2 honey) ----
  await L.ev(page, () => { const H = window.__HSS; H.G.endgame.totalHarvested = 300; H.G.bag['honey'] = 2; });
  {
    const m = await openBarnMenu(page);
    const wineLabel = await L.ev(page, () => window.TEXT.tend.wineAtBarn);
    L.check('endgame: wine option appears at 300 harvested + 2 honey', !!m && m.choiceOpts.includes(wineLabel), JSON.stringify(m && m.choiceOpts));
    const ok = m && await barnPick(page, wineLabel);
    const lines = await clearDialogueCollect(page);
    s = await L.st(page);
    L.check('endgame: wine batch 1 plays (tart) and sets wineStep 1', ok && s.eg.wineStep === 1, 'wineStep=' + s.eg.wineStep + ' lines=' + lines.length);
    L.check('endgame: batch 1 consumes 2 honey', (s.bag['honey'] || 0) === 0, 'honey=' + s.bag['honey']);
  }

  // ---- wine batch 2 (threshold 450 + 2 honey) -> the Tasting ----
  await L.ev(page, () => { const H = window.__HSS; H.G.endgame.totalHarvested = 450; H.G.bag['honey'] = 2; });
  {
    const m = await openBarnMenu(page);
    const wineLabel = await L.ev(page, () => window.TEXT.tend.wineAtBarn);
    const ok = m && await barnPick(page, wineLabel);
    await L.sleep(300);
    await L.shot(page, 't06-tasting.png');
    const lines = await clearDialogueCollect(page);
    const text = lines.join(' ');
    s = await L.st(page);
    L.check('endgame: wine batch 2 sets wineStep 2', ok && s.eg.wineStep === 2, 'wineStep=' + s.eg.wineStep);
    L.check('endgame: the Tasting plays — pastor and wife at the table', /pastor/i.test(text) && /wife/i.test(text), 'lines=' + lines.length);
    L.check('endgame: Oma is present at the Tasting', /Oma/.test(text), '');
    L.check('endgame: closing plays and Long Tending begins', s.eg.longTending === true, 'longTending=' + s.eg.longTending);
    L.info('tasting lines heard: ' + lines.length);
  }
  await L.shot(page, 't06-long-tending.png');

  // ---- Long Tending: another batch at 150 + 2 honey ----
  await L.ev(page, () => { const H = window.__HSS; H.G.endgame.totalHarvested = 150; H.G.bag['honey'] = 2; });
  {
    const m = await openBarnMenu(page);
    const wineLabel = await L.ev(page, () => window.TEXT.tend.wineAtBarn);
    L.check('endgame: Long Tending offers another batch at 150 + 2 honey', !!m && m.choiceOpts.includes(wineLabel));
    const ok = m && await barnPick(page, wineLabel);
    await clearDialogueCollect(page);
    s = await L.st(page);
    L.check('endgame: Long Tending batch consumes 150 harvested', ok && s.eg.totalHarvested === 0, 'totalHarvested=' + s.eg.totalHarvested);
  }

  // ---- post-arrival wild gather joins the field at sleep ----
  {
    const before = (await L.bushes(page)).length;
    const w = (await L.wildList(page)).find(x => !x.found);
    const app2 = await L.approachTile(page, w.x, w.y);
    await L.teleport(page, app2.x, app2.y);
    await L.sleep(150);
    await L.walkTo(page, w.x, w.y, { timeout: 20000 });
    s = await L.st(page);
    L.check('endgame: wild plant gathered after arrival', s.wild === 1, 'wild=' + s.wild);
    await sleepAtBarn(page);
    const after = await L.bushes(page);
    L.check('endgame: gathered wild plant takes its place in the field at sleep', after.length === before + 1 && after.some(b => b.wildId === w.id), 'bushes ' + before + '->' + after.length);
  }

  // ---- the 96-bush field: full gather before arrival ----
  {
    const { browser: b2, page: p2, errors: e2 } = await L.launch({ clearSave: true });
    await L.newGameViaUI(p2, 0);
    await L.ev(p2, () => {
      const H = window.__HSS, g = H.G;
      g.wildOrder = g.wild.map(w => w.id);
      g.wild.forEach(w => { g.wildFound[w.id] = true; });
      g.fullGatherDone = true;
    });
    const end2 = await L.ev(p2, () => ({ ...window.__HSS.G.endTile }));
    const app2 = await L.approachTile(p2, end2.x, end2.y);
    await L.teleport(p2, app2.x, app2.y);
    await L.sleep(400);
    await L.clearDialogue(p2);
    const s2 = await L.st(p2);
    L.check('endgame: field holds all 96 bushes after a full gather', s2.eg && s2.eg.bushes === 96, 'bushes=' + (s2.eg && s2.eg.bushes));
    L.check('endgame: no errors in the full-field run', e2.length === 0, e2.join(' | '));
    await b2.close();
  }

  // ---- save / continue round-trip keeps endgame state ----
  {
    const snap = await L.saveRaw(page);
    const egBefore = await L.st(page);
    const { browser: b3, page: p3, errors: e3 } = await L.launch({ seedSave: snap });
    // title -> CONTINUE (index 1)
    let s3 = await L.st(p3);
    L.check('endgame: save round-trip shows CONTINUE on the title', s3.mode === 'title' && s3.titleSel !== undefined, 'mode=' + s3.mode);
    for (let i = 0; i < 6 && (await L.st(p3)).titleSel !== 1; i++) await L.tap(p3, 'ArrowDown', 120);
    await L.tap(p3, 'z', 300);
    await L.clearDialogue(p3);
    s3 = await L.st(p3);
    L.check('endgame: CONTINUE restores the endgame (bushes, wineStep, longTending)', s3.mode === 'play' && s3.eg && s3.eg.bushes === egBefore.eg.bushes && s3.eg.wineStep === egBefore.eg.wineStep && s3.eg.longTending === true,
      'mode=' + s3.mode + ' bushes=' + (s3.eg && s3.eg.bushes) + ' wineStep=' + (s3.eg && s3.eg.wineStep));
    L.check('endgame: no errors in the continue run', e3.length === 0, e3.join(' | '));
    await b3.close();
  }

  L.check('endgame: no errors across the whole endgame run', errors.length === 0, errors.join(' | '));
  await browser.close();
  L.summary('t06');
  process.exit(0);
})().catch(e => { console.log('FATAL ' + e.stack); process.exit(1); });
