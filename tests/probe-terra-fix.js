// TERRA BEATA fix verify (Dec 2026): the overworld theme's lead
// melody in the built scheduler cache must equal the authentic
// hymn tune note for note and length for length, and the
// fortress battle theme must be untouched.
//
// The hymn melody below was transcribed from two independent
// full transcriptions that agree exactly (a harmonica-songbook
// tab of the tune; the benchoom.com engraving, in C major) and
// cross-checked against Hymnary's incipit for
// terra_beata_sheppard (scale degrees 12353 21234 65326 — the
// first 15 notes below) and the piano.org engraving of the 1919
// printing (Eb major, 4/4, two-eighth pickup, range Bb3–Eb5,
// second half opening a fifth higher on Bb4, low Bb3 on
// "The"/"His", line-final words held). [note, length in
// eighth notes], pickup + 16 bars; the arrangement's own
// two-bar interlude follows (lead rests), as before.
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, newGameViaUI, ev } = lib;

const TERRA = [
  ["Eb4", 1], ["F4", 1],                                     // pickup
  ["G4", 2], ["Bb4", 2], ["G4", 2], ["F4", 2],               // 1
  ["Eb4", 6], ["F4", 1], ["G4", 1],                          // 2 world (held)
  ["Ab4", 2], ["C5", 2], ["Bb4", 2], ["G4", 2],              // 3
  ["F4", 6], ["C5", 1], ["Bb4", 1],                          // 4 ears (held)
  ["G4", 2], ["G4", 2], ["F4", 2], ["Eb4", 2],               // 5
  ["G4", 2], ["F4", 2], ["Eb4", 4],                          // 6
  ["Bb3", 2], ["Eb4", 2], ["F4", 2], ["G4", 2],              // 7 The...
  ["Bb4", 2], ["F4", 1], ["G4", 1], ["Eb4", 4],              // 8 spheres
  ["Bb4", 2],                                                // pickup 2
  ["Eb5", 2], ["Bb4", 2], ["C5", 2], ["D5", 2],              // 9
  ["Eb5", 6], ["Eb5", 1], ["D5", 1],                         // 10 world (held)
  ["C5", 2], ["Eb5", 2], ["D5", 2], ["C5", 2],               // 11
  ["Bb4", 6], ["C5", 1], ["Bb4", 1],                         // 12 thought (held)
  ["G4", 2], ["G4", 2], ["G4", 2], ["F4", 2],                // 13
  ["Eb4", 2], ["G4", 2], ["F4", 2], ["Eb4", 2],              // 14
  ["Bb3", 2], ["Eb4", 2], ["F4", 2], ["G4", 2],              // 15 His...
  ["Bb4", 2], ["F4", 1], ["G4", 1], ["Eb4", 4],              // 16 wrought
];

