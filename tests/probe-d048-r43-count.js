// Count ground-splash strokes by their strokeStyle (#d8e2ec) on a rain day.
const lib = require('./lib.js');
const { launch, check, summary, ev, sleep, newGameViaUI, teleport } = lib;
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const isRainDay = d => mulberry32((d * 2654435761) ^ 0x9e3779b9)() < 0.22;
(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, clearSave: true });
  await ev(page, () => {
    window.__splash = 0; window.__frames = 0;
    const origStroke = CanvasRenderingContext2D.prototype.stroke;
    CanvasRenderingContext2D.prototype.stroke = function () {
      if (this.strokeStyle === '#d8e2ec') window.__splash++;
      return origStroke.apply(this, arguments);
    };
    return 1;
  });
  await newGameViaUI(page, 0);
  await teleport(page, 689, 204);
  let rainDay = 0;
  for (let d = 1; d <= 40; d++) if (isRainDay(d)) { rainDay = d; break; }
  await ev(page, d => { const G = window.__HSS.G; G.day = d; G.clockMin = 10 * 60; return 1; }, rainDay);
  await sleep(1000);
  const n = await ev(page, () => window.__splash);
  check('ground splashes drawn (8/frame) on a rain day', n > 50, 'ground-splash strokes in 1s=' + n);
  console.log(errors.length ? 'PAGE ERRORS: ' + errors.join(' | ') : 'PASS 0 page errors');
  summary('probe-d048-r43-count');
  await browser.close();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
