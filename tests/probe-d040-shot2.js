const lib = require('./lib');
const { launch, st, sleep, teleport, shot, newGameViaUI } = lib;
(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 1280, height: 800 }, clearSave: true });
  await newGameViaUI(page, 0);
  // thief 2 at (478,234): stand 3 tiles west so he is right-of-centre in frame
  await teleport(page, 475, 234);
  await sleep(600);
  await shot(page, 'd040-thief-post-wide.png');
  console.log('errors:', errors);
  await browser.close();
  process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
