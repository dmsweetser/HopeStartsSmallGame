// probe-d046-shots.js — D-046 renders, viewed firsthand by the parent:
// a perched bird, the same bird mid-flush, butterflies over a meadow,
// a fish mid-jump, a forsythia and a raspberry plant in the world.
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, teleport, shot, newGameViaUI, ev, clearDialogue, tap } = lib;

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    let s = await st(page);
    check('in play', s.mode === 'play');

    // ---- perched bird, then the same bird mid-flush ----
    const b0 = await ev(page, () => {
      const b = window.__HSS.G.wildlife.birds[0];
      return { x: b.x, y: b.y };
    });
    // stand 3 tiles off so it does not flush yet
    const stand = await ev(page, ([bx, by]) => {
      const H = window.__HSS;
      for (const [dx, dy] of [[3, 0], [-3, 0], [0, 3], [0, -3], [3, 1], [-3, -1]]) {
        if (!H.isSolidTile(bx + dx, by + dy)) return { x: bx + dx, y: by + dy };
      }
      return null;
    }, [b0.x, b0.y]);
    check('found a stand-off tile 3 from the bird', !!stand, JSON.stringify(stand));
    await teleport(page, stand.x, stand.y);
    await sleep(600);
    let bs = await ev(page, () => window.__HSS.G.wildlife.birds[0].state);
    check('bird still perched at 3 tiles', bs === 'perch', 'state=' + bs);
    await shot(page, 'd046-bird-perched.png');
    // step in: it flushes; shoot mid-flight (flyT ~1s of 2.5s, near the arc peak)
    await teleport(page, b0.x + 1, b0.y);
    await sleep(1000);
    bs = await ev(page, () => window.__HSS.G.wildlife.birds[0].state);
    check('bird flying after approach', bs === 'fly', 'state=' + bs);
    await shot(page, 'd046-bird-flush.png');

    // ---- butterflies over a meadow ----
    const bf = await ev(page, () => {
      const b = window.__HSS.G.wildlife.butterflies[0];
      return { x: b.x, y: b.y };
    });
    const bap = await ev(page, ([bx, by]) => {
      const H = window.__HSS;
      for (const [dx, dy] of [[1, 1], [1, 0], [0, 1], [-1, 1]]) {
        if (!H.isSolidTile(bx + dx, by + dy)) return { x: bx + dx, y: by + dy };
      }
      return null;
    }, [bf.x, bf.y]);
    await teleport(page, bap.x, bap.y);
    await sleep(700);
    await shot(page, 'd046-butterflies.png');

    // ---- fish mid-jump: set the clock so fish 0 is mid-arc, shoot at once ----
    const f0 = await ev(page, () => {
      const f = window.__HSS.G.wildlife.fish[0];
      return { x: f.x, y: f.y, seed: f.seed };
    });
    const fap = await ev(page, ([fx, fy]) => {
      const H = window.__HSS;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0]]) {
        if (!H.isSolidTile(fx + dx, fy + dy)) return { x: fx + dx, y: fy + dy };
      }
      return null;
    }, [f0.x, f0.y]);
    await teleport(page, fap.x, fap.y);
    await sleep(300);
    await ev(page, ([seed]) => {
      const g = window.__HSS.G;
      const target = 0.35; // mid-arc of the 0.8s jump, inside the 5s cycle
      let t = (target - seed * 5) % 5; if (t < 0) t += 5;
      g.time = t * 1000;
    }, [f0.seed]);
    await shot(page, 'd046-fish-jump.png');

    // ---- novel plants in the world: a forsythia (flower) and a raspberry (berry) ----
    const spots = await ev(page, () => {
      const g = window.__HSS.G;
      const f = g.novel.find(n => n.kind === 'forsythia' && !g.novelFound[n.id]);
      const r = g.novel.find(n => n.kind === 'raspberry' && !g.novelFound[n.id]);
      return { forsythia: { x: f.x, y: f.y }, raspberry: { x: r.x, y: r.y } };
    });
    for (const [kind, sp] of [['forsythia', spots.forsythia], ['raspberry', spots.raspberry]]) {
      const ap = await ev(page, ([tx, ty]) => {
        const H = window.__HSS;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
          if (!H.isSolidTile(tx + dx, ty + dy)) return { x: tx + dx, y: ty + dy };
        }
        return null;
      }, [sp.x, sp.y]);
      await teleport(page, ap.x, ap.y);
      await sleep(600);
      await shot(page, 'd046-novel-' + kind + '.png');
    }

    const r = summary('d046-shots');
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    if (errors.length) info('errors: ' + errors.join(' | '));
    process.exitCode = r.failCount ? 1 : 0;
  } finally {
    await browser.close();
  }
})();
