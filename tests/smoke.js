/* Smoke test for Hope Starts Small — Seeds slice. Logs to smoke.log; screenshots in shots/. */
const fs = require('fs');
const path = require('path');
/* playwright-core: a local install if one is present, else the Survival
   Game test rig's install on this machine — see tests/README.md. */
let chromium;
try { ({ chromium } = require('playwright-core')); }
catch (e) { ({ chromium } = require('/home/hatch/workspace/survival-game/tests/node_modules/playwright-core')); }

const DIR = __dirname;
const LOG = path.join(DIR, 'smoke.log');
const SHOTS = path.join(DIR, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
fs.writeFileSync(LOG, '');
function log(m) { fs.appendFileSync(LOG, m + '\n'); console.log(m); }
function check(name, ok, extra) { log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' -> ' + extra : '')); return ok; }

function findChromium() {
  const base = '/home/hatch/.cache/ms-playwright';
  for (const d of fs.readdirSync(base)) {
    if (d.startsWith('chromium_headless_shell')) {
      const p = path.join(base, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
      if (fs.existsSync(p)) return p;
    }
  }
  for (const d of fs.readdirSync(base)) {
    if (d.startsWith('chromium')) {
      const p = path.join(base, d, 'chrome-linux', 'chrome');
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

(async () => {

  /* Serve the repo root (this script lives in tests/) on :8907. If a dev
     server already holds the port, it is used instead. */
  const http = require('http');
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.md': 'text/markdown', '.png': 'image/png' };
  const server = http.createServer((req, res) => {
    const f = path.join(__dirname, '..', req.url === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
      res.end(data);
    });
  });
  let ownServer = false;
  await new Promise(r => { server.once('error', () => r()); server.listen(8907, '127.0.0.1', () => { ownServer = true; r(); }); });
  const exe = findChromium();
  log('chromium: ' + exe);
  const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 880, height: 800 } });
  page.on('pageerror', e => log('PAGEERROR ' + e.message));
  page.on('console', m => { if (m.type() === 'error') log('CONSOLE-ERROR ' + m.text()); });
  let dialogAnswer = null; // set before triggering the register's rename prompt
  page.on('dialog', async d => { if (dialogAnswer != null) { const v = dialogAnswer; dialogAnswer = null; await d.accept(v); } else await d.dismiss(); });
  const S = () => page.evaluate(() => window.__hss.state());
  const tap = async (key, ms) => { await page.keyboard.down(key); await page.waitForTimeout(ms || 90); await page.keyboard.up(key); await page.waitForTimeout(70); };
  const dismissDialogue = async (cap) => {
    for (let i = 0; i < (cap || 40); i++) {
      const s = await S();
      if (s.mode !== 'dialogue') return true;
      await tap('z');
    }
    return (await S()).mode !== 'dialogue';
  };

  await page.goto('http://127.0.0.1:8907/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__hss, null, { timeout: 8000 });

  /* ===== text.js resource checks (dialogue extraction, Nov 27, 2026) =====
     (a) text.js loads and every TEXT.* key game.js requests resolves to a
         defined, non-empty value (arrays: at least one entry, every entry
         a string — two register pages carry an original blank spacer line,
         which is an element, not a key value).
     (b) A sample of extracted lines is provably absent from game.js.
     (c) index.html loads text.js WITHOUT a cache-bust stamp, so Daniel's
         edits apply on a normal refresh after Pages' ordinary cache. */
  {
    const REPO = '/home/hatch/workspace/hope-starts-small-game';
    const vm = require('vm');
    const gameSrc = fs.readFileSync(path.join(REPO, 'game.js'), 'utf8');
    const textSrc = fs.readFileSync(path.join(REPO, 'text.js'), 'utf8');
    const sandbox = {};
    let textLoaded = true;
    try { vm.createContext(sandbox); vm.runInContext(textSrc + '\n;this.__T = TEXT;', sandbox); } catch (e) { textLoaded = false; }
    check('text.js loads as a script', textLoaded);
    const T = sandbox.__T || {};
    const refs = new Set();
    for (const m of gameSrc.matchAll(/TEXT\.([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)/g)) refs.add(m[1]);
    const bad = [];
    for (const r of refs) {
      let cur = T;
      for (const part of r.split('.')) cur = cur == null ? cur : cur[part];
      if (cur === undefined || cur === null) { bad.push(r + ' (missing)'); continue; }
      if (typeof cur === 'string' && cur.length === 0) bad.push(r + ' (empty)');
      else if (Array.isArray(cur) && cur.length === 0) bad.push(r + ' (empty array)');
      else if (typeof cur !== 'string' && !Array.isArray(cur) && typeof cur !== 'object') bad.push(r + ' (odd type)');
    }
    check('every TEXT key game.js requests resolves non-empty (' + refs.size + ' refs)', bad.length === 0, bad.slice(0, 4).join('; '));
    const sentinels = ['THE JAR IS FILLED', 'LONG BLUE STAND', 'SUITABLE HOUSING', 'PARADE ROUTE', 'NINETY-SIX SEEDS IN A DAMP PAPER TOWEL', 'THE REGISTER RECORDS THE GERMINATION', 'THERE IS NO LAST PAGE', 'THE SIGN HAS A BORDER', 'TUCKED. THEM. IN.', 'DREAM OF APRIL', 'ONE HUNDRED OF MY FEET', 'A PIPE FULL OF YEARS', 'SHE TASTED IT'];
    const present = sentinels.filter(s => gameSrc.includes(s));
    check('extracted lines are absent from game.js (sentinel sample)', present.length === 0, present.join('; '));
    const indexSrc = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
    check('index.html loads text.js without a cache-bust stamp', indexSrc.includes('<script src="text.js"></script>'));
    const liveCount = await page.evaluate(() => {
      if (typeof TEXT === 'undefined') return -1;
      let n = 0; const w = v => { if (typeof v === 'string') n++; else if (Array.isArray(v)) v.forEach(w); else if (v && typeof v === 'object') Object.values(v).forEach(w); };
      w(TEXT); return n;
    }).catch(() => -1);
    check('live page TEXT carries the writing (>1000 strings)', liveCount > 1000, 'count=' + liveCount);
  }
  await page.waitForTimeout(400);
  let s = await S();
  check('boots to title', s.mode === 'title', s.mode);
  await page.screenshot({ path: path.join(SHOTS, 'title.png') });

  // FUNNEL LINKS: the Audible listen link and the Amazon buy link sit as
  // a tidy pair on the title menu AND the pause menu (Daniel's ruling,
  // updated Nov 26, 2026) — the only two places book links may appear.
  // The chapter card (checked later) is link-free: text + KEEP TENDING.
  const urls = await page.evaluate(() => ({ audible: AUDIBLE_URL, book: BOOK_URL }));
  check('AUDIBLE_URL constant unchanged', urls.audible === 'https://www.audible.com/pd/Hope-Starts-Small-Audiobook/B0DZPCHT4M', urls.audible);
  check('BOOK_URL constant is the clean Amazon link', urls.book === 'https://www.amazon.com/dp/B0DXVKQHZ2', urls.book);
  const titleLinks = await page.evaluate(() => {
    const a = document.getElementById('audibleBtn'), b = document.getElementById('bookBtn');
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    return {
      aHref: a.href, aTarget: a.target, aHidden: a.hidden,
      bHref: b.href, bTarget: b.target, bHidden: b.hidden,
      overlap: ra.left < rb.right && rb.left < ra.right && ra.top < rb.bottom && rb.top < ra.bottom,
      aBox: [ra.left, ra.top, ra.right, ra.bottom].map(Math.round), bBox: [rb.left, rb.top, rb.right, rb.bottom].map(Math.round),
    };
  });
  check('title shows the audible link', !titleLinks.aHidden && titleLinks.aHref === urls.audible && titleLinks.aTarget === '_blank', JSON.stringify(titleLinks));
  check('title shows the book buy link beside it', !titleLinks.bHidden && titleLinks.bHref === urls.book && titleLinks.bTarget === '_blank', JSON.stringify(titleLinks));
  check('title link pair does not overlap', titleLinks.overlap === false, JSON.stringify([titleLinks.aBox, titleLinks.bBox]));
  check('exactly two anchors exist in the whole page', (await page.evaluate(() => document.querySelectorAll('a').length)) === 2, '');

  // THEME SONG (pass 8): browsers block audio before a user gesture, so
  // the title sits silent until the player's first interaction — then
  // TERRA BEATA starts, looping, and stops the moment the game starts.
  check('theme silent before first interaction', s.theme && s.theme.playing === false && s.theme.ctx === 'none', JSON.stringify(s.theme));
  check('music setting defaults ON', s.settings && s.settings.music === true, JSON.stringify(s.settings));
  await page.keyboard.press('Shift'); // a neutral key: an interaction that selects nothing
  await page.waitForTimeout(900);
  s = await S();
  check('theme starts after first interaction on title', s.theme.playing === true && s.theme.ctx === 'running', JSON.stringify(s.theme));
  await page.waitForTimeout(3000); // phrase 1 ends on a 3-beat held note; give phrase 2 time to schedule
  s = await S();
  check('theme schedules notes', s.theme.scheduled > 12, 'scheduled=' + s.theme.scheduled);
  await page.screenshot({ path: path.join(SHOTS, 'title-theme.png') });

  // CONTROLS from the title menu (no save yet: NEW GAME / CHAPTERS / TIME TRAVEL / CONTROLS)
  await tap('ArrowDown'); await tap('ArrowDown'); await tap('ArrowDown');
  await tap('Enter');
  await page.waitForTimeout(300);
  s = await S();
  check('controls opens from title', s.mode === 'controls', s.mode);
  await page.screenshot({ path: path.join(SHOTS, 'controls.png') });
  await tap('ArrowRight'); // SHOW STICK row is selected: AUTO -> ALWAYS
  await page.waitForTimeout(200);
  s = await S();
  check('stick setting set to ALWAYS', s.settings && s.settings.stick === 'always', s.settings && s.settings.stick);
  const deckVisible = await page.evaluate(() => { const d = document.getElementById('deck'); const sb = document.getElementById('stickBase'); return !!d && !d.hidden && d.offsetHeight > 0 && !!sb; });
  check('deck (stick + buttons) visible when ALWAYS', deckVisible && s.padVisible === true);
  await tap('x'); // B back
  await page.waitForTimeout(200);
  s = await S();
  check('controls B returns to title', s.mode === 'title', s.mode);
  await tap('ArrowUp'); await tap('ArrowUp'); await tap('ArrowUp'); // reselect NEW GAME

  // New Game -> character select (the journey, Nov 28, 2026). The
  // chapter-era game below starts through its own hook — its systems
  // are the journey's endgame, re-wired in Stage 4.
  await tap('Enter');
  await page.waitForTimeout(300);
  s = await S();
  check('new game opens character select', s.mode === 'charselect', s.mode);
  await page.evaluate(() => window.__hss.startChapterGame());
  await page.waitForTimeout(300);
  s = await S();
  check('intro dialogue starts', s.mode === 'dialogue', s.mode);
  check('intro dismissed by A presses', await dismissDialogue(50));
  s = await S();
  check('tutorial at plant step', s.tutorial === 1, 'tutorial=' + s.tutorial);
  check('theme stops when the game starts', s.theme.playing === false, JSON.stringify(s.theme));

  // The theme's melody, checked note-for-note against the hymnal
  // reference: TERRA BEATA in Eb major (Hymnary.org tune record, incipit
  // 12353 21234 65326; the 1919 printing's opening Eb4 F4 G4 Bb4 G4 F4
  // Eb4 F4 G4; second half opens on Bb4, peaks on Eb5, dips to Bb3).
  // theme.mid in the repo root must carry that same melody.
  const THEME_REF = [63, 65, 67, 70, 67, 65, 63, 65, 67, 68, 72, 70, 67, 65, 72, 70, 67, 67, 65, 63, 67, 65, 63, 58, 63, 65, 67, 70, 65, 67, 63, 70, 75, 70, 72, 74, 75, 75, 74, 72, 68, 67, 70, 70, 72, 70, 67, 67, 65, 63, 67, 65, 63, 58, 63, 65, 67, 70, 65, 67, 63, 68, 63];
  const td = await page.evaluate(() => window.__hss.themeData());
  check('theme melody matches the hymnal reference note-for-note', JSON.stringify(td.melody) === JSON.stringify(THEME_REF), td.melody.length + ' notes, first: ' + td.melody.slice(0, 9).join(','));
  check('theme is 69 beats at 88 BPM', td.beats === 69 && td.bpm === 88, td.bpm + 'bpm / ' + td.beats + ' beats');
  const midPath = [path.join(DIR, '..', 'theme.mid'), '/home/hatch/workspace/hope-starts-small-game/theme.mid'].find(p => fs.existsSync(p));
  const mid = midPath ? fs.readFileSync(midPath) : null;
  check('theme.mid exists with a valid SMF header', !!mid && mid.toString('ascii', 0, 4) === 'MThd' && mid.readUInt16BE(8) === 1 && mid.readUInt16BE(10) === 4, mid ? mid.length + ' bytes' : 'missing');
  const parseMidTracks = (buf) => {
    const tracks = []; let off = 14;
    while (off + 8 <= buf.length && buf.toString('ascii', off, off + 4) === 'MTrk') {
      const end = off + 8 + buf.readUInt32BE(off + 4);
      let i = off + 8, run = 0; const notes = [];
      const vlq = () => { let v = 0, c; do { c = buf[i++]; v = (v << 7) | (c & 0x7f); } while (c & 0x80); return v; };
      while (i < end) {
        vlq();
        let st = buf[i];
        if (st & 0x80) { run = st; i++; } else st = run;
        if (st === 0xff) { i++; const L = vlq(); i += L; }
        else if (st === 0xf0 || st === 0xf7) { const L = vlq(); i += L; }
        else {
          const cmd = st & 0xf0;
          if (cmd === 0x90) { const n = buf[i], vel = buf[i + 1]; i += 2; if (vel > 0) notes.push(n); }
          else if (cmd === 0x80 || cmd === 0xa0 || cmd === 0xb0 || cmd === 0xe0) i += 2;
          else if (cmd === 0xc0 || cmd === 0xd0) i += 1;
          else break;
        }
      }
      tracks.push(notes); off = end;
    }
    return tracks;
  };
  const midTracks = mid ? parseMidTracks(mid) : [];
  check('theme.mid melody track matches the reference', JSON.stringify(midTracks[1]) === JSON.stringify(THEME_REF), (midTracks[1] || []).length + ' notes in track 1 of ' + midTracks.length);

  // The stick (deck set to ALWAYS above): rigorous direction discipline,
  // driven by real synthetic pointer drags on the stick base.
  const stickBox = await page.locator('#stickBase').boundingBox();
  const sc = { x: stickBox.x + stickBox.width / 2, y: stickBox.y + stickBox.height / 2, r: stickBox.width / 2 };
  const stickPt = (deg, frac) => { const a = deg * Math.PI / 180; return { x: sc.x + Math.cos(a) * sc.r * frac, y: sc.y + Math.sin(a) * sc.r * frac }; };
  // deadzone: a small push commits nothing and Frank does not move
  const p0 = (await S()).player;
  let pt = stickPt(90, 0.2);
  await page.mouse.move(sc.x, sc.y); await page.mouse.down(); await page.mouse.move(pt.x, pt.y, { steps: 3 });
  await page.waitForTimeout(600);
  s = await S();
  check('stick deadzone commits nothing', s.stick.dir === null, JSON.stringify(s.stick));
  check('stick deadzone does not move Frank', s.player.x === p0.x && s.player.y === p0.y, JSON.stringify(s.player));
  await page.mouse.up(); await page.waitForTimeout(150);
  // pure cardinal: drag straight down and Frank walks south, never diagonally
  pt = stickPt(90, 0.85);
  await page.mouse.move(sc.x, sc.y); await page.mouse.down(); await page.mouse.move(pt.x, pt.y, { steps: 4 });
  await page.waitForTimeout(250);
  s = await S();
  check('stick drag down commits DOWN', s.stick.dir === 'down', JSON.stringify(s.stick));
  await page.waitForTimeout(800);
  s = await S();
  check('stick drag down moves Frank south', s.player.y > p0.y && s.player.x === p0.x, JSON.stringify(s.player) + ' from ' + JSON.stringify(p0));
  // hysteresis: swing to 40 deg (inside RIGHT's sector, 5 deg past the sector
  // boundary) and jitter around it: the DOWN commitment must never flip
  let flipped = null;
  for (const a of [40, 34, 46, 36, 44, 40]) {
    const q = stickPt(a, 0.85); await page.mouse.move(q.x, q.y, { steps: 2 }); await page.waitForTimeout(120);
    const d = (await S()).stick.dir; if (d !== 'down') { flipped = a + 'deg->' + d; break; }
  }
  check('stick hysteresis: boundary jitter never flips DOWN', flipped === null, flipped || 'held down');
  // a decisive swing to 15 deg (25 deg past the boundary) does switch
  pt = stickPt(15, 0.85); await page.mouse.move(pt.x, pt.y, { steps: 3 }); await page.waitForTimeout(250);
  s = await S();
  check('stick decisive swing switches to RIGHT', s.stick.dir === 'right', JSON.stringify(s.stick));
  // release stops movement at once
  await page.mouse.up(); await page.waitForTimeout(150);
  const pRel = (await S()).player;
  await page.waitForTimeout(600);
  s = await S();
  check('stick release stops Frank', s.stick.dir === null && s.player.x === pRel.x && s.player.y === pRel.y, JSON.stringify(s.player));

  // pause menu via the on-screen MENU button; CONTROLS from there; SAVE & QUIT
  await page.locator('#btnMenu').click();
  await page.waitForTimeout(300);
  s = await S();
  check('menu opens via on-screen MENU button', s.mode === 'menu', s.mode);
  const pauseLinks = await page.evaluate(() => ({ a: document.getElementById('audibleBtn').hidden, b: document.getElementById('bookBtn').hidden }));
  check('pause menu shows the book links beside it', pauseLinks.a === false && pauseLinks.b === false, JSON.stringify(pauseLinks));
  await page.screenshot({ path: path.join(SHOTS, 'menu.png') });
  await tap('ArrowDown'); // CONTROLS (RESUME / CONTROLS / SAVE & QUIT)
  await tap('Enter');
  await page.waitForTimeout(250);
  s = await S();
  check('controls opens from pause', s.mode === 'controls', s.mode);
  const ctlLinks = await page.evaluate(() => ({ a: document.getElementById('audibleBtn').hidden, b: document.getElementById('bookBtn').hidden }));
  check('controls screen keeps the book links hidden', ctlLinks.a === true && ctlLinks.b === true, JSON.stringify(ctlLinks));
  await tap('x');
  await page.waitForTimeout(200);
  s = await S();
  check('controls B returns to pause menu', s.mode === 'menu', s.mode);
  const preQuit = await S();
  await tap('ArrowDown'); // sel 1 -> 2: SAVE & QUIT
  s = await S();
  check('save & quit highlighted', s.menuSel === 2, 'sel=' + s.menuSel);
  await tap('Enter');
  await page.waitForTimeout(300);
  s = await S();
  check('save & quit returns to title', s.mode === 'title', s.mode);
  await tap('ArrowDown'); // CONTINUE (a save now exists)
  await tap('Enter');
  await page.waitForTimeout(400);
  s = await S();
  check('continue after save & quit restores day', s.mode === 'overworld' && s.day === preQuit.day, 'mode=' + s.mode + ' day=' + s.day + ' expected ' + preQuit.day);
  check('continue after save & quit restores pots', JSON.stringify(s.pots.map(p => p.stage)) === JSON.stringify(preQuit.pots.map(p => p.stage)), JSON.stringify(s.pots.map(p => p.stage)));
  // keyboard P still opens the pause menu, and B closes it again
  await tap('p');
  await page.waitForTimeout(250);
  s = await S();
  check('pause menu opens with P', s.mode === 'menu', s.mode);
  await tap('x');
  await page.waitForTimeout(200);
  s = await S();
  check('pause menu B returns to overworld', s.mode === 'overworld', s.mode);
  const owLinks = await page.evaluate(() => ({ a: document.getElementById('audibleBtn').hidden, b: document.getElementById('bookBtn').hidden }));
  check('overworld keeps the book links hidden', owLinks.a === true && owLinks.b === true, JSON.stringify(owLinks));

  // Frank's journal on the porch opens the Plant Register (the Berrydex, by hand)
  await page.evaluate(() => window.__hss.warp(11, 6));
  await tap('ArrowUp'); // one step north to (11,5), facing the porch
  await page.waitForTimeout(250);
  await tap('z');
  await page.waitForTimeout(250);
  s = await S();
  check('porch journal opens the plant register', s.mode === 'register' && s.register.view === 'list', s.mode + '/' + (s.register && s.register.view));
  check('register lists the six named plants', s.pots.map(p => p.name).join(',') === 'ADMIRAL,CAPTAIN,GENERAL,HOPE,PATIENCE,PROFESSOR', s.pots.map(p => p.name).join(','));
  await page.screenshot({ path: path.join(SHOTS, 'register.png') });
  await tap('z'); // open the first plant's card
  await page.waitForTimeout(250);
  s = await S();
  check('register card opens', s.register.view === 'card', s.register.view);
  await page.screenshot({ path: path.join(SHOTS, 'register-card.png') });
  dialogAnswer = 'TESTNAME';
  await tap('z'); // RENAME (row 0) -> prompt
  await page.waitForTimeout(300);
  s = await S();
  check('rename sticks', s.pots[0].name === 'TESTNAME', s.pots[0].name);
  await tap('ArrowDown'); // BACK row
  await tap('z');
  await page.waitForTimeout(200);
  s = await S();
  check('card back returns to list', s.register.view === 'list', s.register.view);
  await tap('x');
  await page.waitForTimeout(200);
  s = await S();
  check('register B returns to overworld', s.mode === 'overworld', s.mode);

  // plant + water via hooks (tedious walking is covered by design; hooks are the spec'd test seam)
  await page.evaluate(() => window.__hss.plantAll());
  s = await S();
  check('all 6 pots planted', s.pots.every(p => p.stage === 1) && s.seedsLeft === 0, JSON.stringify(s.pots.map(p => p.stage)));
  check('berrydex has SEED', s.dex.blueberry.includes('SEED'));
  await page.evaluate(() => window.__hss.waterAll());
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('day advanced to 2', s.day === 2, 'day=' + s.day);
  await page.evaluate(() => window.__hss.waterAll());
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('sprout after 2 watered days', s.pots.every(p => p.stage === 2), JSON.stringify(s.pots.map(p => p.stage)));
  check('berrydex has SPROUT', s.dex.blueberry.includes('SPROUT'));
  check('deer present after first sprout', s.deerPresent === true);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, 'yard.png') });
  // extra viewpoints for the cosmetic pass: up by the house, and the south yard
  await page.evaluate(() => window.__hss.warp(11, 5));
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(SHOTS, 'yard-north.png') });
  await page.evaluate(() => window.__hss.warp(11, 14));
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(SHOTS, 'yard-south.png') });
  await page.evaluate(() => window.__hss.warp(11, 9));

  // trial: scripted moves, retry after a loss like a player would
  let won = false;
  for (let attempt = 1; attempt <= 4 && !won; attempt++) {
    await page.evaluate(() => window.__hss.startTrial());
    await page.waitForTimeout(1400);
    s = await S();
    if (!check('trial starts (attempt ' + attempt + ')', s.mode === 'trial' && !!s.trial, s.mode)) break;
    if (attempt === 1) {
      await page.screenshot({ path: path.join(SHOTS, 'trial.png') });
      check('trial actor is ALVIN', s.trial.actor === 'ALVIN', s.trial.actor);
      check('trial HP is Alvin at the old vigor 22', s.trial.vigor === 22 && s.trial.maxVigor === 22, s.trial.vigor + '/' + s.trial.maxVigor);
      // PLANTS peek lists the garden by name now, and costs no turn
      for (let i = 0; i < 20 && (await S()).trial.phase !== 'menu'; i++) await page.waitForTimeout(200);
      await tap('ArrowRight'); await tap('z');
      await page.waitForTimeout(250);
      s = await S();
      check('trial plants peek is by name', s.trial.phase === 'plants' && s.trial.plants[0] === 'TESTNAME:2' && s.trial.plants[5] === 'PROFESSOR:2', JSON.stringify(s.trial.plants));
      await page.screenshot({ path: path.join(SHOTS, 'trial-plants.png') });
      await tap('x');
      await page.waitForTimeout(200);
    }
    let dugIn = false;
    for (let turn = 0; turn < 60; turn++) {
      s = await S();
      if (!s.trial) break;
      if (s.mode !== 'trial') break;
      if (s.trial.phase === 'menu') {
        if (dugIn && s.trial.vigor <= 8 && s.tea > 0) { await tap('ArrowDown'); await tap('ArrowDown'); await tap('z'); } // BAG
        else await tap('z'); // DEFEND -> moves
      }
      else if (s.trial.phase === 'moves') {
        if (!dugIn) { await tap('ArrowDown'); await tap('z'); dugIn = true; } // DIG IN (sel 2)
        else { await tap('ArrowDown'); await tap('ArrowRight'); await tap('z'); } // BARK (sel 3)
      }
      else if (s.trial.phase === 'bag') { await tap('z'); } // use the tea
      else if (s.trial.phase === 'plants') { await tap('z'); } // peek, back to menu
      else await page.waitForTimeout(250);
    }
    await page.waitForTimeout(600);
    await dismissDialogue(40);
    s = await S();
    won = s.deerBeaten === true;
    log('attempt ' + attempt + ' result: deerBeaten=' + won + ' mode=' + s.mode);
    if (!won) { // regrow the nibbled sprout like a player would
      await page.evaluate(() => window.__hss.waterAll());
      await page.evaluate(() => window.__hss.advanceDay());
      await page.evaluate(() => window.__hss.waterAll());
      await page.evaluate(() => window.__hss.advanceDay());
      await dismissDialogue(20);
    }
  }
  check('deer trial won', won);

  // grow to seedling -> chapter card
  for (let i = 0; i < 4; i++) {
    s = await S();
    if (s.chapterDone) break;
    await page.evaluate(() => window.__hss.waterAll());
    await page.evaluate(() => window.__hss.advanceDay());
    await dismissDialogue(20);
  }
  s = await S();
  check('seedling reached', s.pots.some(p => p.stage === 3), JSON.stringify(s.pots.map(p => p.stage)));
  check('berrydex has SEEDLING', s.dex.blueberry.includes('SEEDLING'));
  check('chapter complete', s.chapterDone === true);
  check('chapter card showing', s.mode === 'card', s.mode);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, 'card.png') });
  const cardLinks = await page.evaluate(() => ({ audibleHidden: document.getElementById('audibleBtn').hidden, bookHidden: document.getElementById('bookBtn').hidden }));
  check('chapter card shows no book links', cardLinks.audibleHidden === true && cardLinks.bookHidden === true, JSON.stringify(cardLinks));
  const savedDay = s.day, savedStages = JSON.stringify(s.pots.map(p => p.stage));

  // Continue round-trip
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__hss, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  await tap('ArrowDown'); // CONTINUE
  await tap('Enter');
  await page.waitForTimeout(400);
  s = await S();
  check('continue restores overworld', s.mode === 'overworld', s.mode);
  check('continue restores day', s.day === savedDay, 'day=' + s.day + ' expected ' + savedDay);
  check('continue restores pots', JSON.stringify(s.pots.map(p => p.stage)) === savedStages, JSON.stringify(s.pots.map(p => p.stage)));
  await page.screenshot({ path: path.join(SHOTS, 'continue.png') });

  // WEEDS -> COMPOST -> GOOD DIRT (pass 8): the yard's second loop.
  // Spawn rules: a dry dawn adds 2, a dawn after watering adds 3, the
  // living cap is 6, and every tuft sits on a legal grass tile.
  const weedLegality = () => page.evaluate(() => {
    const bad = [], seen = new Set();
    for (const w of G.save.weeds) {
      const ch = mapChar(w.x, w.y), k = w.x + ',' + w.y;
      if (ch !== 'g' && ch !== 'u') bad.push('tile ' + ch + ' at ' + k);
      if (w.y < 5) bad.push('house apron row ' + w.y);
      if (isSolid(w.x, w.y)) bad.push('solid at ' + k);
      if (w.x === player.tx && w.y === player.ty) bad.push('on Frank');
      if (w.x === alvin.tx && w.y === alvin.ty) bad.push('on Alvin');
      if (w.x === constance.tx && w.y === constance.ty) bad.push('on Constance');
      if (G.save.deerPresent && !G.save.deerBeaten && w.x === 18 && w.y === 8) bad.push('on the deer');
      if (seen.has(k)) bad.push('duplicate ' + k);
      seen.add(k);
    }
    return bad;
  });
  await page.evaluate(() => { window.__hss.setWeeds([]); G.save.pots.forEach(p => { p.watered = false; }); saveGame(); });
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('dry dawn spawns 2 weeds', s.weeds.length === 2, JSON.stringify(s.weeds));
  check('spawned weeds sit on legal tiles', (await weedLegality()).length === 0, JSON.stringify(await weedLegality()));
  // (the gardener waters while the days pass — since Sprouts the ladder
  // is real, and an untended week would cost plants, as it should)
  for (let i = 0; i < 4; i++) { await page.evaluate(() => window.__hss.waterAll()); await page.evaluate(() => window.__hss.advanceDay()); }
  s = await S();
  check('weeds never exceed the cap of 6', s.weeds.length === 6, 'count=' + s.weeds.length);
  await page.evaluate(() => window.__hss.setWeeds([]));
  await page.evaluate(() => window.__hss.waterAll());
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('dawn after a watering day spawns 3', s.weeds.length === 3, 'count=' + s.weeds.length);
  check('watered-dawn weeds are legal too', (await weedLegality()).length === 0, JSON.stringify(await weedLegality()));

  // Pulling: weeds are non-solid (Frank can stand on one), a faced
  // deep-rooted tuft pays 2, the one under his boots pays 1.
  await page.evaluate(() => window.__hss.setWeeds([{ x: 16, y: 13, deep: false }, { x: 17, y: 13, deep: true }]));
  await page.evaluate(() => window.__hss.warp(16, 14));
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, 'weeds.png') });
  const compost0 = (await S()).compost;
  await page.keyboard.down('ArrowUp'); await page.waitForTimeout(70); await page.keyboard.up('ArrowUp');
  await page.waitForTimeout(350);
  s = await S();
  check('weeds are non-solid: Frank stands on a tuft', s.player.x === 16 && s.player.y === 13, JSON.stringify(s.player));
  await page.evaluate(() => { player.dir = 'right'; });
  await tap('z'); // pull the deep-rooted weed he faces (first pull: Frank's line runs)
  await page.waitForTimeout(250);
  await dismissDialogue(10);
  s = await S();
  check('pull: deep-rooted weed pays 2 compost and is gone', s.compost === compost0 + 2 && s.weeds.length === 1 && s.weeds[0].deep === false, 'compost=' + s.compost + ' weeds=' + JSON.stringify(s.weeds));
  await page.evaluate(() => { player.dir = 'up'; });
  await tap('z'); // nothing to face up here: the tuft under his boots goes
  await page.waitForTimeout(250);
  s = await S();
  check('pull: tuft underfoot pays 1 compost and is gone', s.compost === compost0 + 3 && s.weeds.length === 0 && s.mode === 'overworld', 'compost=' + s.compost + ' weeds=' + s.weeds.length + ' mode=' + s.mode);

  // The compost corner: below 3 compost it only reports the count; at 3
  // it offers the conversion, and B declines it.
  const faceCorner = async () => {
    await page.evaluate(() => window.__hss.warp(20, 12));
    await page.evaluate(() => { player.dir = 'up'; });
    await page.waitForTimeout(200);
  };
  await page.evaluate(() => { G.save.compost = 2; G.save.goodDirt = 0; saveGame(); });
  await faceCorner();
  await tap('z');
  await page.waitForTimeout(250);
  await dismissDialogue(10);
  s = await S();
  check('corner below 3 compost converts nothing', s.compost === 2 && s.goodDirt === 0, 'compost=' + s.compost + ' dirt=' + s.goodDirt);
  await page.evaluate(() => { G.save.compost = 3; saveGame(); });
  await faceCorner();
  await tap('z'); await page.waitForTimeout(250);
  await dismissDialogue(15); // A on the offer: MAKE IT (+ the confirmation line)
  s = await S();
  check('corner converts 3 compost into 1 good dirt', s.compost === 0 && s.goodDirt === 1, 'compost=' + s.compost + ' dirt=' + s.goodDirt);
  await page.evaluate(() => { G.save.compost = 3; saveGame(); });
  await faceCorner();
  await tap('z'); await page.waitForTimeout(350); // line 1 completes (or advances)
  await tap('z'); await page.waitForTimeout(350); // offer line arrives (or completes line 1)
  await tap('z'); await page.waitForTimeout(350); // offer line completes
  await tap('z'); await page.waitForTimeout(350); // (timing slack: ensure the offer is fully typed)
  await tap('x'); // B: NOT NOW — only declines once the line is fully typed
  await page.waitForTimeout(250);
  s = await S();
  check('corner offer can be declined with B', s.compost === 3 && s.goodDirt === 1 && s.mode === 'overworld', 'compost=' + s.compost + ' dirt=' + s.goodDirt + ' mode=' + s.mode);

  // Good dirt at the bench: a watered pot is fed — vigor +8, the plant
  // is marked, and a growth credit is banked.
  await page.evaluate(() => { G.save.goodDirt = 1; G.save.pots[0].watered = true; saveGame(); });
  const vigor0 = (await S()).pots[0].vigor;
  await page.evaluate(() => window.__hss.warp(9, 11));
  await page.evaluate(() => { player.dir = 'up'; });
  await page.waitForTimeout(200);
  await tap('z');
  await page.waitForTimeout(250);
  await dismissDialogue(15); // A through the offer: FEED IT (+ confirmation)
  s = await S();
  check('good dirt feeds a watered pot: +8 vigor, marked, credit banked',
    s.goodDirt === 0 && s.pots[0].dirt === true && s.pots[0].dirtCredit === 1 && s.pots[0].vigor === vigor0 + 8,
    JSON.stringify({ dirt: s.goodDirt, pot: s.pots[0] }));

  // The credit does its work at dawn: a seed watered once, holding one
  // credit, sprouts a day early — and the credit is spent.
  await page.evaluate(() => { const p = G.save.pots[1]; p.stage = 1; p.wateredDays = 0; p.watered = true; p.dirt = true; p.dirtCredit = 1; saveGame(); });
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('dirt credit sprouts a seed a day early', s.pots[1].stage === 2 && s.pots[1].dirtCredit === 0, JSON.stringify(s.pots[1]));

  // And when the credit causes the FIRST sprout, the deer trial still
  // dawns as usual.
  await page.evaluate(() => {
    G.save.deerBeaten = false; G.save.deerPresent = false; G.save.day = 14; // a spring dawn: winter's half-pace is not what this checks
    const p = G.save.pots[2]; p.stage = 1; p.wateredDays = 0; p.watered = true; p.dirtCredit = 1; saveGame();
  });
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('credit-caused first sprout still brings the deer', s.pots[2].stage === 2 && s.deerPresent === true, 'stage=' + s.pots[2].stage + ' deer=' + s.deerPresent);
  await page.evaluate(() => { G.save.deerBeaten = true; G.save.deerPresent = false; saveGame(); });

  // All the new state survives a save / Continue round-trip.
  const rt = await S();
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__hss, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  await tap('ArrowDown'); // CONTINUE
  await tap('Enter');
  await page.waitForTimeout(400);
  s = await S();
  check('weeds state survives Continue', s.compost === rt.compost && s.goodDirt === rt.goodDirt && JSON.stringify(s.weeds) === JSON.stringify(rt.weeds) && s.pots[0].dirt === true && s.pots[1].dirt === true,
    'compost=' + s.compost + '/' + rt.compost + ' dirt=' + s.goodDirt + '/' + rt.goodDirt + ' weeds=' + s.weeds.length + '/' + rt.weeds.length);
  const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('hss-save-v1')));
  check('save file carries weeds, compost, dirt and per-plant marks',
    Array.isArray(persisted.weeds) && typeof persisted.compost === 'number' && typeof persisted.goodDirt === 'number' && persisted.plants[0].dirt === true && typeof persisted.plants[1].dirtCredit === 'number',
    JSON.stringify({ compost: persisted.compost, goodDirt: persisted.goodDirt, weeds: (persisted.weeds || []).length }));

  // MUSIC SETTING: on the CONTROLS screen, persisted in the settings
  // key, and OFF means the title stays silent even after interactions.
  await tap('p'); // pause menu
  await page.waitForTimeout(250);
  await tap('ArrowDown'); await tap('ArrowDown'); // SAVE & QUIT
  await tap('Enter');
  await page.waitForTimeout(300);
  s = await S();
  check('back on title for the music setting', s.mode === 'title', s.mode);
  await tap('ArrowDown'); await tap('ArrowDown'); await tap('ArrowDown'); await tap('ArrowDown'); // CONTROLS
  await tap('Enter');
  await page.waitForTimeout(250);
  await tap('ArrowDown'); // MUSIC row
  await tap('ArrowRight'); // ON -> OFF
  await page.waitForTimeout(200);
  s = await S();
  check('music toggles OFF on the controls screen', s.settings.music === false, JSON.stringify(s.settings));
  await page.screenshot({ path: path.join(SHOTS, 'controls-music.png') });
  await tap('x'); // back to title
  await page.waitForTimeout(200);
  await page.keyboard.press('Shift');
  await page.waitForTimeout(700);
  s = await S();
  check('music OFF: title stays silent after interaction', s.theme.playing === false, JSON.stringify(s.theme));
  const savedSettings = await page.evaluate(() => JSON.parse(localStorage.getItem('hss-settings-v1')));
  check('music OFF persists in the settings key', savedSettings && savedSettings.music === false, JSON.stringify(savedSettings));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__hss, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  s = await S();
  check('music OFF survives a reload', s.settings.music === false, JSON.stringify(s.settings));
  await tap('ArrowDown'); await tap('ArrowDown'); await tap('ArrowDown'); await tap('ArrowDown'); // CONTROLS
  await tap('Enter');
  await page.waitForTimeout(250);
  await tap('ArrowDown'); await tap('ArrowRight'); // MUSIC back ON
  await page.waitForTimeout(200);
  await tap('x');
  await page.waitForTimeout(900);
  s = await S();
  check('music back ON: theme plays again on title', s.settings.music === true && s.theme.playing === true, JSON.stringify(s.theme));
  // Leave the title the way the sections after this one expect: in the yard.
  // (Select CONTINUE directly: the selection sits on CONTROLS after the
  // detour, and NEW GAME would stop at the overwrite-confirm prompt.)
  await page.evaluate(() => { titleSel = titleLabels().indexOf('CONTINUE'); });
  await tap('Enter');
  await page.waitForTimeout(400);
  s = await S();
  check('continue back into the yard after the music detour', s.mode === 'overworld', s.mode);

  // Regression: "weird black lines when I move" (Daniel, Nov 26). Root cause:
  // a fractional camera drew every tile at a fractional offset, and GPU
  // rasterisers blend the tiles' edge columns into the black clear colour —
  // dark seams across the yard, only while moving. The camera is now
  // integer-snapped. This scan samples raw canvas pixels on every animation
  // frame during real key-held movement in all four directions (Alvin
  // trailing) and asserts: (a) it really sampled mid-movement frames,
  // (b) the camera was integer on every one of them, (c) no frame contains
  // an anomalous pure-black column/row (the overworld is fully tile-covered;
  // pure #000 exists only as the clear colour).
  await page.evaluate(() => {
    window.__seam = { on: false, frames: 0, moving: 0, fracCam: 0, seamFrames: 0 };
    const cv = document.getElementById('game');
    const cx = cv.getContext('2d');
    (function scan() {
      const P = window.__seam;
      if (P.on) {
        try {
          const W = cv.width, H = cv.height; // the canvas bitmap (320x288 since the hi-res pass)
          const d = cx.getImageData(0, 0, W, H).data;
          let seam = false;
          for (let x = 0; x < W && !seam; x++) { let n = 0; for (let y = 0; y < H; y++) { const i = (y * W + x) * 4; if (d[i] === 0 && d[i + 1] === 0 && d[i + 2] === 0) n++; } if (n >= Math.floor(H * 0.76)) seam = true; }
          for (let y = 0; y < H && !seam; y++) { let n = 0; for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (d[i] === 0 && d[i + 1] === 0 && d[i + 2] === 0) n++; } if (n >= Math.floor(W * 0.875)) seam = true; }
          P.frames++;
          if (player.moving || alvin.moving) P.moving++;
          if (camX !== Math.round(camX) || camY !== Math.round(camY)) P.fracCam++;
          if (seam) P.seamFrames++;
        } catch (e) { /* mid-frame */ }
      }
      requestAnimationFrame(scan);
    })();
  });
  const seamHold = async (warp, key) => {
    await page.evaluate(w => window.__hss.warp(w[0], w[1]), warp);
    await page.waitForTimeout(250);
    await page.evaluate(() => { const P = window.__seam; P.frames = 0; P.moving = 0; P.fracCam = 0; P.seamFrames = 0; P.on = true; });
    await page.keyboard.down(key);
    await page.waitForTimeout(1500);
    await page.keyboard.up(key);
    await page.waitForTimeout(120);
    return page.evaluate(() => { const P = window.__seam; P.on = false; return { frames: P.frames, moving: P.moving, fracCam: P.fracCam, seamFrames: P.seamFrames }; });
  };
  const seamRuns = [];
  seamRuns.push(await seamHold([4, 15], 'ArrowRight'));
  seamRuns.push(await seamHold([19, 15], 'ArrowLeft'));
  seamRuns.push(await seamHold([11, 14], 'ArrowUp'));
  seamRuns.push(await seamHold([11, 5], 'ArrowDown'));
  const seamTot = seamRuns.reduce((a, r) => ({ frames: a.frames + r.frames, moving: a.moving + r.moving, fracCam: a.fracCam + r.fracCam, seamFrames: a.seamFrames + r.seamFrames }), { frames: 0, moving: 0, fracCam: 0, seamFrames: 0 });
  log('seam scan: ' + JSON.stringify(seamTot) + ' per-run ' + JSON.stringify(seamRuns));
  check('seam scan sampled mid-movement frames', seamTot.moving >= 100, seamTot.moving + ' moving of ' + seamTot.frames);
  check('camera stays integer-snapped while moving', seamTot.fracCam === 0, seamTot.fracCam + ' fractional-cam frames');
  check('no anomalous black rows/columns mid-movement', seamTot.seamFrames === 0, seamTot.seamFrames + ' seam frames');

  // Alvin auto-displace (Daniel, Nov 26): Frank must never be walled by his
  // own dog. Stepping into Alvin's tile makes Alvin hop aside in the same
  // step (a side tile if one is walkable); boxed in, they swap tiles.
  const stagePair = (px, py, ax, ay, cx, cy) => page.evaluate(([px, py, ax, ay, cx, cy]) => {
    player.tx = px; player.ty = py; syncPixels(player);
    alvin.tx = ax; alvin.ty = ay; syncPixels(alvin);
    if (cx !== null) { constance.tx = cx; constance.ty = cy; }
    alvinTarget = null;
  }, [px, py, ax, ay, cx, cy]);
  const stepOnce = async (key) => { await page.keyboard.down(key); await page.waitForTimeout(70); await page.keyboard.up(key); await page.waitForTimeout(320); return S(); };
  const alvinState = () => page.evaluate(() => ({ x: alvin.tx, y: alvin.ty, solid: isSolid(alvin.tx, alvin.ty) }));
  // (a) head-on push in the open: Alvin sidesteps, Frank takes his tile
  await stagePair(11, 13, 11, 12, null, null);
  s = await stepOnce('ArrowUp');
  let av = await alvinState();
  check('push: Frank steps into Alvin\'s tile', s.player.y === 12, JSON.stringify(s.player));
  check('push: Alvin sidestepped to a walkable side tile', !av.solid && av.y >= 12 && av.y <= 13 && (av.x === 10 || av.x === 12 || (av.x === 11 && av.y === 13)) && !(av.x === s.player.x && av.y === s.player.y), JSON.stringify(av));
  s = await stepOnce('ArrowUp');
  check('push: Frank passes through, unblocked', s.player.y === 11, JSON.stringify(s.player));
  // (b) boxed in beside the fence with Constance closing the other side:
  // no side tile is free, so Frank and Alvin swap — and swap back.
  await stagePair(2, 14, 2, 15, 3, 15);
  s = await stepOnce('ArrowDown');
  av = await alvinState();
  check('swap: boxed-in push swaps Frank and Alvin', s.player.y === 15 && av.x === 2 && av.y === 14, 'player=' + JSON.stringify(s.player) + ' alvin=' + JSON.stringify(av));
  await page.evaluate(() => { constance.tx = 3; constance.ty = 14; });
  s = await stepOnce('ArrowUp');
  av = await alvinState();
  check('swap: push back swaps again', s.player.y === 14 && av.x === 2 && av.y === 15, 'player=' + JSON.stringify(s.player) + ' alvin=' + JSON.stringify(av));
  await page.evaluate(() => { constance.tx = 12; constance.ty = 6; });
  s = await stepOnce('ArrowRight');
  check('swap: no soft-lock afterwards', s.player.x === 3, JSON.stringify(s.player));
  // (c) pushed against the fence line: Alvin sidesteps ALONG it, never onto
  // or through the fence row (y=17)
  await stagePair(11, 15, 11, 16, null, null);
  s = await stepOnce('ArrowDown');
  av = await alvinState();
  check('fence: Frank reaches the fence row', s.player.y === 16, JSON.stringify(s.player));
  check('fence: Alvin stayed in the yard, walkable', !av.solid && av.y >= 15 && av.y <= 16 && !(av.x === s.player.x && av.y === s.player.y), JSON.stringify(av));

  // talking frames: the speaker's talk flag follows the typewriter — set
  // while their line is still typing, clear the moment it completes
  await page.evaluate(() => { say(['FRANK: TESTING THE TALKING FRAMES, ONE TWO THREE FOUR FIVE SIX.']); });
  await page.waitForTimeout(180);
  const talkOn = await page.evaluate(() => player.talk === true);
  check('talk: speaker flagged while the line types', talkOn);
  const pressA = async () => { await page.keyboard.down('KeyZ'); await page.waitForTimeout(90); await page.keyboard.up('KeyZ'); };
  await pressA(); // A button: complete the line (held — a tap can fall between input polls)
  await page.waitForTimeout(150);
  const talkOff = await page.evaluate(() => player.talk === false);
  check('talk: flag clears when the line finishes', talkOff);
  await pressA(); // A button: close the box
  await page.waitForTimeout(200);
  s = await S();
  check('talk: dialogue closed cleanly', s.mode === 'overworld', s.mode);

  // Alvin sits when Frank has been still a while and he has settled nearby
  await stagePair(11, 13, 11, 12, null, null);
  await page.evaluate(() => { playerIdleT = 99; });
  await page.waitForTimeout(250);
  const sitOn = await page.evaluate(() => alvin.sit === true);
  check('sit: Alvin sits after Frank stands still', sitOn);
  await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(120); await page.keyboard.up('ArrowLeft');
  await page.waitForTimeout(250);
  const sitOff = await page.evaluate(() => alvin.sit === false);
  check('sit: moving again clears the sit', sitOff);

  // CHAPTER 2 — SPROUTS: save v3, seasons, the house, the sale, the
  // potting-up, the frost trial, and the mortality ladder (spec ch. 2).
  const persisted2 = await page.evaluate(() => JSON.parse(localStorage.getItem('hss-save-v1')));
  check('save file is v4: plants, world, tray, field, wine',
    persisted2.v === 4 && Array.isArray(persisted2.plants) && persisted2.plants.length === 6 && !!persisted2.world && !!persisted2.tray && !!persisted2.field && !!persisted2.wine,
    'v=' + persisted2.v);
  await page.evaluate(() => {
    const sv = JSON.parse(localStorage.getItem('hss-save-v1'));
    sv.plants.forEach(p => { p.stage = 3; p.seedlingDay = 5; p.location = 'BENCH'; });
    sv.deerBeaten = true; sv.deerPresent = false; sv.chapterDone = true;
    sv.world.ch = 2; sv.world.step = 0; sv.day = 7; sv.world.area = 'yard';
    localStorage.setItem('hss-save-v1', JSON.stringify(sv));
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__hss, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  await tap('ArrowDown'); await tap('Enter'); // CONTINUE
  await page.waitForTimeout(400);
  s = await S();
  check('chapter 2 state loads', s.world.ch === 2 && s.world.step === 0 && s.mode === 'overworld', 'ch=' + s.world.ch + ' step=' + s.world.step);
  // seasons: 14-day seasons on a 56-day year
  const seasonAt = async d => { await page.evaluate(n => window.__hss.setDay(n), d); return (await S()).season; };
  check('seasons turn on the 56-day year',
    (await seasonAt(1)) === 'SPRING' && (await seasonAt(15)) === 'SUMMER' && (await seasonAt(29)) === 'FALL' && (await seasonAt(43)) === 'WINTER' && (await seasonAt(57)) === 'SPRING',
    'checked 1/15/29/43/57');
  await page.evaluate(() => window.__hss.setDay(7));
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('the summer passes: fall, day 36, step 1', s.day === 36 && s.season === 'FALL' && s.world.step === 1, 'day=' + s.day + ' step=' + s.world.step);
  // the house interior exists and holds the fridge and the shelf
  await page.evaluate(() => window.__hss.gotoArea('house', 10, 11));
  s = await S();
  check('the house interior loads', s.world.area === 'house', s.world.area);
  check('fridge and shelf tiles are in place', await page.evaluate(() => mapChar(12, 1) === 'r' && mapChar(2, 1) === 'a' && mapChar(10, 12) === 'D'), '');
  // Deliberate interior doors (Daniel's playtest, Nov 26, 2026): entry
  // drops Frank at (10,11), one tile above the exit — brushing the door
  // tile must not leave; pressing A while standing on it must.
  await page.keyboard.down('ArrowDown'); await page.waitForTimeout(200); await page.keyboard.up('ArrowDown');
  await page.waitForTimeout(300);
  s = await S();
  check('house door: stepping onto the exit tile does not leave', s.world.area === 'house' && s.player.x === 10 && s.player.y === 12, 'area=' + s.world.area + ' pos=' + s.player.x + ',' + s.player.y);
  await page.keyboard.down('ArrowUp'); await page.waitForTimeout(200); await page.keyboard.up('ArrowUp');
  await page.waitForTimeout(200);
  await page.keyboard.down('ArrowDown'); await page.waitForTimeout(200); await page.keyboard.up('ArrowDown');
  await page.waitForTimeout(300);
  s = await S();
  check('house door: brushing past it again still does not leave', s.world.area === 'house' && s.player.y === 12, 'area=' + s.world.area + ' y=' + s.player.y);
  await tap('z'); // A on the door tile: the deliberate way out
  await page.waitForTimeout(300);
  s = await S();
  check('house door: pressing A on the exit tile leaves for the yard', s.world.area === 'yard', 'area=' + s.world.area);
  await page.evaluate(() => window.__hss.gotoArea('house', 10, 11));
  await page.evaluate(() => window.__hss.gotoArea('yard', 10, 5));
  await page.evaluate(() => window.__hss.fridgeSeeds());
  await page.evaluate(() => { G.save.world.flags.carried = true; saveGame(); });
  await dismissDialogue(6);
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('fridge + the carry -> step 2', s.world.step === 2, 'step=' + s.world.step);
  // WINTER STAGING (Daniel, Nov 26, 2026): deep winter at the old
  // house — no child, and above all no baby in a stroller, stands in
  // the yard in the snow; the children are in the house. (A setDay
  // excursion and back: setDay fires no dawns, the timeline is
  // untouched.)
  {
    const fallDay = s.day;
    await page.evaluate(n => window.__hss.setDay(n), 45);
    await page.evaluate(() => window.__hss.gotoArea('yard', 11, 8));
    s = await S();
    check('winter at the old house: the yard holds no children in the snow', s.season === 'WINTER' && !s.npcs.some(n => n.id === 'lily' || n.id === 'zoey' || n.id === 'jeremiah'), 'npcs=' + s.npcs.map(n => n.id).join(','));
    await page.evaluate(() => window.__hss.gotoArea('house', 10, 6));
    s = await S();
    check('winter at the old house: the children are in, the stroller by their mother', s.npcs.some(n => n.id === 'lily') && s.npcs.some(n => n.id === 'zoey') && s.npcs.some(n => n.id === 'jeremiah'), 'npcs=' + s.npcs.map(n => n.id).join(','));
    await page.evaluate(n => window.__hss.setDay(n), fallDay);
    await page.evaluate(() => window.__hss.gotoArea('yard', 11, 8));
  }
  for (let i = 0; i < 3; i++) { await page.evaluate(() => window.__hss.waterEverything()); await page.evaluate(() => window.__hss.advanceDay()); await dismissDialogue(8); }
  s = await S();
  check('three houses fail, the verdict lands: step 5', s.world.step === 5, 'step=' + s.world.step);
  // the moving boxes stand drawn in the corner — and solid (Daniel,
  // Nov 26, 2026: Frank could walk under them). Facing them still
  // offers the van (the trips below run through that interact's own
  // machinery); standing IN them must be impossible.
  await page.evaluate(() => window.__hss.gotoArea('house', 16, 9));
  await page.keyboard.down('ArrowDown'); await page.waitForTimeout(120); await page.keyboard.up('ArrowDown'); await page.waitForTimeout(250);
  s = await S();
  check('the moving boxes are solid: Frank cannot walk into them', s.player.x === 16 && s.player.y === 9, 'pos=' + s.player.x + ',' + s.player.y);
  for (let i = 0; i < 3; i++) { await page.evaluate(() => window.__hss.storageTrip()); await dismissDialogue(6); if (i < 2) { await page.evaluate(() => window.__hss.waterEverything()); await page.evaluate(() => window.__hss.advanceDay()); await dismissDialogue(6); } }
  s = await S();
  check('the great emptying: step 6', s.world.step === 6, 'step=' + s.world.step);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(8);
  s = await S();
  check('the sprout flood: tray ready, 96 strong', s.tray.ready === true && s.tray.n === 96 && s.world.step === 7, JSON.stringify(s.tray));
  await page.evaluate(() => { window.__hss.potUp(); window.__hss.potUp(); window.__hss.potUp(); });
  await dismissDialogue(12);
  s = await S();
  // REVISION (Nov 27, 2026): potting-up makes the Company — names follow
  // knowledge, and the census is retired (spec A2)
  check('potting-up makes the Company, not a census', s.plants.length === 6 && s.company && s.company.n === 3 && new Set(s.plants.map(p => p.name)).size === 6, 'plants=' + s.plants.length + ' company=' + (s.company && s.company.n));
  check('the Company stands at WINDOW, stage 2, varieties mixed', s.company && s.company.loc === 'WINDOW' && s.company.stage === 2 && s.company.vars.ECHO === 2 && s.company.vars.CHANDLER === 1, JSON.stringify(s.company && s.company.vars));
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(8);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('the frost trial dawns', s.mode === 'trial' && s.trial && s.trial.foe === 'FROST' && s.trial.maxPressure === 25 && s.trial.maxVigor === 22, JSON.stringify(s.trial && { foe: s.trial.foe, mp: s.trial.maxPressure, mv: s.trial.maxVigor }));
  check('unblanketed, the Company starts the night STRESSED', s.company && s.company.health === 1, 'companyHealth=' + (s.company && s.company.health));
  await page.evaluate(() => { trial.pressure = 3; });
  await page.waitForTimeout(1400);
  await tap('z'); await page.waitForTimeout(250);
  await tap('z'); await page.waitForTimeout(1600);
  await dismissDialogue(6);
  s = await S();
  check('frost trial won: the cold is done', s.world.flags.frostDone === true && s.mode === 'overworld', 'frostDone=' + s.world.flags.frostDone + ' mode=' + s.mode);
  await page.evaluate(() => { while (G.save.tray.n > 0) potUp(); });
  await dismissDialogue(8);
  s = await S();
  check('potting complete: the Company stands 96 strong, germ record, six at the window',
    s.plants.length === 6 && s.company && s.company.n === 96 && s.germ && s.germ.sown === 96 && s.germ.potted === 96 && s.pots.every(p => p.location === 'WINDOW') && s.world.step === 8,
    'plants=' + s.plants.length + ' company=' + (s.company && s.company.n) + ' step=' + s.world.step);
  await page.evaluate(() => window.__hss.signSale());
  await dismissDialogue(10);
  s = await S();
  check('the sale signs chapter 2 shut', s.mode === 'card' && s.world.ch === 3, 'mode=' + s.mode + ' ch=' + s.world.ch);
  await tap('z'); await page.waitForTimeout(300);
  // mortality (spec 2.8): death only at dawn, only from CRITICAL, never
  // unwarned. ONE FAVORITE (Nov 27, 2026): the ceremony — memorial page,
  // husk — is HOPE's alone; a named plant's death is a register line.
  await page.evaluate(() => {
    const sv = __hss.debugSave(); sv.world.ch = 2;
    const cap = sv.plants.find(p => p.name === 'CAPTAIN'); cap.health = 3; cap.warnedDay = sv.day; cap.dryDays = 4; cap.watered = true;
    const hope = sv.plants.find(p => p.name === 'HOPE'); hope.health = 3; hope.warnedDay = sv.day; hope.dryDays = 4; hope.watered = false;
    __hss.setSave(sv);
  });
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('an unrescued CRITICAL Favorite dies at dawn — to a memorial page', s.plants.find(p => p.name === 'HOPE').memorial === true, '');
  check('a watered CRITICAL plant climbs back a step', (() => { const h = s.plants.find(p => p.name === 'CAPTAIN'); return h.memorial === false && !h.gone && h.health === 2; })(), '');
  const compostBefore = s.compost;
  await page.evaluate(() => { const p = G.save.plants.find(q => q.name === 'HOPE'); clearHusk(p); });
  await dismissDialogue(6);
  s = await S();
  check('the husk goes to compost (+2) and the register keeps the name',
    s.compost === compostBefore + 2 && s.plants.find(p => p.name === 'HOPE').location === 'MEMORIAL', 'compost=' + s.compost);
  // the other tier: CAPTAIN, unrescued at CRITICAL, goes the garden way
  await page.evaluate(() => {
    const sv = __hss.debugSave();
    const cap = sv.plants.find(p => p.name === 'CAPTAIN'); cap.health = 3; cap.warnedDay = sv.day; cap.dryDays = 4; cap.watered = false;
    __hss.setSave(sv);
  });
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(6);
  s = await S();
  check('a named plant dies to a register line: gone, unmemorialed, no husk',
    (() => { const c = s.plants.find(p => p.name === 'CAPTAIN'); return c.gone === true && c.memorial === false; })() &&
    await page.evaluate(() => { const p = G.save.plants.find(q => q.name === 'CAPTAIN'); return p.husk === false; }), '');
  await page.evaluate(() => window.__hss.openRegister());
  s = await S();
  check('register opens on the list view', s.register.view === 'list', s.register.view);
  await tap('x'); await page.waitForTimeout(200);

  // CHAPTER 3 — LANDING: Berryhill, the viewing, the move, the build,
  // the carry, and the first night in the glass house.
  await page.evaluate(() => {
    const sv = __hss.debugSave();
    sv.world.ch = 3; sv.world.step = 0; sv.world.area = 'yard';
    sv.plants.forEach(p => { p.memorial = false; p.gone = false; p.health = 0; p.husk = false; if (p.location === 'MEMORIAL') p.location = 'WINDOW'; });
    __hss.setSave(sv);
  });
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(8);
  s = await S();
  check('landing opens: step 1, the road is open', s.world.step === 1 && s.world.ch === 3, 'step=' + s.world.step);
  await page.evaluate(() => window.__hss.gotoArea('barnOut', 2, 1));
  await dismissDialogue(8);
  s = await S();
  check('the viewing: Berryhill loads, step 2', s.world.area === 'barnOut' && s.world.step === 2, 'area=' + s.world.area + ' step=' + s.world.step);
  check('the field is on the map, fenced and waiting', await page.evaluate(() => mapChar(13, 12) === 'G' && mapChar(13, 14) === 's' && mapChar(20, 9) === 's'), '');
  for (let i = 0; i < 2; i++) { await page.evaluate(() => window.__hss.waterEverything()); await page.evaluate(() => window.__hss.advanceDay()); await dismissDialogue(12); }
  s = await S();
  check('the decision: the barn, step 4', s.world.step === 4, 'step=' + s.world.step);
  await page.evaluate(() => window.__hss.chooseLoadOrder('plants'));
  await dismissDialogue(8);
  s = await S();
  check('plants ride first: all in the office', s.plants.every(p => p.memorial || p.location === 'OFFICE') && s.world.step === 5, 'step=' + s.world.step);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(8);
  s = await S();
  check('moving done: step 6, build the glass house', s.world.step === 6, 'step=' + s.world.step);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => window.__hss.buildGreenhouse());
    await dismissDialogue(8);
    if (i < 2) { await page.evaluate(() => window.__hss.waterEverything()); await page.evaluate(() => window.__hss.advanceDay()); await dismissDialogue(6); }
  }
  s = await S();
  check('greenhouse built in three days', s.field.heater === true && s.world.step === 7, 'heater=' + s.field.heater + ' step=' + s.world.step);
  await page.evaluate(() => { let guard = 0; while (G.save.plants.some(p => p.location === 'OFFICE' && !p.memorial) && guard++ < 12) carryPlants(); });
  await dismissDialogue(8);
  s = await S();
  check('the carry: everyone in the greenhouse', s.plants.every(p => p.memorial || p.location === 'GREENHOUSE') && s.world.step === 8, 'step=' + s.world.step + ' in=' + s.plants.filter(p => p.location === 'GREENHOUSE').length);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('the first night: FROST at the glass, 35/28', s.mode === 'trial' && s.trial && s.trial.foe === 'FROST' && s.trial.maxPressure === 35 && s.trial.maxVigor === 28, JSON.stringify(s.trial && { mp: s.trial.maxPressure, mv: s.trial.maxVigor }));
  await page.evaluate(() => { trial.pressure = 3; });
  await page.waitForTimeout(1400);
  await tap('z'); await page.waitForTimeout(250);
  await tap('z'); await page.waitForTimeout(1600);
  await dismissDialogue(8);
  s = await S();
  check('the glass holds: step 9', s.world.step === 9 && s.mode === 'overworld', 'step=' + s.world.step + ' mode=' + s.mode);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('landing complete: chapter 3 card', s.mode === 'card' && s.world.ch === 4, 'mode=' + s.mode + ' ch=' + s.world.ch);
  await tap('z'); await page.waitForTimeout(300);

  // CHAPTER 4 — PLANS: stakes, irises, scouts, the ordinance, the fence.
  await page.evaluate(() => window.__hss.stakeField());
  await dismissDialogue(8);
  s = await S();
  check('staking day: the square has corners', s.world.flags.staked === true && s.world.step === 1, 'step=' + s.world.step);
  await page.evaluate(() => window.__hss.irisInteract());
  await dismissDialogue(14);
  s = await S();
  check('the irises: three gifts, named on sight, in the garden register', s.plants.filter(p => p.location === 'GARDEN' && p.variety === 'IRIS').length === 3 && s.world.step === 2, 'iris=' + s.plants.filter(p => p.variety === 'IRIS').length);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('first scouts: DEER at the stakes, pressure 30, nothing at risk', s.mode === 'trial' && s.trial && s.trial.foe === 'DEER' && s.trial.maxPressure === 30, JSON.stringify(s.trial && s.trial.maxPressure));
  await page.evaluate(() => { trial.pressure = 3; });
  await page.waitForTimeout(1400);
  await tap('z'); await page.waitForTimeout(250);
  await tap('z'); await page.waitForTimeout(1600);
  await dismissDialogue(8);
  s = await S();
  check('scouts turned back; the herd will hear of it', s.mode === 'overworld' && s.world.flags.scoutsDone === true, 'mode=' + s.mode);
  await page.evaluate(() => window.__hss.gotoArea('barnOut', 22, 5));
  await page.evaluate(() => { player.dir = 'up'; });
  await tap('z'); await page.waitForTimeout(300);
  await dismissDialogue(14);
  s = await S();
  check('the ordinance: four acres short, goats someday', s.world.step === 3, 'step=' + s.world.step);
  await tap('z'); await page.waitForTimeout(300);
  await dismissDialogue(10);
  s = await S();
  check('the fence problem, priced in pencil', s.world.flags.fenceNotes === true, '');
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('plans complete: chapter 4 card', s.mode === 'card' && s.world.ch === 5, 'mode=' + s.mode + ' ch=' + s.world.ch);
  await tap('z'); await page.waitForTimeout(300);
  await dismissDialogue(8);

  // CHAPTER 5 — DOWNSTAIRS: stairs, Oma, the patch, the Promise.
  await page.evaluate(() => window.__hss.gotoArea('barnIn', 14, 6));
  await page.evaluate(() => { player.dir = 'up'; });
  await tap('z'); await page.waitForTimeout(300);
  await dismissDialogue(10);
  s = await S();
  check('the stair project begins', s.world.flags.stairsDay != null, 'stairsDay=' + s.world.flags.stairsDay);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(8);
  s = await S();
  check('the stairs are done at dawn; Oma is coming', s.world.flags.stairsBuilt === true && s.world.step === 1, 'built=' + s.world.flags.stairsBuilt + ' step=' + s.world.step);
  await page.evaluate(() => { const sv = __hss.debugSave(); sv.world.step = 2; __hss.setSave(sv); });
  await page.evaluate(() => { for (let i = 0; i < 12; i++) patchInteract(); });
  await dismissDialogue(12);
  s = await S();
  check('the patch: netting up, two blackberries in real ground', s.field.protoNet === true && s.plants.filter(p => p.variety === 'BLACKBERRY' && p.location === 'GARDEN').length === 2 && s.world.step === 3, 'bb=' + s.plants.filter(p => p.variety === 'BLACKBERRY').length + ' step=' + s.world.step);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('the patch fights back: WEEDS 35/26', s.mode === 'trial' && s.trial && s.trial.foe === 'WEEDS' && s.trial.maxPressure === 35 && s.trial.maxVigor === 26, JSON.stringify(s.trial && { f: s.trial.foe, mp: s.trial.maxPressure, mv: s.trial.maxVigor }));
  await page.evaluate(() => { trial.pressure = 3; });
  await page.waitForTimeout(1400);
  await tap('z'); await page.waitForTimeout(250); // DEFEND
  await page.keyboard.down('ArrowDown'); await page.waitForTimeout(90); await page.keyboard.up('ArrowDown');
  await tap('z'); await page.waitForTimeout(1600); // DIG IN breaks the root armour
  await dismissDialogue(8);
  s = await S();
  check('the patch settles: step 4, visit Oma', s.world.step === 4 && s.mode === 'overworld', 'step=' + s.world.step + ' mode=' + s.mode);
  await page.evaluate(() => window.__hss.gotoArea('oma', 5, 5));
  await page.evaluate(() => { player.dir = 'up'; });
  await tap('z'); await page.waitForTimeout(300);
  await dismissDialogue(12);
  s = await S();
  check("oma's promise is written in the register", s.promise === true && s.mode === 'card' && s.world.ch === 6, 'promise=' + s.promise + ' mode=' + s.mode + ' ch=' + s.world.ch);
  await tap('z'); await page.waitForTimeout(300);
  await dismissDialogue(8);
  // the downstairs stairs share the deliberate door: entry lands at
  // (5,5), the up-stairs tile is (5,6) — brushing it must not climb
  await page.evaluate(() => window.__hss.gotoArea('oma', 5, 5));
  await page.keyboard.down('ArrowDown'); await page.waitForTimeout(200); await page.keyboard.up('ArrowDown');
  await page.waitForTimeout(300);
  s = await S();
  check('stairs door: stepping onto the stairs tile does not climb', s.world.area === 'oma' && s.player.y === 6, 'area=' + s.world.area + ' y=' + s.player.y);
  await tap('z');
  await page.waitForTimeout(300);
  s = await S();
  check('stairs door: pressing A on the stairs tile climbs to the barn', s.world.area === 'barnIn', 'area=' + s.world.area);

  // CHAPTER 6 — THE FIELD: the hard spring, the repotting, the long
  // prep, planting day, and the first night.
  const projReset = () => page.evaluate(() => { const sv = __hss.debugSave(); sv.world.proj = 0; __hss.setSave(sv); });
  await page.evaluate(() => window.__hss.advanceDay()); // crisis dawn 1: no water, vent shut
  await dismissDialogue(12);
  s = await S();
  check('the hard spring, day 1: the glass house slips', s.world.step === 1 && s.plants.some(p => p.location === 'GREENHOUSE' && p.health > 0), 'step=' + s.world.step);
  await page.evaluate(() => { const sv = __hss.debugSave(); sv.field.vent = true; __hss.setSave(sv); });
  for (let i = 0; i < 2; i++) { await page.evaluate(() => window.__hss.waterEverything()); await page.evaluate(() => window.__hss.advanceDay()); await dismissDialogue(12); }
  s = await S();
  check('the vent holds the line: nobody critical', s.world.step === 3 && !s.plants.some(p => p.location === 'GREENHOUSE' && p.health >= 3), 'step=' + s.world.step);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(12);
  s = await S();
  check('the friend arrives with dirt: repot ready', s.world.step === 4 && s.world.flags.repotReady === true, 'step=' + s.world.step);
  const memorialsBefore = s.plants.filter(p => p.memorial).length;
  await page.evaluate(() => window.__hss.repot());
  await dismissDialogue(20);
  s = await S();
  check('the repotting: everyone held, a gift bush joins', s.world.step === 5 && s.plants.filter(p => p.memorial).length === memorialsBefore && s.plants.some(p => p.giftName) && s.plants.filter(p => !p.memorial && !p.giftName && p.location === 'GREENHOUSE').every(p => p.history.includes('THE HARD SPRING')), 'step=' + s.world.step + ' gift=' + s.plants.some(p => p.giftName));
  await page.evaluate(() => window.__hss.doPlanting());
  await dismissDialogue(8);
  s = await S();
  check('the gate refuses an unready field', s.world.step === 5 && !s.plants.some(p => p.location.startsWith('ROW')), '');
  await page.evaluate(() => { const sv = __hss.debugSave(); sv.plants.forEach(p => { if (p.location === 'GREENHOUSE') { p.stage = 4; p.health = 0; } }); __hss.setSave(sv); });
  await page.evaluate(() => window.__hss.orderMulch());
  await dismissDialogue(4);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(6);
  for (const bi of [0, 1, 2]) { await projReset(); await page.evaluate(b => window.__hss.layTarp(b), bi); await dismissDialogue(4); }
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(6);
  for (const bi of [3, 4]) { await projReset(); await page.evaluate(b => window.__hss.layTarp(b), bi); await dismissDialogue(4); }
  s = await S();
  check('the fifth tarp tears, as foretold', s.field.tarp[4] === 4, 'tarp=' + JSON.stringify(s.field.tarp));
  await projReset();
  await page.evaluate(() => window.__hss.patchTarp(4));
  await dismissDialogue(4);
  for (let i = 0; i < 4; i++) { await page.evaluate(() => window.__hss.waterEverything()); await page.evaluate(() => window.__hss.advanceDay()); await dismissDialogue(6); }
  for (const bi of [0, 1, 2, 3]) { await projReset(); await page.evaluate(b => window.__hss.moveTarp(b), bi); await dismissDialogue(4); }
  for (const sg of [0, 1, 2]) { await projReset(); await page.evaluate(g => window.__hss.fenceSeg(g), sg); await dismissDialogue(4); }
  await projReset();
  await page.evaluate(() => window.__hss.digPipe());
  await dismissDialogue(6);
  await page.evaluate(() => window.__hss.turnValve());
  await dismissDialogue(4);
  await page.evaluate(() => window.__hss.turnValve());
  await dismissDialogue(6);
  s = await S();
  check('pipe found and valved in, fence at three', s.field.pipe === true && s.field.fenceSeg.filter(Boolean).length === 3, 'pipe=' + s.field.pipe);
  for (const rn of [1, 2, 3, 4, 5, 6, 7]) {
    if ((await S()).field.mulch < 3) { await page.evaluate(() => window.__hss.orderMulch()); await dismissDialogue(3); await page.evaluate(() => window.__hss.waterEverything()); await page.evaluate(() => window.__hss.advanceDay()); await dismissDialogue(5); }
    await projReset();
    await page.evaluate(r => window.__hss.mulchRow(r), rn);
    await dismissDialogue(4);
  }
  s = await S();
  check('the gate is satisfied', (await page.evaluate(() => window.__hss.plantingGate())).length === 0 && s.rows.slice(0, 7).every(r => r.mulched), '');
  await page.evaluate(() => window.__hss.doPlanting());
  await dismissDialogue(18);
  s = await S();
  const row1 = s.plants.filter(p => p.row === 1 && !p.memorial);
  // REVISION (Nov 27, 2026): Row 1 is the six AND the gift bush at the
  // end — no backfill (spec A3); the Company fills rows 2–7 by count
  check('planting day: Row 1 stands with the General at its head', s.world.step === 6 && row1.length === 7 && s.world.flags.bookend === 'GENERAL' && s.plants.filter(p => p.firstSix && !p.memorial).every(p => p.row === 1) && s.plants.some(p => p.giftName && p.row === 1), 'row1=' + row1.length + ' bookend=' + s.world.flags.bookend);
  check('the company fills rows 2-7', [2, 3, 4, 5, 6, 7].every(rn => s.rows[rn - 1].bushCount > 0) && s.company && s.company.plantedOut && s.company.plantedOut.reduce((a, x) => a + x[1], 0) === [2, 3, 4, 5, 6, 7].reduce((a, rn) => a + s.rows[rn - 1].bushCount, 0), 'rows=' + JSON.stringify(s.rows.slice(1, 7).map(r => r.bushCount)));
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('the first night: DEER 55 behind a three-quarter fence', s.mode === 'trial' && s.trial && s.trial.foe === 'DEER' && s.trial.maxPressure === 55 && s.trial.maxVigor === 30, JSON.stringify(s.trial && { mp: s.trial.maxPressure, mv: s.trial.maxVigor }));
  await page.evaluate(() => { trial.pressure = 3; });
  await page.waitForTimeout(1400);
  await tap('z'); await page.waitForTimeout(250);
  await tap('z'); await page.waitForTimeout(1600);
  await dismissDialogue(8);
  s = await S();
  check('the field keeps its first night', s.world.step === 7 && s.mode === 'overworld', 'step=' + s.world.step);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('the field chapter closes: card, chapter 7', s.mode === 'card' && s.world.ch === 7, 'mode=' + s.mode + ' ch=' + s.world.ch);
  await tap('z'); await page.waitForTimeout(300);
  await dismissDialogue(8);

  // CHAPTER 7 — THE BARBER: the nursery, the watch, the unknown.
  await page.evaluate(() => { // the nursery: three of the stock stayed behind on the shelf (revision: held by count, not by name)
    const sv = __hss.debugSave();
    sv.nursery = { stock: 3, stage: 2, wateredDays: 0, watered: false, health: 0, dryDays: 0, warnedDay: -99, chill: 12, wintered: true, fruitSetOk: false, history: [], gone: false };
    __hss.setSave(sv);
  });
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(8);
  s = await S();
  check('the discovery: one of the stock, shorn in the night', s.world.step === 1 && s.nursery && s.nursery.stock === 2 && s.nursery.history.some(h => h.includes('SHORN IN THE NIGHT')), 'step=' + s.world.step + ' stock=' + (s.nursery && s.nursery.stock));
  check('the gift bush turns first, dark red', s.plants.some(p => p.giftName && p.history.some(h => h.includes('FIRST FALL'))), '');
  await page.evaluate(() => window.__hss.setWatch('NURSERY'));
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(6);
  await page.evaluate(() => window.__hss.setWatch('NURSERY'));
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('two true watches catch it early: BARBER at 30', s.mode === 'trial' && s.trial && s.trial.foe === 'BARBER' && s.trial.maxPressure === 30 && s.trial.maxVigor === 24, JSON.stringify(s.trial && { f: s.trial.foe, mp: s.trial.maxPressure, mv: s.trial.maxVigor }));
  await page.evaluate(() => { trial.pressure = 2; });
  await page.waitForTimeout(1400);
  await tap('z'); await page.waitForTimeout(250);
  await tap('z'); await page.waitForTimeout(1600);
  await dismissDialogue(8);
  s = await S();
  check('the barber is faced and gone, unnamed forever', s.world.step === 3 && s.world.flags.barberKnown === true && s.mode === 'overworld', 'step=' + s.world.step);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('the barber chapter closes: card, chapter 8', s.mode === 'card' && s.world.ch === 8, 'mode=' + s.mode + ' ch=' + s.world.ch);
  await tap('z'); await page.waitForTimeout(300);
  await dismissDialogue(8);

  // CHAPTER 8 — WEEDS: the long war in two waves, mom's sorting day,
  // the proud weed, strawberries, the butterfly bush, the clear week.
  const digInWin = async () => {
    await page.waitForTimeout(1400);
    await tap('z'); await page.waitForTimeout(250);
    await page.keyboard.down('ArrowDown'); await page.waitForTimeout(90); await page.keyboard.up('ArrowDown');
    await tap('z'); await page.waitForTimeout(1600);
  };
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('the long war opens: WEEDS, wave 1 of 30, vigor 34', s.mode === 'trial' && s.trial && s.trial.foe === 'WEEDS' && s.trial.maxPressure === 30 && s.trial.maxVigor === 34, JSON.stringify(s.trial && { mp: s.trial.maxPressure, mv: s.trial.maxVigor }));
  await page.evaluate(() => { trial.pressure = 3; });
  await digInWin();
  s = await S();
  check('the second wave breaks over the field: 25', s.mode === 'trial' && s.trial && (await page.evaluate(() => window.__hss.trialState())).wave === 2 && s.trial.maxPressure === 25, JSON.stringify(s.trial && s.trial.maxPressure));
  await page.evaluate(() => { trial.pressure = 3; });
  await digInWin();
  await dismissDialogue(10);
  s = await S();
  check('the line breaks: every section drops a level', s.world.step === 1 && JSON.stringify(s.field.weedLv) === JSON.stringify([1, 2, 0, 1, 0, 2]), 'step=' + s.world.step + ' lv=' + JSON.stringify(s.field.weedLv));
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(6);
  s = await S();
  check("mom's day: she is in the drive with a basket", s.world.flags.momDay === s.day, 'momDay=' + s.world.flags.momDay + ' day=' + s.day);
  await page.evaluate(() => window.__hss.gotoArea('barnOut', 10, 7));
  await page.evaluate(() => { player.dir = 'up'; });
  for (let i = 0; i < 10; i++) {
    await tap('z'); await page.waitForTimeout(350);
    await tap('z'); await page.waitForTimeout(350);
    await dismissDialogue(4);
  }
  s = await S();
  check('the sorting lesson: ten plants, one left standing on purpose', s.world.flags.momDone === true && s.world.step === 2, 'sort=' + s.world.flags.sortCount + ' step=' + s.world.step);
  for (let i = 0; i < 3; i++) { await page.evaluate(() => window.__hss.proudWeed()); await dismissDialogue(4); }
  s = await S();
  check('the proud weed comes down in three chops', s.world.flags.proudChopped === true, '');
  await page.evaluate(() => window.__hss.burnPile());
  await dismissDialogue(8);
  s = await S();
  check('the burn at dusk; the roots stay marked', s.world.flags.proudRoots === true && s.world.step === 3, 'step=' + s.world.step);
  for (let i = 0; i < 4; i++) { await page.evaluate(() => window.__hss.strawberry()); await dismissDialogue(4); }
  s = await S();
  check('strawberries home: four founding clumps, named', s.plants.filter(p => p.variety === 'STRAWBERRY').length === 4 && s.world.step === 4, 'sb=' + s.plants.filter(p => p.variety === 'STRAWBERRY').length);
  await page.evaluate(() => window.__hss.gotoArea('oma', 5, 5));
  await page.evaluate(() => { player.dir = 'up'; });
  await tap('z'); await page.waitForTimeout(300);
  await dismissDialogue(8);
  s = await S();
  check('oma directs: the butterfly bush, on the anniversary', s.world.flags.butterflyReady === true, '');
  await page.evaluate(() => window.__hss.butterfly());
  await dismissDialogue(8);
  s = await S();
  const lamp = s.plants.find(p => p.name === 'LAMPLIGHT');
  check("the bush carries Opa's name for it", !!lamp && lamp.giftName === true && s.world.step === 5, 'lamp=' + !!lamp);
  const pullAll = async () => {
    for (let sec = 0; sec < 6; sec++) {
      let guard = 0;
      while ((await S()).field.weedLv[sec] > 0 && guard++ < 4) {
        await page.evaluate(() => { const sv = __hss.debugSave(); sv.world.proj = 0; __hss.setSave(sv); });
        await page.evaluate(x => window.__hss.pullWeeds(x), sec);
        await dismissDialogue(3);
      }
    }
  };
  await pullAll();
  for (let d = 0; d < 7; d++) {
    await page.evaluate(() => window.__hss.waterEverything());
    await page.evaluate(() => window.__hss.advanceDay());
    await dismissDialogue(5);
    if (d < 6) await pullAll();
  }
  s = await S();
  check('the clear week holds: weeds chapter closes', s.mode === 'card' && s.world.ch === 9, 'mode=' + s.mode + ' ch=' + s.world.ch + ' streak=' + s.world.flags.clearStreak);
  await tap('z'); await page.waitForTimeout(300);
  await dismissDialogue(8);

  // CHAPTER 9 — THE FORSYTHIA: first yellow, the spectacular one,
  // and the late frost in three nights.
  await page.evaluate(() => window.__hss.gotoArea('oma', 5, 5));
  await page.evaluate(() => { player.dir = 'up'; });
  await tap('z'); await page.waitForTimeout(300);
  await dismissDialogue(8);
  s = await S();
  check('oma directs the forsythia, and keeps its name till the hole is dug', s.world.flags.forsythiaReady === true, '');
  await page.evaluate(() => window.__hss.forsythia());
  await dismissDialogue(8);
  s = await S();
  const vesper = s.plants.find(p => p.name === 'VESPER');
  check('vesper: the one plant Frank did not name', !!vesper && vesper.giftName === true && s.world.step === 1, 'vesper=' + !!vesper);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(8);
  s = await S();
  check('first yellow: Oma sees it first, and the field answers in blossom', s.world.flags.forsythiaBloomed === true && s.plants.some(p => p.row && p.stage === 5), 'bloomed=' + s.world.flags.forsythiaBloomed);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(8);
  s = await S();
  const spec1 = s.plants.find(p => p.name === s.world.flags.spectacular);
  check('the spectacular one, covered in blossom', !!spec1 && spec1.history.includes('COVERED IN BLOSSOM, SPRING YEAR 3') && s.world.step === 2, 'spec=' + s.world.flags.spectacular);
  const frostNight = async (watch) => {
    if (watch) await page.evaluate(r => window.__hss.setFrostWatch(r), watch);
    await page.evaluate(() => window.__hss.waterEverything());
    await page.evaluate(() => window.__hss.advanceDay());
  };
  await frostNight(1);
  s = await S();
  check('the late frost, night 1: FROST 45/32 at the watched row', s.mode === 'trial' && s.trial && s.trial.foe === 'FROST' && s.trial.maxPressure === 45 && s.trial.maxVigor === 32, JSON.stringify(s.trial && { mp: s.trial.maxPressure, mv: s.trial.maxVigor }));
  await page.evaluate(() => { trial.pressure = 3; });
  await page.waitForTimeout(1400);
  await tap('z'); await page.waitForTimeout(250);
  await tap('z'); await page.waitForTimeout(1600);
  await dismissDialogue(8);
  await frostNight(2);
  s = await S();
  check('night 2 comes for row 2', s.mode === 'trial' && s.trial && s.trial.maxPressure === 45, 'mode=' + s.mode);
  await page.evaluate(() => { trial.pressure = 3; });
  await page.waitForTimeout(1400);
  await tap('z'); await page.waitForTimeout(250);
  await tap('z'); await page.waitForTimeout(1600);
  await dismissDialogue(8);
  await frostNight(null);
  await dismissDialogue(6);
  s = await S();
  check('night 3 walks unwatched; the campaign is spent', s.mode === 'overworld' && s.world.flags.frostNight === 3, 'night=' + s.world.flags.frostNight + ' mode=' + s.mode);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(8);
  s = await S();
  check('the reckoning: watched-and-won sets 90, unwatched 50', s.rows[0].fruitSet === 90 && s.rows[2].fruitSet === 50, 'r1=' + s.rows[0].fruitSet + ' r3=' + s.rows[2].fruitSet);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  s = await S();
  check('the forsythia chapter closes: card, chapter 10', s.mode === 'card' && s.world.ch === 10, 'mode=' + s.mode + ' ch=' + s.world.ch);
  await tap('z'); await page.waitForTimeout(300);
  await dismissDialogue(8);

  // CHAPTER 10 — WINE: the rehearsal, the harvest, the ratio, the tasting.
  const ferment = async () => {
    for (let i = 0; i < 45; i++) {
      const st = await S();
      if (!st.wine.jar || st.wine.jar.phase === 'done') break;
      if (st.wine.jar.phase === 'open') await page.evaluate(() => window.__hss.swishJar());
      else await page.evaluate(() => window.__hss.sealCheck());
      await dismissDialogue(3);
      await page.evaluate(() => window.__hss.waterEverything());
      await page.evaluate(() => window.__hss.advanceDay());
      await dismissDialogue(4);
    }
  };
  await page.evaluate(() => window.__hss.startBatchOne());
  await dismissDialogue(8);
  s = await S();
  check('batch one: the rehearsal, a dash of honey (0.10)', s.world.step === 1 && s.wine.jar && s.wine.jar.batch === 1 && Math.abs(s.wine.jar.index - 0.1) < 0.001, 'step=' + s.world.step);
  // the fermenting jar is drawn on the counter — and solid, like the
  // moving boxes: a drawn prop Frank can walk through is a lie
  await page.evaluate(() => window.__hss.gotoArea('barnIn', 9, 3));
  await page.keyboard.down('ArrowUp'); await page.waitForTimeout(120); await page.keyboard.up('ArrowUp'); await page.waitForTimeout(250);
  s = await S();
  check('the fermenting jar is solid: Frank cannot walk into it', s.player.x === 9 && s.player.y === 3, 'pos=' + s.player.x + ',' + s.player.y);
  await ferment();
  s = await S();
  check('the jar finishes its long patience', s.wine.jar && s.wine.jar.phase === 'done', 'jar=' + JSON.stringify(s.wine.jar));
  await page.evaluate(() => window.__hss.bottleJar());
  await dismissDialogue(10);
  s = await S();
  check('batch one is bottled, and it is tart — as scripted, as learned', s.wine.batches.length === 1 && s.wine.batches[0].verdict === 'TART' && s.world.step === 2, 'verdict=' + (s.wine.batches[0] || {}).verdict);
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(6);
  s = await S();
  check('the field turns berry-dark', s.plants.some(p => p.row && p.stage === 6), '');
  for (const rn of [1, 2, 3, 4, 5, 6, 7]) {
    await page.evaluate(() => { const sv = __hss.debugSave(); sv.world.proj = 0; __hss.setSave(sv); });
    await page.evaluate(r => window.__hss.harvestRow(r), rn);
    await dismissDialogue(10);
  }
  s = await S();
  const yr = s.year;
  check('the harvest: Row 1 picked by name, first-harvest stamps written', s.plants.filter(p => p.row === 1).every(p => p.firstHarvestDay != null) && (s.wine.poundsByYear[yr] || 0) > 30, 'lbs=' + (s.wine.poundsByYear[yr] || 0));
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(6);
  s = await S();
  check('the harvest is in: batch two waits at the kitchen', s.world.step === 3, 'step=' + s.world.step);
  await page.evaluate(() => window.__hss.startBatchTwo(0.65));
  await dismissDialogue(8);
  s = await S();
  check("batch two: the player's ratio, from the field's own fruit", s.wine.jar && s.wine.jar.batch === 2 && Math.abs(s.wine.jar.index - 0.65) < 0.001 && s.world.step === 4, 'step=' + s.world.step);
  await ferment();
  await page.evaluate(() => window.__hss.bottleJar());
  await dismissDialogue(8);
  s = await S();
  check('batch two, at the lesson ratio and full care: LOVELY', s.wine.batches.length === 2 && s.wine.batches[1].verdict === 'LOVELY' && s.world.step === 5, 'verdict=' + (s.wine.batches[1] || {}).verdict);
  await page.evaluate(() => window.__hss.gotoArea('barnIn', 10, 7));
  s = await S();
  check('the tasting table is set: the pastor and Constance in the barn, Oma not among them', s.npcs.some(n => n.id === 'pastor') && s.npcs.some(n => n.id === 'constance') && !s.npcs.some(n => n.id === 'oma'), 'npcs=' + s.npcs.map(n => n.id).join(','));
  await page.evaluate(() => window.__hss.tasting());
  const tlines = await page.evaluate(() => window.__hss.dlgLines());
  check("the pastor's verdict beat fires: LOVELY, spoken by the pastor, Constance beside him", tlines.some(l => l.name === 'PASTOR' && /LOVELY/.test(l.text)) && tlines.some(l => l.name === 'CONSTANCE'), 'lines=' + tlines.map(l => l.name || '—').join(','));
  // Decision 10 (Nov 27, 2026): Oma's glass is a memorial at the table,
  // not an attendance — no OMA speaker, and any mention of her is the
  // glass set out in her memory, never a presence
  check('the tasting dialogue seats no Oma: she is remembered, not present', !tlines.some(l => l.name === 'OMA') && tlines.every(l => !/\bOMA\b/.test(l.text) || /MEMORY|SET OUT/.test(l.text)), '');
  await dismissDialogue(22);
  s = await S();
  check('the tasting: the finale lands on the chapter card', s.mode === 'card' && s.world.ch === 11 && s.promise === true, 'mode=' + s.mode + ' ch=' + s.world.ch);
  await tap('z'); await page.waitForTimeout(300);
  await dismissDialogue(8);

  // THE LONG TENDING: the year loop, the pipeline, the goals, the goats.
  const winAnyTrial = async () => {
    const st = await S();
    if (st.mode !== 'trial') return;
    await page.evaluate(() => { trial.pressure = 3; });
    await page.waitForTimeout(1400);
    await tap('z'); await page.waitForTimeout(250);
    await tap('z'); await page.waitForTimeout(1600);
    await dismissDialogue(8);
  };
  const ltYear = s.year;
  const g0 = await page.evaluate(() => window.__hss.ltGoals());
  check('the long tending keeps its goals in pencil', !!g0 && typeof g0.dex === 'boolean' && g0.rowOne === true && (await page.evaluate(() => !ltGoalsMet())), 'goals=' + JSON.stringify(g0));
  await page.evaluate(() => window.__hss.shareStand());
  await dismissDialogue(4);
  s = await S();
  check('the farm stand shares the surplus down the road', s.wine.shared > 0, 'shared=' + s.wine.shared);
  await page.evaluate(y => window.__hss.setDay((y - 1) * 56 + 43), ltYear); // winter of the finale year
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(6);
  await winAnyTrial();
  await page.evaluate(() => window.__hss.pruneRow(1));
  await dismissDialogue(4);
  await page.evaluate(() => window.__hss.sowTrayLT());
  await dismissDialogue(4);
  s = await S();
  check('winter work: Row 1 pruned, the tray sown', (await page.evaluate(() => G.save.cropRows[0].prunedYear)) === ltYear && s.tray.n === 40, 'tray=' + s.tray.n);
  for (let i = 0; i < 10; i++) { await page.evaluate(() => window.__hss.waterEverything()); await page.evaluate(() => window.__hss.advanceDay()); await dismissDialogue(4); await winAnyTrial(); }
  await page.evaluate(y => window.__hss.setDay(y * 56 + 1), ltYear); // spring, year +1
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(6);
  await winAnyTrial();
  s = await S();
  check('spring: pruning pays in yield, the tray wakes, the appeal is filed', s.rows[0].yieldRating === 2 && s.tray.ready === true && s.world.flags.goatAppeal === 'filed', 'yield=' + s.rows[0].yieldRating + ' ready=' + s.tray.ready + ' appeal=' + s.world.flags.goatAppeal);
  const plantsBefore = s.plants.length;
  const stockBefore = s.nursery ? s.nursery.stock : 0;
  await page.evaluate(() => window.__hss.potUpLT());
  await dismissDialogue(6);
  s = await S();
  check('the pipeline runs forever: the nursery stock fills to twelve, no new names', s.plants.length === plantsBefore && s.nursery && s.nursery.stock === 12, 'plants=' + s.plants.length + ' stock=' + (s.nursery && s.nursery.stock) + ' was=' + stockBefore);
  // usability pass: the register rolls Down onto the next page (the
  // garden's named few, two pages' worth, stand in for the old census)
  await page.evaluate(() => {
    const sv = __hss.debugSave();
    for (let i = 0; i < 8; i++) sv.plants.push(freshPlant(allocName(sv.plants), { variety: 'IRIS', stage: 4, location: 'GARDEN', gardenState: 'NEW', sownDay: 1 }));
    __hss.setSave(sv);
  });
  await page.evaluate(() => { window.__hss.openRegister(); regLoc = 'GARDEN'; regView = 'list'; regSel = 0; regPage = 0; });
  await page.waitForTimeout(300);
  for (let i = 0; i < 6; i++) await tap('ArrowDown');
  await page.waitForTimeout(200);
  s = await S();
  check('register: Down rolls onto the next page', s.register.view === 'list' && s.register.page === 1 && s.register.sel === 0, JSON.stringify(s.register));
  await tap('x');
  await page.waitForTimeout(200);
  // usability pass: the journal also lives on the office desk in the barn
  await page.evaluate(() => window.__hss.gotoArea('barnIn'));
  await page.evaluate(() => window.__hss.warp(3, 7));
  await page.evaluate(() => { player.dir = 'down'; });
  await page.waitForTimeout(300);
  await tap('z');
  await page.waitForTimeout(300);
  s = await S();
  check('the office desk journal opens the register', s.mode === 'register', s.mode);
  await tap('x');
  await page.waitForTimeout(200);
  await page.evaluate(() => window.__hss.gotoArea('barnOut'));
  await page.waitForTimeout(300);
  // usability pass: the pause menu shows the compost + dirt counters
  await page.evaluate(() => { const sv = __hss.debugSave(); sv.compost = 7; sv.goodDirt = 2; __hss.setSave(sv); });
  await tap('p');
  await page.waitForTimeout(300);
  s = await S();
  check('pause menu opens with the counters aboard', s.mode === 'menu' && s.compost === 7, s.mode);
  await page.screenshot({ path: path.join(SHOTS, 'menu-counters.png') });
  await tap('x');
  await page.waitForTimeout(200);
  await page.evaluate(() => { const sv = __hss.debugSave(); if (sv.nursery) { sv.nursery.stage = 3; sv.nursery.stock = 12; } __hss.setSave(sv); });
  await page.evaluate(() => window.__hss.plantNurseryRow(8));
  await dismissDialogue(6);
  await page.evaluate(() => { const sv = __hss.debugSave(); if (sv.nursery) sv.nursery.stock = 12; __hss.setSave(sv); });
  await page.evaluate(() => window.__hss.plantNurseryRow(9));
  await dismissDialogue(6);
  s = await S();
  check('rows 8 and 9 take the nursery stock', s.rows[7].bushCount === 12 && s.rows[8].bushCount === 12, 'r8=' + s.rows[7].bushCount + ' r9=' + s.rows[8].bushCount);
  await page.evaluate(y => window.__hss.setDay(y * 56 + 15), ltYear); // summer, year +1
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(6);
  await winAnyTrial();
  await page.evaluate(() => { const sv = __hss.debugSave(); sv.world.proj = 0; __hss.setSave(sv); });
  await page.evaluate(() => window.__hss.harvestRow(3));
  await dismissDialogue(8);
  s = await S();
  check('the year loop turns: a second-year harvest', (s.wine.poundsByYear[ltYear + 1] || 0) > 0, 'lbs=' + (s.wine.poundsByYear[ltYear + 1] || 0));
  await page.evaluate(y => window.__hss.setDay((y + 1) * 56 + 1), ltYear); // spring, year +2
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(6);
  await winAnyTrial();
  await page.evaluate(y => window.__hss.setDay((y + 2) * 56 + 1), ltYear); // spring, year +3
  await page.evaluate(() => window.__hss.waterEverything());
  await page.evaluate(() => window.__hss.advanceDay());
  await dismissDialogue(6);
  await winAnyTrial();
  s = await S();
  check('the goats come home by appeal, in the fullness of forms', s.world.flags.goats === true, 'appeal=' + s.world.flags.goatAppeal);

  // EVERY INTERIOR HAS A WAY OUT (regression: the barn soft-lock,
  // Nov 26, 2026 — the barn's exit tile was a SOLID 'x' stairs tile
  // whose facing dialogue was flavour-only, so the barn interior had
  // no exit at all; Daniel found it free-roaming, and a save made
  // inside the barn was trapped with him). Each interior is entered
  // and EXITED through its real door machinery here; the town house's
  // door is covered by the deliberate-door checks in chapter 2.
  // Movement is real held keys: a 120ms hold STARTS one step, and a
  // started step commits and completes on its own (the engine does
  // not abandon a step mid-tile), so 120ms + settle = exactly one tile.
  const holdKey = async (key, ms) => { await page.keyboard.down(key); await page.waitForTimeout(ms); await page.keyboard.up(key); await page.waitForTimeout(120); };
  const stepOnto = async (x, y) => {
    const st = await S(); const dx = x - st.player.x, dy = y - st.player.y;
    await holdKey(dx === 1 ? 'ArrowRight' : dx === -1 ? 'ArrowLeft' : dy === 1 ? 'ArrowDown' : 'ArrowUp', 120);
  };
  // the barn, stairs built: facing the stairs from the landing exits
  await page.evaluate(() => window.__hss.gotoArea('barnIn', 14, 6));
  await holdKey('ArrowUp', 30); // a breath of a press: turns him to the stairs
  s = await S();
  check('barn exit (facing): Frank turns to the stairs from the landing', s.world.area === 'barnIn' && s.player.dir === 'up', JSON.stringify(s.player));
  await tap('z'); await page.waitForTimeout(300);
  s = await S();
  check("barn exit (facing): A on the stairs climbs down to Oma's", s.world.area === 'oma' && s.player.x === 5 && s.player.y === 5, 'area=' + s.world.area + ' pos=' + s.player.x + ',' + s.player.y);
  // Oma's, both ways: the stairs back up, and the door out
  await stepOnto(5, 6);
  s = await S();
  check('downstairs: stepping on the stairs tile does not climb by itself', s.world.area === 'oma' && s.player.x === 5 && s.player.y === 6, 'area=' + s.world.area + ' pos=' + s.player.x + ',' + s.player.y);
  await tap('z'); await page.waitForTimeout(300);
  s = await S();
  check('downstairs exit: A on the stairs climbs back to the barn', s.world.area === 'barnIn' && s.player.x === 14 && s.player.y === 6, 'area=' + s.world.area + ' pos=' + s.player.x + ',' + s.player.y);
  await page.evaluate(() => window.__hss.gotoArea('oma', 6, 6));
  await stepOnto(6, 7);
  await tap('z'); await page.waitForTimeout(300);
  s = await S();
  check('downstairs exit: A on the door steps out to the farm', s.world.area === 'barnOut' && s.player.x === 18 && s.player.y === 5, 'area=' + s.world.area + ' pos=' + s.player.x + ',' + s.player.y);
  // the barn before the stairs: the same tile leads out to the farm,
  // and a save trapped inside is freed by the fix (same area, same tile)
  {
    const base = await page.evaluate(() => window.__hss.debugSave());
    const sv = JSON.parse(JSON.stringify(base)); sv.world.flags.stairsBuilt = false;
    await page.evaluate(s2 => window.__hss.setSave(s2), sv);
    await page.evaluate(() => window.__hss.gotoArea('barnIn', 14, 6));
    await stepOnto(14, 5);
    s = await S();
    check('barn: stepping on the stairs tile does not leave by itself', s.world.area === 'barnIn' && s.player.x === 14 && s.player.y === 5, 'area=' + s.world.area + ' pos=' + s.player.x + ',' + s.player.y);
    await tap('z'); await page.waitForTimeout(300);
    s = await S();
    check('barn exit (no stairs yet): A on the stairs tile steps out to the farm', s.world.area === 'barnOut' && s.player.x === 13 && s.player.y === 5, 'area=' + s.world.area + ' pos=' + s.player.x + ',' + s.player.y);
    await page.evaluate(s2 => window.__hss.setSave(s2), base);
  }
  // the greenhouse: in through the farm door (a step-on road), out by A
  await page.evaluate(() => window.__hss.gotoArea('barnOut', 20, 12));
  await stepOnto(20, 11);
  s = await S();
  check('greenhouse: the farm door tile carries Frank in', s.world.area === 'green' && s.player.x === 6 && s.player.y === 7, 'area=' + s.world.area + ' pos=' + s.player.x + ',' + s.player.y);
  await stepOnto(6, 8);
  s = await S();
  check('greenhouse: stepping on the door tile does not leave by itself', s.world.area === 'green' && s.player.x === 6 && s.player.y === 8, 'area=' + s.world.area + ' pos=' + s.player.x + ',' + s.player.y);
  await tap('z'); await page.waitForTimeout(300);
  s = await S();
  check('greenhouse exit: A on the door steps back out to the farm', s.world.area === 'barnOut', 'area=' + s.world.area);

  // THE BARN, ON FOOT (regression: the ch5 soft-lock, Nov 27, 2026 —
  // Daniel walked into the barn and could not get out, while the audit
  // above was green. Two blind spots conspired: the checks above run in
  // a late-game save, where the ch5 stair-build exemption is inactive,
  // and the suite's own ch5 passage teleports in and advances the day
  // by hook from inside. In ch5 step 0 the build claimed EVERY A press
  // on the stairs — the barn's only exit — while the build finishes at
  // a dawn reachable only by resting outside: a permanent trap. So:
  // enter through the barn door dialogue and leave on foot, in the
  // states a player actually passes through. No teleports inside.)
  const baseBarn = await page.evaluate(() => window.__hss.debugSave());
  // A turn tap can start a committed step, and an A press that lands
  // while Frank is still moving is eaten — so every A press below is
  // preceded by a settle (three equal still reads span a full step),
  // and facing is established by real steps, never by timed taps.
  const settle = async () => {
    let prev = await S(), eq = 0;
    for (let i = 0; i < 40 && eq < 2; i++) {
      await page.waitForTimeout(100);
      const cur = await S();
      if (cur.mode === 'overworld' && cur.player.x === prev.player.x && cur.player.y === prev.player.y) eq++; else eq = 0;
      prev = cur;
    }
    return prev;
  };
  const walkTo = async (x, y) => {
    for (let i = 0; i < 24; i++) {
      const st = await S();
      if (st.player.x === x && st.player.y === y) { await settle(); return true; }
      if (st.mode !== 'overworld') return false;
      const dx = x - st.player.x, dy = y - st.player.y;
      await holdKey(Math.abs(dx) >= Math.abs(dy) && dx ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dy > 0 ? 'ArrowDown' : 'ArrowUp'), 120);
    }
    const st = await S(); return st.player.x === x && st.player.y === y;
  };
  const faceUpAt = async (x, y) => { await walkTo(x, y + 1); await walkTo(x, y); }; // last step is upward: dir is 'up', guaranteed
  const barnScenario = async (mut) => {
    const sv = JSON.parse(JSON.stringify(baseBarn));
    mut(sv);
    sv.world.area = 'barnOut'; sv.player.x = 13; sv.player.y = 6;
    await page.evaluate(s2 => window.__hss.setSave(s2), sv);
    await page.evaluate(() => window.__hss.gotoArea('barnOut', 13, 6));
    await page.waitForTimeout(150);
    await dismissDialogue(10);
  };
  const enterBarnOnFoot = async () => {
    await faceUpAt(13, 5); // stand before the barn door, facing it
    await tap('z'); await page.waitForTimeout(250); // the door dialogue (a list: REST / GO INSIDE / NOT YET)
    for (let i = 0; i < 30; i++) { const d = await page.evaluate(() => window.__hss.dlgState()); if (!d || (d.idx === d.lines - 1 && d.chars >= d.total)) break; await tap('z'); await page.waitForTimeout(110); }
    await tap('ArrowDown'); await page.waitForTimeout(150); // the cursor to GO INSIDE
    await tap('z'); await page.waitForTimeout(300); // A: GO INSIDE
    await settle();
    return (await S()).world.area === 'barnIn';
  };
  // ch4, before the stairs: in through the door, out by facing the stairs
  await barnScenario(sv => { sv.world.ch = 4; sv.world.step = 0; sv.world.flags.stairsBuilt = false; });
  check('barn on foot (ch4): the door dialogue lets Frank in', await enterBarnOnFoot());
  await faceUpAt(14, 6); // the landing, facing the stairs
  await tap('z'); await page.waitForTimeout(300); await settle();
  s = await S();
  check('barn on foot (ch4): facing the stairs, A steps out to the farm', s.world.area === 'barnOut' && s.player.x === 13 && s.player.y === 5, 'area=' + s.world.area + ' pos=' + s.player.x + ',' + s.player.y);
  // ch5 step 0, project not started: facing the stairs is the work site,
  // and the standing press on the stairs is still the way out
  await barnScenario(sv => { sv.world.ch = 5; sv.world.step = 0; sv.world.flags.stairsBuilt = false; delete sv.world.flags.stairsDay; });
  check('barn on foot (ch5 build): the door dialogue lets Frank in', await enterBarnOnFoot());
  await faceUpAt(14, 6);
  await tap('z'); await page.waitForTimeout(300);
  s = await S();
  check('barn on foot (ch5 build): facing the stairs opens the stair project', s.mode === 'dialogue' && s.world.flags.stairsDay == null, 'mode=' + s.mode + ' stairsDay=' + s.world.flags.stairsDay);
  await tap('z'); await page.waitForTimeout(150); // complete the line
  await tap('x'); await page.waitForTimeout(300); // B: NOT YET
  await settle();
  s = await S();
  check('barn on foot (ch5 build): NOT YET leaves the project unstarted', s.mode === 'overworld' && s.world.area === 'barnIn' && s.world.flags.stairsDay == null, 'mode=' + s.mode + ' stairsDay=' + s.world.flags.stairsDay);
  await walkTo(14, 5); // stand on the stairs themselves
  await tap('z'); await page.waitForTimeout(300); await settle();
  s = await S();
  check('barn on foot (ch5 build): standing on the stairs, A still steps out', s.world.area === 'barnOut' && s.player.x === 13 && s.player.y === 5, 'area=' + s.world.area + ' pos=' + s.player.x + ',' + s.player.y);
  // ch5 step 0, the whole player path: build, out, rest, back in, down
  await barnScenario(sv => { sv.world.ch = 5; sv.world.step = 0; sv.world.flags.stairsBuilt = false; delete sv.world.flags.stairsDay; });
  check('barn on foot (ch5 build): the door dialogue lets Frank in (build run)', await enterBarnOnFoot());
  await faceUpAt(14, 6);
  await tap('z'); await page.waitForTimeout(300); // the stair project
  await tap('z'); await page.waitForTimeout(150); // complete the line
  await tap('z'); await page.waitForTimeout(300); // A: BUILD THE STAIRS
  await dismissDialogue(10);
  s = await S();
  check('barn on foot (ch5 build): the project starts from the landing', s.world.flags.stairsDay != null && s.world.area === 'barnIn', 'stairsDay=' + s.world.flags.stairsDay + ' area=' + s.world.area);
  await walkTo(14, 5);
  await tap('z'); await page.waitForTimeout(300); await settle();
  s = await S();
  check('barn on foot (ch5 build): half-built stairs still let Frank out', s.world.area === 'barnOut', 'area=' + s.world.area);
  await faceUpAt(13, 5); // before the barn door, facing it, from outside
  await tap('z'); await page.waitForTimeout(250); // the door dialogue
  await tap('z'); await page.waitForTimeout(150); // complete the line
  await tap('z'); await page.waitForTimeout(1200); // A: REST — the night passes
  await dismissDialogue(20);
  await settle();
  s = await S();
  check('barn on foot (ch5 build): a night outside finishes the stairs', s.world.flags.stairsBuilt === true && s.world.step === 1, 'built=' + s.world.flags.stairsBuilt + ' step=' + s.world.step);
  check('barn on foot (ch5 built): the door dialogue lets Frank back in', await enterBarnOnFoot());
  await faceUpAt(14, 6);
  await tap('z'); await page.waitForTimeout(300); await settle();
  s = await S();
  check("barn on foot (ch5 built): the stairs climb down to Oma's", s.world.area === 'oma' && s.player.x === 5 && s.player.y === 5, 'area=' + s.world.area + ' pos=' + s.player.x + ',' + s.player.y);
  await walkTo(6, 6);
  await walkTo(6, 7); // the downstairs door tile
  await tap('z'); await page.waitForTimeout(300); await settle();
  s = await S();
  check('barn on foot (ch5 built): the downstairs door steps out to the farm', s.world.area === 'barnOut' && s.player.x === 18 && s.player.y === 5, 'area=' + s.world.area + ' pos=' + s.player.x + ',' + s.player.y);
  // the Long Tending: the same round trip, years on
  await barnScenario(sv => { sv.world.ch = 11; sv.world.step = 0; sv.world.flags.stairsBuilt = true; });
  check('barn on foot (long tending): the door dialogue lets Frank in', await enterBarnOnFoot());
  await faceUpAt(14, 6);
  await tap('z'); await page.waitForTimeout(300); await settle();
  s = await S();
  check("barn on foot (long tending): the stairs climb down to Oma's", s.world.area === 'oma', 'area=' + s.world.area);
  await walkTo(6, 6);
  await walkTo(6, 7);
  await tap('z'); await page.waitForTimeout(300); await settle();
  s = await S();
  check('barn on foot (long tending): the downstairs door steps out to the farm', s.world.area === 'barnOut', 'area=' + s.world.area);
  await page.evaluate(s2 => window.__hss.setSave(s2), baseBarn);

  // A save written in the oldest formats RESTS now (journey spec §7):
  // the title shows its note and offers no CONTINUE — the Gathering
  // begins a new story. The internal migration still serves the test
  // hooks (setSave), where the pot checks below now live.
  const OLD_V1 = { v: 1, day: 3, seedsLeft: 0, tea: 2, teaBrewedDay: 0,
    pots: [2, ...[0, 1, 2, 3, 4].map(() => ({ stage: 2, waterDays: 1, watered: false, vigor: 22 }))],
    dex: { blueberry: ['SEED', 'SPROUT'] }, deerBeaten: false, deerPresent: true,
    chapterDone: false, tutorial: 3, player: { x: 11, y: 8, dir: 'down' }, constanceLine: 1 };
  await page.evaluate(o => localStorage.setItem('hss-save-v1', JSON.stringify(o)), OLD_V1);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__hss, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  const oldGate = await page.evaluate(() => ({ labels: window.__hss.titleLabels(), note: window.__hss.oldSaveNote() }));
  check('old-format save rests: no CONTINUE, the note shows', !oldGate.labels.includes('CONTINUE') && oldGate.note === true, JSON.stringify(oldGate));
  // a fresh journey starts cleanly over the rested save
  await tap('Enter'); // NEW GAME
  await page.waitForTimeout(250);
  s = await S();
  check('old save: NEW GAME still asks before overwriting', s.mode === 'title', s.mode);
  await tap('Enter'); // confirm -> character select
  await page.waitForTimeout(250);
  s = await S();
  check('old save: confirm opens character select', s.mode === 'charselect', s.mode);
  await tap('Enter'); // FRANK leads
  await page.waitForTimeout(300);
  await dismissDialogue(10);
  const jOld = await page.evaluate(() => window.__hss.journeyState());
  const storedV = await page.evaluate(() => JSON.parse(localStorage.getItem('hss-save-v1')).v);
  check('old save: the journey starts clean at v4', !!jOld && jOld.lead === 'frank' && jOld.stillOut === 12 && storedV === 4, JSON.stringify(jOld) + ' storedV=' + storedV);
  // the migration itself, through the hooks as before
  await page.evaluate(o => window.__hss.setSave(o), OLD_V1);
  await page.waitForTimeout(300);
  s = await S();
  check('old-format save migrates through the hooks', s.mode === 'overworld' && s.day === 3 && s.pots.every(p => p.stage === 2), 'mode=' + s.mode + ' day=' + s.day);
  check('bare-int pot migrated to a named plant', s.pots[0].name === 'ADMIRAL' && s.pots[0].location === 'BENCH', JSON.stringify(s.pots[0]));
  check('waterDays-era pot migrated with name + days', s.pots[1].name === 'CAPTAIN' && s.pots[1].wateredDays === 1, JSON.stringify(s.pots[1]));

  // THE TASTING, EVERY VERDICT (regression): Constance is a seated guest
  // and speaks in EVERY verdict branch — the QA campaign's wine-tart run
  // found her silent in the TART and SWEET AS CANDY branches (narrated
  // about, never given a line) while the pastor spoke. Runs here, on a
  // throwaway re-seated save, because tasting() completes chapter 10 as
  // a side effect and nothing after this block needs the save.
  {
    const base = await page.evaluate(() => window.__hss.debugSave());
    for (const v of ['TART', 'SWEET', 'SWEET AS CANDY', 'HONEST']) {
      const sv = JSON.parse(JSON.stringify(base));
      sv.world.ch = 10; sv.world.step = 5; sv.world.area = 'barnIn';
      sv.wine.batches = [{ n: 1, verdict: 'TART' }, { n: 2, verdict: v }];
      await page.evaluate(s2 => window.__hss.setSave(s2), sv);
      await page.evaluate(() => window.__hss.tasting());
      const ls = await page.evaluate(() => window.__hss.dlgLines());
      check('tasting at ' + v + ': the pastor and Constance both speak, Oma does not', ls.some(l => l.name === 'PASTOR') && ls.some(l => l.name === 'CONSTANCE') && !ls.some(l => l.name === 'OMA'), 'lines=' + ls.map(l => l.name || '—').join(','));
      await dismissDialogue(20);
    }
  }

  // THE REVISION (Nov 27, 2026): the two-tier model — the row floor and
  // its written line, garden deaths as register lines, the Barber by
  // count, event Favorites named at their beats with no menu, the cap
  // binding, and the v2→v3 migration (revision-spec Parts A + C).
  {
    const base = await page.evaluate(() => window.__hss.debugSave());
    const put = async (fn) => {
      await page.evaluate(src => { const f = eval('(' + src + ')'); const sv = __hss.debugSave(); f(sv); __hss.setSave(sv); }, fn.toString());
    };

    // the row floor: a failing row pays a bush, writes the line, and
    // never pays its last one
    await put(sv => {
      sv.world.ch = 8; sv.world.step = 6; sv.world.area = 'field';
      const r = sv.cropRows[3]; r.bushCount = 2; r.rowHealth = 3; r.warnedDay = sv.day; r.stage = 4; r.plantedDay = 10; r.watered = false; r.history = [];
    });
    await page.evaluate(() => window.__hss.advanceDay());
    await dismissDialogue(10);
    s = await S();
    check('row loss: a failing row pays a bush, and writes it in its own page', s.rows[3].bushCount === 1 && s.rows[3].history.some(h => h.includes('LOST A BUSH')), 'bushes=' + s.rows[3].bushCount + ' hist=' + JSON.stringify(s.rows[3].history));
    await put(sv => { const r = sv.cropRows[3]; r.rowHealth = 3; r.warnedDay = sv.day; r.watered = false; });
    await page.evaluate(() => window.__hss.advanceDay());
    await dismissDialogue(10);
    s = await S();
    check('the row floor: the last bush never goes', s.rows[3].bushCount === 1, 'bushes=' + s.rows[3].bushCount);

    // a garden death is a register line, never a back-page memorial
    const memorialsBefore2 = (await S()).plants.filter(p => p.memorial).length;
    const irisName = await page.evaluate(() => {
      const sv = __hss.debugSave();
      sv.world.ch = 5; sv.world.step = 9; sv.world.area = 'house';
      const iris = freshPlant('GARDENTEST', { variety: 'IRIS', stage: 4, location: 'GARDEN', gardenState: 'NEW', sownDay: 1 });
      iris.health = 3; iris.warnedDay = sv.day; iris.watered = false;
      sv.plants.push(iris);
      __hss.setSave(sv);
      return iris.name;
    });
    await page.evaluate(() => window.__hss.advanceDay());
    await dismissDialogue(10);
    s = await S();
    const deadIris = s.plants.find(p => p.name === irisName);
    check('garden death: a register line only — gone, unmemorialed, still on the garden page', !!deadIris && deadIris.gone === true && !deadIris.memorial && s.plants.filter(p => p.memorial).length === memorialsBefore2, 'iris=' + JSON.stringify(deadIris && { gone: deadIris.gone, memorial: deadIris.memorial }));

    // the Barber takes nursery stock by count; no plant record changes
    const plantCountBefore = (await S()).plants.length;
    await put(sv => {
      sv.world.ch = 7; sv.world.step = 0; sv.world.area = 'field'; sv.world.flags.watch = null;
      sv.nursery = { stock: 5, stage: 2, wateredDays: 0, watered: false, health: 0, dryDays: 0, warnedDay: -99, chill: 0, wintered: false, fruitSetOk: false, history: [], gone: false };
    });
    await page.evaluate(() => window.__hss.advanceDay());
    await dismissDialogue(10);
    s = await S();
    check('the Barber costs stock by count: five becomes four, no name is touched', s.world.step === 1 && s.nursery && s.nursery.stock === 4 && s.nursery.history.some(h => h.includes('SHORN')) && s.plants.length === plantCountBefore, 'stock=' + (s.nursery && s.nursery.stock) + ' plants=' + s.plants.length);

    // an event Favorite is named at its beat, with no menu: the
    // first-to-fruit at the chapter 10 harvest
    await put(sv => {
      sv.world.ch = 10; sv.world.step = 2; sv.world.area = 'field'; sv.world.flags.firstFruitNamed = false;
      const r = sv.cropRows[4]; r.bushCount = 3; r.stage = 6; r.fruitSet = 80; r.yieldRating = 1; r.plantedDay = 10;
    });
    await page.evaluate(() => window.__hss.harvestRow(5));
    await dismissDialogue(12);
    s = await S();
    check('first-to-fruit: a plant is named at the harvest, no menu asked — and the circle of one is untouched', s.plants.some(p => !p.fav && p.row === 5) && s.rows[4].bushCount === 2 && !!s.world.flags.firstFruitNamed && s.plants.filter(p => p.fav).length <= 1, 'fav5=' + s.plants.filter(p => p.row === 5).map(p => p.name).join(','));

    // ONE FAVORITE (Nov 27, 2026): a save still carrying the old wide
    // circle is demoted at load — HOPE keeps the flag; the rest keep
    // their names, and the register writes the change on their cards
    await page.evaluate(() => {
      const sv = __hss.debugSave();
      sv.plants.forEach(p => { if (p.firstSix || p.giftName) p.fav = true; });
      const extra = freshPlant('CAPTEST', { variety: 'IRIS', stage: 4, location: 'GARDEN', gardenState: 'NEW', sownDay: 1 });
      extra.fav = true; sv.plants.push(extra);
      __hss.setSave(sv);
    });
    s = await S();
    const favsAfterDemotion = s.plants.filter(p => p.fav);
    check('one Favorite: a wide-circle save loads with HOPE alone flagged', favsAfterDemotion.length === 1 && favsAfterDemotion[0].name === 'HOPE', 'favs=' + favsAfterDemotion.map(p => p.name).join(','));
    check('one Favorite: the demoted keep their names, and the register writes the change on their cards', s.plants.filter(p => p.firstSix && p.name !== 'HOPE').every(p => p.history.some(h => h.includes('ONE FAVORITE CLOSE'))) && s.plants.some(p => p.name === 'CAPTEST' && !p.fav), '');
    // and a named beat appoints no one: first-to-fruit in row 6 names a
    // plant at the harvest, and the flag does not move
    await put(sv => {
      sv.world.ch = 10; sv.world.step = 2; sv.world.area = 'field'; sv.world.flags.firstFruitNamed = false;
      const r = sv.cropRows[5]; r.bushCount = 3; r.stage = 6; r.fruitSet = 80; r.yieldRating = 1; r.plantedDay = 10;
    });
    await page.evaluate(() => window.__hss.harvestRow(6));
    await dismissDialogue(12);
    s = await S();
    check('one Favorite: the beat names a plant in row 6, the flag stays with HOPE', s.plants.some(p => p.row === 6 && !p.fav) && s.plants.filter(p => p.fav).length === 1 && s.plants.find(p => p.fav).name === 'HOPE' && s.rows[5].bushCount === 2, 'row6=' + s.plants.filter(p => p.row === 6).map(p => p.name).join(','));

    // the migration: a v2 save carrying more named plants than the cap —
    // every name accounted for, the memorial verbatim, totals unchanged
    const wineBefore = JSON.stringify(base.wine.poundsByYear);
    const mkP = (name, extra) => Object.assign({ name, variety: 'ECHO', stage: 6, location: 'ROW 1', row: 1, health: 0, wateredDays: 9, watered: true, chill: 12, wintered: true, fruitSetOk: true, history: [], harvestByYear: { 3: 5 }, plantedDay: 100, sownDay: 90, firstSix: false, giftName: false, memorial: false }, extra || {});
    const v2 = JSON.parse(JSON.stringify(base));
    v2.v = 2; delete v2.company; delete v2.nursery;
    const r1names = ['MIG ALPHA', 'MIG BRAVO', 'MIG CHARLIE', 'MIG DELTA', 'MIG ECHO2', 'MIG FOXTROT', 'MIG GOLF', 'MIG HOTEL'];
    const r3names = ['MIG INDIA', 'MIG JULIET', 'MIG KILO', 'MIG LIMA'];
    r1names.forEach(n => v2.plants.push(mkP(n)));
    r3names.forEach(n => v2.plants.push(mkP(n, { row: 3, location: 'ROW 3' })));
    v2.plants.push(mkP('MIG GARDEN ONE', { location: 'GARDEN', row: null, gardenState: 'NEW', harvestByYear: {} }));
    v2.plants.push(mkP('MIG MEMORIAL', { location: 'FIELD', row: 2, memorial: true, diedDay: 50, cause: 'THE LONG DRY', harvestByYear: {} }));
    // the backup still happens on sight of a stored v2 save…
    await page.evaluate(v => localStorage.setItem('hss-save-v1', JSON.stringify(v)), v2);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__hss, null, { timeout: 8000 });
    await page.waitForTimeout(300);
    // …and the migration itself now runs through the hooks (the player
    // path rests old saves instead of loading them — spec §7)
    await page.evaluate(v => window.__hss.setSave(v), v2);
    await page.waitForTimeout(400);
    s = await S();
    const favsM = s.plants.filter(p => p.fav);
    const sixNames = base.plants.filter(p => p.firstSix).map(p => p.name);
    // Decision 6, under the circle of one: the fold is unchanged — Row
    // 1's named stand as individuals, the overflow folds to the roll —
    // and then the one-Favorite enforcement keeps HOPE alone flagged
    check('migration: the save is v4, and of all the named only HOPE keeps the flag', s.saveVersion === 4 && favsM.length === 1 && favsM[0].name === 'HOPE' && sixNames.length === 6 && sixNames.every(n => s.plants.some(p => p.name === n)) && r1names.slice(0, 6).every(n => s.plants.some(p => p.name === n)), 'v=' + s.saveVersion + ' favs=' + favsM.map(p => p.name).join(','));
    check('migration: Row 1 overflow folds into the founding roll, every name kept', r1names.slice(6).every(n => (s.rows[0].foundingRoll || []).includes(n)) && (s.rows[0].foundingRoll || []).length === 2 && r3names.every(n => (s.rows[2].foundingRoll || []).includes(n)), 'roll1=' + JSON.stringify(s.rows[0].foundingRoll));
    check('migration: folded harvests land in the row pages, wine totals untouched', (s.rows[0].poundsByYear[3] || 0) === (base.cropRows[0].poundsByYear[3] || 0) + 10 && (s.rows[2].poundsByYear[3] || 0) === (base.cropRows[2].poundsByYear[3] || 0) + 20 && JSON.stringify(s.wine.poundsByYear) === wineBefore, 'r1lbs=' + (s.rows[0].poundsByYear[3] || 0));
    check('migration: the memorial survives verbatim, the garden plant keeps its card', await page.evaluate(() => { const sv = __hss.debugSave(); const m = sv.plants.find(p => p.name === 'MIG MEMORIAL'); return !!m && m.memorial === true && m.cause === 'THE LONG DRY' && m.diedDay === 50; }) && s.plants.some(p => p.name === 'MIG GARDEN ONE' && p.location === 'GARDEN'), '');
    check('migration: the v2 original is backed up before it is rewritten', await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('hss-save-v1-v2backup')).v === 2; } catch (e) { return false; } }), '');
    await page.evaluate(b => window.__hss.setSave(b), base);
  }

  // DECISION 11-A + ONE FAVORITE (Nov 27, 2026): the Favorite dies (by
  // killPlant — the game's own death path, the one the dawn doctrine
  // and the trials call), her memorial page offers the replant, and
  // the successor is the new single Favorite: her place, her name gone
  // on — SECOND, then THIRD, without end. No stock, no planting.
  {
    const base11 = await page.evaluate(() => window.__hss.debugSave());
    const put11 = async (fn) => {
      await page.evaluate(src => { const f = eval('(' + src + ')'); const sv = __hss.debugSave(); f(sv); __hss.setSave(sv); }, fn.toString());
    };
    const openCardFor = async (name) => {
      await page.evaluate(n => {
        window.__hss.openRegister();
        regView = 'back';
        regSel = G.save.plants.filter(p => p.memorial).findIndex(p => p.name === n);
      }, name);
      await tap('z'); await page.waitForTimeout(250);
    };

    await put11(sv => {
      sv.world.ch = 11; sv.world.step = 0; sv.world.area = 'field';
      if (!sv.nursery) sv.nursery = { stock: 2, stage: 3, wateredDays: 0, watered: false, health: 0, dryDays: 0, history: [], warnedDay: null, chill: 0, wintered: false, fruitSetOk: false };
      else { sv.nursery.stock = 2; sv.nursery.stage = 3; }
    });
    const favHome = await page.evaluate(() => { const p = G.save.plants.find(q => q.name === 'HOPE'); killPlant(p, 'THE LONG DRY'); return { location: p.location, row: p.row, slot: p.slot }; });
    s = await S();
    const hopeDead = s.plants.find(p => p.name === 'HOPE');
    check('succession: the Favorite rests on a memorial page, her place kept', !!hopeDead && hopeDead.memorial === true && hopeDead.fav === true && !!hopeDead.home && hopeDead.home.location === favHome.location && hopeDead.home.row === favHome.row, '');

    // the offer, taken: one stock, her place, her name gone on
    await openCardFor('HOPE');
    s = await S();
    check('succession: the memorial card opens', s.register.view === 'card', s.register.view);
    await page.screenshot({ path: path.join(SHOTS, 'succession-card.png') });
    await tap('z'); // PLANT HOPE THE SECOND (card row 0)
    await page.waitForTimeout(250);
    s = await S();
    const second = s.plants.find(p => p.name === 'HOPE THE SECOND');
    check('succession: HOPE THE SECOND stands as the one Favorite, in HOPE\u2019s place', !!second && second.fav === true && second.memorial === false && s.plants.filter(p => p.fav && !p.memorial).length === 1 && second.location === favHome.location && second.row === favHome.row, second ? second.location + '/' + second.row : 'none');
    check('succession: one nursery stock paid, the lineage written on both cards', s.nursery.stock === 1 && s.plants.find(p => p.name === 'HOPE').history.some(h => h.includes('SUCCEEDED BY HOPE THE SECOND')) && !!second && second.history.some(h => h.includes('THE NAME GOES ON')), 'stock=' + (s.nursery && s.nursery.stock));
    check('succession: the succession is in the record', s.plants.find(p => p.name === 'HOPE').succName === 'HOPE THE SECOND', '');

    // the line runs on: THE SECOND rests, THE THIRD is offered
    await page.evaluate(() => { const p = G.save.plants.find(q => q.name === 'HOPE THE SECOND'); killPlant(p, 'THE LONG DRY'); });
    await openCardFor('HOPE THE SECOND');
    await tap('z');
    await page.waitForTimeout(250);
    s = await S();
    check('succession: THE THIRD follows THE SECOND, the flag moving down the line', s.plants.some(p => p.name === 'HOPE THE THIRD' && p.fav && !p.memorial) && s.nursery.stock === 0 && s.plants.find(p => p.name === 'HOPE THE SECOND').succName === 'HOPE THE THIRD', '');

    // no stock: the offer stands, and cannot be taken
    await page.evaluate(() => { const p = G.save.plants.find(q => q.name === 'HOPE THE THIRD'); killPlant(p, 'THE LONG DRY'); });
    await openCardFor('HOPE THE THIRD');
    await tap('z');
    await page.waitForTimeout(250);
    s = await S();
    check('succession: with an empty shelf the offer stands and nothing is planted', !s.plants.some(p => p.name === 'HOPE THE FOURTH') && s.register.view === 'card' && s.nursery.stock === 0, '');

    // an old save, innocent of the new fields, loads and answers
    await page.evaluate(() => {
      const sv = __hss.debugSave();
      sv.plants.forEach(p => { delete p.home; delete p.succName; delete p.succDay; delete p.ofLine; });
      __hss.setSave(sv);
      window.__hss.openRegister();
    });
    s = await S();
    check('succession: a save without the new fields loads whole, the fields defaulted', s.mode === 'register' && s.plants.some(p => p.name === 'HOPE THE THIRD' && p.memorial) && await page.evaluate(() => { const sv = __hss.debugSave(); const h = sv.plants.find(p => p.name === 'HOPE'); return !!h && h.succName === null && h.home === null; }), '');
    await tap('x'); await page.waitForTimeout(200);
    await page.evaluate(b => window.__hss.setSave(b), base11);
  }

  // THE BERRYDEX (Nov 27, 2026): a reference shelf in the back of the
  // register — 31 real varieties with their two marks (sold by
  // Bluegrass Blueberries; fit for zone 6A), the four kinds, a year of
  // care, and the sources. Nothing points at it: no prompt, no quest,
  // no HUD. The tests walk in the way a reader does — register, index,
  // the shelf — and read pages the way the game builds them.
  {
    const dexInfo = await page.evaluate(() => {
      const vs = TEXT.berrydex.varieties;
      return {
        n: vs.length,
        sold: vs.filter(v => v.bg === 'YES' || v.bg === 'LISTED').length,
        both: vs.filter(v => (v.bg === 'YES' || v.bg === 'LISTED') && v.z6 === 'YES').length,
        edge: vs.filter(v => v.z6 === 'EDGE').length,
        legacy: vs.findIndex(v => v.name === 'LEGACY'),
        misty: vs.findIndex(v => v.name === 'MISTY'),
        tifblue: vs.findIndex(v => v.name === 'TIFBLUE'),
      };
    });
    check('berrydex: 31 varieties — 24 sold by Bluegrass, 18 of those fit for 6A, 2 borderline', dexInfo.n === 31 && dexInfo.sold === 24 && dexInfo.both === 18 && dexInfo.edge === 2, JSON.stringify(dexInfo));

    await page.evaluate(() => { window.__hss.openRegister(); regView = 'index'; regSel = regIndexEntries().findIndex(e => e.kind === 'dex'); });
    await tap('z'); await page.waitForTimeout(250);
    s = await S();
    check('berrydex: the shelf opens from the register index', s.mode === 'register' && s.register.view === 'dex' && s.berrydex.view === 'menu', s.register.view + '/' + (s.berrydex && s.berrydex.view));
    await page.screenshot({ path: path.join(SHOTS, 'berrydex-menu.png') });

    await tap('z'); await page.waitForTimeout(250); // THE VARIETIES
    s = await S();
    check('berrydex: the variety index opens on page one', s.berrydex.view === 'list' && s.berrydex.page === 0 && s.berrydex.sel === 0, JSON.stringify(s.berrydex));
    await page.screenshot({ path: path.join(SHOTS, 'berrydex-list.png') });
    await tap('ArrowRight'); await page.waitForTimeout(200);
    s = await S();
    check('berrydex: Right turns the variety index to page two', s.berrydex.view === 'list' && s.berrydex.page === 1, JSON.stringify(s.berrydex));

    // LEGACY — Bluegrass-sold and true for 6A, its two chill figures printed
    await page.evaluate(i => { dexPage = Math.floor(i / 6); dexSel = i % 6; }, dexInfo.legacy);
    await tap('z'); await page.waitForTimeout(250);
    s = await S();
    const legacyLines = await page.evaluate(i => dexDetailLines(TEXT.berrydex.varieties[i]).map(l => (l.k === 'kv' ? l.a + ' ' + l.b : l.t)).join(' | '), dexInfo.legacy);
    check('berrydex: Legacy opens — sells at Bluegrass, YES for 6A, both chill figures on the page', s.berrydex.view === 'detail' && s.berrydex.variety === dexInfo.legacy && legacyLines.includes('SELLS IT') && legacyLines.includes('ZONE 6A: YES') && legacyLines.includes('700-900'), legacyLines.slice(0, 90));
    await page.screenshot({ path: path.join(SHOTS, 'berrydex-legacy.png') });
    await tap('ArrowDown'); await tap('ArrowDown'); await page.waitForTimeout(200);
    s = await S();
    check('berrydex: a variety page scrolls under the reader', s.berrydex.view === 'detail' && s.berrydex.scroll >= 2, 'scroll=' + s.berrydex.scroll);
    await tap('x'); await page.waitForTimeout(200);

    // MISTY — borderline for 6A, and the page says so in so many words
    await page.evaluate(i => { dexPage = Math.floor(i / 6); dexSel = i % 6; }, dexInfo.misty);
    await tap('z'); await page.waitForTimeout(250);
    s = await S();
    const mistyLines = await page.evaluate(i => dexDetailLines(TEXT.berrydex.varieties[i]).map(l => (l.k === 'kv' ? l.a + ' ' + l.b : l.t)).join(' | '), dexInfo.misty);
    check('berrydex: Misty opens — BORDERLINE for 6A, in so many words', s.berrydex.view === 'detail' && s.berrydex.variety === dexInfo.misty && mistyLines.includes('BORDERLINE'), mistyLines.slice(0, 90));
    await tap('x'); await page.waitForTimeout(200);

    // TIFBLUE — a rabbiteye: NO for 6A, and only in Bluegrass's guide
    await page.evaluate(i => { dexPage = Math.floor(i / 6); dexSel = i % 6; }, dexInfo.tifblue);
    await tap('z'); await page.waitForTimeout(250);
    s = await S();
    const tif = await page.evaluate(i => { const v = TEXT.berrydex.varieties[i]; return { chips: dexChips(v), lines: dexDetailLines(v).map(l => (l.k === 'kv' ? l.a + ' ' + l.b : l.t)).join(' | ') }; }, dexInfo.tifblue);
    check('berrydex: Tifblue opens — chips read BG? --, the page says NO for 6A and unverified for the shop', s.berrydex.view === 'detail' && s.berrydex.variety === dexInfo.tifblue && tif.chips === 'BG? --' && tif.lines.includes('ZONE 6A: NO') && tif.lines.includes('IN THEIR GUIDE') && tif.lines.includes('UNVERIFIED'), tif.chips);
    await page.screenshot({ path: path.join(SHOTS, 'berrydex-tifblue.png') });
    await tap('x'); await page.waitForTimeout(200); // back to the variety index
    await tap('x'); await page.waitForTimeout(200); // back to the shelf menu
    s = await S();
    check('berrydex: B walks back out to the shelf menu', s.berrydex.view === 'menu', s.berrydex.view);

    // A YEAR OF CARE — the care pages render, all six sections, and scroll
    await page.evaluate(() => { dexSel = dexMenuEntries().findIndex(e => e.text === 'care'); });
    await tap('z'); await page.waitForTimeout(250);
    s = await S();
    const careHeads = await page.evaluate(() => dexTextLines('care').filter(l => l.k === 'h').map(l => l.t).join(' | '));
    check('berrydex: a year of care opens — ground rules through the quiet work', s.berrydex.view === 'text' && s.berrydex.text === 'care' && careHeads.includes('THE GROUND RULES') && careHeads.includes('PRUNING SEASON') && careHeads.includes('QUIET WORK'), careHeads.slice(0, 90));
    await page.screenshot({ path: path.join(SHOTS, 'berrydex-care.png') });
    for (let i = 0; i < 6; i++) await tap('ArrowDown');
    await page.waitForTimeout(200);
    s = await S();
    check('berrydex: the care pages scroll', s.berrydex.view === 'text' && s.berrydex.scroll >= 6, 'scroll=' + s.berrydex.scroll);
    await tap('x'); await page.waitForTimeout(200);

    // THE FOUR KINDS opens too, and B leaves the shelf the way it came
    await page.evaluate(() => { dexSel = dexMenuEntries().findIndex(e => e.text === 'primer'); });
    await tap('z'); await page.waitForTimeout(250);
    s = await S();
    check('berrydex: the four kinds open', s.berrydex.view === 'text' && s.berrydex.text === 'primer', s.berrydex.text);
    await tap('x'); await page.waitForTimeout(200);
    await tap('x'); await page.waitForTimeout(200);
    s = await S();
    check('berrydex: B from the shelf returns to the register index', s.register.view === 'index', s.register.view);
    await tap('x'); await page.waitForTimeout(200);
    s = await S();
    check('berrydex: the register closes back to the plant list', s.register.view === 'list', s.register.view);
    await tap('x'); await page.waitForTimeout(200);
    s = await S();
    check('berrydex: register B returns to overworld', s.mode === 'overworld', s.mode);
  }

  // FULLSCREEN FILL (Daniel, Nov 26, 2026): the stage fills the available
  // browser area — always the EXACT fit at the unchanged 160:144 aspect,
  // so the stage touches the limiting edge of the window at every size.
  const layoutAt = async (w, h) => {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(350);
    return page.evaluate(() => {
      const scr = document.getElementById('screen').getBoundingClientRect();
      const con = document.getElementById('console').getBoundingClientRect();
      const dck = document.getElementById('deck').getBoundingClientRect();
      const lnk = document.getElementById('audibleBtn').getBoundingClientRect();
      return {
        sw: scr.width, sh: scr.height, conR: con.right, conB: con.bottom,
        deckHidden: document.getElementById('deck').hidden, deckB: dck.bottom, deckH: document.getElementById('deck').offsetHeight,
        linkIn: lnk.left >= scr.left - 1 && lnk.right <= scr.right + 1 && lnk.top >= scr.top - 1 && lnk.bottom <= scr.bottom + 1,
        scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
        iw: window.innerWidth, ih: window.innerHeight,
      };
    });
  };
  const exactFit = L => {
    const availW = L.iw - 8, availH = L.ih - (L.deckHidden ? 0 : L.deckH) - 8; // 8: the console's borders
    return L.sw <= availW + 1.5 && L.sh <= availH + 1.5 &&
      (Math.abs(L.sw - availW) <= 1.5 || Math.abs(L.sh - availH) <= 1.5) &&
      Math.abs(L.sw / L.sh - 160 / 144) < 0.01;
  };
  await page.evaluate(() => localStorage.setItem('hss-settings-v1', JSON.stringify({ stick: 'auto', music: true })));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__hss, null, { timeout: 8000 });
  await page.waitForTimeout(400);
  let L = await layoutAt(1920, 1080);
  check('fullscreen: 1920x1080 — exact fit, stage touches the limiting edge', exactFit(L) && L.scrollW <= L.iw && L.scrollH <= L.ih, JSON.stringify(L));
  L = await layoutAt(1366, 768);
  check('fullscreen: 1366x768 — exact fit, stage touches the limiting edge', exactFit(L) && L.scrollW <= L.iw && L.scrollH <= L.ih, JSON.stringify(L));
  await page.evaluate(() => localStorage.setItem('hss-settings-v1', JSON.stringify({ stick: 'always', music: true })));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__hss, null, { timeout: 8000 });
  await page.waitForTimeout(400);
  L = await layoutAt(390, 844);
  check('fullscreen: phone 390x844 — exact fit, deck and links fully usable, no scrollbars', exactFit(L) && L.deckHidden === false && L.deckB <= L.ih && L.linkIn && L.scrollW <= L.iw && L.scrollH <= L.ih + 1 && L.conR <= L.iw, JSON.stringify(L));
  L = await layoutAt(360, 740);
  check('fullscreen: 360px wide — exact fit, nothing clipped, no scrollbars', exactFit(L) && L.conR <= L.iw && L.deckB <= L.ih && L.linkIn && L.scrollW <= L.iw, JSON.stringify(L));
  await page.setViewportSize({ width: 880, height: 800 });

  // PORTRAIT (Daniel's Android phone, Nov 26, 2026; reshaped Nov 27,
  // 2026): the console takes the full width and rides at the foot of
  // the device — screen at its 10:9 aspect directly above a deck that
  // HUGS its controls. The first reshaping let the deck flex into a
  // slab hundreds of pixels tall; the same screenshot showed the
  // title menu's fourth row (CONTROLS, present when a save exists)
  // hidden behind the book plaques at the screen's foot. These checks
  // run WITH a seeded save, so the four-row menu is the one measured:
  // the plaques' top edge must clear the menu's last row (canvas
  // y=130 of 144, a fraction of 0.903) at every size, tall phones and
  // chrome-shortened viewports included.
  const phoneMeasure = () => {
    const R = id => { const r = document.getElementById(id).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
    const scr = R('screen'), lnk = R('titleLinks');
    // the OPEN title menu, row by row: CHAPTERS (canvas y 117-123 of
    // 144) and CONTROLS (y 124-130) are the rows Daniel's phone lost.
    // Count their text pixels in the canvas backing store (320x288) —
    // proof the rows are drawn — and let the geometry below prove
    // they sit inside the visible screen, clear of the plaques.
    const g = document.getElementById('game').getContext('2d');
    const bandPx = (y0, y1) => {
      const img = g.getImageData(90, y0 * 2, 140, (y1 - y0) * 2).data;
      let n = 0;
      for (let i = 0; i < img.length; i += 4) {
        const r = img[i], gg = img[i + 1], b = img[i + 2];
        if (Math.abs(r - 159) < 26 && Math.abs(gg - 199) < 26 && Math.abs(b - 159) < 26) n++; // menu green #9fc79f
      }
      return n;
    };
    return { iw: window.innerWidth, ih: window.innerHeight, console: R('console'), screen: scr, deck: R('deck'), stick: R('stickBase'), btnA: R('btnA'), btnMenu: R('btnMenu'), deckHidden: document.getElementById('deck').hidden, pad: window.__hss.state().padVisible, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, linksTopFrac: (lnk.top - scr.top) / (scr.bottom - scr.top), linksIn: lnk.left >= scr.left - 1 && lnk.right <= scr.right + 1 && lnk.bottom <= scr.bottom + 1, menuChaptersPx: bandPx(116, 123), menuControlsPx: bandPx(123, 130) };
  };
  const phoneAt = async (w, h) => {
    const c2 = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36' });
    const p2 = await c2.newPage();
    await p2.goto('http://127.0.0.1:8907/index.html', { waitUntil: 'load' });
    await p2.waitForFunction(() => window.__hss, null, { timeout: 8000 });
    await p2.evaluate(() => { const sv = __hss.debugSave(); __hss.setSave(sv); }); // a save exists: CONTINUE joins the menu
    await p2.reload({ waitUntil: 'load' });
    await p2.waitForFunction(() => window.__hss, null, { timeout: 8000 });
    await p2.waitForTimeout(500);
    const m = await p2.evaluate(phoneMeasure);
    await c2.close();
    return m;
  };
  const portraitOK = m => {
    const deckH = m.deck.bottom - m.deck.top;
    // the last menu rows inside the visible screen: the band from
    // CHAPTERS (117/144) to the menu's foot (130/144) must land
    // within the viewport and above the plaques' top edge
    const bandTop = m.screen.top + (117 / 144) * (m.screen.bottom - m.screen.top);
    const bandBottom = m.screen.top + (130 / 144) * (m.screen.bottom - m.screen.top);
    return (m.ih - m.console.bottom) <= 2 && !m.deckHidden && m.pad === true &&
      m.deck.top >= m.screen.bottom - 2 && m.deck.bottom <= m.ih + 1 && deckH <= 175 &&
      m.stick.left >= -1 && m.btnA.right <= m.iw + 1 && m.btnMenu.top >= m.deck.top - 1 && m.btnMenu.bottom <= m.ih + 1 &&
      m.linksTopFrac >= 0.905 && m.linksIn &&
      bandTop >= -1 && bandBottom <= m.ih + 1 && m.menuChaptersPx > 40 && m.menuControlsPx > 40 &&
      m.scrollW <= m.iw && m.scrollH <= m.ih + 1;
  };
  const portraitExtra = m => 'bottomGap=' + Math.round(m.ih - m.console.bottom) + ' deckH=' + Math.round(m.deck.bottom - m.deck.top) + ' linksTopFrac=' + m.linksTopFrac.toFixed(3) + ' menuPx=' + m.menuChaptersPx + '/' + m.menuControlsPx;
  // 360x780 is Daniel's own phone (1080x2340 at DPR 3, Edge)
  for (const [w, h] of [[360, 740], [360, 780], [390, 844], [412, 915], [412, 720]]) {
    const m = await phoneAt(w, h);
    check('portrait ' + w + 'x' + h + ': console at the foot, deck hugs its controls, open menu rows all inside the visible screen', portraitOK(m), portraitExtra(m));
  }
  // the dynamic case: Edge's toolbars show and hide, so innerHeight
  // moves under the page — 360x780 with the toolbar out (~692) must
  // re-foot the console and keep every menu row visible
  {
    const c2 = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36' });
    const p2 = await c2.newPage();
    await p2.goto('http://127.0.0.1:8907/index.html', { waitUntil: 'load' });
    await p2.waitForFunction(() => window.__hss, null, { timeout: 8000 });
    await p2.evaluate(() => { const sv = __hss.debugSave(); __hss.setSave(sv); });
    await p2.reload({ waitUntil: 'load' });
    await p2.waitForFunction(() => window.__hss, null, { timeout: 8000 });
    await p2.waitForTimeout(400);
    await p2.setViewportSize({ width: 360, height: 692 }); // the toolbar slides in: innerHeight shrinks
    await p2.waitForTimeout(500);
    const m = await p2.evaluate(phoneMeasure);
    check('portrait dynamic 360x780->692: the toolbar takes its height back — console re-foots, deck compact, menu rows still all visible', portraitOK(m) && m.ih === 692, portraitExtra(m) + ' ih=' + m.ih);
    await c2.close();
  }

  /* Desktop landscape (Daniel, Nov 27, 2026): with the deck forced
     visible (STICK: ALWAYS — his desktop case), the canvas takes the
     full viewport height and the deck overlays the bottom corners in
     the side bands instead of reserving a slab under the game. */
  const desktopAt = async (w, h) => {
    const c2 = await browser.newContext({ viewport: { width: w, height: h } });
    const p2 = await c2.newPage();
    await p2.goto('http://127.0.0.1:8907/index.html', { waitUntil: 'load' });
    await p2.evaluate(() => localStorage.setItem('hss-settings-v1', JSON.stringify({ stick: 'always', music: true })));
    await p2.reload({ waitUntil: 'load' });
    await p2.waitForFunction(() => window.__hss, null, { timeout: 8000 });
    await p2.waitForTimeout(500);
    const m = await p2.evaluate(() => {
      const R = id => { const r = document.getElementById(id).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
      return { iw: window.innerWidth, ih: window.innerHeight, canvas: R('game'), deck: R('deck'), stick: R('stickBase'), btnA: R('btnA'), btnMenu: R('btnMenu'), deckHidden: document.getElementById('deck').hidden, pad: window.__hss.state().padVisible };
    });
    await c2.close();
    return m;
  };
  {
    const m = await desktopAt(1600, 900);
    check('desktop 1600x900: canvas fills the viewport height, deck overlays the side bands',
      m.pad === true && !m.deckHidden &&
      (m.canvas.bottom - m.canvas.top) >= m.ih - 24 && m.canvas.top <= 12 && (m.ih - m.canvas.bottom) <= 12 &&
      m.stick.left >= 0 && (m.ih - m.stick.bottom) <= 16 && m.stick.right <= m.canvas.left + 24 &&
      m.btnA.right <= m.iw && (m.ih - m.btnA.bottom) <= 40 && m.btnA.left >= m.canvas.right - 24 &&
      m.btnMenu.top <= 24 && m.btnMenu.right <= m.iw,
      'canvasH=' + Math.round(m.canvas.bottom - m.canvas.top) + ' canvasTop=' + Math.round(m.canvas.top) + ' stickRight=' + Math.round(m.stick.right) + ' canvasLeft=' + Math.round(m.canvas.left));
  }

  // TIME TRAVEL (Nov 27, 2026): the title slider to any morning of the
  // perfect run. Built through the real title screen, ridden through
  // the real confirm, then a spread of landings is installed and each
  // is played out to its chapter's end by the suite's usual means —
  // proving every landing is a state the game itself produced, with
  // every named plant alive and HOPE the Favorite.
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__hss, null, { timeout: 8000 });
  await page.waitForTimeout(400);
  const stash0 = await page.evaluate(() => localStorage.getItem('hss-save-v1'));
  check('time travel: a save is on file for the title menu', !!stash0, '');
  for (let i = 0; i < 3; i++) await tap('ArrowDown'); // NEW GAME -> CONTINUE -> CHAPTERS -> TIME TRAVEL
  await tap('z');
  await page.waitForTimeout(300);
  s = await S();
  check('time travel opens from the title menu', s.mode === 'travel', s.mode);
  await page.waitForFunction(() => window.__hss.ttState().built, null, { timeout: 30000 });
  const tt1 = await page.evaluate(() => window.__hss.ttState());
  const meta1 = await page.evaluate(() => window.__hss.ttMeta());
  check('the canonical timeline builds clean', tt1.error === null && tt1.count > 100, 'count=' + tt1.count + ' err=' + tt1.error);
  check('the timeline spans chapter 1 to the Long Tending', meta1[0].ch === 1 && meta1[meta1.length - 1].ch === 11, 'first=' + JSON.stringify(meta1[0]) + ' last=' + JSON.stringify(meta1[meta1.length - 1]));
  await page.screenshot({ path: path.join(SHOTS, 'travel.png') });
  check('building the years leaves the player\u2019s save untouched', (await page.evaluate(() => localStorage.getItem('hss-save-v1'))) === stash0, '');
  await tap('x'); // back out: nothing was replaced
  await page.waitForTimeout(300);
  check('backing out costs the player nothing', (await page.evaluate(() => localStorage.getItem('hss-save-v1'))) === stash0, '');
  // determinism: a second build, from nothing, lands on the same years
  const meta2 = await page.evaluate(() => { window.__hss.ttReset(); window.__hss.ttBuildSync(); return window.__hss.ttMeta(); });
  check('the perfect run is deterministic: two builds, the same mornings', JSON.stringify(meta2) === JSON.stringify(meta1), 'n=' + meta2.length);
  // ride the real screen: hop back one chapter, confirm, travel.
  // (Reload first: ttBuildSync leaves the machine in the overworld,
  // as any state-borrowing hook does — the ride starts from the title.)
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__hss, null, { timeout: 8000 });
  await page.waitForTimeout(400);
  for (let i = 0; i < 3; i++) await tap('ArrowDown');
  await tap('z');
  await page.waitForFunction(() => window.__hss.ttState().built, null, { timeout: 30000 });
  await tap('ArrowUp'); // chapter hop: Long Tending -> chapter 10's first morning
  await page.waitForTimeout(200);
  // a synthetic tap under load can drop or double a nav edge; walk the
  // slider onto chapter 10's first morning by hops, as a player would
  let rideIdx = -1;
  for (let i = 0; i < 4; i++) {
    rideIdx = await page.evaluate(() => window.__hss.ttState().sel);
    const m = meta1[rideIdx];
    if (m && m.ch === 10 && (rideIdx === 0 || meta1[rideIdx - 1].ch !== 10)) break;
    await tap(m && m.ch < 10 ? 'ArrowDown' : 'ArrowUp');
    await page.waitForTimeout(200);
  }
  const rideMeta = meta1[rideIdx];
  check('the slider hops to chapter 10\u2019s first morning', rideMeta && rideMeta.ch === 10, JSON.stringify(rideMeta));
  await tap('z');
  await page.waitForTimeout(200);
  check('the confirm step warns before anything is replaced', (await page.evaluate(() => window.__hss.ttState().confirm)) === true, '');
  await page.screenshot({ path: path.join(SHOTS, 'travel-confirm.png') });
  await tap('z');
  await page.waitForFunction(() => window.__hss.state().mode === 'overworld', null, { timeout: 6000 });
  s = await S();
  check('the jump lands on the chosen morning, autosaved', s.day === rideMeta.day && s.world.ch === 10 && s.world.step === rideMeta.step, 'day=' + s.day + ' ch=' + s.world.ch + ' step=' + s.world.step);
  check('the traveled state replaced the save on disk', (await page.evaluate(() => JSON.parse(localStorage.getItem('hss-save-v1')).day)) === rideMeta.day, '');

  const winTrialNow = async () => {
    for (let w = 0; w < 3; w++) {
      const st = await S();
      if (st.mode !== 'trial') return;
      await page.evaluate(() => { trial.pressure = 3; });
      await page.waitForTimeout(1400);
      await tap('z'); await page.waitForTimeout(250);
      await tap('z'); await page.waitForTimeout(1600);
      await dismissDialogue(10);
    }
  };
  const dayPass = async () => {
    await page.evaluate(() => window.__hss.waterEverything());
    await page.evaluate(() => window.__hss.advanceDay());
    await dismissDialogue(5);
    await winTrialNow();
  };
  const checkLanding = async (idx, label) => {
    const ok = await page.evaluate(i => window.__hss.ttLand(i), idx);
    await page.waitForTimeout(250);
    const st = await S();
    const m = meta1[idx];
    const dead = st.plants.filter(p => p.memorial || p.gone);
    const favs = st.plants.filter(p => p.fav && !p.memorial && !p.gone).map(p => p.name);
    check(label + ': lands on its morning', ok && st.mode === 'overworld' && st.day === m.day && st.world.ch === m.ch && st.world.step === m.step, 'day=' + st.day + ' ch=' + st.world.ch + ' step=' + st.world.step);
    check(label + ': every named plant alive, HOPE the Favorite', dead.length === 0 && favs.length === 1 && favs[0] === 'HOPE', 'dead=' + dead.map(p => p.name).join(',') + ' favs=' + favs.join(','));
    return st;
  };
  const finishChapter = async (ch) => {
    // Play the landed chapter out to its card by the suite's usual
    // means. Returns true when the next chapter has begun.
    for (let it = 0; it < 160; it++) {
      let st = await S();
      if (st.world.ch > ch) { if (st.mode === 'card') { await tap('z'); await page.waitForTimeout(300); await dismissDialogue(8); } return true; }
      if (st.mode === 'card') { await tap('z'); await page.waitForTimeout(300); await dismissDialogue(8); st = await S(); if (st.world.ch > ch) return true; continue; }
      if (st.mode === 'trial') { await winTrialNow(); continue; }
      if (st.mode === 'dialogue') { await dismissDialogue(6); continue; }
      const step = st.world.step, fl = st.world.flags;
      if (ch === 1) {
        if (st.pots.some(p => p.stage === 0)) { await page.evaluate(() => window.__hss.plantAll()); continue; }
        if (st.deerPresent && !st.deerBeaten) { await page.evaluate(() => window.__hss.startTrial()); await winTrialNow(); continue; }
        await page.evaluate(() => window.__hss.waterAll()); await page.evaluate(() => window.__hss.advanceDay()); await dismissDialogue(6); continue;
      }
      if (ch === 2) {
        if (step === 1 && !fl.carried) {
          await page.evaluate(() => window.__hss.fridgeSeeds());
          await page.evaluate(() => { window.__hss.gotoArea('house', 10, 11); const n = npcList.find(q => q.id === 'jeremiah'); if (n) npcTalk(n); });
          await dismissDialogue(8); continue;
        }
        if (step === 5) { await page.evaluate(() => window.__hss.storageTrip()); await dismissDialogue(6); await dayPass(); continue; }
        if (step === 7 && fl.frostDone) { await page.evaluate(() => { while (G.save.tray.n > 0) potUp(); }); await dismissDialogue(10); continue; }
        if (step === 8) { await page.evaluate(() => window.__hss.signSale()); await dismissDialogue(12); continue; }
        await dayPass(); continue;
      }
      if (ch === 3) {
        if (step === 1) { await page.evaluate(() => window.__hss.gotoArea('barnOut', 2, 1)); await dismissDialogue(8); continue; }
        if (step === 4) { await page.evaluate(() => window.__hss.chooseLoadOrder('plants')); await dismissDialogue(8); continue; }
        if (step === 6 && (fl.buildStep || 0) < 3) { await page.evaluate(() => window.__hss.buildGreenhouse()); await dismissDialogue(8); await dayPass(); continue; }
        if (step === 7) { await page.evaluate(() => { let g = 0; while (G.save.plants.some(p => p.location === 'OFFICE' && !p.memorial) && g++ < 12) carryPlants(); }); await dismissDialogue(8); continue; }
        await dayPass(); continue;
      }
      if (ch === 4) {
        if (step === 0) { await page.evaluate(() => window.__hss.stakeField()); await dismissDialogue(8); continue; }
        if (step === 1) { await page.evaluate(() => window.__hss.irisInteract()); await dismissDialogue(14); continue; }
        if (step === 2 && fl.scoutsDone) { await page.evaluate(() => window.__hss.gotoArea('barnOut', 22, 5)); await page.evaluate(() => { player.dir = 'up'; }); await tap('z'); await page.waitForTimeout(300); await dismissDialogue(14); continue; }
        if (step === 3 && !fl.fenceNotes) { await page.evaluate(() => window.__hss.gotoArea('barnOut', 22, 5)); await page.evaluate(() => { player.dir = 'up'; }); await tap('z'); await page.waitForTimeout(300); await dismissDialogue(10); continue; }
        await dayPass(); continue;
      }
      if (ch === 5) {
        if (step === 0 && fl.stairsDay == null) {
          await page.evaluate(() => window.__hss.gotoArea('barnIn', 14, 6)); await page.evaluate(() => { player.dir = 'up'; });
          await tap('z'); await page.waitForTimeout(300); await dismissDialogue(10); continue;
        }
        if (step === 1 || step === 2) { await page.evaluate(() => { for (let i = 0; i < 12; i++) patchInteract(); }); await dismissDialogue(12); continue; }
        if (step === 4) {
          await page.evaluate(() => window.__hss.gotoArea('oma', 5, 5)); await page.evaluate(() => { player.dir = 'up'; });
          await tap('z'); await page.waitForTimeout(300); await dismissDialogue(14); continue;
        }
        await dayPass(); continue;
      }
      if (ch === 6) {
        if (step <= 2 && !st.field.vent) {
          await page.evaluate(() => { const rows = AREAS.green.rows; outer: for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[y].length; x++) if (rows[y][x] === 'h') { setArea('green', x, y + 1); player.dir = 'up'; interact(); if (dlg && dlg.choice) endDlg(1); break outer; } });
          await dismissDialogue(6); continue;
        }
        if (step === 4 && fl.repotReady) { await page.evaluate(() => window.__hss.repot()); await dismissDialogue(12); continue; }
        if (step === 5) {
          const gate = await page.evaluate(() => plantingGate());
          if (!gate.length) { await page.evaluate(() => window.__hss.doPlanting()); await dismissDialogue(10); continue; }
          await page.evaluate(() => {
            const s = G.save, w = s.world, f = w.flags;
            const freeProj = () => { const sv = __hss.debugSave(); sv.world.proj = 0; __hss.setSave(sv); };
            if (!f.pipeFound) { freeProj(); digPipe(); }
            else if (!s.field.pipe) { turnValve(); turnValve(); }
            else if (s.field.tarp.some(t => t === 4)) { freeProj(); patchTarp(s.field.tarp.indexOf(4)); }
            else if (s.field.tarp.some(t => t === 0)) { freeProj(); layTarp(s.field.tarp.indexOf(0)); }
            else if (s.field.tarp.some(t => t === 2)) { freeProj(); moveTarp(s.field.tarp.indexOf(2)); }
            else if (s.field.fenceSeg.some(x => !x)) { freeProj(); buildFenceSeg(s.field.fenceSeg.findIndex(x => !x)); }
            else if (s.cropRows.slice(0, 7).some(r => !r.mulched) && s.field.mulch >= 3) { freeProj(); mulchRow(s.cropRows.findIndex(r => !r.mulched) + 1); }
            else if (s.cropRows.slice(0, 7).some(r => !r.mulched) && !f.mulchComing) orderMulch();
          });
          await dismissDialogue(6);
          await dayPass(); continue;
        }
        await dayPass(); continue;
      }
      if (ch === 7) {
        if (step === 1) { await page.evaluate(() => window.__hss.setWatch('NURSERY')); await dayPass(); continue; }
        await dayPass(); continue;
      }
      if (ch === 8) {
        if (step === 1 && fl.momDay === st.day && !fl.momDone) {
          await page.evaluate(() => window.__hss.gotoArea('barnOut', 10, 7)); await page.evaluate(() => { player.dir = 'up'; });
          for (let i = 0; i < 10; i++) { await tap('z'); await page.waitForTimeout(350); await tap('z'); await page.waitForTimeout(350); await dismissDialogue(4); }
          continue;
        }
        if (step === 2) {
          for (let i = 0; i < 3; i++) { await page.evaluate(() => window.__hss.proudWeed()); await dismissDialogue(4); }
          await page.evaluate(() => window.__hss.burnPile()); await dismissDialogue(8); continue;
        }
        if (step === 3) { for (let i = 0; i < 4; i++) { await page.evaluate(() => window.__hss.strawberry()); await dismissDialogue(4); } continue; }
        if (step === 4 && !fl.butterflyPlanted) {
          if (!fl.butterflyReady) {
            await page.evaluate(() => window.__hss.gotoArea('oma', 5, 5)); await page.evaluate(() => { player.dir = 'up'; });
            await tap('z'); await page.waitForTimeout(300); await dismissDialogue(8);
          } else { await page.evaluate(() => window.__hss.butterfly()); await dismissDialogue(8); }
          continue;
        }
        if (step === 5) {
          for (let sec = 0; sec < 6; sec++) {
            let g = 0;
            while ((await S()).field.weedLv[sec] > 0 && g++ < 4) {
              await page.evaluate(() => { const sv = __hss.debugSave(); sv.world.proj = 0; __hss.setSave(sv); });
              await page.evaluate(x => window.__hss.pullWeeds(x), sec);
              await dismissDialogue(3);
            }
          }
          await dayPass(); continue;
        }
        await dayPass(); continue;
      }
      if (ch === 9) {
        if (step === 0) {
          if (!fl.forsythiaReady) {
            await page.evaluate(() => window.__hss.gotoArea('oma', 5, 5)); await page.evaluate(() => { player.dir = 'up'; });
            await tap('z'); await page.waitForTimeout(300); await dismissDialogue(8);
          } else { await page.evaluate(() => window.__hss.forsythia()); await dismissDialogue(8); }
          continue;
        }
        if (step === 2) {
          if ((fl.frostNight || 0) === 0) await page.evaluate(() => window.__hss.setFrostWatch(1));
          else if ((fl.frostNight || 0) === 1) await page.evaluate(() => window.__hss.setFrostWatch(2));
          await dayPass(); continue;
        }
        await dayPass(); continue;
      }
      if (ch === 10) {
        const ferment = async () => {
          for (let i = 0; i < 45; i++) {
            const j = (await S()).wine.jar;
            if (!j || j.phase === 'done') break;
            if (j.phase === 'open') await page.evaluate(() => window.__hss.swishJar());
            else await page.evaluate(() => window.__hss.sealCheck());
            await dismissDialogue(3);
            await page.evaluate(() => window.__hss.waterEverything());
            await page.evaluate(() => window.__hss.advanceDay());
            await dismissDialogue(4);
          }
        };
        if (step === 0) { await page.evaluate(() => window.__hss.startBatchOne()); await dismissDialogue(8); continue; }
        if (step === 1 || step === 4) {
          await ferment();
          await page.evaluate(() => window.__hss.bottleJar()); await dismissDialogue(10); continue;
        }
        if (step === 2) {
          const ripe = st.plants.some(p => p.row && p.stage === 6);
          if (!ripe) { await dayPass(); continue; }
          for (const rn of [1, 2, 3, 4, 5, 6, 7]) {
            await page.evaluate(() => { const sv = __hss.debugSave(); sv.world.proj = 0; __hss.setSave(sv); });
            await page.evaluate(r => window.__hss.harvestRow(r), rn);
            await dismissDialogue(10);
          }
          await dayPass(); continue;
        }
        if (step === 3) { await page.evaluate(() => window.__hss.startBatchTwo(0.65)); await dismissDialogue(8); continue; }
        if (step === 5) { await page.evaluate(() => window.__hss.tasting()); await dismissDialogue(24); continue; }
        await dayPass(); continue;
      }
      return false;
    }
    return false;
  };
  const findSnap = (ch, step) => meta1.findIndex(m => m.ch === ch && (step == null || m.step === step));

  // chapter 1, the very first morning
  let idx = findSnap(1, 0);
  await checkLanding(idx, 'travel ch.1 first morning');
  check('travel ch.1 plays out to its card', await finishChapter(1), '');

  // chapter 2, the frost watch (mid-chapter)
  idx = findSnap(2, 7);
  await checkLanding(idx, 'travel ch.2 frost watch');
  check('travel ch.2 plays out to its card', await finishChapter(2), '');

  // chapter 3, first morning (a boundary)
  idx = findSnap(3, 1);
  await checkLanding(idx, 'travel ch.3 first morning');
  check('travel ch.3 plays out to its card', await finishChapter(3), '');

  // chapter 4, first morning (a boundary)
  idx = findSnap(4, 0);
  await checkLanding(idx, 'travel ch.4 first morning');
  check('travel ch.4 plays out to its card', await finishChapter(4), '');

  // chapter 5, step 1 — the morning the old game could not leave:
  // the patch must answer on foot, with no save edits (the fix)
  idx = findSnap(5, 1);
  await checkLanding(idx, 'travel ch.5 make-ready morning');
  await page.evaluate(() => window.__hss.gotoArea('barnOut', 23, 8));
  await page.evaluate(() => { player.dir = 'up'; });
  await tap('z'); await page.waitForTimeout(300);
  await dismissDialogue(6);
  s = await S();
  check('on foot at step 1, the patch answers: making ready becomes clearing', s.world.step === 2 && s.world.flags.patchWeeds === true, 'step=' + s.world.step);
  check('travel ch.5 plays out to its card', await finishChapter(5), '');

  // chapter 6, the field-prep morning: the crisis already weathered
  idx = findSnap(6, 5);
  s = await checkLanding(idx, 'travel ch.6 field prep');
  check('the crisis toll is the story\u2019s: the Company stands 84, a gift bush in the glass, the vent open',
    s.company && s.company.n === 84 && s.plants.some(p => p.giftName && p.location === 'GREENHOUSE') && s.field.vent === true,
    'company=' + (s.company && s.company.n) + ' vent=' + s.field.vent);
  check('travel ch.6 plays out to its card', await finishChapter(6), '');

  // chapter 7, first morning (a boundary)
  idx = findSnap(7, 0);
  await checkLanding(idx, 'travel ch.7 first morning');
  check('travel ch.7 plays out to its card', await finishChapter(7), '');

  // chapter 8, the clear week (late chapter)
  idx = findSnap(8, 5);
  await checkLanding(idx, 'travel ch.8 clear week');
  check('travel ch.8 plays out to its card', await finishChapter(8), '');

  // chapter 9, first morning (a boundary)
  idx = findSnap(9, 0);
  await checkLanding(idx, 'travel ch.9 first morning');
  check('travel ch.9 plays out to its card', await finishChapter(9), '');

  // chapter 10, batch two already fermenting at the lesson ratio
  idx = findSnap(10, 4);
  s = await checkLanding(idx, 'travel ch.10 second ferment');
  check('batch one is in the register of bottles as TART, batch two at 0.65',
    s.wine.batches.length === 1 && s.wine.batches[0].verdict === 'TART' && s.wine.jar && Math.abs(s.wine.jar.index - 0.65) < 0.001,
    'batches=' + JSON.stringify(s.wine.batches) + ' jar=' + JSON.stringify(s.wine.jar));
  check('travel ch.10 plays out to the Long Tending', await finishChapter(10), '');

  // the Long Tending itself: the journey's end, playable onward
  idx = meta1.length - 1;
  s = await checkLanding(idx, 'travel the Long Tending');
  check('the Long Tending keeps its goals and its stand', s.world.ch === 11 && !!(await page.evaluate(() => window.__hss.ltGoals())), 'ch=' + s.world.ch);
  await page.evaluate(() => window.__hss.shareStand());
  await dismissDialogue(4);
  s = await S();
  check('the farm stand shares the surplus from a traveled-to garden', s.wine.shared > 0, 'shared=' + s.wine.shared);
  await page.screenshot({ path: path.join(SHOTS, 'travel-landing.png') });

  // AREA TRANSITION AUDIT (Nov 27, 2026 — Daniel's commission): from a
  // time-travel landing in EVERY distinct (chapter, step) region, walk
  // Frank ON FOOT into and back out of every area enterable in that
  // state, and prove the not-yet-enterable ones refuse sanely. The two
  // traps it caught on its first run are named proofs below: the road
  // home once arrived on a roof tile (11,1 — solid on all four sides,
  // autosaved there), and the greenhouse's south bench ran wall to
  // wall, sealing the stove room from the door — a hand player could
  // never reach the stove, and a traveled morning at the stove could
  // never leave. The walker plans over the game's own maps (fetched
  // from the server, so this audits the game as served) and replans
  // around whoever stands in the way; assertions read the live state.
  {
    const auSrc = await page.evaluate(async () => { const r = await fetch('game.js'); return await r.text(); });
    const auGrabArr = (name) => { const m = auSrc.match(new RegExp('const ' + name + ' = \\[([\\s\\S]*?)\\];')); return Function('return [' + m[1] + ']')(); };
    const auGrabSet = (name) => { const m = auSrc.match(new RegExp('const ' + name + ' = new Set\\(\\[(.*?)\\]\\)')); return new Set(Function('return [' + m[1] + ']')()); };
    const auMaps = {
      yard: { rows: auGrabArr('MAP'), solid: auGrabSet('SOLID') },
      house: { rows: auGrabArr('HOUSE_MAP'), solid: auGrabSet('HOUSE_SOLID') },
      barnOut: { rows: auGrabArr('BARNOUT_MAP'), solid: auGrabSet('SOLID') },
      barnIn: { rows: auGrabArr('BARNIN_MAP'), solid: auGrabSet('IN_SOLID') },
      oma: { rows: auGrabArr('OMA_MAP'), solid: auGrabSet('IN_SOLID') },
      green: { rows: auGrabArr('GREEN_MAP'), solid: auGrabSet('IN_SOLID') },
    };
    for (const k of Object.keys(auMaps)) { auMaps[k].h = auMaps[k].rows.length; auMaps[k].w = auMaps[k].rows[0].length; }
    const auStepOn = { barnOut: new Set(['2,0', '20,11']) }; // fire on the step: never transit
    const auDirs = { up: [0, -1, 'ArrowUp'], down: [0, 1, 'ArrowDown'], left: [-1, 0, 'ArrowLeft'], right: [1, 0, 'ArrowRight'] };
    const auSettle = async () => {
      let prev = await S(), eq = 0;
      for (let i = 0; i < 40 && eq < 2; i++) {
        await page.waitForTimeout(100);
        const cur = await S();
        if (cur.mode === 'overworld' && cur.player.x === prev.player.x && cur.player.y === prev.player.y && cur.world.area === prev.world.area) eq++; else eq = 0;
        prev = cur;
      }
      return prev;
    };
    const auDismiss = async (cap) => {
      for (let i = 0; i < (cap || 40); i++) {
        const st = await S();
        if (st.mode !== 'dialogue') return true;
        await tap('z');
      }
      return (await S()).mode !== 'dialogue';
    };
    function auPlan(areaName, from, to, dynBlocked, finalDir, startDir) {
      const A = auMaps[areaName];
      const solid = (x, y) => {
        if (x < 0 || y < 0 || x >= A.w || y >= A.h) return true;
        if (A.solid.has(A.rows[y][x])) return true;
        if (dynBlocked.has(x + ',' + y)) return true;
        if ((auStepOn[areaName] || new Set()).has(x + ',' + y) && !(x === to.x && y === to.y)) return true;
        return false;
      };
      startDir = startDir || 'down';
      const key = (x, y, d) => x + ',' + y + ',' + d;
      const prev = new Map(); const q = [[from.x, from.y, startDir]];
      const seen = new Set([key(from.x, from.y, startDir)]);
      let goalKey = null;
      while (q.length) {
        const [x, y, d] = q.shift();
        if (x === to.x && y === to.y && (!finalDir || d === finalDir)) { goalKey = key(x, y, d); break; }
        for (const dn of Object.keys(auDirs)) {
          const [dx, dy] = auDirs[dn];
          const nx = x + dx, ny = y + dy;
          if (solid(nx, ny)) continue;
          const k = key(nx, ny, dn);
          if (seen.has(k)) continue;
          seen.add(k); prev.set(k, { from: key(x, y, d), dir: dn }); q.push([nx, ny, dn]);
        }
      }
      if (!goalKey) return null;
      const steps = [];
      let cur = goalKey;
      while (prev.has(cur)) { const p = prev.get(cur); steps.unshift(p.dir); cur = p.from; }
      return steps;
    }
    const auWalk = async (x, y, finalDir) => {
      const dynBlocked = new Set();
      for (let attempt = 0; attempt < 40; attempt++) {
        let st = await S();
        const areaName = st.world.area;
        if (st.mode !== 'overworld') return { ok: false, why: 'mode=' + st.mode, ...st.player, area: areaName };
        if (st.player.x === x && st.player.y === y && (!finalDir || st.player.dir === finalDir)) { await auSettle(); return { ok: true, ...st.player, area: areaName }; }
        const steps = auPlan(areaName, st.player, { x, y }, dynBlocked, finalDir, st.player.dir);
        if (!steps) return { ok: false, why: 'no-path', ...st.player, area: areaName };
        if (!steps.length) return { ok: false, why: 'facing-unreachable', ...st.player, area: areaName };
        const dirName = steps[0];
        const [dx, dy, keyName] = auDirs[dirName];
        const px = st.player.x, py = st.player.y, pArea = areaName;
        await holdKey(keyName, 120);
        st = await S();
        if (st.world.area !== pArea) { await auSettle(); return { ok: st.player.x === x && st.player.y === y, why: 'area-changed', ...st.player, area: st.world.area }; }
        if (st.player.x === px && st.player.y === py) dynBlocked.add((px + dx) + ',' + (py + dy)); // someone/something held the tile
      }
      const st = await S();
      return { ok: st.player.x === x && st.player.y === y && (!finalDir || st.player.dir === finalDir), why: 'attempts', ...st.player, area: st.world.area };
    };
    const auTurn = async (dirKey) => { await holdKey(dirKey, 30); await page.waitForTimeout(80); };
    const auDoor = async (sx, sy, dirKey, which) => {
      const w = await auWalk(sx, sy);
      if (!w.ok) return { ok: false, why: 'walk to door failed: ' + JSON.stringify(w) };
      await auTurn(dirKey);
      const before = await S();
      if (before.player.dir !== { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[dirKey]) return { ok: false, why: 'facing=' + before.player.dir };
      await tap('z'); // interact: opens the dialogue
      let st = await S();
      for (let i = 0; i < 20 && st.mode !== 'dialogue' && st.world.area === before.world.area; i++) { await page.waitForTimeout(120); st = await S(); }
      if (st.world.area !== before.world.area) { await auSettle(); return { ok: true, s: st }; } // no dialogue: straight through
      if (st.mode !== 'dialogue') return { ok: false, why: 'no dialogue, mode=' + st.mode, s: st };
      if (which === null) { await auDismiss(10); await auSettle(); return { ok: true, s: await S(), dialogueOnly: true }; }
      // complete the line by polling the dialogue state (a blind press
      // that lands once the line is fully typed would fire a choice)
      for (let i = 0; i < 30; i++) { const d = await page.evaluate(() => window.__hss.dlgState()); if (!d || (d.idx === d.lines - 1 && d.chars >= d.total)) break; await tap('z'); await page.waitForTimeout(110); }
      // choose by index: a list (3+ options, the dialogue-choice fix)
      // takes Down x which + A; a two-option footer still takes A / B
      const dPick = await page.evaluate(() => window.__hss.dlgState());
      if (dPick && dPick.choice && dPick.choice.length > 2) { for (let i = 0; i < which; i++) { await tap('ArrowDown'); await page.waitForTimeout(130); } await tap('z'); }
      else await tap(which === 0 ? 'z' : 'x');
      await page.waitForTimeout(400);
      await auDismiss(10);
      await auSettle();
      return { ok: true, s: await S() };
    };
    const auPressA = async () => { await tap('z'); await page.waitForTimeout(350); await auSettle(); return S(); };

    // Named proof — the road home: ride out and back on foot from a
    // chapter 3 morning. The arrival tile is the grass inside the gate.
    {
      const idx = meta1.findIndex(m => m.ch === 3 && m.step === 1);
      await page.evaluate(i => window.__hss.ttLand(i), idx);
      await page.waitForTimeout(250);
      const r1 = await auDoor(11, 16, 'ArrowDown', 0); // A: GO TO BERRYHILL
      let as = await S();
      await auDismiss(8);
      const out = r1.ok && as.world.area === 'barnOut';
      await auWalk(2, 1);
      await holdKey('ArrowUp', 120); await page.waitForTimeout(300); await auSettle();
      as = await S();
      const home = as.world.area === 'yard' && as.player.x === 11 && as.player.y === 16;
      const free = home && (await auWalk(11, 6)).ok;
      check('the road home arrives inside the yard gate, on grass Frank can walk off', out && home && free,
        'arrived ' + as.player.x + ',' + as.player.y + ' in ' + as.world.area);
    }
    // Named proof — the greenhouse aisle: a chapter 6 morning lands at
    // the stove; walk out through the aisle and the door, then come in
    // the door as a hand player and walk up the aisle to the stove.
    {
      const idx = meta1.findIndex(m => m.ch === 6 && m.step === 1);
      await page.evaluate(i => window.__hss.ttLand(i), idx);
      await page.waitForTimeout(250);
      let as = await S();
      const landedHigh = as.world.area === 'green' && as.player.x === 10 && as.player.y === 4;
      await auWalk(6, 8); as = await auPressA();
      const outOk = as.world.area === 'barnOut';
      await auWalk(20, 10); await auWalk(20, 11);
      as = await S();
      const inOk = as.world.area === 'green';
      const up = inOk && (await auWalk(10, 4)).ok;
      if (up) await auTurn('ArrowUp'); // face the stove: the tile a player stands on to light it
      as = await S();
      const atStove = up && as.player.x === 10 && as.player.y === 4 && as.player.dir === 'up';
      await auWalk(6, 8); as = await auPressA();
      check('the greenhouse aisle: out of the stove room and back in the door to the stove, on foot', landedHigh && outOk && inOk && atStove && as.world.area === 'barnOut',
        'landedHigh=' + landedHigh + ' out=' + outOk + ' in=' + inOk + ' stove=' + atStove);
    }

    // The full circuit, region by region. Legs: escape (out of the
    // landing area to the yard, on foot), house, road, barndoor,
    // stairs, omadoor, green, field, return (the road home again).
    const auRegions = [];
    const auSeen = new Set();
    meta1.forEach((m, i) => { const k = m.ch + '/' + m.step; if (!auSeen.has(k)) { auSeen.add(k); auRegions.push({ idx: i, ...m }); } });
    for (const reg of auRegions) {
      const cells = {}; const notes = [];
      const mark = (col, ok, note) => { cells[col] = ok ? 'ok' : 'FAIL'; if (!ok) notes.push(col + ': ' + note); };
      const skip = col => { cells[col] = '-'; };
      await page.evaluate(i => window.__hss.ttLand(i), reg.idx);
      await page.waitForTimeout(250);
      let as = await S();
      const ch = as.world.ch, stairsBuilt = !!as.world.flags.stairsBuilt, buildStep = as.world.flags.buildStep || 0;
      const landNote = 'land=' + as.world.area + '@' + as.player.x + ',' + as.player.y;

      /* escape the landing area to the yard */
      try {
        if (as.world.area === 'green') {
          const w = await auWalk(6, 7); if (w.ok) { await auWalk(6, 8); as = await auPressA(); }
          if (as.world.area !== 'barnOut') throw new Error('green exit -> ' + as.world.area);
        }
        if (as.world.area === 'oma') {
          const w = await auWalk(6, 6); if (w.ok) await auWalk(6, 7); as = await auPressA();
          if (as.world.area !== 'barnOut') throw new Error('oma door exit -> ' + as.world.area);
        }
        if (as.world.area === 'barnIn') {
          const w = await auWalk(14, 6, 'up'); if (!w.ok) throw new Error('walk to stairs landing: ' + JSON.stringify(w));
          as = await auPressA();
          if (as.world.area === 'oma') { await auWalk(6, 6); await auWalk(6, 7); as = await auPressA(); }
          if (as.world.area !== 'barnOut') throw new Error('barnIn exit -> ' + as.world.area);
        }
        if (as.world.area === 'house') {
          await auWalk(10, 12); as = await auPressA();
          if (as.world.area !== 'yard') throw new Error('house exit -> ' + as.world.area);
        }
        if (as.world.area === 'barnOut') {
          const w = await auWalk(2, 1); if (!w.ok) throw new Error('walk to road: ' + JSON.stringify(w));
          await holdKey('ArrowUp', 120); await page.waitForTimeout(300); await auSettle(); as = await S();
          if (as.world.area !== 'yard') throw new Error('road -> ' + as.world.area);
          if (!(as.player.x === 11 && as.player.y === 16)) throw new Error('road arrival at ' + as.player.x + ',' + as.player.y + ' (not the gate grass 11,16)');
        }
        if (as.world.area === 'yard') {
          const w = await auWalk(11, 6);
          if (!w.ok) throw new Error('trapped in yard at ' + as.player.x + ',' + as.player.y);
          mark('escape', true);
        } else mark('escape', false, 'ended in ' + as.world.area);
      } catch (e) { mark('escape', false, e.message); }

      /* the house door, both ways (or its sane refusals) */
      try {
        as = await S();
        if (as.world.area !== 'yard') throw new Error('not in yard: ' + as.world.area);
        if (ch === 1) {
          const r = await auDoor(11, 4, 'ArrowUp', 1); // B: NOT YET
          as = await S();
          if (!r.ok) throw new Error(r.why);
          if (as.world.area !== 'yard' || as.mode !== 'overworld') throw new Error('ch1 door -> ' + as.world.area + '/' + as.mode);
          mark('house', true);
        } else if (ch === 3 && as.world.step === 4) {
          const r = await auDoor(11, 4, 'ArrowUp', 0); // A: REST (the truck dialogue offers no way in)
          as = await S();
          if (!r.ok) throw new Error(r.why);
          if (as.world.area !== 'yard' || as.mode !== 'overworld') throw new Error('ch3/4 door -> ' + as.world.area + '/' + as.mode);
          mark('house', true);
        } else {
          const r = await auDoor(11, 4, 'ArrowUp', 1); // B: GO INSIDE
          as = await S();
          if (!r.ok) throw new Error(r.why);
          if (as.world.area !== 'house' || !(as.player.x === 10 && as.player.y === 11)) throw new Error('entry -> ' + as.world.area + '@' + as.player.x + ',' + as.player.y);
          const w = await auWalk(10, 12);
          if (!w.ok) throw new Error('walk to house exit tile: ' + JSON.stringify(w));
          as = await S();
          if (as.world.area !== 'house') throw new Error('stepping on house exit left by itself -> ' + as.world.area);
          as = await auPressA();
          if (as.world.area !== 'yard' || !(as.player.x === 10 && as.player.y === 5)) throw new Error('house exit -> ' + as.world.area + '@' + as.player.x + ',' + as.player.y);
          mark('house', true);
        }
      } catch (e) { mark('house', false, e.message); }

      /* the road out, and the Berryhill circuit */
      if (ch < 3) {
        try {
          const r = await auDoor(11, 16, 'ArrowDown', null); // the gate: sticks, dialogue only
          as = await S();
          if (!r.ok) throw new Error(r.why);
          if (as.world.area !== 'yard') throw new Error('gate -> ' + as.world.area);
          mark('road', true);
        } catch (e) { mark('road', false, e.message); }
        ['barndoor', 'stairs', 'omadoor', 'green', 'field', 'return'].forEach(skip);
      } else {
        try {
          const r = await auDoor(11, 16, 'ArrowDown', 0); // A: GO TO BERRYHILL
          as = await S();
          if (!r.ok) throw new Error(r.why);
          if (as.world.area !== 'barnOut' || !(as.player.x === 2 && as.player.y === 1)) throw new Error('road out -> ' + as.world.area + '@' + as.player.x + ',' + as.player.y);
          await auDismiss(8); // ch3 step1 arrival line
          mark('road', true);
        } catch (e) { mark('road', false, e.message); }
        let inBarn = false;
        try {
          const r = await auDoor(13, 5, 'ArrowUp', 1); // B: GO INSIDE
          as = await S();
          if (!r.ok) throw new Error(r.why);
          if (as.world.area !== 'barnIn' || !(as.player.x === 14 && as.player.y === 6)) throw new Error('barn door -> ' + as.world.area + '@' + as.player.x + ',' + as.player.y);
          inBarn = true;
          mark('barndoor', true);
        } catch (e) { mark('barndoor', false, e.message); }
        if (inBarn) {
          try {
            if (ch === 5 && as.world.step === 0 && !stairsBuilt) {
              // the stair build itself, from the real landing state
              as = await S();
              await tap('z'); await page.waitForTimeout(300);
              as = await S();
              if (as.mode !== 'dialogue') throw new Error('facing stairs did not open the project (mode=' + as.mode + ')');
              await tap('z'); await page.waitForTimeout(200);
              await tap('x'); await page.waitForTimeout(300); // B: NOT YET
              await auSettle(); as = await S();
              if (as.world.area !== 'barnIn' || as.world.flags.stairsDay != null) throw new Error('NOT YET -> area=' + as.world.area + ' stairsDay=' + as.world.flags.stairsDay);
              await tap('z'); await page.waitForTimeout(300);
              await tap('z'); await page.waitForTimeout(200);
              await tap('z'); await page.waitForTimeout(300); // A: BUILD THE STAIRS
              await auDismiss(8); await auSettle(); as = await S();
              if (as.world.flags.stairsDay == null) throw new Error('build did not start');
              const w = await auWalk(14, 5);
              if (!w.ok) throw new Error('walk onto stairs: ' + JSON.stringify(w));
              as = await auPressA();
              if (as.world.area !== 'barnOut') throw new Error('standing exit (build day) -> ' + as.world.area);
              const r = await auDoor(13, 5, 'ArrowUp', 0); // A: REST — the night finishes the stairs
              as = await S();
              if (!r.ok) throw new Error(r.why);
              if (!as.world.flags.stairsBuilt) throw new Error('stairs not built after the night');
              const r2 = await auDoor(13, 5, 'ArrowUp', 1);
              as = await S();
              if (!r2.ok || as.world.area !== 'barnIn') throw new Error('re-entry failed');
              await auWalk(14, 6, 'up');
              as = await auPressA();
              if (as.world.area !== 'oma') throw new Error('built stairs -> ' + as.world.area);
              mark('stairs', true);
              try {
                await auWalk(5, 6);
                as = await S();
                if (as.world.area !== 'oma') throw new Error('stepping on oma stairs left by itself');
                as = await auPressA();
                if (as.world.area !== 'barnIn') throw new Error('oma stairs -> ' + as.world.area);
                await auWalk(14, 6, 'up'); as = await auPressA();
                if (as.world.area !== 'oma') throw new Error('barnIn stairs -> ' + as.world.area);
                await auWalk(6, 6); await auWalk(6, 7); as = await auPressA();
                if (as.world.area !== 'barnOut' || !(as.player.x === 18 && as.player.y === 5)) throw new Error('oma door -> ' + as.world.area + '@' + as.player.x + ',' + as.player.y);
                mark('omadoor', true);
              } catch (e2) { mark('omadoor', false, e2.message); }
            } else if (stairsBuilt) {
              const w = await auWalk(14, 6, 'up');
              if (!w.ok) throw new Error('walk to stairs landing: ' + JSON.stringify(w));
              as = await auPressA();
              if (as.world.area !== 'oma' || !(as.player.x === 5 && as.player.y === 5)) throw new Error('stairs -> ' + as.world.area + '@' + as.player.x + ',' + as.player.y);
              mark('stairs', true);
              const w2 = await auWalk(5, 6);
              as = await S();
              if (as.world.area !== 'oma') throw new Error('stepping on oma stairs tile left by itself -> ' + as.world.area);
              as = await auPressA();
              if (as.world.area !== 'barnIn' || !(as.player.x === 14 && as.player.y === 6)) throw new Error('oma stairs -> ' + as.world.area + '@' + as.player.x + ',' + as.player.y);
              await auWalk(14, 6, 'up'); as = await auPressA();
              if (as.world.area !== 'oma') throw new Error('stairs down again -> ' + as.world.area);
              await auWalk(6, 6); await auWalk(6, 7); as = await auPressA();
              if (as.world.area !== 'barnOut' || !(as.player.x === 18 && as.player.y === 5)) throw new Error('oma door -> ' + as.world.area + '@' + as.player.x + ',' + as.player.y);
              const r = await auDoor(18, 5, 'ArrowUp', 0); // A: GO IN (the downstairs door)
              as = await S();
              if (!r.ok) throw new Error(r.why);
              if (as.world.area !== 'oma' || !(as.player.x === 6 && as.player.y === 6)) throw new Error('downstairs door -> ' + as.world.area + '@' + as.player.x + ',' + as.player.y);
              await auWalk(6, 7); as = await auPressA();
              if (as.world.area !== 'barnOut') throw new Error('oma door exit (2nd) -> ' + as.world.area);
              mark('omadoor', true);
            } else {
              // no stairs yet: facing the stairs tile is the way out
              const w = await auWalk(14, 6, 'up');
              if (!w.ok) throw new Error('walk to stairs landing: ' + JSON.stringify(w));
              as = await auPressA();
              if (as.world.area !== 'barnOut' || !(as.player.x === 13 && as.player.y === 5)) throw new Error('stairs (unbuilt) -> ' + as.world.area + '@' + as.player.x + ',' + as.player.y);
              mark('stairs', true);
              const r = await auDoor(18, 5, 'ArrowUp', 0);
              as = await S();
              if (!r.ok) throw new Error(r.why);
              if (as.world.area !== 'oma' || !(as.player.x === 6 && as.player.y === 6)) throw new Error('downstairs door -> ' + as.world.area + '@' + as.player.x + ',' + as.player.y);
              const w2 = await auWalk(5, 6);
              as = await S();
              if (!w2.ok || as.world.area !== 'oma') throw new Error('(5,6) without stairs -> ' + as.world.area + ' walk=' + JSON.stringify(w2));
              await auWalk(6, 6); await auWalk(6, 7); as = await auPressA();
              if (as.world.area !== 'barnOut' || !(as.player.x === 18 && as.player.y === 5)) throw new Error('oma door -> ' + as.world.area + '@' + as.player.x + ',' + as.player.y);
              mark('omadoor', true);
            }
          } catch (e) { mark('stairs', false, e.message); if (!cells.omadoor) mark('omadoor', false, 'stairs leg failed first'); }
        } else { skip('stairs'); skip('omadoor'); }
        /* the greenhouse: in on the step, up the aisle to the stove, out by A */
        try {
          as = await S();
          if (as.world.area !== 'barnOut') {
            if (as.world.area === 'oma') { await auWalk(6, 6); await auWalk(6, 7); as = await auPressA(); }
            if (as.world.area === 'barnIn') { await auWalk(14, 6, 'up'); as = await auPressA(); if (as.world.area === 'oma') { await auWalk(6, 6); await auWalk(6, 7); as = await auPressA(); } }
          }
          if (as.world.area !== 'barnOut') throw new Error('not at the farm: ' + as.world.area);
          if (buildStep >= 3) {
            const w = await auWalk(20, 11);
            as = await S();
            if (as.world.area !== 'green' || !(as.player.x === 6 && as.player.y === 7)) throw new Error('green entry -> ' + as.world.area + '@' + as.player.x + ',' + as.player.y);
            const up = await auWalk(10, 4); // the aisle, up to the stove tile
            if (!up.ok) throw new Error('aisle to the stove: ' + JSON.stringify(up));
            const w2 = await auWalk(6, 8);
            as = await S();
            if (as.world.area !== 'green') throw new Error('stepping on green door left by itself -> ' + as.world.area);
            as = await auPressA();
            if (as.world.area !== 'barnOut' || !(as.player.x === 20 && as.player.y === 11)) throw new Error('green exit -> ' + as.world.area + '@' + as.player.x + ',' + as.player.y);
            mark('green', true);
          } else {
            const w = await auWalk(20, 11);
            as = await S();
            if (!w.ok || as.world.area !== 'barnOut') throw new Error('unbuilt greenhouse tile -> ' + as.world.area + ' walk=' + JSON.stringify(w));
            mark('green', true);
          }
        } catch (e) { mark('green', false, e.message); }
        /* the field gate, both ways (or its ch.3 refusal) */
        try {
          as = await S();
          if (as.world.area !== 'barnOut') throw new Error('not at the farm: ' + as.world.area);
          if (ch >= 4) {
            const r = await auDoor(13, 11, 'ArrowDown', 0); // A: ENTER THE FIELD
            as = await S();
            if (!r.ok) throw new Error(r.why);
            if (!(as.player.x === 13 && as.player.y === 13)) throw new Error('field entry -> pos ' + as.player.x + ',' + as.player.y);
            await auTurn('ArrowUp');
            await tap('z'); await page.waitForTimeout(300);
            await tap('z'); await page.waitForTimeout(200);
            await tap('z'); await page.waitForTimeout(400); // A: CLIMB BACK
            await auDismiss(8); await auSettle(); as = await S();
            if (!(as.player.x === 13 && as.player.y === 11)) throw new Error('field exit -> pos ' + as.player.x + ',' + as.player.y);
            mark('field', true);
          } else {
            const r = await auDoor(13, 11, 'ArrowDown', null);
            as = await S();
            if (!r.ok) throw new Error(r.why);
            if (!(as.player.x === 13 && as.player.y === 11)) throw new Error('ch3 gate crossed?! pos ' + as.player.x + ',' + as.player.y);
            mark('field', true);
          }
        } catch (e) { mark('field', false, e.message); }
        /* the road home */
        try {
          as = await S();
          if (as.world.area !== 'barnOut') throw new Error('not at the farm: ' + as.world.area);
          const w = await auWalk(2, 1);
          if (!w.ok) throw new Error('walk to road: ' + JSON.stringify(w));
          await holdKey('ArrowUp', 120); await page.waitForTimeout(300); await auSettle(); as = await S();
          if (as.world.area !== 'yard') throw new Error('road back -> ' + as.world.area);
          const w2 = await auWalk(11, 6);
          if (!w2.ok) throw new Error('trapped after road return at ' + as.player.x + ',' + as.player.y);
          mark('return', true);
        } catch (e) { mark('return', false, e.message); }
      }
      const auCols = ['escape', 'house', 'road', 'barndoor', 'stairs', 'omadoor', 'green', 'field', 'return'];
      const auFailed = auCols.filter(c => cells[c] === 'FAIL');
      check('area audit ch.' + reg.ch + ' step ' + reg.step + ' (day ' + reg.day + '): every area entered and left on foot',
        auFailed.length === 0,
        landNote + ' | ' + auCols.map(c => c + '=' + (cells[c] || '?')).join(' ') + (notes.length ? ' | ' + notes.join(' ; ') : ''));
    }
  }

  /* ===== DIALOGUE CHOICE FIX (Nov 27, 2026) =====
     The audit found the dialogue UI reaches only choices 0/1: a third
     label renders in the line but can never be picked. Every dialogue
     with 3+ options is opened below through the real player path and
     its third (and further) options are picked with real inputs at
     human timing — cursor keys, the canvas tap, the touch deck, and a
     stubbed gamepad — and each pick's outcome is asserted. */
  const DS = () => page.evaluate(() => window.__hss.dlgState());
  const landCF = async (ch, step) => {
    const meta = await page.evaluate(() => window.__hss.ttMeta());
    const idx = meta.findIndex(m => m.ch === ch && m.step === step);
    await page.evaluate(i => window.__hss.ttLand(i), idx);
    await page.waitForTimeout(250);
    await dismissDialogue(15);
    await settle();
  };
  const placeCF = async (a, x, y, dir) => {
    await page.evaluate(([a2, x2, y2, d2]) => { window.__hss.gotoArea(a2, x2, y2); if (d2) player.dir = d2; }, [a, x, y, dir || null]);
    await page.waitForTimeout(180);
    await dismissDialogue(15); // an arrival narration, if one fires
    await settle();
  };
  const typeOut = async () => { // read the open dialogue to its choice point without choosing
    for (let i = 0; i < 40; i++) {
      const d = await DS();
      if (!d) return false;
      if (d.idx === d.lines - 1 && d.chars >= d.total) return true;
      await tap('z'); await page.waitForTimeout(110);
    }
    return false;
  };
  const chooseIdx = async (n) => { // pick option n of the open choice dialogue, real inputs
    const d = await DS();
    if (!d || !d.choice) return false;
    if (d.choice.length > 2) {
      for (let i = 0; i < n + 2; i++) { const cur = await DS(); if (!cur) return false; if (cur.sel === n) break; if (cur.sel > n) return false; await tap('ArrowDown'); await page.waitForTimeout(130); }
      const d2 = await DS();
      if (!d2 || d2.sel !== n) return false;
      await tap('z');
    } else if (n === 0) await tap('z');
    else if (n === 1) await tap('x');
    else return false;
    await page.waitForTimeout(350);
    return true;
  };
  const openChoice = async () => { await tap('z'); await page.waitForTimeout(300); return typeOut(); }; // A on the faced tile, then read to the choice

  /* the barn door: the list itself — cursor, wrap, B inert, NOT YET */
  await landCF(3, 1);
  await placeCF('barnOut', 13, 5, 'up');
  {
    const day0 = (await S()).day;
    check('choice fix: the barn door opens its dialogue on foot', await openChoice());
    let d = await DS();
    check('choice fix: the barn door lists all three options, cursor at the first', !!d && Array.isArray(d.choice) && d.choice.length === 3 && d.sel === 0, JSON.stringify(d && d.choice));
    await page.screenshot({ path: path.join(SHOTS, 'choice-list.png') });
    await tap('x'); await page.waitForTimeout(250); // B must not fire GO INSIDE by reflex
    d = await DS();
    check('choice fix: B is inert in a list (no accidental second option)', !!d && d.sel === 0 && (await S()).world.area === 'barnOut');
    check('choice fix: NOT YET (3rd) picked by cursor', await chooseIdx(2));
    s = await S();
    check('choice fix: NOT YET closes the door dialogue — no rest, no entry', s.mode === 'overworld' && s.world.area === 'barnOut' && s.day === day0, 'mode=' + s.mode + ' area=' + s.world.area + ' day=' + s.day);
    await openChoice();
    check('choice fix: GO INSIDE (2nd) picked by cursor', await chooseIdx(1));
    s = await S();
    check('choice fix: GO INSIDE enters the barn', s.world.area === 'barnIn' && s.player.x === 14 && s.player.y === 6, 'area=' + s.world.area + ' pos=' + s.player.x + ',' + s.player.y);
  }
  /* the barn door by touch: a tap on the third row picks it */
  await placeCF('barnOut', 13, 5, 'up');
  {
    const day0 = (await S()).day;
    await openChoice();
    const pt = await page.evaluate(() => {
      const r = document.getElementById('game').getBoundingClientRect();
      return { x: r.left + 80 / 160 * r.width, y: r.top + 92 / 144 * r.height }; // row 3's centre (panel y=60, bands from 62, pitch 12)
    });
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(350);
    s = await S();
    check('choice fix: tapping the third row picks NOT YET (touch)', s.mode === 'overworld' && s.world.area === 'barnOut' && s.day === day0, 'mode=' + s.mode + ' area=' + s.world.area);
  }
  /* the barn door by touch deck: stick down + the A button */
  await placeCF('barnOut', 13, 5, 'up');
  {
    await openChoice();
    await page.evaluate(() => { settings.stick = 'always'; applyStickPref(); });
    await page.waitForTimeout(200);
    const base = await page.evaluate(() => { const r = document.getElementById('stickBase').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(base.x, base.y); await page.mouse.down();
    await page.mouse.move(base.x, base.y + 34, { steps: 5 }); await page.waitForTimeout(250); await page.mouse.up();
    await page.waitForTimeout(200);
    const d = await DS();
    check('choice fix: the touch stick moves the cursor to GO INSIDE', !!d && d.sel === 1, 'sel=' + (d && d.sel));
    const btn = await page.evaluate(() => { const r = document.getElementById('btnA').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(btn.x, btn.y); await page.mouse.down(); await page.waitForTimeout(120); await page.mouse.up();
    await page.waitForTimeout(350);
    s = await S();
    check('choice fix: the deck A button confirms GO INSIDE', s.world.area === 'barnIn', 'area=' + s.world.area);
    await page.evaluate(() => { settings.stick = 'auto'; applyStickPref(); });
  }
  /* the barn door by gamepad: d-pad down + button A (stubbed pad) */
  await placeCF('barnOut', 13, 5, 'up');
  {
    await openChoice();
    await page.evaluate(() => { window.__fakePad = { buttons: Array.from({ length: 17 }, () => ({ pressed: false })), axes: [0, 0] }; navigator.getGamepads = () => [window.__fakePad]; });
    await page.evaluate(() => { window.__fakePad.buttons[13].pressed = true; });
    await page.waitForTimeout(200);
    await page.evaluate(() => { window.__fakePad.buttons[13].pressed = false; });
    await page.waitForTimeout(150);
    const d = await DS();
    check('choice fix: the gamepad d-pad moves the cursor', !!d && d.sel === 1, 'sel=' + (d && d.sel));
    await page.evaluate(() => { window.__fakePad.buttons[0].pressed = true; });
    await page.waitForTimeout(150);
    await page.evaluate(() => { window.__fakePad.buttons[0].pressed = false; navigator.getGamepads = undefined; });
    await page.waitForTimeout(300);
    s = await S();
    check('choice fix: the gamepad A button confirms GO INSIDE', s.world.area === 'barnIn', 'area=' + s.world.area);
  }
  /* the house door in the truck step (4 options): GO INSIDE is third */
  await landCF(3, 4);
  await placeCF('yard', 11, 4, 'up');
  {
    const day0 = (await S()).day;
    await openChoice();
    const d = await DS();
    check('choice fix: the truck-step door lists four options', !!d && !!d.choice && d.choice.length === 4, JSON.stringify(d && d.choice));
    check('choice fix: NOT YET (4th) picked by cursor', await chooseIdx(3));
    s = await S();
    check('choice fix: NOT YET at the truck door — no rest, no entry', s.mode === 'overworld' && s.world.area === 'yard' && s.day === day0, 'mode=' + s.mode + ' day=' + s.day);
    await openChoice();
    check('choice fix: GO INSIDE (3rd) picked by cursor at the truck door', await chooseIdx(2));
    s = await S();
    check('choice fix: GO INSIDE at the truck door enters the house', s.world.area === 'house' && s.player.x === 10 && s.player.y === 11, 'area=' + s.world.area + ' pos=' + s.player.x + ',' + s.player.y);
  }
  /* the house door, an ordinary chapter: NOT YET is third */
  await landCF(4, 0);
  await placeCF('yard', 11, 4, 'up');
  {
    const day0 = (await S()).day;
    await openChoice();
    check('choice fix: NOT YET (3rd) picked at the house door', await chooseIdx(2));
    s = await S();
    check('choice fix: NOT YET at the house door — still in the yard, same day', s.mode === 'overworld' && s.world.area === 'yard' && s.day === day0, 'mode=' + s.mode + ' day=' + s.day);
  }
  /* the planting gate (ch.6 step 5, gate satisfied): NOT YET is third */
  {
    await landCF(6, 5);
    const sv = await page.evaluate(() => window.__hss.debugSave());
    delete sv.world.flags.repotDay;
    sv.plants.forEach(p => { p.health = 0; });
    if (sv.company) { sv.company.stage = 3; sv.company.health = 0; }
    sv.field.tarp = sv.field.tarp.map(() => 3);
    sv.field.fenceSeg = sv.field.fenceSeg.map(() => 1);
    sv.cropRows.forEach((r, i) => { if (i < 7) r.mulched = true; });
    await page.evaluate(s2 => window.__hss.setSave(s2), sv);
    const gate = await page.evaluate(() => window.__hss.plantingGate());
    check('choice fix: the planting scenario satisfies the gate', Array.isArray(gate) && gate.length === 0, JSON.stringify(gate));
    const plantScenario = async () => { await page.evaluate(s2 => window.__hss.setSave(s2), JSON.parse(JSON.stringify(sv))); await placeCF('barnOut', 13, 13, 'up'); await openChoice(); };
    await plantScenario();
    check('choice fix: NOT YET (3rd) picked at the planting gate', await chooseIdx(2));
    s = await S();
    check('choice fix: NOT YET at the gate — still in the field, unplanted, step 5', s.mode === 'overworld' && s.world.step === 5 && !s.plants.some(p => p.row === 1), 'mode=' + s.mode + ' step=' + s.world.step);
    await plantScenario();
    check('choice fix: READ THE LIST (2nd) picked at the planting gate', await chooseIdx(1));
    s = await S();
    check('choice fix: READ THE LIST opens the list dialogue', s.mode === 'dialogue', 'mode=' + s.mode);
    await dismissDialogue(10);
    await plantScenario();
    check('choice fix: PLANTING DAY (1st) picked at the planting gate', await chooseIdx(0));
    await dismissDialogue(15); await settle();
    s = await S();
    check('choice fix: PLANTING DAY plants row 1 and moves the chapter on', s.world.step === 6 && s.plants.some(p => p.row === 1), 'step=' + s.world.step);
  }
  /* the greenhouse stove (3 options): LEAVE IT third, the vent second */
  await landCF(6, 1);
  {
    await walkTo(10, 4); await holdKey('ArrowUp', 120); await page.waitForTimeout(150); await settle();
    const vent0 = (await S()).field.vent, lit0 = (await S()).world.flags.heaterLit;
    await openChoice();
    const d = await DS();
    check('choice fix: the stove lists three options', !!d && !!d.choice && d.choice.length === 3, JSON.stringify(d && d.choice));
    check('choice fix: LEAVE IT (3rd) picked at the stove', await chooseIdx(2));
    s = await S();
    check('choice fix: LEAVE IT at the stove changes nothing', s.mode === 'overworld' && s.field.vent === vent0 && s.world.flags.heaterLit === lit0, 'vent=' + s.field.vent + ' lit=' + s.world.flags.heaterLit);
    await openChoice();
    check('choice fix: the vent (2nd) picked at the stove', await chooseIdx(1));
    await dismissDialogue(6);
    s = await S();
    check('choice fix: the vent toggles from the list', s.field.vent === !vent0, 'vent=' + s.field.vent + ' was ' + vent0);
  }
  /* the greenhouse benches with the Company in (4 options) */
  {
    await page.evaluate(() => window.__hss.giveDirt(2));
    await walkTo(3, 2); await holdKey('ArrowUp', 120); await page.waitForTimeout(150); await settle();
    await openChoice();
    const d = await DS();
    check('choice fix: the benches list four options with the Company in', !!d && !!d.choice && d.choice.length === 4, JSON.stringify(d && d.choice));
    const dirt0 = (await S()).goodDirt;
    check('choice fix: JUST LOOK (4th) picked at the benches', await chooseIdx(3));
    s = await S();
    check('choice fix: JUST LOOK spends nothing', s.mode === 'overworld' && s.goodDirt === dirt0 && !(s.company && s.company.dirtFed), 'dirt=' + s.goodDirt);
    await openChoice();
    check('choice fix: FEED THE COMPANY (3rd) picked at the benches', await chooseIdx(2));
    await dismissDialogue(6);
    s = await S();
    check('choice fix: FEED THE COMPANY spends a dirt and feeds them', s.goodDirt === dirt0 - 1 && !!(s.company && s.company.dirtFed), 'dirt=' + s.goodDirt + ' fed=' + (s.company && s.company.dirtFed));
  }
  /* the fence valve (3 options): LEAVE IT is third */
  await landCF(6, 7);
  await placeCF('barnOut', 5, 13, 'up');
  {
    await openChoice();
    const d = await DS();
    check('choice fix: the fence valve lists three options', !!d && !!d.choice && d.choice.length === 3, JSON.stringify(d && d.choice));
    const proj0 = (await S()).world.proj, wet0 = (await S()).rows.filter(r => r.watered).length;
    check('choice fix: LEAVE IT (3rd) picked at the fence valve', await chooseIdx(2));
    s = await S();
    check('choice fix: LEAVE IT at the valve — no project spent, no rows watered', s.mode === 'overworld' && s.world.proj === proj0 && s.rows.filter(r => r.watered).length === wet0, 'proj=' + s.world.proj);
  }
  /* the field row menu (a built list): LEAVE IT last, WATER mid-list */
  await landCF(11, 0);
  // the landing's dawn may have seeded a lane weed on Frank's tile or
  // the row's crop tile — pulling it (correctly) pre-empts the menu,
  // so clear the field's weeds for this scenario (yard weeds stay)
  await page.evaluate(() => { const sv = __hss.debugSave(); sv.weeds = (sv.weeds || []).filter(w => w.area !== 'field'); __hss.setSave(sv); });
  {
    const st = await S();
    const rn = [4, 5, 6, 7, 8, 9, 10, 11, 12].find(r => (st.rows[r - 1] && (st.rows[r - 1].bushCount || 0) > 0) || st.plants.some(p => p.row === r && !p.memorial && !p.gone));
    // vertical rows (Part 2, Nov 28, 2026): stand in row rn's lane
    // (x = 2rn) at mid-field and face its crop column (x = 2rn-1)
    await placeCF('barnOut', 2 * rn, 14, 'left');
    await openChoice();
    const d = await DS();
    check('choice fix: the row menu is a list of 3+ options', !!d && !!d.choice && d.choice.length >= 3, JSON.stringify(d && d.choice));
    const leaveIdx = d.choice.length - 1, waterIdx = d.choice.findIndex(l => l.indexOf('WATER') === 0);
    check('choice fix: LEAVE IT (last) picked in the row menu', await chooseIdx(leaveIdx));
    s = await S();
    check('choice fix: LEAVE IT in the row menu closes it untouched', s.mode === 'overworld' && s.rows[rn - 1].watered === st.rows[rn - 1].watered, 'mode=' + s.mode);
    await openChoice();
    check('choice fix: WATER THE ROW picked in the row menu', waterIdx >= 0 && await chooseIdx(waterIdx));
    await dismissDialogue(6);
    s = await S();
    check('choice fix: the row is watered from the list', s.rows[rn - 1].watered === true, 'row ' + rn + ' watered=' + s.rows[rn - 1].watered);
  }
  /* tree depth (Daniel's playtest, Nov 28, 2026: 'you render on top of
     trees when you go behind them'): the canopies now depth-sort with
     the actors. Sampled from the canvas itself — Frank's cap green and
     shirt blue are the markers: behind a tree, neither shows at his
     head/chest; in front, his cap paints over the canopy. */
  {
    const pxAt = async (gx, gy) => page.evaluate(([x, y]) => {
      const c = document.getElementById('game'), g = c.getContext('2d'), S = c.width / 160;
      const d = g.getImageData(Math.round(x * S), Math.round(y * S), 1, 1).data;
      return [d[0], d[1], d[2]];
    }, [gx, gy]);
    const CAP = [45, 165, 61], SHIRT = [39, 116, 231];
    const samePx = (a, b) => !!a && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
    const frankPts = () => page.evaluate(() => ({ cap: [player.px - camX + 8, player.py - camY - 5], chest: [player.px - camX + 8, player.py - camY + 6] }));
    const placeForTree = async (a2, tx, ty) => {
      await page.evaluate(([a, x, y]) => { window.__hss.gotoArea(a, x, y); player.dir = 'down'; alvin.tx = x + 3; alvin.ty = y; syncPixels(alvin); }, [a2, tx, ty]);
      await page.waitForTimeout(350);
    };
    await placeForTree('yard', 4, 5); // north of the yard tree at (4,6): behind it
    let pts = await frankPts();
    const bCap = await pxAt(pts.cap[0], pts.cap[1]), bChest = await pxAt(pts.chest[0], pts.chest[1]);
    check('tree depth: behind the yard tree, the canopy covers Frank', !samePx(bCap, CAP) && !samePx(bChest, SHIRT), 'cap=' + bCap + ' chest=' + bChest);
    await placeForTree('yard', 4, 7); // south of it: in front
    pts = await frankPts();
    const fCap = await pxAt(pts.cap[0], pts.cap[1]);
    check('tree depth: in front of the yard tree, Frank covers the canopy', samePx(fCap, CAP), 'cap=' + fCap);
    await placeForTree('barnOut', 5, 16); // north of the south pine line: behind it
    pts = await frankPts();
    const pCap = await pxAt(pts.cap[0], pts.cap[1]);
    check('tree depth: behind the Berryhill pine line, the canopy covers Frank', !samePx(pCap, CAP), 'cap=' + pCap);
    await placeForTree('barnOut', 5, 1); // south of the north pine line: in front
    pts = await frankPts();
    const pfCap = await pxAt(pts.cap[0], pts.cap[1]);
    check('tree depth: in front of the pine line, Frank covers the canopy', samePx(pfCap, CAP), 'cap=' + pfCap);
  }
  /* the wine measures, batch two in ch.10 (7 options, windowed) */
  {
    await landCF(10, 2);
    const sv = await page.evaluate(() => window.__hss.debugSave());
    sv.world.ch = 10; sv.world.step = 3; sv.wine.jar = null;
    await page.evaluate(s2 => window.__hss.setSave(s2), sv);
    const wineScenario = async () => { await page.evaluate(s2 => window.__hss.setSave(s2), JSON.parse(JSON.stringify(sv))); await placeCF('barnIn', 10, 2, 'up'); await openChoice(); };
    await wineScenario();
    const d = await DS();
    check('choice fix: batch two lists seven measures', !!d && !!d.choice && d.choice.length === 7, JSON.stringify(d && d.choice));
    check('choice fix: A FLOOD (7th, past the window) picked', await chooseIdx(6));
    await dismissDialogue(8);
    s = await S();
    check('choice fix: the flood measure starts the jar at 1.35', !!s.wine.jar && Math.abs(s.wine.jar.index - 1.35) < 0.001, 'index=' + (s.wine.jar && s.wine.jar.index));
    await wineScenario();
    check('choice fix: A MEASURE (3rd) picked for batch two', await chooseIdx(2));
    await dismissDialogue(8);
    s = await S();
    check('choice fix: the measure starts the jar at 0.55', !!s.wine.jar && Math.abs(s.wine.jar.index - 0.55) < 0.001, 'index=' + (s.wine.jar && s.wine.jar.index));
  }
  /* the wine measures in the Long Tending (5 options) */
  {
    await landCF(11, 0);
    const yr = (await S()).year;
    const sv = await page.evaluate(() => window.__hss.debugSave());
    sv.wine.jar = null; sv.wine.poundsByYear[yr] = 25;
    await page.evaluate(s2 => window.__hss.setSave(s2), sv);
    const wineScenario = async () => { await page.evaluate(s2 => window.__hss.setSave(s2), JSON.parse(JSON.stringify(sv))); await placeCF('barnIn', 10, 2, 'up'); await openChoice(); };
    await wineScenario();
    const d = await DS();
    check('choice fix: the Long Tending kitchen lists five measures', !!d && !!d.choice && d.choice.length === 5, JSON.stringify(d && d.choice));
    check('choice fix: THE LESSON (3rd) picked in the Long Tending', await chooseIdx(2));
    await dismissDialogue(8);
    s = await S();
    check('choice fix: the lesson starts the jar at 0.65', !!s.wine.jar && Math.abs(s.wine.jar.index - 0.65) < 0.001, 'index=' + (s.wine.jar && s.wine.jar.index));
    await wineScenario();
    check('choice fix: A GENEROUS CUP (5th) picked in the Long Tending', await chooseIdx(4));
    await dismissDialogue(8);
    s = await S();
    check('choice fix: the generous cup starts the jar at 1.00', !!s.wine.jar && Math.abs(s.wine.jar.index - 1.0) < 0.001, 'index=' + (s.wine.jar && s.wine.jar.index));
  }
  /* the house tray (3 options): NOT NOW is third */
  {
    await landCF(2, 1);
    const sv = await page.evaluate(() => window.__hss.debugSave());
    sv.tray.ready = true; sv.tray.n = 3;
    await page.evaluate(s2 => window.__hss.setSave(s2), sv);
    await placeCF('house', 1, 2, 'up');
    await openChoice();
    const d = await DS();
    check('choice fix: the tray lists three options', !!d && !!d.choice && d.choice.length === 3, JSON.stringify(d && d.choice));
    check('choice fix: NOT NOW (3rd) picked at the tray', await chooseIdx(2));
    s = await S();
    check('choice fix: NOT NOW at the tray leaves the sprouts be', s.mode === 'overworld' && s.tray.n === 3, 'mode=' + s.mode + ' tray=' + s.tray.n);
    await openChoice();
    check('choice fix: POT UP A SPROUT (1st) picked at the tray', await chooseIdx(0));
    await dismissDialogue(8);
    s = await S();
    check('choice fix: a sprout is potted up from the list', s.tray.n < 3, 'tray=' + s.tray.n);
  }
  /* the barn shelf in the carry chapter (3 options): NOT NOW is third */
  {
    await landCF(3, 7);
    await placeCF('barnIn', 1, 2, 'up');
    await openChoice();
    const d = await DS();
    check('choice fix: the office shelf lists three options', !!d && !!d.choice && d.choice.length === 3, JSON.stringify(d && d.choice));
    check('choice fix: NOT NOW (3rd) picked at the office shelf', await chooseIdx(2));
    s = await S();
    check('choice fix: NOT NOW at the shelf — the plants stay in the office', s.mode === 'overworld' && s.plants.some(p => p.location === 'OFFICE' && !p.memorial), 'mode=' + s.mode);
    await openChoice();
    check('choice fix: WATER THEM HERE (2nd) picked at the office shelf', await chooseIdx(1));
    await dismissDialogue(8);
    s = await S();
    check('choice fix: the office plants are watered from the list', s.plants.filter(p => p.location === 'OFFICE' && !p.memorial).every(p => p.watered), '');
  }
  /* the frost watch (a built list, up to 8): LEAVE IT UNSET is last */
  {
    await landCF(9, 2);
    await placeCF('barnOut', 13, 13, 'up');
    const st = await S();
    const rowsWith = [1, 2, 3, 4, 5, 6, 7].filter(r => (st.rows[r - 1] && (st.rows[r - 1].bushCount || 0) > 0) || st.plants.some(p => p.row === r && !p.memorial && !p.gone));
    const watch0 = await page.evaluate(() => G.save.world.flags.watchTonight);
    await openChoice();
    const d = await DS();
    check('choice fix: the frost watch lists every row plus LEAVE IT UNSET', !!d && !!d.choice && d.choice.length === rowsWith.length + 1 && d.choice.length >= 4, JSON.stringify(d && d.choice));
    check('choice fix: LEAVE IT UNSET (last) picked at the frost gate', await chooseIdx(d.choice.length - 1));
    check('choice fix: the climb-back offer follows', await typeOut());
    await tap('z'); await page.waitForTimeout(400); await settle();
    s = await S();
    const watch1 = await page.evaluate(() => G.save.world.flags.watchTonight);
    check('choice fix: LEAVE IT UNSET keeps the watch and Frank climbs out', s.player.x === 13 && s.player.y === 11 && watch1 === watch0, 'pos=' + s.player.x + ',' + s.player.y + ' watch=' + watch1);
    await placeCF('barnOut', 13, 13, 'up');
    await openChoice();
    check('choice fix: WATCH ROW (3rd) picked at the frost gate', await chooseIdx(2));
    check('choice fix: the watch confirmation reads out', await typeOut());
    await tap('z'); await page.waitForTimeout(300); // close the confirmation: the climb-back offer chains behind it
    check('choice fix: the climb-back offer follows the watch', await typeOut());
    await tap('z'); await page.waitForTimeout(400); await settle();
    s = await S();
    const watch2 = await page.evaluate(() => G.save.world.flags.watchTonight);
    check('choice fix: the frost watch is set to the third row and Frank climbs out', watch2 === rowsWith[2] && s.player.x === 13 && s.player.y === 11, 'watch=' + watch2 + ' expect=' + rowsWith[2]);
  }

  /* the barn door in ch.7: NOT YET third; the nested watch list (4) */
  await landCF(7, 0);
  await placeCF('barnOut', 13, 5, 'up');
  {
    const day0 = (await S()).day;
    await openChoice();
    check('choice fix: ch.7 barn door NOT YET (3rd) picked', await chooseIdx(2));
    s = await S();
    check('choice fix: ch.7 NOT YET — no watch dialogue, no rest', s.mode === 'overworld' && s.world.area === 'barnOut' && s.day === day0, 'mode=' + s.mode + ' day=' + s.day);
    // REST opens the watch list: THE FIELD ROWS is third
    await openChoice();
    check('choice fix: ch.7 REST opens the watch list', await chooseIdx(0));
    check('choice fix: the watch list types out', await typeOut());
    const d = await DS();
    check('choice fix: the watch list has four options', !!d && !!d.choice && d.choice.length === 4, JSON.stringify(d && d.choice));
    check('choice fix: THE FIELD ROWS (3rd) picked in the watch list', await chooseIdx(2));
    await dismissDialogue(25); await settle();
    s = await S();
    const wr = await page.evaluate(() => G.save.world.watchRow);
    check('choice fix: the watch is set to the field rows and the night passes', wr === 'ROWS' && s.day === day0 + 1, 'watchRow=' + wr + ' day=' + s.day);
    // NO WATCH is fourth: clear a set watch with it
    await page.evaluate(() => window.__hss.setWatch('ROW1'));
    await placeCF('barnOut', 13, 5, 'up');
    const day1 = (await S()).day;
    await openChoice();
    await chooseIdx(0);
    await typeOut();
    check('choice fix: NO WATCH (4th) picked in the watch list', await chooseIdx(3));
    await dismissDialogue(25); await settle();
    s = await S();
    const wr2 = await page.evaluate(() => G.save.world.watchRow);
    check('choice fix: NO WATCH clears the watch and the night passes', wr2 === null && s.day === day1 + 1, 'watchRow=' + wr2 + ' day=' + s.day);
  }

  // ================================================================
  // PART 2 (Nov 28, 2026) — VERTICAL FIELD ROWS + WEED PATCHES
  // BETWEEN THE ROWS. The twelve rows run north–south: row rn's crop
  // column is x = 2rn-1, the walking lane to its east is x = 2rn,
  // and the lanes grow weed patches under the yard loop's rules.
  // ================================================================
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__hss, null, { timeout: 8000 });
  await page.waitForTimeout(400);
  const p2Calm = async () => { // tap through cards/dialogues to the overworld
    for (let i = 0; i < 40; i++) { const st = await S(); if (st.mode === 'overworld') return true; await tap('z'); await page.waitForTimeout(130); }
    return (await S()).mode === 'overworld';
  };
  const p2meta = await page.evaluate(() => { window.__hss.ttReset(); window.__hss.ttBuildSync(); return window.__hss.ttMeta(); });
  const p2geo = await page.evaluate(() => {
    const H = window.__hss, out = { rows: [], pos: [] };
    for (const [x, y] of [[1, 13], [2, 13], [3, 13], [4, 15], [23, 16], [24, 16], [13, 12], [13, 17]]) out.rows.push(H.fieldRowAt(x, y));
    for (let rn = 1; rn <= 12; rn++) { const a = H.rowBushPos(rn, 0), b = H.rowBushPos(rn, 3), c = H.rowBushPos(rn, 4); out.pos.push([a.x, a.y, b.x, b.y, c.x, c.y]); }
    return out;
  });
  check('vertical rows: a field tile\'s row comes from its column', JSON.stringify(p2geo.rows) === JSON.stringify([1, 1, 2, 2, 12, 12, 0, 0]), JSON.stringify(p2geo.rows));
  check('vertical rows: bushes stand down their column, then spill into the lane', p2geo.pos.every((p, i) => p[0] === 2 * (i + 1) - 1 && p[1] === 13 && p[2] === p[0] && p[3] === 16 && p[4] === 2 * (i + 1) && p[5] === 13), JSON.stringify(p2geo.pos[0]) + ' … ' + JSON.stringify(p2geo.pos[11]));
  const p2idx = p2meta.findIndex(m => m.ch === 10 && m.step === 2);
  check('vertical rows: a harvest-morning landing exists', p2idx >= 0, 'idx=' + p2idx);
  await page.evaluate(i => window.__hss.ttLand(i), p2idx);
  await page.waitForTimeout(300);
  await p2Calm(); await settle();
  await page.evaluate(() => window.__hss.gotoArea('barnOut', 13, 11));
  await page.waitForTimeout(200); await settle();
  await walkTo(13, 11);
  await holdKey('ArrowDown', 70); await page.waitForTimeout(120); // face the gate
  for (let i = 0; i < 10; i++) { const st = await S(); if (st.player.y >= 13) break; await tap('z'); await page.waitForTimeout(250); } // the gate dialogue -> ENTER THE FIELD
  await settle();
  s = await S();
  check('vertical rows: Frank enters the field at the gate', s.world.area === 'barnOut' && s.player.x === 13 && s.player.y === 13, JSON.stringify(s.player));
  // Row 1's menu, faced from its lane: the header names ROW 1
  await walkTo(2, 14);
  await holdKey('ArrowLeft', 70); await page.waitForTimeout(120); // face the crop column
  await tap('z'); await page.waitForTimeout(350);
  let p2dlg = await page.evaluate(() => window.__hss.dlgLines());
  check('vertical rows: facing row 1\'s column opens the ROW 1 menu', p2dlg.length > 0 && p2dlg[0].text.indexOf('ROW 1:') === 0, p2dlg.length ? p2dlg[0].text : 'no dialogue');
  // choose the first option — HARVEST THE ROW, at the harvest step
  for (let i = 0; i < 6; i++) { const d = await page.evaluate(() => window.__hss.dlgState()); if (!d || d.chars >= d.total) break; await tap('z'); await page.waitForTimeout(150); }
  await tap('z'); await page.waitForTimeout(400); // A on the first option
  await dismissDialogue(25); await settle();
  const p2harv = await page.evaluate(() => ({ hy: G.save.cropRows[0].harvestedYear, yr: seasonOf(G.save.day).year }));
  check('vertical rows: row 1 harvests through its column menu', p2harv.hy === p2harv.yr, JSON.stringify(p2harv));
  // weed patches spawn in the lanes, and only there
  await page.evaluate(() => window.__hss.setWeeds([]));
  await page.evaluate(() => window.__hss.spawnFieldWeeds(8));
  const p2w = await page.evaluate(() => G.save.weeds.filter(w => w.area === 'field'));
  check('field weeds: patches spawn only in the lanes between rows', p2w.length >= 4 && p2w.every(w => w.x % 2 === 0 && w.x >= 2 && w.x <= 24 && w.y >= 13 && w.y <= 16 && !(w.x === 24 && w.y === 16)), JSON.stringify(p2w));
  // dawn itself seeds the lanes once the field is planted
  await page.evaluate(() => window.__hss.setWeeds([]));
  await page.evaluate(() => window.__hss.advanceDay());
  await page.waitForTimeout(300); await p2Calm(); await settle();
  const p2w2 = await page.evaluate(() => G.save.weeds.filter(w => w.area === 'field').length);
  check('field weeds: dawn seeds the lanes once the field is planted', p2w2 > 0, 'field weeds after dawn=' + p2w2);
  // Frank pulls a lane patch on foot, for compost
  await page.evaluate(() => window.__hss.setWeeds([{ x: 6, y: 14, deep: false, area: 'field' }]));
  const p2compost0 = await page.evaluate(() => G.save.compost);
  await page.evaluate(() => window.__hss.gotoArea('barnOut', 13, 13));
  await page.waitForTimeout(200); await settle();
  await walkTo(6, 13); // the head of row 3's lane, on foot through the field
  await holdKey('ArrowDown', 70); await page.waitForTimeout(120); // face the patch
  await tap('z'); await page.waitForTimeout(200); await tap('z'); await page.waitForTimeout(300); // pull it (a held press, human timing)
  await dismissDialogue(6); await settle();
  const p2pull = await page.evaluate(() => ({ compost: G.save.compost, left: G.save.weeds.filter(w => w.area === 'field').length }));
  check('field weeds: Frank pulls a lane patch on foot for compost', p2pull.compost === p2compost0 + 1 && p2pull.left === 0, JSON.stringify(p2pull) + ' compost0=' + p2compost0);

  // ================= THE JOURNEY — STAGE 1 (Nov 28, 2026) =================
  let j = null;
  // The real player path: title -> NEW GAME -> character select ->
  // ZOEY leads -> HOPE's rescue on foot -> the tutorial doe -> the
  // rescue log in the register -> the pause screen's count.
  await page.evaluate(() => localStorage.removeItem('hss-save-v1'));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__hss, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  await tap('Enter'); // NEW GAME (no save: straight to character select)
  await page.waitForTimeout(250);
  s = await S();
  check('journey: NEW GAME opens character select', s.mode === 'charselect', s.mode);
  await page.screenshot({ path: path.join(SHOTS, 'journey-charselect.png') });
  await tap('ArrowDown'); // ZOEY
  await tap('Enter');
  await page.waitForTimeout(300);
  s = await S();
  check('journey: the intro plays for the chosen lead', s.mode === 'dialogue', s.mode);
  await dismissDialogue(10);
  j = await page.evaluate(() => window.__hss.journeyState());
  check('journey: ZOEY leads, twelve still out', !!j && j.lead === 'zoey' && j.stillOut === 12 && j.wagon.length === 0, JSON.stringify(j));
  // HOPE's rescue, at the bench (her pot is (12,10)): warp poses
  // Frank one tile south — the suite's own idiom — and the last step
  // and the interaction are real inputs (the greedy walker cannot
  // route around the bench from the north)
  await page.evaluate(() => window.__hss.warp(12, 12));
  await holdKey('ArrowUp', 300); await page.waitForTimeout(150);
  await tap('z'); await page.waitForTimeout(300);
  await dismissDialogue(10);
  j = await page.evaluate(() => window.__hss.journeyState());
  const hopeLocJ = await page.evaluate(() => G.save.plants.find(p => p.name === 'HOPE').location);
  check('journey: HOPE rides in the wagon', !!j && j.wagon.join() === 'HOPE' && j.stillOut === 11 && hopeLocJ === 'WAGON', JSON.stringify(j) + ' loc=' + hopeLocJ);
  s = await S();
  check('journey: the doe comes for the berries', s.deerPresent === true, 'deerPresent=' + s.deerPresent);
  // the tutorial fight, at the deer's tile (18,8), driven by real inputs
  await page.evaluate(() => window.__hss.warp(18, 10));
  await holdKey('ArrowUp', 300); await page.waitForTimeout(150);
  await tap('z'); await page.waitForTimeout(300); // the doe dialogue
  await tap('z'); await page.waitForTimeout(500); // into the trial
  s = await S();
  check('journey: the tutorial trial opens', s.mode === 'trial' && !!s.trial && s.trial.foe === 'DEER', 'mode=' + s.mode + ' foe=' + (s.trial && s.trial.foe));
  // BARK every round: 8 pressure a hit against the doe's 30, and her
  // stomp takes 4 off Alvin's 30 — a straight trade Alvin wins
  for (let turn = 0; turn < 120; turn++) {
    s = await S();
    if (!s.trial || s.mode !== 'trial') break;
    if (s.trial.phase === 'menu') await tap('z');
    else if (s.trial.phase === 'moves') { await tap('z'); } // BARK — first in Alvin's satchel on the road
    else if (s.trial.phase === 'bag') { await tap('z'); }
    else if (s.trial.phase === 'plants') { await tap('z'); }
    else await page.waitForTimeout(300);
  }
  await page.waitForTimeout(600);
  await dismissDialogue(20);
  j = await page.evaluate(() => window.__hss.journeyState());
  s = await S();
  check('journey: the tutorial is won, the yard is safe', !!j && j.tutorialWon === true && s.deerBeaten === true, JSON.stringify(j) + ' deerBeaten=' + s.deerBeaten);
  // the rescue log, from the porch journal on foot
  await page.evaluate(() => window.__hss.warp(11, 6));
  await tap('ArrowUp'); await page.waitForTimeout(250);
  await tap('z'); await page.waitForTimeout(250); // the register (list)
  await tap('ArrowUp'); await page.waitForTimeout(150); // the header row
  await tap('z'); await page.waitForTimeout(250); // the index
  const rescueIdx = await page.evaluate(() => regIndexEntries().findIndex(e => e.kind === 'rescue'));
  check('journey: the register index carries the rescue log', rescueIdx >= 0, 'idx=' + rescueIdx);
  for (let i = 0; i < rescueIdx; i++) await tap('ArrowDown');
  await tap('z'); await page.waitForTimeout(250);
  s = await S();
  check('journey: the rescue log opens', s.register.view === 'rescue', s.register.view);
  await page.screenshot({ path: path.join(SHOTS, 'journey-rescue-log.png') });
  await tap('x'); await page.waitForTimeout(200); // back to the index
  await tap('x'); await page.waitForTimeout(200); // back to the list
  await tap('x'); await page.waitForTimeout(200); // out of the register
  s = await S();
  check('journey: register closes back to the yard', s.mode === 'overworld', s.mode);
  // the pause screen carries the count (screenshot evidence)
  await tap('p'); await page.waitForTimeout(300);
  s = await S();
  check('journey: pause opens over the yard', s.mode === 'menu', s.mode);
  await page.screenshot({ path: path.join(SHOTS, 'journey-pause.png') });
  await tap('x'); await page.waitForTimeout(200);
  // a second lead, quickly: FRANK
  await page.evaluate(() => localStorage.removeItem('hss-save-v1'));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__hss, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  await tap('Enter'); await page.waitForTimeout(200); // charselect
  await tap('Enter'); await page.waitForTimeout(300); // FRANK
  await dismissDialogue(10);
  j = await page.evaluate(() => window.__hss.journeyState());
  check('journey: FRANK can lead too', !!j && j.lead === 'frank' && j.stillOut === 12, JSON.stringify(j));


  // ================= THE JOURNEY — STAGE 2 (Nov 28, 2026) =================
  // Continues the FRANK journey from Stage 1: the road east through
  // R1–R3 — wild fights, five rescues, three bosses, a rest stop.
  async function fightJourney(cycle) {
    let lastP = -1, stall = 0, ci = 0;
    for (let turn = 0; turn < 220; turn++) {
      s = await S();
      if (!s.trial || s.mode !== 'trial') break;
      const t = s.trial;
      if (t.phase === 'menu') {
        const jn = await page.evaluate(() => window.__hss.journeyState());
        if (t.vigor <= 10 && jn && jn.berries > 0) { await tap('ArrowDown'); await tap('z'); } // BAG a berry
        else await tap('z'); // FIGHT
      } else if (t.phase === 'moves') {
        if (t.pressure === lastP) stall++; else { stall = 0; lastP = t.pressure; }
        if (stall > 14) { ci = (ci + 1) % cycle.length; stall = 0; }
        let idx = cycle[ci % cycle.length];
        if (t.vigor <= 8 && idx !== 1) idx = 1; // GUARD only in desperation (index 1 in his satchel)
        if (idx >= 2) await tap('ArrowDown');
        if (idx % 2 === 1) await tap('ArrowRight');
        await tap('z');
      } else if (t.phase === 'bag') { await tap('z'); }
      else if (t.phase === 'plants') { await tap('x'); }
      else await page.waitForTimeout(300);
    }
    await page.waitForTimeout(600);
    await dismissDialogue(24);
  }
  const areaJ = () => page.evaluate(() => G.save.world.area);
  async function awaitTrial() { // advance whatever dialogue bars the trial, patiently
    for (let i = 0; i < 14; i++) {
      s = await S();
      if (s.mode === 'trial') return true;
      if (s.mode === 'dialogue') await tap('z');
      await page.waitForTimeout(320);
    }
    return (await S()).mode === 'trial';
  }
  // HOPE + the tutorial, quickly (the Stage 1 idiom), then east
  await page.evaluate(() => window.__hss.warp(12, 12));
  await holdKey('ArrowUp', 300); await page.waitForTimeout(150);
  await tap('z'); await page.waitForTimeout(300); await dismissDialogue(10);
  await page.evaluate(() => window.__hss.warp(18, 10));
  await holdKey('ArrowUp', 300); await page.waitForTimeout(150);
  await tap('z'); await page.waitForTimeout(300); await tap('z'); await page.waitForTimeout(500);
  await fightJourney([0]);
  j = await page.evaluate(() => window.__hss.journeyState());
  check('journey s2: tutorial won on the road east', !!j && j.tutorialWon === true && j.wagon.join() === 'HOPE', JSON.stringify(j));
  // the yard gate, walked: the road begins
  await page.evaluate(() => window.__hss.warp(11, 15));
  await holdKey('ArrowDown', 900); await page.waitForTimeout(300);
  check('journey s2: the gate walks to the towpath', (await areaJ()) === 'towpath', await areaJ());
  await page.screenshot({ path: path.join(SHOTS, 'journey-towpath.png') });
  // a wild weed-mat on the towpath (step-on trigger at (12,6))
  await page.evaluate(() => window.__hss.warp(12, 7));
  await holdKey('ArrowUp', 300); await page.waitForTimeout(400);
  await awaitTrial(); // the wild dialogue into the trial
  s = await S();
  check('journey s2: a wild trial ambushes on the towpath', s.mode === 'trial' && !!s.trial && s.trial.foe === 'WEEDS', 'mode=' + s.mode);
  await fightJourney([0]);
  j = await page.evaluate(() => window.__hss.journeyState());
  check('journey s2: the wild fight pays XP', !!j && j.alvin.xp >= 35, JSON.stringify(j && j.alvin));
  // LAMPLIGHT, a plain rescue in the lock-keeper's garden
  await page.evaluate(() => window.__hss.gotoArea('towpath', 19, 3));
  await holdKey('ArrowUp', 300); await page.waitForTimeout(200);
  await tap('z'); await page.waitForTimeout(300); await dismissDialogue(10);
  j = await page.evaluate(() => window.__hss.journeyState());
  check('journey s2: LAMPLIGHT rides in the wagon', !!j && j.wagon.includes('LAMPLIGHT') && j.stillOut === 10, JSON.stringify(j && j.wagon));
  // PATIENCE, behind the Choke
  await page.evaluate(() => window.__hss.warp(7, 7));
  await holdKey('ArrowUp', 300); await page.waitForTimeout(150);
  await tap('z'); await page.waitForTimeout(300); await dismissDialogue(6);
  await awaitTrial();
  s = await S();
  check('journey s2: the Choke bars PATIENCE', s.mode === 'trial' && !!s.trial && s.trial.kind === 'choke' && s.trial.foe === 'WEEDS', 'mode=' + s.mode + ' kind=' + (s.trial && s.trial.kind));
  await fightJourney([0]);
  j = await page.evaluate(() => window.__hss.journeyState());
  check('journey s2: PATIENCE rescued, the Choke beaten', !!j && j.wagon.includes('PATIENCE') && j.bosses.choke === true, JSON.stringify(j));
  // the lock-keeper's porch: rest (day count, berries, full HP)
  await page.evaluate(() => window.__hss.warp(4, 11));
  await holdKey('ArrowUp', 300); await page.waitForTimeout(150);
  await tap('z'); await page.waitForTimeout(400); await dismissDialogue(4); // the rest lines
  await tap('z'); await page.waitForTimeout(500); await dismissDialogue(10); // choose REST, then the morning lines
  j = await page.evaluate(() => window.__hss.journeyState());
  check('journey s2: resting advances the day and fills the basket', !!j && j.days === 2 && j.berries === 3 && j.alvin.hp === 26 + j.alvin.level * 4, JSON.stringify(j));
  check('journey s2: Alvin has grown (tutorial + wild + boss XP)', !!j && j.alvin.level === 2, JSON.stringify(j && j.alvin));
  // east to the Flats, on foot
  await page.evaluate(() => window.__hss.warp(23, 10));
  await holdKey('ArrowRight', 900); await page.waitForTimeout(300);
  check('journey s2: the towpath walks east to the flats', (await areaJ()) === 'flats', await areaJ());
  await page.screenshot({ path: path.join(SHOTS, 'journey-flats.png') });
  // MERCY, behind the Thirst (the alley at x20, then west along the backs)
  await page.evaluate(() => window.__hss.gotoArea('flats', 20, 5));
  await holdKey('ArrowUp', 750); await page.waitForTimeout(200);
  await holdKey('ArrowLeft', 560); await page.waitForTimeout(200);
  await tap('z'); await page.waitForTimeout(300); await dismissDialogue(6);
  await awaitTrial();
  s = await S();
  check('journey s2: the Thirst bars MERCY', s.mode === 'trial' && !!s.trial && s.trial.kind === 'thirst', 'mode=' + s.mode + ' kind=' + (s.trial && s.trial.kind));
  await fightJourney([0]);
  j = await page.evaluate(() => window.__hss.journeyState());
  check('journey s2: MERCY rescued, the Thirst beaten', !!j && j.wagon.includes('MERCY') && j.bosses.thirst === true, JSON.stringify(j));
  // east to the River Crossing, on foot
  await page.evaluate(() => window.__hss.warp(23, 9));
  await holdKey('ArrowRight', 900); await page.waitForTimeout(300);
  check('journey s2: the flats walk east to the crossing', (await areaJ()) === 'crossing', await areaJ());
  await page.screenshot({ path: path.join(SHOTS, 'journey-crossing.png') });
  // ADMIRAL, a plain rescue on the far bank
  await page.evaluate(() => window.__hss.gotoArea('crossing', 17, 9));
  await holdKey('ArrowUp', 300); await page.waitForTimeout(200);
  await tap('z'); await page.waitForTimeout(300); await dismissDialogue(10);
  j = await page.evaluate(() => window.__hss.journeyState());
  check('journey s2: ADMIRAL rides in the wagon', !!j && j.wagon.includes('ADMIRAL') && j.stillOut === 7, JSON.stringify(j && j.wagon));
  // DUKE, in the frost hollow, behind the Late Frost
  await page.evaluate(() => window.__hss.warp(20, 14));
  await holdKey('ArrowDown', 300); await page.waitForTimeout(150);
  await tap('z'); await page.waitForTimeout(300); await dismissDialogue(6);
  await awaitTrial();
  s = await S();
  check('journey s2: the Late Frost bars DUKE', s.mode === 'trial' && !!s.trial && s.trial.kind === 'frostBoss' && s.trial.foe === 'FROST', 'mode=' + s.mode + ' kind=' + (s.trial && s.trial.kind));
  await fightJourney([0, 0, 1]); // vary the moves — the Frost punishes a repeated one
  j = await page.evaluate(() => window.__hss.journeyState());
  check('journey s2: DUKE rescued, the Frost beaten', !!j && j.wagon.includes('DUKE') && j.bosses.frostBoss === true && j.stillOut === 6, JSON.stringify(j));
  // the Choke's roots, exercised through the real trial UI (hook-started
  // rematch, the suite's own precedent): DIG IN twice running tears them
  await page.evaluate(() => window.__hss.startFoe({ kind: 'choke', foe: 'WEEDS', journey: true, moveNames: ['DIG IN', 'BARK'], vigor: 99, pressure: 40, xpAward: 0 }));
  await awaitTrial();
  let digs = 0, rootP = -1, maxAfterRoots = -1;
  for (let turn = 0; turn < 160; turn++) {
    s = await S();
    if (!s.trial || s.mode !== 'trial') break;
    if (s.trial.phase === 'menu') await tap('z');
    else if (s.trial.phase === 'moves') {
      if (digs < 2) { await tap('z'); digs++; } // DIG IN, first in the list
      else { await tap('ArrowRight'); await tap('z'); } // then BARK
    }
    else if (s.trial.phase === 'bag') { await tap('x'); }
    else await page.waitForTimeout(300);
    if (digs >= 2 && s.trial) {
      if (rootP < 0 && s.trial.phase === 'menu') rootP = s.trial.pressure; // both digs resolved
      else if (rootP >= 0 && s.trial.pressure > maxAfterRoots) maxAfterRoots = s.trial.pressure;
    }
  }
  await page.waitForTimeout(400); await dismissDialogue(6);
  check('journey s2: DIG IN twice running tears the roots (no regrow after)', rootP >= 0 && rootP <= 36 && maxAfterRoots <= rootP, 'rootP=' + rootP + ' maxAfter=' + maxAfterRoots); // two digs = -8; at most one +4 regrow can land between them
  // the road's end for now: the farm gate, and back again
  await page.evaluate(() => window.__hss.gotoArea('crossing', 23, 9));
  await holdKey('ArrowRight', 900); await page.waitForTimeout(300);
  check('journey s2: the crossing walks east to the farm', (await areaJ()) === 'barnOut', await areaJ());
  await page.evaluate(() => window.__hss.warp(2, 1));
  await holdKey('ArrowUp', 300); await page.waitForTimeout(300);
  check('journey s2: and the farm walks back to the crossing', (await areaJ()) === 'crossing', await areaJ());

  await browser.close();
  if (ownServer) server.close();
  log('SMOKE DONE');
})().catch(e => { log('SMOKE CRASH ' + e.message); process.exit(1); });
