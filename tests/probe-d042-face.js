// D-042 face check: does a greeted cow turn to watch the player?
// Teleport to each side of the greeted cow at (674,205), evaluate
// the exact direction expression drawAnimal uses, and screenshot.
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, teleport, shot, newGameViaUI, ev, clearDialogue, approachTile, tap } = lib;

async function faceDir(page) {
  return ev(page, () => {
    const g = window.__HSS.G;
    const a = g.animals.find(x => x.kind === 'cow' && x.x === 674);
    const dx = g.px - a.px, dy = g.py - a.py;
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    return { greeted: !!g.greeted[a.id], px: g.px, ax: a.px, py: g.py, ay: a.py, dx, dy, dir, grazeDir: a.grazeDir, homeDir: a.homeDir };
  });
}

(async () => {
  const { browser, page, errors } = await launch({ viewport: { width: 360, height: 780 }, touch: true, clearSave: true });
  try {
    await newGameViaUI(page, 0);
    // greet the cow at (674,205)
    const ap = await approachTile(page, 674, 205);
    await teleport(page, ap.x, ap.y);
    await sleep(350);
    await tap(page, 'z', 200);
    await sleep(250);
    const line = await ev(page, () => { const g = window.__HSS.G; return g.dialogue ? g.dialogue.lines[g.dialogue.i] : null; });
    check('cow greets Moo.', line === 'Moo.', 'got: ' + line);
    await clearDialogue(page);
    await sleep(200);
    for (const [name, tx, ty, want] of [
      ['west', 673, 205, 'left'], ['east', 675, 205, 'right'],
      ['north', 674, 204, 'up'], ['south', 674, 206, 'down'],
    ]) {
      await teleport(page, tx, ty);
      await sleep(450);
      const f = await faceDir(page);
      info(name + ': ' + JSON.stringify(f));
      check('face ' + name + ' -> ' + want, f.dir === want && f.greeted, JSON.stringify(f));
      await shot(page, 'd042-face-' + name + '.png');
    }
    // ungreeted cow (525,240) must NOT turn: it keeps its grazeDir
    // whichever side the player stands on
    let grazeSeen = null;
    for (const [name, tx, ty] of [['west', 524, 240], ['east', 526, 240]]) {
      await teleport(page, tx, ty);
      await sleep(450);
      const f = await ev(page, () => {
        const g = window.__HSS.G;
        const a = g.animals.find(x => x.kind === 'cow' && x.x === 525);
        return { greeted: !!g.greeted[a.id], grazeDir: a.grazeDir, homeDir: a.homeDir };
      });
      info('ungreeted ' + name + ': ' + JSON.stringify(f));
      if (grazeSeen === null) grazeSeen = f.grazeDir;
      check('ungreeted cow keeps grazeDir (' + f.grazeDir + ') from ' + name, !f.greeted && f.grazeDir === grazeSeen, JSON.stringify(f));
      await shot(page, 'd042-face-ungreeted-' + name + '.png');
    }
    const r = summary('d042-face');
    check('0 page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    process.exitCode = r.failCount ? 1 : 0;
  } finally {
    await browser.close();
  }
})();
