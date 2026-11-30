const L = require('./lib.js');
(async () => {
  const { browser, page, errors } = await L.launch({ viewport: { width: 360, height: 780 }, clearSave: true });
  await page.waitForFunction(() => window.__HSS && window.__HSS.G.mode === 'title', null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  const line = await page.evaluate(() => ({ mode: window.__HSS.G.mode, worldReady: window.__HSS.G.worldReady, inspired: TEXT.title.inspired }));
  console.log(JSON.stringify(line), 'errors:', errors);
  await page.screenshot({ path: 'tests/shots/inspired-title.png' });
  await browser.close();
  process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
