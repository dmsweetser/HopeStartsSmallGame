const lib = require('./lib');
const { launch, st, sleep, teleport, shot, newGameViaUI } = lib;
(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 1280, height: 800 }, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    await teleport(page, 482, 234); // 4 tiles east of thief 2: on screen, outside the radius
    await sleep(800);
    await shot(page, 'd038-thief-post-wide.png');
    console.log('errors:', JSON.stringify(errors));
  } catch (e) { console.log('PROBE ERROR: ' + (e && e.stack || e)); }
  finally { await browser.close(); }
})();