// The verified fortress melody (same list as probe-d047-verify.js):
// Mutopia LilyPond soprano for EIN FESTE BURG, pickup + 18 bars.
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

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await sleep(600);
    await newGameViaUI(page, 0);
    const s = await st(page);
    check('in play after new game', s.mode === 'play');

    const info0 = await ev(page, () => {
      const M = window.__HSS.Music;
      return { theme: M.theme, on: M.on, stored: localStorage.getItem('hss-music') };
    });
    info('music at start: ' + JSON.stringify(info0));
    check('music is on (fresh save default)', info0.on === true);
    check('theme is terra in the overworld', info0.theme === 'terra');

    // Extract both themes' lead melodies from the live built cache.
    const cache = await ev(page, () => {
      const M = window.__HSS.Music;
      M.build();
      const out = {};
      for (const name of ['terra', 'fortress']) {
        const c = M._cache[name];
        const steps = Object.keys(c.lead).map(Number).sort((a, b) => a - b);
        out[name] = {
          total: c.total,
          steps: steps,
          notes: steps.map(k => c.lead[k][0]),
          lens: steps.map(k => c.lead[k][1]),
          bpm: M.songs[name].bpm,
          segSum: M.songs[name].segments.reduce((t, e) => t + e[1], 0),
          bassSum: M.songs[name].bassLine.reduce((t, e) => t + e[1], 0),
        };
      }
      return out;
    });

    info('terra extracted melody (step: note(len)):');
    info(cache.terra.steps.map((k, i) => k + ':' + cache.terra.notes[i] + '(' + cache.terra.lens[i] + ')').join(' '));
    info('terra total=' + cache.terra.total + ' segSum=' + cache.terra.segSum + ' bassSum=' + cache.terra.bassSum + ' bpm=' + cache.terra.bpm);
    info('fortress total=' + cache.fortress.total + ' notes=' + cache.fortress.notes.length + ' bpm=' + cache.fortress.bpm);

    check('terra cache total is 148 eighths (tune 132 + interlude 16)', cache.terra.total === 148);
    check('terra segments sum to 148', cache.terra.segSum === 148);
    check('terra bass sums to 146 (enters with bar 1)', cache.terra.bassSum === 146);
    check('terra bpm is still 96', cache.terra.bpm === 96);
    check('terra melody is 62 notes', cache.terra.notes.length === 62,
      'got ' + cache.terra.notes.length);
    check('terra notes match the hymn tune note for note',
      JSON.stringify(cache.terra.notes) === JSON.stringify(TERRA.map(e => e[0])),
      'got ' + cache.terra.notes.join(' '));
    check('terra note lengths match the hymn rhythm',
      JSON.stringify(cache.terra.lens) === JSON.stringify(TERRA.map(e => e[1])),
      'got ' + cache.terra.lens.join(','));
    const lastStep = cache.terra.steps[cache.terra.steps.length - 1];
    const lastLen = cache.terra.lens[cache.terra.lens.length - 1];
    check('terra lead ends at step 132 (interlude bars rest)', lastStep + lastLen === 132,
      'last step ' + lastStep + ' len ' + lastLen);
    const at = (k) => { const i = cache.terra.steps.indexOf(k); return i < 0 ? null : [cache.terra.notes[i], cache.terra.lens[i]]; };
    check('step 10 is the held Eb4 ("world", 6 eighths)', JSON.stringify(at(10)) === JSON.stringify(['Eb4', 6]), JSON.stringify(at(10)));
    check('step 50 is Bb3 (the dip on "The")', JSON.stringify(at(50)) === JSON.stringify(['Bb3', 2]), JSON.stringify(at(50)));
    check('step 66 is Bb4 (second-half pickup, a fifth higher)', JSON.stringify(at(66)) === JSON.stringify(['Bb4', 2]), JSON.stringify(at(66)));
    check('step 116 is Bb3 (the dip on "His")', JSON.stringify(at(116)) === JSON.stringify(['Bb3', 2]), JSON.stringify(at(116)));
    check('step 128 is the final Eb4 ("wrought", 4 eighths)', JSON.stringify(at(128)) === JSON.stringify(['Eb4', 4]), JSON.stringify(at(128)));
    check('no C4 anywhere in the terra lead (the old wrong note)', !cache.terra.notes.includes('C4'));

    check('fortress cache total is still 146', cache.fortress.total === 146);
    check('fortress melody still 71 notes, unchanged',
      JSON.stringify(cache.fortress.notes) === JSON.stringify(FORTRESS.map(e => e[0])) &&
      JSON.stringify(cache.fortress.lens) === JSON.stringify(FORTRESS.map(e => e[1])));

    // If the headless audio context runs, the scheduled terra
    // notes must be the hymn melody at their steps.
    await sleep(2500);
    const log = await ev(page, () => {
      const M = window.__HSS.Music;
      return { ctxState: M.ctx ? M.ctx.state : null, entries: (M._noteLog || []).filter(e => e[0] === 'terra') };
    });
    info('note log: ctx=' + log.ctxState + ' terra entries=' + log.entries.length);
    if (log.entries.length) {
      const starts = []; { let a = 0; for (const [, len] of TERRA) { starts.push(a); a += len; } }
      const okNotes = log.entries.every(e => {
        let a = 0;
        for (let j = 0; j < TERRA.length; j++) { if (e[1] >= a && e[1] < a + TERRA[j][1]) return TERRA[j][0] === e[2]; a += TERRA[j][1]; }
        return false;
      });
      check('scheduled terra notes match the hymn melody at their steps', okNotes,
        JSON.stringify(log.entries.slice(0, 20)));
    } else {
      info('headless audio context never ran, so no scheduled notes to check (cache is the evidence)');
    }

    summary('terra-fix');
    info('page errors: ' + JSON.stringify(errors));
    check('0 page errors', errors.length === 0);
  } catch (e) {
    console.log('PROBE ERROR: ' + (e && e.stack || e));
  } finally {
    await browser.close();
  }
})();
