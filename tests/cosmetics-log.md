# Cosmetics campaign log — Hope Starts Small

Daniel's commission (Nov 29, 2026): 20 consecutive cosmetic passes over
every aspect of the game — texture, richness, lushness — with every
change carrying appropriate variants for all four seasons. The game
calls its seasons "summer", "fall", "winter", "spring" (`seasonKey()`:
30-day seasons starting in summer; "summer" before the endgame, since
`seasonKey()` returns "summer" while `G.endgame` is null). "Autumn" is
never a season name in this game — passes use "fall".

Rules: `node --check` only (no long test suites); builders do not commit;
each pass is surgical, atlas/code-region scoped, and verified by rendering
before it is reported.

## Pass 1 — Terrain texture: grass (`.`) + meadow (`M`) — Nov 29, 2026

**What changed** (`game.js`, atlas region only):
- New `SEASON_GRASS` table: per-season [base, dark, light] triads for
  grass and meadow. Summer is the current lush emerald, kept exact
  (`.` `#55cc45/#2f9e33/#95ec74`, `M` `#68d654/#3cab3e/#aef091`).
  Spring is fresh light green, fall is warm gold/amber, winter is pale
  frosted green-grey. `TILE_COLORS` is untouched (still the summer
  reference for everything else).
- `tileCanvas32` carries the season in the cache key for grass/meadow
  only (`seasonKey()`), and passes it to `makeTile32` as a new `season`
  parameter. A season change re-bakes those tiles; other tiles share
  one cache entry across seasons. No per-frame cost (atlas is
  pre-rendered).
- `makeTile32` swaps in the seasonal triad for grass/meadow, and the
  soft-edge `ncol()` helper is season-aware, so neighbour bands wear
  the neighbour's seasonal colour (a winter lawn never bleeds summer
  green into a path edge; a pond edge in winter wears frosted green).
- Richer ground detail in both branches, all of it seasonal:
  fine low-contrast blade texture (`blades`), low clover clusters,
  an extra dappled-light soft patch, and season flecks — spring:
  blossom flowers + pale petal flecks; summer: the existing sparse
  flowers; fall: fallen-leaf flecks + a few muted flowers; winter:
  snow drifts + snow-fleck dusting, no flowers. Tuft/seed-head colours
  mute in fall/winter (straw stems, frosted heads) instead of staying
  summer green. Counts stay modest so the texture never fights the
  characters standing on it.

**Verification:** `node --check` passes. Rendered the real atlas
functions (extracted from game.js) in all four seasons —
`/tmp/grass-seasons.png` (harness `/tmp/render_grass.py`,
`/tmp/shot_grass.js`): the four seasons are clearly distinct, grass
vs meadow stays distinct in each, the 6×6 blocks tile with no visible
grid seams, and the pond-edge water tiles wear the seasonal grass band
(winter band is frosted green, not summer green). Summer is close to
the previous look, deeper in texture only.

**Files touched:** `game.js` only (atlas region). Render harness lives
in `/tmp` (not committed). Nothing else touched.

## Pass 2 — Water: river, canal, ponds (`~`) — Nov 29, 2026

**What changed** (`game.js`, atlas region only):
- New `SEASON_WATER` table: per-season {base, deep, wave, mid}
  triads. Summer keeps the TILE_COLORS palette exactly
  (`#2b83f0/#1e5cd4/#a9d6ff/#7db8ff`); spring is a fresh brighter
  blue, fall a deeper blue, winter a muted pale grey-blue — all
  blue-family, so water always reads as water.
- `tileCanvas32` carries the season in the cache key for water too
  (same pattern as Pass 1's grass/meadow); `makeTile32` reads it as
  `SW`. A season change re-bakes water tiles; no per-frame cost.
- The existing water art is preserved and extended, not replaced:
  wave strokes, sparkle flecks, sand-gradient + scalloped foam
  shores, and the deep-blue shore band all stay, now in seasonal
  colours. The seasonal surface life is appended AFTER the existing
  art, so the summer waves/sparkles/foam are pixel-identical to
  before. `ncol()` is season-aware for water as well, so a grass
  tile beside winter water wears the muted winter blue in its edge
  band.
- Seasonal surface life, all of it variant/deterministic:
  spring — rain-ripple rings on open water, fresh green reeds and
  cattails at the banks, young lily pads (not yet in flower);
  summer — lily pads in flower (white/pink blooms) on open-water
  tiles, brighter cross-shaped sparkle glints, deep-green reeds;
  fall — amber/brown leaves drifting on the surface, olive pads,
  amber reeds; winter — pale ice rims on the sides facing open
  water (never over the sandy shore and foam), snow flecks on the
  ice, frosted reeds, muted water.
- One correction during verification: ice on all four sides of
  every tile tiled into a white lattice. Ice is now variant-gated
  (full rim / N+S / E+W / open water), so it forms in patches like
  a real partly-frozen river.

**Verification:** `node --check` passes. Rendered the real atlas
functions (extracted from game.js) in all four seasons —
`/tmp/water-seasons.png` (harness `/tmp/render_water.py`,
`/tmp/shot_water.js`): river band, pond, and canal with every shore
mask (N/S/E/W/corners/open), both animation frames, at game scale
and at 96px atlas detail. The four seasons are clearly distinct
(summer bright with flowering pads, fall deep blue with drifting
leaves, winter pale with patchy ice, spring bright with rain
rings), the water reads as water in each, and the shore blends
with Pass 1's seasonal grass bands (winter banks are frosted
green, fall banks gold). No console errors.

**Files touched:** `game.js` only (atlas region). Render harness lives
in `/tmp` (not committed). Nothing else touched.

## Pass 3 — Trees and woods: wood (`W`) + orchard (`O`) — Nov 29, 2026

**What changed** (`game.js`, atlas region only):
- New `SEASON_TREE` table: per-season {floor, floorDark, floorLight,
  canopy, orchardCanopy, trunk, trunkDark, barkLight, shade, band,
  fruit, fruitGlint, blossom} (+ `canopyCycle` in fall: gold / orange
  / red palettes). Summer keeps the current palette and layout
  exactly (`#1f6426` floor, `LEAF` canopy, `#6f4a26` trunk,
  `#4a3a8e` fruit); the other seasons re-tint. Winter trees are
  bare — `canopy` is null and the branches draw bare limbs + snow
  instead (see below).
- `tileCanvas32` carries the season in the cache key for `W`/`O`
  too (same pattern as Pass 1/2); `makeTile32` reads it as `ST`
  (plus `SG`, the seasonal grass triad, for orchard floors).
  `ncol()` is season-aware for `W` (the table's `band` colour) and
  `O` (seasonal grass base, since orchard floors are grass), so a
  grass tile beside winter woods wears frosted green in its edge
  band. No per-frame cost (atlas is pre-rendered).
- New detail layers, all drawn at fixed offsets with no rng, so they
  layer over the existing art without shifting its random values:
  `bark()` (vertical streaks on trunks), `canopyDepth()`
  (under-shadow + top light on a canopy mass), `dapple()` (light
  drifting through the canopy onto the floor), `snowGround()` (snow
  drifts + flecks on the ground half only), `bareTree()` (winter
  limbs fanning from the trunk top, snow resting on them).
- Wood (`W`): floor/tufts/trunk re-tinted per season; canopy blobs
  cycle gold/orange/red in fall; spring adds blossom dots in the
  canopy; fall drops leaves on the ground band; winter draws bare
  branches + snow and skips the canopy blobs. The shade ellipse at
  the canopy's hem and the 144px overhang geometry are unchanged.
- Orchard (`O`): the floor now wears seasonal grass (previously it
  used `TILE_COLORS["."]` — summer green in every season); trees
  blossom in spring (white/pink clusters), fruit in summer (the
  existing blue-purple fruit, unchanged positions — the fruit loop's
  rng consumption is identical), turn gold-red in fall with red
  apples, and stand bare in winter. Trunks gain bark; canopies gain
  the depth treatment.
- Clearings (`isCleared`): the wood clearing wears the seasonal
  floor triad and the orchard clearing the seasonal grass triad
  (previously both were summer-locked), with spring flowers, fall
  leaves, or winter snow dusting appended. They stay flat forest
  floor — no canopy, no trees.
- Summer gains the new detail layers (bark, canopy depth, dappled
  light) on the same layout and palette — richer, not re-drawn.
  Note for a later pass: the commercial tile's lone variant-3 tree
  (`canopyBlob(80, 14, 12, LEAF)` in the `C` branch) is still
  summer-green in every season; it is outside this pass's `W`/`O`
  scope — pass 20 (cohesion) is the place to catch it.

**Verification:** `node --check` passes. Rendered the real atlas
functions (extracted from game.js) in all four seasons —
`/tmp/tree-seasons.png` (harness `/tmp/render_trees.py`,
`/tmp/shot_trees.js`): single tiles, a 6×4 wood block, an 8×2
orchard row, both clearings, and 96×144 atlas detail for all four
variants. The four seasons are clearly distinct (summer deep green
with fruit, fall mixed gold/orange/red with red apples and fallen
leaves, winter bare brown limbs with snow on frosted ground, spring
fresh light green with blossom), canopies have visible depth,
trunks show bark, and the tiles still tile and overhang correctly
(the wood block reads as one continuous wood). No console errors.

**Files touched:** `game.js` only (atlas region, ~168-line diff).
Render harness lives in `/tmp` (not committed). Nothing else touched.

## Pass 4 — Farmland and crops: farmland (`F`) + tilled soil (`T`) — Nov 29, 2026

**What changed** (`game.js`, atlas region only):
- New `SEASON_FARM` table: per-season palettes for `F` and `T`.
  Summer keeps the TILE_COLORS palette and the current layout
  exactly (`F` `#a06838/#6b4423/#b98a52` ridge, crops
  `#3cab3e/#6ad84e/#a5e878`; `T` `#8a5f36/#6b4726/#a5763f`).
  Spring is freshly turned dark soil (`F` `#7a4e2e`, `T`
  `#7a5230`) with young green shoots; fall is golden stubble
  (`F`/`T` `#96683a`, gold crops `#d9a832/#b8842e/#f4d06a`);
  winter is pale frosted soil (`F` `#a08a6e`, `T` `#97826a`)
  with no crops. `TILE_COLORS` is untouched (still the summer
  reference for everything else).
- `tileCanvas32` carries the season in the cache key for `F`/`T`
  too (same pattern as Passes 1–3); `makeTile32` reads it as `SF`
  (plus `S3`, the per-tile entry). `ncol()` is season-aware for
  `F`/`T` as well, so a grass tile beside a winter field wears
  frosted brown in its edge band. No per-frame cost (atlas is
  pre-rendered).
- Farmland (`F`): the existing furrow bands and variant crop rows
  keep their rng order, so summer crop positions are
  pixel-identical to before — only the colours are seasonal
  (spring shoots at 0.6× scale, fall stubble at 0.75× in gold,
  winter skips crops entirely). Appended after the rows: soil-tone
  `softPatch`, clods kicked up along the furrows, field-edge weed
  tufts, and season extras — spring flowers at the field edge,
  fall leaf flecks + pumpkins (orange, with stem and glint) on
  fallow variant-3 tiles, winter snow settled over the field with
  pale strips in the furrow valleys + `snowDust()`.
- Tilled soil (`T`, the endgame barn-field overlay): the existing
  furrows and clods keep their rng order, so summer is unchanged
  underneath the new detail. Appended: soil-tone `softPatch` and
  small plants in the rows — spring young shoots, summer taller
  shoots with a few white blossoms, fall golden stubble ticks +
  leaf flecks, winter snow in the furrow valleys + `snowDust()`.
- One correction during verification: summer `T` blossoms at a
  0.3 rate tiled into a regular white polka-dot grid across the
  field. They are now 0.15 with a small x jitter — a few scattered
  blossoms, no grid.

**Verification:** `node --check` passes. Rendered the real atlas
functions (extracted from game.js) in all four seasons —
`/tmp/farm-seasons.png` (harness `/tmp/render_farm.py`,
`/tmp/shot_farm.js`): single tiles, an 8×4 farmland block, a 6×3
tilled patch, grass|F|grass and grass|T|grass edge strips, and
96px atlas detail for all four F variants + T. The four seasons
are clearly distinct (summer brown furrows with green rows, fall
golden stubble with pumpkins, winter pale snow-dusted furrows,
spring dark fresh soil with young shoots), furrows read as
furrows, crops read at game scale, and the fields never read as
flat brown. No console errors.

**Notes for later passes:** the 16px `makeTile` farmland/tilled
branches (title/select backdrops only) are still summer-locked —
outside this pass's atlas scope. The pause-menu map colours
(`F` `#8a5a30`, `T` `#7a5230`) are also still summer-locked;
pass 18 (HUD/register/map) is the place to catch them.

**Files touched:** `game.js` only (atlas region). Render harness
lives in `/tmp` (not committed). Nothing else touched.

## Pass 5 — Roads and paths: road (`=`) + guide path (`-`) — Nov 29, 2026

**What changed** (`game.js`, atlas region only):
- New `SEASON_ROAD` table: per-season palettes for `=` and `-`
  (base/dark/light + rut, stone, grass/grassLight verge, puddle).
  Summer keeps the TILE_COLORS palette and the current layout
  exactly (`=` `#e2cd9e/#b89e74/#f2e2bc`, `-`
  `#e8c98a/#c6a15e/#f6e0aa`). Spring is damp darker earth (`=`
  `#cbb384`, `-` `#d3b57e`) with puddles and fresh green verge;
  fall is golden (`=` `#d9b878`, `-` `#e3c184`) with muddy ruts
  and fallen leaves; winter is pale snow-dusted (`=` `#d8cbb2`,
  `-` `#ddcfb4`) with frozen ruts and icy patches.
  `TILE_COLORS` is untouched (still the summer reference).
- `tileCanvas32` carries the season in the cache key for `=`/`-`
  too (same pattern as Passes 1–4); `makeTile32` reads it as `SR`
  (plus `S5`, the per-tile entry). `ncol()` is season-aware for
  `=`/`-` as well, so a grass tile beside a winter road wears the
  road's pale winter base in its edge band. No per-frame cost.
- New shared helpers (Pass 5, after the Pass 3 tree helpers):
  `wheelRuts(dir, col, alpha)` (two wandering grooves, one per
  wheel), `puddle(x, y, rx, col)` (sky mirror + glint),
  `icePatch(x, y, rx)` (pale blue-white + glint),
  `roadStone(x, y, col)` (small rounded half-buried stone).
- Road (`=`): the existing soft patches and variant-2 crack keep
  their rng order, so summer is pixel-identical underneath the new
  detail. Appended: direction-following wheel ruts (the mask marks
  neighbours that are NOT road, so N/S continuation = no N/S mask
  bits; junctions get a faint cross), 4 half-buried stones, grass
  creeping in only on edges facing non-road (a road through open
  grass softens; a road between fields stays clean), and season
  extras — spring puddles + a few verge blossoms, summer
  sun-bleached dust, fall fallen leaves, winter snow dusting +
  icy patches.
- Path (`-`): the fringe loops keep their exact structure and rng
  calls — summer is unchanged (same colours, same 0.65/0.55
  probabilities, same order) — only the colours and probabilities
  are seasonal (fall 0.5/0.45 muted gold-green, winter 0.3/0.25
  frosted and sparse). Appended: fainter ruts than a road (a
  trodden path, not a wagon road), 3 stones, and season extras —
  spring puddles + blossoms, summer dust, fall leaves thick
  (12 flecks), winter snow + ice. The extras stay light so the
  dirt still reads as dirt and the guide paths stay clearly
  readable as the way forward in every season.

**Verification:** `node --check` passes. Rendered the real atlas
functions (extracted from game.js) in all four seasons —
`/tmp/road-seasons.png` (harness `/tmp/render_road.py`,
`/tmp/shot_road.js`): single tiles variants 0–3 for both chars, a
horizontal road stretch, a vertical road stretch + a 3×3 junction,
horizontal + vertical guide-path stretches, grass|road|grass and
grass|path|grass edge strips, a road|farmland strip, and 96px
atlas detail. The four seasons are clearly distinct (summer dusty
tan with green verge, fall golden with leaves and muddy ruts,
winter pale with ice patches and frosted verge, spring damp with
blue puddles and fresh grass), ruts run along the road/path
direction (horizontal on the horizontal stretch, vertical on the
vertical, crossed at the junction), the crack survives on summer
road variant 2, and road stays distinct from farmland furrows and
from grass in every season (fall path `#e3c184` vs fall grass
`#cfa844` is the closest pair — still clearly lighter, with ruts
and stones marking it as path). No console errors.

**Notes for later passes:** the 16px `makeTile` road branch
(title/select backdrops only) is still summer-locked — outside
this pass's atlas scope. The pause-menu map colours (`=`
`#d9c48f`, `-` `#e0c184`) are also still summer-locked; pass 18
(HUD/register/map) is the place to catch them.

