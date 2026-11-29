// probe-cutscene — Daniel's report: pressing A on a multi-line cutscene
// section skips to the next screen instead of showing the rest of the text.
// Two candidate causes: (a) one press double-advances (complete + advance),
// (b) the dialogue box renders only 3 wrapped lines, so a line that wraps
// to 4-5 lines at phone width has its tail cut off and the press that
// should reveal it instead advances. This probe distinguishes them.
const L = require('./lib');
const fs = require('fs');

function wrap(text, max) {
  const ws = text.split(' '), ls = [];
  let c = '';
  for (const w of ws) {
    if ((c + ' ' + w).trim().length > max && c) { ls.push(c); c = w; }
    else c = (c + ' ' + w).trim();
  }
  if (c) ls.push(c);
  return ls;
}
function pages(text, max) {
  const ls = wrap(text, max), ps = [];
  for (let i = 0; i < ls.length; i += 3) ps.push(ls.slice(i, i + 3).join(' '));
  return ps.length ? ps : [''];
}
const TEXT = eval(fs.readFileSync('../text.js', 'utf8').replace('"use strict";', '') + '; TEXT');

async function introState(page) {
  return page.evaluate(() => {
    const I = window.__HSS.G.intro;
    return I ? { mode: window.__HSS.G.mode, step: I.step, line: I.line, chars: I.chars, page: I.page === undefined ? null : I.page } : { mode: window.__HSS.G.mode, intro: null };
  });
}

(async () => {
  const { browser, page, errors } = await L.launch({ clearSave: true, viewport: { width: 390, height: 844 }, touch: true });
  // start NEW GAME but do NOT skip the cutscene (newGameViaUI skips it)
  let s0 = await L.st(page);
  if (s0.mode !== 'title') throw new Error('not on title: ' + s0.mode);
  for (let i = 0; i < 6 && (await L.st(page)).titleSel !== 0; i++) await L.tap(page, 'ArrowUp', 120);
  await L.tap(page, 'z', 250);
  s0 = await L.st(page);
  if (s0.mode !== 'intro') throw new Error('intro did not start: ' + s0.mode);
  // wait for the intro, ride step, line 0, part-typed
  let s = await introState(page);
  L.check('cutscene: intro started', s.mode === 'intro' && s.step === 0, JSON.stringify(s));
  const line0 = TEXT.intro.ride[0];
  L.info('ride line 0: ' + line0.length + ' chars; wraps phone(40)=' + wrap(line0, 40).length + ' lines, desktop(56)=' + wrap(line0, 56).length);
  await L.sleep(700); // ~38 chars typed of 149
  s = await introState(page);
  L.check('cutscene: line 0 still typing', s.line === 0 && s.chars > 5 && s.chars < line0.length, 'chars=' + s.chars + '/' + line0.length);
  await L.shot(page, 'probe-cutscene-typing.png');

  // ONE keyboard A press (Z) while typing: must complete page 0 exactly
  // (chars capped at the page length) WITHOUT advancing line or page.
  await page.keyboard.press('z');
  await L.sleep(400);
  s = await introState(page);
  const p0 = pages(line0, 40);
  L.check('cutscene: one A press while typing completes page 0 WITHOUT advancing', s.line === 0 && s.page === 0 && s.chars === p0[0].length, JSON.stringify(s) + ' page0Len=' + p0[0].length);
  await L.shot(page, 'probe-cutscene-completed.png');
  // The box only ever shows 3 wrapped lines; at phone width this line
  // wraps to 4, so its tail lives on page 1. (Verified by reading the
  // screenshots: page 0 shows the first 3 wrapped lines, page 1 the tail.)
  L.info('READ probe-cutscene-completed.png: page 0 = first 3 wrapped lines of line 0?');

  // second press: page 0 is complete, so this turns the page (line stays 0)
  await page.keyboard.press('z');
  await L.sleep(400);
  s = await introState(page);
  L.check('cutscene: second A press turns to page 1 (line still 0)', s.line === 0 && s.page === 1 && s.chars > 0 && s.chars <= p0[1].length, JSON.stringify(s) + ' page1Len=' + p0[1].length);
  await L.shot(page, 'probe-cutscene-page1.png');
  L.info('READ probe-cutscene-page1.png: does the box show line 0 tail (4th wrapped line)?');

  // third press while page 1 is typing: completes page 1 without advancing
  await page.keyboard.press('z');
  await L.sleep(200);
  s = await introState(page);
  L.check('cutscene: third A press completes page 1 WITHOUT advancing', s.line === 0 && s.page === 1 && s.chars === p0[1].length, JSON.stringify(s) + ' page1Len=' + p0[1].length);

  // fourth press: last page complete, so this advances to line 1
  await page.keyboard.press('z');
  await L.sleep(300);
  s = await introState(page);
  L.check('cutscene: fourth A press advances to line 1', s.line === 1 && s.page === 0, JSON.stringify(s));

  // touch A button path: on line 1, press #btna once while typing.
  // ride[1] is only 30 chars (~0.55 s to type), so tap promptly —
  // no extra sleep here, or the line finishes typing before the tap.
  const line1 = TEXT.intro.ride[1];
  const p1 = pages(line1, 40);
  s = await introState(page);
  const before = { ...s };
  L.check('cutscene: line 1 still typing before touch-A', s.line === 1 && s.chars > 0 && s.chars < p1[0].length, 'chars=' + s.chars + ' pageLen=' + p1[0].length);
  await page.tap('#btna');
  await L.sleep(200);
  s = await introState(page);
  L.check('cutscene: one touch-A press while typing completes without advancing', s.line === before.line && s.page === before.page && s.chars === p1[0].length, 'before=' + JSON.stringify(before) + ' after=' + JSON.stringify(s));
  await L.shot(page, 'probe-cutscene-touch.png');

  L.check('cutscene: no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  L.summary('probe-cutscene');
  process.exit(0);
})().catch(e => { console.log('FATAL ' + e.stack); process.exit(1); });
