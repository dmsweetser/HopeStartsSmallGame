// probe — identify exactly which resources log console errors on boot.
const { chromium } = require('playwright-core');
const EXE = process.env.HOME + '/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  page.on('console', m => {
    if (m.type() === 'error') console.log('CONSOLE-ERROR:', m.text(), '| location:', JSON.stringify(m.location()));
  });
  page.on('requestfailed', r => console.log('REQFAILED:', r.url(), (r.failure() || {}).errorText));
  page.on('response', r => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url()); });
  await page.goto('http://localhost:8907/index.html');
  await sleep(5000);
  await browser.close();
  process.exit(0);
})().catch(e => { console.log('FATAL ' + e.stack); process.exit(1); });
