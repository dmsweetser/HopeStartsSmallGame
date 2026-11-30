// ============================================================
// HOPE STARTS SMALL — text.js
// Every player-facing word in the game lives in this file, so
// the writing can be read and edited on its own.
// Voice: plain and warm, from the novel. Faith is stated
// briefly, like weather — credit to God in Christ, never to
// luck or cleverness. Frank is eccentric but loving, never
// demanding. Constance is fondly exasperated, never unkind.
// No surnames. No real place names — Deerbrook and Berryhill.
// The dog is Alvin, a boy.
// ============================================================
"use strict";
const TEXT = {

// ---------- title / menus ----------
title: {
  name: "HOPE STARTS SMALL",
  sub: "a journey west, with blueberries",
  newGame: "NEW GAME",
  continueGame: "CONTINUE",
  controls: "CONTROLS",
  growing: "Growing...",
  listen: "Listen to the audiobook",
  read: "Read the book",
  inspired: "Inspired by the novel Hope Starts Small",
  // D-050: three save slots. The title shows all three, so a player
  // can tell them apart at a glance; SAVE SLOT cycles the active one.
  saveSlot: "SAVE SLOT {n}",
  slotLine: "SLOT {n} — Day {day} · Plants {plants}/96 · {berries} berries",
  slotEmpty: "SLOT {n} — Empty",
  overwriteQ: "Save Slot {n} already holds a journey — Day {day}, {plants} plants, {berries} berries. Start a new one there and erase it?",
  overwriteQPlain: "Save Slot {n} already holds a journey. Start a new one there and erase it?",
  overwriteYes: "Yes, start over",
  overwriteNo: "No, keep it",
},
pause: {
  heading: "PAUSED",
  resume: "Resume",
  bag: "Bag",
  map: "Map",
  register: "The Register",
  journal: "Field Journal",
  controls: "Controls",
  saveQuit: "Save & Quit",
  saved: "Saved.",
},
// ---------- the field journal (D-046) ----------
// Fills in as the player finds things. One line per entry, in the
// novel's voice; an entry not yet found shows "not yet found" and
// no note — the note is the reward for finding it. The Twelve and
// the wild count come from the rescue/gather state; animals from
// greetings; places from visits; the novel plants from their own
// finds. All of it derives from the save — no new field except the
// novel-plant finds themselves.
journal: {
  heading: "FIELD JOURNAL",
  sections: ["The Twelve", "Animals", "Places", "From the Novel"],
  hint: "Left / Right: section · X: back",
  notYet: "not yet found",
  wildLine: "{n}/84 gathered",
  plants: {
    HOPE: "First of the twelve, from a windowsill.",
    LAMPLIGHT: "Her leaves were chewed, but the buds held.",
    VESPER: "She likes the day's last light best.",
    GIDEON: "Old variety, stubborn as his namesake.",
    RUTH: "She followed the harvest home.",
    ESTHER: "Saved for such a time as this.",
    NAOMI: "A bitter road, turned sweet.",
    SELAH: "She survived the winter. She can walk.",
    AMOS: "Plain, burdened, not a bit fancy.",
    EDEN: "Her fruit, spoken for — every last one.",
    PSALM: "Kept by a goose with opinions.",
    BERRYHILL: "Named for home, before she saw it.",
  },
  animals: {
    cow: "Big, steady, westward bound.",
    chicken: "Quick, light, a small hen.",
    sheep: "Woolly, unhurried, westward.",
    duck: "Waddling, steady on the road.",
    goose: "Long-necked and watchful.",
    moose: "Tall, antlered, barn-bound.",
  },
  places: {
    house: "Home. The porch, the wagon, the road.",
    stand: "Berries for goods, fair's fair.",
    barn: "Red and patient, at the valley's end.",
    stag: "The old king keeps the toll.",
    barber: "All hedges get a haircut.",
  },
  placeNames: {
    stag: "The Stag's Crossing",
    barber: "The Barber's Lane",
  },
  novel: {
    raspberry: { name: "Raspberry", note: "Thriving, from Frank's small plot." },
    blackberry: { name: "Blackberry", note: "Thorn-less, by the field's corner." },
    strawberry: { name: "Strawberry", note: "Zoey's plants, declared hers." },
    forsythia: { name: "Forsythia", note: "Oma's bush, yellow as early spring." },
    rose: { name: "Rose", note: "Oma's rose — Constance pruned it once." },
    goldenrod: { name: "Goldenrod", note: "Gold among the irises at the new house." },
    daisy: { name: "Daisy", note: "Scraggly daisies, spread through the patch." },
    dandelion: { name: "Dandelion", note: "Deep-rooted — a weed, but a sunny one." },
    maple: { name: "Maple", note: "A beautiful maple, ringed with toys." },
    peach: { name: "Peach", note: "A peach tree, rescued from its own fruit." },
    onion: { name: "Onion", note: "A patch of onions, made to spread." },
    grapevine: { name: "Grapevine", note: "A small vine — grapes were ruled out." },
  },
  novelAgain: "Another {name} — noted in the journal.",
},
// ---------- the bag (used outside battle, from the pause menu) ----------
bag: {
  heading: "THE WAGON'S STORES",
  empty: "The wagon's stores are bare — nothing to use.",
  full: "Alvin is already at full strength. Save it for the road.",
  battleOnly: "Only useful in a trial — save it for a fight.",
  notUsable: "Carried for its own work, not used from the bag.",
  hint: "Z: use · X: back",
  feedName: "Feed Alvin a berry",
  feedDesc: "One loose berry, fed by hand. +1 HP.",
  fed: "Alvin eats a berry. +1 HP.",
  noBerries: "No loose berries to feed Alvin.",
},
controls: {
  heading: "CONTROLS",
  lines: [
    "Move ............ Arrow keys / WASD",
    "Confirm / Talk .. Z or Enter",
    "Back / Pause .... X or Esc",
    "Register ........ R",
    "Gamepad ......... D-pad or stick, A / B, Start",
    "Touch ........... Stick (left), A / B (right)",
  ],
  music: "MUSIC",
  on: "ON",
  off: "OFF",
  back: "Back",
},
select: {
  heading: "WHO WALKS WEST?",
  hint: "Alvin comes along either way. He insists.",
  sigLabel: "In a trial:",
  perkLabel: "On the road:",
  runHeading: "SURVIVAL RUN",
  runHint: "Pick an animal. Reach the barn alive.",
  runLabel: "Survival Run:",
  runTile: "SURVIVAL RUN",
  journeyTile: "JOURNEY",
  runDesc: "Animals you have greeted, ready for their run. Pick one to start.",
  journeyDesc: "Back to the family and the road west.",
},

// ---------- farm animals (D-042) ----------
// One short line per kind: an animal answers with just its sound.
// runDesc is flavour only — no perks, no mechanics: the unlock
// itself (playing as the animal) is the reward for now.
animals: {
  cow: { name: "Cow", sound: "Moo.", runDesc: "A big, steady walker, built for the long road west." },
  chicken: { name: "Chicken", sound: "Cluck.", runDesc: "A small hen, light on her feet, bound for the barn." },
  sheep: { name: "Sheep", sound: "Baa.", runDesc: "A woolly walker, unhurried, bound for the barn." },
  duck: { name: "Duck", sound: "Quack!", runDesc: "A waddling walker, steady on the road west." },
  goose: { name: "Goose", sound: "Honk.", runDesc: "A long-necked walker, watchful, bound for the barn." },
  moose: { name: "Moose", sound: "Bellow.", runDesc: "A tall, antlered walker, bound for the barn." },
},
// ---------- animal battle moves (D-043) ----------
// Each kind's FIGHT moveset, keyed the same way as ANIMAL_MOVE_DEFS
// in game.js (id -> name + hit line). Same shape as Alvin's five
// moves: two at Lv 1, one at Lv 5 (startles), a utility at Lv 8
// (guard or heal), a heavy one at Lv 11.
animalMoves: {
  cow: {
    moves: { low: "Low", headbutt: "Headbutt", trample: "Trample", steady: "Steady Stance", charge: "Charge" },
    hits: {
      low: "The cow LOWS — a deep, fence-rattling sound!",
      headbutt: "The cow lowers its head and BUTTS in close, all shoulder and patience.",
      trample: "The cow TRAMPLES forward, steady and unstoppable.",
      steady: "The cow plants its feet. Steady Stance — steady as a fencepost.",
      charge: "The cow CHARGES, horns down, like a barn door coming off its hinges.",
    },
  },
  chicken: {
    moves: { peck: "Peck", scratch: "Scratch", flutter: "Flutter", dustbath: "Dust Bath", spurkick: "Spur Kick" },
    hits: {
      peck: "The chicken PECKS, quick as a needle, right where it counts.",
      scratch: "The chicken SCRATCHES, claws flying, dirt everywhere.",
      flutter: "The chicken FLUTTERS up in a burst of feathers, startling everyone.",
      dustbath: "The chicken settles into a dust bath, shaking the road off its feathers.",
      spurkick: "The chicken KICKS with both spurs, quick as a blink.",
    },
  },
  sheep: {
    moves: { baa: "Baa", headbutt: "Headbutt", ram: "Ram", woolshield: "Wool Shield", stampede: "Stampede" },
    hits: {
      baa: "The sheep BAAS — a low, woolly sound, full of complaint.",
      headbutt: "The sheep lowers its head and BUTTS in close, all wool and stubbornness.",
      ram: "The sheep RAMS forward, horns first, like a woolly battering ram.",
      woolshield: "The sheep hunches into its wool. Wool Shield — thick as a winter coat.",
      stampede: "The sheep STAMPEDES, hooves drumming, a whole flock in one small body.",
    },
  },
  duck: {
    moves: { quack: "Quack", peck: "Peck", splash: "Splash", dive: "Dive", wingbuffet: "Wing Buffet" },
    hits: {
      quack: "The duck QUACKS — loud, flat, and entirely unbothered.",
      peck: "The duck PECKS, bill first, neat as a stitch.",
      splash: "The duck SPLASHES, wings beating, water everywhere.",
      dive: "The duck DIVES low, under the worst of it, and comes up shaking.",
      wingbuffet: "The duck BUFFETS with both wings, hard as a barn door in the wind.",
    },
  },
  goose: {
    moves: { honk: "Honk", bite: "Bite", wingslap: "Wing Slap", graze: "Graze", wingrush: "Wing Rush" },
    hits: {
      honk: "The goose HONKS at a volume that should be illegal in a township.",
      bite: "The goose BITES, quick as a snake, and does not apologize.",
      wingslap: "The goose SLAPS with both wings, hard and honking.",
      graze: "The goose lowers its neck and grazes, calm as a pond at dawn.",
      wingrush: "The goose RUSHES in, wings beating, neck out like a battering ram.",
    },
  },
  moose: {
    moves: { bellow: "Bellow", stomp: "Stomp", antlersweep: "Antler Sweep", antlerguard: "Antler Guard", trample: "Trample" },
    hits: {
      bellow: "The moose BELLOWS — a sound that shakes the leaves off the trees.",
      stomp: "The moose STOMPS, and the ground answers back.",
      antlersweep: "The moose SWEEPS its antlers wide, clearing the air of everything.",
      antlerguard: "The moose lowers its antlers into a guard. Antler Guard — a gate that walks.",
      trample: "The moose TRAMPLES forward, tall and unstoppable.",
    },
  },
},
// The survival run (D-042): play as an unlocked animal, start at
// the house, reach the barn alive — that is the win, and the animal
// lives on the farm. No berry economy, no rescues in the run. The
// animal fights (its own moves are the D-043 build); bramble berries
// heal it in the run (D-043's healing half). {kind} is the animal's
// name, lowercased by the caller.
run: {
  blurb: "Start at the house. Reach the barn alive — the farm is home.",
  objective: "Reach the barn alive — the farm is home.",
  unlocked: "You can now play as a {kind} — Survival Run!",
  intro: [
    "You are a {kind}. The house is behind you, and the barn is a long walk west.",
    "Reach the barn alive, and the farm is yours.",
  ],
  win: [
    "You made it to the barn. The door stands open, and the farm is home.",
    "You are a {kind} on the farm now. This is where you live.",
  ],
  // D-043: losing a run ends it — back to the run screen, journey
  // save untouched. And the bramble eat: in a run a bramble heals
  // instead of paying berries.
  lost: [
    "The {kind} flags — legs wobbling, tongue out. It gave everything it had.",
    "The run is over. The road west will wait for another animal.",
  ],
  eatBramble: "The {kind} eats the bramble's berries. +{n} HP.",
},

// ---------- the family ----------
leads: {
  frank: {
    name: "Frank",
    sigName: "Good Dirt",
    sigDesc: "Good Dirt — Alvin is healed by good earth and a kind hand (40%).",
    perkDesc: "Bushes he plants take root faster.",
    intro: [
      "FRANK: Twelve bushes out there between here and the barn land, Constance. Twelve.",
      "CONSTANCE: I counted the pots, Frank. I also counted the wagon. It holds twelve. Barely.",
      "FRANK: Then the Lord sized the wagon right. Alvin! Leash. We walk west.",
    ],
  },
  constance: {
    name: "Constance",
    sigName: "Firm Word",
    sigDesc: "Firm Word — a calm, firm word settles most creatures.",
    perkDesc: "Farm stands give her fairer prices (20% less).",
    intro: [
      "CONSTANCE: If anyone is walking twelve blueberry bushes across the county, it will be done properly.",
      "FRANK: She's taking the list, Alvin. We're in good hands. We're all in good hands.",
      "CONSTANCE: Water, weeds, and no shortcuts through anybody's roses. Come along.",
    ],
  },
  jeremiah: {
    name: "Jeremiah",
    sigName: "Berry Toss",
    sigDesc: "Berry Toss — spend 3 berries on a throw no creature shrugs off.",
    perkDesc: "A good eye: forage yields half again as much.",
    intro: [
      "JEREMIAH: I paced it on the map. It's far, but it's mostly downhill in spirit.",
      "FRANK: That's my boy. Downhill in spirit. Alvin agrees, don't you, Alvin.",
      "JEREMIAH: He agrees with anyone holding a berry. Let's go.",
    ],
  },
  zoey: {
    name: "Zoey",
    sigName: "Quick Feet",
    sigDesc: "Quick Feet — when Zoey says run, you are already running.",
    perkDesc: "She walks faster than anyone in the family.",
    intro: [
      "ZOEY: Race you to the canal. Kidding. Mostly kidding.",
      "CONSTANCE: Walk, Zoey. The bushes bruise.",
      "ZOEY: Walking. Walking is just racing slowly. Come on, Alvin!",
    ],
  },
  lily: {
    name: "Lily",
    sigName: "Small & Sweet",
    sigDesc: "Small & Sweet — wild things soften around Lily, sometimes at once.",
    perkDesc: "She finds extra berries wherever she looks.",
    intro: [
      "LILY: I made name tags for the bushes so they don't get lonely.",
      "FRANK: HOPE, LAMPLIGHT, VESPER... Lily, these are good names.",
      "LILY: They told me them. Plants talk quiet. You have to listen quiet.",
    ],
  },
  oma: {
    name: "Oma",
    sigName: "Oma's Pie",
    sigDesc: "Oma's Pie — one slice fixes nearly anything (once per trial).",
    perkDesc: "When she tends, she tends the whole row at once.",
    intro: [
      "OMA: At my age you do not wait for the road to come to you.",
      "FRANK: Oma, the wagon—",
      "OMA: The wagon will keep up with me, Frank. Alvin, walk with an old woman. Slowly for my sake, hm?",
    ],
  },
},
alvin: {
  name: "Alvin",
  moves: {
    bark: "Bark",
    nudge: "Nudge",
    bound: "Bound",
    guard: "Guard Stance",
    dig: "Dig",
  },
},

// ---------- the beginning (intro cutscene) ----------
// Daniel's rule: the novel itself, in the novel's own order — the
// car ride home (May), why blueberries, starting small (fall 2022),
// the sprouts, and then the game's own moving-day scatter. Lines are
// the book's, verbatim or minimally adapted to fit a dialogue box.
intro: {
  skip: "B: next step",
  skipLast: "B: skip",
  ride: [
    "The drive home ran through western New York wine country — row on row of vines. They had commented on it going out. It was different on the way back.",
    "They dreamed while they drove.",
    "Constance dreamed of a place where the food the family ate was food the family grew — the kind of place her dad, Opa, would have loved.",
    "Frank dreamed of caring for a field. Of the family doing something together, working toward a goal, learning as they went. Being together.",
  ],
  talk: [
    "They talked about what they would plant. Grapes were out — Frank remembered that grapes are a pain, and he did not have an especially green thumb.",
    "Corn and wheat were out too. Too temporary, too repetitive. He didn't like building something up and tearing it down year after year. It felt depressing.",
    "As they drove, berries came up as a possibility. Raspberries, blackberries, blueberries — all promising.",
    "That dream would grow, like a seed planted in fertile soil.",
  ],
  why: [
    "Over the next few months, Frank settled the question by elimination. Grapes went first. He had watched a video about pruning grape vines, and the man in the video dipped his shoes in bleach before he went into the field. Frank knew he was not this careful.",
    "Blackberries, to crop well, wanted a complex mechanism of adjustable metal lattices for every plant. Frank was cheap, and not especially handy.",
    "Raspberries he hardly even considered. To him, they felt suspiciously similar to a weed.",
    "Then he turned his attention to blueberries. They require a long, cold dormant season in order to bloom — ideal for upstate New York. A blueberry bush can live for fifty years. And the pruning was not delicate: keep seven to ten canes, and cut the rest back hard, right from the base.",
    "It was the pruning that convinced him. With each harsh cut, Frank was reminded of Jesus' words:",
    "\"I am the true grapevine, and my Father is the gardener. He cuts off every branch of mine that doesn't produce fruit, and he prunes the branches that do bear fruit so they will produce even more.\"",
  ],
  seeds: [
    "In the fall of 2022, Frank and Constance decided to move from their house in town to a place with more land. And Frank decided to start his field — from seed. Echo and Chandler.",
    "Some of the seeds needed cold to get them ready, so some went into a folded, damp paper towel sprinkled with cinnamon, carefully set in the back of the refrigerator.",
    "Some he started right away, in case they took without the additional time in the cold. The seeds were smaller than sesame seeds on a hamburger bun. He could only manage them with tweezers — and even then, it was difficult to grab just one seed.",
    "He planted a handful of them in peat moss pellets, and put them in a tray on top of the china cabinet in the dining room. And he waited. If he had sneezed, his whole field would have been gone.",
    "The smallness made him want to protect them — he vowed quietly in his heart, like a new parent, to take care of these little ones.",
    "Constance was on board. Growing their own food mattered to her, and to her mom, Oma, who lived with them.",
    "FRANK: So picture what we have here, but much longer, stretching all the way over into the neighbor's yard. And filled with blueberries. What do you think?",
    "JEREMIAH: I don't think our neighbors would like it if we did that to their yard, Dad.",
  ],
  sprouts: [
    "After a few days, the seeds he had planted right away began to sprout. Two small leaves on a stem.",
    "But if you had seen Frank's face the first time one emerged from the peat, you would have thought he had won the lottery.",
    "It was not strong. It was not safe on its own. It needed him.",
    "Then the seeds in the refrigerator woke up too — suddenly, all of them. Nearly a hundred peat pellets of sprouts. A hundred little promises, waiting for a place to lay down roots.",
    "Frank eyed them with both wonder and worry. But his heavenly Father knew what he and these little ones needed. He would be the one to give them both a home.",
  ],
  scatter: [
    "Moving day. Twelve pots in the wagon, riding like royalty, and the barn land waiting at the far end of the valley.",
    "Then Alvin saw the canal goose. In fairness, the canal goose saw Alvin first.",
    "CONSTANCE: Frank. Frank — the wagon—",
    "FRANK: I see it. I am watching it happen in a calm and measured—",
    "The wagon tipped. Thoroughly. With feeling. Twelve pots, everywhere a pot can go.",
  ],
  map: [
    "FRANK: Well. They're out there now. Scattered the whole length of the valley, every last one.",
    "CONSTANCE: Then we walk, and we gather them. Every one. It's what the wagon would have wanted.",
    "FRANK: Lord, You scattered them farther than I ever would have. We'll trust the road You give us back.",
  ],
},

// ---------- the valley map (pause menu) ----------
map: {
  heading: "THE VALLEY",
  legend: "Land you've walked shows lit. Home is east, the barn west. Gold square = farm stand. Purple dot = plant rescued, ring = still to rescue. B: back",
  you: "YOU",
  house: "HOME",
  shops: "SHOPS — west to east",
  barnShop: "Barn shop",
},

// ---------- areas ----------
areas: {
  deerbrook: "Deerbrook",
  towpath: "The Towpath",
  flats: "The Flats",
  fields: "The Long Fields",
  crossing: "River Crossing",
  berryhill: "Berryhill",
  barn: "The Barn Land",
},

// ---------- the twelve plants ----------
// type "tend": a small caring scene. type "battle": something
// guards the plant and must be persuaded to relent.
plants: [
  { name: "HOPE", variety: "Patriot", type: "tend",
    find: [
      "A blueberry bush in a cracked pot, right where the yard gives up and the road begins.",
      "FRANK: HOPE. First of the twelve, and she started it all in a windowsill.",
      "She's root-bound and thirsty, but she's alive. Everything God keeps alive is worth carrying.",
    ],
    tend: [
      { prompt: "The pot is choked with crabgrass.", good: "Clear the weeds",
        done: "Weeds out. She breathes easier already." },
      { prompt: "The soil is dry as dust.", good: "Water her well",
        done: "Water in. HOPE rides in the wagon, first and founding." },
    ] },
  { name: "LAMPLIGHT", variety: "Bluecrop", type: "battle", foe: "beetle",
    find: [
      "By the lane's edge, a bush glows faintly in the shade — and something metallic guards it.",
      "A Japanese beetle, fat on her leaves, in no hurry to leave.",
    ],
    done: [ "LAMPLIGHT is safe. Her leaves are chewed, but the buds hold." ] },
  { name: "VESPER", variety: "Duke", type: "tend",
    find: [
      "In a quiet hollow, an evening-quiet bush, planted where somebody once said their prayers outdoors.",
      "FRANK: VESPER. She likes the day's last light best. So do I, most days.",
    ],
    tend: [
      { prompt: "Old leaves crowd her crown.", good: "Clear the weeds",
        done: "Cleared. The hollow feels tidier, somehow holier." },
      { prompt: "Her roots are shallow and dry.", good: "Water her well",
        done: "Watered. VESPER rides in the wagon, quiet as dusk." },
    ] },
  { name: "GIDEON", variety: "Jersey", type: "battle", foe: "deer",
    find: [
      "A sturdy bush in the open field — and a deer treating her like a salad bar.",
      "FRANK: Hey now. That one has a name, friend.",
    ],
    done: [ "GIDEON stands tall again. Old variety, stubborn as his namesake." ] },
  { name: "RUTH", variety: "Legacy", type: "tend",
    find: [
      "A small bush growing where she was not planted, gleaning along the field's edge.",
      "She followed the harvest home, in a manner of speaking. That's faithfulness you can pot.",
    ],
    tend: [
      { prompt: "Stones press against her roots.", good: "Clear the ground",
        done: "Stones away. Where you go, I go — into the wagon, RUTH." },
      { prompt: "The field edge is parched.", good: "Water her well",
        done: "Watered. RUTH rides in the wagon." },
    ] },
  { name: "ESTHER", variety: "Chandler", type: "tend",
    find: [
      "A fine bush behind the stand, saved for such a time as this — the stand keeper has been watching over her.",
      "STAND KEEPER: Big fruit on that one, when her time comes. Take her west. She was meant for more than my fence line.",
    ],
    tend: [
      { prompt: "Her branches are tangled with twine and old ribbon.", good: "Clear her gently",
        done: "Untangled. ESTHER rides in the wagon, every inch a queen." },
      { prompt: "Even queens get thirsty.", good: "Water her well",
        done: "Watered. For such a time as this." },
    ] },
  { name: "NAOMI", variety: "Reka", type: "battle", foe: "chokeweed",
    find: [
      "A bush half-lost in chokeweed, the vines pulling her down season by season.",
      "FRANK: You've had a bitter road, Naomi. It turns sweet from here. Hold on.",
    ],
    done: [ "The vines give up their hold. NAOMI stands in the sun again." ] },
  { name: "SELAH", variety: "Toro", type: "battle", foe: "frost",
    find: [
      "On the high ground, a bush rimed with frost out of season, and the cold itself seems to guard her.",
      "Pause and consider: she survived the winter. She can survive the walk.",
    ],
    done: [ "The frost lets go. SELAH rides in the wagon, unhurried." ] },
  { name: "AMOS", variety: "Northland", type: "tend",
    find: [
      "A plain, burdened little bush by the path, carrying more fruit buds than seems fair for her size.",
      "FRANK: Amos carried burdens too, and wasn't a bit fancy about it. Respect.",
    ],
    tend: [
      { prompt: "Her lower branches drag in the mud.", good: "Clear the ground",
        done: "Lifted and cleared. AMOS rides in the wagon." },
      { prompt: "Mud is not the same as water, whatever Amos thinks.", good: "Water her well",
        done: "Watered. On we go." },
    ] },
  { name: "EDEN", variety: "Aurora", type: "battle", foe: "bird",
    find: [
      "A bush in a green, garden-like place — and a crested bird picking her berries one by one, bold as sin.",
      "FRANK: Those are spoken for, friend. Every last one.",
    ],
    done: [ "EDEN keeps the rest of her fruit. She rides in the wagon." ] },
  { name: "PSALM", variety: "Liberty", type: "battle", foe: "goose",
    find: [
      "Near the water, a bush with a white goose standing over her like a toll keeper.",
      "The goose spreads its wings. It has opinions. It has only ever had opinions.",
    ],
    done: [ "The goose withdraws with dignity intact, honking terms and conditions. PSALM rides in the wagon." ] },
  { name: "BERRYHILL", variety: "Elliott", type: "tend",
    find: [
      "The last of the twelve, waiting within sight of the barn — a late-season bush, still green when others rest.",
      "FRANK: BERRYHILL. Named for where she's going. Named for home, before she ever saw it.",
    ],
    tend: [
      { prompt: "One last tangle of weeds, this close to home.", good: "Clear the weeds",
        done: "Cleared. The barn is right there. She can see it." },
      { prompt: "A welcome-home drink is in order.", good: "Water her well",
        done: "Watered. All twelve, Lord willing and the creek notwithstanding. To the barn." },
    ] },
],
register: {
  heading: "THE REGISTER",
  rescued: "riding in the wagon",
  rescuedToast: "{name} — {n} {count}",
  awaiting: "out there, westward", // was "still out there, westward" — the 25-char status started inside the variety column at phone width (D-007)
  hint: "R or Esc to close",
  count: "of 12 rescued",
  wild: "Wild plants: {n}/84",
  total: "TOTAL GATHER: {n}/96",
  full: "FULL GATHER — every last bush is home.",
},

// ---------- the wild plants ----------
// Eighty-four unnamed blueberry plants grow wild across the
// whole valley. The twelve conclude the story; the ninety-six
// complete the gather.
wild: {
  collected: "Dug up a wild blueberry plant — {n}/96",
  bushName: "Wild bush",
  fullGather: [
    "That's the last of them. Ninety-six blueberry plants, gathered from every corner of the valley.",
    "FRANK: Every ditch and woodlot and field edge, Lord. You grew them where You pleased — we just went and got them.",
  ],
},

// ---------- foes ----------
foes: {
  beetle: { name: "Japanese Beetle", temper: 0.35,
    intro: "A Japanese beetle gleams on the leaves, eating like it pays rent.",
    relent: "The beetle, persuaded, wings off to eat somebody else's roses." },
  bird: { name: "Berry-Thief Bird", temper: 0.5,
    intro: "A crested bird lands with a berry already in its beak. Bold.",
    relent: "The bird considers the matter, and lets the bush be. This time." },
  deer: { name: "Brazen Deer", temper: 0.45,
    intro: "A deer steps out, mid-chew, entirely unbothered.",
    relent: "The deer bounds off over the fence, unhurried and unashamed." },
  chokeweed: { name: "Chokeweed", temper: 0.3,
    intro: "The chokeweed tightens its vines and rustles, defensive.",
    relent: "The vines loosen and slump. The bush breathes again." },
  goose: { name: "Canal Goose", temper: 0.3,
    intro: "A Canada goose lowers its head and hisses like a punctured tire.",
    relent: "The goose, out-reasoned, sails off with a parting honk of protest." },
  frost: { name: "Late Frost", temper: 0.35,
    intro: "The cold itself gathers, riming the grass white.",
    relent: "The frost thins and melts back, beaten by an ordinary warm morning." },
  thief: { name: "Berry Thief", temper: 0.35,
    intro: "A cloaked figure steps out of the trees, mask across his eyes, a berry sack on his shoulder.",
    relent: "The thief lowers his sack. 'Berries are berries,' he mutters — and slinks off into the trees." },
  stag: { name: "THE STAG", temper: 0.15, boss: true,
    intro: "The Stag of the river bottom steps into the path, antlers wide as a gate.",
    relent: "The Stag bows his great head — once — and melts into the trees." },
  barber: { name: "THE BARBER", temper: 0.2, boss: true,
    intro: "A man with shears the size of hedge gates steps out, smiling like a haircut you didn't ask for.",
    relent: "The Barber tips his hat. 'Clean lines, friend. Carry them well.'" },
},

// ---------- berry thieves (D-038) ----------
// Fixed posts along the route west. A thief spots you inside his
// radius, steps out with a warning, and the trial begins. Beat him
// and he slinks off for good; lose and he takes a cut of your
// berries before you wake at the last rest.
thieves: {
  spot: [
    "A Berry Thief steps out of the trees, sack over his shoulder, mask across his eyes.",
    "FRANK: Hold up. That one's no friend of the bushes.",
  ],
  beaten: [
    "The thief drops his sack and slinks off into the trees, beaten. The path is clear.",
  ],
},

// ---------- battle text ----------
battle: {
  heading: "A TRIAL",
  menu: ["FIGHT", "LEAD", "BAG", "CALM", "RUN"],
  alvinTurn: "What should Alvin do?",
  barkHit: "Alvin BARKS — a full-hearted, fence-rattling bark!",
  nudgeHit: "Alvin NUDGES in close, all shoulder and loyalty.",
  boundHit: "Alvin BOUNDS clear over and lands square, startling everyone.",
  digHit: "Alvin DIGS like the ground owes him money. Dirt flies everywhere.",
  guardUp: "Alvin plants his feet. Guard Stance — steady as a fencepost.",
  foeHit: "{foe} presses in!",
  foeEntangle: "The chokeweed's vines snatch Alvin's legs and hold him fast!",
  foeChill: "The frost creeps into Alvin's paws. He shakes it off, stamping.",
  foeHonk: "The goose HONKS at a volume that should be illegal in a township.",
  calmTry: "You speak calmly, the way you'd want to be spoken to.",
  calmWin: "It relents. Not everything out here is an enemy; some of it is just hungry, or cold, or scared.",
  calmFail: "It isn't ready to relent. Not yet.",
  calmBossLocked: "It won't hear reason while it's still strong. Wear it down first.",
  runWin: "You slip away down the path, wagon and all.",
  runFail: "No clean way out — it cuts you off!",
  lilyRelent: "The creature looks at Lily. Something in it simply... stands down.",
  lilyLead: "Lily steps forward, small and sweet, and holds out an open hand.",
  xpGain: "Alvin gained {xp} XP!",
  levelUp: "Alvin reached level {lv}!",
  learned: "Alvin learned {move}!",
  flag: "Alvin flags — legs wobbling, tongue out. He has given everything he has.",
  flagWake: "You wake at the last rest, Alvin already up and pretending nothing happened. Some berries spilled on the way.",
  thiefRobbed: "The thief empties your berry pouch into his sack and melts into the trees.",
  shearsWin: "One clean snip with the shears and the chokeweed lets go all at once!",
  compostHit: "You throw the compost! It is... surprisingly persuasive.",
  pieUsed: "Alvin eats, and is a new dog. Oma's baking, again.",
  foeYields: "{foe} has had enough, and yields the way.",
  foeStartled: "The {foe} is startled and loses its moment.",
  foeDamage: "Alvin takes {dmg} damage.",
  tangled: "Alvin is tangled and can't move!",
  healGain: "Alvin recovers {n} HP.",
  landsFor: "It lands for {n}.",
  shearsWrong: "The shears snap at the air. Not the tool for this.",
  eatBlueberries: "Alvin scarfs the blueberries. +10 HP.",
  eatBasket: "Alvin empties half the basket in one go. +30 HP.",
  eatHoney: "Honey, slow and golden. Alvin recovers {n} HP.",
  bagEmpty: "The bag is empty of anything useful.",
  sigText: {
    frank: "Frank kneels and works good dirt around Alvin's paws. He perks right up.",
    constance: "Constance speaks once, firmly, the voice that ends arguments in three counties.",
    jeremiah: "Jeremiah winds up and TOSSES a fistful of berries — a heavy, fragrant hit!",
    zoey: "Zoey is already gone. You follow the sound of the wagon rattling.",
    lily: "Lily hums, very quietly. The world lowers its voice to match.",
    oma: "Oma produces a pie from the wagon. Nobody asks where it was. It is warm.",
  },
  sigNoBerries: "Not enough berries for a Berry Toss!",
  sigPieUsed: "The pie is spent for this trial. Oma packed exactly one.",
  // D-043: the animal's own battle words — the fighter in a run is
  // the animal, not Alvin, so every Alvin-named line has a run twin.
  // {name} is the animal's name ("Cow"), {kind} its lowercase kind.
  animalTurn: "What should the {kind} do?",
  animalXpGain: "{name} gained {xp} XP!",
  animalLevelUp: "{name} reached level {lv}!",
  animalLearned: "{name} learned {move}!",
  animalDamage: "{name} takes {dmg} damage.",
  animalTangled: "{name} is tangled and can't move!",
  animalEntangle: "The chokeweed's vines snatch the {kind}'s legs and hold it fast!",
  animalChill: "The frost creeps into the {kind}'s coat, riming the fur white.",
  animalHeal: "{name} recovers {n} HP.",
  animalRunWin: "You slip away down the path.",
  // D-043: each kind's LEAD signature — the one thing only that
  // animal does in a trial. Cow grazes (heals), chicken startles,
  // sheep soothes (calm), duck paddles away (escape), goose charges,
  // moose stamps.
  animalSig: {
    cow: "The cow lowers its head and grazes, steady and unhurried.",
    chicken: "The chicken flaps and squawks, wings everywhere, startling the foe.",
    sheep: "The sheep lifts its head and baas, soft and low, like a lullaby.",
    duck: "The duck paddles away, quick as a ripple, and does not look back.",
    goose: "The goose lowers its neck and CHARGES, wings wide, hissing like a kettle.",
    moose: "The moose rears its great head and stamps the ground, shaking the trees.",
  },
},

// ---------- items ----------
// price in berries. kind: food / tool / gear.
items: {
  blueberries: { name: "Blueberries", price: 4, kind: "food",
    desc: "A handful of ripe berries. Heals Alvin by 10. Also: money. Also: lunch." },
  basket: { name: "Berry Basket", price: 14, kind: "food",
    desc: "A woven basket heaped with berries. Heals Alvin by 30." },
  pie: { name: "Blueberry Pie", price: 30, kind: "food",
    desc: "Somebody's best baking. Restores Alvin completely." },
  honey: { name: "Jar of Honey", price: 22, kind: "food",
    desc: "Golden and slow. Revives a flagged Alvin at half strength — and the winemaker will want it." },
  "watering-can": { name: "Watering Can", price: 12, kind: "tool",
    desc: "Galvanized, dented, beloved. Needed to water rescues and the field." },
  shears: { name: "Pruning Shears", price: 18, kind: "tool",
    desc: "One snip settles any chokeweed. Also for honest pruning." },
  trowel: { name: "Garden Trowel", price: 15, kind: "tool",
    desc: "With this in the ground beside him, Alvin's Dig hits harder." },
  "frost-blanket": { name: "Frost Blanket", price: 20, kind: "gear",
    desc: "A pale, light blanket. Halves the bite of frost — in a trial, and over the field on cold nights." },
  compost: { name: "Compost Sack", price: 8, kind: "food",
    desc: "Rich and dark. Thrown, it persuades; spread, it makes bushes grow with conviction." },
  seedlings: { name: "Seedling Tray", price: 25, kind: "tool",
    desc: "A tray of small green starts. Plant one extra unnamed bush in the field." },
  scarecrow: { name: "Scarecrow", price: 28, kind: "gear",
    desc: "Carried, he keeps deer at a respectful distance. Planted in the field, he stands guard for good." },
  lantern: { name: "Brass Lantern", price: 16, kind: "gear",
    desc: "A warm circle of light after dusk and under the trees." },
},

// ---------- shops ----------
shop: {
  heading: "FARM STAND",
  restRow: "Rest a while (free) — Alvin recovers",
  buy: "BUY",
  leave: "Leave the stand",
  berries: "berries",
  owned: "in the wagon",
  cantAfford: "Not enough berries. The keeper shakes his head kindly.",
  bought: "Bought the {item}. The keeper nods: 'Carry it well.'",
  rested: "You rest in the shade. Alvin drinks from the trough and is himself again.",
  keeperLine: "STAND KEEPER: Berries for goods, friend. Fair's fair. Everything here was grown or made nearby.",
  barnShop: "BARN — SUPPLIES",
},

// ---------- rest points & forage ----------
world: {
  houseRest: "Home. You rest on the porch. Alvin is restored — and fed, though he pretends he wasn't.",
  barnLocked: "The barn land. Not yet — the twelve come first, then this door opens like it's been waiting.",
  barnRest: "You rest at the barn. Alvin sprawls in the straw like he owns the deed.",
  forageGot: "Picked {n} berries from the bramble.",
  forageEmpty: "Picked clean for today. Berries keep their own calendar; come back tomorrow.",
  areaEnter: "{area}",
  objectiveJourney: "Head west — rescue the twelve ( {n}/12 ) · Plants {t}/96",
  objectiveBarn: "Reach the barn land, far west",
  objectiveTend: "Tend the field — harvest {n}/300 berries, keep 2 honey for the wine",
  objectiveWine: "Bring the harvest and honey to the barn — it's winemaking time",
  objectiveWine2: "One more batch — harvest {n}/450, keep 2 more honey",
  objectiveLong: "Long Tending — the field is yours, season by season",
  savedGame: "Saved.",
  welcomeBack: "Welcome back. The wagon is right where you left it.",
  dayToast: "Day {d} — {season}",
  berriesLabel: "berries",
  wagonLabel: "wagon",
},

// ---------- bosses ----------
bosses: {
  stag: {
    before: [
      "The river crossing. Mist on the water, and the far bank closer than it looks.",
      "Then the treeline moves — and the Stag steps out, antlers wide, keeper of this crossing since before the road.",
      "FRANK: Easy, old king. We're not here for your woods. We're carrying bushes home.",
      "He lowers his head. The trial is the toll.",
    ],
    after: [
      "The Stag steps aside. The crossing is yours, and the river sounds like it's laughing kindly.",
      "FRANK: Thank you. We'll plant where you can see them, come spring.",
    ],
    // D-043: the run's Stag scene — no Frank, no wagon, no bushes;
    // the animal alone, planting its feet at the toll.
    beforeRun: [
      "The river crossing. Mist on the water, and the far bank closer than it looks.",
      "Then the treeline moves — and the Stag steps out, antlers wide, keeper of this crossing since before the road.",
      "The {kind} plants its feet. The trial is the toll.",
    ],
    afterRun: [
      "The Stag steps aside. The crossing is yours, and the river sounds like it's laughing kindly.",
    ],
  },
  barber: {
    before: [
      "A man steps into the lane with shears like hedge gates, eyeing the wagon's wild cargo.",
      "THE BARBER: Twelve untrimmed bushes. In my lane. Friend, everything out here gets a haircut.",
      "FRANK: These aren't hedges. They're family. You'll have to go through the dog.",
      "Alvin, who has never feared a haircut in his life, plants his feet.",
    ],
    after: [
      "THE BARBER: Hmph. Wild... but honest. There's a shape in them after all.",
      "He tips his hat and steps aside. Berryhill is just ahead.",
    ],
    // D-043: the run's Barber scene — no Frank, no dog, no twelve
    // bushes; the animal alone in the lane. The after lines are
    // already Frank-free, so the run reuses them.
    beforeRun: [
      "A man steps into the lane with shears like hedge gates, eyeing the wild animal in his way.",
      "THE BARBER: Untrimmed. In my lane. Friend, everything out here gets a haircut.",
      "The {kind} plants its feet. It has never feared a haircut in its life.",
    ],
  },
},

// ---------- scenes: arrival, wine, tasting ----------
scenes: {
  arrival: [
    "The barn land. After all that road — the barn, red and patient, and the field rolling out below it.",
    "FRANK: Twelve bushes, Constance. Twelve, all the way from a windowsill.",
    "CONSTANCE: I see them, Frank. I see the field too. Get the wagon unloaded before you get poetic.",
    "One by one, the twelve go into the ground in rows — HOPE first, where she can see the road she came down.",
    "This is what the journey was for. Now the tending begins.",
  ],
  wineReady: [
    "The harvest is in, and there's honey in the pantry. Frank stands in the barn door with the look.",
    "CONSTANCE: The winemaking look. I've seen the winemaking look. Clear the table, everybody.",
  ],
  wine1: [
    "The first batch ferments through the warm days, tended like a thirteenth bush.",
    "FRANK: Well. It's... honest wine.",
    "CONSTANCE: It's tart, Frank.",
    "FRANK: It's tart. It's so tart. The berries gave everything and it still came out tart.",
    "JEREMIAH: More honey next time?",
    "FRANK: More honey next time. The Lord isn't finished with this batch's grandchildren.",
  ],
  wine2: [
    "The second batch: more honey, more patience, and a field that has learned its seasons.",
    "Frank draws a cup and holds it to the light. It is the color of late October.",
    "FRANK: Oh. Oh, that's lovely.",
    "CONSTANCE: Let me see that cup. ...Frank. That's really lovely.",
  ],
  tasting: [
    "The tasting. The table is set in the barn doorway, where the field can attend.",
    "The pastor is there, and his wife beside him — she brought bread, and opinions, and both are good.",
    "Oma is settled in the best chair, early, because she intends to be present for all of it and said so.",
    "OMA: I worried there wouldn't be wine in time. An old woman likes her accounts settled sweetly.",
    "FRANK: There almost wasn't, Oma. Almost doesn't preach as well as this does.",
    "The pastor tastes. His wife tastes. Nobody says anything for a moment, which is the best review wine can get.",
    "PASTOR'S WIFE: Frank. You grew this? From a windowsill?",
    "FRANK: God grew it. We carried it west and tried not to drop it.",
  ],
  closing: [
    "Hope starts small. It starts smaller than you'd think — a seed, a windowsill, a cracked pot.",
    "But small was never the same as stuck. Small is just where it starts.",
    "The field is planted. The wine is poured. And the field, Lord willing, is only in its first year.",
    "— LONG TENDING —",
    "The seasons will keep coming around, and the field is yours to tend. Sleep at the barn to pass the days.",
  ],
},

// ---------- endgame / tending ----------
tend: {
  heading: "THE FIELD",
  planted: "The twelve are in the ground.",
  stages: ["planted", "growing", "flowering", "fruiting", "ripe"],
  needsWater: "{name} is dry — she needs water.",
  hasWeeds: "{name} is choked with weeds.",
  watered: "You water {name}. The soil darkens, grateful.",
  weeded: "You clear the weeds from {name}. Better.",
  blanketed: "You settle the frost blanket over {name} for the night.",
  unblanketed: "You lift the frost blanket off {name}.",
  noCan: "No watering can. The stand sells them; hope is not a watering strategy.",
  harvest: "{name} gives {n} berries! Sweet and dark and worth every mile.",
  notRipe: "{name} is {stage}. Patience is also a tending.",
  rowTended: "Oma tends the whole row, humming, unhurried, thorough.",
  sleepQ: "Sleep at the barn and let a day pass?",
  sleep: "Sleep",
  stay: "Stay up",
  slept: "You sleep the good sleep of people who walked somewhere on purpose.",
  morning: "Morning. {weather} — {season}, day {day}.",
  lookAwhile: "Just look at her a while",
  leaveNow: "Leave her for now",
  seedlingName: "SEEDLING {n}",
  weatherRain: "Rain in the night — the whole field is watered, free of charge.",
  weatherClear: "A clear day over Berryhill.",
  weatherFrost: "FROST WARNING tonight. Blanket the bushes you love most.",
  frostBit: "The frost took {name} back a step. She'll recover; bushes are patient.",
  rainThanks: "Rain. The field drinks. Somebody Upstairs keeps a watering schedule too.",
  seasons: { spring: "Spring", summer: "Summer", fall: "Fall", winter: "Winter" },
  winterRest: "Winter. The field sleeps under its blanket of snow. Tending resumes in spring.",
  wineAtBarn: "Make wine at the barn",
  seedlingPlanted: "You plant a seedling from the tray. Unnamed, welcome, and already reaching for the light.",
  scarecrowPlaced: "The scarecrow takes his post in the field. The deer file a formal complaint.",
  fieldFull: "The field is full — every tilled row is planted.",
  standRide: "Catch a ride (to a visited stand)",
},

// ---------- help / errors ----------
misc: {
  noWorld: "The world wouldn't load. Check your connection and refresh.",
  encounter: "Something stirs in the grass—",
  cantGo: "The water is too deep for a wagon. Find the crossing.",
  newDay: "A new day. The brambles have been at work overnight.",
  pressStart: "Press Z / tap A",
  chooseLead: "Choose with the stick, confirm with A",
},
};
