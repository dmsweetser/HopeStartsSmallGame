# Hope Starts Small — the game (fresh start)

A Pokémon-style browser game built from the human-written novel
*Hope Starts Small*: a journey from a house in town, along a canal
towpath and across a river, to a barn and a blueberry field.

**This repository was restarted on Nov 29, 2026.** The previous,
finished story-version game is preserved in git history at the tag
**`wrap-up-tending-design`** — check out that tag to play it.

## The fresh start

The new game is being built from three sources:

- **The novel** — its story, people, and voice.
- **The real geography of the route** — the shape of the road from
  the town house to the barn land, with all street and town names
  invented (Deerbrook → Berryhill).
- **GBA Pokémon style** — 16-bit pixel art in the FireRed/HeartGold
  register.

## Starter assets (`assets/`)

- `title-art.png` — key art: Frank and Alvin on the path to the barn,
  a potted blueberry bush riding in the wagon.
- `world-map.png` — the whole route as one continuous GBA-style map:
  suburb, canal, commercial strip, river crossing, farmland, wooded
  creek hollow, village edge, and the barn with its blueberry rows.
- `cast-sheet.png` — the cast as GBA sprites: Frank, Constance,
  Jeremiah, Zoey, Lily, Oma, and Alvin.
- `tileset.png` — environment tiles and props, including the
  blueberry bush in four stages: bare twigs, leafy, flowering, ripe.

`index.html` is a placeholder page presenting these assets while the
new game is built.

## The world, to scale (`data/world.json`, `assets/world-scale.png`)

The game world is rasterized from the real geography of the route
(OpenStreetMap geometry — shapes only; no real place or street names
are stored): **813 × 467 tiles at 25 meters a tile**, about
20.3 × 11.7 km — the canal, the river, the road net, the woods and
the towns all in their true places and proportions. Roads are drawn
a little wide so they stay walkable; landforms are true scale.
`data/world.json` holds the tile grid (grass, farmland, meadow,
residential, commercial, wood, scrub, orchard, water, road, path),
the legend, and the start (house) and end (barn land) tiles.

## The book

- Audiobook: https://www.audible.com/pd/Hope-Starts-Small-Audiobook/B0DZPCHT4M
- Book: https://www.amazon.com/dp/B0DXVKQHZ2