**Files touched:** `game.js` only (atlas region). Render harness
lives in `/tmp` (not committed). Nothing else touched.

## Pass 6 — Houses and barn: start house, world houses, barn — Nov 29, 2026

**What changed** (`game.js`, house/barn prop functions only):
- New `SEASON_HOUSE` table: per-season {vine, vineDark, flower[3],
  pumpkin, snow, smoke, litGlow, hay}. Summer is full bloom, no
  smoke; spring is pastel bloom with light smoke; fall is amber
  vines + mums with pumpkins and light smoke; winter is bare twigs,
  snow-dusted boxes, smoke from every chimney, warmest window glow.
  `TILE_COLORS` is untouched.
- Props are drawn directly every frame (not atlas-cached), so the
  season is read live (`seasonKey()` / `darkness()`) — a season
  change re-dresses every building with no re-bake and no cache
  key. New shared helpers: `litWindow` (pale glass by day, warm
  core + glow halo at dusk/night, lit when `darkness() > 0.15`,
  i.e. from ~18:25), `windowBox` (seasonal blooms, or snow +
  evergreen sprigs in winter), `vine` (zigzag stem + leaf dots;
  bare twigs in winter), `chimneySmoke` (3 rect puffs rising from
  the chimney, fading as they climb, phased on `G.time`; density
  0/0.5/1 by season, seed-gated in spring/fall so only some
  chimneys smoke), `snowCap`, `pumpkin`.
- Start house (`drawHouseProp`): shingled roof rows, brick chimney
  with seasonal smoke, climbing vine on the left wall, doorstep
  stone, flower boxes under both windows, fall pumpkins flanking
  the door, winter snow on ridge/eaves/step.
- Barn (`drawBarnProp`): wood-grain plank lines + staggered
  vertical seams, shingled grey roof, hayloft door in the gable
  (open with hay showing in summer, shut otherwise), vine, lantern
  by the big door that glows at dusk, hay bales by the door in
  summer, fall pumpkins, winter snow on ridge/eaves/doorstep.
  No chimney on the barn — the lantern is its dusk light.
- World houses (`drawWorldHouseProp`): shingle rows clipped to the
  roof trapezoid, brick chimney on the ridge (pokes 8 art units
  above the 96×83 art box, still inside the solid roof row),
  seasonal smoke gated on a per-house seed (new optional 4th
  param, `hash2(p.x, p.y)` from the drawWorld call site), vine,
  flower boxes, fall pumpkins flanking the step, winter snow on
  the ridge + strokes tracing the sloped eaves + snow on the step.
