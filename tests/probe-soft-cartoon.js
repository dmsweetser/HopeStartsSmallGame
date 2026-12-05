// probe-soft-cartoon.js — Dec 5, 2026 Soft Cartoon tile restyle.
// Verifies: (1) the game boots to play with 0 page errors, (2) tile
// canvases still bake at 192px (288 tree tiles) and the TILE32_CACHE
// stays LRU-bounded under a mass bake, (3) the water region
// classification is unchanged (462 brooks / 82 ponds / 42 rivers),
// (4) grass sway and water animation frames still differ, (5) every
// tile char bakes without throwing in every season, (6) a battle
// still opens (its backdrop bakes from the same tiles), and takes
// screenshots: the mockup vantage (730,202) in summer, fall and
// winter, a brook close view, and the barn-endgame tilled field.
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const { check, info, summary, ev, teleport, shot, newGameViaUI, st, sleep } = require('./lib');
const EXE = process.env.HOME + '/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome';
const ROOT = process.env.HOME + '/workspace/hope-starts-small-game';

const EXPOSE = '\n;window.__HSS = { G, Input, Music, startBattle, startRun, startIntro, endIntro, loadGame, saveGame, newGame, isSolidTile, tileAt, playerTile, xpNext, alvinMaxHp, alvinAtk, animalMaxHp, animalAtk, fighterName, fighterMaxHp, moveName, knownMoves, shopRows, shopPrice, openShop, doSleep, doWine, seasonKey, fieldTilesList, boxSolid, tryInteract, collectWild, rescuedCount, wildFoundCount, totalGather, areaKeyAt, hasItem, startDialogue, advanceDialogue, journalRows, journalLayout, novelKindsFound, bagRows, bagLayout, slotSummaries, setSlot, STAGE, VW, VH, RES, TEXT, TILE32_CACHE, tileCanvas32 };\nwindow.TEXT = TEXT;\n';
function hooked(file) {
  const src = fs.readFileSync(file, 'utf8');
  const out = src.replace(/\}\)\(\);\s*$/, EXPOSE + '})();');
  if (!out.includes('__HSS')) throw new Error('hook failed for ' + file);
  return out;
}

