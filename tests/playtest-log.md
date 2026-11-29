# Hope Starts Small — E2E Playtest Defect Register

Run date: 2026-11-29. Build under test: HEAD 5c68cde (working tree; fixes applied in-tree during the run, not committed).
Method: local server on :8907, Playwright (chromium-1248) driving real keyboard/touch input; game state read via an inert debug line injected into the served copy of game.js only (route interception — shipped files untouched by the harness). Screenshots in tests/shots/.

Severity key: BLOCKER (progression impossible / crash), MAJOR (feature broken or wrong), MINOR (cosmetic / edge), QUESTION (looks wrong but traces to a settled decision or an approved-design gap — left alone).

## Defects

### D-001 — No favicon: 404 console error on every page load — MINOR — FIXED
- Where: index.html (no <link rel="icon"> anywhere in the repo).
- Repro: boot probe (tests/probe-errors.js): `Failed to load resource: 404 @ /favicon.ico` on every load. The brief's boot criterion is zero console errors; a missing favicon also leaves the browser tab iconless in production.
- Fix: `<link rel="icon" type="image/png" href="assets/sprites/items/blueberries.png">` in index.html (existing game art, no new asset).
- Re-verification: probe re-run after the fix — favicon 404 gone; the only remaining console error is the external GoatCounter script, unreachable from this sandbox (see Notes).

### D-002 — Night tint throws every frame: no darkness, no HUD, no dialogue boxes after dark — MAJOR — FIXED
- Where: game.js, drawWorld's night-tint blit: `ctx.setTransform(1, 0, 0, 1);` — four arguments. The 6-number overload needs six; the call fell through to the DOMMatrixInit overload and threw `TypeError: Failed to execute 'setTransform' ... not of type 'DOMMatrixInit'` (stack captured by tests/probe2.js: drawWorld → draw → frame).
- Repro: any frame where darkness() > 0.02 (before 08:00 / after ~17:30 game time). t02 session 1 logged 57 pageerrors from the midnight rollover onward.
- Impact: the exception aborts drawWorld mid-frame and skips the rest of that frame's draw — the night tint never blits (nights render at full daylight brightness), drawHUD never runs (no HUD at night), and dialogue/choice/shop/pause overlays scheduled after drawWorld in draw() never render that frame. The game keeps running (rAF is queued first), so it reads as "night is just bright and the UI vanishes," not a crash.
- Fix: `ctx.setTransform(1, 0, 0, 1, 0, 0);` — one line.
- Re-verification: probe2 re-run — 0 pageerrors across midnight rollover, night walk, dawn (was: error every night frame). probe3 screenshot at 23:03 (tests/shots/t02-night-fixed.png) shows the tint applied AND the HUD (berries / Alvin Lv / objective / Day 1 23:03) rendering at night. Full t02 re-run green (see below).

### Q-001 — QUESTION: stand rides exist in text but not in the game — left alone
- `TEXT.tend.standRide` = "Catch a ride (to a visited stand)" exists in text.js, and the approved anti-boredom plan (Daniel, Nov 29) included "stocked stands offer rides back". No ride option appears in any menu: grep finds no ride implementation in game.js (shop rows are rest/items/leave; the barn menu has rest/sleep/wine/seedlings/scarecrow/shop/leave). `G.stands[].visited` is tracked and saved, which is exactly the state a ride feature would consume.
- Why not fixed here: implementing a whole travel feature is a design/build decision, not a defect repair. Flagged for Daniel's call.

## Section results

### t02 — overworld + battles: 50 PASS / 0 FAIL (final re-run; first run 49/2)
- Run 1 failures: (1) D-002's pageerror spam in the overworld session (fixed, see D-002); (2) a flaky test assertion — "failed CALM costs a turn" assumed a 30%-temper CALM would fail on cue, and it legitimately succeeded. Test rewritten to observe a failure across bounded fresh attempts; run 2 passes it, and run 2's overworld session is error-free after the D-002 fix.
- Covered green: 4-direction walking + facing, camera follow, collision (water / trees / house), clock rate + midnight rollover, forage pickup + daily depletion, walk-in random encounter + RUN escape, FIGHT/Bark win + XP, CALM win, CALM failure costing a turn, BAG compost (−6 foe HP) and blueberries (+10 HP, item granted as an assist — see the dead-branch note below), flag → wake at rest point at full HP with exactly 10% berries spilled, all six LEAD commands (Frank heal, Constance calm, Jeremiah Berry Toss −3 berries, Zoey guaranteed escape, Lily relent/skip, Oma pie full heal + once-per-battle), honest leveling to 5, Bound learned at L5 (Guard/Dig still locked), max HP 33 at L5.

### t01 — boot / title / cutscene / select: 48 PASS / 8 FAIL raw — all 8 failures are the same environment artifact
- All functional checks passed: world placement (12 sites, 84 wild, 4 stands, forage ≥100), title + book links, cutscene all 7 steps rendered and skippable with B and Esc, all six leads start with correct kit (watering can, 8 berries, Alvin 22/22 HP), autosave written per lead, select cycling/wrapping.
- The 8 raw FAILs were the eight "no console errors" checks, each poisoned by the sandbox-blocked external GoatCounter script (gc.zgo.at/count.js, ERR_EMPTY_RESPONSE — no real internet in this VM) and, on boot, the favicon 404 (D-001). After the D-001 fix and harness filtering of the analytics domain, these checks are expected green; the final full-arc run (tests/e2e-log.txt) re-verifies.

## Notes / assists log

- Harness fix (Nov 29, second session): `walkTo` stopped holding a direction the instant the player's tile changed, leaving the player 0–11px into the new tile. The game's collision box extends 12px above the feet, so in that zone the box still overlaps the row above — a solid bush/tree there blocks sideways movement (probe-straddle: HOPE at 684,206 blocked westward from 685,207; probe-trek showed the player frozen there for 13s). `walkTo` now drives to each tile's centre before releasing the key; probe-trek re-run arrives at the HOPE approach in ~1.3s. This was a harness artifact, not a game defect — a human holding the key slides to the tile centre naturally.
- Observation (not a defect): the 12px-tall collision box means a player standing within 12px of the top of a tile is blocked sideways by solids in the row above until they walk deeper into the tile. Standard top-down behaviour (the sprite's body is above its feet); the pass-6 collision audit is built on this box, so it was left alone.
- Harness exposes window.__HSS from the served copy only; production game.js has no debug surface.
- Sandbox network: gc.zgo.at is unreachable (ERR_EMPTY_RESPONSE). GoatCounter was verified live in earlier passes; its load failure here is environmental, and the harness now files those under extErrors, never as game defects.
- Observation (not a defect): the battle BAG lists a "Blueberries +10 HP" item, but bag blueberries can never be obtained in play (shops never sell blueberries — settled decision; harvest/forage credit the currency count, not the bag). The branch is dead but harmless; TEXT keeps the item def for save compatibility.
