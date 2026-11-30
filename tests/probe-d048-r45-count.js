// Count the two cloud layers' main-lobe ellipses (first layer rx~68, second rx~44, RES=2).
const lib = require('./lib.js');
const { launch, check, summary, ev, sleep, newGameViaUI, teleport } = lib;
(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 1280, height: 800 }, clearSave: true });
  await ev(page, () => {
    window.__c1 = 0; window.__c2 = 0;
    const orig = CanvasRenderingContext2D.prototype.ellipse;
    CanvasRenderingContext2D.prototype.ellipse = function (x, y, rx, ry) {
      if (rx > 67 && rx < 69) window.__c1++;
      if (rx > 43 && rx < 45) window.__c2++;
      return orig.apply(this, arguments);
    };
    return 1;
  });
  await newGameViaUI(page, 0);
  await teleport(page, 689, 204);
  await ev(page, () => { const G = window.__HSS.G; G.clockMin = 10 * 60; return 1; });
  await sleep(1000);
  const r = await ev(page, () => ({ c1: window.__c1, c2: window.__c2 }));
  check('first cloud layer draws', r.c1 > 20, 'layer-1 ellipses in 1s=' + r.c1);
  check('second cloud layer draws', r.c2 > 10, 'layer-2 ellipses in 1s=' + r.c2);
  console.log(errors.length ? 'PAGE ERRORS: ' + errors.join(' | ') : 'PASS 0 page errors');
  summary('probe-d048-r45-count');
  await browser.close();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
