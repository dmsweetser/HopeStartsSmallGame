// probe-animals-scale.js — D-057: proper animal scale, 160 animals, wandering.
// A) roster: 160 total, 28/28/28/28/24/24; the original 40 spots/ids intact.
// B) placement: every spawn on its kind's habitat, standable, spaced, unique.
// C) journal rows show the new totals (x/28, x/24).
// D) drawn heights (measured off live drawImage calls) sit in sane
//    bands relative to Frank's drawn height.
// E) greeting still works on an animal; a greeted animal holds still
//    while the player is near (watch behaviour preserved).
// F) wandering: animals change tiles over time, stay inside their
//    home range, and never stand on water/road/path/solid tiles.
// Screenshots: a pasture scene with several kinds at relative scale,
// and an animal caught mid-walk.
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, teleport, shot, newGameViaUI, ev, clearDialogue, approachTile, tap } = lib;
const SOUND = { cow: "Moo.", duck: "Quack!", chicken: "Cluck.", sheep: "Baa.", goose: "Honk.", moose: "Bellow." };

async function roster(page) {
  return ev(page, () => {
    const H = window.__HSS, g = H.G;
    return g.animals.map(a => ({
      id: a.id, kind: a.kind, x: a.x, y: a.y, homeX: a.homeX, homeY: a.homeY,
      px: a.px, py: a.py, moving: !!a.moving, state: a.state,
      tile: H.tileAt(a.homeX, a.homeY), solid: H.isSolidTile(a.homeX, a.homeY),
    }));
  });
}