(async () => {
  const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
    page.on('console', m => {
      if (m.type() !== 'error') return;
      const loc = (m.location() || {}).url || '';
      if (/zgo\.at|goatcounter/.test(loc)) return;
      errors.push('CONSOLE: ' + m.text() + (loc ? ' @ ' + loc : ''));
    });
    await page.route('**/game.js', route => route.fulfill({ contentType: 'application/javascript', body: hooked(path.join(ROOT, 'game.js')) }));
    await page.goto('http://localhost:8907/');
    await page.evaluate(() => { for (const k of ['hss-save-v1', 'hss-save-slot-1', 'hss-save-slot-2', 'hss-save-slot-3', 'hss-slot', 'hss-music']) localStorage.removeItem(k); });
    await page.goto('http://localhost:8907/index.html');
    await page.waitForFunction(() => window.__HSS && window.__HSS.G.worldReady, null, { timeout: 30000 });
    await sleep(400);
    await newGameViaUI(page);
    const s0 = await st(page);
    check('boots to play mode', s0.mode === 'play', 'mode=' + s0.mode);

    // (2) canvas sizes straight from the baker
    const sizes = await ev(page, () => {
      const H = window.__HSS;
      let tree = null;
      outer: for (let y = 0; y < H.G.rows; y += 3) for (let x = 0; x < H.G.cols; x += 3) {
        if (H.tileAt(x, y) === 'W') { tree = { x, y }; break outer; }
      }
      const g = H.tileCanvas32('.', 686, 200, 0);
      const w = H.tileCanvas32('~', 672, 204, 0);
      const t = tree ? H.tileCanvas32('W', tree.x, tree.y, 0) : null;
      return { grass: [g.width, g.height], water: [w.width, w.height], tree: t ? [t.width, t.height] : null };
    });
    info('tile canvas sizes: ' + JSON.stringify(sizes));
    check('grass tile bakes at 192x192', sizes.grass[0] === 192 && sizes.grass[1] === 192, JSON.stringify(sizes.grass));
    check('water tile bakes at 192x192', sizes.water[0] === 192 && sizes.water[1] === 192, JSON.stringify(sizes.water));
    check('tree tile bakes at 192x288', !!sizes.tree && sizes.tree[0] === 192 && sizes.tree[1] === 288, JSON.stringify(sizes.tree));

    // (3) water region classification unchanged
    const stats = await ev(page, () => window.__HSS.G.waterStats);
    check('water stats unchanged (462/82/42)', stats.brooks === 462 && stats.ponds === 82 && stats.rivers === 42, JSON.stringify(stats));

    // (4) animation frames differ at the canvas level: grass sway,
    // generic water, and one tile of each water kind
    const anim = await ev(page, () => {
      const H = window.__HSS, G = H.G;
      const out = {};
      out.grass = H.tileCanvas32('.', 686, 200, 0).toDataURL() !== H.tileCanvas32('.', 686, 200, 1).toDataURL();
      out.meadow = H.tileCanvas32('M', 686, 202, 0).toDataURL() !== H.tileCanvas32('M', 686, 202, 1).toDataURL();
      const find = (kind) => {
        for (let y = 150; y < 320; y++) for (let x = 150; x < 760; x++) {
          if (H.tileAt(x, y) === '~' && G.waterKind[y * G.cols + x] === kind) return { x, y };
        }
        return null;
      };
      for (const [name, kind] of [['brook', 1], ['pond', 2], ['river', 3]]) {
        const t = find(kind);
        out[name] = t ? (H.tileCanvas32('~', t.x, t.y, 0).toDataURL() !== H.tileCanvas32('~', t.x, t.y, 1).toDataURL()) : null;
        out[name + 'At'] = t;
      }
      return out;
    });
    info('anim: ' + JSON.stringify(anim));
    check('grass sway frames differ', anim.grass === true);
    check('meadow sway frames differ', anim.meadow === true);
    check('brook frames differ', anim.brook === true, JSON.stringify(anim.brookAt));
    check('pond frames differ', anim.pond === true, JSON.stringify(anim.pondAt));
    check('river frames differ', anim.river === true, JSON.stringify(anim.riverAt));

    // (5) every tile char bakes in every season without throwing
    const bakeAll = await ev(page, () => {
      const H = window.__HSS, G = H.G;
      const chars = ['.', 'M', 'F', 'R', 'C', 'W', 'O', 'S', '~', '=', '-', 'T'];
      const seasons = [[1, 'summer'], [31, 'fall'], [61, 'winter'], [91, 'spring']];
      const bad = [];
      for (const [day, want] of seasons) {
        G.endgame = { day, totalHarvested: 0, wineStep: 0, longTending: false, seedlingsPlanted: 0, scarecrowPlaced: false, frostTonight: false, fieldTiles: [], bushes: [] };
        if (H.seasonKey() !== want) { bad.push('season ' + want + ' got ' + H.seasonKey()); continue; }
        for (const ch of chars) {
          for (let v = 0; v < 4; v++) {
            try {
              // bake through the real path: find a live tile of this char if one exists
              const c = H.tileCanvas32(ch, 686 + v, 200 + v, v % 2);
              if (!c || !c.width) bad.push(ch + ' v' + v + ' ' + want + ': empty canvas');
            } catch (e) { bad.push(ch + ' v' + v + ' ' + want + ': ' + e.message); }
          }
        }
        // cleared variants of the tree tiles
        try { H.tileCanvas32('W', 686, 200, 0); H.tileCanvas32('O', 686, 200, 0); } catch (e) { bad.push('tree bake ' + want + ': ' + e.message); }
      }
      G.endgame = null;
      return bad;
    });
    check('all tile chars bake in all four seasons', bakeAll.length === 0, bakeAll.slice(0, 4).join(' ;; '));

    // (2b) mass bake -> cache stays bounded by the LRU cap
    await teleport(page, 650, 190);
    let mass = null;
    for (let y0 = 150; y0 < 230; y0 += 20) {
      mass = await ev(page, ([yy0]) => {
        const H = window.__HSS;
        for (let y = yy0; y < yy0 + 20; y++) for (let x = 580; x < 720; x++) {
          const ch = H.tileAt(x, y);
          H.tileCanvas32(ch, x, y, 0);
          if (ch === '~' || ch === '.' || ch === 'M') H.tileCanvas32(ch, x, y, 1);
        }
        return { entries: Object.keys(H.TILE32_CACHE).length };
      }, [y0]);
    }
    info('after mass bake: ' + JSON.stringify(mass));
    check('cache bounded by cap (<=1200 entries)', mass.entries <= 1200, 'entries=' + mass.entries);

    // (6) screenshots at the mockup vantage, three seasons
    await teleport(page, 730, 202); await sleep(1200);
    await shot(page, 'soft-summer.png');
    const setSeason = (day) => ev(page, ([d]) => {
      window.__HSS.G.endgame = { day: d, totalHarvested: 0, wineStep: 0, longTending: false, seedlingsPlanted: 0, scarecrowPlaced: false, frostTonight: false, fieldTiles: [], bushes: [] };
      return window.__HSS.seasonKey();
    }, [day]);
    check('season forced to fall', (await setSeason(31)) === 'fall');
    await teleport(page, 730, 202); await sleep(900);
    await shot(page, 'soft-fall.png');
    check('season forced to winter', (await setSeason(61)) === 'winter');
    await teleport(page, 730, 202); await sleep(900);
    await shot(page, 'soft-winter.png');
    await ev(page, () => { window.__HSS.G.endgame = null; });

    // brook close view: stand on a brook tile found by the scan
    const brookAt = anim.brookAt;
    if (brookAt) {
      await teleport(page, brookAt.x, brookAt.y); await sleep(900);
      await shot(page, 'soft-brook.png');
    } else {
      check('brook tile found for close view', false, 'scan found none');
    }

    // barn-endgame tilled field: endgame on, bushes planted on the
    // first field row, camera over the field
    const fieldInfo = await ev(page, () => {
      const H = window.__HSS, G = H.G;
      const ft = H.fieldTilesList();
      G.endgame = {
        day: 1, totalHarvested: 0, wineStep: 0, longTending: false,
        seedlingsPlanted: 0, scarecrowPlaced: false, frostTonight: false,
        fieldTiles: ft,
        bushes: ft.slice(0, 12).map((t, i) => ({ name: 'BUSH ' + i, x: t.x, y: t.y, stage: 3, needsWater: false, weeds: false, blanket: false })),
      };
      return { n: ft.length, first: ft[0], mid: ft[Math.min(18, ft.length - 1)], barn: G.barnTile };
    });
    info('field: ' + JSON.stringify(fieldInfo));
    check('endgame field tiles exist', fieldInfo.n >= 12, 'n=' + fieldInfo.n);
    await teleport(page, fieldInfo.mid.x, fieldInfo.mid.y); await sleep(900);
    await shot(page, 'soft-tilled.png');
    await ev(page, () => { window.__HSS.G.endgame = null; });

    // (7) a battle still opens on the new tiles (backdrop smoke test)
    await teleport(page, 700, 210); await sleep(300);
    const bset = await ev(page, () => {
      const H = window.__HSS;
      try { H.startBattle('beetle'); } catch (e) { return 'threw: ' + e.message; }
      return !!H.G.battle; // startBattle arms the encounter flash; the mode flips when it lands
    });
    // the encounter flash (battleFx 0.66s of white) plays first —
    // wait it out so the shot shows the battle, not the flash
    await page.waitForFunction(() => window.__HSS.G.battleFx <= 0, null, { timeout: 10000 }).catch(() => {});
    await sleep(600);
    const bstate = await ev(page, () => ({ mode: window.__HSS.G.mode, inBattle: !!window.__HSS.G.battle }));
    info('battle state: ' + JSON.stringify(bstate) + ' armed=' + bset);
    check('battle opens on new tiles', bset === true && bstate.inBattle, JSON.stringify(bstate));
    await shot(page, 'soft-battle.png');

    check('no page errors', errors.length === 0, errors.slice(0, 3).join(' ;; '));
    await context.close();
  } finally {
    await browser.close();
  }
  summary('soft-cartoon');
  process.exit(0);
})().catch(e => { console.error('PROBE CRASH', e); process.exit(1); });