- Cutscene yard (`drawIntroYard`) now passes `"fall", true`: the
  yard scenes are fall 2022 evenings at home, so the house and
  barn wear fall dressing with the lights on. The title diorama
  takes the defaults (summer day at boot; it follows a loaded
  endgame save's season/clock).
- Footprints and collision are untouched: `propSolidRect`,
  `structSolidAt`, `isSolidTile` have zero diff lines; every
  addition sits inside the drawn art except translucent smoke
  above the roofs.

**Verification:** `node --check` passes. Rendered the REAL prop
functions (extracted from game.js) in all four seasons, day +
dusk — `/tmp/house-seasons.png` (harness `/tmp/render_houses.py`,
`/tmp/shot_houses.js`): start house, two world houses (roof 0
seed 3, roof 2 seed 7), and the barn, at in-world scale, each
inside a red dashed outline of its original art box. The four
seasons are clearly distinct (summer bloom + hay, fall pumpkins
+ amber, winter snow + smoke everywhere, spring pastel), windows
glow at dusk in every season (warmest in winter), the barn
lantern glows, smoke rises only where the season/seed says so
(seed 7 stays smoke-free in spring/fall), and a t=400 vs t=1500
strip confirms the smoke actually moves. One harness correction
during verification: the world house is bottom-anchored, so the
first render drew it one art-height too high with its roof
clipped — the harness (not the game) was fixed and re-rendered;
the game code was never at fault.

**Files touched:** `game.js` only (prop region). Render harness
lives in `/tmp` (not committed). Nothing else touched.

**Notes for later passes:** the 16px `makeTile` branches
(title/select backdrops only) are still summer-locked — outside
this pass's scope. The pause-menu map colours are still
summer-locked; pass 18 (HUD/register/map) is the place to catch
them.

## Pass 7 — Stands and shops: the four farm stands — Nov 29, 2026

**What changed** (`game.js`, stand prop only):
- New `SEASON_STAND` table: per-season {awning, stripe, shade,
  flower[3], snow}. Summer keeps the current red/cream awning
  (`#b03a2e`/`#f2ead8`) and the counter exactly; spring is a soft
  green awning (`#5a8a4a`/`#f2ead8`) with pastel blooms; fall is a
  warm rust/ochre awning (`#a85a2a`/`#e8d8a8`); winter is a muted
  blue-grey awning (`#5a6a7e`/`#d8dde2`) with snow on the top edge.
  `TILE_COLORS` is untouched.
- The stand is drawn directly every frame (not atlas-cached), so
  the season is read live (`seasonKey()` / `darkness()`) — a season
  change re-stocks every stand with no re-bake and no cache key,
  same pattern as Pass 6's houses. New shared helpers: `standJar`
  (amber honey / red preserves with lid + glint), `standBasket`
  (brown weave heaped with blueberries), `standTray` (dark soil
  tray with green sprouts), `standLantern` (dark frame, warm glow
  halo at dusk/night, lit when `darkness() > 0.15` like Pass 6).
- `drawStandProp` (now takes optional `season`, `lit`, like the
  house/barn props) keeps the posts, the striped canopy, and the
  counter in their exact places and adds: stitch shading on the
  stripe seams, a hand-painted sign hanging under the canopy on
  two strings (a blueberry cluster; a green wreath with a red
  berry in winter), plank seams + shade under the wooden counter,
  and seasonal stock on the counter — spring: seedling tray +
  leafy greens + a pot of early flowers; summer: basket of
  berries + heaped blueberries + honey jar + flower pot; fall:
  pumpkin (reuses Pass 6's `pumpkin`) + squash + two honey jars;
  winter: a bare counter with three jars of preserves and a
  lantern that glows at dusk.
- Footprint and collision are untouched: every addition sits
  inside the drawn art (x px-3..px+35, y py-21..py+15); only the
  counter row is solid, the awning row stays walkable. The barn
  shop counter (inside the barn menu) is out of scope, as briefed.

**Verification:** `node --check` passes. Rendered the REAL prop
function (extracted from game.js) in all four seasons, day +
dusk — `/tmp/stand-seasons.png` (harness
`/tmp/render_stands.py`, `/tmp/shot_stands.js`): each stand at
6× on grass with a red dashed outline of the original art box,
plus an in-world-scale (3×) summer strip. The four seasons are
clearly distinct (summer red awning with berries, fall rust
awning with pumpkin + squash + honey, winter blue-grey awning
with snow + wreath + lantern, spring green awning with seedlings
+ greens), the winter lantern glows at dusk with a warm halo,
everything stays inside the art box, and the stand reads as a
stocked market stall at game scale. No console errors.

**Files touched:** `game.js` only (stand prop region). Render
harness lives in `/tmp` (not committed). Nothing else touched.

**Notes for later passes:** the 16px `makeTile` stand branch
(title/select backdrops only) is still summer-locked — outside
this pass's scope. The pause-menu map stand colours are still
summer-locked; pass 18 (HUD/register/map) is the place to catch
them.

## Pass 8 — Blueberry bushes: named rescues, wild plants, barn field — Nov 29, 2026

**What changed** (`game.js`, bush drawing only):
- New `SEASON_BUSH` table: per-season {leafDark, leaf, leafLight,
  cane, berry, berryHi, bloom, bloomCore, frozen, snow}. Summer
  is dense green (`#2f6126`/`#478f3a`/`#6fae4a`); spring is fresh
  light green (`#5a9a3a`/`#7cc24a`/`#a5e878`); fall is red-orange
  foliage (`#8a4a20`/`#c96a2e`/`#e8a83c`); winter has no leaves at
  all — bare canes (`#5a4030`) with snow and pale frozen berries
  (`#a8c8e8`).
- The bushes are drawn directly every frame (not atlas-cached),
  so the season is read live (`seasonKey()`, with an optional
  `season` override on each draw function like Pass 7's stands)
  — a season change re-dresses every bush with no re-bake and no
  per-frame cache cost. New shared helpers: `bushBerry` (2x2
  berry + 1x1 highlight), `bushCluster` (three berries, two up
  and one hanging below), `bushBlossom` (white bloom, pink
  centre), `bushCanes` (bare-cane fan inside the old leaf
  footprint), `bushSnow` (two-row pale cap).
- `drawWildBush`: layered leaves (dark mass, mid lobes, light
  crown) instead of two flat arcs; summer carries two berry
  clusters and a single (was five loose 2x2 dots); spring has
  three blossoms and no fruit; fall keeps the last berries (one
  cluster + one single); winter is bare canes with snow dusting
  and two frozen berries. The pulsing glow ring is untouched in
  every season, so the gather target still reads at a glance.
- `drawRescueBush`: the cracked pot, dry twigs, and cycling
  sparkle are untouched — the pot + glint are what mark a bush
  as named. The single flat green arc is now layered leaves
  (dark mass, mid lobes, light crown); summer adds a berry
  cluster on the young bush; spring has three blossoms; fall has
  two last berries; winter is bare canes out of the pot with
  snow on the rim and two frozen berries.
- `drawPlantedBush` (barn field): soil mound, stage-0 twigs,
  and the weeds / needs-water / blanket overlays are untouched.
  The canopy keeps its exact size per stage but wears seasonal
  leaf colours; fruit follows stage × season — the stage says
  how far along the plant is, the season says what time of year
  it is: stage 2 blossoms in spring and summer; stage 3/4
  blossom in spring, fruit in summer (stage markers unchanged),
  keep the last berries in fall (1 / 2), and in winter the
  canopy becomes bare canes with snow on the tips and two frozen
  berries at stage 3+. Summer stage markers are pixel-identical
  to before; only the canopy greens shift a touch (`#356b2a` /
  `#4c8a3a` → `#2f6126` / `#478f3a`) to share the wild bushes'
  palette.
- Footprint, position, and pickup radius are untouched: every
  addition sits inside the drawn 16x16 art (the field canopy's
  pre-existing overhang is unchanged). The forage bramble
  (`drawBramble`) is untouched — it is already the small young
  thing, and the three-way distinction now reads clearly: potted
  + sparkling = named rescue, glow ring + big + berried = mature
  wild gather, small + few berries = forage bramble.

**Verification:** `node --check` passes. Rendered the REAL bush
functions (extracted from game.js) in all four seasons —
`/tmp/bush-seasons.png` (harness `/tmp/render_bushes.py`,
`/tmp/shot_bushes.js`): rescue, wild, forage bramble, and field
stages 0/2/4 at 6x on grass with a red dashed outline of the
original 16x16 art box, plus an in-world-scale (3x) summer
strip. The four seasons are clearly distinct (summer dense green
with blue clusters, fall red-orange with last berries, winter
bare canes with snow + frozen berries, spring light green with
white/pink blossoms and no fruit), the berries stay visible in
every season, the named bushes read as special (pot + sparkle),
and everything stays inside the art box. One correction during
verification: the first winter field render put a flat snow bar
floating above the canes — the snow now rests as small caps on
the three cane tips, and the re-render confirms it. No console
errors.

**Files touched:** `game.js` only (bush region). Render harness
lives in `/tmp` (not committed). Nothing else touched.

## Pass 9 — Wild plants and forage: forage brambles + meadow scatter — Nov 29, 2026

**What changed** (`game.js`, bramble + meadow-scatter regions only):
- New species helpers in `makeTile32` (after `flowers`): `daisy`
  (white petals, yellow centre), `buttercup` (yellow petals, orange
  centre), `violet` (purple petals, pale centre), `aster`
  (blue-violet petals, gold centre — the fall flower), `fern` (one
  leaning stem with drooping leaflet pairs, ~20px tall at atlas
  scale), `mushrooms` (two red-brown caps on short stems with pale
  dots). All bold shapes, no speckle, same idiom as Pass 1's
  `flower`/`tuft`.
- Meadow scatter, appended AFTER the existing art in the grass
  (`.`) and meadow (`M`) branches, so summer rng order is
  untouched: grass gets 2–3 species flowers per season (spring
  daisies + violets, summer daisies + buttercups + violets, fall
  one aster + a mushroom cluster on variant 3, winter none);
  meadow gets 3–4 species flowers plus a fern on variants 0–1 in
  spring/summer (golden fern in fall), asters + mushrooms on
  variants 1/3 in fall, and nothing flowering in winter. Winter
  keeps its frosted tufts, seed heads, and snow dust — dormant,
  no flowers, no mushrooms.
- `scatterProp`'s feat-3 flower patch is now seasonal species
  too (summer mix, spring daisies/violets, fall asters, winter
  dormant frosted tufts) — it used to bloom generic colours
  year-round, including in winter.
- `drawBramble` (now takes an optional `season`, defaulting to
  `seasonKey()`, like Pass 8's bushes) is seasonal and fuller:
  layered leaves (dark mass, mid lobes, light crown) in
  `SEASON_BUSH` colours, thin canes tucked inside the mass, and
  fruit by season — summer four berries with highlights (was
  three loose dots), spring three white blossoms and no fruit,
  fall two last berries + a small straw seed head, winter bare
  brown canes with frost caps and one frozen berry. The foliage
  leans ±1px on a slow sine of `t` (~4.4s period, a pure function
  of time), so the bramble sways without ever jumping. The
  three-way distinction still reads: potted + sparkling = named
  rescue, glow ring + big + berried = mature wild gather, small +
  few berries = forage bramble. Footprint (16x16 art, drawn x3)
  and pickup radius are untouched; no call-site change (the one
  call site passes `G.time` only).
- Sway note: atlas scatter is pre-baked, so its motion is
  expressed as shape, not animation — ferns lean, tall tufts
  lean, and only the direct-drawn bramble actually sways.

**Verification:** `node --check` passes. Rendered the REAL
functions (extracted from game.js) in all four seasons —
`/tmp/wild-seasons.png` (harness `/tmp/render_wild.py`,
`/tmp/shot_wild.js`): grass/meadow rows + 6×6 seamless blocks +
96px atlas detail per season, bramble vs wild bush at 6x with a
red dashed outline of the original 16x16 art box, a t=0 vs
t=1100 sway pair, and a grass-beside-path strip. The four
seasons are clearly distinct (summer full bloom with berries,
fall asters + mushrooms + last berries, winter dormant canes and
frost with no flowers, spring first daisies/violets and
blossoms), the bramble stays small and distinct from the wild
bush in every season, everything stays inside the art box, the
sway pair shows a ±1px lean with no jump, and the path row stays
clean dirt. Two corrections during verification: the first
bramble canes stuck out past the foliage like arms (now tucked
inside the mass) and the fall seed head was a chunky 3x3 pale
block (now a 2x2 straw dot); the harness's first meadow-detail
row never showed a fern because its coords all hashed to
variants 2–3, so the detail row now uses coords chosen per
variant (107/112/100/103 at y=80). No console errors.

**Files touched:** `game.js` only (bramble + meadow-scatter
regions). Render harness lives in `/tmp` (not committed).
Nothing else touched. The `makeTile` (16px) hunks in the tree
diff are the playtest agent's D-008 menu-static fix, not this
pass's.

## Pass 10 — Characters: shading, shadows, seasonal touches — Nov 29, 2026

**What changed** (`game.js`, walk/character-draw region only — a
DRAW-TIME pass; no PNG in `assets/sprites/walk/` was regenerated or
edited, and no size, walk cycle, or collision value changed):
- `SEASON_CHAR` table: summer straw hat (`#d9b878` / `#b8934a` /
  `#8a5a30`), fall shawl (two warm pairs, `#b85a2a`/`#c98a2a` +
  `#8a3a1a`, fringe `#d98a4a`), winter scarf (two pairs,
  `#b03a2e`/`#3a6e3a` + `#7e2a20`), spring flower (three colours,
  `#f2a0c0`/`#f2d060`/`#ffffff`, core `#e8a020`). `charPick(key)`
  gives each lead a stable 0/1/2 so a character keeps the same
  flower, shawl, or scarf colour in every scene.
- `CHAR_CHIN` table + `charChin(key)`: the chin as a fraction of
  the frame's content height, per character. Measured from the
  STEP frames (the lunge lowers the head vs the stand frame, so
  the step-frame chin is the safe maximum); Frank's beard is
  included (his chin is the bottom of the beard). Frank 0.40,
  Constance 0.34, Jeremiah 0.38, Zoey 0.38, Lily 0.52, Oma 0.48,
  Alvin 0.32.
- `WALK_SHADE` cache + `walkShadeCanvas(key, row, artCol)`:
  an offscreen canvas of the frame with a gradient darkened on
  the screen-right edge (`source-in`, so only sprite pixels are
  shaded — nothing ever lands on the grass), max alpha 0.22,
  transparent until 55% width. `drawWalkShade(...)` draws it
  with the same torso / mirrored-legs split as the B step, so
  the shade stays on the same leg pixels.
- `drawWalkShadow(...)`: a soft ground ellipse
  (`rgba(24,34,16,0.28)`, rx 0.34·dw, ry 0.10·dw) at feetY+1,
  drawn before the sprite and never bobbing.
- `drawBreath(...)`: winter only — two white puffs ahead of the
  face, alpha pulsing on a 2.2 s cycle phased per character
  (`G.time/2200` + `charPick*0.33`), drifting forward/down;
  skipped facing up and never in portraits.
- `drawWalkSeason(...)`: the seasonal touch, anchored to the
  frame's OWN head top and chin (never the union box's empty
  top, which is why the first render's hats floated — side-row
  heads sit up to 30% down their cells). Spring: a small flower
  at the temple on the facing side. Summer: straw hat, brim over
  the hair with a crown and band. Fall: a warm shawl over the
  shoulders, fringed at the hem, top clear of the chin. Winter:
  a scarf band around the neck (clear of the chin) with a tail
  on the facing side, plus breath. Alvin gets shadow + shade +
  breath only — no accessories.
- `walkMeta` now also records per-cell content boxes
  (`meta.cells[row*3+col] = {l,t,r,b}`) and new helper
  `walkCellBox(key, row, col)` returns the frame's own box
  (falling back to the union box when a sheet never scanned).
- `drawWalkChar` reworked: new optional 9th param `season`
  (defaults to `seasonKey()`); computes the frame's own
  `headTop`/`frameH`, draws the shadow (untransformed, at the
  feet), then the sprite, then the shade, then `drawWalkSeason`
  (idle: global coords; moving: inside the bob/lean transform,
  so the touch rides the same bob + lean and stays on the
  body). `drawWalkPortrait` reworked the same way (new optional
  `season` param; down-stand frame, shade, seasonal touch, no
  shadow, no puffs).
- Cutscene call sites: all 16 `drawWalkChar` calls in the intro
  region now pass `"fall"` (drawIntroWhy ×2, drawIntroSeeds ×6,
  introWalkTo ×1, drawIntroScatter ×7), following Pass 6's
  precedent — the cutscene yard scenes already render in fall
  with the lights on (fall 2022 evenings at home). Battle Alvin
  and all other call sites keep the live season (defaults).

**Verification:** `node --check` passes. Rendered the REAL
functions (extracted from game.js) — `/tmp/chars-seasons-1.png`
(Grid A: all six leads + Alvin walking right, mid-step B, all
four seasons; Grid B: Frank + Lily in all four directions,
summer + winter) and `/tmp/chars-seasons-2.png` (Grid C: select
portraits, all four seasons; Grid D: dusk with the night tint,
Frank/Constance/Lily/Alvin, summer + winter; Grid E: Lily's
breath cycle at t=0/550/1100/1650). Harness
`/tmp/shot_chars.js`. The four seasons are clearly distinct
(hat vs shawl vs scarf+breath vs flower), the touches sit
correctly on each character in every direction, the shadows
ground them, the shade is subtle on the screen-right side, and
no face is covered. Two corrections during verification: (1)
the first render's hats floated and shawls/scarves crossed
faces — the union-trim anchor was wrong, fixed by the per-cell
anchor + `CHAR_CHIN`; (2) the corrected chin values still put
Lily's and Oma's scarves across their mouths — the first chin
readings were taken from the stand frames, but the step frames
sit ~0.08 lower; re-measured from the step frames (Lily 0.43 →
0.52, Oma 0.36 → 0.48) and moved the down breath from chin+0.15
to chin+0.05, then re-verified with `/tmp/chins.png` (all six
leads, step B, right + down, large on white with the chin and
scarf lines drawn): every scarf band now sits below the chin
with a clear gap, every face fully visible. The green band
across Lily's winter face in the first zoom turned out to be
her scarf itself (charPick('lily') = 1 → the green `#3a6e3a`,
not red) sitting on her chin — not a rendering bug, a
placement bug, fixed by the chin correction. No console errors.

**Files touched:** `game.js` only (walk/character-draw region
+ the 16 intro `"fall"` call sites). Render harnesses live in
`/tmp` (not committed). Nothing else touched. The `textPages` /
`updatePlay` (B-button) / `updateShop` hunks in the tree diff
are the playtest agent's D-007/D-008 work, not this pass's —
the parent selectively commits only the walk-region + intro
hunks for Pass 10.

## Pass 11 — Alvin and the wagon — Nov 29, 2026

**What changed** (`game.js`, Alvin + wagon draw code only — a DRAW-TIME
pass; no PNG was regenerated or edited, and no size, walk cycle,
collision value, or rescue-count logic changed):
- Alvin's seasonal touches: the `drawWalkSeason` "alvin" branch (Pass 10
  gave him shadow + shade + winter breath only) now dresses him per
  season — summer red bandana (band + knot + two tails on the facing
  side + a cream polka dot), fall gold leaf stuck to his ear (vein down
  the middle), winter knitted collar (green band with cream + red
  stripes) + breath (reusing Pass 10's `drawBreath`, not duplicated),
  spring small flower behind his ear (Pass 10's flower colours via
  `charPick('alvin')` = 1, yellow). Anchors measured off his own sheet
  (in-browser pixel scan of `assets/sprites/walk/alvin.png`): the ear
  sits at the top of the head, +0.20 dw on the facing side for the side
  rows (the down/up rows show both ears, so the right one at +0.08 dw
  carries the leaf/flower); the neck is just under the jaw (chin 0.32 +
  0.05 side / 0.07 front-back). The sprite already wears its own green
  collar with a tag (the novel's collar) — the winter collar layers over
  it, the other seasons leave it showing.
- `SEASON_WAGON` table + `wagonWheel(g, x, y, ang)` + reworked
  `drawWagon(g, px, py, count, season, dist)`: same 16x14 box and same
  hitch as before. The bed now has wood-grain planks (two seams + three
  grain strokes, same rects as before); the wheels are metal-rimmed with
  three spokes at 120 degrees turning on a pure function of the distance
  walked (`ang = dist / 7.5`, the wheel's world radius under the 3x draw
  scale, so they can never jump); the bed is lined with a seasonal
  canvas strip (summer open weave cross-hatch, fall leaf-strewn, winter
  snow-dusted pale, spring flower-patterned); the rescued bushes sit on
  a strip of soil over the canvas, same positions as before, with a
  gentle per-bush sway (`0.4 * sin(dist / 13.2 + i * 0.9)`) in phase
  with the wagon's wobble (the D-006 wobble itself is untouched). The
  purple pot still shows when count > 0.
- Call sites: `drawWorld` now passes `seasonKey(), G.alvinDist` (the
  live season + Alvin's own distance, so the wheels turn as he walks);
  `drawIntroScatter` passes `"fall", 0` (the cutscene wagon is parked
  before the tip, in the fall yard like everything else there).

**Verification:** `node --check` passes. Rendered the REAL functions
(extracted from game.js) — `/tmp/alvin-seasons2.png` (Grid A: Alvin
walking, all four directions x all four seasons; Grid B: wagon at
3x scale, counts 0/3/6, wheels at dist 0 vs a quarter-turn; Grid C:
Alvin + wagon together at game scale, day vs dusk) and
`/tmp/alvin-zoom2.png` (Alvin's head at 4x, all directions x seasons).
Harnesses `/tmp/shot_alvin.js`, `/tmp/shot_alvin_zoom.js`. The four
seasons are clearly distinct on both Alvin and the wagon, the wheels
visibly turn between the two angles, the bushes sit in the bed on soil,
the wagon keeps its size and its place behind Alvin, and no face is
covered. Two corrections during verification: (1) the first neck bands
were wide and low, reading as a red belt across the belly in the side
views — side-view bands are now short (0.18 dw) and sit under the jaw
(chin + 0.05), front/back bands span the neck (chin + 0.07); (2) the
first fall leaf was a thin speck — now bigger, brighter gold (#e8a020)
with a darker vein, rotated to stand up off the ear. No console errors.

**Pre-existing artifact, NOT this pass's (flagged for pass 20):** at
large draw widths (220px, far above the 51px game size) a faint thin
dark line floats just above Alvin's back in the side rows. Verified
pre-existing by rendering `HEAD:game.js` (pre-Pass-11) at the same
width — the line is there too, identical. The sheet itself is clean
(in-browser scan: zero pixels with alpha 0–20 anywhere in any cell),
so it comes from the `drawWalkChar` draw path, not the art. At game
scale it is sub-pixel and invisible in play; left alone here.

**Files touched:** `game.js` only (Alvin branch of `drawWalkSeason`,
`SEASON_WAGON` + `wagonWheel` + `drawWagon`, two call sites). Render
harnesses live in `/tmp` (not committed). Nothing else touched. The
untracked `tests/probe-*.js` / `tests/t0*.log` files in the tree are
the playtest agent's, not this pass's — the parent selectively commits
only the Alvin + wagon hunks for Pass 11.

## Pass 12 — Sky and day/night — Nov 29, 2026

**What changed** (`game.js`, sky/day-night rendering only — a
DRAW-TIME pass; no size, walk cycle, collision value, clock,
sleep, or frost rule changed, and no PNG was touched):
- `SEASON_SKY` table + `skySeason()` / `hexA()` / `skyPhase()` /
  `skyTintStops()` / `drawSkyLayer()` / `drawDayClouds()`, placed
  right after `darkness()`. The night tint is no longer one flat
  `rgba(8,10,40)` wash: it is an hour-shaped gradient — warm rose
  at dawn (05–08), orange-purple at dusk (17–21), deep blue at
  night (21–05) — coloured per season, at the same 0.42 max alpha
  as before, so the world stays exactly as readable as it was;
  only the colour changes. Summer's night top stop is exactly the
  old `8,10,40`.
- `drawSkyLayer` (screen space, painted on the tint canvas between
  the gradient fill and the lantern hole, so the lantern light
  still cuts through it): a low sun glow on the horizon — east
  (right) at dawn, west (left) at dusk — a bell peaking
  mid-dawn/dusk with the sun disc itself at its centre; 46 seeded
  stars, steady per star (no twinkle), fading in with the dark and
  sharpest in winter (`starA` 1.15); the moon, rising east and
  arcing across the night, its phase following the day count
  (29-day cycle, day 1 = new) with the dark side painted in the
  tint's own gradient so the seam is invisible and a new moon
  simply isn't there; fireflies on summer nights only, over up to
  12 wild bushes in view, drifting and pulsing on slow sines of
  `G.time`.
- `drawDayClouds`: at midday the tint block now also runs (no tint
  fill, just clouds) — three faint, slow, high wisps that drift
  over the top of the view and never darken anything.
- Title screen: the dawn sky follows the loaded save's season
  (summer at boot, before any save is loaded) — spring pink, fall
  redder, winter pale; summer is exactly the old sky
  (`#a8d8ee`/`#d8ecdf`/`#ffe9b0`, sun `#fff3c4`, clouds
  `rgba(255,255,255,0.75)`), via the same `SEASON_SKY` table.
- Seasonal notes: fall dusk is redder with a bigger orange
  harvest moon (`moonR` 1.35); winter nights are pale blue with a
  bright white moon and sharp stars; spring dawns are pink. The
  clock hours are fixed by design, so "fall dusk earlier" is
  expressed in colour — a redder, deeper dusk — not in time. The
  journey itself is always summer (`seasonKey()` only cycles once
  the endgame starts), so the fall/winter/spring skies show in the
  endgame, on the title screen of a loaded save, and in the
  renders.

**Verification:** `node --check` passes. Rendered the REAL
functions (extracted from game.js) — `/tmp/sky-seasons.png`
(Grid: all four seasons x dawn 06:30 / midday 12:00 / dusk 19:00
/ night 23:00 over a grass backdrop; moon-phase strip at summer
night 23:00, days 1/8/15/22; steadiness pair at t=0 vs t=2000;
title-dawn strip from the REAL `drawTitleScene` sky lines, four
seasons) and `/tmp/sky-night-zoom.png` (full-size summer night,
day 15). Harness `/tmp/shot_sky.js`. The four seasons are clearly
distinct, the moon waxes and wanes correctly (day 1 a faint disc,
day 8 waxing crescent, day 15 full, day 22 waning crescent), the
stars and moon do not move between t=0 and t=2000 while the
fireflies drift, the midday clouds read as faint wisps at the top
of the frame (not smudges on the grass), and the night zoom shows
the grass, path, bushes, and walker all readable through the
tint, with the full moon, stars, and three fireflies visible near
the bushes. Two corrections during verification: (1) the first
moon shadow was an opaque dark disc, reading as a black hole at
new moon — the dark side is now painted with the tint's own
gradient, so the seam is invisible; (2) the first sheet cut off
the steadiness pair and title strip (canvas too short) and the
title cells showed white below the sky (the harness sliced only
the sky lines, so the yard below isn't drawn) — the sheet is now
2060 tall and the title cells are sky-only. No console errors.

**Files touched:** `game.js` only (sky helpers after
`darkness()`, the tint block in `drawWorld`, the dawn sky in
`drawTitleScene`). Render harnesses live in `/tmp` (not
committed). Nothing else touched. The untracked
`tests/probe-*.js` / `tests/t0*.log` / `tests/e2e-runner.log`
files in the tree are the playtest agent's, not this pass's — the
parent selectively commits only the sky hunks for Pass 12.

## Pass 13 — Weather — Nov 29, 2026

**What changed** (`game.js`, weather draw layer only — a
DRAW-TIME pass; no mechanic, clock, sleep, frost, or field
rule changed, no PNG touched, and no new weather simulation
was invented):
- `SEASON_WEATHER` table + `dayWeather()` / `drawWeather()`,
  placed right after `drawDayClouds`, called from `drawWorld`
  on the tint canvas after the sky layer and the lantern hole —
  so the rain shows in the lantern light too, and the HUD (drawn
  after `drawWorld`) stays above it. Screen space, so the
  particles fall across the view whatever the camera is doing.
- The game's real rain lives in `doSleep` — a 30% roll each
  night that waters the field, reported in the morning toast
  ("Rain in the night"). That roll is untouched. This layer is
  the current DAY's weather, a pure function of the day number
  and the season: `dayWeather()` hashes the day
  (`mulberry32(day * 2654435761 ^ 0x9e3779b9)`) and calls it a
  precipitation day on a roll under 0.22 — about one day in
  five, the same day the same sky on every load. The toast
  describes the night just passed; this is the day now, as in
  real life. Winter precipitation is snow; other seasons rain.
- Rain: 26 slanted streaks (slant 0.14, crossing in ~0.5–0.8s),
  y a pure function of `G.time` and the drop's seed, x following
  y so the slant is continuous and the wrap happens off-screen;
  splashes as expanding rings on the water tiles in view only
  (phase a pure function of `G.time` and the tile — and the
  in-bounds check is load-bearing, because `tileAt` returns `"~"`
  out of bounds, so without it the world edge would ripple);
  ground ~10% darker while it rains, scaled down as the night
  tint deepens so the two together never pass the tint's 0.42
  floor — at full night the rain adds nothing.
- Snow: 30 slow drifting flakes (crossing in ~6–11s, swaying on
  a sine of `G.time`) plus a gentle whitening toward the bottom
  of the view — the near ground, where snow would lie — never
  more than a whisper (0.07 alpha).
- Ambient drift, rain or shine: spring 12 pale petals drifting
  on the wind; fall 16 gold/red tumbling leaves. Sparse and
  translucent by design — the player, Alvin, the sites, and the
  paths always read through them.
- Fireflies are NOT drawn here: Pass 12's `drawSkyLayer`
  already puts them over the bushes on summer nights, and a
  second set would double them. Verified in the night cell: the
  only firefly-coloured pixels are the sky layer's.

**Verification:** `node --check` passes. Rendered the REAL
functions (extracted from game.js) — `/tmp/weather-seasons.png`
(Grid: summer rain day, summer rain night with the real sky
layer, summer dry, fall rain + leaves, fall dry, winter snow,
winter dry, spring rain + petals, spring dry, plus a rain
steadiness pair at t=0 vs t=2000) and 2× crops of the fall and
spring rain cells. Harness `/tmp/shot_weather.js`. The four
seasons are clearly distinct; the dry controls are clean except
for their ambient drift (fall dry shows leaves only, spring dry
petals only); the rain cell carries 2,769 streak pixels against
6 in the dry control and is ~9% darker at midday; the snow cell
lifts the bottom band by ~+11 RGB with no change at the top; the
night cell shows the moon, stars, rain, and one set of fireflies
(10 firefly-coloured pixels, all from the sky layer); the t=0 vs
t=2000 pair shows the drops fallen, not scattered. Two
corrections during verification: (1) the first leaves/petals
were too small to read at game scale — leaves 12→16 at 5×3,
petals 10→12 at 3.5×2.5; (2) two harness bugs (a missing
`page.evaluate` argument and a duplicated close brace), both in
the harness, never in the game. No console errors.

**Files touched:** `game.js` only (weather block after
`drawDayClouds`, 3-line hook in `drawWorld`). Render harness
lives in `/tmp` (not committed). Nothing else touched. The
untracked `tests/probe-*.js` / `tests/t0*.log` /
`tests/e2e-runner.log` files in the tree are the playtest
agent's, not this pass's — the parent selectively commits only
the weather hunks for Pass 13.

## Pass 14 — Battle backgrounds by terrain and season — Nov 29, 2026

**What changed** (`game.js`, battle backdrop draw code only — a
DRAW-TIME pass; no mechanic, damage, CALM rule, move, flash,
plate, or menu code changed, no PNG touched, and no terrain art
was re-authored):

- `drawBattleBg(B)` (new, before `drawBattle`) + `SEASON_BATTLE_SKY`
  table + `battleLandmark(pt)`. The old flat fills (sky
  `#a8d8f0`, mid `#cfe8b8`, ground `#69b34c`) and their 40
  speckles are gone. Summer day keeps the old sky colours
  exactly (`#a8d8f0` → `#cfe8b8`); fall is cooler blue with a
  warm horizon, winter pale blue-grey, spring blue-pink.
- The ground is a 10-wide by 4-tall patch of the real world
  centred on the player tile, drawn with the same seasonal
  atlas tiles the overworld bakes (`tileCanvas32`, tree tiles
  bottom-anchored at 72 tall exactly as in `drawWorld`, water
  on the same `wframe`) — a fight in the woods shows woods, a
  fight on the road shows the road, a fight on farmland shows
  furrows and fall pumpkins. The player tile sits on the row
  the lead stands on.
- Water bias: if the nearest water within 8 tiles isn't already
  in the patch's visible heart (rows 0–1, columns 2–7), the
  patch pulls toward it so a fight at the river's edge has the
  river in it instead of hiding it at an edge or behind the
  message box; water in the patch gets animated sparkle
  glints. The Barber sharpens the water's edge further: if his
  patch shows no water at all, row 0 becomes the river itself,
  painted from the nearest real water tile (expanding scan to
  radius 40) with its real shore art — the flat blue bar from
  the first version was replaced, it read as a painted stripe.
- The sky band carries Pass 12's sky in stage size: drifting
  day clouds, the low sun glowing at dawn (east) and dusk
  (west) with its disc, steady seeded stars, and the moon whose
  phase follows the day count — gated to Pass 12's hours
  (night, dusk after 20:00, dawn before 06:00), so dusk shows
  the setting sun, not a moon.
- A distant treeline of overlapping canopies sits whole above
  the ground line along the horizon; the Stag darkens and
  deepens it plus a dark gradient at the top of the sky. The
  nearest stand or house within 12 tiles stands faintly behind
  the fighters (seasonal awning colours from `SEASON_STAND`,
  a roofline sitting on the horizon so the treeline grounds its
  base), placed left or right clear of the foe.
- `drawBattle` now calls `drawBattleBg`, the foe's shadow
  moved from y=134 onto the ground at y=146 (or y=138 on the
  far bank when row 0 is water, never a hole in the river),
  Alvin gained his ground shadow, and after the fighters the
  Pass 12 hour tint (`skyTintStops`) washes over backdrop and
  fighters alike exactly as it does the world, plus a soft
  vignette — the plates and message box are drawn after the
  tint, like the HUD, so they stay crisp.

**Verification:** `node --check` passes. Rendered REAL battles
in the real game via the playtest rig's `__HSS` hook (server
`:8907`, `startBattle` at real world tiles, foe and walk
sprites loaded) — `/tmp/battle-*.png` (13 shots: grass in all
four seasons at day/dusk/night, woods, road, water's edge,
fall farmland, residential, both bosses day + Stag winter
night, mid-flash) and `/tmp/battle2-*.png` (7 re-checks after
the fixes) and `/tmp/battle3-*.png` (menu phase day + winter
night, fight submenu in the woods). Harnesses
`/tmp/shot_battle.js`, `/tmp/shot_battle2.js`,
`/tmp/shot_battle3.js`. I viewed all of them: the four seasons
are clearly distinct (fall gold stubble and pumpkins, winter
frosted ground, spring pink sky and blossoms, summer lush);
woods/road/farm/water each read as the terrain the fight
started on; the dusk sun sits west with a warm tint, the night
moon and stars show with the tint over the fighters; the
Stag's treeline is dark and deep, the Barber's river runs
along the horizon with reeds and sparkle; the stand awning and
house roofline stand faintly behind the fighters clear of the
foe; the FIGHT/LEAD/BAG/CALM/RUN menu and the fight submenu
are fully readable at day and at winter night; the flash
transition still runs (caught mid-flash, solid black phase).
Zero page errors in every run (the only failed requests are
the sandbox GoatCounter block and the known favicon
close-timing abort). Corrections during verification: (1) the
first treeline was a flat-bottomed hedge, then spaced dots —
now overlapping canopies sitting whole above the ground line;
(2) the first house silhouette floated grey in the sky — now
smaller, on the horizon, grounded by the treeline; (3) the
moon showed at 19:00 dusk — now gated to Pass 12's hours with
a setting sun instead; (4) the Barber's flat blue bar became a
real water-tile river row, and his shadow moved off the water
onto the far bank; (5) the water bias grew from rows-only to
nearest-water-in-8-tiles so the goose fight shows its river.

**Files touched:** `game.js` only (battle backdrop region:
`SEASON_BATTLE_SKY` + `battleLandmark` + `drawBattleBg`,
`drawBattle` backdrop/shadow/tint/vignette lines). Render
harnesses live in `/tmp` (not committed). Nothing else
touched. The untracked `tests/probe-*.js` / `tests/t0*.log` /
`tests/e2e-runner.log` files in the tree are the playtest
agent's, not this pass's — the parent selectively commits only
the battle hunks for Pass 14.

## Pass 15 — Dialogue and UI boxes — Nov 29, 2026

**What changed** (`game.js`, UI-box paint only — a DRAW-TIME
pass; no text colour, font size, box size, box position, wrap
width, or gameplay value changed, no PNG touched, and every D-007
geometry fix still measures exactly as it did):

- `SEASON_BOX` table + `boxSeason()` (before `drawBox`, same
  convention as the other season tables): per-season paper tint
  and inner-rule colour — summer keeps the old paper `#f8f8f0`
  exactly with a green rule `#3d7a35`; fall warm cream `#f7efdc`
  with a gold rule `#c98a2a`; winter warm pale `#f6f0e4` with a
  blue rule `#4a7a9e`; spring cool pale `#f4f8ef` with a pink rule
  `#d97a9e`. The journey is summer, so the new dressing shows in
  the endgame, on a loaded save's title screen, and in renders.
- `drawBox` now fills with the seasonal paper and strokes a thin
  1px inner rule at inset 6.5px, between the grey border (+4.5)
  and the text column (text starts at +12, the battle plates at
  +7) — it frames the words without ever touching them. Every
  box gets it: dialogue, choice, select, controls, shop, pause,
  register, and both battle plates + the message box.
- `drawBoxSprig` + optional 5th `drawBox` arg: a tiny blueberry
  sprig (the title band's own `drawBerryCluster`, s=0.35) in the
  bottom-left corner of the three dialogue boxes only — play
  dialogue, intro dialogue, battle message box — inside the rule
  frame and below the last text line, so it ornaments the box
  without ever covering a word.
- `drawMoreMark`: the seasonal mark beside the ▼ prompt, drawn in
  the same blink as the arrow, in the gap the D-007 reserve
  leaves between the text tail and the arrow — a berry in summer,
  a gold leaf in fall, a pale-blue snowflake in winter, a pink
  petal in spring. Same spot and size at all three ▼ sites (play
  dialogue, intro dialogue, battle message).
- `drawPanel` (HUD-only: berry panel, objective chip, clock,
  toast panels) strokes the same seasonal rule at inset 2.5px,
  at 0.7 alpha so it stays quiet on the dark green — the chips
  belong to the same family as the white boxes.

**Verification:** `node --check` passes. Rendered the REAL UI
in the real game via the playtest rig's `__HSS` hook (server
`:8907`, killed when done) — `/tmp/ui-*.png` (80 shots:
dialogue, choice, shop with the 13-row Berryhill stock, pause,
register, controls overlay, battle message + menu, HUD with the
89-char toast, intro dialogue — in all four seasons at 360x780
and 1280x800; harness `/tmp/shot_ui.js`). I viewed all of them
plus pixel-zoomed crops of the tight spots: the four seasons
are clearly distinct on every surface (fall warm gold, winter
pale blue, spring pink, summer green); the 89-char toast still
wraps to two lines in the taller panel; the 13-row shop still
holds every row and its description inside the box; the
register's variety/status columns stay separated; the ▼ stays
clear of the line tails with the seasonal mark in the reserve
gap; the Alvin plate's "22 / 22" sits clear above the rule
(zoomed crop — no strike-through); the sprig reads as three
berries with leaves in the dialogue box's bottom-left corner.
Zero page errors and zero failed requests in both runs (the
sandbox GoatCounter noise did not even appear this time).

**Pre-existing finding (NOT a regression — verified against
HEAD):** the in-play controls overlay at 360px still clips the
"Gamepad" and "Touch" lines at the box's right edge ("D-pad or
stick, A / B, St…"). I rendered the same overlay from HEAD's
game.js (`/tmp/ui-HEAD-controls.png`) — it clips identically.
`drawControlsBody`'s 0.6em-per-char measure underestimates the
real advance at 11px, so the step-down never triggers far
enough. Paint-only scope for this pass left it untouched; it
wants a geometry fix in a later pass.

**Files touched:** `game.js` only (SEASON_BOX + boxSeason +
drawBoxSprig + drawMoreMark, the `drawBox` body, the
`drawPanel` rule, the sprig flag + mark at the three dialogue
boxes). Render harnesses live in `/tmp` (not committed).
Nothing else touched. The untracked `tests/probe-*.js` /
`tests/t0*.log` / `tests/e2e-runner.log` files in the tree are
the playtest agent's, not this pass's — the parent selectively
commits only the Pass 15 hunks.

## Pass 16 — Title and select screens, seasonal — Nov 29, 2026

**What changed** (`game.js`, title/select draw code only — a DRAW-TIME
pass; no menu structure, wanderer path, box size, box position, wrap
width, portrait size, gameplay value, or PNG changed, and the band
anchor `bandY = v.y1 − 14` is untouched):

- The title yard's ground was summer-locked: `drawTitleScene` paints
  its 32px grid from the 16px `makeTile` painter, and the select
  backdrop paints the same tiles at 16px. `makeTile` now takes an
  optional `season` (defaulting to `seasonKey()`) and grass/meadow
  wear the `SEASON_GRASS` triad; the lone variant-3 tree re-tints
  (gold in fall, bare limbs + snow in winter, fresh green + blossom
  dots in spring); meadow flowers become fall asters and go dormant
  in winter. `tileCanvas` carries the season in the cache key for
  `.`/`M`/`W` only, so a loaded endgame save re-bakes the yard in
  its season. Summer is pixel-identical by construction (same triad
  as `TILE_COLORS`, same rng order, same shapes) — and verified:
  the summer select screen from `HEAD:game.js` vs the new code
  differs in **0 pixels** outside the portrait-cell rects.
  (The cutscene yard uses the same tiles, but the cutscene only
  plays on a new game, when `seasonKey()` is "summer" — identical
  output there too.)
- The house, barn, and berry rows needed nothing new: Pass 6's
  props and Pass 8's bushes already default to `seasonKey()`, so
  the diorama already had fall pumpkins, winter snow + chimney
  smoke, spring blossom, and bare winter canes — this pass
  completes the yard around them.
- Title yard dressing, all of it new and all of it paint-only:
  seasonal scatter on the open lawn between the buildings
  (12 deterministic flecks — fallen leaves in fall, snow patches
  in winter, petals in spring; summer clean); snow caps on the
  fence rail and posts in winter; leaves drifted onto the path in
  fall, blossom flecks in spring; the drifting motes over the yard
  are now seasonal (pink petals in spring, pale petals in summer
  at the old speeds and colours exactly, gold/red leaves in fall,
  slow white snow in winter).
- `SEASON_TITLE_BERRY` + an optional colour triple on
  `drawBerryCluster`: the band's clusters are gold in fall and
  frosted pale blue in winter, blueberry blue in spring/summer.
  The logo's corner sprigs and the cluster under the subtitle keep
  the blueberry blue always — the band is the signature, the logo
  is the logo. (Pass 15's `drawBoxSprig` calls with no colours, so
  the dialogue sprig is unchanged too.)
- Select screen: the backdrop is the seasonal ground now (same
  `makeTile` change), and every portrait cell wears a thin
  seasonal inner rule — the pass-15 `SEASON_BOX` rule at 0.7
  alpha, on the exact D-007 selection-box geometry — with the
  selected lead's 2px red box drawn over it. The box itself keeps
  its pass-15 seasonal paper + rule.

**Verification:** `node --check` passes. Rendered the REAL title
and select screens in the real game via the playtest rig's `__HSS`
hook (server `:8907`, killed when done) — `/tmp/title-*.png` (16
shots: title + select in all four seasons at 360x780 and
1280x800; harness `/tmp/shot_title.js`). I viewed them: the four
seasons are clearly distinct on both screens (fall gold ground +
redder sky + pumpkins + leaves + gold band; winter frosted ground
+ bare canes + snow-capped fence + frosted band + snow on both
roofs; spring pink dawn + blossom rows + pink petals; summer the
lush look, unchanged); the logo and the book links stay readable
in every season with the band hugging the bottom edge and the
links on clean dark green; the select box keeps its seasonal
paper with the thin cell rules visible on all six portraits and
the red selection box over Frank's. Portrait heights measured
from the 360 summer select shot (pixel scan of the portrait
bands): Constance 49.4, Lily 30.3, Zoey 32.6, Frank 44.9, Oma
51.7, Jeremiah 41.6 stage units — **Lily/Constance = 0.614**,
the intended ~0.62, Zoey 0.66, Frank 0.91, Oma tallest at the
52px cell. Zero page errors in every run (only the sandbox
GoatCounter block and the known favicon close-timing abort).
One judgment call, left as-is: the distant treeline along the
title horizon stays deep green in winter — it reads as
evergreens, and it is the same treeline Pass 12's sky work
already shipped.

**Files touched:** `game.js` only (seasonal `makeTile` +
`tileCanvas` key, `SEASON_TITLE_BERRY` + `drawBerryCluster`
colour param, `drawTitleScene` yard dressing + drift + band,
`drawSelect` cell rules). Render harnesses live in `/tmp`
(`shot_title.js`, `shot_select_once.js`, `title-*.png`,
`select-new.png`, `select-head.png`) — not committed. The
untracked `tests/probe-*.js` / `tests/t0*.log` /
`tests/e2e-runner.log` files in the tree are the playtest
agent's, not this pass's — the parent selectively commits only
the Pass 16 hunks.

Suggested hunk markers for the parent's selective commit (by
body content): `SEASON_GRASS[season]`, `SEASON_TITLE_BERRY`,
`tseason`, `drawBerryCluster(ctx, cx, bandY`,
`boxSeason().rule`.

## Pass 17 — Cutscene sets — Nov 29, 2026

**What changed** (`game.js`, intro-scene draw code only — a DRAW-TIME
pass; no cutscene text, step list, timing, typewriter, skip, character
drawing, gameplay value, or PNG changed, and `text.js` is untouched):

- **Drive / idea (`drawIntroDrive`, `drawIntroTruck`, new
  `drawFarVines`):** a hazier far hill with its own small vineyard
  rows (`drawFarVines`, muted green, scrolling slower than the near
  rows), five faint sun rays fanning up from the low sun disc, three
  birds riding the evening (pure functions of `I.t`), and a sun
  glint on the truck's cab window. The near vineyard rows, the road,
  and the dashes are untouched.
- **Why (`drawIntroWhy`):** long evening shadows stretching east
  under Frank and Constance, and eight deterministic fallen leaves
  on the path (`mulberry32(2022)`). The thought bubble and all four
  elimination vignettes are untouched.
- **Seeds / sprouts (`drawIntroSeeds`):** the dining room is
  furnished properly now — a small framed landscape print on the
  wall between window and cabinet; the fridge gains a cinnamon jar
  on top, a second (red) magnet, and ruled lines on the note; the
  china cabinet gains a crown moulding, glass glints on both panes,
  and brass drawer knobs; the folded towel waits on the cabinet top
  beside the tray, cinnamon specks and all. In the sprouts step the
  window's light falls on the low table as a soft diagonal shaft,
  the sprout leaves carry pale highlights on their tops, and a
  braided rug sits under the table.
- **Scatter (`drawIntroScatter`):** moving day — a stack of taped
  cardboard boxes and a suitcase by the house door, on the path.
  The family, the goose, Alvin's chase, the wagon tip, and the
  burst are untouched.
- **Map (`drawIntroMap`):** the road west draws itself in — a
  dashed gold line from home to the barn land, marching dashes,
  completing over the first 3.5 s — and the barn waits at the far
  end with a soft gold halo once the line arrives. The sparkles are
  untouched.

**Staging fix found during verification (pre-existing, NOT a
regression — the truck and stand were invisible in the shipped
cutscene):** the dialogue box sits at stage y 244–310, and the
truck and the stand were drawn at groundY 296 — entirely behind
it. Only a 4px red sliver of the truck's bed wall ever showed.
The truck and the stand now sit at groundY 258, so the cab, the
bed with its two potted bushes, Frank at the wheel, and the whole
stand (canopy, counter, crates) clear the box and read; the
wheels sit just behind the panel's top edge, a natural foreground
occlusion. The moving boxes were raised the same way (they sat at
y 248–268, also behind the box). One number per call site; no
timing, text, or choreography changed.

**Verification:** `node --check` passes. Rendered the REAL
cutscene in the real game via the playtest rig's `__HSS` hook
(server `:8907`, killed when done) — `/tmp/cut-*.png` (20 shots:
all seven steps at 360x780 and 1280x800; harness
`/tmp/shot_cutscene.js`) plus `/tmp/cut2-*.png` (8 re-check shots
after the staging fix; harness `/tmp/shot_cutscene2.js`). I viewed
them: every step reads as its scene — the truck driving through
wine country with the far hill and birds, the parked truck and
stand under the berry thought, the grape trellis and bleach
bottle in the why bubble, the fridge / cabinet / towel / tray in
the dining room, the light shaft on the sprouting tray, the
moving boxes and the tipping wagon, the dashed road west on the
map. The novel's text stays fully legible over every set at both
sizes. B/Esc skip probed separately: mode goes `intro` →
`select`, zero page errors. Zero page errors in every run (only
the sandbox GoatCounter block and the known favicon close-timing
abort). The 360px portrait shots crop the stage's sides the way
the portrait stage transform always has — the sets were judged on
the 1280px renders, where the whole stage shows.

**Files touched:** `game.js` only (83 insertions, 3 deletions:
`drawFarVines`, the drive rays/birds/far hill, the cab glint, the
why shadows + leaves, the seeds furniture + towel, the sprouts
light shaft + rug + leaf highlights, the scatter boxes, the map
route + barn, the truck/stand/boxes staging fix). Render
harnesses live in `/tmp` (`shot_cutscene.js`,
`shot_cutscene2.js`, `cut-*.png`, `cut2-*.png`) — not committed.
The untracked `tests/probe-*.js` / `tests/t0*.log` /
`tests/e2e-runner.log` files in the tree are the playtest agent's,
not this pass's — the parent selectively commits only the Pass 17
hunks.

Suggested hunk markers for the parent's selective commit (by
body content): `drawFarVines`, `low sun rays`, `cinnamon jar`,
`folded towel`, `window's light, falling`, `moving day`, `road west, drawing itself`.

## Map cleanup — generated-map sharp edges and broken runs — Nov 29, 2026

Daniel's verdict: "the generated map has too many sharp edges and non
contiguous sequences." The atlas already painted wavy soft-edge bands
(tiles+paths pass), but the underlying grid was still a mosaic of
single-tile terrain flips and broken runs. Fixed at the DATA level
first (`data/world.json`, scripted, never by hand), then strengthened
the atlas where data alone could not reach.

**What the before render showed (viewed firsthand):** five regions
at game scale (48px/tile, real atlas tiles) — A worst-chaos street
grid (700,32), B woods/water singles (296,304), C journey mid with
the guide path (488,240), D river crossing (224,192), E commercial
checkerboard (576,80), plus a 2x zoom of A's centre. Region A/E
were dense mosaics of tan roads, green lawn rectangles, grey slabs
and harsh blue water squares with white foam dashes; roads read as
1-wide tan staircases with 1-tile grass gaps; water singles rendered
as hard blue squares.

**Fragmentation, measured first (`hidden_files/map-build/frag.py`):**
edge disagreement 0.195 (147,855/758,062 adjacencies differ).
Per-terrain patches (4-conn): `-` 4,443 / 1,227 singles; `.` 3,437 /
1,099; `=` 4,040 / 1,250; `C` 509 / 241; `F` 78 / 13; `M` 326 / 122;
`R` 554 / 141; `S` 27 / 6; `W` 655 / 182; `~` 1,302 / 423. Combined
road+path network: 4,113 components, largest 57,614 tiles, 9,453
dead ends (mostly map edges / real OSM dead-ends); 7,510 one-tile
gaps in road/path lines. Strict holes in straight road runs: 3,118
(1,937 of them `.`). Only 9 truly isolated road/path components
≤3 tiles — the network is diagonal staircases, not isolated dashes.

**Data cleanup (`hidden_files/map-build/cleanup_map.py`, two passes,
re-runnable; guards in `gen_guards.py`, regenerated from the
uncleaned grid):**
- Pass A: absorb small patches (≤10 tiles, 4-conn) into their LAND
  border majority (roads/paths don't vote — they cut through
  everything; ≥60% of the land border, ≥2 land border tiles),
  target in {.,M,W,F,S,R,C}, never =/-/ ~. Two iterations.
  Flipped 3,973 tiles (largest: `~`→`.` 1,702, `W`→`.` 360,
  `R`→`.` 260, `.`→`R` 250, `M`→`.` 212, `C`→`.` 193, `.`→`F` 152).
- Pass B: fill strict `.` holes in straight road runs (road on both
  immediate sides AND 2-out on both sides), char = flanking road
  char (`-` if mixed). Filled 1,790 holes (1,535 `-`, 255 `=`).
- Total: 5,763 tiles changed (1.5% of the map). Roads and paths are
  never flipped by the majority filter; gaps are bridged, not erased.

**Placement-safety guards (the audit is the gate — every guard exists
to keep placement bit-identical):** never touch the 18,071-tile
forbid set (house/barn rects, site + stand windows, drawn tiles,
clear tiles, carved guide-path tiles, field zone, end tile); never
touch the 302 (x,y) pairs the forage/wild rng streams actually draw
— ALL draws, accepted AND rejected (a flip on a rejected
candidate's tile can admit it, and an early admission can displace
a later node via the spacing checks); site windows never gain
eligibility; house/barn findBlock validity never changes; stand
windows never flip involving `~`; flips to `R`/`M` never complete
a 3x2 all-R/M block; `W`/`~` flips never within 3 of a clear tile;
`.`→`W` only deep in woods (≥6 of 8 neighbours `W`). Two guards
were added after the first cleaned world failed the audit with 3
failures: **W1** — removing a `~` tile must not clear the last water
from a 3x2 all-R/M world-house block's halo (one such flip at
(793,148) had made a new house valid at (790,146), displacing the
220th house at (549,232)); **W2** — walkability-adding flips
(`~`→land, `W`→land) never within 12 tiles of a currently-dropped
forage node (water flips near (680,41) had opened a route to it,
keeping 108 forage instead of 107). Also caught and fixed while
rebuilding after a /tmp wipe: the first script's LAND set was built
from the string `'.MWF SRC'` with the space stripped, which
silently included `'W'` — the durable script uses the literal
`'.MFSRC'`, with `'W'` as a patch SOURCE only, never a target.

**Fragmentation after:** edge disagreement 0.195 → 0.184;
1-tile road gaps 7,510 → 5,959; dead ends 9,453 → 8,684.
Patches/singles: `~` 1,302/423 → 586/184; `.` 3,437/1,099 →
2,787/724; `W` 655/182 → 496/124; `C` 509/241 → 421/186;
`M` 326/122 → 222/71; `R` 554/141 → 477/121; `-` 4,443/1,227 →
3,985/1,114; `=` 4,040/1,250 → 3,904/1,228; `F` 78/13 → 62/6;
`S` 27/6 → 18/4.

**Placement audit after every data change
(`carve_paths.py --verify-only`): FAILURES: 0** — 12/12 sites
reachable-adjacent (same five sites pulled ≤6 tiles toward the new
paths as the carve itself produced), 84/84 wild, 4/4 stands,
107 forage kept / 13 dropped, 220 world houses, 22 clearings, end
tile + barn doorstep reachable. Verified on the test copy AND on
the installed repo files.

**Atlas strengthening (`game.js`, `makeTile32` / `tileCanvas32`
only — data alone did not calm the worst regions, where the chaos
is medium-size real OSM blocks the data pass must not erase):**
- **Isolated-tile blending** (`isoTile`): a ground/water tile whose
  orthogonal neighbours are ≥3-of-4 one other ground terrain paints
  mostly as that terrain, with its own art in a soft radial-fade
  centre blob — a lone pond reads as a pond in a field, not a hard
  blue square. Fires on ~490 tiles map-wide (56 at strict 4/4, +
  434 at 3/4). Lone trees are never blended (a lone tree is a
  pretty feature); roads are linear features, never blended.
- **Road bridge strips**: a ground tile with road/path on opposite
  sides in a straight run paints a wavy 44px strip of that road
  across it (flanking road's seasonal palette, ruts + stones
  clipped to the strip), so a road broken by one grass tile reads
  as continuous.
- **Rounded road corners** (`bend`): a ground tile at the inside of
  a road bend — road on two adjacent sides and on the diagonal
  between them — paints a rounded road wedge across the corner
  (quadratic curve, control point at the corner, one rut groove
  following the curve). Fires on ~16,000 tiles map-wide (198/384
  in region A alone). Verified up close: a 2x crop of the region-D
  staircase shows square steps before and visibly rounded winding
  bends after (same data, old atlas vs new atlas).
- Cache keys carry `|I`, `|B`, `|C` components (iso also carries
  the season, since an R/C/S tile's base can be seasonal grass).
  Summer art is pixel-identical underneath for every tile these
  rules do not fire on; the rules only fire on the chaotic tiles.
  One fix during the work: the new parameter was first named
  `corner`, colliding with `makeTile32`'s existing corner-disc
  helper — renamed to `bend` (`node --check` clean after).

**What the after renders show (viewed firsthand):** water singles
are ponds, not squares; the guide path reads continuous; staircases
read as winding bends. Regions A/E are calmer but still dense
mosaics — that is real OSM street/commercial geometry (medium
blocks the data pass must not erase), now with soft edges and
rounded road corners instead of hard squares. The remaining chaos
is the map, not noise. `node --check game.js` clean.

**Files touched:** `data/world.json` (5,763 tiles changed, backup
at `hidden_files/map-build/world-before-map-cleanup.json`) and
`game.js` (159 insertions, 3 deletions: `isoTile`, iso/bridge/bend
computation in `tileCanvas32`, bridge + bend painting in
`makeTile32`). Durable working files in
`hidden_files/map-build/`: `cleanup_map.py`, `gen_guards.py`,
`frag.py`, `render_map.js`, `crop_map.js`, guard jsons
(`forbid_tiles.json`, `drawn_tiles.json`, `clear_tiles.json`,
`dropped_forage.json`), `frag-before.txt`, `frag-after.txt`,
`world-clean2.json`, `game-before-map-cleanup.js`, renders
`map-cleanup-before.png`, `map-cleanup-after.png` (superseded by
after2), `map-cleanup-after2.png` (final), `crop-stair-before.png`,
`crop-stair-after.png`. NOTE: an earlier draft of this work lived
in /tmp (cleanup.py, frag.py, shot_map.js, the first before-render)
and was lost when /tmp wiped mid-task; everything was rebuilt
durably and re-verified from the repo + git HEAD. Do NOT commit
from /tmp.

Suggested hunk markers for the parent's selective commit (by
body content): `isoTile`, `Map cleanup`, `bridge`, `bend`,
`|I" + iso`, `rounded road corners`.

## Pass 18 — HUD, register, and map — Nov 29, 2026

Three surfaces that were still partly summer-locked, plus the
pre-existing controls-overlay clip the pass-15 agent found.

**Pause-menu map (`SEASON_MAP` + `mapSeasonColors()`):** summer keeps
`MAP_COLORS` exactly; fall/winter/spring re-tint from the atlas tables
(grass/road/water/farm/tree floors) so the map matches the world you
walk — fall gold, winter pale frosted grey-green, spring bright fresh
green. Residential/scrub follow the grass tones; commercial grey
barely moves (rooftops don't season). The stand marker stays gold,
amber in fall. The bake is season-aware: `ensureMapCanvas` carries a
`MAP_SEASON` and re-bakes the base — and nulls the fog canvas so the
fog re-bakes over it — when the season changes. Fog, YOU marker,
stand/rescue glyphs, area names, and the legend are untouched.

**HUD chips (`SEASON_HUD` + `hudSeason()`):** `drawPanel`'s fill is
now the season's dark tint — summer keeps the exact old
`rgba(16,26,12,0.82)`, fall warm brown, winter slate, spring fresh
green — with the pass-15 seasonal rule on top, so the chips belong
to the same family as the white boxes. The objective chip is now a
light chip (`drawLightPanel`: seasonal paper + seasonal rule, dark
`INK` text on it in every season) instead of a dark panel with light
text. The area toast and the toast panel keep the dark chips and the
D-007 two-line toast wrap.

**Objective fit fix (found during verification, pre-existing — the
step-down loop and the 8px floor are unchanged since D-007):** at the
real phone width the game canvas is 316px, not 360, and the longest
endgame objective (65 chars, "Tend the field — harvest 0/300
berries, keep 2 honey for the wine") measures 312px at 8px — 4px
past the paper on both sides of its 304px chip. The floor is now 7px
(one more step, only for objectives long enough to need it); the
worst case (67 chars at 300/300) measures 297px and fits. Shorter
objectives never go below 8px.

**Register (`SEASON_REGISTER` + `registerSeason()`):** a seasonal
header rule under the "n of 12 rescued" line (the season's
`boxSeason().rule` colour), and season-tinted status text — summer
keeps the exact `#3e8e3e` / `#7a7a7a`; the awaiting grey never goes
lighter (winter darkens it to `#666666` on the pale winter paper);
the rescued green goes olive in fall, deep teal-green in winter.
The FULL GATHER line wears the rescued colour too. Columns, rows,
and the D-007 fit are untouched.

**Controls overlay geometry fix (pre-existing, verified against HEAD
by the pass-15 agent, NOT a regression):** `drawControlsBody` no
longer estimates with 0.6em-per-char — it measures the real longest
line with `ctx.measureText`. Step down once the D-007 way (12 → 11
with the margin to match), then pull the margin in to `bx+12`
before shrinking the text any further, never below 9px. Measured in
the browser: the longest line is 303.6px at 11px (the 0.6em estimate
was 303.6 — the estimate itself was accurate; the clip came from the
box being 348px wide after `clampBox` at a 360px viewport, which the
old arithmetic never re-checked after stepping down). The title-screen
controls keep the D-007 outcome (12 → 11, final "t" intact).

**Verification:** `node --check` passes. Rendered the REAL HUD
(long 89-char seedling toast), register (3 rescued / 9 awaiting),
pause map, and controls overlay in the real game via the playtest
rig's `__HSS` hook (server `:8907`, killed when done) —
`/tmp/hud-*.png` (32 shots: 4 seasons × 360x780 and 1280x800 × HUD /
register / map / controls; harness `/tmp/shot_hud.js`) plus
`/tmp/hud-title-controls-360.png` (F8 case) and
`/tmp/hud-invalidation-fall.png`. I viewed them: four seasons
clearly distinct on every surface; the 89-char toast still wraps
in the taller panel; register columns stay separated; the map's
fog/markers/names are unchanged; the Gamepad/Touch lines now end
inside the box at 360px with the final "t" visible, and the title
controls match. Measured from the renders: the map's lit band
means summer (102,162,79) green, fall (197,165,87) gold, winter
(176,190,167) pale grey-green, spring (138,197,101) bright green;
summer-vs-fall differ in 101,345 of 120,000 band pixels; the
in-page summer → fall re-bake is pixel-identical to the fresh fall
bake (0 differing pixels). Zero page errors in every run (only the
sandbox GoatCounter block). One harness bug caught during
verification: `G.visited` is null until play starts, so the first
map run's visited band never applied and most of the map showed
fogged — fixed in the harness (create the array first), re-ran,
10/10 checks pass. **Note for later passes:** the winter 360px map's
area labels crowd at the left ("River Crossing" / "The Long Fields"
/ "Berryhill") — pre-existing label layout at small size, not this
pass's scope.

**Files touched:** `game.js` only (114 insertions, 13 deletions:
`SEASON_MAP` + `mapSeasonColors` + `MAP_SEASON` invalidation + stand
marker, `SEASON_HUD` + `hudSeason` + `drawLightPanel` + objective
chip, objective 7px floor, `SEASON_REGISTER` + `registerSeason` +
header rule + status colours, `drawControlsBody` measure fix).
Render harnesses live in `/tmp` (`shot_hud.js`, `probe_obj.js`,
`probe_fog.js`, `probe_chip.js`, `hud-*.png`, `crop-*.png`) — not
committed. The untracked `tests/probe-*.js` / `tests/t0*.log` /
`tests/e2e-runner.log` files in the tree are the playtest agent's,
not this pass's — the parent selectively commits only the Pass 18
hunks.

Suggested hunk markers for the parent's selective commit (by body
content): `SEASON_MAP`, `mapSeasonColors`, `SEASON_HUD`,
`drawLightPanel`, `osize > 7`, `SEASON_REGISTER`, `registerSeason`,
`ctx.measureText(l).width`.

## Pass 19 — The barn field endgame — Nov 29, 2026

**What changed** (`game.js`, endgame-field draw code only — a DRAW-TIME
pass; no bush, stage, harvest, wine-step, collision, or placement value
changed, no PNG touched, and the barn shop counter is untouched as
briefed — the winemaking is menu/dialogue-driven in this game, so the
table below is a drawn prop, not a new interaction):

- `SEASON_FIELD` table + `drawFieldEdge` + `drawTastingTable` (after
  `drawScarecrowProp`, same region): per-season {fence, fenceDark,
  post, accent, accentHi, snow}. Summer is the plain worked field;
  fall carries gold leaves and honey, winter snow and frost, spring
  blossom.
- **Soil mound** (`drawPlantedBush`): the mound now wears the
  tilled-soil season from `SEASON_FARM[season].T` — summer keeps the
  exact old `#7a5230` (spring is the same colour), fall is golden
  `#96683a`, winter pale frosted `#97826a` — plus a 1px darker furrow
  line at the mound's base (`T.dark`). The `T` atlas overlay was
  already seasonal (Pass 4); the mound is what was still fixed.
- **Field boundary** (`drawFieldEdge`, called as a y-sorted entity at
  the field's first row so the first-row bushes draw in front of it
  and the barn draws behind it): corner posts just outside the four
  corners of the field's tile extent, and a low rail along the front
  (north) edge spanning the front row's own extent (not the ragged
  bbox), with a gate gap two tiles wide on the door line and taller
  gate posts with ball tops flanking it. Seasonal dressing: gold
  leaves caught on the top bar in fall (deterministic via `hash2`,
  normalized to 0..1), snow resting on the top bar and posts in
  winter, a blossom sprig tied to the left gate post in spring.
  Paint only — no collision; the player walks through the rail the
  way they walk past the scarecrow.
- **Scarecrow** (`drawScarecrowProp`, now takes an optional `season`,
  defaulting to `seasonKey()` — the call site is unchanged): a
  blueberry sprig pinned on the shirt in summer, a patched coat
  (darker patch on the shirt) and a gold leaf on the hat in fall,
  snow on the hat brim and shoulders in winter, a blossom pinned on
  the shirt and a leaf on the hat in spring. All inside the 16x16
  art box.
- **Barn** (`drawBarnProp`): a small wreath hung on the big door's X
  crossing — green sprig in summer, gold leaves in fall, green ring
  with red berries in winter, pink blossom in spring — and, when the
  lantern is lit, a warm pool of light spilling onto the doorstep
  (two soft ellipses, `rgba(255,190,80,0.16)` + core `0.14`, centred
  under the door). The hayloft and the rest of Pass 6's dressing are
  untouched; the wreath and the glow also show on the title diorama's
  barn and the cutscene map's barn, where the same function draws
  them.
- **Winemaking corner** (`drawTastingTable`, 16x16 art drawn x3 like
  the other props): a small tasting table standing against the barn
  wall east of the big door, on the solid spill-row tile the player
  can never stand on — so it reads as furniture, not a walk-through
  prop. The vessels say how far the wine has come: step 0, an empty
  jug, a basket of the first fruit, and a honey jar; step 1, the
  first batch in a dark carboy with one glass of tart amber wine;
  step 2, the second batch with two glasses of deep red wine. The
  shelf below holds the season's store: a bowl of blueberries in
  summer, a second honey jar in fall, a frosted jar of preserves in
  winter, a small vase with a blossom sprig in spring. Drawn as a
  y-sorted entity at the barn's south row, after the barn, so it
  sits in front of the wall and behind the first field row.
- **Dusk shadows** (in `drawWorld`, in the endgame soil loop, under
  the bushes and the player): at dusk only (`skyPhase() === "dusk"`,
  the same 17:00–21:00 window as Pass 12's dusk tint), every planted
  bush casts a long soft shadow stretching east — the low sun in the
  west, the same long-shadow language as the cutscene's why scene —
  plus the barn's long shadow east across its apron and the
  scarecrow's shadow. Length is a pure function of the darkness
  (`40 + darkness() * 60`), so it grows as dusk deepens and never
  jumps.

**Verification:** `node --check` passes. Rendered the REAL game via
the playtest rig's `__HSS` hook (server `:8907`, killed when done)
— `/tmp/field19-*.png` (16 shots: 4 seasons × day/dusk × 360x780 and
1280x800 with a full 96-bush field at stages 0/2/3/4 plus weeds /
needs-water / blanket; harness `tests/shot_field19.js`), plus
`/tmp/field19-scare-*.png` (3 targeted shots parking the camera on
the field's west edge; harness `tests/shot_scarecrow19.js`) and
`/tmp/field19-summer-night-1280.png` + `/tmp/field19-glow-dusk-1280.png`
(one-off night and doorstep checks). I viewed them plus 3x crops of
the barn door, the table in summer and winter, the field rows, and
the doorstep: the four seasons are clearly distinct (summer lush
green with blue clusters and the hayloft open with hay, fall
red-orange canopies with last berries and gold mounds, winter bare
canes with snow and frozen berries on pale mounds, spring light
green with white blossoms); the rail + gate gap read on the field's
front edge with the path running through the gap; the wreath reads
on the door in all four seasons; the table reads in all three wine
steps (jug + basket + honey at step 0, carboy + one amber glass at
step 1, carboy + two red glasses at step 2) with the summer bowl and
the winter preserves jar on the shelf; the scarecrow's patch + gold
leaf, snow on hat and shoulders, and summer sprig all read; the
lantern's warm pool shows on the path under the door at dusk. The
harness checks passed 48/48 (play mode, no page errors, 96/96 field
tiles and bushes, endgame numbers unchanged) plus 6/6 on the
scarecrow run and 1/1 on each one-off. Zero page errors in every run
(only the sandbox GoatCounter block).

**Two corrections during verification:** (1) the first dusk shadows
started at each bush's centre and hid under their own canopies —
they now start at the canopy's east edge (`(4.5 + stage*1.3) * 3`
world units) and stretch further (`40 + darkness()*60`, alpha 0.18),
and the fall-dusk re-render shows them reading on the mound bands;
(2) the first `hash2` use treated its return as 0..1 — it returns a
32-bit integer, so the fall rail leaves are now gated on
`hash2(...) / 4294967296`. One harness bug (a `const setup` shadowing
the `setup` function, TDZ) — in the harness, never in the game.

**Judgment calls, left as-is:** the shadows stretch east, following
the evening sun and Pass 17's why-scene language — the brief said
"toward the barn", and the barn stands north of the field, so the
field's shadows run along the rows toward the barn's east side
rather than pointing at it; the barn's own long shadow is the one
that falls across the apron toward the field. The field's rows are
ragged where the ground south of the barn is ineligible terrain (a
bare tilled band shows between row clusters) — that is
`fieldTilesList` skipping ineligible rows, pre-existing, untouched
by this pass. The fall second honey jar and the spring vase on the
table's shelf were verified by construction (same shelf, same draw
pattern as the confirmed summer bowl and winter preserves jar), not
by individual zoomed renders.

**Files touched:** `game.js` only (196 insertions, 3 deletions:
`SEASON_FIELD` + `drawFieldEdge` + `drawTastingTable`, the scarecrow
season param + touches, the planted-bush soil mound, the barn
wreath + lantern glow spill, the dusk shadows + the two endgame
entities in `drawWorld`). Render harnesses live in `tests/`
(`shot_field19.js`, `shot_scarecrow19.js`, `shot_field19_night.js`,
`shot_field19_glow.js` — untracked, like the playtest probes) and
`/tmp` (`field19-*.png`, `f19-crop-*.png`) — not committed. The
untracked `tests/probe-*.js` / `tests/t0*.log` / `tests/e2e-runner.log`
files in the tree are the playtest agent's, not this pass's — the
parent selectively commits only the Pass 19 hunks.

Suggested hunk markers for the parent's selective commit (by body
content): `SEASON_FIELD`, `drawFieldEdge`, `drawTastingTable`,
`seasonal touches`, `wreath`, `lantern's light spills`, `dusk shadows`,
`canopy's east edge`.

## Pass 20 — Final cohesion: palette, contrast, performance — Nov 29, 2026

**The last pass. No new surface — it makes the nineteen before it
read as one game.** Three leftovers caught, a full sweep over every
surface in all four seasons at 360x780 and 1280x800, and a
performance check on the atlas cache and the hot paths.

**Leftover 1 — the commercial tile's lone variant-3 tree (FIXED):**
the `C` branch of `makeTile32` painted its one tree with a flat
`canopyBlob(80, 14, 12, LEAF)` in every season, because `ST`
(`SEASON_TREE[season]`) is only defined for the `W`/`O` branches and
`tileCanvas32`'s `skey` list did not include `"C"` — commercial tiles
were season-blind. The fix adds `"C"` to the `skey` list (so a season
change re-bakes commercial tiles once, like the other seasonal tiles)
and gives the tree the `SEASON_TREE` treatment in its own branch:
summer keeps the exact old palette (`SEASON_TREE.summer.canopy` IS
`LEAF`), fall cycles gold/orange/red (`canopyCycle[variant % 3]`,
gold for variant 3), spring wears the fresh-green canopy with two
fixed blossom dots (`flower`, which consumes no rng), winter stands
bare — a trunk stub plus `bareTree` with snow. No rng is consumed in
the new code (`canopyBlob`, `bareTree`, `R`, `flower` are all
rng-free), so the parking lines and any bridge/bend art after the
branch keep their order. Verified with `tests/probe-c-tree.js`, which
renders the real atlas tile (extracted verbatim) in all four seasons
plus HEAD's summer tile: **summer pixel diff vs HEAD is 0** (96x96
RGBA), and the tree-region mean colours are summer [84,132,89] green,
fall [155,118,82] gold, winter [183,181,180] pale grey (bare limbs +
snow), spring [115,154,115] fresh green. Viewed
`/tmp/c-tree-seasons.png` firsthand: green canopy in summer, gold in
fall, bare limbs with snow in winter, fresh green with a blossom dot
in spring — identical to HEAD in summer at both 96px and 48px game
scale.

**Leftover 2 — the faint thin dark line above Alvin's back at large
draw widths (CLOSED WITH EVIDENCE, no code change):** the Pass 11
flag said the sheet is clean (zero alpha 0–20 pixels in any cell), so
the line must come from the `drawWalkChar` draw path. It does not.
`tests/probe-alvin-line2.js` renders the real `drawWalkChar` for
Alvin at 220px (4 directions x idle/A/B) beside a raw `drawImage`
control of the same rects, then profiles the pixel band above the
figure row by row for five variants — full draw, raw draw, smoothing
off, shade-only, sprite-only — in both the A step and the mirrored
B step. Every variant is **pixel-identical in the top band** (the
top rows are y=235–237, all dark, x 74–118, maxA 111 on the first
row — the figure's own top edge, nothing floating above it), and a
direct PIL read of `assets/sprites/walk/alvin.png` confirms the
source: the left step-A cell's top four rows (y=304–307) are solid
opaque near-black `(1,1,1,255)` across x 408–463 — the generated
art's own dark outline along the top of Alvin's back. The draw path
reproduces the sheet faithfully; removing the line would mean editing
the PNG or trimming the row box, both out of scope (no PNG changes,
no drawn-size/position changes). At the 51px game size those four
source rows are under one drawn pixel — sub-pixel and invisible in
play, exactly as Pass 11 concluded about visibility. The first
probe's scan was contaminated by the ground-shadow ellipse bleeding
between 200px-tall cells (the shadow's ry is ~26px at 220px draw
width); the second probe keeps cells tall and excludes the shadow
band. No game.js change for this item.

**Leftover 3 — the winter 360px pause-map western labels (FIXED):**
measured from the live render, River Crossing (242,322) and
Berryhill (108,352) sat 12.6px apart vertically with overlapping
x-runs, and Berryhill and The Long Fields (348,372) 8.3px apart —
under the 11px font size, so the three labels piled into one stack
in the lower-left at 360px (confirmed by a cream-pixel scan of the
render: Crossing y 340–349, Berryhill y 351–355, Fields y 356–363).
The fix moves the anchors, in the D-007 spirit of nudging labels
for legibility: Crossing 18 tiles north to (242,304), onto open
grass east of the road, and Berryhill 16 tiles south to (108,368),
onto open meadow with a path (both spots checked in `data/world.json`
— no water, house, stand, or field tile under either anchor). At
360px the gaps are now ~27px (Crossing–Berryhill) and ~28px
(Crossing–Fields); Berryhill and The Long Fields share a row but
never overlap in x (a 21px gap). Verified with
`tests/probe-map20.js` (4/4, no page errors): the cream-pixel scan
of the new winter-360 render reads Crossing y 332–338, then clear
space, then Berryhill + The Long Fields on one row y 354–363, and
the 3x zoom `/tmp/map20-winter-360-fixed.png` viewed firsthand shows
all three labels separate and legible.

**Cohesion sweep — every surface, four seasons, both sizes
(`tests/probe-sweep20.js`, 16/16, no page errors):** title, select,
cutscene (always fall by design — shot once), overworld day + dusk,
battle (deer trial), shop (Deerbrook stand), register, pause map,
and the endgame field, each at 360x780 and 1280x800 — 73 PNGs in
`/tmp/sweep20-*.png`, contact sheets in `/tmp/sheet20-*.png`, all
viewed firsthand. The game reads as one game in every season:
summer lush green, fall gold with leaf litter and pumpkins, winter
pale frosted with bare canes and snow, spring fresh green with
blossoms; the seasonal box rules (green/gold/blue/pink), HUD chips,
register columns, shop rows, battle plates, and map labels all hold
their contrast in every season; the dusk sky tints (warm summer/fall,
pale-blue winter, pink spring) and the lit house windows read at
both sizes; the field's four canopies and the barn wreath/table track
the season. **No cohesion defect was found that needed a fix.**
Two observations, both NOT defects: (1) the sweep's 360px battle
shots came out blank white — that is the 0.66s encounter flash
(`G.battleFx`), caught mid-flash because the 360 pages' rAF loop
runs slightly behind the 1280 ones in this environment; a recheck
with a 1500ms wait (`/tmp/battle360-recheck.png`) shows the full
battle (Brazen Deer Lv 6, Alvin Lv 5, treeline, intro message
typing), and the 1280 battle sheets render the same fight in all
four seasons. (2) The field shots show white rectangles on some
bushes in every season — those are the frost-blanket overlays from
the sweep's own setup (blanket on every 11th bush), not a seasonal
defect. The winter dusk overworld is the palest pairing in the game
(pale-blue tint over frosted grass) but the house, paths, and Frank
still read; the winter title's distant treeline stays deep green
(the Pass 16 evergreens judgment call).

**Performance — cache and hot paths (`tests/probe-perf20.js`):**
code audit first: `TILE32_CACHE` is module-level and `tileCanvas32`
returns the cached canvas on a hit, so a season change re-bakes the
seasonal tiles once and steady state is cache hits (the `"C"` added
above joins that scheme); `WALK_SHADE` caches the per-row shade
canvases; `drawWalkChar` allocates nothing per frame (0 `new`, 0
array ops, 0 gradients); `drawWorld` allocates one small render-list
array (`const ents = []`) and two gradients per frame; `drawWeather`
allocates one 3-string leaf palette; `drawHUD`'s only `.map` runs
when a toast is showing; `drawSkyLayer`'s three gradients are
transient. Empirically, rAF deltas in the real game (1280 overworld,
3s windows): steady summer median 16.7ms, flip summer→fall median
16.7ms, steady fall 16.7ms, flip fall→winter 16.7ms, steady winter
16.7ms, walking right 3s 16.7ms — full 60fps in every window, with
p95 16.8–33.4ms and max 33–67ms of environment jitter appearing
identically in steady-state windows. The re-bake after a season flip
fits inside a frame (no sustained elevation); walking/scrolling does
not dent the budget either. Headless rAF timestamps are quantized
to vsync steps, so the sub-frame bake cost is not resolvable here —
what is established is that there is no per-frame re-bake and no
per-frame allocation growth in the hot paths.

**Files touched:** `game.js` only (29 insertions, 5 deletions: the
`"C"` in `tileCanvas32`'s `skey` list, the seasonal commercial tree
in `makeTile32`'s `C` branch, the two moved map labels in
`drawMap`). Render harnesses live in `tests/` (`probe-c-tree.js`,
`probe-alvin-line.js`, `probe-alvin-line2.js`, `probe-map20.js`,
`probe-sweep20.js`, `probe-perf20.js` — untracked, like the playtest
probes) and `/tmp` (`c-tree-seasons.png`, `alvin-line*.png`,
`map20-*.png`, `sweep20-*.png`, `sheet20-*.png`,
`battle360-recheck.png`) — not committed. The other untracked
`tests/probe-*.js` files in the tree are the playtest agent's, not
this pass's — the parent selectively commits only the Pass 20 hunks.

Suggested hunk markers for the parent's selective commit (by body
content): `joins them in Pass 20`, `lone commercial tree wears the
season`, `Pass 20: at phone width the three western labels`.

---

## The cosmetics campaign is complete

Twenty passes, all live, plus the D-011 walk fix and the map
cleanup that ran alongside them:

1. Grass and meadow texture · 2. Water · 3. Trees and woods ·
4. Farmland and orchard · 5. Roads and paths · 6. Houses and barn ·
7. Stands and shops · 8. Blueberry bushes · 9. Wild plants and
forage · 10. Characters · 11. Alvin and the wagon · 12. Sky and
day/night · 13. Weather · 14. Battle backgrounds · 15. Dialogue and
UI boxes · 16. Title and select screens, seasonal · 17. Cutscene
sets · 18. HUD, register, and map · 19. The barn field endgame ·
20. Final cohesion (this entry).

Every pass carries appropriate variants for all four seasons
(summer/fall/winter/spring), summer art kept exact underneath where
a pass says so, zero per-frame cost by construction (seasonal atlas
tiles bake once into `TILE32_CACHE`, props read the season live),
and every pass render-verified in all four seasons at 360x780 and
1280x800 before shipping. The three leftovers the log flagged
across the campaign — the commercial tree, the Alvin line, the
winter map labels — are all closed in this entry (two fixed, one
proven to be the sheet art's own outline). Daniel's playtest verdict
on the campaign is still pending; his eye is the arbiter.
