// probe-d048-r43-r50.js — R43 rain ground splashes, R44 star twinkle (night A/B),
// R48 toast gold border, R49 register sparkles, R50 area-toast gold rule.
const lib = require('./lib.js');
const { launch, check, summary, st, ev, sleep, shot, newGameViaUI, teleport } = lib;
// replicate the game's mulberry32 + dayWeather exactly (game.js:58, dayWeather)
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
  await newGameViaUI(page, 0);
  await teleport(page, 689, 204); // home
  await sleep(300);
  // R43: first rain day in 1..40, daytime
  let rainDay = 0;
  for (let d = 1; d <= 40; d++) if (isRainDay(d)) { rainDay = d; break; }
  check('a rain day exists in 1..40', rainDay > 0, 'rainDay=' + rainDay);
  await ev(page, d => { const G = window.__HSS.G; G.day = d; G.clockMin = 10 * 60; return 1; }, rainDay);
  await sleep(600);
  await shot(page, 'd048-r43-rain.png');
  // R44: a dry night — two shots 700ms apart, diff the top band (stars twinkle on a ~2.6s sine)
  let dryDay = 0;
  for (let d = 1; d <= 40; d++) if (!isRainDay(d)) { dryDay = d; break; }
  await ev(page, d => { const G = window.__HSS.G; G.day = d; G.clockMin = 23 * 60; return 1; }, dryDay);
  await sleep(600);
  const diff = await ev(page, async () => {
    const c = document.querySelector('canvas');
    const g = c.getContext('2d');
    const grab = () => g.getImageData(0, 0, c.width, c.height).data;
    const a = grab();
    await new Promise(r => setTimeout(r, 700));
    const b = grab();
    // top band of the stage (sky region): backing y 367..560, x 0..632
    let n = 0;
    for (let y = 367; y < 560; y += 2) for (let x = 0; x < 632; x += 2) {
      const i = (y * 632 + x) * 4;
      if (Math.abs(a[i] - b[i]) > 12 || Math.abs(a[i + 1] - b[i + 1]) > 12 || Math.abs(a[i + 2] - b[i + 2]) > 12) n++;
    }
    return n;
  });
  check('night sky changes between frames (twinkle)', diff > 0, 'differing px in top band=' + diff);
  await shot(page, 'd048-r44-night.png');
  // R48: force a toast, screenshot the bottom panel
  await ev(page, () => { const G = window.__HSS.G; G.clockMin = 10 * 60; G.toast = { text: 'Rain in the night — the field is watered', until: G.time + 20000 }; return 1; });
  await sleep(200);
  await shot(page, 'd048-r48-toast.png');
  // R49: mark three rescues, open the register
  await ev(page, () => {
    const G = window.__HSS.G;
    G.rescues = { HOPE: true, LAMPLIGHT: true, VESPER: true };
    G.toast = null; G.registerOpen = true;
    return 1;
  });
  await sleep(200);
  await shot(page, 'd048-r49-register.png');
  // R50: force the area toast (keep the current area key), screenshot
  await ev(page, () => {
    const G = window.__HSS.G;
    G.registerOpen = false;
    if (!G.areaKey) G.areaKey = 'towpath';
    G.areaToastT = G.time + 20000;
    return 1;
  });
  await sleep(200);
  await shot(page, 'd048-r50-areatoast.png');
  console.log(errors.length ? 'PAGE ERRORS: ' + errors.join(' | ') : 'PASS 0 page errors');
  summary('probe-d048-r43-r50');
  await browser.close();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
