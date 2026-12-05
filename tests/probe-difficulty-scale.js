// probe-difficulty-scale.js — foe difficulty scales with the
// straight-line distance from the starting house (Daniel, Dec 4, 2026).
// startBattle used to scale by westward-x "progress" only
// (progress = clamp((700 - pt.x)/500, 0, 1); HP x(1 + 0.8p + 0.03 per
// rescue), ATK x(1 + 0.5p), XP = base + round(8p)). Now one factor
// driven by distance from G.startTile drives HP / ATK / XP:
//   t      = clamp((distTiles - 30) / (500 - 30), 0, 1)
//   hpMult = 1 + 0.8t  (cap 1.8), atkMult = 1 + 0.5t (cap 1.5)
//   xpVal  = round(base.xp * hpMult)
// Bosses get that same single factor and nothing stacked on top; in a
// survival run the D-043 0.65 factor still applies after it.
const lib = require('./lib');
const { launch, st, check, info, summary, sleep, newGameViaUI, ev, clearDialogue } = lib;

const GRACE = 30, FULL = 500, HP_MAX = 1.8, ATK_MAX = 1.5;
function expected(base, distTiles, runScale) {
  const t = Math.min(1, Math.max(0, (distTiles - GRACE) / (FULL - GRACE)));
  const hpM = 1 + t * (HP_MAX - 1), atkM = 1 + t * (ATK_MAX - 1);
  const rs = runScale || 1;
  return {
    t: t, hpMult: hpM, atkMult: atkM,
    foeHp: Math.round(base.hp * hpM * rs), foeAtk: Math.round(base.atk * atkM * rs),
    xpVal: Math.round(base.xp * hpM),
  };
}
const DEER = { hp: 20, atk: 5, xp: 13 };
const STAG = { hp: 48, atk: 8, xp: 30 };
const BARBER = { hp: 42, atk: 7, xp: 28 };

async function spawnAt(page, tx, ty, foe, opts) {
  return ev(page, ([tx, ty, foe, opts]) => {
    const H = window.__HSS, g = H.G;
    g.px = tx * 48 + 24; g.py = ty * 48 + 47; g.trail = [];
    g.battle = null;
    H.startBattle(foe, opts || {});
    const B = g.battle;
    const out = B ? { foeHp: B.foeHp, foeMax: B.foeMax, foeAtk: B.foeAtk, xpVal: B.xpVal, foeLv: B.foeLv, boss: B.boss } : null;
    g.battle = null; g.battleFx = 0;
    return out;
  }, [tx, ty, foe, opts || {}]);
}