(async () => {
  const { browser, page, errors } = await launch({ clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    const s0 = await st(page);
    check('in play after new game', s0.mode === 'play');

    // ---------- A) roster ----------
    let animals = await roster(page);
    check('A: 160 animals', animals.length === 160, 'got ' + animals.length);
    const counts = {};
    for (const a of animals) counts[a.kind] = (counts[a.kind] || 0) + 1;
    check('A: counts cow 28 chicken 28 sheep 28 duck 28 goose 24 moose 24',
      counts.cow === 28 && counts.chicken === 28 && counts.sheep === 28 && counts.duck === 28 && counts.goose === 24 && counts.moose === 24,
      JSON.stringify(counts));
    check('A: original spots keep their ids (duck0, cow3, moose4, chicken39)',
      animals[0].id === 'duck0' && animals[0].homeX === 679 && animals[0].homeY === 200 &&
      animals[3].id === 'cow3' && animals[3].homeX === 674 && animals[3].homeY === 205 &&
      animals[4].id === 'moose4' && animals[4].homeX === 630 && animals[4].homeY === 246 &&
      animals[39].id === 'chicken39' && animals[39].homeX === 225 && animals[39].homeY === 255,
      JSON.stringify(animals[0]) + ' ' + JSON.stringify(animals[39]));

    // ---------- B) placement ----------
    const place = await ev(page, () => {
      const H = window.__HSS, g = H.G;
      const near = (x, y, ch, r) => {
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (H.tileAt(x + dx, y + dy) === ch) return true;
        return false;
      };
      const bad = [];
      const seen = new Set();
      g.animals.forEach((a, i) => {
        const key = a.homeX + ',' + a.homeY;
        if (seen.has(key)) bad.push(a.id + ' duplicate tile');
        seen.add(key);
        const c = H.tileAt(a.homeX, a.homeY);
        if ('~=-'.indexOf(c) >= 0) bad.push(a.id + ' on ' + c);
        if (H.isSolidTile(a.homeX, a.homeY)) bad.push(a.id + ' solid');
        if (i < 40) {
          // the hand-picked D-042/D-044 spots: grass/meadow, as placed
          if ('.M'.indexOf(c) < 0) bad.push(a.id + ' original off grass/meadow: ' + c);
        } else {
          // the D-057 generated 120: each kind on its own ground
          if ('CR'.indexOf(c) >= 0) bad.push(a.id + ' on ' + c);
          if ((a.kind === 'cow' || a.kind === 'sheep' || a.kind === 'chicken') && '.MF'.indexOf(c) < 0) bad.push(a.id + ' habitat ' + c);
          if ((a.kind === 'duck' || a.kind === 'goose') && !near(a.homeX, a.homeY, '~', 2)) bad.push(a.id + ' no water near');
          if (a.kind === 'moose' && !near(a.homeX, a.homeY, 'W', 2) && !near(a.homeX, a.homeY, 'O', 2)) bad.push(a.id + ' no woods near');
        }
      });
      let minSpace = 1e9;
      for (let i = 0; i < g.animals.length; i++) for (let j = i + 1; j < g.animals.length; j++) {
        const d = Math.abs(g.animals[i].homeX - g.animals[j].homeX) + Math.abs(g.animals[i].homeY - g.animals[j].homeY);
        if (d < minSpace) minSpace = d;
      }
      return { bad, minSpace };
    });
    check('B: every spawn on habitat, standable, unique', place.bad.length === 0, place.bad.slice(0, 5).join(' | '));
    check('B: min pairwise spawn spacing >= 3 tiles', place.minSpace >= 3, 'min=' + place.minSpace);

    // ---------- C) journal totals ----------
    const jrows = await ev(page, () => window.__HSS.journalRows(1).map(r => r.name));
    info('journal animal rows: ' + jrows.join(' ; '));
    check('C: journal shows /28 and /24 totals',
      jrows.some(n => /Cow 0\/28/.test(n)) && jrows.some(n => /Chicken 0\/28/.test(n)) &&
      jrows.some(n => /Sheep 0\/28/.test(n)) && jrows.some(n => /Duck 0\/28/.test(n)) &&
      jrows.some(n => /Goose 0\/24/.test(n)) && jrows.some(n => /Moose 0\/24/.test(n)),
      jrows.join(' ; '));

    // ---------- D) drawn heights from live drawImage calls ----------
    // The loader converts every walk sheet to a processed CANVAS, so
    // draws carry no src: sheets are identified by their pixel size
    // (animals 1280x1024, frank 1060x1024) and attributed to the
    // animal standing at the call's dest rect.
    await ev(page, () => {
      window.__drawLog = [];
      const proto = CanvasRenderingContext2D.prototype;
      if (!proto.__hssPatched) {
        const orig = proto.drawImage;
        proto.drawImage = function (...args) {
          const im = args[0];
          if (im && im.tagName === 'CANVAS' && args.length === 9) {
            window.__drawLog.push({ sw: im.width, sh: im.height, dx: args[5], dy: args[6], dw: args[7], dh: args[8] });
          }
          return orig.apply(this, args);
        };
        proto.__hssPatched = true;
      }
    });
    async function measureHeights(kind) {
      // stand next to one animal of the kind; it holds still (watch
      // radius) and draws standing frames at full height
      const target = await ev(page, k => {
        const g = window.__HSS.G;
        const a = g.animals.find(a => a.kind === k);
        return a ? { x: a.x, y: a.y, id: a.id } : null;
      }, kind);
      const ap = await approachTile(page, target.x, target.y);
      await teleport(page, ap.x, ap.y);
      let best = null;
      for (let tries = 0; tries < 6 && !best; tries++) {
        await sleep(250);
        await ev(page, () => { window.__drawLog.length = 0; });
        await sleep(700);
        best = await ev(page, id => {
          const g = window.__HSS.G;
          const a = g.animals.find(a => a.id === id);
          if (!a) return null;
          const near = (d, cx, feetY) => Math.abs(d.dx + d.dw / 2 - cx) <= 40 && Math.abs(d.dy + d.dh - feetY) <= 40;
          const mine = window.__drawLog.filter(d => d.sw === 1280 && d.sh === 1024 && near(d, a.px, a.py + 3)).map(d => d.dh);
          const frank = window.__drawLog.filter(d => d.sw === 1060 && d.sh === 1024 && near(d, g.px, g.py + 3)).map(d => d.dh);
          if (!mine.length || !frank.length) return null;
          return { kind: Math.max(...mine), frank: Math.max(...frank) };
        }, target.id);
      }
      return best;
    }
    const H = {};
    for (const kind of ['chicken', 'duck', 'goose', 'sheep', 'cow', 'moose']) {
      H[kind] = await measureHeights(kind);
      check('D: measured a drawn height for ' + kind, !!H[kind], JSON.stringify(H[kind]));
    }
    if (H.chicken && H.moose) {
      const fr = (k, f) => H[k][f] / H[k].frank;
      info('drawn heights: ' + ['chicken', 'duck', 'goose', 'sheep', 'cow', 'moose'].map(k => k + '=' + H[k].kind.toFixed(1) + 'px (' + fr(k, 'kind').toFixed(2) + 'x frank ' + H[k].frank.toFixed(1) + ')').join(' '));
      check('D: chicken and duck small (0.30-0.50x frank)', fr('chicken', 'kind') >= 0.30 && fr('chicken', 'kind') < 0.50 && fr('duck', 'kind') >= 0.30 && fr('duck', 'kind') < 0.50,
        'chicken ' + fr('chicken', 'kind').toFixed(2) + ' duck ' + fr('duck', 'kind').toFixed(2));
      check('D: goose and sheep medium (0.48-0.70x frank)', fr('goose', 'kind') >= 0.48 && fr('goose', 'kind') <= 0.70 && fr('sheep', 'kind') >= 0.48 && fr('sheep', 'kind') <= 0.70,
        'goose ' + fr('goose', 'kind').toFixed(2) + ' sheep ' + fr('sheep', 'kind').toFixed(2));
      check('D: cow near frank height (0.85-1.05x)', fr('cow', 'kind') >= 0.85 && fr('cow', 'kind') <= 1.05, 'cow ' + fr('cow', 'kind').toFixed(2));
      check('D: moose taller than frank (>1.0x)', fr('moose', 'kind') > 1.0, 'moose ' + fr('moose', 'kind').toFixed(2));
      check('D: ordering chicken<duck<goose<sheep<cow<moose',
        H.chicken.kind < H.duck.kind && H.duck.kind < H.goose.kind && H.goose.kind < H.sheep.kind && H.sheep.kind < H.cow.kind && H.cow.kind < H.moose.kind);
    }

    // ---------- E) greeting + watch freeze ----------
    const sheep = await ev(page, () => {
      const g = window.__HSS.G;
      const a = g.animals.find(a => a.kind === 'sheep');
      return { x: a.x, y: a.y, id: a.id };
    });
    const ap2 = await approachTile(page, sheep.x, sheep.y);
    await teleport(page, ap2.x, ap2.y);
    await sleep(400);
    await tap(page, 'z', 200);
    await sleep(300);
    const line = await ev(page, () => {
      const g = window.__HSS.G;
      return g.dialogue ? g.dialogue.lines[g.dialogue.i] : null;
    });
    check('E: greeting the sheep answers ' + SOUND.sheep, line === SOUND.sheep, 'got: ' + line);
    await clearDialogue(page);
    const posA = await ev(page, id => {
      const a = window.__HSS.G.animals.find(a => a.id === id);
      return { px: a.px, py: a.py };
    }, sheep.id);
    await sleep(3000);
    const posB = await ev(page, id => {
      const a = window.__HSS.G.animals.find(a => a.id === id);
      return { px: a.px, py: a.py };
    }, sheep.id);
    check('E: animal holds still while the player is near (watch/graze)', posA.px === posB.px && posA.py === posB.py,
      JSON.stringify(posA) + ' -> ' + JSON.stringify(posB));

    // ---------- scale-scene screenshot ----------
    const vantage = await ev(page, () => {
      const g = window.__HSS.G;
      let bestV = null;
      for (const c of g.animals) {
        const kinds = new Set();
        for (const a of g.animals) if (Math.abs(a.x - c.x) <= 4 && Math.abs(a.y - c.y) <= 2) kinds.add(a.kind);
        if (!bestV || kinds.size > bestV.n) bestV = { x: c.x, y: c.y, n: kinds.size, kinds: [...kinds] };
      }
      return bestV;
    });
    info('scale scene vantage: ' + JSON.stringify(vantage));
    const vap = await approachTile(page, vantage.x, vantage.y);
    await teleport(page, vap ? vap.x : vantage.x, vap ? vap.y : vantage.y);
    await sleep(700);
    await shot(page, 'animals-scale-pasture.png');
    check('SHOT: pasture scene frames >= 3 kinds', vantage.n >= 3, 'kinds=' + vantage.kinds.join(','));

    // ---------- F) wandering ----------
    await teleport(page, 689, 204); // back to the start house country
    await sleep(300);
    const before = await roster(page);
    const startTiles = {};
    for (const a of before) startTiles[a.id] = a.x + ',' + a.y;
    let moved = 0, sawMoving = false, viol = [];
    const deadline = Date.now() + 35000;
    while (Date.now() < deadline && (moved < 1 || !sawMoving)) {
      await sleep(1000);
      const now = await ev(page, () => {
        const H = window.__HSS, g = H.G;
        return g.animals.map(a => ({
          id: a.id, x: a.x, y: a.y, homeX: a.homeX, homeY: a.homeY, moving: !!a.moving,
          tile: H.tileAt(a.x, a.y), solid: H.isSolidTile(a.x, a.y),
        }));
      });
      for (const a of now) {
        if (startTiles[a.id] !== a.x + ',' + a.y) moved = Math.max(moved, 1);
        if (a.moving) sawMoving = true;
        if ('~=-'.indexOf(a.tile) >= 0 || a.solid) viol.push(a.id + ' on ' + a.tile + ' solid=' + a.solid);
        const hd = Math.hypot(a.x - a.homeX, a.y - a.homeY);
        if (hd > 9.5) viol.push(a.id + ' home range ' + hd.toFixed(1));
      }
    }
    info('wander watch: moved=' + moved + ' sawMoving=' + sawMoving + ' violations=' + viol.length);
    check('F: at least one animal changed tiles while wandering', moved >= 1);
    check('F: at least one animal observed mid-walk (moving)', sawMoving);
    check('F: no animal on water/road/path/solid, none out of home range', viol.length === 0, viol.slice(0, 5).join(' | '));

    // ---------- mid-walk screenshot ----------
    // Park the player in the annulus where an animal is visible but
    // outside its watch-freeze radius (192px < d < view edge), nudge
    // that animal's idle timer so it starts its own wander walk, and
    // shoot while it is mid-stride in frame.
    const walker = await ev(page, () => {
      const H = window.__HSS, g = H.G;
      // a generated cow in open country near the start house
      const a = g.animals.find(a => a.kind === 'cow' && Math.hypot(a.homeX - 689, a.homeY - 204) < 60) || g.animals.find(a => a.kind === 'cow');
      return { id: a.id, x: a.x, y: a.y };
    });
    info('mid-walk subject: ' + JSON.stringify(walker));
    let walkShot = false;
    const wdeadline = Date.now() + 25000;
    while (Date.now() < wdeadline && !walkShot) {
      const framed = await ev(page, id => {
        const H = window.__HSS, g = H.G;
        const a = g.animals.find(a => a.id === id);
        if (!a) return null;
        if (a.state === 'idle' && a.timer > 0.05) a.timer = 0.05; // nudge: start the stroll
        // hold the player ~218px east of the animal (west if blocked)
        for (const sgn of [1, -1]) {
          const nx = a.px + sgn * 218, ny = a.py;
          if (!H.boxSolid(nx, ny)) { g.px = nx; g.py = ny; g.trail = []; break; }
        }
        return { moving: !!a.moving, dx: Math.abs(a.px - g.px), dy: Math.abs(a.py - g.py), kind: a.kind };
      }, walker.id);
      if (framed && framed.moving && framed.dx <= 235 && framed.dy <= 150) {
        await sleep(60);
        await shot(page, 'animals-midwalk.png');
        info('mid-walk shot: ' + JSON.stringify(framed));
        walkShot = true;
      } else await sleep(120);
    }
    check('SHOT: an animal caught mid-walk in frame', walkShot);

    const r = summary('animals-scale');
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    if (errors.length) info('errors: ' + errors.join(' | '));
    process.exitCode = r.failCount ? 1 : 0;
  } finally {
    await browser.close();
  }
})();
