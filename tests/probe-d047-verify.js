// D-047 verify: A Mighty Fortress Is Our God as the battle theme.
// A) The fortress melody in the built scheduler cache matches the
//    verified Mutopia LilyPond soprano (Mutopia-2008/01/13-1237,
//    crosschecked against the piano.org 1919-printing engraving
//    and Hymnary's incipit 11156 71765 17656) note for note and
//    length for length; TERRA BEATA's cache is unchanged.
// B) A random battle switches the theme to fortress; winning it
//    returns to TERRA BEATA. Scheduled fortress notes (if the
//    headless audio context runs) match the melody at their steps.
// C) Running from a battle returns to TERRA BEATA.
// D) Losing a battle (the flag) returns to TERRA BEATA.
// E) A boss battle uses the fortress theme; winning it returns.
// F) The music toggle silences both themes and resumes the
//    current one (tested mid-battle: fortress stays the theme).
// G) No theme change in the pause menu, a shop, or dialogue.
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, shot, newGameViaUI, ev, battleToMenu, battleMenuPick, fightBattle, tap, clearDialogue } = lib;

// The verified melody: Mutopia LilyPond soprano for EIN FESTE BURG.
// [note, length in eighth notes], pickup + 18 bars.
const FORTRESS = [
  ["C5", 2],
  ["C5", 2], ["C5", 2], ["G4", 1], ["A4", 1], ["B4", 2],
  ["C5", 1], ["B4", 1], ["A4", 2], ["G4", 2], ["C5", 2],
  ["B4", 2], ["A4", 2], ["G4", 2], ["A4", 2],
  ["F4", 1], ["E4", 1], ["D4", 2], ["C4", 2], ["C5", 2],
  ["C5", 2], ["C5", 2], ["G4", 1], ["A4", 1], ["B4", 2],
  ["C5", 1], ["B4", 1], ["A4", 2], ["G4", 2], ["C5", 2],
  ["B4", 2], ["A4", 2], ["G4", 2], ["A4", 2],
  ["F4", 1], ["E4", 1], ["D4", 2], ["C4", 2], ["C4", 2],
  ["G4", 2], ["A4", 2], ["G4", 2], ["F#4", 2],
  ["G4", 6], ["C4", 2],
  ["G4", 2], ["G4", 2], ["A4", 2], ["B4", 2],
  ["C5", 6], ["B4", 2],
  ["C5", 2], ["B4", 2], ["A4", 2], ["A4", 2],
  ["G4", 6], ["A4", 2],
  ["A4", 2], ["G4", 2], ["A4", 2], ["F4", 2],
  ["E4", 6], ["C5", 2],
  ["B4", 2], ["A4", 2], ["G4", 2], ["A4", 2],
  ["F4", 1], ["E4", 1], ["D4", 2], ["C4", 2],
];