(async () => {
  const { browser, page, errors } = await launch({ clearSave: true });
  try {
    await newGameViaUI(page, 0);
    await clearDialogue(page);
    const start = await ev(page, () => ({ ...window.__HSS.G.startTile }));
    const end = await ev(page, () => ({ ...window.__HSS.G.endTile }));
    info('startTile=' + JSON.stringify(start) + ' endTile=' + JSON.stringify(end));
    check('starting house anchor is the world start (689,204)', start.x === 689 && start.y === 204, JSON.stringify(start));

    // ---- ladder west along the start row ----
    const ladderD = [0, 60, 150, 300];
    const rows = [];
    for (const d of ladderD) {
      const got = await spawnAt(page, start.x - d, start.y, 'deer', {});
      const exp = expected(DEER, d, 1);
      info('deer @ ' + d + ' tiles: hp=' + got.foeHp + ' atk=' + got.foeAtk + ' xp=' + got.xpVal + ' (expected ' + exp.foeHp + '/' + exp.foeAtk + '/' + exp.xpVal + ')');
      check('deer @ ' + d + ' tiles matches the distance formula', got.foeHp === exp.foeHp && got.foeMax === exp.foeHp && got.foeAtk === exp.foeAtk && got.xpVal === exp.xpVal, JSON.stringify(got));
      rows.push(got);
    }
    // barn end (straight-line distance from the house)
    const barnD = Math.hypot(end.x - start.x, end.y - start.y);
    const gotBarn = await spawnAt(page, end.x, end.y, 'deer', {});
    const expBarn = expected(DEER, barnD, 1);
    info('deer @ barn end (' + barnD.toFixed(1) + ' tiles): hp=' + gotBarn.foeHp + ' atk=' + gotBarn.foeAtk + ' xp=' + gotBarn.xpVal + ' (expected ' + expBarn.foeHp + '/' + expBarn.foeAtk + '/' + expBarn.xpVal + ')');
    check('deer @ barn end is at the caps (x1.8 HP / x1.5 ATK)', gotBarn.foeHp === expBarn.foeHp && gotBarn.foeAtk === expBarn.foeAtk && gotBarn.xpVal === expBarn.xpVal, JSON.stringify(gotBarn));
    rows.push(gotBarn);

    const mono = rows.every((r, i) => i === 0 || (r.foeHp >= rows[i - 1].foeHp && r.foeAtk >= rows[i - 1].foeAtk && r.xpVal >= rows[i - 1].xpVal));
    check('HP / ATK / XP are monotonic non-decreasing with distance', mono, JSON.stringify(rows));

    // ---- fairness guard: the first stretch is the old baseline ----
    check('at the house the foe is the unscaled baseline (20/5/13)', rows[0].foeHp === 20 && rows[0].foeAtk === 5 && rows[0].xpVal === 13, JSON.stringify(rows[0]));
    const at30 = await spawnAt(page, start.x - 30, start.y, 'deer', {});
    check('at 30 tiles (grace radius edge) still the baseline', at30.foeHp === 20 && at30.foeAtk === 5 && at30.xpVal === 13, JSON.stringify(at30));

    // ---- straight-line, not x-only: 150 tiles due NORTH scales too ----
    const north = await spawnAt(page, start.x, start.y - 150, 'deer', {});
    const exp150 = expected(DEER, 150, 1);
    check('150 tiles due north scales like 150 tiles west (straight-line distance)', north.foeHp === exp150.foeHp && north.foeAtk === exp150.foeAtk && north.xpVal === exp150.xpVal, JSON.stringify(north));

    // ---- bosses: same single factor, nothing stacked ----
    const stagD = Math.hypot(245 - start.x, 0);
    const stag = await spawnAt(page, 245, start.y, 'stag', { boss: true });
    const expStag = expected(STAG, stagD, 1);
    info('stag @ crossing x=245 (' + stagD.toFixed(0) + ' tiles): hp=' + stag.foeHp + ' atk=' + stag.foeAtk + ' xp=' + stag.xpVal + ' (expected ' + expStag.foeHp + '/' + expStag.foeAtk + '/' + expStag.xpVal + ')');
    check('stag gets the single distance factor (82/12, ~ its old effective 83/12)', stag.foeHp === expStag.foeHp && stag.foeAtk === expStag.foeAtk && stag.xpVal === expStag.xpVal, JSON.stringify(stag));
    check('stag is NOT stacked past the caps', stag.foeHp <= Math.round(STAG.hp * HP_MAX) && stag.foeAtk <= Math.round(STAG.atk * ATK_MAX), JSON.stringify(stag));
    const barberD = Math.hypot(215 - start.x, 0);
    const barber = await spawnAt(page, 215, start.y, 'barber', { boss: true });
    const expBarber = expected(BARBER, barberD, 1);
    info('barber @ crossing x=215 (' + barberD.toFixed(0) + ' tiles): hp=' + barber.foeHp + ' atk=' + barber.foeAtk + ' xp=' + barber.xpVal + ' (expected ' + expBarber.foeHp + '/' + expBarber.foeAtk + '/' + expBarber.xpVal + ')');
    check('barber gets the single distance factor (74/10)', barber.foeHp === expBarber.foeHp && barber.foeAtk === expBarber.foeAtk && barber.xpVal === expBarber.xpVal, JSON.stringify(barber));

    // ---- survival run: distance factor UNDER the 0.65 run factor ----
    await ev(page, () => { window.__HSS.startRun('moose'); });
    await sleep(300);
    const runDeer = await spawnAt(page, end.x, end.y, 'deer', {});
    const expRun = expected(DEER, barnD, 0.65);
    info('run deer @ barn end: hp=' + runDeer.foeHp + ' atk=' + runDeer.foeAtk + ' (expected ' + expRun.foeHp + '/' + expRun.foeAtk + ' with x0.65 after distance)');
    check('run foes take the distance factor under the x0.65 run factor', runDeer.foeHp === expRun.foeHp && runDeer.foeAtk === expRun.foeAtk, JSON.stringify(runDeer));
    const runStag = await spawnAt(page, 245, start.y, 'stag', { boss: true });
    const expRunStag = expected(STAG, stagD, 0.65);
    check('run stag matches D-043 band (53 HP / 8 ATK)', runStag.foeHp === expRunStag.foeHp && runStag.foeAtk === expRunStag.foeAtk, JSON.stringify(runStag));

    check('no page errors', errors.length === 0, errors.join(' | '));
  } catch (e) {
    check('probe completed without exception', false, e.message);
    console.log(e.stack);
  } finally {
    summary('difficulty-scale');
    await browser.close();
  }
})();
