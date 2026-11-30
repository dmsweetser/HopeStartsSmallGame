// probe-d046-reshoot.js — D-046 wildlife/novel-plant renders at desktop
// width (1280x800, tile = 96px), so the small ambient subjects read.
// Subjects are placed a known offset from the player, then the shot is
// cropped around the expected screen spot by the parent.
const lib = require('./lib');
const { launch, st, check, summary, sleep, teleport, shot, newGameViaUI, ev } = lib;

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 1280, height: 800 }, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    let s = await st(page);
    check('in play', s.mode === 'play');

    // forsythia: player 2 tiles east of the node (node is left of centre)
    const sp = await ev(page, () => {
      const g = window.__HSS.G;
      const f = g.novel.find(n => n.kind === 'forsythia');
      const r = g.novel.find(n => n.kind === 'raspberry');
      const b = g.wildlife.birds[0];
      const bf = g.wildlife.butterflies[0];
      const fi = g.wildlife.fish[0];
      return { forsythia: { x: f.x, y: f.y }, raspberry: { x: r.x, y: r.y },
        bird: { x: b.x, y: b.y }, butterfly: { x: bf.x, y: bf.y },
        fish: { x: fi.x, y: fi.y, seed: fi.seed } };
    });
    await teleport(page, sp.forsythia.x + 2, sp.forsythia.y);
    await sleep(600);
    await shot(page, 'd046w-novel-forsythia.png');
    await teleport(page, sp.raspberry.x + 2, sp.raspberry.y);
    await sleep(600);
    await shot(page, 'd046w-novel-raspberry.png');

    // bird perched: player 3 tiles east (bird left of centre, not flushed)
    await teleport(page, sp.bird.x + 3, sp.bird.y);
    await sleep(600);
    let bs = await ev(page, () => window.__HSS.G.wildlife.birds[0].state);
    check('bird perched at 3 tiles', bs === 'perch', 'state=' + bs);
    await shot(page, 'd046w-bird-perched.png');
    // bird flush: player 1 tile east; shoot at flyT ~1.2s (near the arc peak)
    await teleport(page, sp.bird.x + 1, sp.bird.y);
    await sleep(1200);
    bs = await ev(page, () => window.__HSS.G.wildlife.birds[0].state);
    check('bird flying', bs === 'fly', 'state=' + bs);
    await shot(page, 'd046w-bird-flush.png');

    // butterfly: player 2 tiles east of its anchor
    await teleport(page, sp.butterfly.x + 2, sp.butterfly.y);
    await sleep(600);
    await shot(page, 'd046w-butterfly.png');

    // fish: player 2 tiles east of the water tile; clock set to mid-jump, shoot at once
    await teleport(page, sp.fish.x + 2, sp.fish.y);
    await sleep(300);
    await ev(page, ([seed]) => {
      const g = window.__HSS.G;
      let t = (0.35 - seed * 5) % 5; if (t < 0) t += 5;
      g.time = t * 1000;
    }, [sp.fish.seed]);
    await shot(page, 'd046w-fish-jump.png');

    const r = summary('d046-reshoot');
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    process.exitCode = r.failCount ? 1 : 0;
  } finally {
    await browser.close();
  }
})();
