// probe-walk-poses2 — capture the canvas at exact walkDist phases while
// actually walking (no pause): the A step vs the synthesized mirror B step.
const L = require('./lib');
const fs = require('fs');
(async () => {
  const { browser, page, errors } = await L.launch({ clearSave: true, viewport: { width: 390, height: 844 } });
  await L.newGameViaUI(page, 0);
  await L.teleport(page, 600, 206);
  await L.sleep(300);
  await page.evaluate(() => {
    window.__CAPS = {};
    const targets = [6.6, 19.8, 33.0, 46.2];
    const cv = document.querySelector('canvas');
    const loop = () => {
      const g = window.__HSS.G;
      const phase = ((g.walkDist % 52.8) + 52.8) % 52.8;
      for (const t of targets) {
        if (window.__CAPS[t] === undefined && Math.abs(phase - t) < 1.5) {
          const off = document.createElement('canvas');
          off.width = 260; off.height = 180;
          const o = off.getContext('2d');
          o.drawImage(cv, cv.width / 2 - 130, cv.height / 2 - 90, 260, 180, 0, 0, 260, 180);
          window.__CAPS[t] = off.toDataURL('image/png');
        }
      }
      if (Object.keys(window.__CAPS).length < 4) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  await page.keyboard.down('ArrowRight');
  await L.sleep(5000);
  await page.keyboard.up('ArrowRight');
  const caps = await page.evaluate(() => window.__CAPS);
  console.log('INFO captured phases: ' + Object.keys(caps).join(','));
  for (const [t, url] of Object.entries(caps)) {
    fs.writeFileSync(`shots/walk-phase-${t}.png`, Buffer.from(url.split(',')[1], 'base64'));
  }
  console.log('INFO errors=' + errors.length);
  await browser.close();
  process.exit(0);
})().catch(e => { console.log('FATAL ' + e.stack); process.exit(1); });