async function theme(page) { return ev(page, () => window.__HSS.Music.theme); }
async function musicInfo(page) {
  return ev(page, () => {
    const M = window.__HSS.Music;
    return { theme: M.theme, on: M.on, started: M.started, timer: !!M.timer,
      ctxState: M.ctx ? M.ctx.state : null, step: M.step,
      live: (M._live || []).length, log: (M._noteLog || []).length,
      stored: localStorage.getItem('hss-music') };
  });
}
async function waitTheme(page, want, ms = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if ((await theme(page)) === want) return true;
    await sleep(120);
  }
  return (await theme(page)) === want;
}
async function startBattle(page, foe, opts) {
  await ev(page, ([f, o]) => { window.__HSS.startBattle(f, o || {}); return 1; }, [foe, opts || {}]);
  const ph = await battleToMenu(page, 10000);
  return ph;
}
async function runAway(page, tries = 4) {
  for (let i = 0; i < tries; i++) {
    const ph = await battleToMenu(page, 8000);
    if (ph === 'ended') return true;
    if (ph === 'timeout') return false;
    await battleMenuPick(page, 4);
    await sleep(300);
    const s = await st(page);
    if (!s.battle) return true;
  }
  return !(await st(page)).battle;
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    let s = await st(page);
    check('in play after new game', s.mode === 'play');
    info('music at start: ' + JSON.stringify(await musicInfo(page)));

    // A) melody verification against the built scheduler cache
    const cache = await ev(page, () => {
      const M = window.__HSS.Music;
      M.build();
      const out = {};
      for (const name of ['terra', 'fortress']) {
        const c = M._cache[name];
        const steps = Object.keys(c.lead).map(Number).sort((a, b) => a - b);
        out[name] = { total: c.total, notes: steps.map(k => c.lead[k][0]), lens: steps.map(k => c.lead[k][1]),
          bpm: M.songs[name].bpm, segSum: M.songs[name].segments.reduce((t, e) => t + e[1], 0),
          bassSum: M.songs[name].bassLine.reduce((t, e) => t + e[1], 0) };
      }
      return out;
    });
    info('fortress total=' + cache.fortress.total + ' segSum=' + cache.fortress.segSum + ' bassSum=' + cache.fortress.bassSum + ' bpm=' + cache.fortress.bpm);
    info('terra total=' + cache.terra.total + ' segSum=' + cache.terra.segSum + ' bassSum=' + cache.terra.bassSum + ' bpm=' + cache.terra.bpm);
    check('A: fortress cache total is 146 eighths (pickup + 18 bars)', cache.fortress.total === 146);
    check('A: fortress segments sum to 146', cache.fortress.segSum === 146);
    check('A: fortress bass sums to 144 (enters with bar 1)', cache.fortress.bassSum === 144);
    check('A: fortress bpm is 112 (the Mutopia tempo)', cache.fortress.bpm === 112);
    check('A: fortress melody is 71 notes', cache.fortress.notes.length === 71);
    check('A: fortress notes match the verified Mutopia soprano',
      JSON.stringify(cache.fortress.notes) === JSON.stringify(FORTRESS.map(e => e[0])),
      'got ' + cache.fortress.notes.join(' '));
    check('A: fortress note lengths match the verified rhythm',
      JSON.stringify(cache.fortress.lens) === JSON.stringify(FORTRESS.map(e => e[1])),
      'got ' + cache.fortress.lens.join(','));
    check('A: TERRA BEATA cache unchanged (total 138, 52 notes)',
      cache.terra.total === 138 && cache.terra.notes.length === 52);
    check('A: TERRA BEATA still opens Eb4 F4 G4 Bb4',
      cache.terra.notes.slice(0, 4).join(' ') === 'Eb4 F4 G4 Bb4');
    check('A: the two themes are different songs',
      JSON.stringify(cache.fortress.notes) !== JSON.stringify(cache.terra.notes));

    // B) random battle -> fortress; win -> terra
    check('B: theme is terra in the overworld', (await theme(page)) === 'terra');
    let ph = await startBattle(page, 'beetle', {});
    check('B: battle menu reached', ph === 'menu' || ph === 'fight' || ph === 'bag');
    check('B: theme is fortress in battle', await waitTheme(page, 'fortress'));
    await ev(page, () => { const H = window.__HSS, g = H.G; g.lv = 6; g.hp = H.alvinMaxHp(); return 1; });
    const win = await fightBattle(page, async () => ({ move: 0 }));
    info('B win result: ' + win.result);
    check('B: battle ended by winning', win.result === 'ended');
    await clearDialogue(page);
    await sleep(300);
    s = await st(page);
    check('B: no battle after the win messages', !s.battle);
    check('B: theme back to terra after the win', await waitTheme(page, 'terra'));
    // scheduled fortress notes, if the headless context ran at all
    const log = await ev(page, () => {
      const M = window.__HSS.Music;
      return { ctxState: M.ctx ? M.ctx.state : null, entries: (M._noteLog || []).filter(e => e[0] === 'fortress') };
    });
    info('B note log: ctx=' + log.ctxState + ' fortress entries=' + log.entries.length);
    if (log.entries.length) {
      const steps = log.entries.map(e => e[1]);
      const notes = log.entries.map(e => e[2]);
      // the logged steps must be melody note-start steps, in order:
      // starts advance by the note length (1 or 2 eighths), not by 1.
      const starts = []; { let s = 0; for (const [, len] of FORTRESS) { starts.push(s); s += len; } }
      const okSteps = steps.every(v => starts.includes(v)) &&
        steps.every((v, i) => i === 0 || starts.indexOf(v) > starts.indexOf(steps[i - 1]));
      const okNotes = notes.every((n, i) => {
        const exp = FORTRESS.map(e => e[0]);
        // the note at step k is the melody note whose span covers k
        let acc = 0;
        for (let j = 0; j < FORTRESS.length; j++) { if (steps[i] >= acc && steps[i] < acc + FORTRESS[j][1]) return exp[j] === n; acc += FORTRESS[j][1]; }
        return false;
      });
      check('B: scheduled fortress notes advance through the melody steps', okSteps, JSON.stringify(steps.slice(0, 20)));
      check('B: scheduled fortress notes match the melody at their steps', okNotes, JSON.stringify(notes.slice(0, 20)));
    } else {
      info('B: headless audio context never ran, so no scheduled notes to check (theme state + cache are the evidence)');
    }

    // C) run from a battle -> terra
    ph = await startBattle(page, 'beetle', {});
    check('C: battle menu reached', ph === 'menu' || ph === 'fight' || ph === 'bag');
    check('C: theme is fortress in battle', await waitTheme(page, 'fortress'));
    const ran = await runAway(page);
    check('C: ran from the battle', ran);
    await sleep(300);
    check('C: theme back to terra after running', await waitTheme(page, 'terra'));

    // D) lose a battle (the flag) -> terra
    await ev(page, () => { const H = window.__HSS, g = H.G; g.berries = 100; g.hp = 1; g.encCooldown = 0; return 1; });
    ph = await startBattle(page, 'frost', {});
    check('D: battle menu reached', ph === 'menu' || ph === 'fight' || ph === 'bag');
    check('D: theme is fortress in battle', await waitTheme(page, 'fortress'));
    const loss = await fightBattle(page, async () => ({ move: 0 }));
    info('D loss result: ' + loss.result);
    check('D: battle ended by losing', loss.result === 'ended');
    await clearDialogue(page, 80);
    await sleep(300);
    s = await st(page);
    check('D: no battle after the flag messages', !s.battle);
    check('D: berries cut by 10% (100 -> 90, the flag ran)', s.berries === 90, 'berries=' + s.berries);
    check('D: theme back to terra after the loss', await waitTheme(page, 'terra'));

    // E) boss battle -> fortress; win -> terra (render it first)
    ph = await startBattle(page, 'stag', { boss: true });
    check('E: boss battle menu reached', ph === 'menu' || ph === 'fight' || ph === 'bag');
    s = await st(page);
    check('E: it is the stag boss', !!s.battle && s.battle.foe === 'stag' && s.battle.boss === true);
    check('E: theme is fortress in the boss battle', await waitTheme(page, 'fortress'));
    await shot(page, 'd047-boss-battle.png');
    await ev(page, () => { const H = window.__HSS, g = H.G; g.battle.foeHp = 1; g.hp = H.alvinMaxHp(); return 1; });
    const bossWin = await fightBattle(page, async () => ({ move: 0 }));
    info('E boss win result: ' + bossWin.result);
    check('E: boss battle ended by winning', bossWin.result === 'ended');
    await clearDialogue(page, 80);
    await sleep(300);
    check('E: theme back to terra after the boss win', await waitTheme(page, 'terra'));

    // F) toggle mid-battle: silences both, resumes the current theme
    ph = await startBattle(page, 'beetle', {});
    check('F: battle menu reached', ph === 'menu' || ph === 'fight' || ph === 'bag');
    check('F: theme is fortress in battle', await waitTheme(page, 'fortress'));
    const off = await ev(page, () => { const M = window.__HSS.Music; M.setOn(false); return { on: M.on, timer: !!M.timer, live: (M._live || []).length, stored: localStorage.getItem('hss-music') }; });
    info('F toggle off: ' + JSON.stringify(off));
    check('F: toggle off silences (no timer, no live voices)', off.on === false && off.timer === false && off.live === 0);
    check('F: toggle off persists hss-music=0', off.stored === '0');
    check('F: theme stays fortress while silenced', (await theme(page)) === 'fortress');
    const on = await ev(page, () => { const M = window.__HSS.Music; M.setOn(true); return { on: M.on, stored: localStorage.getItem('hss-music') }; });
    await sleep(400);
    const resumed = await musicInfo(page);
    info('F toggle on: ' + JSON.stringify(on) + ' resumed=' + JSON.stringify(resumed));
    check('F: toggle on persists hss-music=1', on.stored === '1');
    check('F: toggle on resumes the fortress (still the battle theme)', resumed.theme === 'fortress' && resumed.on === true);
    check('F: scheduler restarted after toggle on', resumed.started === true && resumed.timer === true);
    const ran2 = await runAway(page);
    check('F: ran from the battle after the toggle test', ran2);
    check('F: theme back to terra after running', await waitTheme(page, 'terra'));

    // G) no theme change in the pause menu, a shop, or dialogue
    await ev(page, () => { window.__HSS.G.paused = true; return 1; });
    await sleep(400);
    check('G: theme stays terra with the pause menu open', (await theme(page)) === 'terra');
    await ev(page, () => { window.__HSS.G.paused = false; return 1; });
    await ev(page, () => { window.__HSS.openShop(0, false); return 1; });
    await sleep(400);
    s = await st(page);
    check('G: shop opened', !!s.shop);
    check('G: theme stays terra with a shop open', (await theme(page)) === 'terra');
    await tap(page, 'Escape', 200);
    s = await st(page);
    if (s.shop) await ev(page, () => { window.__HSS.G.shop = null; return 1; });
    await ev(page, () => { window.__HSS.startDialogue(['A test line, no battle.'], null); return 1; });
    await sleep(300);
    s = await st(page);
    check('G: dialogue opened', !!s.dialogue);
    check('G: theme stays terra during non-battle dialogue', (await theme(page)) === 'terra');
    await clearDialogue(page);

    summary('d047-verify');
    info('page errors: ' + JSON.stringify(errors));
    check('0 page errors', errors.length === 0);
  } catch (e) {
    console.log('PROBE ERROR: ' + (e && e.stack || e));
  } finally {
    await browser.close();
  }
})();
