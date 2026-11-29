// probe-walk-burst — capture a burst of mid-walk frames to see the two
// step poses alternate in-game (the synthesized mirror step, D-006).
const L = require('./lib');
(async () => {
  const { browser, page, errors } = await L.launch({ clearSave: true, viewport: { width: 390, height: 844 } });
  await L.newGameViaUI(page, 0);
  await L.teleport(page, 600, 206);
  await L.sleep(300);
  await page.keyboard.down('ArrowRight');
  await L.sleep(800);
  for (let i = 0; i < 6; i++) {
    await page.screenshot({ path: `shots/walk-burst-${i}.png` });
    await L.sleep(90);
  }
  await page.keyboard.up('ArrowRight');
  console.log('INFO errors=' + errors.length);
  await browser.close();
  process.exit(0);
})().catch(e => { console.log('FATAL ' + e.stack); process.exit(1); });
