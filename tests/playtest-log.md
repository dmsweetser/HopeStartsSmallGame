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

### Q-001 — QUESTION: stand rides exist in text but not in the game — left alone
- `TEXT.tend.standRide` = "Catch a ride (to a visited stand)" exists in text.js, and the approved anti-boredom plan (Daniel, Nov 29) included "stocked stands offer rides back". No ride option appears in any menu: grep finds no ride implementation in game.js (shop rows are rest/items/leave; the barn menu has rest/sleep/wine/seedlings/scarecrow/shop/leave). `G.stands[].visited` is tracked and saved, which is exactly the state a ride feature would consume.
- Why not fixed here: implementing a whole travel feature is a design/build decision, not a defect repair. Flagged for Daniel's call.

## Section results

### t01 — boot / title / cutscene / select: 48 PASS / 8 FAIL raw — all 8 failures are the same environment artifact
- All functional checks passed: world placement (12 sites, 84 wild, 4 stands, forage ≥100), title + book links, cutscene all 7 steps rendered and skippable with B and Esc, all six leads start with correct kit (watering can, 8 berries, Alvin 22/22 HP), autosave written per lead, select cycling/wrapping.
- The 8 raw FAILs were the eight "no console errors" checks, each poisoned by the sandbox-blocked external GoatCounter script (gc.zgo.at/count.js, ERR_EMPTY_RESPONSE — no real internet in this VM) and, on boot, the favicon 404 (D-001). After the D-001 fix and harness filtering of the analytics domain, these checks are expected green; the final full-arc run (tests/e2e-log.txt) re-verifies.

## Notes / assists log

- Harness exposes window.__HSS from the served copy only; production game.js has no debug surface.
- Sandbox network: gc.zgo.at is unreachable (ERR_EMPTY_RESPONSE). GoatCounter was verified live in earlier passes; its load failure here is environmental, and the harness now files those under extErrors, never as game defects.
- Observation (not a defect): the battle BAG lists a "Blueberries +10 HP" item, but bag blueberries can never be obtained in play (shops never sell blueberries — settled decision; harvest/forage credit the currency count, not the bag). The branch is dead but harmless; TEXT keeps the item def for save compatibility.
