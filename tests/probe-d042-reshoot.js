// D-042 moose re-render: the first moose shot had Frank standing on
// top of it. Stand 3 tiles south so the moose is fully visible.
const lib = require('./lib');
const { launch, sleep, teleport, shot, newGameViaUI } = lib;
(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await newGameViaUI(page, 0);
    await teleport(page, 575, 196);
    await sleep(500);
    await shot(page, 'd042-moose-clear.png');
    // and the sheep, which was half behind the tree line in its shot
    await teleport(page, 624, 245);
    await sleep(500);
    await shot(page, 'd042-sheep-clear.png');
    console.log('errors: ' + errors.length);
  } finally {
    await browser.close();
  }
})();
