// ============================================================
// HOPE STARTS SMALL — game.js
// A journey west across a to-scale valley: rescue twelve named
// blueberry bushes, persuade the wild things to relent, plant
// the field at the barn, and make the wine. Vanilla JS + canvas.
// All player-facing text lives in text.js (global TEXT).
// ============================================================
"use strict";
(function () {

// ---------------- constants ----------------
// World units are FIXED at 48px per tile; the camera display scale
// (see drawWorld) decides how big a tile appears on screen, so the
// game sits close to the character on any display.
const TILE = 48;
const WALK_SPEED = 192;              // ~4 tiles per second (D-011: was 264, ~5.5 — Daniel: too fast)
// D-050: three save slots. The old single save (hss-save-v1) becomes
// slot 1 — on the first boot after the update, if a legacy save
// exists and slot 1 is empty, it is copied verbatim into slot 1.
// The legacy key is left in place (never written again) so a failed
// copy can never destroy the only save. The music toggle stays
// global, not per slot.
const LEGACY_SAVE_KEY = "hss-save-v1";
const SLOT_KEYS = ["hss-save-slot-1", "hss-save-slot-2", "hss-save-slot-3"];
const SLOT_PREF_KEY = "hss-slot";
const MUSIC_KEY = "hss-music";
function migrateLegacySave() {
  try {
    const legacy = localStorage.getItem(LEGACY_SAVE_KEY);
    if (!legacy) return false;
    if (localStorage.getItem(SLOT_KEYS[0])) return false; // already migrated
    JSON.parse(legacy); // must be a real save, not junk
    localStorage.setItem(SLOT_KEYS[0], legacy);
    return true;
  } catch (e) { return false; }
}
migrateLegacySave();
const canvas = document.getElementById("game");
const screenWrap = document.getElementById("screenwrap");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false;
// RES: the canvas backing store is RES x the CSS size, for a crisper
// picture. ALL layout code works in CSS-pixel logical coordinates
// (VW/VH); every transform below carries the RES factor, so logical
// drawing lands on the doubled backing store.
const RES = 2;
// The canvas fills its wrapper inside the bezel; VW/VH are the
// wrapper's CSS-pixel size (capped at 1600 logical px a side, i.e.
// 3200 backing px) — all screen-space UI anchors to them.
let VW = 480, VH = 320;
function resizeCanvas() {
  const cw = screenWrap ? screenWrap.clientWidth : 0;
  const ch = screenWrap ? screenWrap.clientHeight : 0;
  VW = Math.max(240, Math.min(cw || window.innerWidth || 480, 1600));
  VH = Math.max(240, Math.min(ch || window.innerHeight || 320, 1600));
  if (canvas.width !== VW * RES) canvas.width = VW * RES;
  if (canvas.height !== VH * RES) canvas.height = VH * RES;
  ctx.imageSmoothingEnabled = false; // resizing the canvas resets context state
}
// The base screen-space transform: logical (CSS px) -> backing px.
function baseTransform() { ctx.setTransform(RES, 0, 0, RES, 0, 0); }
window.addEventListener("resize", resizeCanvas);
window.addEventListener("orientationchange", resizeCanvas);
resizeCanvas();

// ---------------- utils ----------------
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function fmt(s, map) {
  return s.replace(/\{(\w+)\}/g, function (m, k) { return (map && map[k] != null) ? map[k] : m; });
}
function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0; h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0);
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function pickWeighted(rng, pairs) { // [[value, weight], ...]
  let tot = 0; for (const p of pairs) tot += p[1];
  let r = rng() * tot;
  for (const p of pairs) { r -= p[1]; if (r <= 0) return p[0]; }
  return pairs[pairs.length - 1][0];
}

// ---------------- images ----------------
const IMG = { foes: {}, items: {}, cast: {}, walk: {} };
function loadImg(store, key, path) {
  const im = new Image();
  im.onload = function () {
    // Fill transparent pixels (e.g. eyes) with white so sprites
    // never render with see-through holes. We isolate the sprite's
    // own silhouette, then flood-fill transparent holes (eyes,
    // nostrils, etc.) with white while keeping the sprite's
    // transparent margins intact.
    const c = document.createElement("canvas");
    c.width = im.naturalWidth; c.height = im.naturalHeight;
    const g = c.getContext("2d");
    // 1) Draw sprite to get pixel data
    g.drawImage(im, 0, 0);
    const imgData = g.getImageData(0, 0, c.width, c.height);
    const d = imgData.data;
    const w = c.width, h = c.height;

    // 2) Find the bounding box of all opaque/semi-opaque pixels
    let minX = w, minY = h, maxX = 0, maxY = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = d[(y * w + x) * 4 + 3];
        if (a > 0) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }

    // 3) Flood-fill transparent holes inside the bounding box with white.
    //    A pixel is a "hole" if it's transparent and would be inside the
    //    sprite's outline. We use a simple approach: for each transparent
    //    pixel in the bounding box, check if it's surrounded by opaque
    //    pixels in all 4 cardinal directions within a small radius.
    //    More robust: walk from the border inward, mark everything
    //    reachable as "background", and fill the rest as "holes".
    const visited = new Uint8Array(w * h);

    function isOpaque(px, py) {
      if (px < 0 || py < 0 || px >= w || py >= h) return true; // border = wall
      return d[(py * w + px) * 4 + 3] > 0;
    }

    // BFS from the bounding-box edges inward; reachable transparent
    // pixels are "outside" the sprite. Everything else is a hole.
    const queue = [];
    for (let x = minX; x <= maxX; x++) {
      if (!visited[minY * w + x] && !isOpaque(x, minY)) {
        visited[minY * w + x] = 1; queue.push(x, minY);
      }
      if (!visited[maxY * w + x] && !isOpaque(x, maxY)) {
        visited[maxY * w + x] = 1; queue.push(x, maxY);
      }
    }
    for (let y = minY; y <= maxY; y++) {
      if (!visited[y * w + minX] && !isOpaque(minX, y)) {
        visited[y * w + minX] = 1; queue.push(minX, y);
      }
      if (!visited[y * w + maxX] && !isOpaque(maxX, y)) {
        visited[y * w + maxX] = 1; queue.push(maxX, y);
      }
    }

    let qi = 0;
    while (qi < queue.length) {
      const cx = queue[qi++], cy = queue[qi++];
      for (const [nx, ny] of [[cx-1,cy],[cx+1,cy],[cx,cy-1],[cx,cy+1]]) {
        const ni = ny * w + nx;
        if (ni >= 0 && ni < w * h && !visited[ni] && !isOpaque(nx, ny)) {
          visited[ni] = 1;
          queue.push(nx, ny);
        }
      }
    }

    // 4) Fill all unvisited transparent pixels inside the bounding box
    //    with white (255, 255, 255, 255).
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const i = (y * w + x) * 4;
        if (d[i + 3] === 0 && !visited[y * w + x]) {
          d[i] = 255; d[i+1] = 255; d[i+2] = 255; d[i+3] = 255;
        }
      }
    }

    g.putImageData(imgData, 0, 0);
    store[key] = c;
  };
  im.src = path;
  // If the image is already cached (complete before onload fires),
  // process it immediately.
  if (im.complete && im.naturalWidth > 0) im.onload();
  store[key] = im;
}
// Lightweight readiness check that works for both Image and Canvas.
function imgReady(im) {
  if (!im) return false;
  if (im.complete && im.naturalWidth > 0) return true;   // Image
  if (im.width > 0 && im.height > 0) return true;         // Canvas
  return false;
}
["beetle", "bird", "deer", "chokeweed", "goose", "frost", "stag", "barber"]
  .forEach(k => loadImg(IMG.foes, k, "assets/sprites/enemies/" + k + ".png"));
Object.keys(TEXT.items)
  .forEach(k => loadImg(IMG.items, k, "assets/sprites/items/" + k + ".png"));
["frank", "constance", "jeremiah", "zoey", "lily", "oma", "alvin"]
  .forEach(k => loadImg(IMG.cast, k, "assets/sprites/cast/" + k + ".png"));
// Walk-cycle sheets (3 cols x 4 rows: down/left/right/up). Loaded for
// every character; a missing file simply never becomes "ready", and
// that character falls back to the static cast portrait — so dropping
// a new sheet into assets/sprites/walk/ just works.
["frank", "constance", "jeremiah", "zoey", "lily", "oma", "alvin"]
  .forEach(k => loadImg(IMG.walk, k, "assets/sprites/walk/" + k + ".png"));
// D-040: the berry thief's walk sheet — same pipeline as the cast.
// A missing file falls back to the procedural robber (drawThief).
loadImg(IMG.walk, "thief", "assets/sprites/walk/thief.png");
// D-042: farm-animal walk sheets — same pipeline as the thief.
// A missing file simply never becomes "ready" (see drawAnimal).
["cow", "sheep", "goose", "moose", "duck", "chicken"]
  .forEach(k => loadImg(IMG.walk, k, "assets/sprites/walk/" + k + ".png"));

// ---------------- input ----------------
const Input = {
  held: {}, pressed: {},
  touchA: false, touchB: false,
  touchAPressed: false, touchBPressed: false,
  padPrev: {},
  init: function () {
    const dn = e => {
      const k = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].indexOf(k) >= 0) e.preventDefault();
      if (!this.held[k]) this.pressed[k] = true;
      this.held[k] = true;
      Music.unlock();
    };
    const up = e => { this.held[e.key.toLowerCase()] = false; };
    window.addEventListener("keydown", dn);
    window.addEventListener("keyup", up);
    window.addEventListener("pointerdown", () => Music.unlock(), { passive: true });
    // Floating joystick (bottom-left): a 4-way SELECTOR, not a free
    // analog stick. Past a small dead zone the angle snaps to the
    // nearest cardinal direction (90-degree sectors) and holds exactly
    // that one direction key, feeding the same held/pressed state as
    // the keyboard — so menus and the overworld read it identically.
    // The knob parks at a fixed radius in the snapped direction.
    // Its pointer is tracked by id, so A / B taps land independently
    // (multi-touch).
    const stick = document.getElementById("stick");
    const knob = document.getElementById("knob");
    if (stick && knob) {
      const STICK_DIRS = [
        ["arrowright"], ["arrowdown"], ["arrowleft"], ["arrowup"],
      ];
      const BASE_R = 62, KNOB_TRAVEL = 35, DEAD = BASE_R * 0.18; // ~11px dead zone
      let stickId = null, stickCX = 0, stickCY = 0;
      const setDirs = dirs => {
        for (const k of ["arrowup", "arrowdown", "arrowleft", "arrowright"]) {
          const on = dirs.indexOf(k) >= 0;
          if (on && !this.held[k]) this.pressed[k] = true;
          this.held[k] = on;
        }
      };
      const placeKnob = (dx, dy) => { knob.style.transform = "translate(" + dx + "px, " + dy + "px)"; };
      const onStickMove = e => {
        if (e.pointerId !== stickId) return;
        const dx = e.clientX - stickCX, dy = e.clientY - stickCY;
        if (Math.hypot(dx, dy) < DEAD) { setDirs([]); placeKnob(0, 0); return; }
        const idx = ((Math.round(Math.atan2(dy, dx) / (Math.PI / 2)) % 4) + 4) % 4;
        setDirs(STICK_DIRS[idx]);
        placeKnob(Math.round(Math.cos(idx * Math.PI / 2) * KNOB_TRAVEL),
                  Math.round(Math.sin(idx * Math.PI / 2) * KNOB_TRAVEL));
      };
      const onStickEnd = e => {
        if (e.pointerId !== stickId) return;
        stickId = null; setDirs([]); placeKnob(0, 0);
      };
      stick.addEventListener("pointerdown", e => {
        e.preventDefault(); Music.unlock();
        if (stickId !== null) return;
        stickId = e.pointerId;
        const r = stick.getBoundingClientRect();
        stickCX = r.left + r.width / 2; stickCY = r.top + r.height / 2;
        try { stick.setPointerCapture(e.pointerId); } catch (err) { /* capture is a nicety */ }
        onStickMove(e);
      });
      stick.addEventListener("pointermove", onStickMove);
      stick.addEventListener("pointerup", onStickEnd);
      stick.addEventListener("pointercancel", onStickEnd);
      stick.addEventListener("contextmenu", e => e.preventDefault());
    }
    const bindBtn = (id, set) => {
      const el = document.getElementById(id);
      el.addEventListener("pointerdown", e => { e.preventDefault(); Music.unlock(); el.classList.add("on"); set(true); });
      const off = () => { el.classList.remove("on"); set(false); };
      el.addEventListener("pointerup", off);
      el.addEventListener("pointercancel", off);
      el.addEventListener("pointerleave", off);
      el.addEventListener("contextmenu", e => e.preventDefault());
    };
    bindBtn("btna", v => { if (v && !this.touchA) this.touchAPressed = true; this.touchA = v; });
    bindBtn("btnb", v => { if (v && !this.touchB) this.touchBPressed = true; this.touchB = v; });
    document.getElementById("menubtn").addEventListener("click", () => { this.pressed["__menu"] = true; });
  },
  pollPad: function () {
    const gps = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const g of gps) { if (g && g.connected) { gp = g; break; } }
    this.pad = gp;
    if (!gp) return;
    const btn = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const edge = (name, val) => { if (val && !this.padPrev[name]) this.pressed[name] = true; this.padPrev[name] = val; };
    edge("__padA", btn(0)); edge("__padB", btn(1)); edge("__padStart", btn(9));
  },
  moveVec: function () {
    let x = 0, y = 0;
    if (this.held["arrowleft"] || this.held["a"]) x -= 1;
    if (this.held["arrowright"] || this.held["d"]) x += 1;
    if (this.held["arrowup"] || this.held["w"]) y -= 1;
    if (this.held["arrowdown"] || this.held["s"]) y += 1;
    if (this.pad) {
      const gp = this.pad;
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      if (Math.abs(ax) > 0.35) x += ax;
      if (Math.abs(ay) > 0.35) y += ay;
      if (gp.buttons[14] && gp.buttons[14].pressed) x -= 1;
      if (gp.buttons[15] && gp.buttons[15].pressed) x += 1;
      if (gp.buttons[12] && gp.buttons[12].pressed) y -= 1;
      if (gp.buttons[13] && gp.buttons[13].pressed) y += 1;
    }
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    return { x: x, y: y };
  },
  confirm: function () {
    return !!(this.pressed["z"] || this.pressed["enter"] || this.pressed["__padA"] || this.touchAPressed);
  },
  back: function () {
    return !!(this.pressed["x"] || this.pressed["escape"] || this.pressed["__padB"] || this.touchBPressed);
  },
  pauseKey: function () {
    return !!(this.pressed["escape"] || this.pressed["__padStart"] || this.pressed["__menu"]);
  },
  registerKey: function () { return !!this.pressed["r"]; },
  up: function () { return !!(this.pressed["arrowup"] || this.pressed["w"]); },
  down: function () { return !!(this.pressed["arrowdown"] || this.pressed["s"]); },
  left: function () { return !!(this.pressed["arrowleft"] || this.pressed["a"]); },
  right: function () { return !!(this.pressed["arrowright"] || this.pressed["d"]); },
  endFrame: function () { this.pressed = {}; this.touchAPressed = false; this.touchBPressed = false; },
};

// ---------------- music ----------------
// ---------------- music ----------------
// Two themes, one engine (D-047): TERRA BEATA is the overworld
// theme and A MIGHTY FORTRESS IS OUR GOD is the battle theme.
// Both are arranged for the same four chiptune voices — a warm
// square lead (lowpass-softened, vibrato on long notes), soft
// triangle chord pads, a triangle bass, and an eighth-note
// arpeggio — at the same volumes, so switching themes is never
// a jump in loudness. The drive in the battle theme comes from
// its tempo (112 vs 96) and its marching quarter-note bass, not
// from louder voices. The active theme follows G.battle
// (update() calls setTheme every frame; it is a no-op when the
// theme is unchanged), so every battle — random, trial, boss,
// thief — gets the fortress, and every ending — win, lose, run,
// CALM — returns to TERRA BEATA the moment G.battle clears.
// TERRA BEATA (Franklin L. Sheppard, 1915; public domain) —
// "This Is My Father's World", arranged for four chiptune voices:
// a warm square lead (lowpass-softened, vibrato on long notes),
// soft triangle chord pads, a triangle bass, and a quiet
// eighth-note arpeggio that rests during the final phrase.
// Key of Eb major, 4/4, quarter = 96. The melody is the hymn
// tune note for note, transcribed from two independent full
// transcriptions that agree exactly (a harmonica-songbook tab
// of the tune and the benchoom.com engraving) and cross-checked
// against the Hymnary incipit for terra_beata_sheppard (scale
// degrees 12353 21234 65326) and the piano.org engraving of the
// 1919 printing: a two-eighth pickup, range Bb3–Eb5, every
// line's last word falling by step into a held note, the second
// half opening a fifth higher on Bb4 and reaching Eb5, a
// D-natural leading tone in phrases 5–6, the low Bb3 dipping
// on "The"/"His", and both halves closing on the tonic. (The
// earlier version of this theme followed the incipit only and
// improvised the rest of the tune; that is what sounded wrong.)
// A MIGHTY FORTRESS IS OUR GOD (Martin Luther, 1527–29; public
// domain) — "Ein feste Burg", key of C major, 4/4, quarter = 112
// (the Mutopia MIDI tempo). The melody is the Mutopia LilyPond
// soprano (Mutopia-2008/01/13-1237, public domain, crosschecked
// against other sources), which agrees note for note with the
// piano.org engraving of the 1919 printing and with Hymnary's
// incipit for ein_feste_burg_luther (11156 71765 17656): a
// quarter-note pickup on C5, range C4–C5, bar form AAB (the
// Stollen repeats, then the Abgesang), the F-sharp in bar 9
// over a D-major chord, and the final phrase closing on the
// tonic with a quarter rest before the pickup returns. Nothing
// in this arrangement is written from memory alone.
const Music = {
  ctx: null, on: localStorage.getItem(MUSIC_KEY) !== "0",
  started: false, step: 0, nextTime: 0, timer: null, soft: false,
  master: null, theme: "terra", _live: [], _noteLog: [],
  songs: {
  terra: {
  bpm: 96,
  // Chord voicings: pads sit in the third octave, arps above them.
  chords: {
    Eb: { pad: ["Eb3", "G3", "Bb3"], arp: ["Eb4", "G4", "Bb4", "Eb5"] },
    Ab: { pad: ["Eb3", "Ab3", "C4"], arp: ["Ab4", "C5", "Eb5", "C5"] },
    Bb: { pad: ["Ab3", "Bb3", "D4"], arp: ["Bb4", "D5", "F5", "D5"] },
    Cm: { pad: ["Eb3", "G3", "C4"], arp: ["G4", "C5", "Eb5", "C5"] },
    Fm: { pad: ["F3", "Ab3", "C4"], arp: ["F4", "Ab4", "C5", "Ab4"] },
  },
  // The verse as [chord, length in eighth notes] segments: the
  // pickup, sixteen bars (two halves of eight), then a two-bar
  // turnaround (bars 17–18). A third element of 0 rests the
  // arpeggio (the final phrase).
  segments: [
    ["Eb", 2],                                  // pickup: "This is..."
    ["Eb", 8],                                  // 1  my Father's world
    ["Eb", 8],                                  // 2  ...world (held tonic)
    ["Ab", 4], ["Bb", 4],                       // 3  And to my listening...
    ["Bb", 6], ["Eb", 2],                       // 4  ...ears (held dominant)
    ["Cm", 8],                                  // 5  All nature sings
    ["Cm", 4], ["Eb", 4],                       // 6  and round me rings
    ["Bb", 2], ["Eb", 6],                       // 7  The music of...
    ["Bb", 2], ["Eb", 6],                       // 8  ...the spheres (close)
    ["Bb", 2],                                  // pickup 2 (a fifth higher)
    ["Eb", 6], ["Bb", 2],                       // 9  my Father's world (high)
    ["Eb", 8],                                  // 10 ...world (held tonic)
    ["Cm", 8],                                  // 11 I rest me in the thought
    ["Bb", 6], ["Eb", 2],                       // 12 ...thought (half cadence)
    ["Cm", 8],                                  // 13 Of rocks and trees
    ["Cm", 4], ["Eb", 4],                       // 14 of skies and seas
    ["Bb", 2, 0], ["Eb", 6, 0],                 // 15 His hand the wonders...
    ["Bb", 2, 0], ["Eb", 6, 0],                 // 16 ...wrought (final close)
    ["Eb", 4], ["Cm", 4],                       // 17 interlude
    ["Fm", 4], ["Bb", 4],                       // 18 turnaround to the top
  ],
  // Lead melody as [note, length in eighth notes] — the hymn
  // tune note for note (see the header comment). Most lines
  // open with a paired-eighth pickup landing in the previous
  // bar's last beat, and each line's last word falls by step
  // into a held note. Rests during the two interlude bars,
  // then the pickup comes round again.
  melody: [
    ["Eb4",1],["F4",1],                                       // pickup
    ["G4",2],["Bb4",2],["G4",2],["F4",2],                     // 1 This is my Father's...
    ["Eb4",6],["F4",1],["G4",1],                              // 2 ...world (held)
    ["Ab4",2],["C5",2],["Bb4",2],["G4",2],                    // 3 And to my listening...
    ["F4",6],["C5",1],["Bb4",1],                              // 4 ...ears (held)
    ["G4",2],["G4",2],["F4",2],["Eb4",2],                     // 5 All nature sings
    ["G4",2],["F4",2],["Eb4",4],                              // 6 and round me rings
    ["Bb3",2],["Eb4",2],["F4",2],["G4",2],                    // 7 The music of the...
    ["Bb4",2],["F4",1],["G4",1],["Eb4",4],                    // 8 ...spheres (close)
    ["Bb4",2],                                                // pickup 2 (a fifth higher)
    ["Eb5",2],["Bb4",2],["C5",2],["D5",2],                    // 9 This is my Father's...
    ["Eb5",6],["Eb5",1],["D5",1],                             // 10 ...world (held)
    ["C5",2],["Eb5",2],["D5",2],["C5",2],                     // 11 I rest me in...
    ["Bb4",6],["C5",1],["Bb4",1],                             // 12 ...the thought (held)
    ["G4",2],["G4",2],["G4",2],["F4",2],                      // 13 Of rocks and trees
    ["Eb4",2],["G4",2],["F4",2],["Eb4",2],                    // 14 of skies and seas
    ["Bb3",2],["Eb4",2],["F4",2],["G4",2],                    // 15 His hand the wonders...
    ["Bb4",2],["F4",1],["G4",1],["Eb4",4],                    // 16 ...wrought (final close)
  ],
  // Bass line as [note, length in eighth notes]: chord roots in
  // half notes, with passing tones walking into the cadences.
  // Enters with bar 1 and plays through the interlude.
  bassLine: [
    ["Eb2",4],["Bb2",4],                                      // 1
    ["Eb2",8],                                                // 2 (held tonic)
    ["Ab2",4],["Bb2",4],                                      // 3
    ["Bb2",6],["Eb2",2],                                      // 4
    ["C3",4],["G2",4],                                        // 5
    ["C3",4],["Eb2",4],                                       // 6
    ["Bb2",2],["Eb2",6],                                      // 7
    ["Bb2",2],["Eb2",6],                                      // 8
    ["Bb2",2],["Eb2",6],["Bb2",2],                            // pickup 2 + 9
    ["Eb2",4],["Bb2",4],                                      // 10
    ["C3",4],["G2",4],                                        // 11
    ["Bb2",6],["Eb2",2],                                      // 12
    ["C3",4],["G2",4],                                        // 13
    ["C3",4],["Eb2",4],                                       // 14
    ["Bb2",2],["Eb2",6],                                      // 15
    ["Bb2",2],["Eb2",6],                                      // 16
    ["Eb2",4],["C3",4],                                       // 17 interlude
    ["F2",4],["Bb2",4],                                       // 18 turnaround
  ],
  },
  fortress: {
  bpm: 112,
  // Chord voicings: pads sit in the third octave, arps above them.
  chords: {
    C: { pad: ["C3", "E3", "G3"], arp: ["C4", "E4", "G4", "C5"] },
    F: { pad: ["F3", "A3", "C4"], arp: ["F4", "A4", "C5", "A4"] },
    G: { pad: ["G3", "B3", "D4"], arp: ["G4", "B4", "D5", "B4"] },
    Am: { pad: ["A3", "C4", "E4"], arp: ["A4", "C5", "E5", "C5"] },
    Dm: { pad: ["D3", "F3", "A3"], arp: ["D4", "F4", "A4", "F4"] },
    Em: { pad: ["E3", "G3", "B3"], arp: ["E4", "G4", "B4", "G4"] },
    D: { pad: ["D3", "F#3", "A3"], arp: ["D4", "F#4", "A4", "F#4"] },
    E: { pad: ["E3", "G#3", "B3"], arp: ["E4", "G#4", "B4", "G#4"] },
  },
  // The verse as [chord, length in eighth notes] segments: the
  // pickup, then eighteen bars. Bar 9's D major carries the
  // F-sharp; bar 16's E major sits under the long E; bar 18
  // walks Am–Dm–G–C home. The arpeggio never rests here.
  segments: [
    ["C", 2],                                     // pickup
    ["C", 8],                                     // 1
    ["C", 4], ["G", 4],                           // 2
    ["G", 4], ["C", 4],                           // 3
    ["F", 4], ["G", 2], ["C", 2],                 // 4
    ["C", 8],                                     // 5
    ["C", 4], ["G", 4],                           // 6
    ["G", 4], ["C", 4],                           // 7
    ["F", 4], ["G", 2], ["C", 2],                 // 8
    ["G", 4], ["D", 4],                           // 9
    ["G", 6], ["C", 2],                           // 10
    ["G", 4], ["C", 4],                           // 11
    ["C", 6], ["G", 2],                           // 12
    ["C", 4], ["Am", 4],                          // 13
    ["G", 6], ["Am", 2],                          // 14
    ["Am", 4], ["F", 4],                          // 15
    ["E", 6], ["C", 2],                           // 16
    ["Am", 4], ["F", 4],                          // 17
    ["Am", 2], ["Dm", 2], ["G", 2], ["C", 2],     // 18
  ],
  // Lead melody as [note, length in eighth notes] — the Mutopia
  // LilyPond soprano (see the header comment). The quarter rest
  // at the end of bar 18 is the breath before the pickup returns.
  melody: [
    ["C5", 2],                                    // pickup
    ["C5", 2], ["C5", 2], ["G4", 1], ["A4", 1], ["B4", 2],  // 1
    ["C5", 1], ["B4", 1], ["A4", 2], ["G4", 2], ["C5", 2],  // 2
    ["B4", 2], ["A4", 2], ["G4", 2], ["A4", 2],              // 3
    ["F4", 1], ["E4", 1], ["D4", 2], ["C4", 2], ["C5", 2],  // 4
    ["C5", 2], ["C5", 2], ["G4", 1], ["A4", 1], ["B4", 2],  // 5
    ["C5", 1], ["B4", 1], ["A4", 2], ["G4", 2], ["C5", 2],  // 6
    ["B4", 2], ["A4", 2], ["G4", 2], ["A4", 2],              // 7
    ["F4", 1], ["E4", 1], ["D4", 2], ["C4", 2], ["C4", 2],  // 8
    ["G4", 2], ["A4", 2], ["G4", 2], ["F#4", 2],             // 9
    ["G4", 6], ["C4", 2],                                    // 10
    ["G4", 2], ["G4", 2], ["A4", 2], ["B4", 2],              // 11
    ["C5", 6], ["B4", 2],                                    // 12
    ["C5", 2], ["B4", 2], ["A4", 2], ["A4", 2],              // 13
    ["G4", 6], ["A4", 2],                                    // 14
    ["A4", 2], ["G4", 2], ["A4", 2], ["F4", 2],              // 15
    ["E4", 6], ["C5", 2],                                    // 16
    ["B4", 2], ["A4", 2], ["G4", 2], ["A4", 2],              // 17
    ["F4", 1], ["E4", 1], ["D4", 2], ["C4", 2],              // 18
  ],
  // Bass line as [note, length in eighth notes]: a marching
  // quarter-note root–fifth walk under each chord, entering
  // with bar 1 like TERRA BEATA's bass.
  bassLine: [
    ["C3", 2], ["G2", 2], ["C3", 2], ["G2", 2],              // 1
    ["C3", 2], ["G2", 2], ["G2", 2], ["D3", 2],              // 2
    ["G2", 2], ["D3", 2], ["C3", 2], ["G2", 2],              // 3
    ["F2", 2], ["C3", 2], ["G2", 2], ["C3", 2],              // 4
    ["C3", 2], ["G2", 2], ["C3", 2], ["G2", 2],              // 5
    ["C3", 2], ["G2", 2], ["G2", 2], ["D3", 2],              // 6
    ["G2", 2], ["D3", 2], ["C3", 2], ["G2", 2],              // 7
    ["F2", 2], ["C3", 2], ["G2", 2], ["C3", 2],              // 8
    ["G2", 2], ["D3", 2], ["D3", 2], ["A2", 2],              // 9
    ["G2", 2], ["D3", 2], ["G2", 2], ["C3", 2],              // 10
    ["G2", 2], ["D3", 2], ["C3", 2], ["G2", 2],              // 11
    ["C3", 2], ["G2", 2], ["C3", 2], ["G2", 2],              // 12
    ["C3", 2], ["G2", 2], ["A2", 2], ["E3", 2],              // 13
    ["G2", 2], ["D3", 2], ["G2", 2], ["A2", 2],              // 14
    ["A2", 2], ["E3", 2], ["F2", 2], ["C3", 2],              // 15
    ["E3", 2], ["B2", 2], ["E3", 2], ["C3", 2],              // 16
    ["A2", 2], ["E3", 2], ["F2", 2], ["C3", 2],              // 17
    ["A2", 2], ["D3", 2], ["G2", 2], ["C3", 2],              // 18
  ],
  },
  },
  freq: function (n) {
    if (n === "R") return 0;
    const semis = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
    const m = /^([A-G])(#|b)?(\d)$/.exec(n);
    const s = semis[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (parseInt(m[3], 10) - 4) * 12;
    return 440 * Math.pow(2, s / 12);
  },
  // Expand each song's three event lists onto the eighth-note
  // step grid (and derive the per-step arpeggio) once, lazily,
  // into a per-theme cache the scheduler reads.
  build: function () {
    if (this._cache) return;
    this._cache = {};
    for (const name of Object.keys(this.songs)) {
      const song = this.songs[name];
      const lead = {}, bass = {}, pad = {}, arp = {};
      let s = 0;
      for (const [n, len] of song.melody) { lead[s] = [n, len]; s += len; }
      s = 2; // the bass enters with bar 1, after the pickup
      for (const [n, len] of song.bassLine) { bass[s] = [n, len]; s += len; }
      const arch = [0, 1, 2, 3, 2, 1]; // arpeggio contour per segment
      let total = 0;
      s = 0;
      for (const seg of song.segments) {
        const ch = song.chords[seg[0]], len = seg[1];
        pad[s] = ch.pad.map((n, i) => [n, Math.max(1, len - i), i]);
        if (seg[2] !== 0) for (let k = 0; k < len; k++) arp[s + k] = ch.arp[arch[k % 6]];
        s += len; total += len;
      }
      this._cache[name] = { lead: lead, bass: bass, pad: pad, arp: arp, total: total };
    }
  },
  // Switch themes cleanly: stop every voice still ringing from
  // the old theme (so the two themes never overlap), reset the
  // step to the new theme's pickup, and leave a short gap before
  // the first new note. A no-op when the theme is unchanged, so
  // update() can call it every frame.
  setTheme: function (name) {
    if (this.theme === name) return;
    this.theme = name;
    this.step = 0;
    this.stopLive();
    if (this.ctx) this.nextTime = this.ctx.currentTime + 0.08;
  },
  stopLive: function () {
    if (!this.ctx || !this._live.length) { this._live = []; return; }
    const now = this.ctx.currentTime;
    for (const v of this._live) {
      try {
        v.g.gain.cancelScheduledValues(now);
        v.g.gain.setValueAtTime(0.0001, now);
        v.o.stop(now + 0.03);
      } catch (e) { /* already stopped */ }
    }
    this._live = [];
  },
  unlock: function () {
    if (!this.on) return;
    try {
      if (!this.ctx) {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.9;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === "suspended") this.ctx.resume();
      if (this.started) return;
      this.started = true; this.step = 0; this.nextTime = this.ctx.currentTime + 0.1;
      this.timer = setInterval(() => this.schedule(), 90);
    } catch (e) { /* no audio: the valley is quiet */ }
  },
  schedule: function () {
    if (!this.ctx) return;
    if (!this._cache) this.build();
    const song = this.songs[this.theme], c = this._cache[this.theme];
    const eighth = 60 / song.bpm / 2; // quarter note at the theme's tempo
    const leadVol = this.soft ? 0.028 : 0.055;
    const bassVol = this.soft ? 0.022 : 0.045;
    const padVol = this.soft ? 0.008 : 0.016;
    const arpVol = this.soft ? 0.006 : 0.011;
    // prune finished voices so the live list stays small
    if (this._live.length) {
      const now = this.ctx.currentTime;
      this._live = this._live.filter(v => v.end > now);
    }
    while (this.nextTime < this.ctx.currentTime + 0.3) {
      const s = this.step % c.total, t = this.nextTime;
      const L = c.lead[s];
      if (L) {
        this.leadTone(this.freq(L[0]), t, L[1] * eighth * 0.97, leadVol);
        this._noteLog.push([this.theme, s, L[0]]);
        if (this._noteLog.length > 96) this._noteLog.shift();
      }
      const B = c.bass[s];
      if (B) this.tone(this.freq(B[0]), t, B[1] * eighth * 0.95, bassVol, "triangle");
      const P = c.pad[s];
      if (P) for (const [n, len, off] of P) this.padTone(this.freq(n), t + off * eighth, len * eighth, padVol);
      const A = c.arp[s];
      if (A) this.tone(this.freq(A), t, eighth * 0.9, arpVol, "triangle");
      this.nextTime += eighth; this.step++;
    }
  },
  // Lead voice: square wave warmed by a lowpass filter, with a
  // gentle attack/decay envelope and a slow, shallow vibrato
  // that blooms on notes of a half note or longer.
  leadTone: function (f, t, dur, vol) {
    if (!f) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    const flt = this.ctx.createBiquadFilter();
    o.type = "square"; o.frequency.value = f;
    flt.type = "lowpass"; flt.Q.value = 0.4;
    flt.frequency.value = Math.min(3600, Math.max(1400, f * 5));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.04);
    g.gain.exponentialRampToValueAtTime(vol * 0.72, t + 0.16);
    g.gain.setValueAtTime(vol * 0.72, Math.max(t + 0.16, t + dur - 0.07));
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(flt); flt.connect(g); g.connect(this.master || this.ctx.destination);
    if (dur >= 0.85) {
      const lfo = this.ctx.createOscillator(), lg = this.ctx.createGain();
      lfo.type = "sine"; lfo.frequency.value = 5.4;
      lg.gain.setValueAtTime(0, t);
      lg.gain.linearRampToValueAtTime(f * 0.006, t + dur * 0.65);
      lfo.connect(lg); lg.connect(o.frequency);
      lfo.start(t); lfo.stop(t + dur + 0.05);
    }
    o.start(t); o.stop(t + dur + 0.05);
    this._live.push({ o: o, g: g, end: t + dur + 0.05 });
  },
  // Pad voice: a triangle chord tone with a slow swell in and
  // out — sustained harmony without a hard attack.
  padTone: function (f, t, dur, vol) {
    if (!f) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = "triangle"; o.frequency.value = f;
    const a = Math.min(0.22, dur * 0.4), r = Math.min(0.25, dur * 0.4);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.setValueAtTime(vol, Math.max(t + a, t + dur - r));
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master || this.ctx.destination);
    o.start(t); o.stop(t + dur + 0.02);
    this._live.push({ o: o, g: g, end: t + dur + 0.02 });
  },
  tone: function (f, t, dur, vol, type) {
    if (!f) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || "square"; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master || this.ctx.destination);
    o.start(t); o.stop(t + dur + 0.02);
    this._live.push({ o: o, g: g, end: t + dur + 0.02 });
  },
  setOn: function (v) {
    this.on = v;
    localStorage.setItem(MUSIC_KEY, v ? "1" : "0");
    if (!v) {
      if (this.timer) { clearInterval(this.timer); this.timer = null; this.started = false; }
      this.stopLive(); // the toggle silences both themes, at once
    }
    if (v) this.unlock();
  },
};

// ---------------- small character sprites ----------------
// Daniel's key art: SMALL figures, ~10x14 px on a 16px tile,
// drawn in code from pixel maps. Frames: 0 stand, 1/2 walk.
const LEGS = {
  pants: {
    stand: [".pp....pp.", ".pp....pp.", ".oo....oo."],
    walkA: [".pp....pp.", "..pp..pp..", ".oo....oo."],
    walkB: ["..pp..pp..", ".pp....pp.", ".oo....oo."],
  },
  dress: {
    stand: [".ss....ss.", ".oo....oo."],
    walkA: ["..ss..ss..", ".oo....oo."],
    walkB: [".ss....ss.", "..oo..oo.."],
  },
};
const CHARDEF = {
  frank: { skin: "#e8b88a", bottom: "pants", pal: { h: "#6b4a2f", b: "#8a8378", f: "#b03a2e", p: "#3a4a6b", o: "#4a3220" },
    top: ["..hhhhhh..", ".hhhhhhhh.", ".hssssssh.", "..ssssss..", "..seesse..",
          "..ssssss..", "..bbbbbb..", ".bbbbbbbb.", ".ffffffff.", ".ffffffff.", "sffffffffs"] },
  constance: { skin: "#f0c09a", bottom: "dress", pal: { h: "#5a3a22", d: "#3e7d44", s: "#f0c09a", o: "#5a2e22" },
    top: ["..hhhhhh..", ".hhhhhhhh.", ".hhssssh h".replace(" ", "h"), ".hhssssh h".replace(" ", "h"), ".hsessesh.",
          ".hhssssh h".replace(" ", "h"), "..dddddd..", ".hddddddh.", ".dddddddd.", "sdddddddds", ".dddddddd."] },
  jeremiah: { skin: "#dca878", bottom: "pants", pal: { h: "#3a2a1c", u: "#33549e", p: "#4a4a55", o: "#333333" },
    top: ["..uuuuuu..", ".uuuuuuuu.", ".ussssssu.", "..hhhhhh..", "..seesse..",
          "..ssssss..", "..uuuuuu..", ".uuuuuuuu.", ".uuuuuuuu.", ".uuuuuuuu.", "suuuuuuuus"] },
  zoey: { skin: "#eec39c", bottom: "pants", pal: { h: "#a8642a", t: "#d9577e", v: "#3f639e", f: "#e8e2d2", p: "#3f639e", o: "#6b3a4a" },
    top: ["..hhhhhh..", ".thhhhht..", "hhsssssshh", "hhsssssshh", "hhsesseshh",
          "hhsssssshh", "..vvvvvv..", ".vvvvvvvv.", "svvvvvvvvs", ".vvvvvvvv.", ".ffffffff."] },
  lily: { skin: "#f4cba8", bottom: "dress", small: true, pal: { h: "#7a4a26", d: "#e8c832", s: "#f4cba8", o: "#8a4a5e" },
    top: ["..hhhhhh..", ".hhhhhhhh.", ".hssssssh.", "..seesse..", "..ssssss..",
          "..dddddd..", ".dddddddd.", "sdddddddds", ".dddddddd.", ".dddddddd."] },
  oma: { skin: "#eec39c", bottom: "dress", pal: { h: "#c9c9c9", d: "#7a4a8e", s: "#eec39c", o: "#4a2e3e" },
    top: ["...hhhh...", "..hhhhhh..", ".hhhhhhhh.", ".hssssssh.", ".hsessesh.",
          ".hssssssh.", "..dddddd..", ".dddddddd.", ".dddddddd.", "sdddddddds", ".dddddddd."] },
};
function buildCharSprite(key, frame) {
  const def = CHARDEF[key];
  const rows = def.top.slice();
  const legs = LEGS[def.bottom][frame === 0 ? "stand" : (frame === 1 ? "walkA" : "walkB")];
  for (const r of legs) rows.push(r);
  const w = 10, h = rows.length;
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d");
  const pal = Object.assign({ s: def.skin, e: "#26221e" }, def.pal);
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < w && x < row.length; x++) {
      const ch = row[x];
      if (ch === "." || ch === " ") continue;
      const col = pal[ch]; if (!col) continue;
      g.fillStyle = col; g.fillRect(x, y, 1, 1);
    }
  }
  return c;
}
const CHAR_SPRITES = {};
for (const k of Object.keys(CHARDEF)) {
  CHAR_SPRITES[k] = [buildCharSprite(k, 0), buildCharSprite(k, 1), buildCharSprite(k, 2)];
}
// Alvin: 12x9 side view, faces right; flip when heading left.
const ALVIN_MAPS = [
  ["u...........", ".u......dd..", "..bbbbbbbbd.", "..bbbbbbgbe.", "..bbbbbbgbbn",
   "..bbbbbbbbbb", "..b.b...b.b.", "..b.b...b.b.", "..o.o...o.o."],
  ["u...........", ".u......dd..", "..bbbbbbbbd.", "..bbbbbbgbe.", "..bbbbbbgbbn",
   "..bbbbbbbbbb", "...b.b.b.b..", "...b.b.b.b..", "...o.o.o.o.."],
];
const ALVIN_PAL = { u: "#a87c4e", d: "#8a5f36", b: "#c49a68", g: "#3e8e4f", e: "#26221e", n: "#3a2a22", o: "#8a5f36" };
function buildAlvin(frame) {
  const rows = ALVIN_MAPS[frame];
  const c = document.createElement("canvas"); c.width = 12; c.height = 9;
  const g = c.getContext("2d");
  for (let y = 0; y < rows.length; y++) for (let x = 0; x < 12; x++) {
    const ch = rows[y][x]; if (ch === ".") continue;
    g.fillStyle = ALVIN_PAL[ch]; if (g.fillStyle) g.fillRect(x, y, 1, 1);
  }
  return c;
}
const ALVIN_SPRITES = [buildAlvin(0), buildAlvin(1)];
function drawFigure(g, key, px, py, frame, flip) {
  const spr = CHAR_SPRITES[key][frame];
  g.save();
  if (flip) { g.translate(px + 5, py); g.scale(-1, 1); g.drawImage(spr, 0, 0); }
  else g.drawImage(spr, px - 5, py);
  g.restore();
}
function drawAlvinSprite(g, px, py, frame, flip, sc) {
  sc = sc || 1;
  const spr = ALVIN_SPRITES[frame];
  const w = spr.width * sc, h = spr.height * sc;
  g.save();
  if (flip) { g.translate(px + 6 * sc, py); g.scale(-1, 1); g.drawImage(spr, 0, 0, w, h); }
  else g.drawImage(spr, px - 6 * sc, py, w, h);
  g.restore();
}

// ---------------- cast-sheet characters ----------------
// Daniel's ruling: the characters you walk around with ARE the
// cast-sheet characters from the select menu — the sliced PNGs,
// not the code-drawn figures. Feet-anchored; a gentle bob and a
// subtle step tilt/squash while moving; flipped when facing left.
// (The code-drawn figures remain only as a pre-load fallback.)
function castImg(key) {
  const im = IMG.cast[key];
  return (im && imgReady(im)) ? im : null;
}
function drawCastChar(g, key, cx, feetY, widthPx, opts) {
  opts = opts || {};
  const im = castImg(key);
  const bob = opts.bob || 0;
  if (!im) {
    if (key === "alvin") { drawAlvinSprite(g, cx, feetY - 9 * (widthPx / 24) + bob, 0, opts.flip, widthPx / 24); return; }
    const spr = CHAR_SPRITES[key] && CHAR_SPRITES[key][opts.moving ? 1 : 0];
    if (spr) {
      const sc = widthPx / (spr.width * 2);
      g.save(); g.translate(cx, feetY + bob); if (opts.flip) g.scale(-1, 1);
      g.drawImage(spr, -spr.width * sc, -spr.height * sc * 2, spr.width * sc * 2, spr.height * sc * 2);
      g.restore();
    }
    return;
  }
  const w = widthPx, h = w * im.height / im.width;
  g.save();
  g.translate(cx, feetY + bob);
  if (opts.tilt) g.rotate(opts.tilt);
  g.scale(opts.flip ? -1 : 1, opts.squash || 1);
  g.drawImage(im, -w / 2, -h, w, h);
  g.restore();
}

// ---------------- walk-cycle sheets ----------------
// assets/sprites/walk/<key>.png: a uniform 5x4 grid. Rows:
// 0=down, 1=left, 2=right, 3=up. Cols: 0=stand, 1=step A,
// 2=passing, 3=step B, 4=passing (other side).
// Frames do the walking — no bob, tilt, or squash on top of them.
// Characters without a sheet fall back to their static cast portrait
// (a plain glide) until a sheet is dropped in.
function walkImg(key) {
  const im = IMG.walk[key];
  return (im && imgReady(im)) ? im : null;
}
const WALK_META = {};
function walkMeta(key, im) {
  if (WALK_META[key]) return WALK_META[key];
  const cw = im.width / 5, ch = im.height / 4;
  const meta = { cw: cw, ch: ch, l: 0, t: 0, r: cw, b: ch };
  try { // union of every cell's content box, so all frames share one trim
    const c = document.createElement("canvas");
    c.width = im.width; c.height = im.height;
    const g = c.getContext("2d");
    g.drawImage(im, 0, 0);
    const data = g.getImageData(0, 0, c.width, c.height).data;
    let l = cw, t = ch, r = 0, b = 0, any = false;
    const cells = {};
    for (let row = 0; row < 4; row++) for (let col = 0; col < 5; col++) {
      const x0 = Math.round(col * cw), y0 = Math.round(row * ch);
      const x1 = Math.round((col + 1) * cw), y1 = Math.round((row + 1) * ch);
      let cl = cw, ct = ch, cr = 0, cb = 0, cany = false;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (data[(y * c.width + x) * 4 + 3] > 8) {
          const lx = x - x0, ly = y - y0;
          if (lx < l) l = lx; if (ly < t) t = ly;
          if (lx + 1 > r) r = lx + 1; if (ly + 1 > b) b = ly + 1;
          if (lx < cl) cl = lx; if (ly < ct) ct = ly;
          if (lx + 1 > cr) cr = lx + 1; if (ly + 1 > cb) cb = ly + 1;
          any = true; cany = true;
        }
      }
      // the frame's OWN box (Pass 10): the union trim is shared across
      // rows, but the side rows sit lower in their cells — Oma's side
      // frames start 30% down the cell — so accessories anchor to the
      // frame being drawn, never to the union top
      if (cany) cells[row * 5 + col] = { l: cl, t: ct, r: cr, b: cb };
    }
    if (any) { meta.l = l; meta.t = t; meta.r = r; meta.b = b; meta.cells = cells; }
  } catch (e) { /* unreadable sheet: draw full cells */ }
  WALK_META[key] = meta;
  return meta;
}
// The row's own content box: the union of its three cells' boxes.
// drawWalkChar used to draw every row from the sheet-wide union trim,
// so a row whose art is shorter than the union's tallest row (the side
// rows: 184px of content in a 256px union) drew a shorter figure —
// Frank stood ~53px facing down and ~39px facing left/right. Drawing
// each row from its own box, at one fixed height, keeps every direction
// the same size; the width follows the row's own aspect (a side step is
// a wide lunge, a stand is a narrow profile — both correct).
function walkRowBox(key, row) {
  const im = walkImg(key);
  if (!im) return null;
  const meta = walkMeta(key, im);
  if (meta.cells) {
    let l = Infinity, t = Infinity, r = 0, b = 0, any = false;
    for (let col = 0; col < 5; col++) {
      const cell = meta.cells[row * 5 + col];
      if (!cell) continue;
      any = true;
      if (cell.l < l) l = cell.l;
      if (cell.t < t) t = cell.t;
      if (cell.r > r) r = cell.r;
      if (cell.b > b) b = cell.b;
    }
    if (any) return { l: l, t: t, r: r, b: b };
  }
  return { l: meta.l, t: meta.t, r: meta.r, b: meta.b };
}
const DIR_ROW = { down: 0, left: 1, right: 2, up: 3 };
// The frame's own content box, in cell-relative px (Pass 10 anchor).
// Returns the union box when the sheet never scanned.
function walkCellBox(key, row, col) {
  const im = walkImg(key);
  if (!im) return null;
  const meta = walkMeta(key, im);
  if (meta.cells && meta.cells[row * 5 + col]) return meta.cells[row * 5 + col];
  return { l: meta.l, t: meta.t, r: meta.r, b: meta.b };
}
// Step length: the distance the body travels per walk STEP (one
// left or right footfall). Was TILE*0.35 (16.8px): the art's feet
// sit ~25-31px apart in a step frame, so the body advanced only
// ~2/3 of a stride per step and both feet slid with it — and at
// 264px/s that meant 15.7 steps/s, a blur. TILE*0.55 (26.4px)
// matches the stride the art implies, so the planted foot stays
// planted, and the cadence drops to ~7.3 steps/s at 192px/s.
// A stride cycle (left step + right step) is 2 steps = 52.8px and
// carries FOUR frames (D-016): step A, passing, step B, passing —
// so each frame covers STEP_LEN/2 (13.2px) of travel.
const STEP_LEN = TILE * 0.55;
const WALK_SEQ = [1, 2, 3, 4]; // step A, passing, step B, passing —
// the stand frame (col 0) is idle-only. (Was [1,0,2,0]: the stand
// pose is an upright narrow figure while the steps are wide running
// lunges, so alternating through it bobbed the sprite's mass ~11px
// vertically twice a cycle — the strong walk jitter. The step
// frames sit at the same height (centroids within ~1px), so
// alternating them is level.)
// The sheets' two step frames are near-identical (the generator drew
// the same leg forward in both), so alternating them never stepped —
// the legs stayed frozen in a lunge while the body glided. The B step
// is therefore synthesized at draw time: the torso from step A, the
// legs below the hip line mirrored left-right — the other leg forward.
// The hip cut (58% of the trimmed height) sits at the shirt hem /
// belly, so the seam hides under the torso. (Verified visually for
// Frank + Alvin: the mirror reads as a genuine alternate step.)
// The two passing frames (cols 2 and 4) are baked into the sheet
// (D-016, build_5col.py): step torso + stand legs below the hip —
// the stand legs stand together, which is the mid-stride position,
// so the cycle reads lunge -> together -> lunge-other -> together.
// Regenerating the sheets was rejected: the generator already proved
// it draws the same leg forward in every step frame (D-006), so new
// art could not be trusted to give four distinct poses; the
// synthesized pass uses art Daniel already approved, with zero
// style drift.
const WALK_HIP = 0.58;
// Smooth walk motion (D-003-safe): a gentle vertical bob + a whisper
// of lean, both pure functions of distance walked — never of time —
// so they can never jump between frames. The bob is one rise per STEP
// (0 at the frame swaps, peak mid-step): a two-step bob peaks at one
// swap and bottoms at the other, which reads as a limp once the legs
// actually alternate. Amplitude is 2px (was 1): at 192px/s the
// fastest per-frame change is ~0.76px, inside the smooth bound the
// D-003 probe measured (~0.8px reads smooth, ~1.5px reads as a buzz).
// The lean already alternates sides per step and is unchanged.
// Idle stays perfectly still on the stand frame.
const WALK_BOB = 2, WALK_LEAN = 0.05;
// The legs' stride swing (D-012): the sheets' step frames are so
// near-identical that mirroring them changes literally nothing in
// the side rows (probe-d012: Frank left/right A vs B pixel-identical
// at width 96, 3–8% changed at game scale — the walk was a still
// image with a 1px bob). So each step also shears the legs below the
// hip line around the hip — step A leans one way, step B the other
// (mirrored) — so the feet plant ~4px apart per step and the lower
// silhouette genuinely alternates. The shear is zero exactly on the
// hip line, so the torso seam never opens; the sun-side shade's leg
// half shears with it (drawWalkShade's swing param).
const WALK_SWING = 0.18;
// ---------------- seasonal character dressing (Pass 10) ----------------
// Draw-time only: the walk sheets are never edited. Each walker gets a
// soft ground shadow, a sun-side shade baked from the sprite's own
// pixels, and one small seasonal touch — spring flower, fall shawl,
// winter scarf + breath puffs. Summer has no touch: the straw hat
// (D-013) read as a weird wide tan brim on every lead, including on
// the title-screen wanderers, so it is gone. Touches are placed in
// fractions of the sprite's drawn box, so they fit every lead at every
// size; the flower sits above the chin, the shawl and scarf below it,
// and none of them ever covers the face. Alvin gets shadow + shade +
// breath, but no accessories — he stays himself.
const SEASON_CHAR = {
  summer: {},
  fall: { shawl: ["#b85a2a", "#c98a2a"], shawlDark: "#8a3a1a", fringe: "#d98a4a" },
  winter: { scarf: ["#b03a2e", "#3a6e3a"], scarfDark: "#7e2a20" },
  spring: { flower: ["#f2a0c0", "#f2d060", "#ffffff"], flowerCore: "#e8a020" },
};
// Chin position as a fraction of the frame's content height, read off
// the frame renders (Pass 10 calibration): adults ~0.31, the kids'
// heads are proportionally bigger (Zoey 0.37, Lily 0.43). Every touch
// below the face is placed relative to the chin, so one table fits all.
const CHAR_CHIN = { frank: 0.40, constance: 0.34, jeremiah: 0.38, zoey: 0.38, lily: 0.52, oma: 0.48, alvin: 0.32 };
// Chin position as a fraction of the frame content height (head top ->
// feet). Measured from the STEP frames (the lunge lowers the head vs the
// stand frame, so the step-frame chin is the safe maximum); the stand
// frame sits higher. Frank's beard is included: his chin is the bottom
// of the beard. The first pass used stand-frame readings (too high),
// which put Lily's and Oma's scarves across their mouths.
function charChin(key) { return CHAR_CHIN[key] || 0.33; }
// a stable per-character pick (0/1/2) so a lead keeps the same flower,
// shawl, or scarf colour in every scene
function charPick(key) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return ((h % 3) + 3) % 3;
}
const WALK_SHADE = {};
function walkShadeCanvas(key, row, artCol) {
  const ck = key + "|" + row + "|" + artCol;
  if (WALK_SHADE[ck]) return WALK_SHADE[ck];
  const im = walkImg(key);
  if (!im) return null;
  const meta = walkMeta(key, im);
  const rb = walkRowBox(key, row); // D-011: the shade bakes from the row box, matching the sprite
  const sw = rb.r - rb.l, sh = rb.b - rb.t;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(sw)); c.height = Math.max(1, Math.ceil(sh));
  const g = c.getContext("2d");
  g.drawImage(im, artCol * meta.cw + rb.l, row * meta.ch + rb.t, sw, sh, 0, 0, c.width, c.height);
  // the sun stands to the upper-left, so the sprite's screen-right edge
  // wears the shade; source-in keeps it on the sprite's own pixels only,
  // so no dark smudge ever lands on the grass behind the walker
  g.globalCompositeOperation = "source-in";
  const grad = g.createLinearGradient(0, 0, c.width, 0);
  grad.addColorStop(0.55, "rgba(24,20,64,0)");
  grad.addColorStop(1, "rgba(24,20,64,0.22)");
  g.fillStyle = grad; g.fillRect(0, 0, c.width, c.height);
  WALK_SHADE[ck] = c;
  return c;
}
// Draw the cached sun-side shade over the sprite rect (dx, dy, dw, dh
// in the caller's space). When hipDh > 0 the legs are a separate half,
// mirrored when the sprite's legs are (the B step) and sheared with
// them when swing is given (D-012) — the shade stays on the same leg
// pixels it was baked from, never smearing off the feet.
function drawWalkShade(g, key, row, artCol, dx, dy, dw, dh, hipDh, swing, mirror) {
  const sc = walkShadeCanvas(key, row, artCol);
  if (!sc) return;
  if (hipDh > 0) {
    const hipH = sc.height * WALK_HIP;
    g.drawImage(sc, 0, 0, sc.width, hipH, dx, dy, dw, hipDh);
    g.save();
    if (swing) g.transform(1, 0, swing, 1, -swing * (dy + hipDh), 0);
    if (mirror) g.drawImage(sc, 0, hipH, sc.width, sc.height - hipH, dx + dw, dy + hipDh, -dw, dh - hipDh);
    else g.drawImage(sc, 0, hipH, sc.width, sc.height - hipH, dx, dy + hipDh, dw, dh - hipDh);
    g.restore();
  } else {
    g.drawImage(sc, 0, 0, sc.width, sc.height, dx, dy, dw, dh);
  }
}
function drawWalkShadow(g, cx, feetY, dw) {
  g.save();
  g.fillStyle = "rgba(24,34,16,0.28)";
  g.beginPath(); g.ellipse(cx, feetY + 1, dw * 0.34, dw * 0.10, 0, 0, 7); g.fill();
  g.restore();
}
// Winter breath: two small puffs ahead of the face, fading in and out
// on a slow cycle (G.time is ms), offset per character so a family
// never puffs in unison. Skipped facing up — no visible breath from
// behind — and never in portraits.
function drawBreath(g, dir, cx, headTop, dw, frameH, key) {
  if (dir === "up") return;
  const ph = ((G.time / 2200) + charPick(key) * 0.33) % 1;
  const a = ph < 0.5 ? ph * 2 : 2 - ph * 2;
  if (a <= 0.02) return;
  const bx = dir === "left" ? cx - dw * 0.30 : (dir === "right" ? cx + dw * 0.30 : cx);
  const by = dir === "down" ? headTop + frameH * (charChin(key) + 0.05) : headTop + frameH * charChin(key) * 0.85;
  const drift = (dir === "left" ? -1 : (dir === "right" ? 1 : 0)) * dw * 0.08 * ph;
  g.save();
  g.fillStyle = "rgba(255,255,255," + (0.45 * a).toFixed(2) + ")";
  g.beginPath(); g.arc(bx + drift, by, dw * 0.055, 0, 7); g.fill();
  g.beginPath(); g.arc(bx + drift + dw * 0.07, by - frameH * 0.03, dw * 0.04, 0, 7); g.fill();
  g.restore();
}
// The seasonal touch, drawn in sprite space: headTop is the draw y of
// this frame's own content top and frameH its content height, so the
// touch sits on the head being drawn (never on the union box's empty
// top). x is centred on cx, the sprite spanning [cx-dw/2, cx+dw/2].
// Callers inside the bob/lean transform pass their local origin;
// everyone else passes the real feet. allowPuff false keeps
// portraits still.
function drawWalkSeason(g, key, dir, cx, headTop, dw, frameH, season, allowPuff) {
  const sc = SEASON_CHAR[season] || SEASON_CHAR.summer;
  const fx = dir === "left" ? -1 : (dir === "right" ? 1 : 0); // facing shift
  if (key === "alvin") {
    // Alvin's own seasonal touches (Pass 11): a red bandana in summer,
    // a gold leaf stuck to his ear in fall, a knitted collar in winter
    // (+ breath, as before), a small flower behind his ear in spring.
    // All anchored to his own head top / chin, clear of the face: his
    // ear sits at the top of the head, on the facing side (+0.20 dw for
    // the side rows; the down/up rows show both ears, so the right one
    // at +0.08 dw carries the leaf/flower), and his neck is just below
    // the chin (chin 0.32 + 0.05 side / 0.07 front-back).
    const chin = charChin(key);
    const earX = cx + (dir === "left" ? -0.20 : dir === "right" ? 0.20 : 0.08) * dw;
    const earY = headTop + frameH * 0.02;
    // The neck: just under the jaw. Side views show the neck as a short
    // diagonal under the head, so the band is short and sits under the
    // jaw (a wide band there reads as a belt across the belly);
    // front/back views show the whole neck, so the band spans it.
    const side = (dir === "left" || dir === "right");
    const neckX = cx + (dir === "left" ? -0.13 : dir === "right" ? 0.13 : 0) * dw;
    const neckY = headTop + frameH * (chin + (side ? 0.05 : 0.07));
    const neckW = side ? dw * 0.18 : dw * 0.30;
    if (season === "summer") {
      // red bandana: band around the neck, knot + two tails on the facing side
      g.fillStyle = "#b03a2e";
      g.fillRect(neckX - neckW / 2, neckY, neckW, frameH * 0.06);
      g.beginPath(); g.arc(neckX + (fx !== 0 ? fx : 1) * neckW / 2, neckY + frameH * 0.03, dw * 0.045, 0, 7); g.fill();
      g.beginPath();
      g.moveTo(neckX + (fx !== 0 ? fx : 1) * (neckW / 2 - dw * 0.03), neckY + frameH * 0.05);
      g.lineTo(neckX + (fx !== 0 ? fx : 1) * (neckW / 2 + dw * 0.06), neckY + frameH * 0.17);
      g.lineTo(neckX + (fx !== 0 ? fx : 1) * (neckW / 2 - dw * 0.08), neckY + frameH * 0.14);
      g.closePath(); g.fill();
      g.fillStyle = "#f2ead8"; // polka dot on the band
      g.beginPath(); g.arc(neckX, neckY + frameH * 0.03, dw * 0.02, 0, 7); g.fill();
    } else if (season === "fall") {
      // a gold leaf stuck to his ear, vein down the middle
      g.save(); g.translate(earX, earY); g.rotate(fx >= 0 ? 0.8 : -0.8);
      g.fillStyle = "#e8a020";
      g.beginPath(); g.ellipse(0, 0, dw * 0.065, frameH * 0.05, 0, 0, 7); g.fill();
      g.strokeStyle = "#b85a2a"; g.lineWidth = Math.max(1, dw * 0.01);
      g.beginPath(); g.moveTo(-dw * 0.055, 0); g.lineTo(dw * 0.055, 0); g.stroke();
      g.restore();
    } else if (season === "spring") {
      // a small flower tucked behind his ear
      g.fillStyle = sc.flower[charPick(key)];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        g.beginPath(); g.arc(earX + Math.cos(a) * dw * 0.045, earY + Math.sin(a) * frameH * 0.045, dw * 0.035, 0, 7); g.fill();
      }
      g.fillStyle = sc.flowerCore;
      g.beginPath(); g.arc(earX, earY, dw * 0.028, 0, 7); g.fill();
    } else if (season === "winter") {
      // a knitted collar: green band with cream + red stripes
      g.fillStyle = "#3a6e3a";
      g.fillRect(neckX - neckW / 2, neckY, neckW, frameH * 0.06);
      g.fillStyle = "#f2ead8";
      g.fillRect(neckX - neckW / 2, neckY + frameH * 0.02, neckW, frameH * 0.015);
      g.fillStyle = "#b03a2e";
      g.fillRect(neckX - neckW / 2, neckY + frameH * 0.045, neckW, frameH * 0.012);
      if (allowPuff !== false) drawBreath(g, dir, cx, headTop, dw, frameH, key);
    }
    return;
  }
  // D-013: summer has no touch — the straw hat is removed, not restyled.
  if (season === "spring") {
    // a small flower tucked at the temple on the facing side
    const px = cx + (fx !== 0 ? fx : 1) * dw * 0.24, py = headTop + frameH * charChin(key) * 0.55;
    g.fillStyle = sc.flower[charPick(key)];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      g.beginPath(); g.arc(px + Math.cos(a) * dw * 0.045, py + Math.sin(a) * frameH * 0.045, dw * 0.035, 0, 7); g.fill();
    }
    g.fillStyle = sc.flowerCore;
    g.beginPath(); g.arc(px, py, dw * 0.028, 0, 7); g.fill();
  } else if (season === "fall") {
    // D-045: a warm shawl draped over the SHOULDERS — a short band
    // with two front tails, the shirt showing between them. The old
    // solid trapezoid (chin+0.10 to chin+0.27, flaring to ±0.36 dw)
    // covered the whole torso to the waist and read as a dress on
    // Frank and Constance in the cutscene (their sheets are fine:
    // Frank's stand frame has proper pants with a leg gap, and
    // Constance's green dress is her own outfit). This one ends at
    // the upper chest, never flares past the shoulders, and leaves
    // the centre of the chest bare, so the shirt — and Frank's pants
    // and Constance's dress — read as themselves.
    const chin = charChin(key);
    const y0 = headTop + frameH * (chin + 0.07);
    const y1 = headTop + frameH * (chin + 0.15);
    const y2 = headTop + frameH * (chin + 0.23);
    g.fillStyle = sc.shawl[charPick(key) % 2];
    // shoulder band: a shallow drape, ±0.24 to ±0.28 dw
    g.beginPath();
    g.moveTo(cx - dw * 0.24, y0);
    g.lineTo(cx + dw * 0.24, y0);
    g.lineTo(cx + dw * 0.28, y1);
    g.lineTo(cx - dw * 0.28, y1);
    g.closePath(); g.fill();
    // two front tails at the sides; the centre of the chest stays shirt
    g.fillRect(cx - dw * 0.27, y1, dw * 0.12, y2 - y1);
    g.fillRect(cx + dw * 0.15, y1, dw * 0.12, y2 - y1);
    // fringe on the tail hems only, never a full-width row
    g.fillStyle = sc.fringe;
    for (const tx of [-0.24, -0.18, 0.18, 0.24]) g.fillRect(cx + tx * dw - dw * 0.012, y2, dw * 0.024, frameH * 0.025);
    // dark edge along the band's top
    g.fillStyle = sc.shawlDark;
    g.fillRect(cx - dw * 0.24, y0, dw * 0.48, frameH * 0.015);
  } else if (season === "winter") {
    // a scarf wrapped around the neck, clear of the chin, tail hanging
    // on the facing side
    const chin = charChin(key);
    g.strokeStyle = sc.scarf[charPick(key) % 2];
    g.lineWidth = frameH * 0.07; g.lineCap = "round";
    g.beginPath(); g.moveTo(cx - dw * 0.22, headTop + frameH * (chin + 0.08)); g.lineTo(cx + dw * 0.22, headTop + frameH * (chin + 0.08)); g.stroke();
    const tx = cx + (fx !== 0 ? fx : 1) * dw * 0.18;
    g.beginPath(); g.moveTo(tx, headTop + frameH * (chin + 0.10)); g.lineTo(tx, headTop + frameH * (chin + 0.28)); g.stroke();
    g.strokeStyle = sc.scarfDark; g.lineWidth = frameH * 0.015;
    g.beginPath(); g.moveTo(cx - dw * 0.22, headTop + frameH * (chin + 0.045)); g.lineTo(cx + dw * 0.22, headTop + frameH * (chin + 0.045)); g.stroke();
    if (allowPuff !== false) drawBreath(g, dir, cx, headTop, dw, frameH, key);
  }
}
function drawWalkChar(g, key, cx, feetY, widthPx, dir, moving, distPx, season) {
  const im = walkImg(key);
  if (!im) { drawCastChar(g, key, cx, feetY, widthPx, {}); return; } // static portrait glide
  const meta = walkMeta(key, im);
  const row = DIR_ROW[dir] || 0;
  const col = moving ? WALK_SEQ[Math.floor(distPx / (STEP_LEN / 2)) % WALK_SEQ.length] : 0;
  // The B step (col 3) is drawn from the A-step art with mirrored legs (see WALK_HIP);
  // the passing frames (cols 2 and 4) are baked into the sheet (D-016).
  const artCol = (moving && col === 3) ? 1 : col;
  // D-011: each row draws from its OWN box (walkRowBox), at one fixed
  // height for every direction — the sheet-wide union trim made the
  // side rows draw ~26% shorter than the down row.
  const rb = walkRowBox(key, row);
  const sx = artCol * meta.cw + rb.l, sy = row * meta.ch + rb.t;
  const sw = rb.r - rb.l, sh = rb.b - rb.t;
  const dh = widthPx * (meta.b - meta.t) / (meta.r - meta.l); // the old union height, kept as the canonical height
  const dw = dh * sw / sh;
  const sn = season || seasonKey();
  // the frame's own head top + height, in draw units (see walkCellBox)
  const cell = walkCellBox(key, row, artCol);
  const headTop = feetY - dh + (cell.t - rb.t) * (dh / sh);
  const frameH = (cell.b - cell.t) * (dh / sh);
  // soft ground shadow, always on the ground (never bobs with the sprite)
  drawWalkShadow(g, cx, feetY, dw);
  if (!moving) {
    g.drawImage(im, sx, sy, sw, sh, cx - dw / 2, feetY - dh, dw, dh);
    drawWalkShade(g, key, row, artCol, cx - dw / 2, feetY - dh, dw, dh, 0);
    drawWalkSeason(g, key, dir, cx, headTop, dw, frameH, sn);
    return;
  }
  const bob = WALK_BOB * (0.5 - 0.5 * Math.cos(2 * Math.PI * distPx / STEP_LEN));
  const lean = WALK_LEAN * Math.sin(Math.PI * distPx / STEP_LEN);
  g.save(); g.translate(cx, feetY - bob); g.rotate(lean);
  // D-012: both lunge steps split at the hip — torso as drawn, legs sheared
  // around the hip line (step A one way, step B the other, mirrored),
  // so the stride reads at game scale. The shear is zero on the hip
  // line itself, so the torso seam never opens. The shear follows the
  // STEP (not the frame): it holds steady across a step's two frames,
  // exactly as the D-012 probe measured it, so the planted foot still
  // stays planted; the passing frames ride the same shear.
  const hipH = sh * WALK_HIP, hipDh = dh * WALK_HIP;
  const swing = (Math.floor(distPx / STEP_LEN) % 2 === 0) ? -WALK_SWING : WALK_SWING;
  g.drawImage(im, sx, sy, sw, hipH, -dw / 2, -dh, dw, hipDh); // torso, as drawn
  g.save();
  g.transform(1, 0, swing, 1, -swing * (-dh + hipDh), 0);
  if (col === 3) g.drawImage(im, sx, sy + hipH, sw, sh - hipH, dw / 2, -dh + hipDh, -dw, dh - hipDh); // legs, mirrored
  else g.drawImage(im, sx, sy + hipH, sw, sh - hipH, -dw / 2, -dh + hipDh, dw, dh - hipDh); // legs, as drawn
  g.restore();
  drawWalkShade(g, key, row, artCol, -dw / 2, -dh, dw, dh, hipDh, swing, col === 3);
  // the seasonal touch rides the same bob + lean, so it stays on the body
  // (local head top = the global headTop shifted by the bob)
  drawWalkSeason(g, key, dir, 0, headTop - feetY + bob, dw, frameH, sn);
  g.restore();
}
// The down-facing stand frame of the walk sheet at a given height,
// with the same union trim as drawWalkChar. Select portraits and
// battle sprites draw from THIS, so the character picked is
// pixel-for-pixel the character played (the cast PNGs were an older
// generation of art and no longer match — Constance most of all).
// Returns false when the sheet has not loaded, so callers can fall
// back to the cast portrait.
function drawWalkPortrait(g, key, cx, topY, heightPx, season) {
  const im = walkImg(key);
  if (!im) return false;
  const meta = walkMeta(key, im);
  const sw = meta.r - meta.l, sh = meta.b - meta.t;
  const w = heightPx * sw / sh;
  g.drawImage(im, meta.l, meta.t, sw, sh, cx - w / 2, topY, w, heightPx);
  drawWalkShade(g, key, 0, 0, cx - w / 2, topY, w, heightPx, 0);
  const cell = walkCellBox(key, 0, 0);
  const headTop = topY + (cell.t - meta.t) * (heightPx / sh);
  const frameH = (cell.b - cell.t) * (heightPx / sh);
  drawWalkSeason(g, key, "down", cx, headTop, w, frameH, season || seasonKey(), false);
  return true;
}

// ---------------- procedural tiles ----------------
const TILE_COLORS = {
  // Pass 7 palette: lush GBA greens — deeper, more emerald, more
  // saturated; earth tones stay on paths and farmland instead of
  // tinting the greens olive.
  ".": ["#55cc45", "#2f9e33", "#95ec74"],
  "F": ["#a06838", "#6b4423", "#8be052"],
  "M": ["#68d654", "#3cab3e", "#aef091"],
  "R": ["#6ecf52", "#41a83a", "#a2e184"],
  "C": ["#aeb4ba", "#8f959c", "#ccd2d6"],
  "W": ["#2a7a30", "#17541f", "#4fc455"],
  "S": ["#79b84a", "#579132", "#d8d489"],
  "O": ["#55cc45", "#2f9e33", "#276b27"],
  "~": ["#2b83f0", "#1e5cd4", "#a9d6ff"],
  "=": ["#e2cd9e", "#b89e74", "#f2e2bc"],
  "-": ["#e8c98a", "#c6a15e", "#f6e0aa"],
  "T": ["#8a5f36", "#6b4726", "#a5763f"],
};
// Seasonal grass/meadow palettes (Pass 1 cosmetics). The game calls
// the seasons "summer", "fall", "winter", "spring" (seasonKey()).
// Summer is the current lush emerald, kept exact; the other three
// seasons re-tint grass and meadow only — TILE_COLORS stays the
// summer reference for everything else.
const SEASON_GRASS = {
  summer: { ".": ["#55cc45", "#2f9e33", "#95ec74"], "M": ["#68d654", "#3cab3e", "#aef091"] },
  spring: { ".": ["#7ed957", "#46a848", "#c2f598"], "M": ["#8ce06a", "#57b957", "#d2f7b0"] },
  fall: { ".": ["#cfa844", "#9c7c2e", "#eed68f"], "M": ["#dcbb58", "#ab8c33", "#f4e0a2"] },
  winter: { ".": ["#a9bfa6", "#7e9a80", "#e2ede4"], "M": ["#b3c8ae", "#8aa585", "#e8f1e6"] },
};
// Seasonal water palettes (Pass 2 cosmetics): [base, deep, wave,
// mid-wave]. Summer keeps the TILE_COLORS palette exactly; the other
// seasons re-tint the water but stay blue-family, so it always reads
// as water. Winter is muted and pale, never greyed out entirely.
const SEASON_WATER = {
  summer: { base: "#2b83f0", deep: "#1e5cd4", wave: "#a9d6ff", mid: "#7db8ff" },
  spring: { base: "#3a90f0", deep: "#2470d8", wave: "#bfe2ff", mid: "#8ec6ff" },
  fall: { base: "#2f7fd6", deep: "#1f57b0", wave: "#9cc8f0", mid: "#6fa8e0" },
  winter: { base: "#7fa8c8", deep: "#5d87a8", wave: "#d4e6f2", mid: "#a8c8de" },
};
// Seasonal tree palettes (Pass 3 cosmetics): wood (W) and orchard (O).
// Summer keeps the current palette exactly; the other seasons re-tint
// canopy, floor, trunk and fruit. Winter trees are bare — no canopy
// blobs, branches + snow instead (see the W / O branches below).
// canopyCycle (fall only): the wood's blobs and the orchard's trees
// cycle gold / orange / red, so a fall wood reads as mixed trees.
const SEASON_TREE = {
  summer: {
    floor: "#1f6426", floorDark: "#17541f", floorLight: "#2f9133",
    canopy: ["#123d16", "#1f6426", "#2f9133", "#4cb84a", "#86e06e"],
    orchardCanopy: ["#123d16", "#1f6426", "#2f9133", "#4cb84a", "#86e06e"],
    trunk: "#6f4a26", trunkDark: "#573a1e", barkLight: "#8a6a45",
    shade: "rgba(13,34,10,0.35)", band: "#2a7a30",
    fruit: "#4a3a8e", fruitGlint: "#8a76e8",
    blossom: ["#ffffff", "#f7c8d8", "#f2ead8"],
  },
  spring: {
    floor: "#2a7a30", floorDark: "#1f6426", floorLight: "#4fc455",
    canopy: ["#1a4d1e", "#2a7a30", "#4cb84a", "#7ed957", "#b5ec8a"],
    orchardCanopy: ["#2a6b2a", "#4a9a3a", "#6ecf52", "#a2e184", "#d2f7b0"],
    trunk: "#6f4a26", trunkDark: "#573a1e", barkLight: "#8a6a45",
    shade: "rgba(13,34,10,0.3)", band: "#3a9a44",
    fruit: "#4a3a8e", fruitGlint: "#8a76e8",
    blossom: ["#ffffff", "#f7c8d8", "#f2ead8"],
  },
  fall: {
    floor: "#5c4a22", floorDark: "#4a3a1a", floorLight: "#8a6a2a",
    canopy: ["#5c2a10", "#8a4a1a", "#c97b2f", "#e8a832", "#f4d06a"],
    orchardCanopy: ["#5c2a10", "#8a4a1a", "#c97b2f", "#e8a832", "#f4d06a"],
    canopyCycle: [
      ["#5c2a10", "#8a4a1a", "#c97b2f", "#e8a832", "#f4d06a"],
      ["#4a1e0c", "#7a3416", "#b85a24", "#d97b2f", "#eda65a"],
      ["#3d1408", "#6b2410", "#a83a1e", "#c9542e", "#e87a4a"],
    ],
    trunk: "#6f4a26", trunkDark: "#573a1e", barkLight: "#7a5a3a",
    shade: "rgba(30,20,8,0.35)", band: "#8a6a2a",
    fruit: "#b83a2a", fruitGlint: "#e88a6a",
    blossom: ["#ffffff", "#f7c8d8", "#f2ead8"],
  },
  winter: {
    floor: "#7e9a80", floorDark: "#6a8a6e", floorLight: "#a9bfa6",
    canopy: null, orchardCanopy: null,
    trunk: "#7a6a58", trunkDark: "#5f5245", barkLight: "#9a8a7a",
    shade: "rgba(30,45,40,0.3)", band: "#7e9a80",
    fruit: null, fruitGlint: null,
    blossom: ["#ffffff", "#f7c8d8", "#f2ead8"],
  },
};
// Seasonal farmland palettes (Pass 4 cosmetics): farmland (F) and
// tilled soil (T). Summer keeps the TILE_COLORS palette and the
// current layout exactly; the other seasons re-tint soil, furrows
// and crops. Winter fields are bare — no crops, snow in the furrow
// valleys instead. F fields: base/dark/ridge/light are the soil;
// crop/cropDark/cropLight the row plants; weed the field-edge
// weeds; clod the kicked-up soil lumps. T fields: base/dark/light
// the soil; shoot/shootDark the small plants in the rows.
const SEASON_FARM = {
  summer: {
    F: { base: "#a06838", dark: "#6b4423", ridge: "#b98a52", light: "#8be052", crop: "#6ad84e", cropDark: "#3cab3e", cropLight: "#a5e878", weed: "#3cab3e", clod: "#6b4423" },
    T: { base: "#8a5f36", dark: "#6b4726", light: "#a5763f", clod: "#6b4726", shoot: "#6ad84e", shootDark: "#3cab3e" },
  },
  spring: {
    F: { base: "#7a4e2e", dark: "#57371e", ridge: "#9a6a3e", light: "#c2f598", crop: "#7ed957", cropDark: "#46a848", cropLight: "#c2f598", weed: "#46a848", clod: "#57371e" },
    T: { base: "#7a5230", dark: "#5f3d22", light: "#9a6a3e", clod: "#5f3d22", shoot: "#7ed957", shootDark: "#46a848" },
  },
  fall: {
    F: { base: "#96683a", dark: "#6b4423", ridge: "#c98f4e", light: "#f4d06a", crop: "#d9a832", cropDark: "#b8842e", cropLight: "#f4d06a", weed: "#a8a04e", clod: "#6b4423" },
    T: { base: "#96683a", dark: "#6b4726", light: "#b08a52", clod: "#6b4726", shoot: "#d9a832", shootDark: "#b8842e" },
  },
  winter: {
    F: { base: "#a08a6e", dark: "#7a6a52", ridge: "#c9b896", light: "#eef4f8", crop: "#c9b896", cropDark: "#a89a7e", cropLight: "#eef4f8", weed: "#9ab596", clod: "#7a6a52" },
    T: { base: "#97826a", dark: "#6b5a48", light: "#b8a888", clod: "#6b5a48", shoot: "#c9b896", shootDark: "#a89a7e" },
  },
};
// Seasonal road/path palettes (Pass 5 cosmetics): road (=) and
// guide path (-). Summer keeps the TILE_COLORS palette and the
// current layout exactly; the other seasons re-tint the surface.
// base/dark/light are the surface; rut the wheel grooves; stone the
// small half-buried stones; grass/grassLight the verge creeping in;
// puddle the still rainwater (spring). Winter roads are snow-dusted
// with icy patches, fall roads muddy with leaves, spring roads damp.
const SEASON_ROAD = {
  summer: {
    "=": { base: "#e2cd9e", dark: "#b89e74", light: "#f2e2bc", rut: "#c9a86a", stone: "#d9c49a", grass: "#3cab3e", grassLight: "#8df07a", puddle: "#7db8ff" },
    "-": { base: "#e8c98a", dark: "#c6a15e", light: "#f6e0aa", rut: "#cfa878", stone: "#e0cd9e", grass: "#3cab3e", grassLight: "#8df07a", puddle: "#7db8ff" },
  },
  spring: {
    "=": { base: "#cbb384", dark: "#a88f66", light: "#e0cda0", rut: "#9a7d52", stone: "#c4ac7e", grass: "#46a848", grassLight: "#c2f598", puddle: "#7db8ff" },
    "-": { base: "#d3b57e", dark: "#ad8f5e", light: "#e6d2a2", rut: "#a8895a", stone: "#c9b183", grass: "#46a848", grassLight: "#c2f598", puddle: "#7db8ff" },
  },
  fall: {
    "=": { base: "#d9b878", dark: "#b08a52", light: "#ecd096", rut: "#96703c", stone: "#c9a86a", grass: "#a8a04e", grassLight: "#d9c98a", puddle: "#7db8ff" },
    "-": { base: "#e3c184", dark: "#b8905a", light: "#f2dda6", rut: "#9c7440", stone: "#d0b47e", grass: "#a8a04e", grassLight: "#d9c98a", puddle: "#7db8ff" },
  },
  winter: {
    "=": { base: "#d8cbb2", dark: "#b3a586", light: "#f2ede2", rut: "#9a8a70", stone: "#cfc4ae", grass: "#9ab596", grassLight: "#d8e4d8", puddle: "#a8c8de" },
    "-": { base: "#ddcfb4", dark: "#b8a888", light: "#f4efe4", rut: "#a3937a", stone: "#d4c9b2", grass: "#9ab596", grassLight: "#d8e4d8", puddle: "#a8c8de" },
  },
};
function makeTile(ch, variant, wframe, season) {
  const c = document.createElement("canvas"); c.width = 16; c.height = 16;
  const g = c.getContext("2d");
  // Seasonal ground (Pass 16): the title yard and the select backdrop
  // paint from these 16px tiles, and they were summer-locked — a loaded
  // endgame save's fall/winter/spring never reached them. Grass and
  // meadow now wear the SEASON_GRASS triad; the lone variant-3 tree
  // re-tints too. Summer is pixel-identical: the same triad as
  // TILE_COLORS, the same rng order, the same shapes.
  season = season || seasonKey();
  const tri = (ch === "." || ch === "M") ? (SEASON_GRASS[season] || SEASON_GRASS.summer)[ch] : (TILE_COLORS[ch] || TILE_COLORS["."]);
  const [base, dark, light] = tri;
  g.fillStyle = base; g.fillRect(0, 0, 16, 16);
  const rng = mulberry32(variant * 7919 + ch.charCodeAt(0) * 131 + (wframe || 0) * 17);
  // D-008: no per-pixel speckle. The old painter baked 5 dark 2x1 dashes
  // + 4 light 1x1 flecks into EVERY tile; the light flecks (#95ec74 on
  // grass) read as white static across the whole menu yard and the
  // select backdrop. The overworld's 96px atlas lost its speckle in
  // pass 7 but this 16px painter — used only for the title, select and
  // cutscene-yard backdrops — never did. Bold shapes instead, in the
  // pass-7 spirit: one soft dark patch and one soft light patch per
  // tile, seeded per variant.
  g.fillStyle = dark;
  g.fillRect((rng() * 10) | 0, (rng() * 11) | 0, 5, 3);
  g.fillStyle = light;
  g.fillRect((rng() * 10) | 0, (rng() * 11) | 0, 4, 2);
  if (ch === "F") { // crop rows
    g.fillStyle = dark; for (let y = 2; y < 16; y += 4) g.fillRect(0, y, 16, 1);
    g.fillStyle = light; for (let x = 1; x < 16; x += 4) { g.fillRect(x, 4, 1, 2); g.fillRect(x, 12, 1, 2); }
  } else if (ch === "~") { // water shimmer
    g.fillStyle = light;
    const off = (wframe || 0) * 3;
    g.fillRect((2 + off) % 14, 3, 5, 1); g.fillRect((8 + off) % 13, 9, 4, 1); g.fillRect((3 + off) % 14, 13, 5, 1);
  } else if (ch === "W" && variant === 3) { // a tree
    if (season === "winter") { // bare limbs + snow, no canopy
      g.fillStyle = "#6f4a26"; g.fillRect(7, 8, 2, 7);
      g.strokeStyle = "#6f4a26"; g.lineWidth = 1;
      g.beginPath(); g.moveTo(8, 9); g.lineTo(4, 4); g.moveTo(8, 9); g.lineTo(12, 4); g.moveTo(8, 11); g.lineTo(5, 8); g.stroke();
      g.fillStyle = "#e8f1e6"; g.fillRect(4, 3, 2, 1); g.fillRect(11, 3, 2, 1);
    } else {
      g.fillStyle = "#6f4a26"; g.fillRect(7, 10, 2, 4);
      g.fillStyle = season === "fall" ? "#c98a2a" : (season === "spring" ? "#57b957" : dark);
      g.beginPath(); g.arc(8, 7, 6, 0, 7); g.fill();
      g.fillStyle = season === "fall" ? "#eed68f" : (season === "spring" ? "#d2f7b0" : light);
      g.beginPath(); g.arc(6, 5, 3, 0, 7); g.fill();
      if (season === "spring") { g.fillStyle = "#f2c0d0"; g.fillRect(4, 4, 1, 1); g.fillRect(11, 6, 1, 1); g.fillRect(7, 3, 1, 1); }
    }
  } else if (ch === "O") { // orchard tree dots
    g.fillStyle = dark; g.beginPath(); g.arc(4, 4, 3, 0, 7); g.arc(12, 12, 3, 0, 7); g.fill();
  } else if (ch === "=") {
    g.fillStyle = dark; g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1);
  } else if (ch === "T") { // tilled soil
    g.fillStyle = dark; for (let y = 1; y < 16; y += 3) g.fillRect(0, y, 16, 1);
  } else if (ch === "M" && variant === 1) { // meadow flowers
    if (season === "winter") { /* dormant: no flowers */ }
    else if (season === "fall") { // asters: blue-violet + gold
      g.fillStyle = "#8a7ad8"; g.fillRect(3, 5, 1, 1); g.fillRect(11, 9, 1, 1);
      g.fillStyle = "#e8a020"; g.fillRect(7, 12, 1, 1); g.fillRect(13, 3, 1, 1);
    } else { // summer + spring: daisies + buttercups, as before — D-015:
      // the daisy white was #f2ead8, near-white at 2x scale, and read
      // as white static on the title lawn (12 true-white px on the
      // lower lawn alone, plus the drifting petals). The petals are
      // now a soft sage that still reads as a flower beside the
      // yellow buttercups, without popping white on the grass.
      g.fillStyle = "#e2e8c2"; g.fillRect(3, 5, 1, 1); g.fillRect(11, 9, 1, 1);
      g.fillStyle = "#e8c832"; g.fillRect(7, 12, 1, 1); g.fillRect(13, 3, 1, 1);
    }
  }
  return c;
}
const TILE_CACHE = {};
function tileCanvas(ch, x, y, wframe) {
  const variant = hash2(x, y) % 4;
  // Pass 16: the season rides in the key for the seasonal chars, so a
  // loaded endgame save re-bakes the title/select yard in its season;
  // other chars share one cache entry across seasons, as before.
  const skey = (ch === "." || ch === "M" || ch === "W") ? seasonKey() : "";
  const key = ch + "|" + variant + "|" + (ch === "~" ? wframe : 0) + (skey ? "|" + skey : "");
  if (!TILE_CACHE[key]) TILE_CACHE[key] = makeTile(ch, variant, ch === "~" ? wframe : 0, skey || undefined);
  return TILE_CACHE[key];
}

// ---------------- detailed overworld tile atlas ----------------
// The overworld renders from this atlas: tiles are authored in a
// 96-unit space (144 for the tree tiles), baked at 192 device px
// (288 for the tree tiles) since the Dec 4, 2026 terrain resolution
// upgrade, and drawn into 48-unit destinations — 48x72 for the tree
// tiles — a 4x supersample in the spirit of assets/tileset.png. The
// 16px tiles above remain in use for the title and select backdrops
// only.
// mask bits: 1=N, 2=E, 4=S, 8=W. For water it marks land neighbours
// (shorelines); for residential it marks road neighbours (driveways).
// feat: deterministic per-tile feature (scatter prop / house / block).
function neighborMask(x, y, pred) {
  let m = 0;
  if (pred(tileAt(x, y - 1))) m |= 1;
  if (pred(tileAt(x + 1, y))) m |= 2;
  if (pred(tileAt(x, y + 1))) m |= 4;
  if (pred(tileAt(x - 1, y))) m |= 8;
  return m;
}
const TILE32_CACHE = {};
// Terrain resolution upgrade (Dec 4, 2026): a 192px bake costs 4x
// the canvas memory of the old 96px one (~147KB per ground tile,
// ~221KB per tree tile), and the key space is huge — a hypothetical
// whole-world bake measures ~73k distinct entries in the first 420
// of 467 rows (~2.6GB at the old 96px, ~10GB at 192px). Real play
// only bakes visited screens, but the cache is now hard-bounded:
// past the cap the least-recently-used entries are evicted, and
// since baking is deterministic an evicted tile simply re-bakes on
// revisit. Worst case ≈ 1200 x ~160KB ≈ 190MB; a normal screen's
// working set is a few hundred entries.
const TILE32_CACHE_CAP = 1200;
// Map cleanup: composite an isolated single tile — the surrounding
// terrain underneath, the tile's own art in a soft centre blob, so a
// lone pond / lawn / slab reads as a feature in the field instead of
// a hard square. The blob edge is a radial fade, not a hard circle.
function isoTile(baseImg, motifImg, variant) {
  // Resolution follows the source tiles (192 device px since the
  // Dec 4, 2026 terrain upgrade); the blob radii scale with it.
  const TS = baseImg.width;
  const K = TS / 96;
  const c = document.createElement("canvas"); c.width = TS; c.height = TS;
  const g = c.getContext("2d");
  g.drawImage(baseImg, 0, 0);
  const blob = document.createElement("canvas"); blob.width = TS; blob.height = TS;
  const bg = blob.getContext("2d");
  bg.drawImage(motifImg, 0, 0);
  const mg = document.createElement("canvas"); mg.width = TS; mg.height = TS;
  const mctx = mg.getContext("2d");
  const rOut = (30 + (variant % 2) * 5) * K;
  const grad = mctx.createRadialGradient(TS / 2, TS / 2, 8 * K, TS / 2, TS / 2, rOut);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.62, "rgba(255,255,255,1)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  mctx.fillStyle = grad; mctx.fillRect(0, 0, TS, TS);
  bg.globalCompositeOperation = "destination-in";
  bg.drawImage(mg, 0, 0);
  g.drawImage(blob, 0, 0);
  return c;
}
function tileCanvas32(ch, x, y, wframe) {
  const variant = hash2(x, y) % 4;
  let mask = 0, feat = 0;
  if (ch === "~") mask = neighborMask(x, y, c => c !== "~");
  else if (ch === "=" || ch === "-") mask = neighborMask(x, y, c => c !== ch); // edge lines vs other terrain
  else if (ch === "R") {
    mask = neighborMask(x, y, c => c === "=");
    // no baked-in mini-houses: real houses are world props now (placeWorldHouses)
  } else if (ch === "C") {
    feat = hash2(x + 7, y + 23) % 4 === 0 ? 1 : 0;
  } else if (ch === "." || ch === "M") {
    const r = hash2(x * 7 + 3, y * 13 + 5) % 24;
    feat = r === 0 ? 1 : (r === 1 ? 2 : (r === 2 ? 3 : 0));
  }
  // Tile upgrade (Dec 4, 2026): grass and meadow tiles come in
  // several KINDS (plain / tufted / flower-flecked / tall / mown for
  // grass; classic / flower / tall / clover for meadow), picked by a
  // dedicated hash so the kind is stable per tile and independent of
  // the variant and the scatter feature. Water tiles carry their
  // region kind + flow axis from the load-time classification.
  let gkind = 0;
  if (ch === ".") gkind = hash2(x * 13 + 101, y * 29 + 57) % 5;
  else if (ch === "M") gkind = hash2(x * 17 + 41, y * 11 + 83) % 4;
  const wkind = ch === "~" ? waterKindAt(x, y) : 0;
  const wflow = ch === "~" ? waterFlowAt(x, y) : 0;
  // Grass and meadow join water in animating on wframe (a gentle
  // sway — see the sway layer in makeTile32), so their frame rides
  // in the cache key too; the base art itself is frame-stable.
  const aframe = (ch === "~" || ch === "." || ch === "M") ? wframe : 0;
  const cleared = (ch === "W" || ch === "O") && isCleared(x, y);
  // Soft terrain edges (tile blending): the 8 neighbours' chars, so
  // each tile can paint a wavy band of the neighbour's colour where
  // the terrain changes instead of meeting at a hard square edge.
  // Out of bounds counts as same-terrain (no band at the world edge).
  const nbCh = (nx, ny) => (nx < 0 || ny < 0 || nx >= G.cols || ny >= G.rows) ? ch : tileAt(nx, ny);
  const nb = [nbCh(x, y - 1), nbCh(x + 1, y), nbCh(x, y + 1), nbCh(x - 1, y),
              nbCh(x + 1, y - 1), nbCh(x + 1, y + 1), nbCh(x - 1, y + 1), nbCh(x - 1, y - 1)].join("");
  // Map cleanup: isolated singles and broken road runs (data pass in
  // world.json did the bulk; these two atlas rules calm what data
  // alone cannot flip without breaking roads or placed content).
  // iso: all four orthogonal neighbours are one other ground terrain
  // (a lone pond in grass, a lone lawn in farmland, ...). The tile
  // paints mostly as that terrain with its own art in a soft centre
  // blob, so singles stop reading as hard squares. Lone trees are
  // pretty on purpose and roads are linear features: never blended.
  const GROUND = ".MFSRC";
  const n0 = nb.charAt(0), e0 = nb.charAt(1), s0 = nb.charAt(2), w0 = nb.charAt(3);
  let iso = "";
  if (GROUND.includes(ch) || ch === "~") {
    // Most common land char among the four orthogonal neighbours;
    // three or four of a kind means this tile is a single of its own
    // terrain inside a field of that terrain.
    let best = "", bestN = 0;
    for (const c of [n0, e0, s0, w0]) {
      if (!GROUND.includes(c) || c === ch) continue;
      let n = 0;
      for (const d of [n0, e0, s0, w0]) if (d === c) n++;
      if (n > bestN) { bestN = n; best = c; }
    }
    if (bestN >= 3) iso = best;
  }
  // bridge: a ground tile with road/path on opposite sides in a
  // straight run — paints a strip of that road across it, so a road
  // broken by one grass tile reads as continuous instead of a
  // staircase of dashes. Mixed flanks read as the guide path.
  let bridge = "";
  if (!iso && GROUND.includes(ch)) {
    const roadCh = (a, b) => (a === b ? a : "-");
    if ((n0 === "=" || n0 === "-") && (s0 === "=" || s0 === "-")) bridge = "v" + roadCh(n0, s0);
    else if ((e0 === "=" || e0 === "-") && (w0 === "=" || w0 === "-")) bridge = "h" + roadCh(e0, w0);
  }
  // corner: a ground tile at the inside of a road bend — road on two
  // adjacent sides and on the diagonal between them. Paints a rounded
  // road strip across the corner, so staircases read as curves
  // instead of square steps. First qualifying corner only.
  let bend = "";
  if (!iso && !bridge) {
    const road = (c) => c === "=" || c === "-";
    const ne = nb.charAt(4), se = nb.charAt(5), sw = nb.charAt(6), nw = nb.charAt(7);
    const cch = (a, b) => (a === b ? a : "-");
    if (road(n0) && road(e0) && road(ne)) bend = "NE" + cch(n0, e0);
    else if (road(e0) && road(s0) && road(se)) bend = "SE" + cch(e0, s0);
    else if (road(s0) && road(w0) && road(sw)) bend = "SW" + cch(s0, w0);
    else if (road(w0) && road(n0) && road(nw)) bend = "NW" + cch(w0, n0);
  }
  const ekey = ch === "~" ? "" : nb; // water keeps its own shore art; its key already carries the land mask
  // Grass, meadow, water, trees, farmland and roads/paths are
  // seasonal (Pass 1, Pass 2, Pass 3, Pass 4, Pass 5); commercial
  // joins them in Pass 20 for its lone variant-3 tree. The season
  // rides in the cache key so a season change re-bakes those tiles;
  // other tiles are season-blind and share one cache entry across
  // seasons.
  const skey = (ch === "." || ch === "M" || ch === "~" || ch === "W" || ch === "O" || ch === "F" || ch === "T" || ch === "=" || ch === "-" || ch === "C") ? seasonKey() : "";
  const key = ch + "|" + variant + "|" + aframe + "|" + mask + "|" + feat + (cleared ? "|F" : "") + "|" + ekey + (skey ? "|" + skey : "") + (iso ? "|I" + iso + "|" + seasonKey() : "") + (bridge ? "|B" + bridge : "") + (bend ? "|C" + bend : "") + ((ch === "." || ch === "M") ? "|K" + gkind : "") + (ch === "~" ? "|W" + wkind + "." + wflow : "");
  if (!TILE32_CACHE[key]) {
    if (iso) {
      // Surrounding terrain underneath, this tile's own art in a
      // soft centre blob. The recursive call is a plain tile of the
      // surrounding terrain: at least three of its four neighbours
      // are its own char, so its iso needs a 3-of-4 majority of a
      // DIFFERENT terrain (impossible — only one neighbour differs),
      // and it has no opposite-side roads for a bridge and no two
      // adjacent road sides for a corner — this terminates.
      const baseImg = tileCanvas32(iso, x, y, wframe);
      const motifImg = makeTile32(ch, variant, aframe, mask, feat, cleared, nb, skey, "", "", gkind, wkind, wflow);
      TILE32_CACHE[key] = isoTile(baseImg, motifImg, variant);
    } else {
      TILE32_CACHE[key] = makeTile32(ch, variant, aframe, mask, feat, cleared, nb, skey, bridge, bend, gkind, wkind, wflow);
    }
    // Bound the atlas: evict least-recently-used entries past the
    // cap (object key order is insertion order; hits re-insert
    // below, so the front of the key list is always the coldest).
    const tkeys = Object.keys(TILE32_CACHE);
    for (let i = 0, n = tkeys.length - TILE32_CACHE_CAP; i < n; i++) delete TILE32_CACHE[tkeys[i]];
  } else {
    // Cache hit: re-insert to move the key to the newest end.
    const hitImg = TILE32_CACHE[key];
    delete TILE32_CACHE[key];
    TILE32_CACHE[key] = hitImg;
  }
  return TILE32_CACHE[key];
}
function makeTile32(ch, variant, wframe, mask, feat, cleared, nb, season, bridge, bend, gkind, wkind, wflow) {
  // Authored in a 96-unit space (144 for the tree tiles) and drawn
  // into 48-unit destinations. Pass 7: painted in bold shapes (soft
  // patches, tuft clusters, canopy masses) with a lush, saturated
  // palette — no per-pixel speckle.
  // Terrain resolution upgrade (Dec 4, 2026): the bake rasterises at
  // RESK x the authored space — 192 device px per tile, 4x the 48px
  // display size and exactly the largest backing-store size a tile
  // can reach on screen (96 CSS px x RES 2), so terrain is never
  // upscaled. A context scale keeps every authored coordinate
  // unchanged while shapes, gradients and strokes land finer; the
  // fine-detail layer just before the edge bands spends the extra
  // pixels on sub-unit detail. Palettes and layout are untouched —
  // this is resolution, not a restyle.
  const TS = 96;
  const RESK = 2; // authored units -> device px (96 -> 192)
  const c = document.createElement("canvas"); c.width = TS * RESK;
  c.height = ((ch === "W" || ch === "O") && !cleared) ? TS * 1.5 * RESK : TS * RESK; // tree canopy overhangs the tile above; clearings are flat floor
  const g = c.getContext("2d");
  g.scale(RESK, RESK);
  const P = TILE_COLORS[ch] || TILE_COLORS["."];
  // Seasonal grass/meadow (Pass 1): summer keeps the TILE_COLORS
  // palette exactly; the other seasons swap in their own triad.
  const SP = (ch === "." || ch === "M") ? (SEASON_GRASS[season] || SEASON_GRASS.summer)[ch] : null;
  // Seasonal water (Pass 2): summer keeps the TILE_COLORS palette exactly.
  const SW = (ch === "~") ? (SEASON_WATER[season] || SEASON_WATER.summer) : null;
  // Seasonal trees (Pass 3): summer keeps the palette exactly.
  const ST = (ch === "W" || ch === "O") ? (SEASON_TREE[season] || SEASON_TREE.summer) : null;
  const SG = SEASON_GRASS[season] || SEASON_GRASS.summer; // orchard floors wear seasonal grass
  // Seasonal farmland (Pass 4): summer keeps the palette exactly.
  const SF = (ch === "F" || ch === "T") ? (SEASON_FARM[season] || SEASON_FARM.summer) : null;
  const S3 = SF ? SF[ch] : null;
  // Seasonal roads/paths (Pass 5): summer keeps the palette exactly.
  const SR = (ch === "=" || ch === "-") ? (SEASON_ROAD[season] || SEASON_ROAD.summer) : null;
  const S5 = SR ? SR[ch] : null;
  const base = SP ? SP[0] : (S3 ? S3.base : (S5 ? S5.base : P[0])), dark = SP ? SP[1] : (S3 ? S3.dark : (S5 ? S5.dark : P[1])), light = SP ? SP[2] : (S3 ? S3.light : (S5 ? S5.light : P[2]));
  // Tile upgrade: for grass/meadow the seed ignores wframe, so the
  // base art is identical across animation frames (exactly the art
  // the old single-frame tiles had) and only the dedicated sway
  // layer moves. Water keeps its wframe-seeded shimmer, as before.
  const rng = mulberry32(variant * 7919 + ch.charCodeAt(0) * 131 + ((ch === "." || ch === "M") ? 0 : (wframe || 0)) * 17 + mask * 41 + feat * 97);
  // ---- soft terrain edges: shared setup ----
  // nb holds the 8 neighbours' chars (N,E,S,W,NE,SE,SW,NW). The band
  // helper paints a wavy band of a given colour along one side of the
  // tile; the corner helper rounds a corner with a disc. Both use a
  // separate rng stream so the existing art (driven by rng) is
  // pixel-identical to before. Tree tiles paint bands on the ground
  // half only (y0 = 48) and skip the north band — the canopy overhang
  // already softens that edge, and a band there would cut a slit
  // through the canopy.
  const hasNb = typeof nb === "string" && nb.length === 8;
  const nbSafe = hasNb ? nb : ch.repeat(8);
  const treeTile = ((ch === "W" || ch === "O") && !cleared);
  const y0 = treeTile ? 48 : 0;
  let nbHash = 0;
  for (let i = 0; i < nbSafe.length; i++) nbHash = (Math.imul(nbHash, 31) + nbSafe.charCodeAt(i)) | 0;
  const erng = mulberry32((variant * 7919 + ch.charCodeAt(0) * 131 + nbHash) >>> 0);
  const depth = 13; // px at the 96px scale (~6.5 world units)
  // Neighbour bands wear the neighbour's seasonal colour for grass
  // and meadow (and for water, Pass 2; trees, Pass 3; farmland,
  // Pass 4; roads/paths, Pass 5), so a winter lawn doesn't bleed
  // summer green into a path's edge (and vice versa).
  const ncol = (cc) => {
    if ((cc === "." || cc === "M") && SEASON_GRASS[season]) return SEASON_GRASS[season][cc][0];
    if (cc === "~" && SEASON_WATER[season]) return SEASON_WATER[season].base;
    if (cc === "W" && SEASON_TREE[season]) return SEASON_TREE[season].band;
    if (cc === "O" && SEASON_GRASS[season]) return SEASON_GRASS[season]["."][0]; // orchard floor is grass
    if ((cc === "F" || cc === "T") && SEASON_FARM[season]) return SEASON_FARM[season][cc].base;
    if ((cc === "=" || cc === "-") && SEASON_ROAD[season]) return SEASON_ROAD[season][cc].base;
    return (TILE_COLORS[cc] || TILE_COLORS["."])[0];
  };
  const wave = () => depth * (0.55 + erng() * 0.9);
  const bandPath = (side) => { // the wavy band's outline, as a path (not filled)
    g.beginPath();
    if (side === 1) {
      g.moveTo(0, y0); g.lineTo(TS, y0);
      for (let x = TS; x > 0; x -= 12) g.lineTo(Math.max(0, x - 12), y0 + wave());
    } else if (side === 4) {
      g.moveTo(0, y0 + TS); g.lineTo(TS, y0 + TS);
      for (let x = TS; x > 0; x -= 12) g.lineTo(Math.max(0, x - 12), y0 + TS - wave());
    } else if (side === 2) {
      g.moveTo(TS, y0); g.lineTo(TS, y0 + TS);
      for (let y = y0 + TS; y > y0; y -= 12) g.lineTo(TS - wave(), Math.max(y0, y - 12));
    } else {
      g.moveTo(0, y0); g.lineTo(0, y0 + TS);
      for (let y = y0 + TS; y > y0; y -= 12) g.lineTo(wave(), Math.max(y0, y - 12));
    }
    g.closePath();
  };
  const band = (side, col) => { // side: 1=N, 2=E, 4=S, 8=W
    g.fillStyle = col;
    bandPath(side);
    g.fill();
  };
  const corner = (cx, cy, diag) => {
    g.fillStyle = diag !== ch ? ncol(diag) : base;
    g.beginPath(); g.arc(cx, cy, depth * 0.9, 0, 7); g.fill();
  };
  function R(x, y, w, h, col) { g.fillStyle = col; g.fillRect(x, y, w, h); }
  // Pass 7 art direction: BOLD SHAPES, no speckle. The old per-pixel
  // grain/pebble/leaf-speckle helpers are gone — at full resolution
  // they read as noise ("grainy", "dry"). Ground variation comes from
  // large soft patches, distinct tuft clusters, and flower shapes.
  function blade(x, yBase, len, colDark, colLight) { // one tapered grass blade
    R(x, yBase - len, 3, len, colDark);
    R(x + 1, yBase - len - 3, 1, 4, colLight);
  }
  function tuft(x, yBase, h, cols) { // a little cluster of blades
    const n = 3 + ((rng() * 3) | 0);
    for (let i = 0; i < n; i++)
      blade(x + ((rng() * 9) | 0) - 4, yBase, h * (0.7 + rng() * 0.5), cols[(rng() * cols.length) | 0], light);
  }
  function flower(x, y, petal) {
    R(x - 3, y, 3, 3, petal); R(x + 2, y, 3, 3, petal); R(x, y - 3, 3, 3, petal); R(x, y + 2, 3, 3, petal);
    R(x, y, 2, 2, "#fff6c9");
  }
  function flowers(n, cols, y0, y1) {
    for (let i = 0; i < n; i++)
      flower(5 + rng() * (TS - 10), (y0 || 5) + rng() * ((y1 || TS - 5) - (y0 || 5)), cols[(rng() * cols.length) | 0]);
  }
  // ---- Pass 9 wildflower species / ferns / mushrooms (meadow scatter) ----
  // Distinct species, not generic dots — a daisy (white petals, yellow
  // centre), a buttercup (yellow petals, orange centre), a violet
  // (purple petals, pale centre), an aster (blue-violet petals, gold
  // centre — the fall flower). All bold shapes at atlas scale.
  function daisy(x, y) { // white petals, yellow centre
    R(x - 3, y, 3, 3, "#f6f0fa"); R(x + 2, y, 3, 3, "#f6f0fa"); R(x, y - 3, 3, 3, "#f6f0fa"); R(x, y + 2, 3, 3, "#f6f0fa");
    R(x, y, 2, 2, "#e8c832");
  }
  function buttercup(x, y) { // yellow petals, orange centre
    R(x - 3, y, 3, 3, "#e8c832"); R(x + 2, y, 3, 3, "#e8c832"); R(x, y - 3, 3, 3, "#e8c832"); R(x, y + 2, 3, 3, "#e8c832");
    R(x, y, 2, 2, "#d97b2f");
  }
  function violet(x, y) { // purple petals, pale centre
    R(x - 3, y, 3, 3, "#8a5ac9"); R(x + 2, y, 3, 3, "#8a5ac9"); R(x, y - 3, 3, 3, "#8a5ac9"); R(x, y + 2, 3, 3, "#8a5ac9");
    R(x, y, 2, 2, "#f2ead8");
  }
  function aster(x, y) { // blue-violet petals, gold centre — the fall flower
    R(x - 3, y, 3, 3, "#6a68c9"); R(x + 2, y, 3, 3, "#6a68c9"); R(x, y - 3, 3, 3, "#6a68c9"); R(x, y + 2, 3, 3, "#6a68c9");
    R(x, y, 2, 2, "#e8c832");
  }
  // A fern: one leaning stem with arched leaflet pairs, ~20px tall.
  // The lean is baked in (atlas tiles are pre-rendered), so ferns
  // read as wind-bent even without motion.
  function fern(x, yBase, h, col, colLight) {
    g.strokeStyle = col; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x, yBase); g.quadraticCurveTo(x + 3, yBase - h * 0.6, x + 7, yBase - h); g.stroke();
    for (let i = 0; i < 4; i++) { // leaflets droop outward-down, like a frond
      const fy = yBase - 4 - i * (h - 6) / 4, fl = 10 - i * 1.5;
      g.beginPath(); g.moveTo(x + 1 + i, fy); g.lineTo(x + 1 + i - fl, fy + 3); g.stroke();
      g.beginPath(); g.moveTo(x + 2 + i, fy); g.lineTo(x + 2 + i + fl * 0.8, fy + 2); g.stroke();
    }
    g.fillStyle = colLight; g.fillRect(x + 6, yBase - h - 1, 2, 2);
  }
  // A mushroom cluster: two caps on short stems, red-brown with pale dots.
  function mushrooms(x, yBase) {
    g.fillStyle = "#f2ead8"; g.fillRect(x, yBase - 5, 2, 5); g.fillRect(x + 7, yBase - 4, 2, 4); // stems
    g.fillStyle = "#b85a2e"; g.beginPath(); g.arc(x + 1, yBase - 5, 4, Math.PI, 0); g.fill(); // big cap
    g.fillStyle = "#a84a26"; g.beginPath(); g.arc(x + 8, yBase - 4, 3, Math.PI, 0); g.fill(); // small cap
    g.fillStyle = "#f2ead8"; g.fillRect(x - 1, yBase - 8, 1, 1); g.fillRect(x + 7, yBase - 6, 1, 1); // cap dots
  }
  // ---- Pass 1 ground detail (grass / meadow only) ----
  // Fine blade texture: low-contrast single blades scattered over
  // the lawn — lush at game zoom, never noisy enough to fight the
  // characters standing on it.
  function blades(n, cols) {
    for (let i = 0; i < n; i++)
      blade(rng() * TS, 6 + rng() * (TS - 6), 4 + rng() * 5, cols[(rng() * cols.length) | 0], light);
  }
  function clover(n) { // low three-leaf clover clusters
    for (let i = 0; i < n; i++) {
      const x = 8 + rng() * (TS - 16), y = 10 + rng() * (TS - 20);
      g.fillStyle = dark;
      for (const [dx, dy] of [[-3, 0], [3, 0], [0, -3]]) { g.beginPath(); g.arc(x + dx, y + dy, 3, 0, 7); g.fill(); }
      g.fillStyle = light; g.fillRect(x - 1, y - 1, 2, 2);
    }
  }
  function blossomFleck(n) { // pale petals drifted onto spring grass
    for (let i = 0; i < n; i++) {
      g.fillStyle = ["#ffffff", "#f7c8d8", "#f2ead8"][(rng() * 3) | 0];
      g.fillRect(rng() * TS, rng() * TS, 2, 2);
    }
  }
  function leafFleck(n) { // fallen leaves on autumn grass
    for (let i = 0; i < n; i++) {
      g.fillStyle = ["#d97b2f", "#b84a2a", "#e8a832"][(rng() * 3) | 0];
      g.fillRect(rng() * TS, rng() * TS, 3, 2);
    }
  }
  function snowDust() { // frost: pale drifts + a dusting of snow flecks
    softPatch("#eef4f8", 0.35, 2, 0, TS);
    for (let i = 0; i < 14; i++) { g.fillStyle = i % 3 ? "#ffffff" : "#e8f0f4"; g.fillRect(rng() * TS, rng() * TS, 2, 2); }
  }
  // ---- Pass 2 water life (water `~` only) ----
  // Reeds and cattails at the bank: a small tuft of stems rooted in
  // the shallows just inside the shore, with a brown cattail head or
  // two. side: 1=N, 2=E, 4=S, 8=W (the mask bits facing land).
  function bankReeds(side, stemCol, headCol) {
    const n = 1 + ((rng() * 2) | 0); // 1-2 clusters along the bank
    for (let cI = 0; cI < n; cI++) {
      const along = 18 + rng() * 60, inset = 20 + rng() * 6;
      let bx, by;
      if (side === 1) { bx = along; by = inset; }
      else if (side === 4) { bx = along; by = TS - inset; }
      else if (side === 8) { bx = inset; by = along; }
      else { bx = TS - inset; by = along; }
      for (let sI = 0; sI < 3; sI++) {
        const sx = bx + sI * 5 - 5, len = 12 + rng() * 6;
        R(sx, by - len, 2, len, stemCol);
        if (sI !== 1) R(sx - 1, by - len - 3, 4, 7, headCol); // cattail head
      }
    }
  }
  function lilyPad(x, y, r, padCol, bloom) { // green disc with a notch, optional flower
    g.fillStyle = padCol;
    g.beginPath(); g.arc(x, y, r, 0.3, Math.PI * 2 - 0.3); g.lineTo(x, y); g.fill();
    g.fillStyle = "rgba(0,0,0,0.15)"; // shaded wedge for depth
    g.beginPath(); g.arc(x, y, r, Math.PI * 0.7, Math.PI * 1.3); g.lineTo(x, y); g.fill();
    if (bloom) flower(x, y - 2, bloom);
  }
  function rainRipple(x, y) { // two concentric rain rings on the surface
    g.strokeStyle = "rgba(255,255,255,0.6)"; g.lineWidth = 2;
    g.beginPath(); g.ellipse(x, y, 8, 5, 0, 0, 7); g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.35)";
    g.beginPath(); g.ellipse(x, y, 12, 7, 0, 0, 7); g.stroke();
  }
  function driftLeaf(x, y, col) { // one small leaf drifting on the surface
    g.save(); g.translate(x, y); g.rotate(rng() * Math.PI);
    g.fillStyle = col; g.beginPath(); g.ellipse(0, 0, 5, 3, 0, 0, 7); g.fill();
    g.fillStyle = "rgba(0,0,0,0.2)"; g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
  function canopyBlob(cx, cy, r, pal) { // layered leaf cluster with a dark outline base
    g.fillStyle = pal[0]; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.fillStyle = pal[1]; g.beginPath(); g.arc(cx, cy, r - 3, 0, 7); g.fill();
    g.fillStyle = pal[2]; g.beginPath(); g.arc(cx, cy, Math.max(3, r - 7), 0, 7); g.fill();
    g.fillStyle = pal[3]; g.beginPath(); g.arc(cx - r * 0.28, cy - r * 0.3, Math.max(2, r * 0.48), 0, 7); g.fill();
    g.fillStyle = pal[4]; g.beginPath(); g.arc(cx - r * 0.38, cy - r * 0.42, Math.max(2, r * 0.2), 0, 7); g.fill();
  }
  // ---- Pass 3 tree detail (wood `W` / orchard `O` only) ----
  // All of these draw at fixed offsets with no rng, so they layer
  // over the existing art without shifting its random values.
  function bark(x, y, w, h, darkCol, lightCol) { // vertical bark streaks on a trunk rect
    R(x + 1, y + 2, 2, h - 4, darkCol);
    R(x + w - 3, y + 4, 1, h - 8, darkCol);
    R(x + w - 2, y + 2, 1, h - 6, lightCol);
  }
  function canopyDepth(cx, cy, r, pal) { // under-shadow + top light on a canopy mass
    g.fillStyle = "rgba(10,26,8,0.28)";
    g.beginPath(); g.ellipse(cx, cy + r * 0.55, r * 0.7, r * 0.35, 0, 0, 7); g.fill();
    g.fillStyle = pal[4]; g.globalAlpha = 0.55;
    g.beginPath(); g.arc(cx - r * 0.3, cy - r * 0.35, r * 0.32, 0, 7); g.fill();
    g.globalAlpha = 1;
  }
  function dapple(y0, y1, col) { // light drifting through the canopy onto the floor
    g.fillStyle = col; g.globalAlpha = 0.16;
    g.beginPath(); g.ellipse(24, y0 + (y1 - y0) * 0.45, 16, 7, 0, 0, 7); g.fill();
    g.beginPath(); g.ellipse(72, y0 + (y1 - y0) * 0.7, 14, 6, 0, 0, 7); g.fill();
    g.globalAlpha = 1;
  }
  function snowGround(y0, y1, n) { // snow drifts + flecks on the ground half only
    softPatch("#eef4f8", 0.3, 2, y0, y1);
    for (let i = 0; i < n; i++) { g.fillStyle = i % 3 ? "#ffffff" : "#e8f0f4"; g.fillRect(rng() * TS, y0 + rng() * (y1 - y0), 2, 2); }
  }
  function bareTree(cx, baseY, spread, height, trunkCol, snowCol) {
    // A bare winter tree: limbs fan up from the trunk top, snow resting on them.
    const limbs = [[-0.9, -0.62], [-0.55, -0.9], [0, -1], [0.55, -0.88], [0.9, -0.6], [-0.7, -0.42], [0.7, -0.4]];
    g.strokeStyle = trunkCol; g.lineCap = "round";
    for (const [fx, fy] of limbs) {
      const ex = cx + fx * spread, ey = baseY + fy * height;
      g.lineWidth = 4;
      g.beginPath(); g.moveTo(cx, baseY);
      g.quadraticCurveTo(cx + fx * spread * 0.4, baseY + fy * height * 0.55, ex, ey);
      g.stroke();
      g.lineWidth = 2; // twig off the limb's far end
      g.beginPath(); g.moveTo(cx + fx * spread * 0.7, baseY + fy * height * 0.7);
      g.lineTo(ex + (fx >= 0 ? 6 : -6), ey - 8);
      g.stroke();
      g.fillStyle = snowCol; // snow resting on the limb
      g.beginPath(); g.ellipse(cx + fx * spread * 0.7, baseY + fy * height * 0.7 - 2, 7, 2.5, 0, 0, 7); g.fill();
    }
  }
  // ---- Pass 5 road life (road `=` / path `-` only) ----
  // Wheel ruts follow the road's direction: the mask marks neighbours
  // that are NOT the same road char, so a road continuing N/S has no
  // N/S mask bits. Two darker grooves, one per wheel, with a slight
  // wander; a junction gets a faint cross. All of these are appended
  // after the existing art, so summer keeps its rng order.
  function wheelRuts(dir, col, alpha) {
    g.strokeStyle = col; g.globalAlpha = alpha; g.lineWidth = 5; g.lineCap = "round";
    const groove = (x0, y0, dx, dy) => {
      g.beginPath(); g.moveTo(x0, y0);
      for (let i = 1; i <= 8; i++) g.lineTo(x0 + dx * i + (rng() * 6 - 3), y0 + dy * i + (rng() * 6 - 3));
      g.stroke();
    };
    if (dir === "v" || dir === "x") { groove(30, 0, 0, 12); groove(66, 0, 0, 12); }
    if (dir === "h" || dir === "x") { groove(0, 30, 12, 0); groove(0, 66, 12, 0); }
    g.globalAlpha = 1;
  }
  function puddle(x, y, rx, col) { // still water: sky mirror + a pale glint
    g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, rx * 0.55, 0, 0, 7); g.fill();
    g.fillStyle = "rgba(255,255,255,0.55)"; g.fillRect(x - rx * 0.5, y - 2, rx * 0.6, 2);
  }
  function icePatch(x, y, rx) { // frozen patch: pale blue-white with a glint
    g.fillStyle = "#d8e8f4"; g.beginPath(); g.ellipse(x, y, rx, rx * 0.6, 0, 0, 7); g.fill();
    g.fillStyle = "rgba(255,255,255,0.8)"; g.fillRect(x - rx * 0.4, y - 2, rx * 0.5, 2);
  }
  function roadStone(x, y, col) { // one small rounded stone, half-buried
    g.fillStyle = col; g.beginPath(); g.ellipse(x, y, 5, 4, 0, 0, 7); g.fill();
    g.fillStyle = "rgba(0,0,0,0.18)"; g.beginPath(); g.ellipse(x, y + 2, 5, 2, 0, 0, 7); g.fill();
  }
  const LEAF = ["#123d16", "#1f6426", "#2f9133", "#4cb84a", "#86e06e"];
  function softPatch(col, alpha, n, y0, y1) { // large low-contrast ground variation
    // D-031: patches wrap around the tile edges (drawn at ±TS offsets
    // in both axes), so no patch is ever sliced mid-shape by a tile
    // boundary — the old clipped ellipses are what made fields read
    // as a quilt of cut-off squares. Same rng count per patch as
    // before, so the art after this helper is pixel-identical.
    const h = (y1 || TS) - (y0 || 0);
    g.fillStyle = col; g.globalAlpha = alpha;
    for (let i = 0; i < n; i++) {
      const cx = rng() * TS, cy = (y0 || 0) + rng() * h, rx = 12 + rng() * 16, ry = 8 + rng() * 9;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        g.beginPath();
        g.ellipse(cx + dx * TS, cy + dy * h, rx, ry, 0, 0, 7);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  }
  function scatterProp(y0) { // on grass / meadow tiles; y0 = ground top (0 or 48)
    if (feat === 1) { // rock, with facets and a crack
      R(28, y0 + 62, 42, 8, "rgba(40,50,35,0.35)");
      R(36, y0 + 38, 28, 24, "#8f959a"); R(38, y0 + 33, 20, 8, "#a9afb4"); R(42, y0 + 36, 12, 6, "#c3c9cd");
      R(36, y0 + 52, 28, 10, "#767c81");
      g.strokeStyle = "#5f656a"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(48, y0 + 40); g.lineTo(52, y0 + 50); g.lineTo(49, y0 + 58); g.stroke();
    } else if (feat === 2) { // stump, with growth rings
      R(31, y0 + 63, 38, 8, "rgba(40,50,35,0.35)");
      R(39, y0 + 36, 24, 28, "#8a5a33"); R(39, y0 + 36, 6, 28, "#6f4525");
      R(39, y0 + 36, 24, 6, "#c9a06a"); R(44, y0 + 38, 14, 3, "#a87c4e"); R(48, y0 + 39, 6, 1, "#8a5a33");
      R(63, y0 + 48, 5, 16, "#6f4525");
    } else if (feat === 3) { // flower patch — seasonal species, never blooming in winter
      if (season === "winter") { // dormant: frosted tufts where the flowers were
        for (let i = 0; i < 4; i++) tuft(20 + rng() * 56, y0 + 20 + rng() * 60, 6 + rng() * 3, [dark, "#9ab596"]);
      } else if (season === "fall") { // asters
        for (let i = 0; i < 5; i++) aster(12 + rng() * 72, y0 + 14 + rng() * 66);
      } else if (season === "spring") { // first daisies and violets
        for (let i = 0; i < 5; i++) (rng() < 0.5 ? daisy : violet)(12 + rng() * 72, y0 + 14 + rng() * 66);
      } else { // summer: the full mix
        for (let i = 0; i < 6; i++) [daisy, buttercup, violet][(rng() * 3) | 0](12 + rng() * 72, y0 + 14 + rng() * 66);
      }
    }
  }
  if (ch === ".") { // grass: layered tonal patches, blade texture, clover, seasonal flecks
    // Tile upgrade: five grass KINDS by gkind — 0 plain lush (the
    // classic recipe, rng-identical to before), 1 tufted, 2
    // flower-flecked, 3 tall/wild, 4 mown/short. The kind steers the
    // tuft/blade counts and adds its own touches below; the sway
    // layer at the end of the branch animates every kind.
    const gk = gkind || 0;
    R(0, 0, TS, TS, base);
    if (gk === 4) { // mown: soft mower stripes under everything else
      g.fillStyle = light; g.globalAlpha = 0.13;
      g.fillRect(0, 0, 24, TS); g.fillRect(48, 0, 24, TS);
      g.globalAlpha = 1;
    }
    softPatch(dark, 0.28, 3, 0, TS); softPatch(light, 0.22, 3, 0, TS);
    softPatch(light, 0.13, 2, 0, TS); // dappled light drifting over the lawn
    const gTuft = season === "winter" ? [dark, "#9ab596"] : (season === "fall" ? [dark, "#a8a04e"] : [dark, "#3cab3e"]);
    const gTuftN = gk === 1 ? 16 : (gk === 3 ? 14 : (gk === 4 ? 4 : 10));
    const gTuftH = gk === 3 ? 14 : (gk === 1 ? 10 : (gk === 4 ? 5 : 8));
    for (let i = 0; i < gTuftN; i++) tuft(rng() * TS, 14 + rng() * 80, gTuftH + rng() * 5, gTuft);
    blades(gk === 4 ? 34 : (gk === 1 ? 18 : 26), [dark, light]);
    clover(3);
    if (season === "spring") { flowers(4 + variant, ["#ffffff", "#f7c8d8", "#f2ead8"]); blossomFleck(10); }
    else if (season === "summer") { if (variant === 1) flowers(3, ["#f2ead8", "#e8c832", "#e88bb0"]); }
    else if (season === "fall") { leafFleck(12); if (variant === 1) flowers(2, ["#e8a832", "#d97b2f"]); }
    else if (season === "winter") { snowDust(); }
    // ---- Pass 9 wildflowers (appended after the existing art, so
    // summer rng order is untouched) ----
    if (season === "spring") { daisy(10 + rng() * 76, 12 + rng() * 72); violet(10 + rng() * 76, 12 + rng() * 72); }
    else if (season === "summer") { daisy(10 + rng() * 76, 12 + rng() * 72); buttercup(10 + rng() * 76, 12 + rng() * 72); violet(10 + rng() * 76, 12 + rng() * 72); }
    else if (season === "fall") { aster(10 + rng() * 76, 12 + rng() * 72); if (variant === 3) mushrooms(14 + rng() * 60, 20 + rng() * 64); }
    // ---- Tile upgrade: kind touches + the sway layer ----
    if (gk === 2 && season !== "winter") { // flower-flecked: a second, sparser bloom pass
      if (season === "fall") aster(16 + rng() * 64, 16 + rng() * 64);
      else { daisy(14 + rng() * 68, 14 + rng() * 68); buttercup(14 + rng() * 68, 14 + rng() * 68); }
    } else if (gk === 3) { // tall/wild: seed heads nodding over the tufts
      for (let i = 0; i < 4; i++) {
        const x = 6 + rng() * 84, y = 18 + rng() * 66;
        R(x, y, 2, 10, season === "winter" ? "#a3b89e" : "#4cb84a"); R(x - 1, y - 4, 4, 5, season === "winter" ? "#eef4f8" : "#e3d194");
      }
    }
    // The sway layer: blades whose TIPS lean with the animation
    // frame (frame 0: -1px, frame 1: +2px), rooted by a wframe-free
    // rng so nothing else moves — the grass breathes, the tile's
    // base art never flickers. A faint light shimmer drifts one
    // step per frame alongside.
    const gsrng = mulberry32(variant * 31337 + gk * 131 + 7);
    const glean = (wframe || 0) ? 2 : -1;
    for (let i = 0; i < 7; i++) {
      const bx = 6 + gsrng() * 84, by = 16 + gsrng() * 74, bh = 9 + gsrng() * 6;
      R(bx, by - bh, 3, bh, gTuft[i % gTuft.length]);
      R(bx + glean + 1, by - bh - 3, 1, 4, light);
    }
    g.fillStyle = light; g.globalAlpha = 0.10;
    g.fillRect(10 + (wframe || 0) * 34 + (variant % 2) * 12, 12 + (variant % 3) * 22, 22, 5);
    g.globalAlpha = 1;
    scatterProp(0);
  } else if (ch === "M") { // meadow: taller tufts, seed heads, more flowers
    // Tile upgrade: four meadow KINDS by gkind — 0 classic (the
    // recipe below at its classic counts), 1 flower meadow, 2 tall
    // meadow, 3 clover meadow. The sway layer at the end of the
    // branch animates every kind, like grass.
    const mk = gkind || 0;
    R(0, 0, TS, TS, base);
    softPatch(dark, 0.26, 3, 0, TS); softPatch(light, 0.24, 3, 0, TS);
    softPatch(light, 0.13, 2, 0, TS); // dappled light
    const mTuft = season === "winter" ? [dark, "#a3b89e", base] : (season === "fall" ? [dark, "#8a7a3a", base] : [dark, "#4cb84a", base]);
    const mTuftN = mk === 2 ? 21 : 16, mTuftH = mk === 2 ? 15 : 11;
    for (let i = 0; i < mTuftN; i++) tuft(rng() * TS, 18 + rng() * 76, mTuftH + rng() * 7, mTuft);
    blades(30, [dark, light]);
    clover(mk === 3 ? 8 : 4);
    const seedStem = (season === "fall" || season === "winter") ? "#a8894e" : "#4cb84a";
    const seedHead = season === "winter" ? "#eef4f8" : "#e3d194";
    for (let i = 0; i < (mk === 2 ? 10 : 6); i++) { // seed heads on stems
      const x = 4 + rng() * 88, y = 16 + rng() * 70;
      R(x, y, 2, 9, seedStem); R(x - 1, y - 4, 4, 5, seedHead);
    }
    if (season === "spring") flowers(7 + variant + (mk === 1 ? 3 : 0), ["#ffffff", "#f7c8d8", "#f2ead8", "#e88bb0"]);
    else if (season === "summer") flowers(5 + variant + (mk === 1 ? 3 : 0), ["#f2ead8", "#e8c832", "#e88bb0", "#b48be8"]);
    else if (season === "fall") { flowers(3, ["#e8a832", "#d97b2f"]); leafFleck(10); }
    else if (season === "winter") snowDust();
    // ---- Pass 9 meadow life: species flowers, ferns, mushrooms ----
    // (appended after the existing art, so summer rng order is untouched)
    if (season === "spring") {
      daisy(10 + rng() * 76, 12 + rng() * 72); violet(10 + rng() * 76, 12 + rng() * 72); buttercup(10 + rng() * 76, 12 + rng() * 72);
      if (variant % 2 === 0) fern(12 + rng() * 72, 20 + rng() * 66, 16 + rng() * 6, "#3f8f3a", "#a5e878");
    } else if (season === "summer") {
      daisy(10 + rng() * 76, 12 + rng() * 72); buttercup(10 + rng() * 76, 12 + rng() * 72); violet(10 + rng() * 76, 12 + rng() * 72); daisy(10 + rng() * 76, 12 + rng() * 72);
      if (variant <= 1) fern(12 + rng() * 72, 20 + rng() * 66, 18 + rng() * 6, "#2f7a2e", "#6fae4a");
    } else if (season === "fall") {
      aster(10 + rng() * 76, 12 + rng() * 72); aster(10 + rng() * 76, 12 + rng() * 72);
      if (variant === 1 || variant === 3) mushrooms(14 + rng() * 60, 20 + rng() * 64);
    }
    // ---- Tile upgrade: the meadow sway layer ----
    // Taller than the grass sway (meadow grass stands higher), with
    // seed heads nodding at the tips; same frame-lean mechanism.
    const msrng = mulberry32(variant * 27183 + mk * 149 + 11);
    const mlean = (wframe || 0) ? 3 : -1;
    for (let i = 0; i < 6; i++) {
      const bx = 6 + msrng() * 84, by = 18 + msrng() * 72, bh = 13 + msrng() * 7;
      R(bx, by - bh, 3, bh, mTuft[i % mTuft.length]);
      R(bx + mlean + 1, by - bh - 3, 1, 4, light);
      if (i % 2 === 0) R(bx + mlean - 1, by - bh - 6, 4, 4, season === "winter" ? "#eef4f8" : "#e3d194"); // nodding seed head
    }
    g.fillStyle = light; g.globalAlpha = 0.10;
    g.fillRect(8 + (wframe || 0) * 36 + (variant % 2) * 14, 14 + (variant % 3) * 20, 24, 5);
    g.globalAlpha = 1;
    scatterProp(0);
  } else if (ch === "W" && cleared) { // a carved clearing: shaded forest floor, no canopy
    R(0, 0, TS, TS, ST.floor);
    softPatch(ST.floorDark, 0.4, 3, 0, TS); softPatch(ST.floorLight, 0.22, 2, 0, TS);
    for (let i = 0; i < 7; i++) tuft(rng() * TS, 60 + rng() * 34, 7 + rng() * 4, [ST.floorDark, ST.floorLight]);
    g.fillStyle = ST.shade; // pooled shade, as at the canopy's hem
    g.beginPath(); g.ellipse(48, 52, 44, 10, 0, 0, 7); g.fill();
    if (season === "spring") flowers(3, ST.blossom);
    else if (season === "fall") leafFleck(8);
    else if (season === "winter") snowDust();
  } else if (ch === "W") { // wood: clustered canopy over a shaded floor, spilling over the tile above
    // Seasonal trees (Pass 3): summer keeps the palette and layout;
    // the other seasons re-tint canopy, floor and trunk. Winter trees
    // are bare — branches + snow, no canopy.
    R(0, 48, TS, 96, ST.floor);
    softPatch(ST.floorDark, 0.4, 3, 52, 140); softPatch(ST.floorLight, 0.22, 2, 52, 140);
    dapple(96, 144, ST.floorLight); // light drifting through the canopy onto the floor
    for (let i = 0; i < 7; i++) tuft(rng() * TS, 108 + rng() * 34, 7 + rng() * 4, [ST.floorDark, ST.floorLight]);
    R(44, 112, 9, 32, ST.trunk); R(44, 112, 3, 32, ST.trunkDark); // trunk
    bark(44, 112, 9, 32, ST.trunkDark, ST.barkLight);
    const blobs = [[30, 46], [64, 38], [48, 60], [20, 72], [76, 68], [44, 28], [62, 86], [28, 90], [84, 44]];
    if (season === "winter") {
      bareTree(48, 112, 38, 88, ST.trunkDark, "#ffffff");
    } else {
      // D-031: the blob layout shifts per variant and every blob is
      // inset (centres 22..74, radius <= 18), so no canopy mass is
      // sliced at the tile's side edges — the old fixed layout put
      // the same cut blobs on every tile, and the wood read as rigid
      // columns with visible vertical seams.
      const wox = (variant % 2 ? 8 : -7), woy = (variant < 2 ? -6 : 7);
      for (let bI = 0; bI < blobs.length; bI++) {
        const b = blobs[bI];
        canopyBlob(clamp(b[0] + wox, 22, 74), clamp(b[1] + woy, 22, 92), 14 + ((rng() * 5) | 0), season === "fall" ? ST.canopyCycle[bI % 3] : ST.canopy);
      }
      canopyDepth(48, 58, 36, season === "fall" ? ST.canopyCycle[0] : ST.canopy);
      if (season === "spring") for (let i = 0; i < 3; i++) flower(28 + rng() * 40, 34 + rng() * 30, ST.blossom[i % 3]);
      if (season === "fall") for (let i = 0; i < 8; i++) { g.fillStyle = ["#d97b2f", "#b84a2a", "#e8a832"][(rng() * 3) | 0]; g.fillRect(rng() * TS, 104 + rng() * 36, 3, 2); }
    }
    g.fillStyle = ST.shade; // shade pooled at the canopy's hem
    g.beginPath(); g.ellipse(48, 100, 44, 10, 0, 0, 7); g.fill();
    if (variant === 2) { // D-048 R1: a fallen log on the forest floor, left of the trunk — bark + cut-end rings
      g.fillStyle = ST.trunk; g.fillRect(8, 128, 30, 7);
      g.fillStyle = ST.trunkDark; g.fillRect(8, 131, 30, 2);
      g.fillStyle = "#c9a06a"; g.fillRect(38, 128, 3, 7);
      g.strokeStyle = "#8a6a44"; g.lineWidth = 1;
      g.beginPath(); g.arc(39, 131, 2, 0, 7); g.stroke();
    }
    // Tile upgrade: forest-floor finds — mushrooms in the damp
    // seasons, a fallen branch on other tiles (floor half only).
    if (variant === 1 && (season === "summer" || season === "fall")) mushrooms(16 + rng() * 20, 128 + rng() * 10);
    if (variant === 3) {
      g.strokeStyle = ST.trunkDark; g.lineWidth = 3;
      g.beginPath(); g.moveTo(58, 132); g.lineTo(84, 124); g.stroke();
      g.strokeStyle = ST.trunk; g.lineWidth = 1;
      g.beginPath(); g.moveTo(70, 128); g.lineTo(78, 118); g.stroke();
    }
    if (season === "winter") snowGround(100, 144, 10);
  } else if (ch === "F") { // farmland: furrow bands, seasonal crop rows
    // Seasonal farmland (Pass 4): summer keeps the palette and
    // layout; spring shows young shoots, fall golden stubble and
    // pumpkins at the field edge, winter bare frozen furrows with
    // snow in the valleys. The existing rows keep their rng order,
    // so summer crop positions are pixel-identical to before.
    const FF = SF.F;
    R(0, 0, TS, TS, base);
    for (let y = 6; y < TS; y += 18) {
      R(0, y, TS, 6, dark);
      R(0, y + 6, TS, 3, FF.ridge);
    }
    const cropScale = season === "spring" ? 0.6 : (season === "fall" ? 0.75 : 1);
    if (season !== "winter" && variant <= 1) { // leafy crop rows on the ridges
      for (let y = 15; y < TS; y += 18) for (let x = 6; x < TS; x += 18) {
        const jx = x + ((rng() * 5) | 0) - 2, s = (0.8 + rng() * 0.5) * cropScale;
        R(jx, y - 4 * s, 3, 6 * s, FF.cropDark); R(jx + 4, y - 6 * s, 3, 8 * s, FF.crop); R(jx + 8, y - 4 * s, 3, 6 * s, FF.cropDark);
        R(jx + 4, y - 7 * s, 2, 2, FF.cropLight);
      }
    } else if (season !== "winter" && variant === 2) { // young sprout rows
      for (let y = 14; y < TS; y += 18) for (let x = 8; x < TS; x += 16) {
        R(x, y - 3, 2, 6, FF.crop); R(x + 3, y - 1, 2, 4, FF.cropDark);
      }
    } else if (variant === 3) { // fallow: clods and sparse weeds
      for (let i = 0; i < 9; i++) { const x = rng() * 84, y = rng() * 84; R(x, y, 8 + rng() * 6, 5 + rng() * 4, dark); }
      for (let i = 0; i < 6; i++) tuft(rng() * TS, 16 + rng() * 78, 6 + rng() * 4, [FF.weed]);
    }
    // ---- Pass 4 field life (appended after the existing rows) ----
    softPatch(FF.clod, 0.22, 2, 0, TS); // soil tone variation
    for (let i = 0; i < 6; i++) { // clods kicked up along the furrows
      const x = rng() * 88, y = 6 + ((rng() * 5) | 0) * 18 + ((rng() * 4) | 0);
      R(x, y, 5 + rng() * 4, 3 + rng() * 2, dark);
    }
    for (let i = 0; i < 3; i++) tuft(4 + rng() * 10, 14 + rng() * 70, 6 + rng() * 4, [FF.weed]); // field-edge weeds
    for (let i = 0; i < 3; i++) tuft(TS - 14 + rng() * 10, 14 + rng() * 70, 6 + rng() * 4, [FF.weed]);
    if (season === "spring") {
      flowers(3, ["#ffffff", "#f7c8d8"]); // a few spring flowers at the field edge
    } else if (season === "fall") {
      leafFleck(6);
      if (variant === 3) { // pumpkins at the field edge
        for (let i = 0; i < 2; i++) {
          const px = 14 + rng() * 68, py = 80 + rng() * 12;
          g.fillStyle = "#d97b2f"; g.beginPath(); g.ellipse(px, py, 7, 5, 0, 0, 7); g.fill();
          g.fillStyle = "#b85a1e"; g.beginPath(); g.ellipse(px - 3, py, 3, 4, 0, 0, 7); g.fill();
          R(px - 1, py - 7, 2, 4, "#3e7d33"); // stem
          g.fillStyle = "#e8a832"; g.fillRect(px - 2, py - 2, 2, 2); // glint
        }
      }
    } else if (season === "winter") {
      softPatch("#eef4f8", 0.5, 3, 0, TS); // snow settled over the field
      for (let y = 6; y < TS; y += 18) { // snow in the furrow valleys
        g.fillStyle = "rgba(238,244,248,0.85)";
        for (let x = 0; x < TS; x += 24) g.fillRect(x + ((rng() * 6) | 0), y + 1, 16 + rng() * 8, 3);
      }
      snowDust();
    }
    // Tile upgrade: the field's foot — a worn earth band where the
    // rows end, with a couple of kicked-up stones along it.
    g.fillStyle = FF.dark; g.globalAlpha = 0.16; g.fillRect(0, TS - 7, TS, 7); g.globalAlpha = 1;
    for (let i = 0; i < 2; i++) roadStone(8 + rng() * 80, 84 + rng() * 8, FF.ridge);
  } else if (ch === "O" && cleared) { // a carved clearing: orchard grass floor, no trees
    const oTuft = season === "winter" ? [SG["."][1], "#9ab596"] : (season === "fall" ? [SG["."][1], "#a8a04e"] : [SG["."][1], "#3cab3e"]);
    R(0, 0, TS, TS, SG["."][0]);
    softPatch(SG["."][1], 0.3, 3, 0, TS); softPatch(SG["."][2], 0.25, 2, 0, TS);
    for (let i = 0; i < 12; i++) tuft(rng() * TS, 14 + rng() * 78, 7 + rng() * 4, oTuft);
    if (season === "spring") flowers(3, ST.blossom);
    else if (season === "fall") leafFleck(8);
    else if (season === "winter") snowDust();
  } else if (ch === "O") { // orchard: two full trees in grass, bottom-anchored
    // Seasonal orchard (Pass 3): the floor wears seasonal grass; the
    // trees blossom in spring, fruit in summer, turn gold-red in fall
    // with red apples, and stand bare in winter.
    const oTuft = season === "winter" ? [SG["."][1], "#9ab596"] : (season === "fall" ? [SG["."][1], "#a8a04e"] : [SG["."][1], "#3cab3e"]);
    R(0, 48, TS, 96, SG["."][0]);
    softPatch(SG["."][1], 0.3, 3, 48, 144); softPatch(SG["."][2], 0.25, 2, 48, 144);
    dapple(96, 144, SG["."][2]);
    for (let i = 0; i < 12; i++) tuft(rng() * TS, 62 + rng() * 78, 7 + rng() * 4, oTuft);
    for (let tI = 0; tI < 2; tI++) {
      const sx = [27, 69][tI];
      const x = sx + (variant % 2 ? 3 : -2);
      g.fillStyle = "rgba(30,45,25,0.3)";
      g.beginPath(); g.ellipse(x, 136, 17, 5, 0, 0, 7); g.fill(); // ground shadow
      R(x - 4, 92, 9, 44, ST.trunk); R(x - 4, 92, 3, 44, ST.trunkDark); // trunk
      bark(x - 4, 92, 9, 44, ST.trunkDark, ST.barkLight);
      if (season === "winter") {
        bareTree(x, 92, 26, 68, ST.trunkDark, "#ffffff");
      } else {
        const pal = season === "fall" ? ST.canopyCycle[(variant + tI) % 3] : ST.orchardCanopy;
        // D-031: side blobs inset (x±12, r 14) so no canopy is sliced
        // at the tile's side edges; the top blob is smaller for the same reason.
        canopyBlob(x, 60, 26, pal);
        canopyBlob(x - 12, 73, 14, pal);
        canopyBlob(x + 12, 73, 14, pal);
        canopyBlob(x, 82, 18, pal);
        canopyDepth(x, 68, 26, pal);
        if (season === "spring") {
          for (let i = 0; i < 5; i++) flower(x - 18 + rng() * 36, 46 + rng() * 40, ST.blossom[i % 3]);
        } else {
          for (let i = 0; i < 5; i++) { // fruit, with a glint
            const fx = x - 16 + rng() * 32, fy = 52 + rng() * 34;
            R(fx, fy, 5, 5, ST.fruit); R(fx, fy, 2, 2, ST.fruitGlint);
          }
        }
      }
    }
    if (season === "fall") for (let i = 0; i < 8; i++) { g.fillStyle = ["#d97b2f", "#b84a2a", "#e8a832"][(rng() * 3) | 0]; g.fillRect(rng() * TS, 104 + rng() * 36, 3, 2); }
    // Tile upgrade: windfall fruit scattered on the orchard floor
    if (season === "summer" || season === "fall") for (let i = 0; i < 3; i++) { const fx = 8 + rng() * 80, fy = 118 + rng() * 20; R(fx, fy, 4, 4, ST.fruit); R(fx, fy, 1, 1, ST.fruitGlint); }
    if (season === "winter") snowGround(100, 144, 10);
  } else if (ch === "S") { // scrub: twiggy bush clusters over dry grass
    R(0, 0, TS, TS, base);
    softPatch(dark, 0.3, 3, 0, TS);
    for (let i = 0; i < 9; i++) tuft(rng() * TS, 14 + rng() * 80, 8 + rng() * 5, ["#bdb06a", dark]);
    const SCRUB = ["#2f5c1e", "#47802c", "#66ab3e", "#8fce5e", "#bfe88e"];
    const blobs = [[30, 36], [66, 54], [42, 78]];
    for (const b of blobs) canopyBlob(b[0], b[1], 20 + ((rng() * 6) | 0), SCRUB);
    g.strokeStyle = "#6f4a26"; g.lineWidth = 3; // twigs poking out of the leaf
    for (let i = 0; i < 7; i++) {
      const x = 8 + rng() * 78, y = 16 + rng() * 70;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6 - rng() * 12, y - 8 - rng() * 6); g.stroke();
      R(x + 4 - rng() * 10, y - 12 - rng() * 6, 3, 3, "#8fce5e");
    }
    if (variant === 1) daisy(14 + rng() * 60, 20 + rng() * 56); // D-048 R2: one pale wildflower in the scrub
    // Tile upgrade: berries studding the scrub + a dry worn patch
    softPatch("#c9b183", 0.16, 1, 0, TS);
    for (let i = 0; i < 5; i++) { const bx = 12 + rng() * 72, by = 16 + rng() * 64; R(bx, by, 3, 3, "#7a2a3a"); R(bx, by, 1, 1, "#d98a9a"); }
  } else if (ch === "R") { // residential: striped lawn, hedges, driveways
    R(0, 0, TS, TS, base);
    for (let x = 0; x < TS; x += 24) if ((x / 24) % 2 === 0) R(x, 0, 24, TS, "#82dc66"); // mow stripes
    for (let i = 0; i < 10; i++) tuft(rng() * TS, 14 + rng() * 80, 6 + rng() * 4, [dark, "#3cab3e"]);
    if (mask & 1) { R(63, 0, 21, 36, "#9aa0a4"); }
    if (mask & 2) { R(60, 63, 36, 21, "#9aa0a4"); }
    if (mask & 4) { R(63, 60, 21, 36, "#9aa0a4"); }
    if (mask & 8) { R(0, 63, 36, 21, "#9aa0a4"); }
    for (const hz of [[6, 6, 36], [54, 81, 33]]) { // hedges: dark bars with broad leaf patches
      R(hz[0], hz[1], hz[2], 9, "#276b27");
      for (let i = 0; i < 5; i++) R(hz[0] + 2 + rng() * (hz[2] - 10), hz[1] + 2, 7, 5, rng() < 0.5 ? "#3e7d33" : "#57a047");
    }
    if (variant === 2) flowers(3, ["#e88bb0", "#f2ead8"]);
    // Tile upgrade: a flower bed's spill + clover working into the lawn
    if (variant === 0 || variant === 3) flowers(2, ["#e88bb0", "#e8c832"]);
    clover(2);
  } else if (ch === "C") { // commercial: clean pavement, parking lines, the odd tree.
    // D-020: the per-tile dollhouse block is gone — commercial
    // buildings are multi-tile props now (placeCommercial /
    // drawCommercialProp), so every C tile is pavement: parking lots
    // under and around the shops, never a checkerboard of tiny
    // boxes. The variant-3 seasonal tree stays (a parking-lot tree).
    R(0, 0, TS, TS, base);
    softPatch(dark, 0.18, 2, 0, TS);
    // D-031: the dark cross that used to rule every pavement tile
    // (a lattice at 48px) is gone — the parking lines and the soft
    // variation carry the lot now, and the grid no longer reads as
    // a checkerboard of cut-off squares.
    g.fillStyle = "#dfe3e6";
    for (let x = 12; x < 90; x += 24) { g.fillRect(x, 12, 3, 27); g.fillRect(x, 60, 3, 27); }
    if (variant === 3) {
        // Pass 20: the lone commercial tree wears the season like the
        // woods do. Summer keeps the exact old LEAF palette
        // (SEASON_TREE.summer.canopy IS LEAF); fall cycles
        // gold/orange/red, spring blossoms, winter stands bare with
        // snow. No rng is consumed here, so the parking lines and
        // any bridge/bend art after this branch keep their order.
        // D-031: the tree used to be a lone canopy blob with no
        // trunk in summer/spring/fall — one floating green dot per
        // variant-3 tile, reading as a grid of green dots on the
        // pavement. It gets a ground shadow and a trunk in every
        // season now, so it reads as a parking-lot tree.
        const STC = SEASON_TREE[season] || SEASON_TREE.summer;
        g.fillStyle = "rgba(30,45,25,0.3)";
        g.beginPath(); g.ellipse(80, 36, 10, 3, 0, 0, 7); g.fill(); // ground shadow
        R(78, 22, 4, 14, STC.trunk); R(78, 22, 1, 14, STC.trunkDark); // trunk under the canopy
        if (season === "winter") {
          bareTree(80, 28, 12, 20, STC.trunkDark, "#ffffff");
        } else {
          const pal = season === "fall" ? STC.canopyCycle[variant % 3] : STC.canopy;
          canopyBlob(80, 14, 12, pal);
          if (season === "spring") { flower(76, 8, STC.blossom[0]); flower(86, 12, STC.blossom[1]); }
        }
      }
    // Tile upgrade: pavement wear — a wandering crack, oil
    // staining, or a drain grate, by variant.
    if (variant === 1) {
      g.strokeStyle = "rgba(70,74,78,0.5)"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(14, 70); g.lineTo(30, 58); g.lineTo(44, 62); g.stroke();
    } else if (variant === 2) {
      softPatch("#5a6066", 0.13, 1, 0, TS); // oil staining
    } else if (variant === 0) { // drain grate in the corner
      R(76, 76, 14, 12, "#6a7076"); R(78, 79, 10, 1, "#454a4f"); R(78, 82, 10, 1, "#454a4f"); R(78, 85, 10, 1, "#454a4f");
    }
  } else if (ch === "~") { // water: bold wave shapes, a few sparkles, gradient sand + foam shores
    // Seasonal water (Pass 2): summer keeps the palette exactly; the
    // other seasons re-tint the water and add their own surface life.
    const deep = mask === 0;
    R(0, 0, TS, TS, deep ? SW.deep : SW.base);
    // Tile upgrade: the surface now follows the region kind from
    // the load-time classification (wkind: 1 brook, 2 pond, 3
    // river; 0 = unclassified, the classic rendering untouched).
    // Brooks run shallow, ponds ride calm, rivers push a current.
    if (wkind === 1) { g.fillStyle = SW.mid; g.globalAlpha = 0.35; g.fillRect(0, 0, TS, TS); g.globalAlpha = 1; } // brook shallows
    const off = (wframe || 0) * (wkind === 3 ? 18 : (wkind === 1 ? 10 : 12));
    const wRows = wkind === 2 ? 2 : 3; // ponds: fewer wave rows
    const wLen = wkind === 1 ? 0.6 : (wkind === 3 ? 1.3 : (wkind === 2 ? 0.8 : 1));
    for (let rI = 0; rI < wRows; rI++) { // bold wave strokes in two blues and white
      const y = 14 + rI * 30 + ((rI % 2) * 8);
      g.fillStyle = rI % 2 ? SW.mid : SW.wave;
      g.fillRect((6 + off + rI * 19) % 66, y, Math.round(26 * wLen), 5);
      g.fillRect((48 + off + rI * 13) % 62, y + 12, Math.round(18 * wLen), 5);
      if (rI % 2 === 0) { g.fillStyle = "#ffffff"; g.fillRect((26 + off * 2 + rI * 23) % 76, y + 5, 11, 3); }
    }
    g.fillStyle = "#ffffff"; // a few sparkle flecks
    for (let i = 0; i < 4; i++) g.fillRect((rng() * 88) | 0, (rng() * 88) | 0, 4, 3);
    if (season === "summer") { // bright summer glints: two larger cross sparkles
      for (let i = 0; i < 2; i++) {
        const sx = (rng() * 80) | 0, sy = (rng() * 80) | 0;
        R(sx, sy, 6, 2, "#ffffff"); R(sx + 2, sy - 2, 2, 6, "#ffffff");
      }
    }
    const foam = (side) => { // bold scalloped foam hugging the sand line
      g.fillStyle = "#ffffff";
      for (let d = 4; d < TS; d += 16) {
        const j = ((hash2(d, variant * 7 + side) % 5) - 2);
        if (side === 1) g.fillRect(d, 12 + j, 9, 4);
        if (side === 4) g.fillRect(d, TS - 16 + j, 9, 4);
        if (side === 8) g.fillRect(12 + j, d, 4, 9);
        if (side === 2) g.fillRect(TS - 16 + j, d, 4, 9);
      }
    };
    if (mask & 1) { g.save(); bandPath(1); g.clip(); const gr = g.createLinearGradient(0, 0, 0, 15); gr.addColorStop(0, "#f2e2ac"); gr.addColorStop(1, "rgba(242,226,172,0)"); g.fillStyle = gr; g.fillRect(0, 0, TS, 15); g.restore(); foam(1); }
    if (mask & 4) { g.save(); bandPath(4); g.clip(); const gr = g.createLinearGradient(0, TS, 0, TS - 15); gr.addColorStop(0, "#f2e2ac"); gr.addColorStop(1, "rgba(242,226,172,0)"); g.fillStyle = gr; g.fillRect(0, TS - 15, TS, 15); g.restore(); foam(4); }
    if (mask & 8) { g.save(); bandPath(8); g.clip(); const gr = g.createLinearGradient(0, 0, 15, 0); gr.addColorStop(0, "#f2e2ac"); gr.addColorStop(1, "rgba(242,226,172,0)"); g.fillStyle = gr; g.fillRect(0, 0, 15, TS); g.restore(); foam(8); }
    if (mask & 2) { g.save(); bandPath(2); g.clip(); const gr = g.createLinearGradient(TS, 0, TS - 15, 0); gr.addColorStop(0, "#f2e2ac"); gr.addColorStop(1, "rgba(242,226,172,0)"); g.fillStyle = gr; g.fillRect(TS - 15, 0, 15, TS); g.restore(); foam(2); }
    // soften the deep/shore boundary: a wavy band of deep blue along
    // sides facing open water (mask bits clear = water neighbour)
    if (mask !== 0) {
      if (!(mask & 1)) band(1, SW.deep);
      if (!(mask & 2)) band(2, SW.deep);
      if (!(mask & 4)) band(4, SW.deep);
      if (!(mask & 8)) band(8, SW.deep);
    }
    // ---- Tile upgrade: brook / pond / river character ----
    // Rooted details (stones, ripple centres, streak lanes) come
    // from a wframe-free rng so they never jump between frames;
    // only the flow offsets ride the animation frame.
    const wrng = mulberry32(variant * 104729 + mask * 41 + feat * 97 + (wkind || 0) * 13 + 7 + nbHash);
    if (wkind === 1) { // brook: stones in the shallows + quick flow lines along the run
      for (let i = 0; i < 4; i++) {
        const sx = 10 + wrng() * 76, sy = 12 + wrng() * 72;
        g.fillStyle = "#8f959a"; g.beginPath(); g.ellipse(sx, sy, 4 + wrng() * 3, 3 + wrng() * 2, 0, 0, 7); g.fill();
        g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(sx - 2, sy - 2, 3, 1); // wet glint
      }
      g.fillStyle = SW.wave; g.globalAlpha = 0.75;
      for (let i = 0; i < 3; i++) {
        const p = 14 + wrng() * 68, q = ((wrng() * 80 + (wframe || 0) * 22) % 88) + 4;
        if (wflow === 2) g.fillRect(p, q, 3, 13); else g.fillRect(q, p, 13, 3);
      }
      g.globalAlpha = 1;
    } else if (wkind === 2) { // pond: calm — soft ripple rings breathing with the frame
      for (let i = 0; i < 2; i++) {
        const px2 = 16 + wrng() * 64, py2 = 16 + wrng() * 64;
        g.strokeStyle = SW.wave; g.globalAlpha = (wframe || 0) ? 0.30 : 0.5; g.lineWidth = 2;
        g.beginPath(); g.ellipse(px2, py2, 6 + (wframe || 0) * 4, 4 + (wframe || 0) * 2.5, 0, 0, 7); g.stroke();
      }
      g.globalAlpha = 1;
      if (deep && variant === 0 && season === "summer") lilyPad(24 + wrng() * 48, 24 + wrng() * 48, 9, "#3e9e4d", null); // one more pad on pond water
    } else if (wkind === 3) { // river: a real current — short broken
      // streaks sliding along the flow axis, kept faint and offset per
      // tile (via nbHash in the seed) so they never line up into a grid
      for (let i = 0; i < 4; i++) {
        const p = 8 + wrng() * 80, q = ((wrng() * 90 + (wframe || 0) * 20 + i * 23) % 100) - 8;
        g.fillStyle = i % 2 ? SW.mid : SW.wave; g.globalAlpha = 0.38;
        if (wflow === 2) g.fillRect(p, q, 3, 17); else g.fillRect(q, p, 17, 3);
        if (i === 2) { // one foam fleck riding the current
          g.fillStyle = "#ffffff"; g.globalAlpha = 0.4;
          if (wflow === 2) g.fillRect(p + 5, q + 5, 2, 8); else g.fillRect(q + 5, p + 5, 8, 2);
        }
      }
      g.globalAlpha = 1;
    }
    // ---- Pass 2 seasonal surface life ----
    // Appended after the existing waves/sparkles/foam, so the summer
    // art above is pixel-identical to before; the new life reads on
    // top of the water without ever covering the shore.
    if (season === "spring") {
      for (let i = 0; i < 3; i++) rainRipple(10 + rng() * 76, 10 + rng() * 76); // rain rings
      if (mask & 1) bankReeds(1, "#4cb84a", "#7a5230");
      if (mask & 4) bankReeds(4, "#4cb84a", "#7a5230");
      if (mask & 8) bankReeds(8, "#4cb84a", "#7a5230");
      if (mask & 2) bankReeds(2, "#4cb84a", "#7a5230");
      if (deep && variant === 1) lilyPad(20 + rng() * 56, 20 + rng() * 56, 8, "#5cbb5a", null); // young pads, not yet in flower
    } else if (season === "summer") {
      if (deep && variant === 1) lilyPad(20 + rng() * 56, 20 + rng() * 56, 10, "#3e9e4d", "#ffffff"); // pads in flower
      if (deep && variant === 2) { lilyPad(16 + rng() * 28, 16 + rng() * 28, 9, "#3e9e4d", "#f7c8d8"); lilyPad(52 + rng() * 28, 52 + rng() * 28, 9, "#3e9e4d", null); }
      if (mask & 1) bankReeds(1, "#2f9133", "#7a5230");
      if (mask & 4) bankReeds(4, "#2f9133", "#7a5230");
      if (mask & 8) bankReeds(8, "#2f9133", "#7a5230");
      if (mask & 2) bankReeds(2, "#2f9133", "#7a5230");
    } else if (season === "fall") {
      for (let i = 0; i < 4; i++) driftLeaf(10 + rng() * 76, 10 + rng() * 76, ["#d97b2f", "#b84a2a", "#e8a832"][(rng() * 3) | 0]); // fallen leaves
      if (deep && variant === 1) lilyPad(20 + rng() * 56, 20 + rng() * 56, 9, "#8a8a3a", null); // pads gone olive
      if (mask & 1) bankReeds(1, "#c98f3a", "#6b4726");
      if (mask & 4) bankReeds(4, "#c98f3a", "#6b4726");
      if (mask & 8) bankReeds(8, "#c98f3a", "#6b4726");
      if (mask & 2) bankReeds(2, "#c98f3a", "#6b4726");
    } else if (season === "winter") {
      // pale ice rims the sides facing open water only — never over
      // the sandy shore and foam, which stay visible; the middle
      // stays open water. Variant-gated so the rims don't tile into
      // a lattice: a full rim on some tiles, half rims on others,
      // open water on the rest — ice forms in patches, like a river.
      const ice = "rgba(232,242,248,0.92)";
      const iceSides = variant === 0 ? [1, 2, 4, 8] : (variant === 1 ? [1, 4] : (variant === 2 ? [2, 8] : []));
      for (const s of iceSides) if (!(mask & s)) band(s, ice);
      for (let i = 0; i < 8; i++) { g.fillStyle = "#ffffff"; g.fillRect(rng() * TS, rng() * TS, 2, 2); } // snow flecks on the ice
      if (mask & 1) bankReeds(1, "#b9c4a8", "#6b4726"); // frosted reeds
      if (mask & 4) bankReeds(4, "#b9c4a8", "#6b4726");
      if (mask & 8) bankReeds(8, "#b9c4a8", "#6b4726");
      if (mask & 2) bankReeds(2, "#b9c4a8", "#6b4726");
    }
  } else if (ch === "=") { // road: worn cobble / packed dirt; the soft edge vs other terrain is the wavy band step below
    // Seasonal roads (Pass 5): summer keeps the palette and layout;
    // the other seasons re-tint the surface and add their own life.
    // The existing soft patches and crack keep their rng order, so
    // summer is pixel-identical underneath the new detail.
    R(0, 0, TS, TS, base);
    softPatch(light, 0.35, 4, 0, TS);
    softPatch(dark, 0.22, 2, 0, TS);
    if (variant === 2) { // a crack wandering across
      g.strokeStyle = dark; g.lineWidth = 2;
      let cxp = 18, cyp = 12;
      g.beginPath(); g.moveTo(cxp, cyp);
      for (let i = 0; i < 4; i++) { cxp += 12 + ((rng() * 12) | 0); cyp += 15 + ((rng() * 12) | 0); g.lineTo(cxp, cyp); }
      g.stroke();
    }
    // ---- Pass 5 road life (appended; summer crack unchanged) ----
    // Ruts follow the road's direction (mask bits mark neighbours
    // that are NOT road, so N/S continuation = no N/S mask bits).
    const nsR = !(mask & 1) && !(mask & 4), ewR = !(mask & 2) && !(mask & 8);
    const rutDir = (nsR && !ewR) ? "v" : (!nsR && ewR) ? "h" : (nsR && ewR) ? "x" : "v";
    wheelRuts(rutDir, S5.rut, season === "fall" ? 0.55 : 0.45); // muddier in fall
    for (let i = 0; i < 4; i++) roadStone(10 + rng() * 76, 10 + rng() * 76, S5.stone); // small stones, half-buried
    // Grass creeping in from the verge — only on edges facing
    // non-road, so a road through open grass softens and a road
    // between fields stays clean.
    const verge = season === "winter" ? 0.3 : 0.6;
    if (mask & 1) for (let x = 4; x < TS; x += 8) if (rng() < verge) blade(x, 8, 5 + rng() * 4, S5.grass, S5.grassLight);
    if (mask & 4) for (let x = 4; x < TS; x += 8) if (rng() < verge) blade(x, TS - 2, 5 + rng() * 4, S5.grass, S5.grassLight);
    if (mask & 8) for (let y = 4; y < TS; y += 8) if (rng() < verge) blade(6, y + 6, 5 + rng() * 4, S5.grass, S5.grassLight);
    if (mask & 2) for (let y = 4; y < TS; y += 8) if (rng() < verge) blade(TS - 4, y + 6, 5 + rng() * 4, S5.grass, S5.grassLight);
    if (season === "spring") {
      if (variant === 0 || variant === 2) { // puddles after rain
        puddle(28 + rng() * 20, 30 + rng() * 36, 12, S5.puddle);
        puddle(58 + rng() * 20, 26 + rng() * 44, 9, S5.puddle);
      }
      if (variant === 1) flowers(2, ["#ffffff", "#f7c8d8"]); // a few blossoms at the verge
    } else if (season === "summer") {
      softPatch("#f6e8c4", 0.18, 2, 0, TS); // sun-bleached dust
    } else if (season === "fall") {
      leafFleck(8); // fallen leaves scattered on the road
    } else if (season === "winter") {
      snowDust(); // snow dusting over the road
      if (variant === 0 || variant === 1) icePatch(30 + rng() * 36, 34 + rng() * 28, 13); // icy patch
    }
    // Tile upgrade: grass sprigs cracking through the road's middle
    for (let i = 0; i < 3; i++) blade(14 + rng() * 68, 20 + rng() * 60, 5 + rng() * 3, S5.grass, S5.grassLight);
  } else if (ch === "-") { // path: packed dirt, grass fringe; the edge vs other terrain is the wavy band step below
    // Seasonal paths (Pass 5): summer keeps the palette and layout;
    // the fringe colours and probabilities are seasonal — summer is
    // unchanged (same colours, same rng calls, same order).
    R(0, 0, TS, TS, base);
    softPatch(dark, 0.3, 4, 0, TS);
    softPatch(light, 0.22, 2, 0, TS);
    const fringeP = season === "winter" ? 0.3 : (season === "fall" ? 0.5 : 0.65);
    const fringePS = season === "winter" ? 0.25 : (season === "fall" ? 0.45 : 0.55);
    for (let x = 2; x < TS; x += 7) { // grass fringe creeping in from the edges
      if (rng() < fringeP) blade(x, 7, 5 + rng() * 4, S5.grass, S5.grassLight);
      if (rng() < fringeP) blade(x + 3, TS, 5 + rng() * 4, S5.grass, S5.grassLight);
    }
    for (let y = 2; y < TS; y += 7) {
      if (rng() < fringePS) blade(5, y + 6, 5 + rng() * 4, S5.grass, S5.grassLight);
      if (rng() < fringePS) blade(TS - 8, y + 6, 5 + rng() * 4, S5.grass, S5.grassLight);
    }
    // ---- Pass 5 path life (appended; summer fringe unchanged) ----
    // The guide paths must stay clearly readable as the way forward:
    // ruts and stones run along the path, never across it, and the
    // seasonal extras stay light so the dirt still reads as dirt.
    const nsP = !(mask & 1) && !(mask & 4), ewP = !(mask & 2) && !(mask & 8);
    const rutDirP = (nsP && !ewP) ? "v" : (!nsP && ewP) ? "h" : (nsP && ewP) ? "x" : "v";
    wheelRuts(rutDirP, S5.rut, 0.35); // fainter than road ruts — a trodden path, not a wagon road
    for (let i = 0; i < 3; i++) roadStone(12 + rng() * 72, 12 + rng() * 72, S5.stone);
    if (season === "spring") {
      if (variant === 1 || variant === 3) { // puddles after rain
        puddle(30 + rng() * 16, 36 + rng() * 24, 10, S5.puddle);
        puddle(56 + rng() * 16, 30 + rng() * 36, 8, S5.puddle);
      }
      if (variant === 0) flowers(2, ["#ffffff", "#f2ead8"]); // blossoms at the verge
    } else if (season === "summer") {
      softPatch("#f6e8c4", 0.15, 2, 0, TS); // dusty dry path
    } else if (season === "fall") {
      leafFleck(12); // fallen leaves scattered thick on the path
    } else if (season === "winter") {
      snowDust();
      if (variant === 2 || variant === 3) icePatch(32 + rng() * 32, 36 + rng() * 24, 11);
    }
    // Tile upgrade: flat stepping stones set into the path
    if (variant === 3) { roadStone(30 + rng() * 10, 30 + rng() * 8, S5.stone); roadStone(56 + rng() * 10, 62 + rng() * 8, S5.stone); }
  } else if (ch === "T") { // tilled soil (endgame field overlay)
    // Seasonal tilled soil (Pass 4): summer keeps the palette and
    // layout; spring shows fresh shoots in the rows, fall golden
    // stubble, winter snow in the furrow valleys. The existing
    // furrows and clods keep their rng order, so summer is unchanged
    // underneath the new detail.
    const TT = SF.T;
    R(0, 0, TS, TS, base);
    for (let y = 6; y < TS; y += 15) {
      R(0, y, TS, 6, dark);
      R(0, y + 6, TS, 3, light);
    }
    for (let i = 0; i < 5; i++) { const x = rng() * 84, y = rng() * 84; R(x, y, 8 + rng() * 6, 5 + rng() * 4, dark); }
    // ---- Pass 4 field life (appended; summer clods unchanged) ----
    softPatch(TT.clod, 0.2, 2, 0, TS); // soil tone variation
    if (season === "spring") {
      for (let y = 15; y < TS; y += 15) for (let x = 10; x < TS; x += 18) { // young shoots in the rows
        R(x, y - 3, 2, 5, TT.shoot); R(x + 3, y - 1, 2, 3, TT.shootDark);
      }
    } else if (season === "summer") {
      for (let y = 15; y < TS; y += 15) for (let x = 10; x < TS; x += 18) { // taller shoots + a few blossoms
        R(x, y - 4, 2, 7, TT.shoot); R(x + 3, y - 2, 2, 5, TT.shootDark);
        if (rng() < 0.15) flower(x + ((rng() * 5) | 0) - 1, y - 6, "#ffffff");
      }
    } else if (season === "fall") {
      for (let y = 15; y < TS; y += 15) for (let x = 10; x < TS; x += 18) { // golden stubble ticks
        R(x, y - 2, 2, 4, TT.shoot); R(x + 4, y - 1, 2, 3, TT.shootDark);
      }
      leafFleck(5);
    } else if (season === "winter") {
      softPatch("#eef4f8", 0.5, 3, 0, TS); // snow settled over the field
      for (let y = 6; y < TS; y += 15) { // snow in the furrow valleys
        g.fillStyle = "rgba(238,244,248,0.85)";
        for (let x = 0; x < TS; x += 24) g.fillRect(x + ((rng() * 6) | 0), y + 1, 16 + rng() * 8, 3);
      }
      snowDust();
    }
    // Tile upgrade: field stones + weed tufts working into the rows
    for (let i = 0; i < 3; i++) roadStone(8 + rng() * 80, 10 + rng() * 76, TT.light);
    for (let i = 0; i < 2; i++) tuft(4 + rng() * 8, 16 + rng() * 70, 6 + rng() * 3, [TT.shootDark]);
  } else {
    R(0, 0, TS, TS, base);
    softPatch(dark, 0.3, 2, 0, TS); softPatch(light, 0.22, 2, 0, TS);
    for (let i = 0; i < 10; i++) tuft(rng() * TS, 14 + rng() * 80, 7 + rng() * 4, [dark]);
  }
  // ---- Map cleanup: road bridge strips ----
  // A ground tile with road/path on opposite sides in a straight run
  // paints a strip of that road across it, so a road broken by one
  // grass tile reads as continuous instead of a staircase of dashes.
  // The strip wears the flanking road's seasonal palette (the same
  // expression the road branch uses); the soft-edge step below still
  // blends its side edges into the grass. Ruts and stones are
  // clipped to the strip so they never stray onto the grass.
  if (bridge) {
    const bDir = bridge.charAt(0), bCh = bridge.charAt(1);
    const SB = (SEASON_ROAD[season] || SEASON_ROAD.summer)[bCh];
    const srng = mulberry32((variant * 7919 + ch.charCodeAt(0) * 131 + nbHash + 777) >>> 0);
    const wob = () => (srng() - 0.5) * 7;
    g.fillStyle = SB.base;
    g.beginPath();
    if (bDir === "v") {
      g.moveTo(26 + wob(), 0);
      for (let y = 12; y <= TS; y += 12) g.lineTo(26 + wob(), Math.min(y, TS));
      g.lineTo(70 + wob(), TS);
      for (let y = TS - 12; y >= 0; y -= 12) g.lineTo(70 + wob(), Math.max(y, 0));
    } else {
      g.moveTo(0, 26 + wob());
      for (let x = 12; x <= TS; x += 12) g.lineTo(Math.min(x, TS), 26 + wob());
      g.lineTo(TS, 70 + wob());
      for (let x = TS - 12; x >= 0; x -= 12) g.lineTo(Math.max(x, 0), 70 + wob());
    }
    g.closePath(); g.fill();
    g.save();
    g.beginPath();
    if (bDir === "v") g.rect(26, 0, 44, TS); else g.rect(0, 26, TS, 44);
    g.clip();
    wheelRuts(bDir, SB.rut, 0.35);
    roadStone(48 + (srng() * 16 - 8), 30 + srng() * 36, SB.stone);
    roadStone(48 + (srng() * 16 - 8), 60 + srng() * 30, SB.stone);
    g.restore();
  }
  // ---- Map cleanup: rounded road corners ----
  // A ground tile at the inside of a road bend paints a rounded road
  // strip across the corner, so staircases read as curves instead of
  // square steps. Same seasonal palette as the bridge strips; the
  // soft-edge step below still blends the strip into the grass.
  if (bend) {
    const cDir = bend.slice(0, 2), cCh = bend.charAt(2);
    const SC = (SEASON_ROAD[season] || SEASON_ROAD.summer)[cCh];
    const crng = mulberry32((variant * 7919 + ch.charCodeAt(0) * 131 + nbHash + 999) >>> 0);
    const cw = (crng() - 0.5) * 6;
    // Endpoints: the middles of the two edges meeting at the corner;
    // the curve's control point is the corner itself, so the band
    // hugs the bend.
    let x1, y1, x2, y2, cx, cy, kx, ky;
    if (cDir === "NE") { x1 = 48; y1 = 0; x2 = TS; y2 = 48; cx = TS + cw; cy = 0 + cw; kx = TS; ky = 0; }
    else if (cDir === "SE") { x1 = TS; y1 = 48; x2 = 48; y2 = TS; cx = TS + cw; cy = TS + cw; kx = TS; ky = TS; }
    else if (cDir === "SW") { x1 = 48; y1 = TS; x2 = 0; y2 = 48; cx = 0 + cw; cy = TS + cw; kx = 0; ky = TS; }
    else { x1 = 0; y1 = 48; x2 = 48; y2 = 0; cx = 0 + cw; cy = 0 + cw; kx = 0; ky = 0; }
    g.fillStyle = SC.base;
    g.beginPath();
    g.moveTo(x1, y1);
    g.quadraticCurveTo(cx, cy, x2, y2);
    g.lineTo(kx, ky);
    g.closePath(); g.fill();
    // one groove following the curve
    g.strokeStyle = SC.rut; g.globalAlpha = 0.35; g.lineWidth = 5; g.lineCap = "round";
    g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(cx, cy, x2, y2); g.stroke();
    g.globalAlpha = 1;
  }
  // ---- Terrain resolution: fine detail layer (Dec 4, 2026) ----
  // The 192px bake quadruples the pixels under the same authored
  // art; this layer spends them on sub-unit detail (0.5–1.5 authored
  // units = 1–3 device px): hairline grass blades, fine tonal grain,
  // thin wave strokes, pebble and soil grain, leaf litter, canopy
  // texture. It runs on its own rng stream (frng) after the main art
  // and under the soft edge bands, so every seeded shape above keeps
  // its exact layout and only gains detail. For grass/meadow the
  // seed ignores wframe (frame-stable, like their base art — only
  // the sway layer moves); for water it follows wframe, like the
  // shimmer. Alphas stay low: texture, not noise — the bold Pass 7
  // shapes still carry the look, and every colour comes from the
  // tile's own seasonal palette family.
  const frng = mulberry32((variant * 104729 + ch.charCodeAt(0) * 1299709 + ((ch === "." || ch === "M") ? 0 : (wframe || 0)) * 31 + mask * 7 + feat * 13 + nbHash + 424243) >>> 0);
  const fleck = (x, y, w, h, col, a) => { g.fillStyle = col; g.globalAlpha = a; g.fillRect(x, y, w, h); g.globalAlpha = 1; };
  const gTop = treeTile ? y0 : 0, gBot = treeTile ? y0 + TS : TS; // this tile's ground band
  const grain = (n, cols, aMax) => { // fine tonal grain over the ground band
    for (let i = 0; i < n; i++)
      fleck(frng() * TS, gTop + frng() * (gBot - gTop), 0.8 + frng() * 1.4, 0.5 + frng() * 0.7, cols[(frng() * cols.length) | 0], 0.08 + frng() * aMax);
  };
  const miniBlades = (n, hMax) => { // hairline blades: a dark stem + a light tip
    for (let i = 0; i < n; i++) {
      const x = 2 + frng() * (TS - 4), yB = gTop + 5 + frng() * (gBot - gTop - 6), len = 2.2 + frng() * hMax;
      fleck(x, yB - len, 0.7, len, dark, 0.5);
      fleck(x, yB - len - 1.1, 0.7, 1.2, light, 0.55);
    }
  };
  if (ch === "." || ch === "M") {
    miniBlades(ch === "M" ? 30 : 24, ch === "M" ? 3.6 : 2.8);
    grain(16, [dark, light], 0.10);
    // two micro soft patches: softer tonal steps between the bold ones
    g.fillStyle = frng() < 0.5 ? dark : light; g.globalAlpha = 0.05;
    for (let i = 0; i < 2; i++) { const cx = frng() * TS, cy = frng() * TS, r = 7 + frng() * 8; g.beginPath(); g.ellipse(cx, cy, r, r * 0.6, 0, 0, 7); g.fill(); }
    g.globalAlpha = 1;
  } else if (ch === "~") {
    // thin wave strokes + hairline sparkles over the bold wave art;
    // rivers get more, aligned to their flow axis; ponds stay calm
    const wv = SW || { wave: P[2], mid: P[1], deep: P[1] };
    const nStrokes = wkind === 3 ? 9 : (wkind === 2 ? 4 : 6);
    g.strokeStyle = wv.wave; g.lineCap = "round";
    for (let i = 0; i < nStrokes; i++) {
      g.globalAlpha = 0.28 + frng() * 0.25; g.lineWidth = 0.6;
      const a = 4 + frng() * (TS - 8), b = 6 + frng() * (TS - 12), len = 7 + frng() * 11;
      g.beginPath();
      if (wflow === 1) { g.moveTo(b, a); g.lineTo(b, a + len); } else { g.moveTo(a, b); g.lineTo(a + len, b); }
      g.stroke();
    }
    g.globalAlpha = 1;
    for (let i = 0; i < 6; i++) fleck(frng() * TS, frng() * TS, 1, 0.8, "#ffffff", 0.35 + frng() * 0.3);
    grain(8, [wv.deep], 0.10); // deep-water tonal drift
  } else if (ch === "=" || ch === "-") {
    // pebble grain + hairline cracks over the packed dirt
    for (let i = 0; i < 16; i++) {
      g.fillStyle = frng() < 0.6 ? S5.stone : dark; g.globalAlpha = 0.3 + frng() * 0.25;
      g.beginPath(); g.ellipse(frng() * TS, frng() * TS, 0.8 + frng() * 1.1, 0.6 + frng() * 0.8, 0, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    g.strokeStyle = dark; g.lineWidth = 0.5; g.lineCap = "round";
    for (let i = 0; i < 2; i++) {
      g.globalAlpha = 0.3;
      let x = 10 + frng() * (TS - 20), y = 10 + frng() * (TS - 20);
      g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 3; s++) { x += (frng() - 0.5) * 14; y += (frng() - 0.5) * 14; g.lineTo(x, y); }
      g.stroke();
    }
    g.globalAlpha = 1;
    grain(10, [light, dark], 0.08);
  } else if (ch === "F" || ch === "T") {
    // fine soil clods + grain between the furrows
    for (let i = 0; i < 14; i++) {
      g.fillStyle = frng() < 0.55 ? dark : light; g.globalAlpha = 0.25 + frng() * 0.25;
      g.beginPath(); g.ellipse(frng() * TS, frng() * TS, 0.9 + frng() * 1.3, 0.6 + frng() * 0.8, 0, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    grain(10, [dark, light], 0.08);
  } else if (ch === "W" || ch === "O") {
    // leaf litter on the ground band + fine canopy texture
    for (let i = 0; i < 12; i++)
      fleck(frng() * TS, gTop + frng() * (gBot - gTop), 1.6 + frng() * 1.6, 0.9 + frng() * 0.8, frng() < 0.5 ? dark : light, 0.16 + frng() * 0.14);
    if (treeTile && season !== "winter") { // winter trees are bare — no canopy to texture
      for (let i = 0; i < 26; i++) { // mini leaf blobs: light/shade at half the usual blob scale
        const x = 4 + frng() * (TS - 8), y = 4 + frng() * (y0 + TS * 0.72), r = 1.2 + frng() * 1.6;
        g.fillStyle = frng() < 0.5 ? "rgba(0,0,0,0.20)" : "rgba(255,255,255,0.13)";
        g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      }
    }
    if (cleared) miniBlades(10, 2.4);
  } else if (ch === "R") {
    miniBlades(14, 2.2);
    grain(10, [dark, light], 0.08);
  } else if (ch === "C") {
    grain(20, [dark, light], 0.10); // pavement grain
    g.strokeStyle = dark; g.globalAlpha = 0.28; g.lineWidth = 0.5; g.lineCap = "round";
    let x = 12 + frng() * (TS - 24), y = 12 + frng() * (TS - 24);
    g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 3; s++) { x += (frng() - 0.5) * 18; y += (frng() - 0.5) * 18; g.lineTo(x, y); }
    g.stroke(); g.globalAlpha = 1;
  } else if (ch === "S") {
    miniBlades(10, 2.0);
    grain(12, [dark, light], 0.10);
  }
  // ---- soft terrain edges (tile blending) ----
  // Where a neighbour's terrain differs, paint a wavy band of that
  // neighbour's base colour along the shared edge, so terrains edge
  // into each other instead of meeting at a hard square line. The
  // band lives inside this tile; the neighbour paints its own band
  // back, so the boundary wobbles organically around the true line.
  // Water keeps its foam/sand shore (plus the deep band above) and
  // skips this step.
  if (ch !== "~" && hasNb) {
    const n = nbSafe.charAt(0), e = nbSafe.charAt(1), s = nbSafe.charAt(2), w = nbSafe.charAt(3);
    const ne = nbSafe.charAt(4), se = nbSafe.charAt(5), sw = nbSafe.charAt(6), nw = nbSafe.charAt(7);
    if (n !== ch && !treeTile) band(1, ncol(n));
    if (e !== ch) band(2, ncol(e));
    if (s !== ch) band(4, ncol(s));
    if (w !== ch) band(8, ncol(w));
    // Rounded corners where two adjacent sides both differ: a disc
    // of the diagonal neighbour's colour (or this tile's own colour
    // when the diagonal matches) softens the square join.
    if (n !== ch && e !== ch && !treeTile) corner(TS, y0, ne);
    if (e !== ch && s !== ch) corner(TS, y0 + TS, se);
    if (s !== ch && w !== ch) corner(0, y0 + TS, sw);
    if (w !== ch && n !== ch && !treeTile) corner(0, y0, nw);
  }
  return c;
}

// ---------------- props (code-drawn) ----------------
// Seasonal blueberry bushes (Pass 8 cosmetics). The game calls the
// seasons "summer", "fall", "winter", "spring" (seasonKey()).
// Bushes are drawn directly every frame (not atlas-cached), so the
// season is read live — a season change re-dresses every bush with
// no re-bake and no per-frame cache cost. Summer is enriched by
// design (fuller canes, berries in clusters) — the brief's ask —
// but every bush keeps its exact footprint, position, and pickup
// radius, and the glow ring / pot / sparkle that mark a bush as a
// gather or rescue target stay in every season.
const SEASON_BUSH = {
  summer: { leafDark: "#2f6126", leaf: "#478f3a", leafLight: "#6fae4a", cane: "#6f4a26", berry: "#4a3a8e", berryHi: "#7a68e0", bloom: "#f6f0fa", bloomCore: "#e8a0c0", frozen: "#a8c8e8", snow: false },
  spring: { leafDark: "#5a9a3a", leaf: "#7cc24a", leafLight: "#a5e878", cane: "#7a5a3a", berry: null, berryHi: null, bloom: "#f6f0fa", bloomCore: "#e8a0c0", frozen: null, snow: false },
  fall: { leafDark: "#8a4a20", leaf: "#c96a2e", leafLight: "#e8a83c", cane: "#6f4525", berry: "#4a3a8e", berryHi: "#7a68e0", bloom: null, bloomCore: null, frozen: null, snow: false },
  winter: { leafDark: null, leaf: null, leafLight: null, cane: "#5a4030", berry: null, berryHi: null, bloom: null, bloomCore: null, frozen: "#a8c8e8", snow: true },
};
// One blueberry: a 2x2 berry with a 1x1 highlight, so fruit reads at game scale.
function bushBerry(g, x, y, berry, hi) {
  g.fillStyle = berry; g.fillRect(x, y, 2, 2);
  g.fillStyle = hi; g.fillRect(x, y, 1, 1);
}
// A cluster of three berries (two up, one hanging below), not single dots.
function bushCluster(g, x, y, berry, hi) {
  bushBerry(g, x, y, berry, hi);
  bushBerry(g, x + 3, y + 1, berry, hi);
  bushBerry(g, x + 1, y + 3, berry, hi);
}
// A white blossom: a 2x2 bloom with a pink centre.
function bushBlossom(g, x, y, bloom, core) {
  g.fillStyle = bloom; g.fillRect(x, y, 2, 2);
  g.fillStyle = core; g.fillRect(x, y, 1, 1);
}
// Bare winter canes: thin strokes fanning from the base (px+8, baseY),
// inside the same blob footprint the leaves occupied, so the
// silhouette stays and the bush still reads as a bush.
function bushCanes(g, px, py, cane, baseY) {
  const by = baseY !== undefined ? baseY : py + 13;
  g.strokeStyle = cane; g.lineWidth = 1;
  g.beginPath();
  g.moveTo(px + 8, by); g.lineTo(px + 4, by - 9);
  g.moveTo(px + 8, by); g.lineTo(px + 8, by - 11);
  g.moveTo(px + 8, by); g.lineTo(px + 12, by - 9);
  g.moveTo(px + 8, by); g.lineTo(px + 6, by - 6);
  g.moveTo(px + 8, by); g.lineTo(px + 10, by - 6);
  g.stroke();
}
// Snow resting on a cane tip or leaf top: a pale cap, two rows.
function bushSnow(g, x, y, w) {
  g.fillStyle = "#eef2f6"; g.fillRect(x, y, w, 1);
  g.fillStyle = "#d5dde6"; g.fillRect(x, y + 1, w, 1);
}
// Seasonal forage bramble (Pass 9 cosmetics, redrawn D-014, redesigned
// D-023). The game calls the seasons "summer", "fall", "winter",
// "spring" (seasonKey()). The bramble is drawn directly every frame
// (not atlas-cached), so the season is read live, like Pass 8's bushes.
// D-014's tall crossing arches read as a scary spider at game scale —
// long thin legs radiating from a centre. D-023: a low, round,
// leafy-bottomed tangle instead — a dark leaf mound hugging the
// ground, short stubby canes poking out of it (nothing rises above
// y+6, no element longer than ~9 units), thorns small and sparse,
// berries big and clearly berries. Still NOT a small bush: no round
// leafy canopy, no blue berries, no glow ring (the wild bush keeps
// all three), no pot, no sparkle (the rescue bush). The foliage leans
// ±1px on a slow sine of t, a pure function of time, so the bramble
// sways without ever jumping between frames.
function drawBramble(g, px, py, t, season) {
  const seasonName = season || seasonKey();
  const sb = SEASON_BUSH[seasonName] || SEASON_BUSH.summer;
  const sway = Math.sin(t / 700); // ±1px lean, ~4.4s period
  g.save();
  g.translate(sway, 0);
  // short stubby canes poking out of the leafy base — tips at y+6..8,
  // never the tall crossing arches of D-014/D-014b, so nothing reads
  // as a long leg
  g.strokeStyle = sb.cane; g.lineWidth = 1;
  g.beginPath();
  g.moveTo(px + 3, py + 14); g.quadraticCurveTo(px + 4, py + 8, px + 6, py + 7);
  g.moveTo(px + 8, py + 15); g.quadraticCurveTo(px + 8, py + 8, px + 10, py + 6);
  g.moveTo(px + 12, py + 14); g.quadraticCurveTo(px + 12, py + 9, px + 14, py + 8);
  g.stroke();
  // thorns: two tiny ticks on the short canes, nothing more
  g.strokeStyle = "#4a2c18";
  g.beginPath();
  g.moveTo(px + 5, py + 10); g.lineTo(px + 4, py + 9);
  g.moveTo(px + 11, py + 9); g.lineTo(px + 12, py + 8);
  g.stroke();
  if (!sb.snow) { // leafy base: a low dark mound at the ground, y+9..15 — leaves, not legs
    g.fillStyle = sb.leafDark;
    g.fillRect(px + 2, py + 12, 3, 2); g.fillRect(px + 6, py + 13, 3, 2); g.fillRect(px + 10, py + 12, 3, 2);
    g.fillRect(px + 4, py + 10, 2, 2); g.fillRect(px + 9, py + 10, 2, 2);
    g.fillStyle = sb.leaf;
    g.fillRect(px + 3, py + 11, 2, 2); g.fillRect(px + 8, py + 12, 2, 2); g.fillRect(px + 12, py + 11, 2, 2);
  }
  if (sb.snow) { // winter: dormant short canes, frost on the tips, one pale-rose frozen berry
    bushSnow(g, px + 6, py + 7, 3);
    bushSnow(g, px + 10, py + 6, 3);
    bushSnow(g, px + 14, py + 8, 3);
    bushBerry(g, px + 8, py + 11, "#d8a0a8", "#eef2f6");
  } else if (seasonName === "spring") { // blossoms on the leafy base, no fruit yet
    bushBlossom(g, px + 5, py + 8, sb.bloom, sb.bloomCore);
    bushBlossom(g, px + 10, py + 7, sb.bloom, sb.bloomCore);
    bushBlossom(g, px + 8, py + 11, sb.bloom, sb.bloomCore);
  } else if (seasonName === "fall") { // one red berry + a short dry seed head
    bushBerry(g, px + 6, py + 8, "#c94a3a", "#e88a6a");
    g.strokeStyle = "#a8894e"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(px + 13, py + 12); g.lineTo(px + 13, py + 7); g.stroke();
    g.fillStyle = "#d9c27a"; g.fillRect(px + 12, py + 6, 2, 2);
  } else { // summer: three red berries, clearly berries — never blue
    bushBerry(g, px + 5, py + 8, "#c94a3a", "#e88a6a");
    bushBerry(g, px + 10, py + 7, "#c94a3a", "#e88a6a");
    bushBerry(g, px + 8, py + 11, "#c94a3a", "#e88a6a");
  }
  g.fillStyle = "#8a8a80"; g.fillRect(px + 13, py + 14, 2, 2); // D-048 R11: a small pebble grounding the tangle
  g.fillStyle = "#b8b8ae"; g.fillRect(px + 13, py + 14, 2, 1);
  g.restore();
}
function drawWildBush(g, px, py, t, season) {
  // a wild blueberry plant: bigger and berried-er than a forage
  // bramble, with a soft glow ring so it reads as a gather target
  const seasonName = season || seasonKey();
  const sb = SEASON_BUSH[seasonName] || SEASON_BUSH.summer;
  const pulse = 0.32 + 0.18 * Math.sin(t / 350);
  g.strokeStyle = "rgba(255,240,170," + pulse.toFixed(3) + ")";
  g.lineWidth = 1.5;
  g.beginPath(); g.arc(px + 8, py + 9, 7.5, 0, 7); g.stroke();
  g.strokeStyle = "rgba(255,240,170," + (pulse * 0.45).toFixed(3) + ")"; // D-048 R9: a fainter outer ring
  g.beginPath(); g.arc(px + 8, py + 9, 10, 0, 7); g.stroke();
  if (sb.snow) { // winter: bare canes with snow dusting, a few frozen berries
    bushCanes(g, px, py, sb.cane);
    bushSnow(g, px + 6, py + 2, 5);
    bushSnow(g, px + 3, py + 4, 3);
    bushBerry(g, px + 4, py + 8, sb.frozen, "#eef2f6");
    bushBerry(g, px + 10, py + 6, sb.frozen, "#eef2f6");
    return;
  }
  // layered leaves: dark mass, mid lobes, light crown
  g.fillStyle = sb.leafDark; g.beginPath(); g.arc(px + 8, py + 9, 6, 0, 7); g.fill();
  g.fillStyle = sb.leaf; g.beginPath(); g.arc(px + 5, py + 7, 4, 0, 7); g.arc(px + 11, py + 7, 4, 0, 7); g.fill();
  g.fillStyle = sb.leafLight; g.beginPath(); g.arc(px + 8, py + 5, 2.5, 0, 7); g.fill();
  if (seasonName === "spring") { // blossoms, no fruit yet
    bushBlossom(g, px + 4, py + 6, sb.bloom, sb.bloomCore);
    bushBlossom(g, px + 9, py + 5, sb.bloom, sb.bloomCore);
    bushBlossom(g, px + 7, py + 10, sb.bloom, sb.bloomCore);
  } else if (seasonName === "fall") { // the last berries: one cluster, one single
    bushCluster(g, px + 4, py + 6, sb.berry, sb.berryHi);
    bushBerry(g, px + 11, py + 9, sb.berry, sb.berryHi);
  } else { // summer: heavy with berries — two clusters and a single
    bushCluster(g, px + 3, py + 5, sb.berry, sb.berryHi);
    bushCluster(g, px + 8, py + 9, sb.berry, sb.berryHi);
    bushBerry(g, px + 11, py + 5, sb.berry, sb.berryHi);
  }
}
function drawRescueBush(g, px, py, t, season) {
  const seasonName = season || seasonKey();
  const sb = SEASON_BUSH[seasonName] || SEASON_BUSH.summer;
  g.fillStyle = "#8a5a33"; g.fillRect(px + 5, py + 10, 6, 5); // cracked pot
  g.fillStyle = "#6f4525"; g.fillRect(px + 5, py + 12, 6, 1);
  g.fillStyle = "#b98a56"; g.fillRect(px + 5, py + 12, 1, 3); // D-048 R10: sunlit edge on the pot's visible face (the top rim hides under the leaves)
  if (sb.snow) { // winter: bare canes out of the pot, snow on the rim, frozen berries
    bushCanes(g, px, py, sb.cane, py + 11);
    bushSnow(g, px + 5, py + 10, 6);
    bushBerry(g, px + 5, py + 6, sb.frozen, "#eef2f6");
    bushBerry(g, px + 10, py + 5, sb.frozen, "#eef2f6");
  } else {
    // fuller canes: dark mass, mid lobes, light crown — the young
    // rescued bush, still in its pot
    g.fillStyle = sb.leafDark; g.beginPath(); g.arc(px + 8, py + 7, 5, 0, 7); g.fill();
    g.fillStyle = sb.leaf; g.beginPath(); g.arc(px + 6, py + 6, 3.5, 0, 7); g.arc(px + 10, py + 6, 3.5, 0, 7); g.fill();
    g.fillStyle = sb.leafLight; g.beginPath(); g.arc(px + 8, py + 4.5, 2, 0, 7); g.fill();
    g.fillStyle = "#a89a5e"; g.fillRect(px + 3, py + 5, 2, 1); g.fillRect(px + 11, py + 8, 2, 1); // dry twigs
    if (seasonName === "spring") { // blossoms, no fruit yet
      bushBlossom(g, px + 4, py + 5, sb.bloom, sb.bloomCore);
      bushBlossom(g, px + 9, py + 4, sb.bloom, sb.bloomCore);
      bushBlossom(g, px + 7, py + 8, sb.bloom, sb.bloomCore);
    } else if (seasonName === "fall") { // the last berries
      bushBerry(g, px + 5, py + 8, sb.berry, sb.berryHi);
      bushBerry(g, px + 10, py + 6, sb.berry, sb.berryHi);
    } else { // summer: a cluster of berries on the young bush
      bushCluster(g, px + 5, py + 6, sb.berry, sb.berryHi);
    }
  }
  const s = ((t / 300) | 0) % 4; // sparkle — the named bush always glints
  g.fillStyle = "#fff6c9";
  const sx = px + [2, 13, 7, 12][s], sy = py + [3, 2, 0, 5][s];
  g.fillRect(sx, sy, 2, 2);
}
// ---------------- novel plants + ambient wildlife (D-046) ----------------
// A novel plant, drawn in the same 16px box as a wild bush (called
// at scale 3): smaller and neater than a bramble, with a soft glow
// ring so it reads as a findable, and fruit/flowers in the kind's
// own colours — red raspberry canes, dark blackberries, strawberry
// with white blossoms, yellow forsythia, pink rose, goldenrod
// spikes, white daisies, dandelion poms, maple and peach saplings,
// onion shoots, a grapevine with purple clusters.
function drawNovelPlant(g, n, t, season) {
  const def = NOVEL_PLANTS[n.kind];
  const seasonName = season || seasonKey();
  const sb = SEASON_BUSH[seasonName] || SEASON_BUSH.summer;
  const pulse = 0.32 + 0.18 * Math.sin(t / 350);
  g.strokeStyle = "rgba(255,240,170," + pulse.toFixed(3) + ")";
  g.lineWidth = 1.5;
  g.beginPath(); g.arc(8, 9, 7.5, 0, 7); g.stroke();
  if (def.variant === "berry") {
    g.fillStyle = sb.leafDark; g.beginPath(); g.arc(8, 11, 5, 0, 7); g.fill();
    g.fillStyle = sb.leaf; g.beginPath(); g.arc(5, 9, 3.5, 0, 7); g.arc(11, 9, 3.5, 0, 7); g.fill();
    g.fillStyle = sb.leafLight; g.beginPath(); g.arc(8, 7, 2, 0, 7); g.fill();
    bushBerry(g, 5, 7, def.berry, def.berryHi);
    bushBerry(g, 10, 6, def.berry, def.berryHi);
    bushBerry(g, 8, 10, def.berry, def.berryHi);
    if (def.bloom) { bushBlossom(g, 4, 10, "#f6f0fa", "#e8a0c0"); bushBlossom(g, 12, 9, "#f6f0fa", "#e8a0c0"); }
  } else if (def.variant === "flower") {
    g.strokeStyle = sb.leaf; g.lineWidth = 1;
    g.beginPath(); g.moveTo(5, 15); g.lineTo(5, 7); g.moveTo(11, 15); g.lineTo(11, 8); g.stroke();
    g.fillStyle = sb.leaf; g.fillRect(3, 11, 3, 2); g.fillRect(10, 12, 3, 2);
    bushBlossom(g, 5, 5, def.bloom, def.bloomCore);
    bushBlossom(g, 11, 6, def.bloom, def.bloomCore);
    bushBlossom(g, 8, 9, def.bloom, def.bloomCore);
  } else if (def.variant === "tree") {
    g.fillStyle = "#6f4a26"; g.fillRect(7, 9, 2, 6);
    g.fillStyle = def.leafDark; g.beginPath(); g.arc(8, 6, 5, 0, 7); g.fill();
    g.fillStyle = def.leaf; g.beginPath(); g.arc(6, 5, 3, 0, 7); g.arc(10, 5, 3, 0, 7); g.fill();
  } else if (def.variant === "shoots") {
    g.strokeStyle = sb.leaf; g.lineWidth = 1;
    g.beginPath();
    g.moveTo(3, 15); g.quadraticCurveTo(2, 9, 4, 6);
    g.moveTo(6, 15); g.lineTo(6, 7);
    g.moveTo(8, 15); g.quadraticCurveTo(8, 8, 10, 5);
    g.moveTo(11, 15); g.lineTo(11, 8);
    g.moveTo(13, 15); g.quadraticCurveTo(14, 10, 13, 7);
    g.stroke();
    bushBlossom(g, 10, 4, "#f6f0fa", "#e8a0c0"); // D-048 R12: a tiny white flower on the tallest shoot
  } else { // vine
    g.strokeStyle = sb.leafDark; g.lineWidth = 1;
    g.beginPath(); g.moveTo(2, 13); g.quadraticCurveTo(8, 10, 14, 13); g.stroke();
    g.fillStyle = sb.leaf; g.fillRect(4, 10, 2, 2); g.fillRect(11, 10, 2, 2);
    bushCluster(g, 5, 8, def.berry, def.berryHi);
    bushCluster(g, 10, 9, def.berry, def.berryHi);
  }
}
// A small brown bird, ~14px in world units. Perched it stands on
// the ground with a folded wing; flushed it flies with both wings
// beating, rising on an arc to its new perch.
function drawBird(g, b) {
  let px, py;
  const flying = b.state === "fly";
  if (flying) {
    const u = Math.min(1, b.flyT / 2.5);
    px = (b.fx + (b.tx - b.fx) * u) * TILE + TILE / 2;
    py = (b.fy + (b.ty - b.fy) * u + 1) * TILE - Math.sin(Math.PI * u) * 26;
  } else {
    px = b.x * TILE + TILE / 2; py = (b.y + 1) * TILE;
  }
  if (!flying) { // shadow on the ground while perched
    g.fillStyle = "rgba(30,60,25,0.3)";
    g.beginPath(); g.ellipse(px, py - 1, 7, 2, 0, 0, 7); g.fill();
  }
  if (flying) {
    const flap = Math.sin(b.flyT * 40) * 4;
    g.fillStyle = "#5a4632";
    g.beginPath(); g.ellipse(px - 4, py - 8 - flap, 5, 2.5, -0.5, 0, 7); g.fill();
    g.beginPath(); g.ellipse(px + 4, py - 8 + flap, 5, 2.5, 0.5, 0, 7); g.fill();
  } else {
    g.fillStyle = "#5a4632"; // folded wing along the body
    g.beginPath(); g.ellipse(px - 1, py - 6, 4, 2, 0, 0, 7); g.fill();
  }
  g.fillStyle = "#4a3826";
  g.beginPath(); g.ellipse(px, py - 6, 6, 4, 0, 0, 7); g.fill(); // body
  g.beginPath(); g.arc(px + 5, py - 9, 3, 0, 7); g.fill(); // head
  g.fillStyle = "#e8a83c"; // beak
  g.beginPath(); g.moveTo(px + 8, py - 9); g.lineTo(px + 11, py - 8); g.lineTo(px + 8, py - 7); g.closePath(); g.fill();
  if (!flying) { // tail, pointing back along the ground — it flicks as the bird looks around (D-048 R13)
    const flick = Math.sin(G.time / 300 + b.x * 1.7) * 1.5;
    g.fillStyle = "#4a3826";
    g.beginPath(); g.moveTo(px - 5, py - 7); g.lineTo(px - 10, py - 4 + flick); g.lineTo(px - 5, py - 4); g.closePath(); g.fill();
  }
}
// A butterfly drifting over a meadow: its position wanders on slow
// sines and its wings open and close — a pure function of G.time.
function drawButterfly(g, b) {
  const t = G.time / 1000 + b.seed * 20;
  const px = b.x * TILE + TILE / 2 + Math.sin(t * 0.7) * 18;
  const py = (b.y + 1) * TILE - 10 + Math.cos(t * 0.9) * 8;
  const flap = Math.sin(G.time / 90 + b.seed * 30);
  const w = 2 + Math.abs(flap) * 2.5;
  g.fillStyle = b.hue;
  g.beginPath(); g.ellipse(px - w, py, w, 3, -0.5, 0, 7); g.fill();
  g.beginPath(); g.ellipse(px + w, py, w, 3, 0.5, 0, 7); g.fill();
  g.fillStyle = "rgba(255,255,255,0.75)"; // D-048 R14: a pale spot on each wing, riding the flap
  g.beginPath(); g.arc(px - w * 0.9, py - 1, 0.9, 0, 7); g.fill();
  g.beginPath(); g.arc(px + w * 0.9, py - 1, 0.9, 0, 7); g.fill();
  g.fillStyle = "#282828"; g.fillRect(px - 0.5, py - 3, 1, 6); // body
}
// A fish in the water: it jumps on its own ~5s cycle (an arc out of
// the water, then a spreading ring) — a pure function of G.time.
function drawFish(g, f) {
  const cyc = (G.time / 1000 + f.seed * 5) % 5;
  const px = f.x * TILE + TILE / 2, py = (f.y + 1) * TILE - 6;
  if (cyc < 1.2) {
    const u = cyc / 1.2;
    g.strokeStyle = "rgba(240,248,255," + (0.8 * (1 - u)).toFixed(3) + ")";
    g.lineWidth = 1.5;
    g.beginPath(); g.ellipse(px, py, u * 14 + 3, (u * 14 + 3) * 0.35, 0, 0, 7); g.stroke();
    const u2 = Math.max(0, (cyc - 0.6) / 1.2); // D-048 R15: a second, smaller ring trailing the first
    g.strokeStyle = "rgba(240,248,255," + (0.5 * (1 - u2)).toFixed(3) + ")";
    g.beginPath(); g.ellipse(px, py, u2 * 14 + 3, (u2 * 14 + 3) * 0.35, 0, 0, 7); g.stroke();
  }
  if (cyc < 0.8) {
    const u = cyc / 0.8;
    const fy = py - Math.sin(Math.PI * u) * 12;
    const fx = px + (u - 0.5) * 16;
    g.fillStyle = "#e0ecfa"; // bright silver-blue: a 5px body is lost on blue water
    g.beginPath(); g.ellipse(fx, fy, 7, 2.5, -0.4, 0, 7); g.fill();
    g.beginPath(); g.moveTo(fx - 7, fy); g.lineTo(fx - 11, fy - 2.5); g.lineTo(fx - 11, fy + 2.5); g.closePath(); g.fill();
  }
}
// Seasonal market-stand dressing (Pass 7 cosmetics). The game calls
// the seasons "summer", "fall", "winter", "spring" (seasonKey()).
// The stand is drawn directly every frame (not atlas-cached), so the
// season is read live — a season change re-stocks every stand with
// no re-bake and no per-frame cache cost. Footprint and collision
// are untouched: every addition sits inside the drawn art
// (x px-3..px+35, y py-21..py+15); only the counter row is solid.
const SEASON_STAND = {
  summer: { awning: "#b03a2e", stripe: "#f2ead8", shade: "#8a2a20", flower: ["#e86a8a", "#f2ead8", "#e8c832"], snow: false },
  spring: { awning: "#5a8a4a", stripe: "#f2ead8", shade: "#42663a", flower: ["#f2a0c0", "#f2ead8", "#c9a0e8"], snow: false },
  fall: { awning: "#a85a2a", stripe: "#e8d8a8", shade: "#7e421e", flower: ["#d97b2e", "#e8a83c", "#b85a2e"], snow: false },
  winter: { awning: "#5a6a7e", stripe: "#d8dde2", shade: "#42505f", flower: [], snow: true },
};
// A jar on the counter: amber honey or red preserves, with a glint.
function standJar(g, x, y, col) { // 3 wide x 5 tall at (x, y)
  g.fillStyle = col; g.fillRect(x, y, 3, 5);
  g.fillStyle = "#6f4525"; g.fillRect(x, y, 3, 1); // lid
  g.fillStyle = "#fff3b0"; g.fillRect(x + 1, y + 2, 1, 2); // glint
}
// A basket heaped with berries: brown weave + a mound of dots.
function standBasket(g, x, y) { // 9 wide x 3 tall, mound above
  g.fillStyle = "#8a5a33"; g.fillRect(x, y, 9, 3);
  g.fillStyle = "#6f4525"; g.fillRect(x, y + 2, 9, 1);
  g.fillStyle = "#4a3a8e";
  g.fillRect(x + 1, y - 2, 2, 2); g.fillRect(x + 4, y - 3, 2, 2); g.fillRect(x + 6, y - 2, 2, 2);
  g.fillStyle = "#6a5ab0"; g.fillRect(x + 2, y - 2, 1, 1); g.fillRect(x + 5, y - 3, 1, 1);
}
// A seedling tray: dark soil tray with green sprouts.
function standTray(g, x, y) { // 10 wide x 3 tall, sprouts above
  g.fillStyle = "#5a3a20"; g.fillRect(x, y, 10, 3);
  g.fillStyle = "#3f8f3a";
  g.fillRect(x + 1, y - 2, 2, 2); g.fillRect(x + 4, y - 3, 2, 2); g.fillRect(x + 7, y - 2, 2, 2);
  g.fillStyle = "#a5e878";
  g.fillRect(x + 1, y - 2, 1, 1); g.fillRect(x + 5, y - 3, 1, 1); g.fillRect(x + 8, y - 2, 1, 1);
}
// A lantern on the counter: dark frame, warm glow at dusk/night.
function standLantern(g, x, y, lit) { // 4 wide x 6 tall
  if (lit) {
    g.fillStyle = "rgba(255,190,80,0.35)";
    g.fillRect(x - 2, y - 2, 8, 10);
    g.fillStyle = "#ffd97a"; g.fillRect(x + 1, y + 1, 2, 4);
  } else {
    g.fillStyle = "#c9b083"; g.fillRect(x + 1, y + 1, 2, 4);
  }
  g.fillStyle = "#3a2a1a";
  g.fillRect(x, y, 4, 1); g.fillRect(x, y + 5, 4, 1);
  g.fillRect(x, y, 1, 6); g.fillRect(x + 3, y, 1, 6);
}
function drawStandProp(g, px, py, season, lit) { // ~2.2 tiles wide; canopy top ~1.7x character height
  const seasonName = season || seasonKey();
  const ss = SEASON_STAND[seasonName] || SEASON_STAND.summer;
  const isLit = lit !== undefined ? lit : darkness() > 0.15;
  g.fillStyle = "#6f4a26";
  g.fillRect(px, py - 14, 2, 29); g.fillRect(px + 30, py - 14, 2, 29); // posts
  // striped awning, seasonal colours, with stitch shading on the stripe seams
  g.fillStyle = ss.awning; g.fillRect(px - 3, py - 21, 38, 6);
  g.fillStyle = ss.stripe; for (let x = 1; x < 36; x += 8) g.fillRect(px - 3 + x, py - 21, 4, 6);
  g.fillStyle = ss.shade; for (let x = 0; x < 36; x += 8) g.fillRect(px - 3 + x, py - 21, 1, 6);
  g.fillStyle = "rgba(30,45,25,0.25)"; g.fillRect(px - 3, py - 15, 38, 1);
  // Tile upgrade: scalloped awning hem (skipping the hanging sign's
  // span) + a lantern hung at the right post
  g.fillStyle = ss.awning;
  for (let x = px - 2; x < px + 33; x += 7) { if (x >= px + 9 && x <= px + 24) continue; g.fillRect(x, py - 14, 4, 2); }
  standLantern(g, px + 31, py - 13, isLit);
  if (ss.snow) { // snow resting on the awning's top edge
    g.fillStyle = "#eef2f6"; g.fillRect(px - 3, py - 21, 38, 2);
    g.fillStyle = "#d5dde6"; g.fillRect(px - 3, py - 19, 38, 1);
  }
  // hand-painted sign hanging under the canopy: a berry cluster, or a wreath in winter
  g.fillStyle = "#5a4632"; g.fillRect(px + 12, py - 15, 1, 1); g.fillRect(px + 20, py - 15, 1, 1); // strings
  g.fillStyle = "#8a5a33"; g.fillRect(px + 11, py - 14, 11, 5);
  g.strokeStyle = "#6f4525"; g.lineWidth = 1; g.strokeRect(px + 11.5, py - 13.5, 10, 4);
  if (ss.snow) {
    g.fillStyle = "#2c5a2c";
    g.fillRect(px + 15, py - 13, 3, 1); g.fillRect(px + 15, py - 11, 3, 1);
    g.fillRect(px + 14, py - 12, 1, 1); g.fillRect(px + 18, py - 12, 1, 1);
    g.fillStyle = "#b03a2e"; g.fillRect(px + 16, py - 11, 1, 1);
  } else {
    g.fillStyle = "#4a3a8e";
    g.fillRect(px + 14, py - 13, 2, 2); g.fillRect(px + 17, py - 13, 2, 2); g.fillRect(px + 15, py - 11, 2, 2);
    g.fillStyle = "#6a5ab0"; g.fillRect(px + 15, py - 13, 1, 1);
  }
  // wooden counter with plank seams, and shade underneath it
  g.fillStyle = "#8a5a33"; g.fillRect(px - 1, py + 6, 34, 6);
  g.fillStyle = "#6f4525";
  g.fillRect(px - 1, py + 11, 34, 1);
  g.fillRect(px + 7, py + 6, 1, 5); g.fillRect(px + 15, py + 6, 1, 5); g.fillRect(px + 23, py + 6, 1, 5);
  g.fillStyle = "rgba(30,45,25,0.25)"; g.fillRect(px + 2, py + 13, 28, 2);
  // D-048 R5: a small chalkboard leaning against the right post, with a chalk squiggle (never words)
  g.fillStyle = "#2a2a26"; g.fillRect(px + 33, py + 7, 6, 8);
  g.strokeStyle = "#f2ead8"; g.lineWidth = 1;
  g.beginPath(); g.moveTo(px + 34, py + 12); g.quadraticCurveTo(px + 36, py + 9, px + 38, py + 12); g.stroke();
  g.fillStyle = "#8a5a33"; g.fillRect(px + 33, py + 15, 6, 1);
  // seasonal stock on the counter
  if (seasonName === "spring") {
    standTray(g, px + 1, py + 3); // seedling tray on the left
    // leafy greens in the middle
    g.fillStyle = "#3f8f3a";
    g.fillRect(px + 13, py + 3, 3, 3); g.fillRect(px + 17, py + 2, 3, 4); g.fillRect(px + 21, py + 3, 3, 3);
    g.fillStyle = "#a5e878";
    g.fillRect(px + 14, py + 1, 2, 2); g.fillRect(px + 18, py, 2, 2); g.fillRect(px + 22, py + 1, 2, 2);
    // early flowers in a pot on the right
    g.fillStyle = "#8a5a33"; g.fillRect(px + 28, py + 3, 5, 3);
    g.fillStyle = ss.flower[0]; g.fillRect(px + 29, py + 1, 2, 2);
    g.fillStyle = ss.flower[2]; g.fillRect(px + 31, py, 2, 2);
  } else if (seasonName === "fall") {
    pumpkin(g, px + 1, py + 1); // pumpkin on the left
    // squash in the middle
    g.fillStyle = "#d97b2e"; g.fillRect(px + 11, py + 3, 9, 3);
    g.fillStyle = "#b85a2e"; g.fillRect(px + 14, py + 3, 1, 3); g.fillRect(px + 17, py + 3, 1, 3);
    g.fillStyle = "#7a5230"; g.fillRect(px + 15, py + 2, 1, 1);
    // honey jars on the right
    standJar(g, px + 23, py + 1, "#e8a83c");
    standJar(g, px + 27, py + 1, "#c9842e");
  } else if (seasonName === "winter") {
    // bare counter: a few jars of preserves, and a lantern
    standJar(g, px + 2, py + 1, "#e8a83c");
    standJar(g, px + 6, py + 1, "#a83a2e");
    standJar(g, px + 12, py + 1, "#e8a83c");
    standLantern(g, px + 26, py, isLit);
  } else { // summer: berries heaped high, flowers, bright awning
    standBasket(g, px + 1, py + 3); // basket of berries on the left
    // heaped blueberries in the middle
    g.fillStyle = "#4a3a8e";
    g.fillRect(px + 12, py + 3, 2, 2); g.fillRect(px + 15, py + 1, 2, 2); g.fillRect(px + 18, py + 3, 2, 2);
    g.fillRect(px + 13, py + 5, 2, 1); g.fillRect(px + 17, py + 5, 2, 1);
    g.fillStyle = "#6a5ab0"; g.fillRect(px + 16, py + 1, 1, 1); g.fillRect(px + 13, py + 3, 1, 1);
    // honey jar + flowers in a pot on the right
    standJar(g, px + 23, py + 1, "#e8a83c");
    g.fillStyle = "#8a5a33"; g.fillRect(px + 28, py + 3, 5, 3);
    g.fillStyle = ss.flower[0]; g.fillRect(px + 29, py + 1, 2, 2);
    g.fillStyle = ss.flower[2]; g.fillRect(px + 31, py, 2, 2);
  }
}
// Seasonal house/barn dressing (Pass 6 cosmetics). The game calls
// the seasons "summer", "fall", "winter", "spring" (seasonKey()).
// Props are drawn directly every frame (not atlas-cached), so the
// season is read live — a season change re-dresses every building
// with no re-bake and no per-frame cache cost. Footprints and solid
// rects are untouched; every addition sits inside the drawn art
// (smoke alone drifts above the roof, translucent and fading).
const SEASON_HOUSE = {
  summer: { vine: "#3f8f3a", vineDark: "#2c6b28", flower: ["#e86a8a", "#f2ead8", "#e8c832"], pumpkin: false, snow: false, smoke: 0, litGlow: 0.30, hay: true },
  spring: { vine: "#5cb85c", vineDark: "#3f8f3a", flower: ["#f2a0c0", "#f2ead8", "#c9a0e8"], pumpkin: false, snow: false, smoke: 0.5, litGlow: 0.32, hay: false },
  fall: { vine: "#c97b2e", vineDark: "#9a5a1e", flower: ["#d97b2e", "#e8a83c", "#b85a2e"], pumpkin: true, snow: false, smoke: 0.5, litGlow: 0.38, hay: false },
  winter: { vine: "#7a5230", vineDark: "#5a3a20", flower: [], pumpkin: false, snow: true, smoke: 1, litGlow: 0.45, hay: false },
};
// A window: pale glass by day, warm core + glow halo at dusk/night.
function litWindow(g, x, y, w, h, lit, glowA) {
  if (lit) {
    g.fillStyle = "rgba(255,190,80," + glowA + ")";
    g.fillRect(x - 2, y - 2, w + 4, h + 4);
    g.fillStyle = "#ffcf4d"; g.fillRect(x, y, w, h);
    g.fillStyle = "#fff3b0"; g.fillRect(x + 1, y + 1, 2, 2);
  } else {
    g.fillStyle = "#ffe9a0"; g.fillRect(x, y, w, h);
  }
  g.fillStyle = "#5a4632"; g.fillRect(x, y + ((h / 2) | 0), w, 1); // crossbar
}
// Flower box under a window: seasonal blooms, or snow + evergreen
// sprigs in winter.
function windowBox(g, x, y, w, sh) {
  g.fillStyle = "#7a5230"; g.fillRect(x, y, w, 4);
  g.fillStyle = "#5a3a20"; g.fillRect(x, y + 3, w, 1);
  if (sh.snow) {
    g.fillStyle = "#eef2f6"; g.fillRect(x, y - 1, w, 2);
    g.fillStyle = "#2c5a2c";
    g.fillRect(x + 1, y - 2, 2, 2); g.fillRect(x + w - 3, y - 2, 2, 2);
    return;
  }
  const fl = sh.flower;
  for (let i = 0; i < 3; i++) {
    g.fillStyle = fl[i % fl.length];
    g.fillRect(x + 1 + i * (((w - 3) / 3) | 0), y - 2, 2, 2);
  }
}
// Climbing vine up a wall edge: a zigzag stem with leaf dots;
// bare brown twigs in winter.
function vine(g, x, y0, y1, sh) {
  g.strokeStyle = sh.vineDark; g.lineWidth = 1;
  g.beginPath(); g.moveTo(x, y1);
  let i = 0;
  for (let y = y1; y >= y0; y -= 6, i++) g.lineTo(x + (i % 2 ? 2 : -1), y);
  g.stroke();
  if (sh.snow) return;
  g.fillStyle = sh.vine;
  i = 0;
  for (let y = y1 - 2; y >= y0; y -= 6, i++) g.fillRect(x + (i % 2 ? 2 : -2), y, 3, 2);
}
// Chimney smoke: puffs rising from (x, y), fading as they climb.
// density 0 = none, 1 = every chimney; in between, the house seed
// gates it so only some chimneys smoke in spring/fall.
function chimneySmoke(g, x, y, density, seed) {
  if (density <= 0) return;
  if (density < 1 && (seed % 10) / 10 >= density) return;
  const t = (G.time / 1100) % 1;
  for (let i = 0; i < 3; i++) {
    const p = (t + i / 3) % 1;
    g.fillStyle = "rgba(230,230,235," + (0.30 * (1 - p)).toFixed(3) + ")";
    const s = 2 + p * 2.5;
    g.fillRect(x - s / 2 + Math.sin((p * 5 + i) * 2) * 1.5, y - p * 16, s, s);
  }
}
function snowCap(g, x, y, w, h) {
  g.fillStyle = "#eef2f6"; g.fillRect(x, y, w, h);
  g.fillStyle = "#d5dde6"; g.fillRect(x, y + h - 1, w, 1);
}
function pumpkin(g, x, y) { // ~6x5, sits on the ground by a doorstep
  g.fillStyle = "#d97b2e"; g.fillRect(x, y, 6, 5);
  g.fillStyle = "#e89a4a"; g.fillRect(x + 1, y + 1, 2, 3);
  g.fillStyle = "#7a5230"; g.fillRect(x + 2, y - 1, 2, 2);
}
function drawHouseProp(g, px, py, season, lit) { // 4 wide x 3 tall tiles; door ~1.6x character height
  const sh = SEASON_HOUSE[season || seasonKey()] || SEASON_HOUSE.summer;
  const isLit = lit !== undefined ? lit : darkness() > 0.15;
  g.fillStyle = "rgba(30,45,25,0.28)"; g.fillRect(px + 2, py + 45, 60, 3); // ground shadow
  g.fillStyle = "#f0e4c8"; g.fillRect(px + 4, py + 16, 56, 32);
  g.fillStyle = "#9c5133"; g.fillRect(px + 1, py + 5, 62, 12); g.fillRect(px + 8, py + 1, 48, 5);
  g.fillStyle = "#b26640"; g.fillRect(px + 3, py + 7, 58, 2);
  // shingled roof: staggered rows on the slope
  g.fillStyle = "#7c3f27";
  for (let r = 0; r < 2; r++) { const y = py + 10 + r * 4; for (let x = px + 4 + (r % 2) * 3; x < px + 58; x += 6) g.fillRect(x, y, 3, 1); }
  // chimney on the roof's right slope, smoke by season
  g.fillStyle = "#8a4a3a"; g.fillRect(px + 50, py + 2, 5, 8);
  g.fillStyle = "#6f3520"; g.fillRect(px + 49, py + 1, 7, 2);
  chimneySmoke(g, px + 52, py + 1, sh.smoke, 3);
  g.strokeStyle = "#5a4632"; g.lineWidth = 1;
  g.strokeRect(px + 4.5, py + 16.5, 55, 31); g.strokeRect(px + 1.5, py + 5.5, 61, 11);
  // Tile upgrade: lap siding on the walls + a slatted gable vent
  g.fillStyle = "rgba(120,95,60,0.25)";
  for (let y = py + 24; y < py + 46; y += 7) g.fillRect(px + 5, y, 54, 1);
  g.fillStyle = "#5a4632"; g.fillRect(px + 50, py + 18, 6, 4);
  g.fillStyle = "#f0e4c8"; g.fillRect(px + 51, py + 19, 4, 1); g.fillRect(px + 51, py + 21, 4, 1);
  vine(g, px + 6, py + 18, py + 44, sh); // climbing vine on the left wall
  g.fillStyle = "#6f3520"; g.fillRect(px + 27, py + 14, 10, 34); // the door
  // Tile upgrade: door panels + a small door window
  g.fillStyle = "#5a2818"; g.fillRect(px + 29, py + 26, 6, 8); g.fillRect(px + 29, py + 37, 6, 6);
  g.fillStyle = isLit ? "#ffcf4d" : "#cfe0ea"; g.fillRect(px + 30, py + 17, 4, 5);
  g.fillStyle = "#ffd97a"; g.fillRect(px + 34, py + 31, 2, 2); // knob
  g.fillStyle = "#b8a888"; g.fillRect(px + 25, py + 46, 14, 2); // doorstep stone
  g.fillStyle = "#8a6a44"; g.fillRect(px + 27, py + 46, 10, 2); // D-048 R3: woven doormat on the step
  g.fillStyle = "#b89a6a"; g.fillRect(px + 27, py + 46, 10, 1);
  // Tile upgrade: shutters flanking both windows
  g.fillStyle = "#4c6a4a";
  g.fillRect(px + 8, py + 24, 2, 7); g.fillRect(px + 17, py + 24, 2, 7);
  g.fillRect(px + 45, py + 24, 2, 7); g.fillRect(px + 54, py + 24, 2, 7);
  litWindow(g, px + 10, py + 24, 7, 7, isLit, sh.litGlow);
  litWindow(g, px + 47, py + 24, 7, 7, isLit, sh.litGlow);
  windowBox(g, px + 9, py + 32, 9, sh);
  windowBox(g, px + 46, py + 32, 9, sh);
  if (sh.pumpkin) { pumpkin(g, px + 16, py + 41); pumpkin(g, px + 43, py + 41); }
  if (sh.snow) {
    snowCap(g, px + 8, py + 1, 48, 3); // ridge snow
    snowCap(g, px + 1, py + 5, 62, 2); // eave snow
    g.fillStyle = "#eef2f6"; g.fillRect(px + 25, py + 46, 14, 1); // snow on the step
  }
}
function drawBarnProp(g, px, py, season, lit) { // 5 wide x ~3.4 tall tiles; big door ~1.6x character height
  const sh = SEASON_HOUSE[season || seasonKey()] || SEASON_HOUSE.summer;
  const isLit = lit !== undefined ? lit : darkness() > 0.15;
  g.fillStyle = "rgba(30,45,25,0.28)"; g.fillRect(px + 2, py + 51, 76, 3); // ground shadow
  g.fillStyle = "#a33327"; g.fillRect(px + 3, py + 16, 74, 38);
  g.fillStyle = "#7c7c84"; g.fillRect(px, py + 5, 80, 12); g.fillRect(px + 7, py + 1, 66, 5);
  g.fillStyle = "#9a9aa2"; g.fillRect(px + 2, py + 7, 76, 2);
  // roof shingles: staggered rows across the grey roof
  g.fillStyle = "#5e5e66";
  for (let r = 0; r < 2; r++) { const y = py + 10 + r * 3; for (let x = px + 3 + (r % 2) * 4; x < px + 76; x += 8) g.fillRect(x, y, 4, 1); }
  // hayloft door in the gable: open with hay showing in summer, shut otherwise
  g.fillStyle = sh.hay ? "#c9a84a" : "#5e1f16";
  g.fillRect(px + 36, py + 8, 8, 8);
  g.strokeStyle = "#4a1a12"; g.lineWidth = 1; g.strokeRect(px + 36.5, py + 8.5, 7, 7);
  if (sh.hay) { g.fillStyle = "#8a6a2a"; g.fillRect(px + 38, py + 12, 4, 1); g.fillRect(px + 37, py + 14, 5, 1); }
  // wood grain: plank lines across the red walls + staggered vertical seams
  g.fillStyle = "#8a2a20";
  for (let y = py + 22; y < py + 52; y += 6) g.fillRect(px + 4, y, 72, 1);
  g.fillStyle = "#7e2a20";
  for (let y = py + 19; y < py + 52; y += 12) { g.fillRect(px + 20, y, 1, 6); g.fillRect(px + 58, y + 6, 1, 6); }
  g.strokeStyle = "#5e1f16"; g.lineWidth = 1; g.strokeRect(px + 3.5, py + 16.5, 73, 37);
  vine(g, px + 5, py + 20, py + 50, sh); // climbing vine on the left wall
  g.fillStyle = "#7e2a20"; g.fillRect(px + 31, py + 19, 18, 35); // the big door
  g.strokeStyle = "#f2ead8"; g.lineWidth = 2;
  g.beginPath(); g.moveTo(px + 31, py + 19); g.lineTo(px + 49, py + 54); g.moveTo(px + 49, py + 19); g.lineTo(px + 31, py + 54); g.stroke();
  // Tile upgrade: strap hinges on the big door + a weathervane on the ridge
  g.fillStyle = "#3a3a40";
  g.fillRect(px + 31, py + 24, 5, 2); g.fillRect(px + 44, py + 24, 5, 2);
  g.fillRect(px + 31, py + 46, 5, 2); g.fillRect(px + 44, py + 46, 5, 2);
  g.fillRect(px + 40, py - 3, 1, 4); // vane pole
  g.fillRect(px + 36, py - 4, 10, 1); // vane arrow
  g.fillRect(px + 45, py - 5, 1, 3); // arrow tail
  g.fillStyle = "#7c2a1e"; g.fillRect(px + 39, py - 6, 3, 2); // the rooster, a proud blob
  standLantern(g, px + 52, py + 30, isLit); // D-048 R4: a lantern beside the big door
  litWindow(g, px + 10, py + 24, 7, 7, isLit, sh.litGlow);
  litWindow(g, px + 63, py + 24, 7, 7, isLit, sh.litGlow);
  // lantern by the big door, glowing at dusk/night
  g.fillStyle = "#3a2a1a"; g.fillRect(px + 53, py + 30, 4, 6);
  if (isLit) {
    g.fillStyle = "rgba(255,190,80," + sh.litGlow + ")"; g.fillRect(px + 51, py + 28, 8, 10);
    g.fillStyle = "#ffd97a"; g.fillRect(px + 54, py + 31, 2, 4);
    // the lantern's light spills onto the doorstep and the field
    g.fillStyle = "rgba(255,190,80,0.16)";
    g.beginPath(); g.ellipse(px + 40, py + 58, 26, 5, 0, 0, 7); g.fill();
    g.fillStyle = "rgba(255,210,120,0.14)";
    g.beginPath(); g.ellipse(px + 40, py + 57, 13, 3, 0, 0, 7); g.fill();
  } else {
    g.fillStyle = "#c9b083"; g.fillRect(px + 54, py + 31, 2, 4);
  }
  // a small wreath hung on the big door's X crossing, seasonal (Pass 19)
  const wr = (season || seasonKey());
  const wrCol = wr === "fall" ? "#d98a2a" : (wr === "winter" ? "#2f6126" : (wr === "spring" ? "#f2a0c0" : "#3e7d33"));
  g.fillStyle = wrCol;
  g.fillRect(px + 38, py + 32, 2, 2); g.fillRect(px + 42, py + 32, 2, 2);
  g.fillRect(px + 36, py + 35, 2, 2); g.fillRect(px + 44, py + 35, 2, 2);
  g.fillRect(px + 38, py + 38, 2, 2); g.fillRect(px + 42, py + 38, 2, 2);
  if (wr === "winter") { g.fillStyle = "#b03a2e"; g.fillRect(px + 39, py + 35, 1, 1); g.fillRect(px + 42, py + 38, 1, 1); }
  if (wr === "spring") { g.fillStyle = "#f2d060"; g.fillRect(px + 38, py + 32, 1, 1); g.fillRect(px + 42, py + 38, 1, 1); }
  if (sh.hay) { // hay bales by the door in summer
    g.fillStyle = "#c9a84a"; g.fillRect(px + 8, py + 44, 10, 7); g.fillRect(px + 12, py + 38, 9, 6);
    g.fillStyle = "#a8842e"; g.fillRect(px + 8, py + 47, 10, 1); g.fillRect(px + 12, py + 41, 9, 1);
  }
  if (sh.pumpkin) { pumpkin(g, px + 12, py + 46); pumpkin(g, px + 60, py + 46); }
  if (sh.snow) {
    snowCap(g, px + 7, py + 1, 66, 3); // ridge snow
    snowCap(g, px, py + 5, 80, 2); // eave snow
    g.fillStyle = "#eef2f6"; g.fillRect(px + 31, py + 52, 18, 2); // snow on the doorstep
  }
}
// World houses (art authored at 96x83, drawn x1.5 into world
// units): ~3 tiles wide x ~2.6 tiles tall, bottom edge on the
// block's south side, roof color by hash.
const ROOF_COLORS = [["#9c5133", "#74381f"], ["#5a6a7e", "#42505f"], ["#4c6a4a", "#38543a"]];
function drawWorldHouseProp(g, px, bottomY, roofIdx, seed) {
  const rc = ROOF_COLORS[roofIdx % ROOF_COLORS.length];
  const sh = SEASON_HOUSE[seasonKey()] || SEASON_HOUSE.summer;
  const isLit = darkness() > 0.15;
  const sd = seed === undefined ? roofIdx : seed;
  g.fillStyle = "rgba(30,45,25,0.28)"; g.fillRect(px + 3, bottomY - 3, 90, 4); // ground shadow
  g.fillStyle = "#f0e4c8"; g.fillRect(px + 6, bottomY - 50, 84, 50); // walls
  g.strokeStyle = "#5a4632"; g.lineWidth = 1; g.strokeRect(px + 6.5, bottomY - 49.5, 83, 49);
  // Tile upgrade: lap siding lines + pale corner boards
  g.fillStyle = "rgba(120,95,60,0.25)";
  for (let y = bottomY - 42; y < bottomY - 4; y += 8) g.fillRect(px + 7, y, 82, 1);
  g.fillStyle = "#e2d2ac"; g.fillRect(px + 6, bottomY - 50, 4, 50); g.fillRect(px + 86, bottomY - 50, 4, 50);
  g.fillStyle = rc[0]; // roof
  g.beginPath();
  g.moveTo(px, bottomY - 50); g.lineTo(px + 10, bottomY - 83);
  g.lineTo(px + 86, bottomY - 83); g.lineTo(px + 96, bottomY - 50);
  g.closePath(); g.fill();
  // shingle rows, clipped to the roof trapezoid
  g.save(); g.clip();
  g.fillStyle = rc[1];
  for (let r = 0; r < 3; r++) { const y = bottomY - 76 + r * 8; for (let x = px + 2 + (r % 2) * 4; x < px + 94; x += 8) g.fillRect(x, y, 4, 1); }
  g.restore();
  g.strokeStyle = "#4a3626"; g.stroke();
  g.fillStyle = rc[1]; g.fillRect(px + 10, bottomY - 83, 76, 4); // ridge
  // Tile upgrade: ridge caps + cream bargeboard tracing the eaves
  g.fillStyle = rc[0];
  for (let x = px + 14; x < px + 84; x += 8) g.fillRect(x, bottomY - 84, 3, 2);
  g.strokeStyle = "#f0e4c8"; g.lineWidth = 2;
  g.beginPath();
  g.moveTo(px + 1, bottomY - 50); g.lineTo(px + 11, bottomY - 81);
  g.moveTo(px + 95, bottomY - 50); g.lineTo(px + 85, bottomY - 81);
  g.stroke();
  // D-048 R7: a small round attic window on the roof slope
  g.fillStyle = "#2a2018"; g.beginPath(); g.arc(px + 48, bottomY - 64, 4, 0, 7); g.fill();
  g.fillStyle = "#f2ead8"; g.fillRect(px + 47, bottomY - 64, 2, 1); g.fillRect(px + 48, bottomY - 65, 1, 3);
  // chimney on the ridge, smoke by season (seed-gated in spring/fall)
  g.fillStyle = "#8a4a3a"; g.fillRect(px + 68, bottomY - 90, 7, 9);
  g.fillStyle = "#6f3520"; g.fillRect(px + 67, bottomY - 91, 9, 2);
  chimneySmoke(g, px + 71, bottomY - 91, sh.smoke, sd);
  vine(g, px + 8, bottomY - 46, bottomY - 4, sh); // climbing vine on the left wall
  // Tile upgrade: a framed door — trim, panels, a little window
  g.fillStyle = "#e2d2ac"; g.fillRect(px + 39, bottomY - 38, 18, 38); // door frame
  g.fillStyle = "#6f3520"; g.fillRect(px + 41, bottomY - 36, 14, 36); // door
  g.fillStyle = "#5a2818"; // panel mouldings
  g.fillRect(px + 44, bottomY - 24, 8, 9); g.fillRect(px + 44, bottomY - 12, 8, 7);
  g.fillStyle = isLit ? "#ffcf4d" : "#cfe0ea"; g.fillRect(px + 45, bottomY - 33, 6, 6); // door window
  g.fillStyle = "#5a4632"; g.fillRect(px + 47, bottomY - 33, 1, 6); g.fillRect(px + 45, bottomY - 30, 6, 1);
  g.fillStyle = "#ffd97a"; g.fillRect(px + 51, bottomY - 19, 2, 2); // knob
  // Tile upgrade: shutters flanking both windows + a porch lantern
  g.fillStyle = "#4c6a4a";
  g.fillRect(px + 11, bottomY - 38, 3, 9); g.fillRect(px + 23, bottomY - 38, 3, 9);
  g.fillRect(px + 70, bottomY - 38, 3, 9); g.fillRect(px + 82, bottomY - 38, 3, 9);
  g.fillStyle = "#38543a";
  for (let y = bottomY - 36; y < bottomY - 30; y += 3) { g.fillRect(px + 11, y, 3, 1); g.fillRect(px + 23, y, 3, 1); g.fillRect(px + 70, y, 3, 1); g.fillRect(px + 82, y, 3, 1); }
  g.fillStyle = "#3a2a1a"; g.fillRect(px + 58, bottomY - 34, 3, 5); // porch lantern
  g.fillStyle = isLit ? "#ffd97a" : "#c9b083"; g.fillRect(px + 59, bottomY - 33, 1, 3);
  litWindow(g, px + 14, bottomY - 38, 9, 9, isLit, sh.litGlow);
  litWindow(g, px + 73, bottomY - 38, 9, 9, isLit, sh.litGlow);
  windowBox(g, px + 13, bottomY - 28, 11, sh);
  windowBox(g, px + 72, bottomY - 28, 11, sh);
  g.fillStyle = "#dcba7e"; g.fillRect(px + 38, bottomY - 2, 20, 2); // step
  if (!sh.snow && !sh.pumpkin) { // Tile upgrade: a flower pot by the step
    g.fillStyle = "#8a4a3a"; g.fillRect(px + 31, bottomY - 5, 5, 4);
    g.fillStyle = "#3e7d33"; g.fillRect(px + 31, bottomY - 7, 5, 2);
    g.fillStyle = "#e86a8a"; g.fillRect(px + 32, bottomY - 8, 2, 2);
  }
  if (sh.pumpkin) { pumpkin(g, px + 28, bottomY - 8); pumpkin(g, px + 62, bottomY - 8); }
  if (sh.snow) {
    snowCap(g, px + 10, bottomY - 83, 76, 3); // ridge snow
    g.strokeStyle = "#eef2f6"; g.lineWidth = 3; // snow tracing the sloped eaves
    g.beginPath();
    g.moveTo(px + 2, bottomY - 51); g.lineTo(px + 11, bottomY - 80);
    g.moveTo(px + 94, bottomY - 51); g.lineTo(px + 85, bottomY - 80);
    g.stroke();
    g.fillStyle = "#eef2f6"; g.fillRect(px + 38, bottomY - 2, 20, 1); // snow on the step
  }
}
// A shop at house scale (D-020): the same 96x83 art box as a world
// house, drawn x1.5 and bottom-anchored on its 3x2 block, but a
// storefront instead of a cottage — flat roof with a parapet and a
// sign band, big shop windows flanking a central door, and a striped
// awning whose colours follow the season (the stands' table). Four
// facade variants by shopIdx; the sign band carries the shop's accent
// with three dots, never text. Lit windows at dusk like the houses;
// snow on the flat roof in winter.
const SHOP_FACADES = [
  { wall: "#b06a4a", trim: "#7e4028", sign: "#3a5a7e" },
  { wall: "#e8dcc0", trim: "#8a7a5a", sign: "#7e3a3a" },
  { wall: "#9ab87a", trim: "#5a7e46", sign: "#3a5a7e" },
  { wall: "#8a9ab0", trim: "#5a6a7e", sign: "#a85a2a" },
];
function drawCommercialProp(g, px, bottomY, shopIdx) {
  const fc = SHOP_FACADES[shopIdx % SHOP_FACADES.length];
  const sn = seasonKey();
  const sh = SEASON_STAND[sn] || SEASON_STAND.summer;
  const isLit = darkness() > 0.15;
  g.fillStyle = "rgba(30,45,25,0.28)"; g.fillRect(px + 3, bottomY - 3, 90, 4); // ground shadow
  g.fillStyle = fc.wall; g.fillRect(px + 6, bottomY - 50, 84, 50); // walls
  g.strokeStyle = fc.trim; g.lineWidth = 1; g.strokeRect(px + 6.5, bottomY - 49.5, 83, 49);
  // Tile upgrade: brick courses worked into the storefront wall
  // (the sign band, awning and windows draw over the top of them)
  g.fillStyle = "rgba(60,40,30,0.18)";
  for (let y = bottomY - 44; y < bottomY - 4; y += 6) g.fillRect(px + 7, y, 82, 1);
  // flat roof: parapet slab + cap, a vent box on top
  g.fillStyle = fc.trim; g.fillRect(px + 4, bottomY - 58, 88, 8);
  g.fillStyle = "#5a6066"; g.fillRect(px + 4, bottomY - 58, 88, 2);
  g.fillStyle = "#8a9096"; g.fillRect(px + 66, bottomY - 66, 12, 8); // vent box
  g.fillStyle = "#6a7076"; g.fillRect(px + 66, bottomY - 67, 12, 2);
  // sign band across the front
  g.fillStyle = fc.sign; g.fillRect(px + 10, bottomY - 48, 76, 8);
  g.fillStyle = "#f2ead8";
  g.fillRect(px + 30, bottomY - 46, 4, 4); g.fillRect(px + 46, bottomY - 46, 4, 4); g.fillRect(px + 62, bottomY - 46, 4, 4);
  g.strokeStyle = "#f2ead8"; g.lineWidth = 1; g.strokeRect(px + 10.5, bottomY - 47.5, 75, 7); // Tile upgrade: sign band border
  // striped awning over the shopfront
  g.fillStyle = sh.awning; g.fillRect(px + 8, bottomY - 38, 80, 6);
  g.fillStyle = sh.stripe;
  for (let x = px + 14; x < px + 86; x += 12) g.fillRect(x, bottomY - 38, 6, 6);
  g.fillStyle = sh.shade; g.fillRect(px + 8, bottomY - 32, 80, 2);
  // Tile upgrade: scalloped awning hem
  g.fillStyle = sh.awning;
  for (let x = px + 10; x < px + 86; x += 10) g.fillRect(x, bottomY - 30, 5, 2);
  // big shop windows flanking a central door
  litWindow(g, px + 12, bottomY - 28, 16, 14, isLit, sh.snow ? "#cfe0ea" : "#ffd97a");
  litWindow(g, px + 68, bottomY - 28, 16, 14, isLit, sh.snow ? "#cfe0ea" : "#ffd97a");
  // Tile upgrade: goods on display behind the glass — a shelf line
  // with jars and boxes silhouetted on it
  g.fillStyle = "rgba(58,42,26,0.55)";
  g.fillRect(px + 13, bottomY - 19, 14, 1); g.fillRect(px + 69, bottomY - 19, 14, 1);
  g.fillRect(px + 15, bottomY - 23, 3, 4); g.fillRect(px + 20, bottomY - 22, 2, 3); g.fillRect(px + 24, bottomY - 23, 3, 4);
  g.fillRect(px + 71, bottomY - 22, 2, 3); g.fillRect(px + 75, bottomY - 23, 3, 4); g.fillRect(px + 80, bottomY - 22, 2, 3);
  g.fillStyle = "#6f4525"; g.fillRect(px + 12, bottomY - 12, 16, 4); // D-048 R6: planter box under the left window
  g.fillStyle = "#3e7d33"; g.fillRect(px + 13, bottomY - 14, 14, 2);
  g.fillStyle = "#b03a2e"; g.fillRect(px + 15, bottomY - 15, 2, 2); g.fillRect(px + 21, bottomY - 15, 2, 2); g.fillRect(px + 25, bottomY - 14, 2, 2);
  g.fillStyle = fc.trim; g.fillRect(px + 41, bottomY - 28, 14, 28); // door
  // Tile upgrade: door glass + a kick plate
  g.fillStyle = isLit ? "#ffcf4d" : "#cfe0ea"; g.fillRect(px + 44, bottomY - 26, 8, 10);
  g.fillStyle = "#5a4632"; g.fillRect(px + 47, bottomY - 26, 1, 10);
  g.fillStyle = "#8a9096"; g.fillRect(px + 42, bottomY - 4, 12, 2);
  g.fillStyle = "#ffd97a"; g.fillRect(px + 51, bottomY - 14, 2, 2); // knob
  // Tile upgrade: delivery crates stacked beside the door
  g.fillStyle = "#8a5a33"; g.fillRect(px + 58, bottomY - 8, 9, 8); g.fillRect(px + 59, bottomY - 14, 7, 6);
  g.fillStyle = "#6f4525"; g.fillRect(px + 58, bottomY - 5, 9, 1); g.fillRect(px + 59, bottomY - 11, 7, 1);
  g.fillStyle = "#dcba7e"; g.fillRect(px + 38, bottomY - 2, 20, 2); // step
  // Tile upgrade: a hanging shop sign at the corner — bracket,
  // chains, and a board with the shop's accent mark (never text)
  g.fillStyle = "#3a2a1a"; g.fillRect(px + 84, bottomY - 40, 8, 2);
  g.fillRect(px + 85, bottomY - 38, 1, 3); g.fillRect(px + 90, bottomY - 38, 1, 3);
  g.fillStyle = fc.sign; g.fillRect(px + 83, bottomY - 35, 11, 9);
  g.strokeStyle = "#f2ead8"; g.lineWidth = 1; g.strokeRect(px + 83.5, bottomY - 34.5, 10, 8);
  g.fillStyle = "#f2ead8"; g.fillRect(px + 87, bottomY - 32, 3, 3);
  if (sh.snow) snowCap(g, px + 4, bottomY - 58, 88, 3); // snow on the flat roof
}
// Seasonal canvas for the wagon bed (Pass 11): the bed is lined with a
// canvas sheet whose pattern changes with the season — open weave in
// summer, leaf-strewn in fall, snow-dusted in winter, flower-patterned
// in spring. The bushes ride on soil over the canvas, so the rescue
// count stays readable in every season.
const SEASON_WAGON = {
  summer: { canvas: "#d9c49a", weave: "#b89e74", accent: "#8a5a30" },
  fall: { canvas: "#c9a86a", weave: "#a5814a", accent: "#d98a2a" },
  winter: { canvas: "#dfe4ea", weave: "#b9c2cc", accent: "#f4f6f8" },
  spring: { canvas: "#d9c49a", weave: "#b89e74", accent: "#f2a0c0" },
};
// One wagon wheel: a metal rim around a wooden wheel, three spokes at
// 120 degrees (so a quarter-turn reads as a different angle) turning
// with the distance travelled, plus a dark hub.
function wagonWheel(g, x, y, ang) {
  g.fillStyle = "#8f959c"; g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill();
  g.fillStyle = "#4a3220"; g.beginPath(); g.arc(x, y, 1.9, 0, 7); g.fill();
  g.strokeStyle = "#c9ccd4"; g.lineWidth = 0.6;
  g.beginPath();
  for (let s = 0; s < 3; s++) {
    const a = ang + s * Math.PI * 2 / 3;
    g.moveTo(x - Math.cos(a) * 1.7, y - Math.sin(a) * 1.7);
    g.lineTo(x + Math.cos(a) * 1.7, y + Math.sin(a) * 1.7);
  }
  g.stroke();
  g.fillStyle = "#2a1c10"; g.beginPath(); g.arc(x, y, 0.7, 0, 7); g.fill();
}
// The wagon Alvin pulls: same 16x14 box and same hitch as before —
// bed, wheels, and the rescued bushes riding in it. New in Pass 11:
// wood-grain planks on the bed, metal-rimmed wheels that turn with the
// distance walked (a pure function of dist, so they can never jump),
// a seasonal canvas lining under a strip of soil the bushes sit in,
// and a gentle per-bush sway in phase with the wagon's wobble.
// season defaults to the live season; dist defaults to 0 (parked);
// dir defaults to the side view — "up"/"down" draws the wagon from
// behind instead. D-027: the rear view is the SHORT end of the bed
// (10 wide in the same 16x14 box, not 16 — the D-025 rear view kept
// the side view's full width, so it read as a side view sliding
// sideways). The tailgate has VERTICAL planks, the axle spans the
// narrow bed with a wheel at each end, and only the middle three
// bushes peek over the top. The hitch shows only on the "down" view,
// where Alvin is below the wagon.
function drawWagon(g, px, py, count, season, dist, dir) {
  const sn = season || seasonKey();
  const sw = SEASON_WAGON[sn] || SEASON_WAGON.summer;
  const d = dist || 0;
  if (dir === "up" || dir === "down") {
    // the rescued bushes, peeking over the tailgate — from behind you
    // see only the middle of the row, three at most, clustered tight
    const n = Math.min(count, 3);
    g.fillStyle = "#3e7d33";
    for (let i = 0; i < n; i++) {
      const sway = 0.4 * Math.sin(d / 13.2 + i * 0.9);
      g.beginPath(); g.arc(px - 3 + i * 3 + sway, py + 1 - (i % 2), 2.2, 0, 7); g.fill();
    }
    if (count > 0) { g.fillStyle = "#4a3a8e"; g.fillRect(px - 1, py, 2, 2); }
    // soil the bushes sit in, just behind the tailgate's top rail
    g.fillStyle = "#5a3a22"; g.fillRect(px - 4, py + 2, 8, 1);
    // canvas lining folded over the tailgate top, seasonal pattern
    g.fillStyle = sw.canvas; g.fillRect(px - 5, py + 3, 10, 2);
    if (sn === "summer") { // open weave: cross-hatch
      g.fillStyle = sw.weave;
      for (let i = -2; i <= 2; i++) g.fillRect(px + i * 2, py + 3, 1, 2);
    } else if (sn === "fall") { // leaves strewn on the canvas
      g.fillStyle = sw.accent;
      g.fillRect(px - 3, py + 3, 2, 1); g.fillRect(px, py + 4, 2, 1); g.fillRect(px + 2, py + 3, 2, 1);
    } else if (sn === "winter") { // snow dusting the canvas
      g.fillStyle = sw.accent;
      g.fillRect(px - 4, py + 3, 3, 1); g.fillRect(px + 1, py + 3, 3, 1);
    } else { // spring: tiny flowers on the canvas
      g.fillStyle = sw.accent;
      g.fillRect(px - 3, py + 4, 1, 1); g.fillRect(px, py + 3, 1, 1); g.fillRect(px + 3, py + 4, 1, 1);
      g.fillStyle = "#f2d060"; g.fillRect(px - 1, py + 3, 1, 1); g.fillRect(px + 2, py + 4, 1, 1);
    }
    // the tailgate: VERTICAL planks with grain, same colours as the side bed
    g.fillStyle = "#8a5a33"; g.fillRect(px - 5, py + 5, 10, 6);
    g.fillStyle = "#6f4525"; g.fillRect(px - 5, py + 8, 10, 1); // mid rail
    g.fillRect(px - 2, py + 6, 1, 4); g.fillRect(px + 1, py + 6, 1, 4); // plank seams
    g.fillStyle = "#7a4a28";
    g.fillRect(px - 4, py + 6, 2, 1); g.fillRect(px, py + 9, 2, 1); g.fillRect(px + 2, py + 6, 2, 1); // grain
    // the axle across the back, and a wheel at each end, turning with
    // the distance walked — the wheel's world radius is 2.5 local *
    // the 3x draw scale = 7.5, same as the side view
    const ang = d / 7.5;
    g.fillStyle = "#4a3220"; g.fillRect(px - 5, py + 10, 10, 2);
    wagonWheel(g, px - 4, py + 11, ang);
    wagonWheel(g, px + 4, py + 11, ang);
    // the hitch: only on the "down" view, where Alvin walks below the
    // wagon and the bar points down toward him; walking up it is on
    // the far side, hidden behind the bed
    if (dir === "down") { g.fillStyle = "#6f4525"; g.fillRect(px - 1, py + 11, 2, 3); }
    return;
  }
  // bed: wood planks with grain (same rects as before)
  g.fillStyle = "#8a5a33"; g.fillRect(px - 8, py + 3, 16, 6);
  g.fillStyle = "#6f4525"; g.fillRect(px - 8, py + 8, 16, 1);
  g.fillRect(px - 3, py + 4, 1, 4); g.fillRect(px + 2, py + 4, 1, 4); // plank seams
  g.fillStyle = "#7a4a28";
  g.fillRect(px - 7, py + 5, 3, 1); g.fillRect(px + 1, py + 6, 3, 1); g.fillRect(px + 4, py + 4, 3, 1); // grain
  // canvas lining across the top of the bed, seasonal pattern
  g.fillStyle = sw.canvas; g.fillRect(px - 8, py + 2, 16, 2);
  if (sn === "summer") { // open weave: cross-hatch
    g.fillStyle = sw.weave;
    for (let i = -3; i <= 3; i++) g.fillRect(px + i * 2, py + 2, 1, 2);
    g.fillRect(px - 8, py + 3, 16, 1);
  } else if (sn === "fall") { // leaves strewn on the canvas
    g.fillStyle = sw.accent;
    g.fillRect(px - 6, py + 2, 2, 1); g.fillRect(px - 1, py + 3, 2, 1); g.fillRect(px + 4, py + 2, 2, 1);
    g.fillStyle = "#b85a2a"; g.fillRect(px - 3, py + 2, 1, 1); g.fillRect(px + 2, py + 3, 1, 1);
  } else if (sn === "winter") { // snow dusting the canvas
    g.fillStyle = sw.accent;
    g.fillRect(px - 7, py + 2, 4, 1); g.fillRect(px - 1, py + 2, 3, 1); g.fillRect(px + 4, py + 2, 3, 1);
  } else { // spring: tiny flowers on the canvas
    g.fillStyle = sw.accent;
    g.fillRect(px - 6, py + 3, 1, 1); g.fillRect(px - 1, py + 2, 1, 1); g.fillRect(px + 4, py + 3, 1, 1);
    g.fillStyle = "#f2d060"; g.fillRect(px - 3, py + 2, 1, 1); g.fillRect(px + 2, py + 3, 1, 1);
  }
  // soil the bushes sit in
  g.fillStyle = "#5a3a22"; g.fillRect(px - 7, py + 1, 14, 2);
  // wheels: metal-rimmed, turning with the distance walked — the
  // wheel's world radius is 2.5 local * the 3x draw scale = 7.5
  const ang = d / 7.5;
  wagonWheel(g, px - 4, py + 11, ang);
  wagonWheel(g, px + 5, py + 11, ang);
  // D-048 R16: a small lantern hung off the bed's end — dark frame by day, warm glow at dusk
  const wLit = darkness() > 0.15;
  if (wLit) { g.fillStyle = "rgba(255,190,80,0.30)"; g.fillRect(px + 7, py + 5, 8, 9); }
  g.fillStyle = "#3a2a1a"; g.fillRect(px + 9, py + 7, 3, 1); g.fillRect(px + 9, py + 11, 3, 1); g.fillRect(px + 9, py + 7, 1, 5); g.fillRect(px + 11, py + 7, 1, 5);
  g.fillStyle = wLit ? "#ffd97a" : "#c9b083"; g.fillRect(px + 10, py + 8, 1, 3);
  // the rescued bushes, same positions as before, swaying gently with
  // the wagon's wobble (a pure function of the distance walked)
  const n = Math.min(count, 6);
  g.fillStyle = "#3e7d33";
  for (let i = 0; i < n; i++) {
    const sway = 0.4 * Math.sin(d / 13.2 + i * 0.9);
    g.beginPath(); g.arc(px - 5 + i * 4 + sway, py + 2 - (i % 2), 2.6, 0, 7); g.fill();
  }
  if (count > 0) { g.fillStyle = "#4a3a8e"; g.fillRect(px - 1, py, 2, 2); }
}
function drawPlantedBush(g, px, py, bush, t, season) {
  const stage = bush.stage;
  const seasonName = season || seasonKey();
  const sb = SEASON_BUSH[seasonName] || SEASON_BUSH.summer;
  const sf = SEASON_FARM[seasonName] || SEASON_FARM.summer; // the mound wears the tilled-soil season
  g.fillStyle = seasonName === "summer" ? "#7a5230" : sf.T.base; g.fillRect(px, py + 12, 16, 4); // soil mound
  g.fillStyle = sf.T.dark; g.fillRect(px, py + 15, 16, 1); // the furrow's shadowed base
  if (stage === 0) { // planted: twigs (snow-dusted in winter)
    g.strokeStyle = sb.cane; g.lineWidth = 1;
    g.beginPath(); g.moveTo(px + 8, py + 13); g.lineTo(px + 6, py + 7); g.moveTo(px + 8, py + 13); g.lineTo(px + 10, py + 6); g.stroke();
    if (sb.snow) bushSnow(g, px + 6, py + 6, 4);
  } else {
    const r = 3 + stage * 1.3;
    const cy = py + 11 - stage;
    if (sb.snow) { // winter: bare canes in the canopy's footprint, snow on top
      g.strokeStyle = sb.cane; g.lineWidth = 1;
      g.beginPath();
      g.moveTo(px + 8, py + 13); g.lineTo(px + 8 - r, cy + 1);
      g.moveTo(px + 8, py + 13); g.lineTo(px + 8, cy - r + 2);
      g.moveTo(px + 8, py + 13); g.lineTo(px + 8 + r, cy + 1);
      g.stroke();
      // snow resting on the cane tips, not a floating bar
      bushSnow(g, px + 8 - r - 1, cy, 3);
      bushSnow(g, px + 7, cy - r + 1, 3);
      bushSnow(g, px + 8 + r - 2, cy, 3);
      if (stage >= 3) { // a few frozen berries still hang on
        bushBerry(g, px + 5, py + 7, sb.frozen, "#eef2f6");
        bushBerry(g, px + 10, py + 9, sb.frozen, "#eef2f6");
      }
    } else {
      // seasonal canopy: dark mass + mid crown, same size as before
      g.fillStyle = sb.leafDark; g.beginPath(); g.arc(px + 8, cy, r + 1.5, 0, 7); g.fill();
      g.fillStyle = sb.leaf; g.beginPath(); g.arc(px + 8, cy - 1, r, 0, 7); g.fill();
      // fruit: the growth stage says how far along the plant is,
      // the season says what time of year it is — spring flowers,
      // summer fruits, fall keeps the last berries.
      if (stage === 2) {
        if (seasonName === "spring" || seasonName === "summer") { g.fillStyle = "#f6f0fa"; g.fillRect(px + 5, py + 7, 2, 2); g.fillRect(px + 10, py + 9, 2, 2); g.fillRect(px + 7, py + 5, 2, 2); }
      } else if (stage === 3) {
        if (seasonName === "spring") {
          bushBlossom(g, px + 5, py + 7, sb.bloom, sb.bloomCore);
          bushBlossom(g, px + 10, py + 9, sb.bloom, sb.bloomCore);
          bushBlossom(g, px + 7, py + 5, sb.bloom, sb.bloomCore);
        } else if (seasonName === "summer") { g.fillStyle = "#7a6ab0"; g.fillRect(px + 5, py + 7, 2, 2); g.fillRect(px + 10, py + 9, 2, 2); }
        else if (seasonName === "fall") { bushBerry(g, px + 7, py + 8, sb.berry, sb.berryHi); }
      } else if (stage === 4) {
        if (seasonName === "spring") {
          bushBlossom(g, px + 5, py + 7, sb.bloom, sb.bloomCore);
          bushBlossom(g, px + 10, py + 9, sb.bloom, sb.bloomCore);
          bushBlossom(g, px + 7, py + 5, sb.bloom, sb.bloomCore);
        } else if (seasonName === "summer") { g.fillStyle = "#3a2f7e"; g.fillRect(px + 4, py + 6, 2, 2); g.fillRect(px + 9, py + 5, 2, 2); g.fillRect(px + 11, py + 9, 2, 2); g.fillRect(px + 6, py + 10, 2, 2); }
        else if (seasonName === "fall") {
          bushBerry(g, px + 5, py + 7, sb.berry, sb.berryHi);
          bushBerry(g, px + 10, py + 9, sb.berry, sb.berryHi);
        }
      }
    }
  }
  if (bush.weeds) { g.fillStyle = "#8a9a3a"; g.fillRect(px + 1, py + 10, 2, 4); g.fillRect(px + 13, py + 9, 2, 5); g.fillRect(px + 6, py + 12, 2, 3); }
  if (bush.needsWater && stage > 0) { g.fillStyle = "#c9b083"; g.fillRect(px + 2, py + 13, 12, 2); }
  if (bush.blanket) { g.fillStyle = "rgba(238,240,244,0.85)"; g.fillRect(px + 2, py + 4, 12, 9); g.fillStyle = "#c9ccd4"; g.fillRect(px + 2, py + 4, 12, 1); }
}
function drawScarecrowProp(g, px, py, season) {
  const sn = season || seasonKey();
  g.fillStyle = "#6f4a26"; g.fillRect(px + 7, py + 4, 2, 12); g.fillRect(px + 2, py + 7, 12, 2);
  g.fillStyle = "#b03a2e"; g.fillRect(px + 4, py + 6, 8, 6);
  g.fillStyle = "#e8c832"; g.beginPath(); g.arc(px + 8, py + 3, 3, 0, 7); g.fill();
  g.fillStyle = "#8a5a33"; g.fillRect(px + 4, py, 8, 2);
  // seasonal touches (Pass 19): a sprig in summer, a patched coat and a
  // gold leaf in fall, snow on the hat and shoulders in winter, a blossom
  // pinned on the shirt in spring. All inside the 16x16 art box.
  if (sn === "fall") {
    g.fillStyle = "#7e2a20"; g.fillRect(px + 9, py + 8, 3, 3); // the patch
    g.fillStyle = "#d98a2a"; g.fillRect(px + 11, py + 1, 2, 1); // leaf on the hat
  } else if (sn === "winter") {
    g.fillStyle = "#eef2f6"; g.fillRect(px + 4, py, 8, 1); // snow on the hat brim
    g.fillRect(px + 4, py + 6, 2, 1); g.fillRect(px + 10, py + 6, 2, 1); // shoulders
  } else if (sn === "spring") {
    g.fillStyle = "#f2a0c0"; g.fillRect(px + 6, py + 8, 2, 2); // blossom on the shirt
    g.fillStyle = "#f2d060"; g.fillRect(px + 6, py + 8, 1, 1);
    g.fillStyle = "#6fae4a"; g.fillRect(px + 11, py + 1, 2, 1); // leaf on the hat
  } else { // summer: a blueberry sprig pinned on the shirt
    g.fillStyle = "#4a3a8e"; g.fillRect(px + 6, py + 8, 1, 1); g.fillRect(px + 8, py + 9, 1, 1);
    g.fillStyle = "#6fae4a"; g.fillRect(px + 7, py + 8, 1, 1);
  }
}
// Seasonal dressing for the endgame field furniture (Pass 19): the
// fence rail and corner posts, the scarecrow's touches above, the
// tasting table's vessels below, and the wreath on the barn's big
// door. Summer is the plain worked field; fall carries gold leaves
// and honey, winter snow and frost, spring blossom.
const SEASON_FIELD = {
  summer: { fence: "#8a6a42", fenceDark: "#6f5230", post: "#7a5a38", accent: "#6fae4a", accentHi: "#a5e878", snow: false },
  fall: { fence: "#8a6a42", fenceDark: "#6f5230", post: "#7a5a38", accent: "#d98a2a", accentHi: "#c96a2e", snow: false },
  winter: { fence: "#9a8a72", fenceDark: "#7a6a52", post: "#8a7a62", accent: "#eef2f6", accentHi: "#d5dde6", snow: true },
  spring: { fence: "#8a6a42", fenceDark: "#6f5230", post: "#7a5a38", accent: "#f2a0c0", accentHi: "#f2d060", snow: false },
};
// The field's tended boundary (Pass 19): corner posts at the four
// corners of the field's tile extent, and a low rail along the front
// (north) edge with a gate gap on the door line, so the field reads
// as tended ground, not raw terrain. Paint only — no collision; the
// player walks through the rail the way they walk past the
// scarecrow. Runs in world space; call it as a y-sorted entity at
// the field's first row so the first-row bushes draw in front of it.
function drawFieldEdge(g, season) {
  const eg = G.endgame;
  if (!eg || !eg.fieldTiles || !eg.fieldTiles.length) return;
  const sn = season || seasonKey();
  const sf = SEASON_FIELD[sn] || SEASON_FIELD.summer;
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const t of eg.fieldTiles) {
    if (t.x < minX) minX = t.x; if (t.x > maxX) maxX = t.x;
    if (t.y < minY) minY = t.y; if (t.y > maxY) maxY = t.y;
  }
  let r0x0 = 1e9, r0x1 = -1e9; // the front row's own extent — the rail spans it, not the ragged bbox
  for (const t of eg.fieldTiles) if (t.y === minY) { if (t.x < r0x0) r0x0 = t.x; if (t.x > r0x1) r0x1 = t.x; }
  const T = 48;
  const post = (wx, wy, tall) => { // a short wooden post, base on the ground
    const h = tall ? 14 : 10;
    g.fillStyle = sf.post; g.fillRect(wx - 2, wy - h, 4, h);
    g.fillStyle = sf.fenceDark; g.fillRect(wx - 2, wy - h, 4, 1);
    if (tall) { g.fillStyle = sf.post; g.fillRect(wx - 1, wy - h - 2, 2, 2); } // ball top
    if (sf.snow) { g.fillStyle = "#eef2f6"; g.fillRect(wx - 2, wy - h - (tall ? 2 : 0), 4, 2); }
  };
  // corner posts, just outside the field's corners so no bush hides them
  post(minX * T - 3, minY * T - 3, false);
  post((maxX + 1) * T + 3, minY * T - 3, false);
  post(minX * T - 3, (maxY + 1) * T + 3, false);
  post((maxX + 1) * T + 3, (maxY + 1) * T + 3, false);
  // the front rail, just north of the first row, with a gate gap on the door line
  const x0 = r0x0 * T, x1 = (r0x1 + 1) * T, y0 = minY * T - 8;
  const gapC = (G.barnTile.x + 1.5) * T, gapW = 96; // the door line, two tiles wide
  const inGap = (x) => x > gapC - gapW / 2 - 4 && x < gapC + gapW / 2 + 4;
  g.fillStyle = sf.fence;
  for (let x = x0; x < x1; x += 2) if (!inGap(x)) g.fillRect(x, y0, 2, 2); // top bar
  g.fillStyle = sf.fenceDark;
  for (let x = x0; x < x1; x += 2) if (!inGap(x)) g.fillRect(x, y0 + 5, 2, 2); // lower bar
  for (let x = x0 + 4; x < x1; x += 14) { // pickets
    if (inGap(x)) continue;
    g.fillRect(x, y0, 2, 7);
  }
  post(gapC - gapW / 2, y0 + 8, true); // gate posts, flanking the gap
  post(gapC + gapW / 2, y0 + 8, true);
  if (darkness() > 0.15) { // D-048 R8: warm lanterns on the gate posts at night
    for (const gx of [gapC - gapW / 2, gapC + gapW / 2]) {
      g.fillStyle = "rgba(255,190,80,0.30)"; g.fillRect(gx - 5, y0 - 12, 10, 12);
      g.fillStyle = "#ffd97a"; g.fillRect(gx - 1, y0 - 8, 2, 3);
      g.fillStyle = "#3a2a1a"; g.fillRect(gx - 2, y0 - 9, 4, 1); g.fillRect(gx - 2, y0 - 5, 4, 1);
    }
  }
  if (sf.snow) { // snow resting on the top bar
    g.fillStyle = "#eef2f6";
    for (let x = x0; x < x1; x += 2) if (!inGap(x)) g.fillRect(x, y0 - 1, 2, 1);
  } else if (sn === "fall") { // gold leaves caught on the top bar
    for (let x = x0 + 8; x < x1; x += 28) {
      if (inGap(x) || hash2(x, minY) / 4294967296 > 0.5) continue;
      g.fillStyle = (hash2(x + 1, minY) / 4294967296 > 0.5) ? sf.accent : sf.accentHi;
      g.fillRect(x, y0 - 1, 2, 1);
    }
  } else if (sn === "spring") { // a blossom sprig tied to the left gate post
    g.fillStyle = sf.accent; g.fillRect(gapC - gapW / 2 - 4, y0 + 1, 2, 2);
    g.fillStyle = sf.accentHi; g.fillRect(gapC - gapW / 2 - 4, y0 + 1, 1, 1);
  }
}
// The winemaking corner (Pass 19): a small tasting table standing
// against the barn wall east of the big door, on the solid spill-row
// tile the player can never stand on — so it reads as furniture,
// not a walk-through prop. The vessels say how far the wine has
// come: step 0, honey and fruit and an empty jug; step 1, the first
// batch in a carboy with one glass of tart wine; step 2, the second
// batch with two glasses of the lovely wine. The shelf below holds
// the season's store. 16x16 art, drawn x3 like the other props.
function drawTastingTable(g, px, py, season, wineStep) {
  const sn = season || seasonKey();
  const sf = SEASON_FIELD[sn] || SEASON_FIELD.summer;
  const step = wineStep || 0;
  g.fillStyle = "rgba(30,45,25,0.28)"; g.fillRect(px + 1, py + 15, 14, 1); // ground shadow
  g.fillStyle = "#7a5a38"; g.fillRect(px + 1, py + 6, 14, 2); // top plank
  g.fillStyle = "#5f452a"; g.fillRect(px + 3, py + 8, 2, 7); g.fillRect(px + 11, py + 8, 2, 7); // legs
  g.fillStyle = "#6f4e30"; g.fillRect(px + 3, py + 12, 10, 1); // shelf
  if (sf.snow) { g.fillStyle = "#eef2f6"; g.fillRect(px + 1, py + 6, 14, 1); } // frost on the rim
  // honey jar, always there, on the right of the top
  g.fillStyle = "#d98a2a"; g.fillRect(px + 13, py + 3, 2, 3);
  g.fillStyle = "#8a5a30"; g.fillRect(px + 13, py + 2, 2, 1);
  g.fillStyle = "#f4d06a"; g.fillRect(px + 13, py + 3, 1, 1);
  if (step === 0) { // no wine yet: an empty jug and a basket of the first fruit
    g.fillStyle = "#a89880"; g.fillRect(px + 5, py + 2, 3, 4); // jug
    g.fillStyle = "#8a6a42"; g.fillRect(px + 5, py + 1, 3, 1);
    g.fillStyle = "#8a5a33"; g.fillRect(px + 9, py + 4, 3, 2); // basket
    g.fillStyle = "#4a3a8e"; g.fillRect(px + 9, py + 3, 1, 1); g.fillRect(px + 11, py + 3, 1, 1);
  } else { // the carboy: dark glass, tall, behind the top
    g.fillStyle = "#2a3a2a"; g.fillRect(px + 9, py, 3, 6);
    g.fillStyle = "#3a4a3a"; g.fillRect(px + 9, py, 1, 6);
    g.fillStyle = "#8a5a30"; g.fillRect(px + 10, py, 1, 1); // cork
    const wine = step === 1 ? "#c98a2a" : "#7e2a3a"; // tart amber, then deep red
    g.fillStyle = "#d8e4ea"; g.fillRect(px + 3, py + 3, 2, 3); // one glass
    g.fillStyle = wine; g.fillRect(px + 3, py + 4, 2, 2);
    if (step === 2) {
      g.fillStyle = "#d8e4ea"; g.fillRect(px + 6, py + 3, 2, 3); // the second glass
      g.fillStyle = wine; g.fillRect(px + 6, py + 4, 2, 2);
    }
  }
  // the season's store, on the shelf below the top
  if (sn === "fall") { // a second honey jar, the autumn store
    g.fillStyle = "#d98a2a"; g.fillRect(px + 6, py + 10, 2, 2);
    g.fillStyle = "#8a5a30"; g.fillRect(px + 6, py + 9, 2, 1);
  } else if (sn === "spring") { // a small vase with a blossom sprig
    g.fillStyle = "#7a9ab0"; g.fillRect(px + 11, py + 9, 2, 3);
    g.fillStyle = sf.accent; g.fillRect(px + 11, py + 7, 2, 2);
    g.fillStyle = sf.accentHi; g.fillRect(px + 11, py + 7, 1, 1);
  } else if (sn === "summer") { // a shallow bowl of blueberries
    g.fillStyle = "#8a5a33"; g.fillRect(px + 5, py + 10, 4, 2);
    g.fillStyle = "#4a3a8e"; g.fillRect(px + 6, py + 9, 1, 1); g.fillRect(px + 8, py + 9, 1, 1);
  } else if (sf.snow) { // a jar of preserves, frosted
    g.fillStyle = "#a83a3a"; g.fillRect(px + 6, py + 10, 2, 2);
    g.fillStyle = "#eef2f6"; g.fillRect(px + 6, py + 9, 2, 1);
  }
}

// ---------------- game state ----------------
const LEAD_KEYS = ["frank", "constance", "jeremiah", "zoey", "lily", "oma"];
const ITEM_META = { // minStand: first stand index that stocks it
  blueberries: { minStand: 0 }, basket: { minStand: 0 }, honey: { minStand: 0 },
  "watering-can": { minStand: 0 }, compost: { minStand: 0 }, lantern: { minStand: 0 },
  shears: { minStand: 1 }, trowel: { minStand: 1 }, seedlings: { minStand: 1 },
  "frost-blanket": { minStand: 2 }, pie: { minStand: 2 }, scarecrow: { minStand: 3 },
};
const PLANT_SPOTS = [ // target tiles for rescue placement (searched outward)
  { x: 684, y: 206 }, { x: 648, y: 214 }, { x: 596, y: 250 }, { x: 548, y: 226 },
  { x: 500, y: 252 }, { x: 462, y: 224 }, { x: 408, y: 246 }, { x: 356, y: 150 },
  { x: 318, y: 232 }, { x: 282, y: 208 }, { x: 250, y: 140 }, { x: 212, y: 252 },
];
const G = {
  mode: "title", worldReady: false, loadError: false,
  tiles: null, cols: 0, rows: 0, startTile: { x: 0, y: 0 }, endTile: { x: 0, y: 0 },
  time: 0, titleSel: 0, selIdx: 0, controlsFrom: "title", pauseSel: 0,
  dialogue: null, choice: null, battle: null, battleFx: 0, shop: null,
  paused: false, registerOpen: false, mapOpen: false, bagOpen: false, bagSel: 0, bagTop: 0, bagMsg: null, intro: null,
  journalOpen: false, journalSec: 0,
  visited: null, _visCell: -1, _visitedVer: 0,
  hasSave: slotHas(1),
  slot: 1, // D-050: the active save slot (1-3); the pref is read just below
  toast: null, areaKey: "", areaToastT: 0,
  // run state (reset by newGame)
  lead: "frank", px: 0, py: 0, face: 1, moving: false, walkPhase: 0,
  trail: [], ax: 0, ay: 0, alvinFrame: 0,
  berries: 8, bag: {}, lv: 1, xp: 0, hp: 20,
  rescues: {}, bosses: { stag: false, barber: false }, arrived: false,
  greeted: {}, // D-042: greeted animals, by id (meta-progress — newGame does NOT reset this)
  run: null, runWon: false, // D-042: the survival run, while one is in progress
  day: 1, clockMin: 8 * 60, playtime: 0, encCooldown: 0, stepAcc: 0,
  restX: 0, restY: 0, endgame: null, forageDay: {},
  sites: [], forage: [], stands: [], thieves: [], animals: [], props: [], houseTile: null, barnTile: null,
  wanderers: [], worldHouses: [], commercial: [], clearTiles: new Set(),
  wild: [], wildFound: {}, wildOrder: [], fullGatherDone: false,
  novel: [], novelFound: {}, novelOrder: [], // D-046: findable plants from the novel (one-time finds, like wild)
  wildlife: null, // D-046: ambient birds / butterflies / fish (never saved — pure time + live bird state)
  faceDir: "down", walkDist: 0, alvinDir: "down", alvinDist: 0, alvinMoving: false,
};
// D-050: the active slot is remembered across sessions (a global
// pref, like the music toggle); hasSave always means "the active
// slot holds a save".
G.slot = readSlotPref();
G.hasSave = slotHas(G.slot);
function alvinMaxHp() { return Math.round(22 + (G.lv - 1) * 8 / 3); } // L1 = 22 (unchanged); +8/3 per level (was +4)
// XP pacing (pass 7): each level costs ~2.2x the old requirement, and
// Alvin's attack bonus grows at 2/3 the old rate (+1/level -> +2/3/level;
// L1 bonus stays +1 so his starting power is unchanged).
function xpNext() { return Math.round((Math.pow(G.lv, 3) / 6 + 4) * 2.2); }
function alvinAtk() { return Math.round(G.lv * 2 / 3); }
function rescuedCount() { return Object.keys(G.rescues).length; }
function wildFoundCount() { return G.wildOrder.length; }
function totalGather() { return rescuedCount() + wildFoundCount(); }
function hasItem(k) { return (G.bag[k] || 0) > 0; }

// ---------------- world ----------------
fetch("data/world.json").then(r => r.json()).then(w => {
  G.tiles = w.tiles; G.cols = w.cols; G.rows = w.rows;
  G.startTile = w.start; G.endTile = w.end;
  placeWorld();
  computeClearings();
  computeWaterKinds();
  G.worldReady = true;
}).catch(() => { G.loadError = true; });

// ---------------- water regions: brooks, ponds, rivers ----------------
// Tile upgrade (Dec 4, 2026): water renders by the SIZE and SHAPE of
// the connected region it belongs to, not one tile at a time. Small
// regions are BROOKS (narrow, shallow, stones, quick flow lines);
// compact blobs are PONDS (calm surface, ripples, lily pads); long or
// sprawling networks are RIVERS (directional current, stronger flow).
// Classified once at load by connected-component analysis of the "~"
// tiles; the atlas reads the per-tile kind + flow axis from the two
// arrays below, so nothing is recomputed per frame. Thresholds: a
// region of <= 10 tiles is a brook; a compact region (bbox fill >=
// 0.45, aspect <= 2.2) is a pond; an extended region (fill < 0.35 or
// aspect >= 2.4) is a river; a short narrow leftover (min bbox side
// <= 3) is a brook; anything else is a pond. Flow axis per tile: the
// axis along which water continues (more water neighbours wins),
// falling back to the region's long axis; ponds have no flow.
const WATER_BROOK = 1, WATER_POND = 2, WATER_RIVER = 3;
function computeWaterKinds() {
  const W = G.cols, H = G.rows, N = W * H;
  const kind = new Uint8Array(N), flow = new Uint8Array(N); // flow: 0 none, 1 horizontal, 2 vertical
  const seen = new Uint8Array(N);
  const isW = (x, y) => x >= 0 && y >= 0 && x < W && y < H && G.tiles[y].charAt(x) === "~";
  const stats = { brooks: 0, ponds: 0, rivers: 0, brookTiles: 0, pondTiles: 0, riverTiles: 0 };
  const stack = [];
  for (let y0 = 0; y0 < H; y0++) for (let x0 = 0; x0 < W; x0++) {
    const sIdx = y0 * W + x0;
    if (seen[sIdx] || !isW(x0, y0)) continue;
    const cells = [];
    let minX = x0, maxX = x0, minY = y0, maxY = y0;
    stack.length = 0; stack.push(sIdx); seen[sIdx] = 1;
    while (stack.length) {
      const cur = stack.pop();
      cells.push(cur);
      const cx = cur % W, cy = (cur / W) | 0;
      if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
      if (isW(cx + 1, cy) && !seen[cur + 1]) { seen[cur + 1] = 1; stack.push(cur + 1); }
      if (isW(cx - 1, cy) && !seen[cur - 1]) { seen[cur - 1] = 1; stack.push(cur - 1); }
      if (isW(cx, cy + 1) && !seen[cur + W]) { seen[cur + W] = 1; stack.push(cur + W); }
      if (isW(cx, cy - 1) && !seen[cur - W]) { seen[cur - W] = 1; stack.push(cur - W); }
    }
    const bw = maxX - minX + 1, bh = maxY - minY + 1, cnt = cells.length;
    const fill = cnt / (bw * bh), L = Math.max(bw, bh), mn = Math.min(bw, bh), asp = L / mn;
    let k;
    if (cnt <= 10) k = WATER_BROOK;
    else if (fill >= 0.45 && asp <= 2.2) k = WATER_POND;
    else if (fill < 0.35 || asp >= 2.4) k = WATER_RIVER;
    else if (mn <= 3) k = WATER_BROOK;
    else k = WATER_POND;
    const regionFlow = bw >= bh ? 1 : 2;
    for (const cur of cells) {
      kind[cur] = k;
      const cx = cur % W, cy = (cur / W) | 0;
      const hN = (isW(cx - 1, cy) ? 1 : 0) + (isW(cx + 1, cy) ? 1 : 0);
      const vN = (isW(cx, cy - 1) ? 1 : 0) + (isW(cx, cy + 1) ? 1 : 0);
      flow[cur] = k === WATER_POND ? 0 : (hN > vN ? 1 : (vN > hN ? 2 : regionFlow));
    }
    if (k === WATER_BROOK) { stats.brooks++; stats.brookTiles += cnt; }
    else if (k === WATER_POND) { stats.ponds++; stats.pondTiles += cnt; }
    else { stats.rivers++; stats.riverTiles += cnt; }
  }
  G.waterKind = kind; G.waterFlow = flow; G.waterStats = stats;
}
function waterKindAt(x, y) {
  return (G.waterKind && x >= 0 && y >= 0 && x < G.cols && y < G.rows) ? G.waterKind[y * G.cols + x] : 0;
}
function waterFlowAt(x, y) {
  return (G.waterFlow && x >= 0 && y >= 0 && x < G.cols && y < G.rows) ? G.waterFlow[y * G.cols + x] : 0;
}

function tileAt(tx, ty) {
  if (!G.tiles || tx < 0 || ty < 0 || tx >= G.cols || ty >= G.rows) return "~";
  return G.tiles[ty].charAt(tx);
}
function propAt(tx, ty) {
  for (const p of G.props) if (tx >= p.x && tx < p.x + p.w && ty >= p.y && ty < p.y + p.h) return p;
  return null;
}
function standAt(tx, ty) {
  for (const s of G.stands) if (tx >= s.x && tx < s.x + 2 && ty === s.y) return s;
  return null;
}
// The tiles a prop's drawn art actually covers, for collision.
// World-house art (~3 x ~2.6 tiles) spills its roof over the row
// above the 3x2 footprint, and the barn's art (~5 x ~3.4 tiles)
// spills over the row below its 5x3 footprint — the spill rows are
// solid too, so a structure is solid on every tile it is drawn
// over. The single opening is the barn's doorstep: the spill-row
// tile in front of the big door. A world house's doorstep — the
// tile in front of its door, just south of the footprint — was
// never part of the footprint and stays walkable; the footprint's
// own bottom-center tile is solid like the rest of the house.
// (The start house's art fits its 4x3 footprint exactly.)
function propSolidRect(p) {
  if (p.kind === "worldhouse") return { x: p.x, y: p.y - 1, w: p.w, h: p.h + 1, door: null };
  if (p.kind === "commercial") return { x: p.x, y: p.y - 1, w: p.w, h: p.h + 1, door: null };
  if (p.kind === "barn") return { x: p.x, y: p.y, w: p.w, h: p.h + 1, door: { x: p.x + 2, y: p.y + p.h } };
  return { x: p.x, y: p.y, w: p.w, h: p.h, door: null };
}
function structSolidAt(tx, ty) {
  for (const p of G.props) {
    const r = propSolidRect(p);
    if (tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h) {
      if (r.door && tx === r.door.x && ty === r.door.y) return false;
      return true;
    }
  }
  return !!standAt(tx, ty);
}
// Tiles carved out of the woodland at placement time (see
// computeClearings): still 'W'/'O' in the grid, but they walk and
// render as shaded forest floor so every target stays reachable
// now that trees block.
function isCleared(tx, ty) {
  return !!G.clearTiles && G.clearTiles.has(ty * G.cols + tx);
}
function isSolidTile(tx, ty) {
  const c = tileAt(tx, ty);
  if (c === "~") return true;
  if ((c === "W" || c === "O") && !isCleared(tx, ty)) return true; // trees block
  if (structSolidAt(tx, ty)) return true;
  for (const s of G.sites) if (!s.done && s.x === tx && s.y === ty) return true;
  if (G.endgame) for (const b of G.endgame.bushes) if (b.x === tx && b.y === ty) return true;
  return false;
}
function findBlock(w, h, cx, cy, maxR, okChars) {
  for (let r = 0; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy; let ok = true;
      for (let yy = 0; yy < h && ok; yy++) for (let xx = 0; xx < w && ok; xx++) {
        if (okChars.indexOf(tileAt(x + xx, y + yy)) < 0) ok = false;
      }
      if (ok) return { x: x, y: y };
    }
  }
  return null;
}
// ---------------- berry thieves (D-038) ----------------
// Fixed posts along the journey west. Each thief watches a radius
// of THIEF_RADIUS tiles around his post; step inside and (D-039)
// he turns and WALKS toward you — a touch slower than you, so
// turning and running outruns him — and only when he catches you
// (within a tile) does the warning sound and the trial begin. Leave
// the radius before he catches you and he gives up and walks back
// to his post. Posts sit ON the carved route ('-' tiles from
// carved_tiles.json's route set), clear of rescue sites (4+ tiles),
// stands (5+ tiles), the house, the barn, and the two boss crossings
// (x=245 stag, x=215 barber), so no thief can ambush a rescue, a
// rest, or a boss moment.
const THIEF_RADIUS = 3; // tiles — visible on screen well before it triggers
const THIEF_CHASE_SPEED = 160; // px/s — just under WALK_SPEED 192 (D-011), so a fleeing player outruns him
const THIEF_CATCH_DIST = TILE; // px — adjacent (within 1 tile) is caught
const THIEF_POSTS = [
  { x: 661, y: 213, face: "right" }, // east stretch, house to LAMPLIGHT
  { x: 575, y: 237, face: "right" }, // between VESPER and GIDEON
  { x: 478, y: 234, face: "right" }, // just east of Midway Stand
  { x: 396, y: 227, face: "right" }, // west of NAOMI
  { x: 300, y: 207, face: "right" }, // AMOS to EDEN leg
  { x: 238, y: 204, face: "right" }, // past the river crossing, PSALM to BERRYHILL
];
// ---------------- farm animals (D-042) ----------------
// Fixed spots, hand-picked on walkable grass/meadow near the route
// (clear of paths, sites, stands, thief posts, the barn field).
// The animals are found by walking, never marked on the map.
// Counts: cow 7, chicken 7, sheep 7, duck 7, goose 6, moose 6 = 40.
// A kind unlocks when a MAJORITY of it has been greeted (Daniel,
// Nov 30) — 4 of 7, 4 of 6 — so the unlock is a hunt, not a sweep.
// D-044 doubled the D-042 twenty (same kinds, same rules, same
// sheets); the new spots came from pick_spots_d044.py.
// D-057 (Daniel, Dec 4): quadrupled again to 160 (28/28/28/28/24/24)
// — the 40 hand-picked spots below stay; the other 120 are placed
// deterministically at load (placeMoreAnimals). The animals are
// drawn at proper scale per kind (ANIMAL_DRAW_H in drawAnimal) and
// they wander a home range around their spawn (updateAnimals).
// Majority thresholds follow the live counts: 15 of 28, 13 of 24.
// ---------- novel plants (D-046) ----------
// Twelve more findable plants, every one named in the novel itself:
// raspberry / blackberry / strawberry / grapevine from Frank's small
// garden plot; forsythia (Oma's bush, its own chapter), rose and
// goldenrod from Oma's garden and the new house; daisy and dandelion
// from the weeding patch; maple and peach from the yard; onion from
// the perennials Frank and Constance planned. They are extra finds
// for the journal — the 96-plant completion count does not change.
// variant: berry (low canes), flower (stems + blooms), tree
// (sapling), shoots (onion), vine (grapevine).
const NOVEL_PLANTS = {
  raspberry: { variant: "berry", berry: "#c94a3a", berryHi: "#e88a6a" },
  blackberry: { variant: "berry", berry: "#3a2a4a", berryHi: "#6a5a8a" },
  strawberry: { variant: "berry", berry: "#d83838", berryHi: "#f08a7a", bloom: true },
  forsythia: { variant: "flower", bloom: "#f2c832", bloomCore: "#c89a1a" },
  rose: { variant: "flower", bloom: "#d86a8a", bloomCore: "#a83a5a" },
  goldenrod: { variant: "flower", bloom: "#e8b820", bloomCore: "#b88a10" },
  daisy: { variant: "flower", bloom: "#f2f2e8", bloomCore: "#f2c832" },
  dandelion: { variant: "flower", bloom: "#f2d020", bloomCore: "#c8a010" },
  maple: { variant: "tree", leaf: "#478f3a", leafDark: "#2f6126" },
  peach: { variant: "tree", leaf: "#e8a8b8", leafDark: "#c87898" },
  onion: { variant: "shoots" },
  grapevine: { variant: "vine", berry: "#6a4a9e", berryHi: "#9a7ac8" },
};
const NOVEL_KINDS = Object.keys(NOVEL_PLANTS);
const ANIMAL_TYPES = ["cow", "chicken", "sheep", "duck", "goose", "moose"];
const ANIMAL_SPOTS = [
  { kind: "duck", x: 679, y: 200 },
  { kind: "chicken", x: 675, y: 193 },
  { kind: "sheep", x: 675, y: 214 },
  { kind: "cow", x: 674, y: 205 },
  { kind: "moose", x: 630, y: 246 },
  { kind: "duck", x: 625, y: 254 },
  { kind: "goose", x: 625, y: 233 },
  { kind: "sheep", x: 624, y: 242 },
  { kind: "goose", x: 575, y: 205 },
  { kind: "moose", x: 575, y: 193 },
  { kind: "chicken", x: 575, y: 217 },
  { kind: "cow", x: 565, y: 205 },
  { kind: "sheep", x: 530, y: 245 },
  { kind: "cow", x: 525, y: 240 },
  { kind: "chicken", x: 525, y: 252 },
  { kind: "duck", x: 524, y: 231 },
  { kind: "duck", x: 472, y: 193 },
  { kind: "sheep", x: 468, y: 205 },
  { kind: "moose", x: 462, y: 193 },
  { kind: "goose", x: 458, y: 205 },
  { kind: "goose", x: 426, y: 242 },
  { kind: "moose", x: 425, y: 227 },
  { kind: "cow", x: 420, y: 236 },
  { kind: "chicken", x: 406, y: 248 },
  { kind: "cow", x: 375, y: 205 },
  { kind: "chicken", x: 375, y: 218 },
  { kind: "duck", x: 375, y: 186 },
  { kind: "sheep", x: 365, y: 205 },
  { kind: "goose", x: 326, y: 250 },
  { kind: "moose", x: 326, y: 232 },
  { kind: "sheep", x: 325, y: 241 },
  { kind: "duck", x: 318, y: 253 },
  { kind: "goose", x: 275, y: 205 },
  { kind: "moose", x: 275, y: 217 },
  { kind: "chicken", x: 275, y: 192 },
  { kind: "cow", x: 265, y: 205 },
  { kind: "duck", x: 231, y: 248 },
  { kind: "cow", x: 227, y: 242 },
  { kind: "sheep", x: 227, y: 232 },
  { kind: "chicken", x: 225, y: 255 },
];
// One animal at tile (x, y); i is its roster index and feeds both
// its id (greeted state keys on it, so the hand-picked 40 keep the
// ids they have always had) and its deterministic wander timing.
// grazeDir faces AWAY from the nearest path tile and homeDir toward
// it — the tell for an un-greeted animal is that it stands with its
// back to the road, grazing (see drawAnimal).
function makeAnimal(kind, x, y, i) {
  const a = {
    id: kind + i, kind: kind, x: x, y: y,
    px: x * TILE + TILE / 2, py: (y + 1) * TILE,
    grazeDir: "up", homeDir: "down", phase: (i * 0.7) % 4,
    // D-057 wander state: home is the spawn tile; the animal ambles
    // inside ANIMAL_HOME_R of it. Ambient only — never saved.
    homeX: x, homeY: y, state: "idle", timer: 0, tx: null, ty: null,
    faceDir: "down", moving: false, distPx: 0,
    seed: (Math.imul(i + 1, 2654435761) >>> 0),
  };
  let best = null, bd = 1e9;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const t = tileAt(x + dx, y + dy);
    if (t === "-" || t === "=") {
      const d = Math.abs(dx) + Math.abs(dy);
      if (d < bd) { bd = d; best = [dx, dy]; }
    }
  }
  if (best) {
    const [dx, dy] = best;
    a.grazeDir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "left" : "right") : (dy > 0 ? "up" : "down");
    a.homeDir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
  }
  a.faceDir = a.grazeDir;
  a.timer = 1 + animalRand(a) * 6 + (i % 5); // staggered first stroll
  return a;
}
// D-057: the full roster. The hand-picked ANIMAL_SPOTS are the first
// 40; the rest are placed at load, deterministically (seeded rng —
// the same world every visit), each kind on its own ground: pasture
// and farmland for cows, sheep and chickens; the water's edge for
// ducks and geese; the woods' edge for moose. Spread through the
// route's farm country, spaced off one another and clear of sites,
// stands, buildings, the barn field, water, roads and paths.
const ANIMAL_TARGETS = { cow: 28, chicken: 28, sheep: 28, duck: 28, goose: 24, moose: 24 };
function placeMoreAnimals() {
  const counts = {};
  for (const a of G.animals) counts[a.kind] = (counts[a.kind] || 0) + 1;
  const rng = mulberry32(20261204);
  const barn = G.barnTile;
  const inFieldZone = (x, y) => x >= barn.x - 19 && x <= barn.x + 22 && y >= barn.y + 3 && y <= barn.y + 31;
  const nearChar = (x, y, ch, r) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (tileAt(x + dx, y + dy) === ch) return true;
    return false;
  };
  const nearPath = (x, y, r) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const t = tileAt(x + dx, y + dy); if (t === "-" || t === "=") return true;
    }
    return false;
  };
  const habitat = (kind, x, y) => {
    const c = tileAt(x, y);
    if (kind === "duck" || kind === "goose") return ".MFS".indexOf(c) >= 0 && nearChar(x, y, "~", 2);
    if (kind === "moose") return ".MS".indexOf(c) >= 0 && (nearChar(x, y, "W", 2) || nearChar(x, y, "O", 2));
    return ".MF".indexOf(c) >= 0; // cow, sheep, chicken: pasture and farmland
  };
  let idx = G.animals.length;
  for (const kind of ANIMAL_TYPES) {
    let need = (ANIMAL_TARGETS[kind] || 0) - (counts[kind] || 0);
    let guard = 0;
    while (need > 0 && guard++ < 40000) {
      const x = 185 + ((rng() * 520) | 0), y = 155 + ((rng() * 150) | 0);
      if (!habitat(kind, x, y)) continue;
      if (isSolidTile(x, y) || inFieldZone(x, y)) continue;
      if (guard < 25000 && !nearPath(x, y, kind === "moose" ? 20 : 14)) continue; // stay in the walked farm country
      const spacing = guard < 20000 ? 4 : 3;
      let ok = true;
      for (const a of G.animals) if (Math.abs(a.x - x) + Math.abs(a.y - y) < spacing) { ok = false; break; }
      if (ok) for (const s of G.sites) if (Math.abs(s.x - x) + Math.abs(s.y - y) < 3) { ok = false; break; }
      if (!ok) continue;
      G.animals.push(makeAnimal(kind, x, y, idx++));
      need--;
    }
  }
}
function placeWorld() {
  const st = G.startTile, en = G.endTile;
  G.props = [];
  // house near start (4x3), barn near end (5x3)
  const house = findBlock(4, 3, st.x - 4, st.y - 4, 14, ".RFMC") || { x: st.x - 4, y: st.y - 4 };
  G.houseTile = { x: house.x, y: house.y, w: 4, h: 3, kind: "house" };
  G.props.push(G.houseTile);
  const barn = findBlock(5, 3, en.x - 2, en.y - 8, 16, ".FMS") || { x: en.x - 2, y: en.y - 8 };
  G.barnTile = { x: barn.x, y: barn.y, w: 5, h: 3, kind: "barn" };
  G.props.push(G.barnTile);
  // stands
  const anchors = [
    { x: st.x - 10, y: st.y + 5, name: "Deerbrook Stand" },
    { x: 470, y: 234, name: "Midway Stand" },
    { x: 268, y: 240, name: "Riverside Stand" },
    { x: 228, y: 258, name: "Berryhill Stand" },
  ];
  G.stands = anchors.map((a, i) => {
    let best = null, bestD = 1e9;
    for (let y = a.y - 14; y <= a.y + 14; y++) for (let x = a.x - 14; x <= a.x + 14; x++) {
      const c = tileAt(x, y), c2 = tileAt(x + 1, y);
      if ("~".indexOf(c) >= 0 || "~".indexOf(c2) >= 0) continue;
      if (propAt(x, y) || propAt(x + 1, y)) continue;
      const d = Math.abs(x - a.x) + Math.abs(y - a.y);
      if (d < bestD) { bestD = d; best = { x: x, y: y }; }
    }
    return { x: best.x, y: best.y, idx: i, name: a.name, visited: false };
  });
  // houses at character scale, scattered over the settled land
  placeWorldHouses();
  // rescue sites
  G.sites = TEXT.plants.map((p, i) => {
    const t = PLANT_SPOTS[i];
    let best = null, bestScore = 1e18;
    for (let y = t.y - 42; y <= t.y + 42; y++) for (let x = t.x - 42; x <= t.x + 42; x++) {
      const c = tileAt(x, y);
      if (".MFOS".indexOf(c) < 0) continue;
      if (structSolidAt(x, y)) continue;
      let nearPath = false;
      for (let dy = -2; dy <= 2 && !nearPath; dy++) for (let dx = -2; dx <= 2; dx++) {
        const n = tileAt(x + dx, y + dy); if (n === "-" || n === "=") { nearPath = true; break; }
      }
      const d = Math.hypot(x - t.x, y - t.y);
      const score = d + (nearPath ? 0 : 30);
      if (score < bestScore) { bestScore = score; best = { x: x, y: y }; }
    }
    return { name: p.name, x: best.x, y: best.y, def: p, done: false };
  });
  // forage brambles: 200 deterministic random nodes, plus the route
  // streams in placeRouteBrambles below (terminus + path-side)
  const rng = mulberry32(20261129);
  G.forage = [];
  let guard = 0;
  while (G.forage.length < 200 && guard++ < 12000) {
    const x = 8 + ((rng() * (G.cols - 16)) | 0), y = 8 + ((rng() * (G.rows - 16)) | 0);
    const c = tileAt(x, y);
    if (".MW".indexOf(c) < 0) continue;
    if (structSolidAt(x, y)) continue;
    let ok = true;
    for (const n of G.forage) if (Math.abs(n.x - x) + Math.abs(n.y - y) < 7) { ok = false; break; }
    if (ok) for (const s of G.sites) if (Math.abs(s.x - x) + Math.abs(s.y - y) < 3) { ok = false; break; }
    if (ok) G.forage.push({ id: G.forage.length, x: x, y: y });
  }
  // wild blueberry plants: 84 one-time gather nodes across the WHOLE
  // map — far edges and wood interiors included; this is what the big
  // map is for. Full completion is 12 named + 84 wild = 96.
  const wrng = mulberry32(19960704);
  G.wild = [];
  let wguard = 0;
  const inFieldZone = (x, y) => x >= barn.x - 19 && x <= barn.x + 22 && y >= barn.y + 3 && y <= barn.y + 31;
  while (G.wild.length < 84 && wguard++ < 60000) {
    const x = 4 + ((wrng() * (G.cols - 8)) | 0), y = 4 + ((wrng() * (G.rows - 8)) | 0);
    const c = tileAt(x, y);
    if (".MWFS".indexOf(c) < 0) continue;
    if (structSolidAt(x, y) || inFieldZone(x, y)) continue;
    if (Math.abs(x - st.x) + Math.abs(y - st.y) < 3) continue;
    let ok = true;
    for (const n of G.wild) if (Math.abs(n.x - x) + Math.abs(n.y - y) < 6) { ok = false; break; }
    if (ok) for (const s of G.sites) if (Math.abs(s.x - x) + Math.abs(s.y - y) < 6) { ok = false; break; }
    if (ok) for (const s of G.stands) if (Math.abs(s.x - x) + Math.abs(s.y - y) < 6) { ok = false; break; }
    if (ok) G.wild.push({ id: G.wild.length, x: x, y: y });
  }
  placeCommercial();
  placeRouteBrambles();
  // berry thieves (D-038): fixed posts; beaten state rides in the save.
  // x/y are the POST (never moves); px/py are the live feet position
  // (D-039: the chase walks him off the post), state is watch/chase/
  // return. px/py/state are visual state only — a fresh load parks
  // every thief back on his post, unbeaten or not.
  G.thieves = THIEF_POSTS.map(p => ({
    x: p.x, y: p.y, face: p.face, homeFace: p.face, beaten: false,
    px: p.x * TILE + TILE / 2, py: (p.y + 1) * TILE, state: "watch", distPx: 0,
  }));
  // farm animals (D-042): fixed spots; greeted state rides in the
  // save, the animals themselves are fixed world furniture like the
  // thieves. grazeDir faces AWAY from the nearest path tile and
  // homeDir toward it — the tell for an un-greeted animal is that it
  // stands with its back to the road, grazing (see drawAnimal).
  // D-057: the 40 spots are the core of the roster now — wander
  // state rides on every animal (makeAnimal), and placeMoreAnimals
  // fills the roster out to 160.
  G.animals = ANIMAL_SPOTS.map((s, i) => makeAnimal(s.kind, s.x, s.y, i));
  placeMoreAnimals();
  // title wanderers
  const keys = LEAD_KEYS.concat(["alvin"]);
  G.wanderers = keys.map((k, i) => ({
    key: k, x: 60 + i * 52, y: 168 + (i % 3) * 22,
    tx: 60 + i * 52, ty: 168 + (i % 3) * 22, wait: i * 40, frame: 0, face: 1, isDog: k === "alvin",
    dir: "down", dist: 0,
  }));
  placeNovelPlants(); // D-046: findable plants from the novel, along the route
  placeWildlife(); // D-046: ambient birds, butterflies, fish — never saved
}
// ---------------- novel plants + ambient wildlife (D-046) ----------------
// Novel plants: 3 fixed spots per kind, deterministic (seeded rng),
// on walkable grass/meadow/wood within 6 of a path tile — along the
// route, so they are actually found while walking. Clear of sites,
// stands, thief posts, boss crossings, the barn field, the house,
// wild/forage nodes, and the animals.
function placeNovelPlants() {
  const rng = mulberry32(20261130);
  G.novel = [];
  const barn = G.barnTile, st = G.startTile;
  const inFieldZone = (x, y) => x >= barn.x - 19 && x <= barn.x + 22 && y >= barn.y + 3 && y <= barn.y + 31;
  const nearPath = (x, y, r) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const t = tileAt(x + dx, y + dy); if (t === "-" || t === "=") return true;
    }
    return false;
  };
  for (const kind of NOVEL_KINDS) {
    let placed = 0, guard = 0;
    while (placed < 3 && guard++ < 4000) {
      const x = 8 + ((rng() * (G.cols - 16)) | 0), y = 8 + ((rng() * (G.rows - 16)) | 0);
      if (".MW".indexOf(tileAt(x, y)) < 0) continue;
      if (structSolidAt(x, y) || inFieldZone(x, y)) continue;
      if (Math.abs(x - st.x) + Math.abs(y - st.y) < 3) continue;
      if (!nearPath(x, y, 6)) continue;
      let ok = true;
      for (const s of G.sites) if (Math.abs(s.x - x) + Math.abs(s.y - y) < 6) { ok = false; break; }
      if (ok) for (const s of G.stands) if (Math.abs(s.x - x) + Math.abs(s.y - y) < 6) { ok = false; break; }
      if (ok) for (const t of G.thieves) if (Math.abs(t.x - x) + Math.abs(t.y - y) < 4) { ok = false; break; }
      if (ok && Math.abs(x - 245) < 6 && Math.abs(y - 195) < 6) ok = false; // stag crossing
      if (ok && Math.abs(x - 215) < 6 && Math.abs(y - 252) < 6) ok = false; // barber crossing
      if (ok) for (const n of G.wild) if (Math.abs(n.x - x) + Math.abs(n.y - y) < 6) { ok = false; break; }
      if (ok) for (const n of G.forage) if (Math.abs(n.x - x) + Math.abs(n.y - y) < 4) { ok = false; break; }
      if (ok) for (const n of G.novel) if (Math.abs(n.x - x) + Math.abs(n.y - y) < 6) { ok = false; break; }
      if (ok) for (const a of G.animals) if (Math.abs(a.x - x) + Math.abs(a.y - y) < 2) { ok = false; break; }
      if (ok) { G.novel.push({ id: G.novel.length, kind: kind, x: x, y: y }); placed++; }
    }
  }
}
// Ambient wildlife: birds that flush as you approach, butterflies
// drifting over meadows, fish jumping in the water near the route.
// No interaction, no battles, no blocking, no systems — the birds
// carry the only live state (perch/fly), and it is never saved;
// butterflies and fish are pure functions of G.time.
function placeWildlife() {
  const rng = mulberry32(20261201);
  const barn = G.barnTile;
  const inFieldZone = (x, y) => x >= barn.x - 19 && x <= barn.x + 22 && y >= barn.y + 3 && y <= barn.y + 31;
  const nearPath = (x, y, r) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const t = tileAt(x + dx, y + dy); if (t === "-" || t === "=") return true;
    }
    return false;
  };
  const clearOf = (x, y, d) => {
    for (const s of G.sites) if (Math.abs(s.x - x) + Math.abs(s.y - y) < d) return false;
    for (const s of G.stands) if (Math.abs(s.x - x) + Math.abs(s.y - y) < d) return false;
    for (const t of G.thieves) if (Math.abs(t.x - x) + Math.abs(t.y - y) < d) return false;
    return true;
  };
  const birds = [];
  let guard = 0;
  while (birds.length < 14 && guard++ < 6000) {
    const x = 8 + ((rng() * (G.cols - 16)) | 0), y = 8 + ((rng() * (G.rows - 16)) | 0);
    if (".M".indexOf(tileAt(x, y)) < 0) continue;
    if (structSolidAt(x, y) || inFieldZone(x, y)) continue;
    if (!nearPath(x, y, 2)) continue;
    if (!clearOf(x, y, 4)) continue;
    if (birds.some(b => Math.abs(b.x - x) + Math.abs(b.y - y) < 12)) continue;
    birds.push({ x: x, y: y, seed: rng(), state: "perch", flyT: 0, fx: x, fy: y, tx: x, ty: y });
  }
  const butterflies = [];
  guard = 0;
  const hues = ["#f2ead8", "#f2c832", "#e89a4a"];
  while (butterflies.length < 16 && guard++ < 6000) {
    const x = 8 + ((rng() * (G.cols - 16)) | 0), y = 8 + ((rng() * (G.rows - 16)) | 0);
    if (tileAt(x, y) !== "M") continue;
    if (!nearPath(x, y, 4)) continue;
    if (!clearOf(x, y, 3)) continue;
    if (butterflies.some(b => Math.abs(b.x - x) + Math.abs(b.y - y) < 8)) continue;
    butterflies.push({ x: x, y: y, seed: rng(), hue: hues[butterflies.length % 3] });
  }
  const fish = [];
  guard = 0;
  while (fish.length < 10 && guard++ < 6000) {
    const x = 8 + ((rng() * (G.cols - 16)) | 0), y = 8 + ((rng() * (G.rows - 16)) | 0);
    if (tileAt(x, y) !== "~") continue;
    if (!nearPath(x, y, 6)) continue;
    if (fish.some(f => Math.abs(f.x - x) + Math.abs(f.y - y) < 4)) continue;
    fish.push({ x: x, y: y, seed: rng() });
  }
  G.wildlife = { birds: birds, butterflies: butterflies, fish: fish };
}
// A bird flushes when the player comes within 2 tiles: it flies off
// to a new perch a few tiles away from the player and settles there.
// The flight is 2.5s; the landing spot must be walkable grass or the
// bird simply lands back where it started.
function updateWildlife(dt) {
  const w = G.wildlife;
  if (!w) return;
  const pt = playerTile();
  for (const b of w.birds) {
    if (b.state === "perch") {
      if (Math.hypot(pt.x - b.x, pt.y - b.y) <= 2) {
        b.state = "fly"; b.flyT = 0; b.fx = b.x; b.fy = b.y;
        const dx = b.x - pt.x, dy = b.y - pt.y;
        const ax = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx || 1) : 0;
        const ay = ax === 0 ? Math.sign(dy || 1) : 0;
        let tx = b.x + ax * 4, ty = b.y + ay * 4;
        if (".MW".indexOf(tileAt(tx, ty)) < 0 || structSolidAt(tx, ty)) { tx = b.x; ty = b.y; }
        b.tx = tx; b.ty = ty;
      }
    } else {
      b.flyT += dt;
      if (b.flyT >= 2.5) { b.x = b.tx; b.y = b.ty; b.state = "perch"; }
    }
  }
}
// Houses at the characters' scale: a 3x2 block of residential (or
// meadow) tiles, dry-footed, with a road or path just south of it.
// Hash-gated and spaced ~6+ tiles apart, capped at 220. Deterministic
// from the grid — no save data. The whole drawn house is solid,
// roof row included (see propSolidRect).
function placeWorldHouses() {
  G.worldHouses = [];
  const rectsHit = (x, y, w, h, grow) => {
    for (const p of G.props) {
      if (x - grow < p.x + p.w && x + w + grow > p.x && y - grow < p.y + p.h && y + h + grow > p.y) return true;
    }
    return false;
  };
  for (let y = 2; y < G.rows - 3 && G.worldHouses.length < 220; y++) {
    for (let x = 2; x < G.cols - 3 && G.worldHouses.length < 220; x++) {
      let ok = true;
      for (let dy = 0; dy < 2 && ok; dy++) for (let dx = 0; dx < 3 && ok; dx++) {
        const c = tileAt(x + dx, y + dy);
        if (c !== "R" && c !== "M") ok = false;
      }
      if (!ok) continue;
      for (let dy = -1; dy <= 2 && ok; dy++) for (let dx = -1; dx <= 3 && ok; dx++) {
        if (tileAt(x + dx, y + dy) === "~") ok = false; // not touching water
      }
      if (!ok) continue;
      let road = false;
      for (let dy = 2; dy <= 3 && !road; dy++) for (let dx = -1; dx <= 3; dx++) {
        const c = tileAt(x + dx, y + dy);
        if (c === "=" || c === "-") { road = true; break; }
      }
      if (!road) continue;
      if (hash2(x * 3 + 11, y * 7 + 5) % 2 !== 0) continue; // hash-select a subset
      for (const h of G.worldHouses) {
        if (Math.max(Math.abs(h.x - x), Math.abs(h.y - y)) < 6) { ok = false; break; }
      }
      if (!ok) continue;
      for (let dy = 0; dy < 2 && ok; dy++) for (let dx = 0; dx < 3 && ok; dx++) {
        if (propAt(x + dx, y + dy) || standAt(x + dx, y + dy)) ok = false;
      }
      for (let dx = 0; dx < 3 && ok; dx++) {
        if (standAt(x + dx, y - 1)) ok = false; // the solid roof row must not swallow a stand
      }
      if (!ok || rectsHit(x, y, 3, 2, 2)) continue; // keep clear of the start house and barn
      const prop = { x: x, y: y, w: 3, h: 2, kind: "worldhouse", roof: hash2(x + 91, y + 47) % 3 };
      G.worldHouses.push(prop);
      G.props.push(prop);
    }
  }
}
// Commercial districts at the characters' scale (D-020): contiguous
// commercial tiles merge into 3x2 shop buildings, one coherent
// building per block, drawn by drawCommercialProp at the same 96x83
// art scale as world houses and spaced the same way (Chebyshev >= 6).
// A block is valid only if its 3x3 solid rect (footprint + roof row
// above) holds no road/path tile (so the guide spine stays clear),
// no site/stand/wild/forage/end tile, nothing in the barn field
// zone, and no overlap with any existing prop's solid rect grown by
// 1. Leftover C tiles stay pavement: the makeTile32 C branch draws
// parking lots, never per-tile dollhouse blocks. Runs after wild,
// before computeClearings, so the clearings BFS treats the new
// footprints as solid like houses. Deterministic from the grid.
function placeCommercial() {
  G.commercial = [];
  const wildSet = new Set(G.wild.map(n => n.x + "," + n.y));
  const forageSet = new Set(G.forage.map(n => n.x + "," + n.y));
  const siteSet = new Set(G.sites.map(s => s.x + "," + s.y));
  const inFieldZone = (x, y) => x >= G.barnTile.x - 19 && x <= G.barnTile.x + 22 && y >= G.barnTile.y + 3 && y <= G.barnTile.y + 31;
  for (let y = 2; y < G.rows - 3 && G.commercial.length < 160; y++) {
    for (let x = 2; x < G.cols - 3 && G.commercial.length < 160; x++) {
      let ok = true;
      for (let dy = 0; dy < 2 && ok; dy++) for (let dx = 0; dx < 3 && ok; dx++) {
        if (tileAt(x + dx, y + dy) !== "C") ok = false;
      }
      if (!ok) continue;
      for (let ty = y - 1; ty <= y + 1 && ok; ty++) for (let tx = x; tx <= x + 2 && ok; tx++) {
        const c = tileAt(tx, ty);
        if (c === "-" || c === "=") ok = false;
        else if (tx === G.endTile.x && ty === G.endTile.y) ok = false;
        else if (inFieldZone(tx, ty)) ok = false;
        else if (propAt(tx, ty) || standAt(tx, ty)) ok = false;
        else if (siteSet.has(tx + "," + ty)) ok = false;
        else if (wildSet.has(tx + "," + ty) || forageSet.has(tx + "," + ty)) ok = false;
      }
      if (!ok) continue;
      for (const p of G.props) {
        const r = propSolidRect(p);
        if (x - 1 < r.x + r.w + 1 && x + 3 + 1 > r.x - 1 && y - 2 < r.y + r.h + 1 && y + 2 + 1 > r.y - 1) { ok = false; break; }
      }
      if (!ok) continue;
      for (const b of G.commercial) {
        if (Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) < 6) { ok = false; break; }
      }
      if (!ok) continue;
      const prop = { x: x, y: y, w: 3, h: 2, kind: "commercial", shop: hash2(x + 31, y + 17) % 4 };
      G.commercial.push(prop);
      G.props.push(prop);
    }
  }
}
// Route brambles (D-018/D-019): brambles along the journey route.
// The journey polyline — house door -> rescue sites westward -> barn
// door — is computable from placed data alone, so the game and the
// placement audit agree on it exactly. (1) Terminus stream: every
// road/path dead end within 15 tiles of the corridor gets a bramble
// on an adjacent eligible tile, unless it is already served (a site,
// stand, wild bush or bramble within 2 tiles), on the map edge, or
// beside water. (2) Path-side stream: '-' path tiles within 12 of
// the corridor, hash-gated 1-in-16, get a bramble beside the path.
// Both run after the random stream and wild, so the random stream's
// first 200 accepted nodes (and their save-file ids) are unchanged;
// the reachable filter in computeClearings drops any of these that
// end up unreachable, as usual. Distances are squared (no hypot),
// so the JS and Python placements agree bit-for-bit.
function placeRouteBrambles() {
  const DIRS4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const houseDoor = { x: G.houseTile.x + 2, y: G.houseTile.y + G.houseTile.h };
  const barnDoor = propSolidRect(G.barnTile).door;
  const wps = [houseDoor].concat(G.sites.slice().sort((a, b) => b.x - a.x).map(s => ({ x: s.x, y: s.y })), [barnDoor]);
  const corridorDist2 = (x, y) => {
    let best = Infinity;
    for (let i = 0; i < wps.length - 1; i++) {
      const ax = wps[i].x, ay = wps[i].y, bx = wps[i + 1].x, by = wps[i + 1].y;
      const vx = bx - ax, vy = by - ay, wx = x - ax, wy = y - ay;
      const L2 = vx * vx + vy * vy;
      const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, (wx * vx + wy * vy) / L2));
      const dx = wx - t * vx, dy = wy - t * vy, d2 = dx * dx + dy * dy;
      if (d2 < best) best = d2;
    }
    return best;
  };
  const wildSet = new Set(G.wild.map(n => n.x + "," + n.y));
  const inFieldZone = (x, y) => x >= G.barnTile.x - 19 && x <= G.barnTile.x + 22 && y >= G.barnTile.y + 3 && y <= G.barnTile.y + 31;
  const brambleOk = (x, y) => {
    if (".MW".indexOf(tileAt(x, y)) < 0) return false;
    if (structSolidAt(x, y)) return false;
    if (inFieldZone(x, y)) return false;
    if (wildSet.has(x + "," + y)) return false;
    for (const s of G.sites) if (Math.abs(s.x - x) + Math.abs(s.y - y) < 3) return false;
    for (const n of G.forage) if (Math.abs(n.x - x) + Math.abs(n.y - y) < 7) return false;
    return true;
  };
  // (1) termini
  const poi = new Set();
  for (const s of G.sites) poi.add(s.x + "," + s.y);
  for (const n of G.wild) poi.add(n.x + "," + n.y);
  for (const n of G.forage) poi.add(n.x + "," + n.y);
  for (const s of G.stands) poi.add(s.x + "," + s.y);
  for (let y = 0; y < G.rows; y++) {
    for (let x = 0; x < G.cols; x++) {
      const c = tileAt(x, y);
      if (c !== "-" && c !== "=") continue;
      let n = 0;
      for (const d of DIRS4) { const nc = tileAt(x + d[0], y + d[1]); if (nc === "-" || nc === "=") n++; }
      if (n !== 1) continue;
      if (corridorDist2(x, y) > 225) continue; // 15^2
      if (x <= 1 || y <= 1 || x >= G.cols - 2 || y >= G.rows - 2) continue;
      let water = false;
      for (const d of DIRS4) if (tileAt(x + d[0], y + d[1]) === "~") water = true;
      if (water) continue;
      let served = false;
      for (const key of poi) {
        const parts = key.split(",");
        if (Math.abs(+parts[0] - x) + Math.abs(+parts[1] - y) <= 2) { served = true; break; }
      }
      if (served) continue;
      for (const d of DIRS4) {
        const nx = x + d[0], ny = y + d[1];
        if (brambleOk(nx, ny)) { G.forage.push({ id: G.forage.length, x: nx, y: ny }); poi.add(nx + "," + ny); break; }
      }
    }
  }
  // (2) path-side: every '-' path tile within 12 of the corridor
  // tries for a bramble beside the path. D-036: the old 1-in-16
  // hash gate starved the route — only ~8% of viewpoints had a
  // bramble in view, on-route no better than off-route, so the
  // brambles Daniel saw near the house never showed up further
  // west. The >=7 separation in brambleOk still spaces them, so
  // the corridor saturates at about one bramble per 7 path tiles
  // instead of one per 16 tries.
  const x0 = Math.min.apply(null, wps.map(w => w.x)) - 13;
  const x1 = Math.max.apply(null, wps.map(w => w.x)) + 13;
  const y0 = Math.min.apply(null, wps.map(w => w.y)) - 13;
  const y1 = Math.max.apply(null, wps.map(w => w.y)) + 13;
  for (let y = Math.max(0, y0); y <= Math.min(G.rows - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(G.cols - 1, x1); x++) {
      if (tileAt(x, y) !== "-") continue;
      if (corridorDist2(x, y) > 144) continue; // 12^2
      for (const d of DIRS4) {
        const nx = x + d[0], ny = y + d[1];
        if (brambleOk(nx, ny)) { G.forage.push({ id: G.forage.length, x: nx, y: ny }); break; }
      }
    }
  }
}
// ---------------- clearings & reachability ----------------
// Trees block (W/O are solid in isSolidTile), so once everything
// is placed we make sure every critical target can still be
// reached on foot from the spawn tile. Any target cut off by
// woodland gets a clearing carved at placement time: the target's
// own tile (a site on a tree tile renders as forest floor under
// its bush) plus a minimal approach — a Dijkstra search from the
// reached region where crossing a tree tile costs 1 and open
// ground is free, so the carved path crosses as few trees as
// possible. Carved tiles stay 'W'/'O' in the grid but walk and
// render as shaded forest floor (isCleared / makeTile32).
// Deterministic: fixed target order, fixed neighbour order,
// strict-improvement relaxation with insertion-ordered ties.
// Forage brambles that still end up unreachable are dropped —
// they are a renewable extra, never a critical target.
function computeClearings() {
  const DIRS4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const W = G.cols, H = G.rows, N = W * H;
  const idx = (x, y) => y * W + x;
  G.clearTiles = new Set();
  // static solids, mirroring isSolidTile: water, structures
  // (spill rows included, doorstep excluded), stands, and the
  // rescue bushes themselves (you interact from alongside them)
  const solid = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (tileAt(x, y) === "~") solid[idx(x, y)] = 1;
  for (const p of G.props) {
    const r = propSolidRect(p);
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      if (r.door && x === r.door.x && y === r.door.y) continue;
      solid[idx(x, y)] = 1;
    }
  }
  for (const s of G.stands) for (let dx = 0; dx < 2; dx++) solid[idx(s.x + dx, s.y)] = 1;
  for (const s of G.sites) solid[idx(s.x, s.y)] = 1;
  const isTree = (x, y) => { const c = tileAt(x, y); return c === "W" || c === "O"; };
  const walkable = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !solid[idx(x, y)] &&
    (!isTree(x, y) || G.clearTiles.has(idx(x, y)));
  const spawn = { x: G.houseTile.x + 2, y: G.houseTile.y + G.houseTile.h };
  const bfs = () => {
    const seen = new Uint8Array(N);
    const q = [idx(spawn.x, spawn.y)];
    seen[q[0]] = 1;
    for (let head = 0; head < q.length; head++) {
      const cur = q[head], cx = cur % W, cy = (cur / W) | 0;
      for (const d of DIRS4) {
        const nx = cx + d[0], ny = cy + d[1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const ni = idx(nx, ny);
        if (!seen[ni] && walkable(nx, ny)) { seen[ni] = 1; q.push(ni); }
      }
    }
    return seen;
  };
  let reached = bfs();
  const reachedAt = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !!reached[idx(x, y)];
  // Carve a minimal-tree path from the reached region to (tx, ty)
  // and refresh the reached set. Returns false only if the tile is
  // sealed off by water/structures alone (nothing carvable).
  const carveTo = (tx, ty) => {
    const dist = new Int32Array(N).fill(-1);
    const prev = new Int32Array(N).fill(-1);
    const heap = []; // [dist, seq, idx] — seq keeps ties deterministic
    let seq = 0;
    const push = (d, i) => {
      heap.push([d, seq++, i]);
      let c = heap.length - 1;
      while (c > 0) {
        const par = (c - 1) >> 1;
        if (heap[par][0] < heap[c][0] || (heap[par][0] === heap[c][0] && heap[par][1] < heap[c][1])) break;
        const t = heap[par]; heap[par] = heap[c]; heap[c] = t; c = par;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let c = 0;
        for (;;) {
          const l = 2 * c + 1, r = l + 1;
          let m = c;
          if (l < heap.length && (heap[l][0] < heap[m][0] || (heap[l][0] === heap[m][0] && heap[l][1] < heap[m][1]))) m = l;
          if (r < heap.length && (heap[r][0] < heap[m][0] || (heap[r][0] === heap[m][0] && heap[r][1] < heap[m][1]))) m = r;
          if (m === c) break;
          const t = heap[m]; heap[m] = heap[c]; heap[c] = t; c = m;
        }
      }
      return top;
    };
    // seed from the frontier: reached tiles beside unreached ground
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = idx(x, y);
      if (!reached[i]) continue;
      for (const d of DIRS4) {
        const nx = x + d[0], ny = y + d[1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        if (!reached[idx(nx, ny)] && !solid[idx(nx, ny)]) { dist[i] = 0; push(0, i); break; }
      }
    }
    const target = idx(tx, ty);
    if (dist[target] === 0) return true;
    while (heap.length) {
      const top = pop();
      const d = top[0], cur = top[2];
      if (d !== dist[cur]) continue;
      if (cur === target) break;
      const cx = cur % W, cy = (cur / W) | 0;
      for (const dd of DIRS4) {
        const nx = cx + dd[0], ny = cy + dd[1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const ni = idx(nx, ny);
        if (solid[ni]) continue;
        const nd = d + ((isTree(nx, ny) && !G.clearTiles.has(ni)) ? 1 : 0);
        if (dist[ni] === -1 || nd < dist[ni]) { dist[ni] = nd; prev[ni] = cur; push(nd, ni); }
      }
    }
    if (dist[target] < 0) return false;
    let cur = target, guard = 0;
    while (cur !== -1 && guard++ < N) {
      if (isTree(cur % W, (cur / W) | 0)) G.clearTiles.add(cur);
      cur = prev[cur];
    }
    reached = bfs();
    return true;
  };
  // rescue sites: you stand alongside the bush (Manhattan 1)
  for (const s of G.sites) {
    if (isTree(s.x, s.y)) G.clearTiles.add(idx(s.x, s.y)); // forest floor under the bush
    if (DIRS4.some(d => reachedAt(s.x + d[0], s.y + d[1]))) continue;
    for (const d of DIRS4) {
      const nx = s.x + d[0], ny = s.y + d[1];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || solid[idx(nx, ny)]) continue;
      if (carveTo(nx, ny)) break;
    }
  }
  // wild plants: you step onto the tile itself
  for (const n of G.wild) {
    if (!reachedAt(n.x, n.y)) carveTo(n.x, n.y);
  }
  // novel plants (D-046): you step onto the tile itself, like wild plants
  for (const n of G.novel) {
    if (!reachedAt(n.x, n.y)) carveTo(n.x, n.y);
  }
  // stands: any tile in the interact box (x-1..x+2, y-1..y+1)
  for (const s of G.stands) {
    let ok = false;
    for (let dy = -1; dy <= 1 && !ok; dy++) for (let dx = -1; dx <= 2 && !ok; dx++)
      if (reachedAt(s.x + dx, s.y + dy)) ok = true;
    if (ok) continue;
    for (let dy = -1; dy <= 1 && !ok; dy++) for (let dx = -1; dx <= 2 && !ok; dx++) {
      const nx = s.x + dx, ny = s.y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || solid[idx(nx, ny)]) continue;
      if (carveTo(nx, ny)) ok = true;
    }
  }
  // the barn land: the end tile itself, and the barn's doorstep
  if (!reachedAt(G.endTile.x, G.endTile.y)) carveTo(G.endTile.x, G.endTile.y);
  const bd = propSolidRect(G.barnTile).door;
  if (bd && !reachedAt(bd.x, bd.y)) carveTo(bd.x, bd.y);
  // forage: keep only what you can stand on or beside
  const before = G.forage.length;
  G.forage = G.forage.filter(n => reachedAt(n.x, n.y) ||
    DIRS4.some(d => reachedAt(n.x + d[0], n.y + d[1])));
  G.forageDropped = before - G.forage.length;
}
function areaKeyAt(tx, ty) {
  const en = G.endTile;
  if (Math.abs(tx - en.x) + Math.abs(ty - en.y) < 16) return "barn";
  if (ty < 118) return "towpath";
  if (tx >= 600) return "deerbrook";
  if (tx >= 440) return "flats";
  if (tx >= 262) return "fields";
  if (tx >= 222) return "crossing";
  return "berryhill";
}

// ---------------- save / load ----------------
// D-050: three save slots. A slot holds one journey; the active
// slot is G.slot (1-3) and every save/load goes through it. The
// music toggle stays global (MUSIC_KEY), and a survival run never
// writes any slot (see saveGame).
function slotKey(n) { return SLOT_KEYS[n - 1]; }
function slotHas(n) { try { return !!localStorage.getItem(slotKey(n)); } catch (e) { return false; } }
// One line of progress, so a player can tell the slots apart at a
// glance. Null when the slot is empty or its save cannot be read.
function slotSummary(n) {
  try {
    const raw = localStorage.getItem(slotKey(n));
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || typeof d !== "object" || typeof d.day !== "number") return null;
    const plants = (d.rescues ? Object.keys(d.rescues).length : 0) + (Array.isArray(d.wild) ? d.wild.length : 0);
    return { day: d.day, plants: plants, berries: d.berries || 0 };
  } catch (e) { return null; }
}
function slotSummaries() { return [1, 2, 3].map(n => ({ slot: n, has: slotHas(n), summary: slotSummary(n) })); }
function readSlotPref() {
  try { const n = +localStorage.getItem(SLOT_PREF_KEY); return n >= 1 && n <= 3 ? n : 1; } catch (e) { return 1; }
}
function setSlot(n) {
  if (n < 1 || n > 3 || n === G.slot) return;
  G.slot = n;
  try { localStorage.setItem(SLOT_PREF_KEY, String(n)); } catch (e) {}
  G.hasSave = slotHas(n);
  // keep the cursor on SAVE SLOT while cycling: the menu grows and
  // shrinks with Continue, so the item's index moves (length - 2)
  G.titleSel = titleItems().length - 2;
}
function saveGame(silent) {
  // D-042: a survival run is one-shot and never writes the journey
  // save — an animal lead must never land in a slot.
  if (G.run) return;
  const data = {
    zoom3: true, // positions saved in 48px-tile world units
    lead: G.lead, px: G.px, py: G.py, berries: G.berries, bag: G.bag,
    lv: G.lv, xp: G.xp, hp: G.hp, rescues: G.rescues, bosses: G.bosses,
    thieves: G.thieves.map(t => t.beaten), // D-038: beaten thieves stay beaten
    greeted: G.greeted, // D-042: greeted animals persist; old saves migrate with none greeted
    arrived: G.arrived, day: G.day, clockMin: G.clockMin, playtime: G.playtime,
    restX: G.restX, restY: G.restY, forageDay: G.forageDay,
    wild: G.wildOrder, fullGather: G.fullGatherDone ? 1 : 0,
    novel: G.novelOrder, // D-046: found novel-plant node ids; kinds derive from them
    visited: visitedToB64(),
    standsVisited: G.stands.map(s => s.visited),
    endgame: G.endgame ? {
      day: G.endgame.day, totalHarvested: G.endgame.totalHarvested,
      wineStep: G.endgame.wineStep, longTending: G.endgame.longTending,
      seedlingsPlanted: G.endgame.seedlingsPlanted, scarecrowPlaced: G.endgame.scarecrowPlaced,
      bushes: G.endgame.bushes.map(b => ({ name: b.name, x: b.x, y: b.y, stage: b.stage, needsWater: b.needsWater, weeds: b.weeds, blanket: b.blanket, unnamed: !!b.unnamed, wildId: b.wildId != null ? b.wildId : null })),
    } : null,
  };
  try { localStorage.setItem(slotKey(G.slot), JSON.stringify(data)); } catch (e) {}
  G.hasSave = true;
  if (!silent) toast(TEXT.world.savedGame);
}
function loadGame(slot) {
  const n = slot || G.slot;
  let d = null;
  try { d = JSON.parse(localStorage.getItem(slotKey(n))); } catch (e) {}
  if (!d) return false;
  if (!d.zoom3) { // migrate older saves: zoom2 positions were 32px-tile
    // units (x1.5 into 48px units); pre-zoom saves were 16px units (x3)
    const f = d.zoom2 ? 1.5 : 3;
    d.px *= f; d.py *= f; d.restX = (d.restX || 0) * f; d.restY = (d.restY || 0) * f;
  }
  G.lead = d.lead; G.px = d.px; G.py = d.py; G.berries = d.berries; G.bag = d.bag || {};
  // D-042: a run never saves, so a save should never carry an animal
  // lead — but if one ever does, fall back to Frank rather than
  // loading a cow into the journey.
  if (!LEAD_KEYS.includes(G.lead)) G.lead = "frank";
  // D-050: greetings are meta-progress (D-042) — a load merges,
  // never ungreet: an animal greeted in another slot stays greeted.
  G.greeted = Object.assign({}, d.greeted || {}, G.greeted);
  G.lv = d.lv; G.xp = d.xp; G.hp = d.hp; G.rescues = d.rescues || {};
  G.bosses = d.bosses || { stag: false, barber: false };
  G.arrived = !!d.arrived; G.day = d.day || 1; G.clockMin = d.clockMin || 480;
  G.playtime = d.playtime || 0; G.restX = d.restX; G.restY = d.restY;
  G.forageDay = d.forageDay || {};
  G.wildOrder = d.wild || []; // old saves migrate with an empty gather
  G.wildFound = {};
  for (const id of G.wildOrder) G.wildFound[id] = true;
  G.fullGatherDone = !!d.fullGather;
  // D-046: novel-plant finds ride in the save as node ids; old saves
  // carry none and migrate with nothing found.
  G.novelOrder = d.novel || [];
  G.novelFound = {};
  for (const id of G.novelOrder) G.novelFound[id] = true;
  // Explored-fog cells for the valley map. Old saves carry none:
  // migrate by lighting the ground around home and around wherever
  // the player was standing when the save was made.
  if (d.visited) visitedFromB64(d.visited);
  else {
    ensureVisited();
    revealAround(G.startTile.x, G.startTile.y, 2);
    revealAround(Math.floor(G.px / TILE), Math.floor(G.py / TILE), 2);
  }
  G._visCell = -1;
  (d.standsVisited || []).forEach((v, i) => { if (G.stands[i]) G.stands[i].visited = v; });
  // D-038: beaten thieves stay beaten across loads; old saves carry
  // no thieves field and migrate with every thief present, unbeaten.
  (d.thieves || []).forEach((v, i) => { if (G.thieves[i]) G.thieves[i].beaten = !!v; });
  // D-039: the chase is live state, never saved — a load parks every
  // thief back on his post, watching, whatever he was doing when the
  // save was made.
  for (const t of G.thieves) {
    t.px = t.x * TILE + TILE / 2; t.py = (t.y + 1) * TILE;
    t.state = "watch"; t.face = t.homeFace; t.distPx = 0;
  }
  for (const s of G.sites) s.done = !!G.rescues[s.name];
  if (d.endgame) {
    G.endgame = {
      day: d.endgame.day, totalHarvested: d.endgame.totalHarvested,
      wineStep: d.endgame.wineStep, longTending: d.endgame.longTending,
      seedlingsPlanted: d.endgame.seedlingsPlanted || 0, scarecrowPlaced: !!d.endgame.scarecrowPlaced,
      bushes: d.endgame.bushes,
    };
    G.endgame.fieldTiles = fieldTilesList(); // deterministic from the grid
  }
  G.trail = [];
  // Collision changed in fix pass 6 (trees and full structures are
  // solid now): a position saved by an older build can sit inside a
  // tile that blocks today. If the restored spot — or the rest
  // spot Alvin wakes you at — is inside something solid, step out
  // to the nearest tile with a free collision box.
  const unstick = (x, y) => {
    if (!boxSolid(x, y)) return [x, y];
    const ctx0 = Math.floor(x / TILE), cty0 = Math.floor(y / TILE);
    for (let r = 0; r <= 40; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = (ctx0 + dx) * TILE + 24, ny = (cty0 + dy) * TILE + 47;
        if (!boxSolid(nx, ny)) return [nx, ny];
      }
    }
    return [x, y];
  };
  [G.px, G.py] = unstick(G.px, G.py);
  [G.restX, G.restY] = unstick(G.restX, G.restY);
  // Alvin's position is never saved — his place is always "beside
  // the player" — so a load must re-seat him, the way newGame, the
  // run start, and the battle-loss wake all do. Without this he kept
  // the fresh-page default (0, 0) and updateAlvin walked him in from
  // the top-left corner of the world ("he shows up eventually").
  // Routed through unstick: if the spot beside the player is inside
  // something solid, he steps out to the nearest free tile instead.
  [G.ax, G.ay] = unstick(G.px - 54, G.py);
  G.alvinDir = "down"; G.alvinDist = 0; G.alvinMoving = false;
  // D-050: a successful load makes the loaded slot the active one.
  G.slot = n;
  try { localStorage.setItem(SLOT_PREF_KEY, String(n)); } catch (e) {}
  G.hasSave = true;
  return true;
}
function newGame(lead) {
  G.lead = lead;
  G.run = null; G.runWon = false; // D-042: a fresh journey is not a run (greetings are NOT reset — they are meta-progress)
  const hx = G.houseTile.x + 2, hy = G.houseTile.y + G.houseTile.h;
  G.px = hx * TILE + 24; G.py = hy * TILE + 42;
  G.restX = G.px; G.restY = G.py;
  G.berries = 8; G.bag = { "watering-can": 1 };
  G.lv = 1; G.xp = 0; G.hp = alvinMaxHp();
  G.rescues = {}; G.bosses = { stag: false, barber: false };
  G.arrived = false; G.day = 1; G.clockMin = 8 * 60; G.playtime = 0;
  G.endgame = null; G.forageDay = {};
  G.wildFound = {}; G.wildOrder = []; G.fullGatherDone = false;
  G.novelFound = {}; G.novelOrder = []; // D-046: a new journey finds the book's plants fresh
  G.faceDir = "down"; G.walkDist = 0; G.alvinDir = "down"; G.alvinDist = 0; G.alvinMoving = false;
  for (const s of G.sites) s.done = false;
  for (const s of G.stands) s.visited = false;
  for (const t of G.thieves) { // D-038/D-039: a new game meets every thief fresh, back on his post
    t.beaten = false; t.px = t.x * TILE + TILE / 2; t.py = (t.y + 1) * TILE;
    t.state = "watch"; t.face = t.homeFace; t.distPx = 0;
  }
  G.trail = []; G.ax = G.px - 54; G.ay = G.py;
  G.visited = null; ensureVisited(); G._visCell = -1; // fresh map fog
  revealAround(Math.floor(G.px / TILE), Math.floor(G.py / TILE), 1);
  G.mode = "play";
  saveGame(true);
  startDialogue(TEXT.leads[lead].intro.slice(), null);
}
function toast(text, ms) {
  G.toast = { text: text, until: G.time + (ms || 2600) };
}

// ---------------- explored fog + the valley map ----------------
// The pause-menu map tracks where the player has walked on a coarse
// grid (MAP_CELL tiles per cell). The set lives in memory as a byte
// array and rides in the save as a base64 bitset (~1 KB).
const MAP_CELL = 8;
function mapCellDims() {
  return { cw: Math.max(1, Math.ceil(G.cols / MAP_CELL)), ch: Math.max(1, Math.ceil(G.rows / MAP_CELL)) };
}
function ensureVisited() {
  if (!G.visited) { const d = mapCellDims(); G.visited = new Uint8Array(d.cw * d.ch); }
  return G.visited;
}
function revealCell(cx, cy) {
  const d = mapCellDims();
  if (cx < 0 || cy < 0 || cx >= d.cw || cy >= d.ch) return;
  const i = cy * d.cw + cx;
  if (!G.visited[i]) { G.visited[i] = 1; G._visitedVer++; }
}
function revealAround(tx, ty, r) {
  ensureVisited();
  const cx = Math.floor(tx / MAP_CELL), cy = Math.floor(ty / MAP_CELL);
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) revealCell(x, y);
}
function markVisited(tx, ty) {
  const d = mapCellDims();
  const c = Math.floor(ty / MAP_CELL) * d.cw + Math.floor(tx / MAP_CELL);
  if (c === G._visCell) return; // same cell as last frame: nothing new
  G._visCell = c;
  revealAround(tx, ty, 1); // your cell and its neighbours
}
function visitedToB64() {
  if (!G.visited) return "";
  const d = mapCellDims(), n = d.cw * d.ch;
  const bytes = new Uint8Array(Math.ceil(n / 8));
  for (let i = 0; i < n; i++) if (G.visited[i]) bytes[i >> 3] |= 1 << (i & 7);
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return btoa(s);
}
function visitedFromB64(b64) {
  const d = mapCellDims(), n = d.cw * d.ch;
  const v = new Uint8Array(n);
  if (b64) {
    try {
      const bin = atob(b64);
      for (let i = 0; i < n; i++) v[i] = ((bin.charCodeAt(i >> 3) || 0) >> (i & 7)) & 1;
    } catch (e) { /* corrupt fog: start dark, it re-lights as you walk */ }
  }
  G.visited = v;
  G._visitedVer++;
}
// The whole valley rendered once from the tile grid (2px per tile),
// then a fog composite baked over it: unexplored cells go dark. The
// composite is re-baked only when the visited set changes.
const MAP_COLORS = {
  ".": "#3f9e33", "F": "#8a5a30", "M": "#54b843", "R": "#57b846",
  "C": "#9aa0a4", "W": "#1d5c24", "S": "#6da344", "O": "#2f7d2c",
  "~": "#2b83f0", "=": "#d9c48f", "-": "#e0c184", "T": "#7a5230",
};
// Seasonal map colours (Pass 18): the pause-menu map was summer-locked.
// Summer keeps MAP_COLORS exactly; the other seasons re-tint from the
// atlas tables (grass/road/water/farm/tree) so the map matches the world
// you walk. Residential and scrub follow the grass tones; commercial
// grey barely moves (rooftops don't season). The stand marker stays
// gold, amber in fall.
const SEASON_MAP = {
  fall: {
    ".": "#cfa844", "M": "#dcbb58", "F": "#96683a", "T": "#96683a",
    "W": "#5c4a22", "O": "#5c4a22", "~": "#2f7fd6", "=": "#d9b878",
    "-": "#e3c184", "R": "#9c7c2e", "C": "#9aa0a4", "S": "#ab8c33",
    stand: "#e8a83c",
  },
  winter: {
    ".": "#a9bfa6", "M": "#b3c8ae", "F": "#a08a6e", "T": "#97826a",
    "W": "#7e9a80", "O": "#7e9a80", "~": "#7fa8c8", "=": "#d8cbb2",
    "-": "#ddcfb4", "R": "#7e9a80", "C": "#a8b0b8", "S": "#8aa585",
    stand: "#e8c832",
  },
  spring: {
    ".": "#7ed957", "M": "#8ce06a", "F": "#7a4e2e", "T": "#7a5230",
    "W": "#2a7a30", "O": "#2a7a30", "~": "#3a90f0", "=": "#cbb384",
    "-": "#d3b57e", "R": "#46a848", "C": "#9aa0a4", "S": "#57b957",
    stand: "#e8c832",
  },
};
function mapSeasonColors() {
  const s = seasonKey();
  if (s === "summer") return MAP_COLORS;
  return SEASON_MAP[s] || MAP_COLORS;
}
let MAP_CANVAS = null, MAP_FOG_CANVAS = null, MAP_FOG_VER = -1, MAP_SEASON = null;
function ensureMapCanvas() {
  // the season rides with the bake: a loaded endgame save in fall
  // re-bakes the map in fall colours, and the fog re-bakes over it
  const s = seasonKey();
  if (MAP_CANVAS && MAP_SEASON === s) return MAP_CANVAS;
  if (!G.tiles) return MAP_CANVAS;
  const c = document.createElement("canvas");
  c.width = G.cols * 2; c.height = G.rows * 2;
  const g = c.getContext("2d");
  const mc = mapSeasonColors();
  for (let y = 0; y < G.rows; y++) for (let x = 0; x < G.cols; x++) {
    g.fillStyle = mc[G.tiles[y].charAt(x)] || "#3f9e33";
    g.fillRect(x * 2, y * 2, 2, 2);
  }
  MAP_CANVAS = c; MAP_SEASON = s;
  MAP_FOG_CANVAS = null; MAP_FOG_VER = -1;
  return c;
}
function ensureMapFog() {
  const base = ensureMapCanvas();
  if (!base) return null;
  if (MAP_FOG_CANVAS && MAP_FOG_VER === G._visitedVer) return MAP_FOG_CANVAS;
  const c = document.createElement("canvas");
  c.width = base.width; c.height = base.height;
  const g = c.getContext("2d");
  g.drawImage(base, 0, 0);
  if (G.visited) {
    const d = mapCellDims();
    g.fillStyle = "rgba(7,11,7,0.87)";
    for (let cy = 0; cy < d.ch; cy++) for (let cx = 0; cx < d.cw; cx++) {
      if (!G.visited[cy * d.cw + cx]) g.fillRect(cx * MAP_CELL * 2, cy * MAP_CELL * 2, MAP_CELL * 2, MAP_CELL * 2);
    }
  }
  MAP_FOG_CANVAS = c; MAP_FOG_VER = G._visitedVer;
  return c;
}
function mapFitRect(maxW, maxH) { // screen/stage px per tile + extents
  const s = Math.min(maxW / G.cols, maxH / G.rows);
  return { s: s, w: G.cols * s, h: G.rows * s };
}
function drawMap() {
  ctx.fillStyle = "#101410"; ctx.fillRect(0, 0, VW, VH);
  drawText(TEXT.map.heading, VW / 2, 8, 15, "#ffd97a", "center");
  const fog = ensureMapFog();
  if (fog) {
    const fit = mapFitRect(VW - 20, VH - 64 - 96); // room below for the shop list (D-030)
    const ox = (VW - fit.w) / 2, oy = (VH - fit.h) / 2 - 6;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(fog, ox, oy, fit.w, fit.h);
    ctx.imageSmoothingEnabled = false;
    ctx.strokeStyle = "#cdbf9f"; ctx.lineWidth = 1;
    ctx.strokeRect(ox - 0.5, oy - 0.5, fit.w + 1, fit.h + 1);
    const MX = tx => ox + tx * fit.s, MY = ty => oy + ty * fit.s;
    // area names: context that shows even over the fog, kept faint
    const label = (tx, ty, str, size) => {
      ctx.globalAlpha = 0.62;
      drawText(str, MX(tx) + 1, MY(ty) + 1, size || 11, "#0c140a", "center");
      drawText(str, MX(tx), MY(ty), size || 11, "#f2ead8", "center");
      ctx.globalAlpha = 1;
    };
    // Deerbrook sits up and clear of the HOME glyph (D-007: at
    // (712,168) the area name landed on top of the HOME label)
    label(712, 120, TEXT.areas.deerbrook);
    label(430, 52, TEXT.areas.towpath);
    label(520, 336, TEXT.areas.flats);
    // The Long Fields rides low so it clears The Flats (D-007: the
    // two labels touched at the corner at (348,352))
    label(348, 372, TEXT.areas.fields);
    // Pass 20: at phone width the three western labels piled into
    // one stack — River Crossing and Berryhill sat 12px apart with
    // overlapping x-runs, Berryhill and The Long Fields 8px apart.
    // Crossing rides 18 tiles north onto open grass and Berryhill
    // 16 tiles south onto open meadow, so at 360px the gaps are
    // ~27px and ~28px; Berryhill and The Long Fields now share a
    // row but never overlap in x (a 21px gap between them).
    label(242, 304, TEXT.areas.crossing);
    label(108, 368, TEXT.areas.berryhill);
    // home + barn markers: little drawn glyphs, always visible
    const glyph = (tx, ty, body, roof, str) => {
      const x = MX(tx), y = MY(ty);
      ctx.fillStyle = roof;
      ctx.beginPath(); ctx.moveTo(x - 6, y - 2); ctx.lineTo(x, y - 8); ctx.lineTo(x + 6, y - 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = body; ctx.fillRect(x - 4.5, y - 2, 9, 7);
      ctx.strokeStyle = "#141a10"; ctx.lineWidth = 1; ctx.strokeRect(x - 4.5, y - 2, 9, 7);
      ctx.globalAlpha = 0.85;
      drawText(str, x + 9, y - 5, 10, "#f2ead8");
      ctx.globalAlpha = 1;
    };
    if (G.houseTile) glyph(G.houseTile.x + 2, G.houseTile.y + 2, "#f0e4c8", "#9c5133", TEXT.map.house);
    if (G.barnTile) glyph(G.barnTile.x + 2, G.barnTile.y + 1, "#a33327", "#7c7c84", TEXT.areas.barn);
    // stands appear always (D-030): visited stands are solid gold,
    // unvisited ones a hollow gold outline, so a shop can be found
    // without wandering to it first. The barn shop rides the same
    // marker, offset from the barn glyph so it never covers it.
    const standCol = mapSeasonColors().stand || "#e8c832";
    for (const s of G.stands) {
      const x = MX(s.x + 1), y = MY(s.y);
      if (s.visited) { ctx.fillStyle = standCol; ctx.fillRect(x - 2.5, y - 2.5, 5, 5); }
      else { ctx.strokeStyle = standCol; ctx.lineWidth = 1.5; ctx.strokeRect(x - 2.5, y - 2.5, 5, 5); }
      ctx.strokeStyle = "#141a10"; ctx.lineWidth = 1; ctx.strokeRect(x - 2.5, y - 2.5, 5, 5);
    }
    if (G.barnTile) {
      const x = MX(G.barnTile.x + 2) + 10, y = MY(G.barnTile.y + 1) + 8;
      ctx.fillStyle = standCol; ctx.fillRect(x - 2.5, y - 2.5, 5, 5);
      ctx.strokeStyle = "#141a10"; ctx.lineWidth = 1; ctx.strokeRect(x - 2.5, y - 2.5, 5, 5);
    }
    // D-030 ext: ALL twelve named plants are marked — rescued ones
    // a solid purple dot, not-yet-rescued a hollow purple ring — so
    // the map shows where the work still is. (Gold squares are shops.)
    for (const s of G.sites) {
      const x = MX(s.x), y = MY(s.y);
      if (s.done) { ctx.fillStyle = "#7a5fd0"; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 7); ctx.fill(); }
      else { ctx.strokeStyle = "#7a5fd0"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 7); ctx.stroke(); }
    }
    // you are here — the ring pulses gently instead of blinking on and off (D-048 R32)
    {
      const pt = playerTile();
      const x = MX(pt.x), y = MY(pt.y);
      const pr = 5 + Math.sin(G.time / 300) * 1.5;
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, pr, 0, 7); ctx.stroke();
      ctx.fillStyle = "#4a3a8e";
      ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 7); ctx.fill();
      drawText(TEXT.map.you, clamp(x, 24, VW - 24), y - 15, 10, "#ffffff", "center");
    }
    // shop list (D-030): every shop, west to east, with its area —
    // the map is also a directory, so no shop needs wandering to find.
    const shopEntries = G.stands.map(s => ({ x: s.x, name: s.name, area: TEXT.areas[areaKeyAt(s.x, s.y)] || "" }));
    if (G.barnTile) shopEntries.push({ x: G.barnTile.x, name: TEXT.map.barnShop, area: TEXT.areas.barn });
    shopEntries.sort((a, b) => a.x - b.x);
    const listTop = oy + fit.h + 14;
    drawText(TEXT.map.shops, VW / 2, listTop, 11, "#ffd97a", "center");
    shopEntries.forEach((e, i) => {
      drawText("◆ " + e.name + " — " + e.area, VW / 2, listTop + 16 + i * 13, 11, "#f2ead8", "center");
    });
  }
  // legend: step the size down until the line fits; if it still
  // won't fit at 8px, wrap to two lines (D-007: the tail "B: back"
  // was clipped at the screen edge on a phone)
  let lsize = 10;
  ctx.font = "bold " + lsize + "px 'Courier New', monospace";
  while (ctx.measureText(TEXT.map.legend).width > VW - 12 && lsize > 8) {
    lsize -= 0.5;
    ctx.font = "bold " + lsize + "px 'Courier New', monospace";
  }
  if (ctx.measureText(TEXT.map.legend).width <= VW - 12) {
    drawText(TEXT.map.legend, VW / 2, VH - 22, lsize, "#cdbf9f", "center");
  } else {
    // D-030 ext: the legend grew past two lines — draw up to three,
    // bottom-anchored so the last line always lands at VH-22 and
    // "B: back" is never the line that gets cut.
    const lmc = Math.max(10, Math.floor((VW - 12) / (lsize * 0.6)));
    const lines = wrapText(TEXT.map.legend, lmc).slice(0, 3);
    lines.forEach((ln, i) =>
      drawText(ln, VW / 2, VH - 22 - (lines.length - 1 - i) * 12, lsize, "#cdbf9f", "center"));
  }
}

// ---------------- dialogue & choice ----------------
function startDialogue(lines, onDone) {
  if (!lines || !lines.length) { if (onDone) onDone(); return; }
  G.dialogue = { lines: lines.slice(), i: 0, chars: 0, page: 0, onDone: onDone || null };
}
function advanceDialogue() {
  const d = G.dialogue; if (!d) return;
  const pages = textPages(d.lines[d.i], dialogueWrapChars());
  if (d.page === undefined) d.page = 0;
  if (d.page >= pages.length) d.page = pages.length - 1;
  const pageText = pages[d.page];
  if (d.chars < pageText.length) { d.chars = pageText.length; return; }
  if (d.page < pages.length - 1) { d.page++; d.chars = 0; return; }
  d.i++; d.page = 0; d.chars = 0;
  if (d.i >= d.lines.length) { G.dialogue = null; if (d.onDone) d.onDone(); }
}
function startChoice(prompt, options, onPick) {
  G.choice = { prompt: prompt, options: options, sel: 0, onPick: onPick };
}
// One shared choice handler: the play update and the title both
// use it, so a Yes/No on the title (the slot-overwrite confirm,
// D-050) behaves exactly like one in the field.
function updateChoiceInput() {
  const c = G.choice; if (!c) return false;
  if (Input.up()) c.sel = (c.sel + c.options.length - 1) % c.options.length;
  if (Input.down()) c.sel = (c.sel + 1) % c.options.length;
  if (Input.confirm()) { const idx = c.sel; G.choice = null; c.onPick(idx); }
  if (Input.back()) { G.choice = null; }
  return true;
}
function wrapText(text, maxChars) {
  const words = text.split(" "); const lines = []; let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > maxChars && cur) { lines.push(cur); cur = w; }
    else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}
// Split an entry into pages of at most 3 wrapped lines at the given
// width. The dialogue/intro boxes only ever render 3 lines, so a long
// entry must PAGE through the box instead of silently dropping its
// tail: a press completes the current page, the next press turns the
// page, and only the last page advances to the next entry. (Before
// this, a line that wrapped to 4-5 lines on a phone showed only its
// first 3 lines, and the press that should have revealed the rest
// advanced instead — Daniel, Nov 29, 2026.)
function textPages(text, maxChars) {
  const lines = wrapText(text, maxChars);
  const pages = [];
  for (let i = 0; i < lines.length; i += 3) pages.push(lines.slice(i, i + 3).join(" "));
  return pages.length ? pages : [""];
}
// The wrap width the intro dialogue box and the play dialogue box use,
// factored out so the advance logic and the renderer always agree.
function introWrapChars() {
  const v = stageView();
  const w = Math.min(448, (v.x1 - v.x0) - 32);
  // -3 reserves the box's bottom-right corner for the ▼ prompt, so
  // the arrow can never sit on a line's tail (D-007: 4 intro lines
  // wrapped long enough to reach it)
  return clamp(Math.floor((w - 24) / 7.2), 24, 56) - 3;
}
function dialogueWrapChars() {
  const w = Math.min(VW - 16, 620);
  // -3 reserves the bottom-right corner for the ▼ prompt (D-007:
  // 7 dialogue lines wrapped long enough to reach it)
  return clamp(Math.floor((w - 24) / 7.2), 24, 54) - 3;
}

// ---------------- rescues ----------------
function startRescue(site) {
  const def = site.def;
  if (def.type === "battle") {
    startDialogue(def.find, () => {
      startBattle(def.foe, { onWin: () => {
        completeRescue(site);
        startDialogue(def.done, null);
      } });
    });
  } else {
    startDialogue(def.find, () => tendStep(site, 0));
  }
}
function tendStep(site, step) {
  const def = site.def;
  if (step >= def.tend.length) { completeRescue(site); return; }
  const t = def.tend[step];
  startChoice(t.prompt, [t.good, TEXT.tend.lookAwhile, TEXT.tend.leaveNow], idx => {
    if (idx === 0) {
      if (/water/i.test(t.good) && !hasItem("watering-can")) {
        toast(TEXT.tend.noCan);
        tendStep(site, step);
        return;
      }
      toast(t.done);
      if (step + 1 >= def.tend.length) completeRescue(site);
      else tendStep(site, step + 1);
    } else if (idx === 1) {
      startDialogue([def.find[0]], () => tendStep(site, step));
    }
  });
}
function completeRescue(site) {
  site.done = true;
  G.rescues[site.name] = true;
  saveGame(true);
  toast(fmt(TEXT.register.rescuedToast, { name: site.name, n: rescuedCount(), count: TEXT.register.count }), 3200);
}
function collectWild(n) {
  G.wildFound[n.id] = true;
  G.wildOrder.push(n.id);
  const total = totalGather();
  if (total >= 96) G.fullGatherDone = true;
  saveGame(true);
  if (total >= 96 && G.fullGatherDone) {
    startDialogue(TEXT.wild.fullGather, null); // the 96th: one special moment, once
  } else {
    toast(fmt(TEXT.wild.collected, { n: total }), 2800);
  }
}
// Novel plants (D-046): one-time finds, like wild plants, but they
// count for the journal, not the 96. The first find of a kind shows
// its journal note as a single dialogue line; later finds of the
// same kind are just a toast.
function novelKindsFound() {
  const kinds = {};
  for (const id of G.novelOrder) { const n = G.novel[id]; if (n) kinds[n.kind] = true; }
  return kinds;
}
function collectNovel(n) {
  G.novelFound[n.id] = true;
  G.novelOrder.push(n.id);
  saveGame(true);
  const def = TEXT.journal.novel[n.kind];
  const first = G.novelOrder.filter(id => G.novel[id] && G.novel[id].kind === n.kind).length === 1;
  if (first) startDialogue([def.note], null);
  else toast(fmt(TEXT.journal.novelAgain, { name: def.name }));
}

// ---------------- interactions ----------------
function playerTile() { return { x: Math.floor(G.px / TILE), y: Math.floor(G.py / TILE) }; }
function tryInteract() {
  const pt = playerTile();
  const near = (x, y, d) => Math.abs(x - pt.x) + Math.abs(y - pt.y) <= d;
  // farm animals (D-042) are checked first: they stand in the open
  // field, and the talk key greets them. In a survival run this is
  // the ONLY interaction — no berries, no rescues, no shops.
  for (const a of G.animals) {
    if (Math.abs(a.x - pt.x) <= 1 && Math.abs(a.y - pt.y) <= 1) return greetAnimal(a);
  }
  if (G.run) return;
  // endgame bushes
  if (G.endgame) {
    for (const b of G.endgame.bushes) if (near(b.x, b.y, 1)) { tendBush(b); return; }
  }
  // rescue sites
  for (const s of G.sites) if (!s.done && near(s.x, s.y, 1)) { startRescue(s); return; }
  // forage
  for (const n of G.forage) {
    if (Math.abs(n.x - pt.x) + Math.abs(n.y - pt.y) <= 1) {
      if (G.forageDay[n.id] === G.day) { toast(TEXT.world.forageEmpty); return; }
      let amt = 3 + ((Math.random() * 5) | 0);
      if (G.lead === "jeremiah") amt = Math.round(amt * 1.5);
      if (G.lead === "lily") amt += 2;
      G.berries += amt; G.forageDay[n.id] = G.day;
      toast(fmt(TEXT.world.forageGot, { n: amt }));
      return;
    }
  }
  // stands
  for (const s of G.stands) {
    if (pt.y >= s.y - 1 && pt.y <= s.y + 1 && pt.x >= s.x - 1 && pt.x <= s.x + 2) { openShop(s.idx, false); return; }
  }
  // house
  const h = G.houseTile;
  if (pt.x >= h.x - 1 && pt.x <= h.x + h.w && pt.y >= h.y - 1 && pt.y <= h.y + h.h) {
    G.hp = alvinMaxHp(); G.restX = G.px; G.restY = G.py;
    toast(TEXT.world.houseRest, 3200); saveGame(true); return;
  }
  // barn
  const b = G.barnTile;
  if (pt.x >= b.x - 1 && pt.x <= b.x + b.w && pt.y >= b.y - 1 && pt.y <= b.y + b.h) {
    if (!G.arrived) { toast(TEXT.world.barnLocked, 3200); return; }
    barnMenu(); return;
  }
}
function restAtBarn() {
  G.hp = alvinMaxHp(); G.restX = G.px; G.restY = G.py;
  toast(TEXT.world.barnRest, 3000); saveGame(true);
}

// ---------------- movement & world update ----------------
function boxSolid(nx, ny) {
  const x0 = Math.floor((nx - 9) / TILE), x1 = Math.floor((nx + 9) / TILE);
  const y0 = Math.floor((ny - 12) / TILE), y1 = Math.floor(ny / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++)
    if (isSolidTile(tx, ty)) return true;
  return false;
}
// ---------------- berry thieves: the chase (D-039) ----------------
// The thief's face for a travel direction, four-way like the player.
function thiefFaceFor(dx, dy) {
  return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "left" : "right") : (dy < 0 ? "up" : "down");
}
// Step the thief toward (tx, ty) in world px at chase speed, never
// through a solid tile — the player's own model (free pixels,
// axis-separated, boxSolid per axis), so houses, water, trees, and
// rescue bushes all block him exactly as they block you. stopAt is
// how close he is allowed to get to the target: the chase stops a
// tile short of the player (the catch fires there), the walk home
// stops on the post. Returns true when he is there (within 2px).
function moveThiefToward(t, tx, ty, dt, stopAt) {
  const dx = tx - t.px, dy = ty - t.py;
  const d = Math.hypot(dx, dy);
  // Arrived = within half a pixel of the stop distance. The slack
  // MUST match the catch check's slack (THIEF_CATCH_DIST + 0.5):
  // a looser arrival than the catch left a dead zone where the thief
  // stopped just short of the player and never caught him.
  if (d <= stopAt + 0.5) return true;
  const step = Math.min(THIEF_CHASE_SPEED * dt, d - stopAt);
  const ox = t.px, oy = t.py; // D-040: the walk cycle runs on distance actually walked
  const nx = t.px + dx / d * step, ny = t.py + dy / d * step;
  let moved = false;
  if (Math.abs(nx - t.px) > 0.001 && !boxSolid(nx, t.py)) { t.px = nx; moved = true; }
  if (Math.abs(ny - t.py) > 0.001 && !boxSolid(t.px, ny)) { t.py = ny; moved = true; }
  if (!moved) {
    // Direct step fully blocked (a corner pocket): sidestep
    // perpendicular to the direct line, either way, to slide around
    // the obstacle. If that is blocked too he waits where he stands
    // — the catch still fires if you walk up to him, and he never
    // clips through a wall to reach you.
    const px = -dy / d * step, py = dx / d * step;
    if (!boxSolid(t.px + px, t.py + py)) { t.px += px; t.py += py; moved = true; }
    else if (!boxSolid(t.px - px, t.py - py)) { t.px -= px; t.py -= py; moved = true; }
  }
  if (moved) {
    t.face = thiefFaceFor(dx, dy);
    t.distPx = (t.distPx || 0) + Math.hypot(t.px - ox, t.py - oy);
  }
  return false;
}
// One thief's chase state, run from updatePlay (so it only ever runs
// while the world is live: update() never calls updatePlay while a
// menu, dialogue, shop, or battle is up, and the caller gates on the
// 8s post-battle grace exactly like D-038's detection did).
// watch: at his post; the player inside the post's radius starts the
//   chase from wherever he stands (also restarts one after a return).
// chase: walks toward the player; the player leaving the post's
//   radius makes him give up (return); reaching the player (within a
//   tile) sounds the warning and starts the trial, exactly as D-038.
//   The chase is over once the trial starts, so he is marked for
//   return: win and he is beaten (never drawn again); lose or run
//   and he walks home once the grace expires.
// return: walks home; on arrival he snaps to the post and resumes
//   his watch, facing the way he faced when placed.
function updateThief(t, dt) {
  const pt = playerTile();
  const postDist = Math.hypot(pt.x - t.x, pt.y - t.y); // tiles, from the post
  if (t.state === "watch" || t.state === "return") {
    if (postDist <= THIEF_RADIUS) {
      t.state = "chase";
      t.face = thiefFaceFor(G.px - t.px, G.py - t.py);
      return;
    }
    if (t.state === "return") {
      const hx = t.x * TILE + TILE / 2, hy = (t.y + 1) * TILE;
      if (moveThiefToward(t, hx, hy, dt, 0)) {
        t.px = hx; t.py = hy; t.state = "watch"; t.face = t.homeFace;
      }
    }
    if (t.state === "watch") { // D-048 R17: a watching thief scans the road — his facing drifts to its mirror and back on a slow cycle
      t.face = Math.sin(G.time / 2600 + t.x * 1.3) > 0 ? t.homeFace
        : (t.homeFace === "left" ? "right" : t.homeFace === "right" ? "left" : t.homeFace);
    }
    return;
  }
  // state === "chase"
  if (postDist > THIEF_RADIUS) { t.state = "return"; return; }
  moveThiefToward(t, G.px, G.py, dt, THIEF_CATCH_DIST);
  // Caught: within a tile (plus the half-pixel arrival slack — see
  // moveThiefToward — so the thief's stop point and the catch agree).
  if (Math.hypot(G.px - t.px, G.py - t.py) <= THIEF_CATCH_DIST + 0.5) {
    t.face = thiefFaceFor(G.px - t.px, G.py - t.py);
    t.state = "return"; // the chase is over; the trial decides the rest
    // D-043: in a run Frank isn't there to speak — the thief's spot
    // line stands alone, and the trial is the animal's alone.
    const spot = G.run ? TEXT.thieves.spot.slice(0, 1) : TEXT.thieves.spot.slice();
    startDialogue(spot, () => startBattle("thief", {
      onWin: () => { t.beaten = true; saveGame(true); startDialogue(TEXT.thieves.beaten.slice(), null); },
    }));
  }
}
function updatePlay(dt) {
  G.playtime += dt;
  // clock & day cycle
  const prevDay = G.day;
  G.clockMin += dt * 2.4;
  if (G.clockMin >= 1440) {
    G.clockMin -= 1440;
    if (!G.endgame) { G.day++; toast(TEXT.world.newDay, 3000); }
  }
  if (G.encCooldown > 0) G.encCooldown -= dt;
  // dialogue / choice take precedence
  if (G.dialogue) {
    const d = G.dialogue;
    const dp = textPages(d.lines[d.i], dialogueWrapChars());
    G.dialogue.chars += dt * 55;
    if (G.dialogue.chars > dp[Math.min(d.page || 0, dp.length - 1)].length) G.dialogue.chars = dp[Math.min(d.page || 0, dp.length - 1)].length; // cap: "complete" stays exact
    if (Input.confirm()) advanceDialogue();
    // B backs out of dialogue, like every other UI in the game (choice,
    // shop, battle submenu, map, register all answer back() — dialogue
    // was the one place that ignored it, so the touch B button and the
    // X key did nothing while a dialogue box was open). Closing early
    // still fires onDone, exactly as if A had been pressed through the
    // remaining lines: no game consequence is skipped, only the text.
    if (Input.back()) { G.dialogue = null; if (d.onDone) d.onDone(); }
    return;
  }
  if (G.choice) { updateChoiceInput(); return; }
  if (G.battle) {
    // Encounter flash first: the world (and all input) freezes while
    // the transition plays; the battle only starts updating after it.
    if (G.battleFx > 0) { G.battleFx -= dt; return; }
    updateBattle(dt); return;
  }
  if (G.shop) { updateShop(dt); return; }
  if (G.paused || G.registerOpen) return;
  // movement
  const v = Input.moveVec();
  const speed = WALK_SPEED * (G.lead === "zoey" ? 1.3 : 1);
  let dx = v.x * speed * dt, dy = v.y * speed * dt;
  G.moving = (dx !== 0 || dy !== 0);
  const prevTx = Math.floor(G.px / TILE);
  if (dx !== 0 && !boxSolid(G.px + dx, G.py)) G.px += dx; else dx = 0;
  if (dy !== 0 && !boxSolid(G.px, G.py + dy)) G.py += dy; else dy = 0;
  if (v.x < -0.1) G.face = -1; else if (v.x > 0.1) G.face = 1;
  if (v.x !== 0 || v.y !== 0) { // four-way facing for the walk sheets (kept when idle)
    if (Math.abs(v.x) > Math.abs(v.y)) G.faceDir = v.x < 0 ? "left" : "right";
    else G.faceDir = v.y < 0 ? "up" : "down";
  }
  if (G.moving) G.walkPhase += dt * 9; else G.walkPhase = 0;
  const movedDist = Math.hypot(G.px - (G._lpx || G.px), G.py - (G._lpy || G.py));
  G.walkDist += movedDist;
  // Alvin trail
  G.trail.unshift({ x: G.px, y: G.py });
  if (G.trail.length > 120) G.trail.pop();
  // D-049: in a survival run there is no Alvin and no wagon — the
  // animal walks alone, so Alvin does not trail it.
  if (!G.run) updateAlvin(dt);
  // area toast
  const pt = playerTile();
  const ak = areaKeyAt(pt.x, pt.y);
  if (ak !== G.areaKey) {
    G.areaKey = ak;
    if (G.playtime > 2) { G.areaToastT = G.time + 2400; }
  }
  markVisited(pt.x, pt.y); // light the map fog around wherever you walk
  // boss triggers (westward crossings)
  // D-043: in a run the boss scenes use the animal's lines (no Frank,
  // no wagon, no twelve bushes); the Barber's after lines are already
  // Frank-free, so the run reuses them.
  const tx = Math.floor(G.px / TILE);
  if (!G.bosses.stag && prevTx > 245 && tx <= 245) {
    const kind = G.run && G.run.animal;
    const before = G.run ? TEXT.bosses.stag.beforeRun.map(l => fmt(l, { kind: kind })) : TEXT.bosses.stag.before;
    const after = G.run ? TEXT.bosses.stag.afterRun : TEXT.bosses.stag.after;
    startDialogue(before, () => startBattle("stag", {
      boss: true, onWin: () => { G.bosses.stag = true; saveGame(true); startDialogue(after, null); },
    }));
  }
  if (!G.bosses.barber && prevTx > 215 && tx <= 215) {
    const kind = G.run && G.run.animal;
    const before = G.run ? TEXT.bosses.barber.beforeRun.map(l => fmt(l, { kind: kind })) : TEXT.bosses.barber.before;
    startDialogue(before, () => startBattle("barber", {
      boss: true, onWin: () => { G.bosses.barber = true; saveGame(true); startDialogue(TEXT.bosses.barber.after, null); },
    }));
  }
  // berry thieves (D-038/D-039): a thief whose radius you step
  // inside turns and WALKS toward you (D-039 — he used to warn and
  // start the trial on the spot); the trial only starts when he
  // catches you, and he gives up and walks home if you leave the
  // radius first. Gated like random encounters — never while a menu,
  // dialogue, shop, or battle is up (update returns early for all of
  // those, and a boss trigger above can set dialogue in this same
  // frame), and never right after a battle: encCooldown covers the
  // boss crossings, so a stag or barber win can't chain straight
  // into a thief. Win and he stays beaten, lose and you wake at the
  // last rest (endBattleFlag). updateThief holds the state machine.
  if (!G.arrived && G.encCooldown <= 0 && !G.dialogue) {
    for (const t of G.thieves) {
      if (t.beaten) continue;
      updateThief(t, dt);
    }
  }
  // arrival — in a run, reaching the barn IS the win (D-042)
  if (Math.hypot(pt.x - G.endTile.x, pt.y - G.endTile.y) <= 6) {
    if (G.run) { if (!G.runWon) runWin(); }
    else if (!G.arrived) doArrival();
  }
  // wild plants: step onto one to dig it up (no interruption) —
  // not in a run: a run collects no berries
  if (!G.run) for (const n of G.wild) {
    if (!G.wildFound[n.id] && n.x === pt.x && n.y === pt.y) { collectWild(n); break; }
  }
  // novel plants from the book (D-046): step onto one to find it — not in a run
  if (!G.run) for (const n of G.novel) {
    if (!G.novelFound[n.id] && n.x === pt.x && n.y === pt.y) { collectNovel(n); break; }
  }
  // bramble eating (D-043): in a run the animal eats bramble berries
  // to heal — no currency is paid, the berries are food. Walk within
  // a tile of a bramble (the same reach as the journey's Z-forage)
  // and, if hurt, it eats: +8 HP, once per bramble per run (a run is
  // one day, and G.forageDay gates per day). At full HP it leaves the
  // berries alone — no toast, no waste, the bramble waits for later.
  // The journey's forage is untouched: it still pays berries through
  // tryInteract, and this block never runs outside a run.
  if (G.run && G.hp < animalMaxHp()) {
    for (const n of G.forage) {
      if (G.forageDay[n.id] === G.day) continue;
      if (Math.abs(n.x - pt.x) + Math.abs(n.y - pt.y) <= 1) {
        G.forageDay[n.id] = G.day;
        G.hp = Math.min(animalMaxHp(), G.hp + BRAMBLE_HEAL);
        toast(fmt(TEXT.run.eatBramble, { kind: TEXT.animals[G.run.animal].name.toLowerCase(), n: BRAMBLE_HEAL }), 2600);
        break;
      }
    }
  }
  updateWildlife(dt); // ambient birds flush as you approach; butterflies and fish are pure time
  updateAnimals(dt); // D-057: the farm herd ambles its home ranges
  // random encounters
  if (G.moving && !G.arrived && G.encCooldown <= 0) {
    const terr = tileAt(pt.x, pt.y);
    if (".MWFS".indexOf(terr) >= 0) {
      G.stepAcc += movedDist;
      if (G.stepAcc > TILE) {
        G.stepAcc = 0;
        if (Math.random() < 0.016) startRandomBattle(pt);
      }
    }
  }
  G._lpx = G.px; G._lpy = G.py;
  // interact
  if (Input.confirm()) tryInteract();
}
// ---------------- the wagon's trail (D-027) ----------------
// Alvin's centre, in world units: his walk sheet draws ~39 tall at
// 51 wide, feet at G.ay + 3, so the centre sits ~16 above G.ay.
function alvinCentre() { return { x: G.ax, y: G.ay - 16 }; }
// The wagon's anchor: the point D px behind Alvin's centre along his
// recent path, and the travel direction there (from the anchor toward
// Alvin). The history is visual state only — a module variable, never
// in the save. It is seeded trailing behind him whenever it runs
// short, so a fresh load never parks the wagon on top of him.
let WAGON_HIST = [];
function wagonHistSeed() {
  const c = alvinCentre();
  const d = { up: [0, 1], down: [0, -1], left: [1, 0], right: [-1, 0] }[G.alvinDir] || [0, -1];
  WAGON_HIST = [];
  for (let i = 0; i <= 12; i++) WAGON_HIST.push({ x: c.x + d[0] * i * 4, y: c.y + d[1] * i * 4 });
}
function wagonFacing() {
  if (!WAGON_HIST || WAGON_HIST.length < 2) wagonHistSeed();
  const c = alvinCentre();
  const D = (G.alvinDir === "up" || G.alvinDir === "down") ? 50 : 33;
  let acc = 0, ax = c.x, ay = c.y, px = c.x, py = c.y;
  for (let i = 0; i < WAGON_HIST.length; i++) {
    const p = WAGON_HIST[i];
    const seg = Math.hypot(p.x - px, p.y - py);
    if (acc + seg >= D) {
      const f = seg === 0 ? 0 : (D - acc) / seg;
      ax = px + (p.x - px) * f; ay = py + (p.y - py) * f;
      break;
    }
    acc += seg; px = p.x; py = p.y;
    ax = p.x; ay = p.y;
  }
  const dx = c.x - ax, dy = c.y - ay;
  const dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "left" : "right") : (dy < 0 ? "up" : "down");
  return { x: ax, y: ay, dir: dir };
}
function updateAlvin(dt) {
  let target = null;
  for (const p of G.trail) {
    if (Math.hypot(p.x - G.px, p.y - G.py) >= 48) { target = p; break; }
  }
  if (!target) target = G.trail[G.trail.length - 1] || { x: G.px - 48, y: G.py };
  // step aside when the player rests (D-017): while idle Alvin's ONLY
  // target is the rest spot beside the player, and once he is on it he
  // STAYS — the old code flipped the target between the player and the
  // rest spot on the 33px boundary (inside it: rest spot; outside it:
  // the trail's last point, i.e. the player), so he orbited at ~33px
  // forever, alvinMoving true on every frame and alvinDist growing
  // while the player stood still. The rest spot is sticky: it only
  // moves when the player moves or turns, so Alvin walks over once
  // and settles.
  if (!G.moving) {
    const rest = { x: G.px - G.face * 39, y: G.py + 21 };
    if (Math.hypot(G.ax - rest.x, G.ay - rest.y) < 2) { G.alvinMoving = false; return; }
    target = rest;
  }
  const d = Math.hypot(target.x - G.ax, target.y - G.ay);
  const sp = d > 210 ? 720 : 405;
  // No dead zone: Alvin moves whenever he is off his trail target, and
  // step is capped at the remaining distance, so he tracks it smoothly
  // at the player's speed. (Was d > 4.5: the target advances 4.4px per
  // frame, so Alvin lunged 6.8px, stopped, waited for the gap to exceed
  // 4.5px, lunged again — a ~4.4px sawtooth at ~20Hz, the strong jitter.)
  if (d > 0.5) {
    const mx = (target.x - G.ax) / d, my = (target.y - G.ay) / d;
    const step = Math.min(d, sp * dt);
    G.ax += mx * step;
    G.ay += my * step;
    G.alvinDist += step; G.alvinMoving = true;
    G.alvinFrame = ((G.time / 160) | 0) % 2;
    if (Math.abs(mx) > Math.abs(my)) {
      G.alvinDir = mx < 0 ? "left" : "right";
      G.alvinFace = mx < 0 ? -1 : 1;
    } else {
      G.alvinDir = my < 0 ? "up" : "down";
    }
  } else {
    G.alvinMoving = false;
  }
  // D-027: the wagon trails Alvin's own path, so record his centre
  // (newest first). The history is visual state only — it lives in a
  // module variable, never in the save; wagonFacing() re-seeds it
  // whenever it runs short, so a fresh load never parks the wagon
  // on top of him.
  const _ac = alvinCentre();
  if (!WAGON_HIST.length || Math.hypot(_ac.x - WAGON_HIST[0].x, _ac.y - WAGON_HIST[0].y) > 1.5) {
    WAGON_HIST.unshift(_ac);
    if (WAGON_HIST.length > 120) WAGON_HIST.length = 120;
  }
}
function startRandomBattle(pt) {
  let foe;
  const r = Math.random();
  if (pt.y < 118) {
    foe = pt.y < 70 && r < 0.2 ? "frost" : pickWeighted(Math.random, [["goose", 4], ["bird", 3], ["beetle", 3]]);
  } else if (pt.x >= 470) {
    foe = pickWeighted(Math.random, [["beetle", 45], ["bird", 35], ["deer", 20]]);
  } else if (pt.x >= 280) {
    foe = pickWeighted(Math.random, [["deer", 35], ["chokeweed", 35], ["bird", 15], ["beetle", 15]]);
  } else {
    foe = pickWeighted(Math.random, [["deer", 30], ["chokeweed", 30], ["goose", 20], ["bird", 20]]);
  }
  if (foe === "deer" && hasItem("scarecrow") && Math.random() < 0.5) { G.encCooldown = 4; return; }
  toast(TEXT.misc.encounter, 900);
  startBattle(foe, {});
}

// ---------------- the berry thief (D-038) ----------------
// D-040: the thief's walk sheet (assets/sprites/walk/thief.png,
// 5x4 grid like the cast, 48-color palette, built by
// hidden_files/thief-sheet/build_thief_sheet.py). Drawn through the
// same drawWalkChar as the cast, at the lead's stature: the sheet's
// union aspect is ~256/244, so width 50 draws him ~52 tall.
// Returns false when the sheet has not loaded, so callers fall back
// to the procedural robber below.
const THIEF_WALK_W = 50;
function drawThiefSheet(g, t) {
  if (!walkImg("thief")) return false;
  const moving = t.state === "chase" || t.state === "return";
  drawWalkChar(g, "thief", t.px, t.py, THIEF_WALK_W, t.face, moving, t.distPx || 0);
  return true;
}
// ---------------- farm animals (D-042) ----------------
// Greeting counts per kind, and the kinds whose unlock is earned:
// a MAJORITY of the kind greeted (Daniel, Nov 30) — 3 of 4, 2 of 3.
// The save tracks every individual greeting; only the threshold is
// a majority, so a kind is a hunt, not a sweep.
function animalCounts() {
  const total = {}, greeted = {};
  for (const a of G.animals) {
    total[a.kind] = (total[a.kind] || 0) + 1;
    if (G.greeted[a.id]) greeted[a.kind] = (greeted[a.kind] || 0) + 1;
  }
  return { total, greeted };
}
function unlockedKinds() {
  const { total, greeted } = animalCounts();
  return ANIMAL_TYPES.filter(k => (greeted[k] || 0) >= Math.floor((total[k] || 0) / 2) + 1);
}
// Talking to an animal greets it. The animal answers with just its
// sound (TEXT.animals — one short line per kind). A greeting that
// completes a kind's majority unlocks playing as that kind; the
// toast fires when the greeting's dialogue closes. The greeting
// saves at once (outside a run — a run never writes the save).
function greetAnimal(a) {
  const before = unlockedKinds();
  G.greeted[a.id] = true;
  const newly = unlockedKinds().filter(k => !before.includes(k));
  startDialogue([TEXT.animals[a.kind].sound], () => {
    for (const k of newly) toast(fmt(TEXT.run.unlocked, { kind: TEXT.animals[k].name.toLowerCase() }));
    saveGame(true);
  });
  return true;
}
// The survival run (Daniel, Nov 30): the unlocked animal is the
// player. Start at the house, walk west, reach the barn alive —
// that is the win, and the animal lives on the farm. No berry
// economy, no rescues in the run. Battles are NOT disabled here:
// the animal fights, and its own moves are the D-043 build — so
// the encounter, thief, and boss paths are left exactly as they
// are, and the combat hook stays open. A run is one-shot and never
// writes the journey save (see saveGame).
function startRun(kind) {
  G.run = { animal: kind };
  G.lead = kind;
  const hx = G.houseTile.x + 2, hy = G.houseTile.y + G.houseTile.h;
  G.px = hx * TILE + 24; G.py = hy * TILE + 42;
  G.restX = G.px; G.restY = G.py;
  G.berries = 0; G.bag = {};
  G.lv = 1; G.xp = 0; G.hp = animalMaxHp(kind); // D-043: the animal's own HP, not Alvin's 22
  G.rescues = {}; G.bosses = { stag: false, barber: false };
  G.arrived = false; G.day = 1; G.clockMin = 8 * 60; G.playtime = 0;
  G.endgame = null; G.forageDay = {};
  G.wildFound = {}; G.wildOrder = []; G.fullGatherDone = false;
  G.novelFound = {}; G.novelOrder = []; // D-046: a run is a fresh journey state, like the wild gather
  G.faceDir = "down"; G.walkDist = 0; G.alvinDir = "down"; G.alvinDist = 0; G.alvinMoving = false;
  for (const s of G.sites) s.done = false;
  for (const s of G.stands) s.visited = false;
  for (const t of G.thieves) {
    t.beaten = false; t.px = t.x * TILE + TILE / 2; t.py = (t.y + 1) * TILE;
    t.state = "watch"; t.face = t.homeFace; t.distPx = 0;
  }
  G.trail = []; G.ax = G.px - 54; G.ay = G.py;
  G.visited = null; ensureVisited(); G._visCell = -1;
  revealAround(Math.floor(G.px / TILE), Math.floor(G.py / TILE), 1);
  G.mode = "play";
  startDialogue(TEXT.run.intro.map(l => fmt(l, { kind: TEXT.animals[kind].name.toLowerCase() })), null);
}
// The run's end state: reaching the barn means the animal gets to
// live on the farm. That IS the win; the run ends back at the title.
function runWin() {
  G.runWon = true;
  startDialogue(TEXT.run.win.map(l => fmt(l, { kind: TEXT.animals[G.run.animal].name.toLowerCase() })), () => {
    G.run = null; G.runWon = false; G.mode = "title";
  });
}
// ---------------- animal wandering (D-057) ----------------
// Deterministic per-animal rng — a small LCG on the animal's own
// seed, so the herd never moves in sync and never needs
// Math.random. Ambient timing only; nothing here is saved.
function animalRand(a) {
  a.seed = (Math.imul(a.seed, 1664525) + 1013904223) >>> 0;
  return a.seed / 4294967296;
}
const ANIMAL_HOME_R = 8; // tiles — the wander range around the spawn tile
const ANIMAL_SPEED = { cow: 26, sheep: 28, chicken: 36, duck: 32, goose: 32, moose: 30 }; // px/s, an amble (the player walks 192)
// Ground an animal may stand on: open country only — never water,
// roads or paths, pavement or lawns, and never a solid tile
// (buildings, trees, stands, un-rescued bushes all block, exactly
// as they block the player).
function animalGroundOK(tx, ty) {
  const c = tileAt(tx, ty);
  if (c === "~" || c === "=" || c === "-" || c === "C" || c === "R") return false;
  return !isSolidTile(tx, ty);
}
function updateAnimals(dt) {
  const pt = playerTile();
  for (const a of G.animals) {
    // only animals anywhere near the action amble; the far side of
    // the map holds still (they are ambient, and unsaved)
    if (Math.abs(a.x - pt.x) > 26 || Math.abs(a.y - pt.y) > 26) continue;
    updateAnimal(a, dt);
  }
}
function updateAnimal(a, dt) {
  a.moving = false;
  const pdx = G.px - a.px, pdy = G.py - a.py;
  // Within the watch radius the animal holds still: a greeted one
  // turns to watch you (drawAnimal does the facing), an un-greeted
  // one grazes on — and nobody wanders off mid-greeting. It resumes
  // its amble once you have walked away.
  if (pdx * pdx + pdy * pdy < (4 * TILE) * (4 * TILE)) return;
  if (a.state === "walk" && a.tx != null) {
    const txp = a.tx * TILE + TILE / 2, typ = (a.ty + 1) * TILE;
    const dx = txp - a.px, dy = typ - a.py;
    const d = Math.hypot(dx, dy);
    if (d < 3) {
      a.state = "idle"; a.tx = null; a.timer = 2.5 + animalRand(a) * 5; // arrived: graze a while
    } else {
      const step = Math.min(ANIMAL_SPEED[a.kind] * dt, d);
      const ox = a.px, oy = a.py;
      const nx = a.px + dx / d * step, ny = a.py + dy / d * step;
      const pt = playerTile();
      // a step lands only if the collision box is clear, the feet
      // tile is animal ground, and it is not the player's tile
      const stepOK = (sx, sy) => {
        if (boxSolid(sx, sy)) return false;
        const ftx = Math.floor(sx / TILE), fty = Math.floor((sy - 1) / TILE);
        if (!animalGroundOK(ftx, fty)) return false;
        return !(ftx === pt.x && fty === pt.y);
      };
      let moved = false;
      if (Math.abs(nx - a.px) > 0.001 && stepOK(nx, a.py)) { a.px = nx; moved = true; }
      if (Math.abs(ny - a.py) > 0.001 && stepOK(a.px, ny)) { a.py = ny; moved = true; }
      if (moved) {
        a.faceDir = thiefFaceFor(dx, dy);
        a.distPx += Math.hypot(a.px - ox, a.py - oy);
        a.moving = true;
      } else { a.state = "idle"; a.tx = null; a.timer = 1 + animalRand(a) * 2; } // blocked: rest, then try elsewhere
    }
  } else {
    a.timer -= dt;
    if (a.timer <= 0) {
      let picked = null;
      for (let k = 0; k < 8 && !picked; k++) {
        const ang = animalRand(a) * Math.PI * 2, rad = 2 + animalRand(a) * (ANIMAL_HOME_R - 2);
        const tx = Math.round(a.homeX + Math.cos(ang) * rad), ty = Math.round(a.homeY + Math.sin(ang) * rad);
        if (animalGroundOK(tx, ty)) picked = { tx: tx, ty: ty };
      }
      if (picked) { a.state = "walk"; a.tx = picked.tx; a.ty = picked.ty; }
      else a.timer = 1.5 + animalRand(a) * 3;
    }
  }
  // the greeting reach reads a.x/a.y — keep them on the animal's feet
  a.x = Math.floor(a.px / TILE); a.y = Math.floor((a.py - 1) / TILE);
}
// Proper scale (D-057): one drawn HEIGHT per kind, in world px,
// against Frank's on-screen height of ~54.3 (widthPx 45 × his
// sheet's union aspect 256/212). Chickens and ducks come up to
// about your knee, geese and sheep to your hip, a cow stands about
// as tall as you (and longer than tall in profile), and a moose
// looks down at you. drawWalkChar derives its draw height from the
// widthPx argument via the sheet's union trim, so the width that
// lands a kind on its target height is height × unionW/unionH of
// its own sheet — computed per draw from the live trim.
const ANIMAL_DRAW_H = { chicken: 21, duck: 23, goose: 30, sheep: 34, cow: 52, moose: 62 };
function animalDrawW(kind) {
  const im = walkImg(kind);
  if (!im) return 45;
  const m = walkMeta(kind, im);
  return ANIMAL_DRAW_H[kind] * (m.r - m.l) / (m.b - m.t);
}
// The tell (Daniel, Nov 30): an animal you have NOT greeted grazes
// — back to the path, head down in a slow nibbling dip (a squash
// around the feet, down and back up over ~1.6s of every 4s, phase-
// offset per animal so the field never dips in unison). Once greeted
// it stands alert, facing the road, and turns to watch you when you
// pass within 4 tiles. No markers, no UI, no map entry — the
// posture is the whole indicator, visible if you are looking.
// D-057: a walking animal faces its travel direction and steps
// through its walk frames instead — the graze and the watch are
// what it does standing still.
function drawAnimal(g, a) {
  const greeted = !!G.greeted[a.id];
  let dir = a.homeDir, squash = 1;
  if (a.moving) {
    dir = a.faceDir;
  } else if (!greeted) {
    dir = a.grazeDir;
    const u = (G.time / 1000 + a.phase) % 4;
    const dip = u < 1.6 ? Math.sin(Math.PI * u / 1.6) : 0;
    squash = 1 - 0.14 * dip;
  } else {
    const dx = G.px - a.px, dy = G.py - a.py;
    if (dx * dx + dy * dy < (4 * TILE) * (4 * TILE)) {
      dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
    }
  }
  if (!walkImg(a.kind)) return; // sheet still loading — the animal pops in with it
  const w = animalDrawW(a.kind);
  if (squash !== 1) {
    g.save();
    g.translate(a.px, a.py + 3);
    g.scale(1, squash);
    g.translate(-a.px, -(a.py + 3));
    drawWalkChar(g, a.kind, a.px, a.py + 3, w, dir, false, 0);
    g.restore();
  } else {
    drawWalkChar(g, a.kind, a.px, a.py + 3, w, dir, !!a.moving, a.distPx || 0);
  }
}
// One procedural robber, drawn in the caller's units with his feet
// at (cx, feetY) and total height H: the overworld calls it at
// H=52 world px (the lead's own stature), the battle at H=76 stage
// px (the regular-foe cap, D-033). Dark cloak, hood framing the
// face, a black mask across the eyes, and a burlap berry sack slung
// over one shoulder with blue berries peeking out — the sack is the
// tell, so it rides on the side facing the player. Facing "up"
// shows his back: hood and sack, no face. The sway is a pure
// function of time, so he can never drift off his post.
function drawThief(g, cx, feetY, H, dir) {
  const u = H / 52; // unit: 1 at overworld scale
  const mx = dir === "left" ? -1 : 1;
  const bob = Math.sin(G.time / 600 + cx * 0.01) * 0.6 * u;
  g.save();
  g.translate(cx + bob, feetY);
  g.scale(mx, 1);
  // shadow under his boots
  g.fillStyle = "rgba(30,60,25,0.35)";
  g.beginPath(); g.ellipse(0, -1 * u, 13 * u, 3 * u, 0, 0, 7); g.fill();
  // cloak: shoulders to hem, flaring at the ground
  g.fillStyle = "#26222b";
  g.beginPath();
  g.moveTo(-10 * u, -36 * u);
  g.lineTo(10 * u, -36 * u);
  g.lineTo(14 * u, -2 * u);
  g.lineTo(-14 * u, -2 * u);
  g.closePath(); g.fill();
  // cloak's front fold, a shade lighter so the body reads
  g.fillStyle = "#322d38";
  g.beginPath();
  g.moveTo(-4 * u, -36 * u); g.lineTo(4 * u, -36 * u);
  g.lineTo(6 * u, -2 * u); g.lineTo(-6 * u, -2 * u);
  g.closePath(); g.fill();
  // rope belt at the waist
  g.fillStyle = "#6a5230"; g.fillRect(-11 * u, -18 * u, 22 * u, 2 * u);
  // boots
  g.fillStyle = "#1a1512";
  g.fillRect(-10 * u, -4 * u, 7 * u, 4 * u);
  g.fillRect(3 * u, -4 * u, 7 * u, 4 * u);
  // the berry sack, slung over his right shoulder, hanging to the waist
  g.fillStyle = "#b89a68";
  g.beginPath();
  g.moveTo(8 * u, -34 * u); g.lineTo(16 * u, -34 * u);
  g.lineTo(20 * u, -16 * u); g.lineTo(12 * u, -12 * u);
  g.closePath(); g.fill();
  g.fillStyle = "#8a6f45"; // tied neck
  g.fillRect(9 * u, -35 * u, 8 * u, 2 * u);
  // blue berries peeking from the sack's mouth
  g.fillStyle = "#3a5f9e";
  g.beginPath(); g.arc(12 * u, -35 * u, 2.2 * u, 0, 7); g.fill();
  g.beginPath(); g.arc(16 * u, -34 * u, 2.2 * u, 0, 7); g.fill();
  g.fillStyle = "#7fa8e0";
  g.beginPath(); g.arc(11 * u, -36 * u, 0.8 * u, 0, 7); g.fill();
  g.beginPath(); g.arc(15 * u, -35 * u, 0.8 * u, 0, 7); g.fill();
  // hood + face (front view; "up" is the back of the hood instead)
  if (dir === "up") {
    g.fillStyle = "#26222b";
    g.beginPath(); g.arc(0, -44 * u, 9 * u, 0, 7); g.fill();
    g.fillStyle = "#1d1921";
    g.beginPath(); g.arc(0, -42 * u, 6 * u, 0, 7); g.fill();
  } else {
    // hood framing the face
    g.fillStyle = "#26222b";
    g.beginPath(); g.arc(0, -44 * u, 9 * u, 0, 7); g.fill();
    // face
    g.fillStyle = "#e8b98a";
    g.beginPath(); g.arc(0, -44 * u, 6 * u, 0, 7); g.fill();
    // the mask: a black band across the eyes
    g.fillStyle = "#141114";
    g.fillRect(-6 * u, -47 * u, 12 * u, 4 * u);
    // eyes: two pale glints in the mask
    g.fillStyle = "#f2ead8";
    g.fillRect(-4 * u, -46 * u, 2 * u, 1.5 * u);
    g.fillRect(2 * u, -46 * u, 2 * u, 1.5 * u);
  }
  g.restore();
}

// ---------------- drawing: world ----------------
const tintCanvas = document.createElement("canvas");
tintCanvas.width = VW * RES; tintCanvas.height = VH * RES; // backing px; re-synced in drawWorld
function darkness() {
  const h = G.clockMin / 60;
  if (h >= 8 && h < 17) return 0;
  if (h >= 17 && h < 21) return (h - 17) / 4 * 0.42;
  if (h >= 21 || h < 5) return 0.42;
  return (1 - (h - 5) / 3) * 0.42; // 5..8 dawn
}
// ---------------- sky and day/night (Pass 12) ----------------
// The night tint used to be one flat rgba(8,10,40) wash. It is now
// an hour-shaped gradient — warm rose at dawn, orange-purple at
// dusk, deep blue at night — coloured per season, with steady
// seeded stars, a moon that waxes and wanes with the day count, a
// low sun glow on the horizon at dawn and dusk, and fireflies over
// the bushes on summer nights. The darkest the tint ever gets is
// the same 0.42 alpha as before, so the world stays as readable
// as it was; only the colour changes. The clock, sleep, and frost
// rules are untouched. (The journey itself is always summer —
// seasonKey() only cycles once the endgame starts — so the
// fall/winter/spring skies show in the endgame, on the title
// screen of a loaded save, and in the renders. The clock hours
// are fixed by design, so "fall dusk earlier" is expressed in
// colour — a redder, deeper dusk — not in time.)
const SEASON_SKY = {
  summer: { dawn: ["168,216,238", "216,236,223", "255,233,176"], dusk: ["122,74,138", "184,90,106", "255,154,90"], night: ["8,10,40", "14,18,46"], star: "#fffbe8", starA: 1, moon: "#f4ead0", moonR: 1, sun: "#fff3c4", cloud: "rgba(255,255,255,0.75)", firefly: "#d8f79a" },
  fall: { dawn: ["200,122,138", "232,184,144", "255,176,96"], dusk: ["90,42,90", "160,58,74", "255,106,58"], night: ["10,8,36", "22,16,44"], star: "#ffe8c8", starA: 1, moon: "#ffb347", moonR: 1.35, sun: "#ffe0a0", cloud: "rgba(255,244,230,0.8)", firefly: null },
  winter: { dawn: ["184,200,232", "216,228,240", "255,208,200"], dusk: ["74,74,122", "122,90,138", "200,122,154"], night: ["10,14,34", "16,22,44"], star: "#ffffff", starA: 1.15, moon: "#f4f7ff", moonR: 1.1, sun: "#fff8e8", cloud: "rgba(255,255,255,0.9)", firefly: null },
  spring: { dawn: ["240,168,200", "240,216,224", "255,224,168"], dusk: ["106,74,138", "160,90,122", "255,138,122"], night: ["8,10,38", "18,26,52"], star: "#fff8e0", starA: 1, moon: "#f2ecd8", moonR: 1, sun: "#fff3c4", cloud: "rgba(255,255,255,0.85)", firefly: null },
};
function skySeason() { return SEASON_SKY[seasonKey()] || SEASON_SKY.summer; }
function hexA(hex, a) {
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  return "rgba(" + r + "," + g + "," + b + "," + a.toFixed(3) + ")";
}
// which part of the day the sky is in: "dawn" 5-8, "day" 8-17,
// "dusk" 17-21, "night" 21-5 — the same boundaries as darkness()
function skyPhase() {
  const h = G.clockMin / 60;
  if (h >= 5 && h < 8) return "dawn";
  if (h >= 8 && h < 17) return "day";
  if (h >= 17 && h < 21) return "dusk";
  return "night";
}
// the two gradient stops for the current hour, as rgba strings at
// the current darkness (never darker than 0.42 alpha)
function skyTintStops(sk, phase, dark) {
  const a = dark.toFixed(3);
  const pick = phase === "dawn" ? [sk.dawn[0], sk.dawn[2]] : (phase === "dusk" ? [sk.dusk[0], sk.dusk[2]] : sk.night);
  return ["rgba(" + pick[0] + "," + a + ")", "rgba(" + pick[1] + "," + a + ")"];
}
// everything the sky paints over the world, in backing px on the
// tint canvas: low sun glow at dawn/dusk, steady seeded stars,
// the moon (phase from the day count), fireflies over nearby
// bushes on summer nights. All motion is a pure function of
// G.time or the distance walked — nothing flickers per frame.
// D-035: the moon, drawn once and shared by the overworld sky and
// the battle backdrop. The old moon was a flat disc of one colour —
// it read as a hole punched in the sky. This one is a proper disc:
// a soft glow halo, a spherical light falloff (bright upper-left,
// shaded lower-right limb), and five fixed craters — a bowl in
// shadow with a lit lower-right rim — so the same moon shows the
// same face every night. The phase shadow still comes from the
// caller, so a crescent keeps its craters on the lit side.
function drawMoon(g, mx, my, mr, moonCol, L) {
  const halo = g.createRadialGradient(mx, my, mr, mx, my, mr * 3);
  halo.addColorStop(0, hexA(moonCol, 0.16 * (0.25 + 0.75 * L)));
  halo.addColorStop(1, hexA(moonCol, 0));
  g.fillStyle = halo; g.beginPath(); g.arc(mx, my, mr * 3, 0, 7); g.fill();
  g.fillStyle = moonCol; g.beginPath(); g.arc(mx, my, mr, 0, 7); g.fill();
  // spherical light: bright toward the upper-left, shaded toward the
  // lower-right limb — a flat disc has neither
  const lg = g.createRadialGradient(mx - mr * 0.4, my - mr * 0.4, mr * 0.1, mx, my, mr * 1.15);
  lg.addColorStop(0, "rgba(255,252,240,0.55)");
  lg.addColorStop(0.55, "rgba(255,252,240,0)");
  lg.addColorStop(1, "rgba(46,32,18,0.28)");
  g.fillStyle = lg; g.beginPath(); g.arc(mx, my, mr, 0, 7); g.fill();
  // craters: fixed positions, so the face never changes
  const craters = [[-0.38, -0.15, 0.20], [0.22, -0.38, 0.14], [0.05, 0.18, 0.24], [-0.15, 0.42, 0.12], [0.42, 0.12, 0.10]];
  for (const c of craters) {
    const cx = mx + c[0] * mr, cy = my + c[1] * mr, cr = c[2] * mr;
    g.fillStyle = "rgba(74,58,40,0.22)";
    g.beginPath(); g.arc(cx, cy, cr, 0, 7); g.fill();
    g.strokeStyle = "rgba(255,250,235,0.22)"; g.lineWidth = Math.max(1, cr * 0.28);
    g.beginPath(); g.arc(cx, cy, cr * 0.85, 0.4, 2.6); g.stroke();
  }
}
function drawSkyLayer(tg, sk, phase, dark, camX, camY, viewW, viewH, S) {
  const W = VW * RES, H = VH * RES, h = G.clockMin / 60;
  // low sun glow on the horizon — east (right) at dawn, west
  // (left) at dusk; a bell that peaks mid-dawn/dusk and is gone
  // by full day and full night
  const glow = phase === "dawn" ? Math.sin(Math.PI * clamp((h - 5) / 3, 0, 1))
    : (phase === "dusk" ? Math.sin(Math.PI * clamp((h - 17) / 4, 0, 1)) : 0);
  if (glow > 0.02) {
    const sx = phase === "dawn" ? W * 0.92 : W * 0.08, sy = H * 0.70;
    const sg = tg.createRadialGradient(sx, sy, 4 * RES, sx, sy, 110 * RES);
    sg.addColorStop(0, "rgba(" + (phase === "dawn" ? sk.dawn[2] : sk.dusk[2]) + "," + (0.30 * glow).toFixed(3) + ")");
    sg.addColorStop(1, "rgba(" + (phase === "dawn" ? sk.dawn[2] : sk.dusk[2]) + ",0)");
    tg.fillStyle = sg; tg.beginPath(); tg.arc(sx, sy, 110 * RES, 0, 7); tg.fill();
    tg.fillStyle = sk.sun; tg.globalAlpha = 0.85 * glow;
    tg.beginPath(); tg.arc(sx, sy - 6 * RES, 13 * RES, 0, 7); tg.fill();
    tg.globalAlpha = 1;
  }
  // stars — seeded positions; about a third of them twinkle
  // (D-048 R44), the rest stay steady. They fade in with the dark
  // and are sharpest in winter
  if (dark > 0.10) {
    const starA = (dark / 0.42) * (sk.starA || 1);
    tg.fillStyle = sk.star;
    for (let i = 0; i < 46; i++) {
      const sx = (hash2(i, 11) % 1000) / 1000 * W, sy = (hash2(i, 23) % 1000) / 1000 * H * 0.85;
      const big = (hash2(i, 37) % 100) < 20;
      const twA = (hash2(i, 43) % 100) < 35 ? 0.75 + 0.25 * Math.sin(G.time / 420 + i * 1.7) : 1;
      tg.globalAlpha = Math.min(1, (0.25 + 0.55 * starA * (0.6 + 0.4 * ((hash2(i, 41) % 100) / 100))) * twA).toFixed(3);
      tg.fillRect(sx, sy, big ? 2.2 * RES : 1.2 * RES, big ? 2.2 * RES : 1.2 * RES);
    }
    tg.globalAlpha = 1;
  }
  // the moon — rises east, arcs across the night, sets west; its
  // phase follows the day count (29-day cycle, day 1 = new)
  if (phase === "night" || (phase === "dusk" && h > 20) || (phase === "dawn" && h < 6)) {
    const day = G.endgame ? G.endgame.day : G.day;
    const ph = (((day - 1) % 29) + 29) % 29 / 29;
    const p = h >= 21 ? (h - 21) / 8 : (h + 3) / 8; // 0 at 21:00, 1 at 05:00
    const mx = W * (0.82 - 0.64 * clamp(p, 0, 1)), my = H * (0.30 - 0.16 * Math.sin(Math.PI * clamp(p, 0, 1)));
    const mr = 15 * RES * (sk.moonR || 1);
    const L = (1 - Math.cos(2 * Math.PI * ph)) / 2; // 0 new -> 1 full
    drawMoon(tg, mx, my, mr, sk.moon, L); // D-035: craters + glow + spherical shade
    if (L < 0.98) {
      // the dark side is the night sky itself — painted with the
      // same gradient as the tint, so the seam is invisible and a
      // new moon simply isn't there
      const sg = tg.createLinearGradient(0, 0, 0, H);
      const stops = skyTintStops(sk, phase, dark);
      sg.addColorStop(0, stops[0]); sg.addColorStop(1, stops[1]);
      tg.save();
      tg.beginPath(); tg.arc(mx, my, mr, 0, 7); tg.clip();
      tg.fillStyle = sg;
      const d = 2 * mr * L; // 0 at new (fully dark) -> 2r at full (no shadow)
      tg.beginPath(); tg.arc(ph < 0.5 ? mx - d : mx + d, my, mr, 0, 7); tg.fill();
      tg.restore();
    }
  }
  // fireflies — summer nights only, over the wild bushes in view;
  // slow sines of G.time, so they drift and pulse without jumping
  if (sk.firefly && dark > 0.25 && G.wild) {
    let shown = 0;
    for (const n of G.wild) {
      if (shown >= 12) break;
      const wx = n.x * TILE, wy = n.y * TILE;
      if (wx < camX - TILE || wx > camX + viewW + TILE || wy < camY - TILE || wy > camY + viewH + TILE) continue;
      shown++;
      const fx = (wx + 24 - camX) * S * RES + 7 * Math.sin(G.time / 900 + n.id * 2.1);
      const fy = (wy + 24 - camY) * S * RES + 5 * Math.cos(G.time / 1300 + n.id * 1.7);
      const fa = Math.max(0, (0.30 + 0.30 * Math.sin(G.time / 700 + n.id * 2.4)) * (dark / 0.42));
      tg.fillStyle = sk.firefly;
      tg.globalAlpha = (fa * 0.45).toFixed(3);
      tg.beginPath(); tg.arc(fx, fy, 3 * RES, 0, 7); tg.fill();
      tg.globalAlpha = fa.toFixed(3);
      tg.beginPath(); tg.arc(fx, fy, 1.2 * RES, 0, 7); tg.fill();
    }
    tg.globalAlpha = 1;
  }
}
// midday clouds — faint, slow, high in the frame; they drift over
// the top of the view and never darken anything (no gameplay
// shadow, just sky passing overhead)
function drawDayClouds(tg, sk) {
  const W = VW * RES, H = VH * RES;
  tg.fillStyle = sk.cloud;
  for (let i = 0; i < 3; i++) {
    const cx = ((i * 311 + G.time * 0.006) % (W + 240)) - 120;
    const cy = H * (0.06 + i * 0.07);
    tg.globalAlpha = 0.12;
    tg.beginPath();
    tg.ellipse(cx, cy, 34 * RES, 9 * RES, 0, 0, 7);
    tg.ellipse(cx + 20 * RES, cy + 4 * RES, 20 * RES, 8 * RES, 0, 0, 7);
    tg.fill();
  }
  // D-048 R45: a second, higher layer — smaller, fainter, faster,
  // so the sky has depth instead of one flat band of cloud
  for (let i = 0; i < 2; i++) {
    const cx = ((i * 397 + G.time * 0.011) % (W + 200)) - 100;
    const cy = H * (0.02 + i * 0.04);
    tg.globalAlpha = 0.07;
    tg.beginPath();
    tg.ellipse(cx, cy, 22 * RES, 6 * RES, 0, 0, 7);
    tg.ellipse(cx + 13 * RES, cy + 3 * RES, 13 * RES, 5 * RES, 0, 0, 7);
    tg.fill();
  }
  tg.globalAlpha = 1;
}
// ---------------- weather (Pass 13) ----------------
// A visual layer only: no weather simulation, no mechanic
// changes. The game's real rain lives in doSleep — a 30% roll
// each night that waters the field, reported in the morning toast
// ("Rain in the night"). That roll is untouched. This layer is the
// current DAY's weather, a pure function of the day number and the
// season: about one day in five brings precipitation (rain, or
// snow in winter); spring always carries a few drifting petals
// and fall a few tumbling leaves, rain or shine. Because it is
// derived from the day, the same day always has the same sky —
// it never flickers, never jumps when the frame rate varies, and
// survives a reload. All motion is a pure function of G.time.
// Fireflies are NOT drawn here: Pass 12's drawSkyLayer already
// puts them over the bushes on summer nights, and a second set
// would double them.
const SEASON_WEATHER = {
  summer: { precip: "rain", drop: "#b8c8d8", ambient: null },
  fall: { precip: "rain", drop: "#b0bccd", ambient: "leaves" },
  winter: { precip: "snow", drop: "#ffffff", ambient: null },
  spring: { precip: "rain", drop: "#b8c8d8", ambient: "petals" },
};
// is today a precipitation day? Deterministic from the day
// number alone — the same day, the same sky, every load.
function dayWeather() {
  const day = G.endgame ? G.endgame.day : G.day;
  return mulberry32((day * 2654435761) ^ 0x9e3779b9)() < 0.22;
}
// everything the weather paints, in backing px on the tint
// canvas, after the sky layer and the lantern hole — so the rain
// shows in the lantern light too. Screen space: the particles
// fall across the view whatever the camera is doing, and the
// splashes find the water tiles in view.
function drawWeather(tg, dark, camX, camY, viewW, viewH, S) {
  const W = VW * RES, H = VH * RES, season = seasonKey();
  const w = SEASON_WEATHER[season] || SEASON_WEATHER.summer;
  const wet = dayWeather();
  if (wet && w.precip === "rain") {
    // slightly darker ground while it rains — scaled down as the
    // night tint deepens, so the two together never pass the
    // tint's 0.42 floor: at full night the rain adds nothing
    const rainDark = 0.10 * (1 - dark / 0.42);
    if (rainDark > 0.005) {
      tg.fillStyle = "rgba(10,16,28," + rainDark.toFixed(3) + ")";
      tg.fillRect(0, 0, W, H);
    }
    // slanted streaks. y is a pure function of G.time and the
    // drop's seed; x follows y, so the slant is continuous and
    // the wrap happens off-screen at the top/bottom edges.
    const slant = 0.14;
    tg.strokeStyle = w.drop; tg.lineWidth = 1 * RES; tg.lineCap = "round";
    for (let i = 0; i < 26; i++) {
      const seed = (hash2(i, 7) % 1000) / 1000;
      const v = (0.9 + seed * 0.6) * H / 650; // px per ms: crosses in ~0.5-0.8s
      const y = ((seed * (H + 40) + G.time * v) % (H + 40)) - 20;
      const x0 = (hash2(i, 5) % 1000) / 1000 * W;
      const x = x0 + slant * (y + 20);
      const len = 13 * RES;
      tg.globalAlpha = (0.22 + 0.16 * ((hash2(i, 11) % 100) / 100)).toFixed(3);
      tg.beginPath(); tg.moveTo(x, y); tg.lineTo(x - slant * len, y - len); tg.stroke();
    }
    tg.globalAlpha = 1;
    // splashes on the water tiles in view: one expanding ring
    // per tile, phase a pure function of G.time and the tile.
    // (tileAt returns "~" out of bounds, so the in-bounds check
    // is load-bearing — without it the world edge would ripple.)
    const tx0 = Math.floor(camX / TILE), ty0 = Math.floor(camY / TILE);
    const tx1 = Math.floor((camX + viewW) / TILE), ty1 = Math.floor((camY + viewH) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      if (tx < 0 || ty < 0 || tx >= G.cols || ty >= G.rows || tileAt(tx, ty) !== "~") continue;
      const cx = (tx * TILE + TILE / 2 - camX) * S * RES;
      const cy = (ty * TILE + TILE / 2 - camY) * S * RES;
      const ph = ((G.time / 1100 + (hash2(tx, ty) % 100) / 100) % 1);
      tg.globalAlpha = ((1 - ph) * 0.45).toFixed(3);
      tg.strokeStyle = "#cfe0f0"; tg.lineWidth = 1 * RES;
      tg.beginPath(); tg.ellipse(cx, cy, ph * 9 * RES, ph * 4 * RES, 0, 0, 7); tg.stroke();
    }
    tg.globalAlpha = 1;
    // D-048 R43: faint splashes on the land too — a few small rings
    // where drops hit grass and path, so the rain reads on the ground
    // as well as on the water (fewer, fainter, and smaller than the
    // water rings, so the ground never looks busy)
    for (let i = 0; i < 8; i++) {
      const seed = (hash2(i, 53) % 1000) / 1000;
      const px = (hash2(i, 59) % 1000) / 1000 * W;
      const py = (hash2(i, 61) % 1000) / 1000 * H;
      const ph = ((G.time / 900 + seed) % 1);
      tg.globalAlpha = ((1 - ph) * 0.22).toFixed(3);
      tg.strokeStyle = "#d8e2ec"; tg.lineWidth = 1 * RES;
      tg.beginPath(); tg.ellipse(px, py, ph * 6 * RES, ph * 2.5 * RES, 0, 0, 7); tg.stroke();
    }
    tg.globalAlpha = 1;
  }
  if (wet && w.precip === "snow") {
    // gentle whitening toward the bottom of the view — the near
    // ground, where snow would lie — never more than a whisper
    const wg = tg.createLinearGradient(0, 0, 0, H);
    wg.addColorStop(0, "rgba(255,255,255,0)"); wg.addColorStop(1, "rgba(255,255,255,0.07)");
    tg.fillStyle = wg; tg.fillRect(0, 0, W, H);
    // slow drifting flakes, swaying on a sine of G.time
    tg.fillStyle = "#ffffff";
    for (let i = 0; i < 30; i++) {
      const seed = (hash2(i, 13) % 1000) / 1000;
      const v = (0.7 + seed * 0.6) * H / 9000; // crosses in ~6-11s
      const y = ((seed * (H + 20) + G.time * v) % (H + 20)) - 10;
      const x = (((hash2(i, 17) % 1000) / 1000 * W + 9 * RES * Math.sin(G.time / 1600 + seed * 6.28)) % W + W) % W;
      const r = (1.4 + seed * 1.6) * RES;
      tg.globalAlpha = (0.55 + 0.35 * seed).toFixed(3);
      tg.beginPath(); tg.arc(x, y, r, 0, 7); tg.fill();
    }
    tg.globalAlpha = 1;
  }
  // ambient seasonal drift, rain or shine — sparse, translucent,
  // and small enough that the player, Alvin, the sites, and the
  // paths always read through it
  if (w.ambient === "petals") {
    for (let i = 0; i < 12; i++) {
      const seed = (hash2(i, 19) % 1000) / 1000;
      const v = H / 14000; // slow: ~14s to cross
      const y = ((seed * (H + 20) + G.time * v) % (H + 20)) - 10;
      const x = (((hash2(i, 23) % 1000) / 1000 * W + G.time * 0.008 + 14 * RES * Math.sin(G.time / 1400 + seed * 6.28)) % W + W) % W;
      tg.save();
      tg.translate(x, y); tg.rotate(G.time / 500 + seed * 6.28);
      tg.globalAlpha = 0.75;
      tg.fillStyle = i % 2 ? "#fff8f0" : "#f6d8e0";
      tg.beginPath(); tg.ellipse(0, 0, 3.5 * RES, 2.5 * RES, 0, 0, 7); tg.fill();
      tg.restore();
    }
    tg.globalAlpha = 1;
  }
  if (w.ambient === "leaves") {
    const cols = ["#d8a020", "#c85a20", "#b06a1e"];
    for (let i = 0; i < 16; i++) {
      const seed = (hash2(i, 29) % 1000) / 1000;
      const v = H / 7000; // ~7s to cross, tumbling as it falls
      const y = ((seed * (H + 20) + G.time * v) % (H + 20)) - 10;
      const x = (((hash2(i, 31) % 1000) / 1000 * W + 12 * RES * Math.sin(G.time / 800 + seed * 6.28)) % W + W) % W;
      tg.save();
      tg.translate(x, y); tg.rotate(G.time / 350 + seed * 6.28);
      tg.globalAlpha = 0.85;
      tg.fillStyle = cols[i % 3];
      tg.fillRect(-2.5 * RES, -1.5 * RES, 5 * RES, 3 * RES);
      tg.restore();
    }
    tg.globalAlpha = 1;
  }
}
function drawWorld() {
  // Camera: the world is drawn in world units (48px per tile) through
  // a display transform. S targets ~8 tiles across (and ~6 down) and
  // is capped so a tile never displays larger than 96px — the view
  // stays close to the character on phones and desktops alike.
  const S = clamp(Math.min(VW / (8 * TILE), VH / (6 * TILE)), 0.6, 2);
  const viewW = VW / S, viewH = VH / S; // visible span, world units
  const camX = clamp(G.px - viewW / 2, 0, Math.max(0, G.cols * TILE - viewW));
  const camY = clamp(G.py - viewH / 2, 0, Math.max(0, G.rows * TILE - viewH));
  const wframe = ((G.time / 450) | 0) % 2;
  ctx.setTransform(S * RES, 0, 0, S * RES, -camX * S * RES, -camY * S * RES);
  const tx0 = Math.floor(camX / TILE), ty0 = Math.floor(camY / TILE);
  const tx1 = Math.floor((camX + viewW) / TILE), ty1 = Math.floor((camY + viewH) / TILE);
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const timg = tileCanvas32(tileAt(tx, ty), tx, ty, wframe);
    const th = timg.height * TILE / timg.width; // 48, or 72 for tree tiles
    // tree tiles are taller: anchored to the tile's bottom, canopy over the tile above
    ctx.drawImage(timg, tx * TILE, ty * TILE - (th - TILE), TILE, th);
  }
  // endgame field soil + dusk shadows (Pass 19): at dusk the low sun in
  // the west stretches every bush's shadow east across its row — the
  // same long-shadow language as the cutscene's why scene — and the
  // barn throws its own long shadow east across its apron. The length
  // is a pure function of the darkness, so it grows as dusk deepens
  // and never jumps. Drawn here, under the bushes and the player.
  // The shadow starts at the canopy's east edge, not the bush's
  // centre — a shadow drawn from the centre hides under its own bush.
  const duskField = G.endgame && skyPhase() === "dusk";
  const duskLen = 40 + darkness() * 60;
  if (G.endgame) for (const b of G.endgame.bushes) {
    ctx.drawImage(tileCanvas32("T", b.x, b.y, 0), b.x * TILE, b.y * TILE, TILE, TILE);
    if (duskField) {
      const canopyR = b.stage > 0 ? (4.5 + b.stage * 1.3) * 3 : 6; // the leaf mass's east edge, world units
      ctx.fillStyle = "rgba(30,45,25,0.18)";
      ctx.beginPath(); ctx.ellipse(b.x * TILE + TILE / 2 + canopyR + duskLen / 2, b.y * TILE + TILE * 0.82, duskLen / 2, 4, 0, 0, 7); ctx.fill();
    }
  }
  if (duskField) {
    ctx.fillStyle = "rgba(30,45,25,0.14)"; // the barn's long shadow, east across its apron
    ctx.beginPath(); ctx.ellipse((G.barnTile.x + 5) * TILE + duskLen, (G.barnTile.y + 3) * TILE + 40, duskLen + 20, 5, 0, 0, 7); ctx.fill();
    const ft0 = G.endgame.fieldTiles && G.endgame.fieldTiles[0]; // the scarecrow's shadow, same stretch
    if (G.endgame.scarecrowPlaced && ft0) {
      ctx.fillStyle = "rgba(30,45,25,0.18)";
      ctx.beginPath(); ctx.ellipse((ft0.x - 1) * TILE + TILE / 2 + 36, ft0.y * TILE + TILE * 0.85, 16, 4, 0, 0, 7); ctx.fill();
    }
  }
  const vis = (wx, wy, m) => wx > camX - m && wx < camX + viewW + m && wy > camY - m && wy < camY + viewH + m;
  // forage brambles (prop art is authored at 16px-tile scale, drawn x3)
  for (const n of G.forage) {
    if (G.forageDay[n.id] === G.day) continue;
    if (!vis(n.x * TILE, n.y * TILE, TILE * 2)) continue;
    ctx.save(); ctx.translate(n.x * TILE, n.y * TILE); ctx.scale(3, 3); drawBramble(ctx, 0, 0, G.time); ctx.restore();
  }
  // wild blueberry plants (one-time gathers)
  for (const n of G.wild) {
    if (G.wildFound[n.id]) continue;
    if (!vis(n.x * TILE, n.y * TILE, TILE * 2)) continue;
    ctx.save(); ctx.translate(n.x * TILE, n.y * TILE); ctx.scale(3, 3); drawWildBush(ctx, 0, 0, G.time); ctx.restore();
  }
  // novel plants from the book (D-046): one-time finds, like wild bushes
  for (const n of G.novel) {
    if (G.novelFound[n.id]) continue;
    if (!vis(n.x * TILE, n.y * TILE, TILE * 2)) continue;
    ctx.save(); ctx.translate(n.x * TILE, n.y * TILE); ctx.scale(3, 3); drawNovelPlant(ctx, n, G.time); ctx.restore();
  }
  // entities sorted by bottom edge, all in world units
  const ents = [];
  for (const p of G.props) {
    ents.push({ y: (p.y + p.h) * TILE, fn: () => {
      if (p.kind === "worldhouse") { // art is 96x83, drawn x1.5; bottom on the block's south side
        ctx.save(); ctx.translate(p.x * TILE, (p.y + p.h) * TILE); ctx.scale(1.5, 1.5);
        drawWorldHouseProp(ctx, 0, 0, p.roof, hash2(p.x, p.y));
        ctx.restore();
        return;
      }
      if (p.kind === "commercial") { // same 96x83 box and scale as a house; a shopfront, not a cottage
        ctx.save(); ctx.translate(p.x * TILE, (p.y + p.h) * TILE); ctx.scale(1.5, 1.5);
        drawCommercialProp(ctx, 0, 0, p.shop);
        ctx.restore();
        return;
      }
      ctx.save(); ctx.translate(p.x * TILE, p.y * TILE); ctx.scale(3, 3);
      if (p.kind === "house") drawHouseProp(ctx, 0, 0);
      else drawBarnProp(ctx, 0, 0);
      ctx.restore();
    } });
  }
  for (const s of G.stands) {
    ents.push({ y: (s.y + 1) * TILE, fn: () => {
      ctx.save(); ctx.translate(s.x * TILE, s.y * TILE); ctx.scale(3, 3);
      drawStandProp(ctx, 0, 0); ctx.restore();
    } });
  }
  for (const s of G.sites) {
    if (s.done) continue;
    if (G.run) continue; // a run has no rescues — the bushes are journey markers
    ents.push({ y: (s.y + 1) * TILE, fn: () => {
      ctx.save(); ctx.translate(s.x * TILE, s.y * TILE); ctx.scale(3, 3);
      drawRescueBush(ctx, 0, 0, G.time); ctx.restore();
    } });
  }
  for (const t of G.thieves) {
    if (t.beaten) continue; // beaten thieves slink off for good (D-038)
    if (!vis(t.px - TILE / 2, t.py - TILE, TILE * 2)) continue;
    ents.push({ y: t.py, fn: () => {
      // D-040: the walk sheet draws him at main-character quality;
      // the procedural robber stays as the fallback if it never loads.
      if (!drawThiefSheet(ctx, t)) drawThief(ctx, t.px, t.py, 52, t.face);
    } });
  }
  // farm animals (D-042): ambient, non-solid, y-sorted with the rest
  for (const a of G.animals) {
    if (!vis(a.px - TILE / 2, a.py - TILE, TILE * 2)) continue;
    ents.push({ y: a.py, fn: () => drawAnimal(ctx, a) });
  }
  // ambient wildlife (D-046): never solid, never interactive — birds
  // flush as you approach, butterflies drift, fish jump
  if (G.wildlife) {
    for (const b of G.wildlife.birds) {
      let bx = b.x * TILE + TILE / 2, by = (b.y + 1) * TILE;
      if (b.state === "fly") {
        const u = Math.min(1, b.flyT / 2.5);
        bx = (b.fx + (b.tx - b.fx) * u) * TILE + TILE / 2;
        by = (b.fy + (b.ty - b.fy) * u + 1) * TILE - Math.sin(Math.PI * u) * 26;
      }
      if (!vis(bx - TILE, by - TILE, TILE * 2)) continue;
      ents.push({ y: by, fn: () => drawBird(ctx, b) });
    }
    for (const b of G.wildlife.butterflies) {
      const t = G.time / 1000 + b.seed * 20;
      const bx = b.x * TILE + TILE / 2 + Math.sin(t * 0.7) * 18;
      const by = (b.y + 1) * TILE - 10 + Math.cos(t * 0.9) * 8;
      if (!vis(bx - TILE, by - TILE, TILE * 2)) continue;
      ents.push({ y: by, fn: () => drawButterfly(ctx, b) });
    }
    for (const f of G.wildlife.fish) {
      const bx = f.x * TILE + TILE / 2, by = (f.y + 1) * TILE - 6;
      if (!vis(bx - TILE, by - TILE, TILE * 2)) continue;
      ents.push({ y: by, fn: () => drawFish(ctx, f) });
    }
  }
  if (G.endgame) {
    for (const b of G.endgame.bushes) {
      ents.push({ y: (b.y + 1) * TILE, fn: () => {
        ctx.save(); ctx.translate(b.x * TILE, b.y * TILE); ctx.scale(3, 3);
        drawPlantedBush(ctx, 0, 0, b, G.time); ctx.restore();
      } });
    }
    if (G.endgame.scarecrowPlaced) {
      const ft0 = G.endgame.fieldTiles && G.endgame.fieldTiles[0];
      const scTx = ft0 ? ft0.x - 1 : G.barnTile.x + 7, scTy = ft0 ? ft0.y : G.barnTile.y + 5;
      ents.push({ y: (scTy + 1) * TILE, fn: () => {
        ctx.save(); ctx.translate(scTx * TILE, scTy * TILE); ctx.scale(3, 3);
        drawScarecrowProp(ctx, 0, 0); ctx.restore();
      } });
    }
    // the field's tended boundary: corner posts + the front rail with
    // its gate gap, y-sorted at the first row so the first-row bushes
    // draw in front of it and the barn draws behind it
    const fMinY = G.endgame.fieldTiles.reduce((m, t) => Math.min(m, t.y), 1e9);
    ents.push({ y: fMinY * TILE, fn: () => { drawFieldEdge(ctx); } });
    // the winemaking corner: a tasting table against the barn wall,
    // east of the big door, on the solid spill-row tile
    ents.push({ y: (G.barnTile.y + 4) * TILE, fn: () => {
      ctx.save(); ctx.translate((G.barnTile.x + 4) * TILE, (G.barnTile.y + 3) * TILE); ctx.scale(3, 3);
      drawTastingTable(ctx, 0, 0, seasonKey(), G.endgame.wineStep); ctx.restore();
    } });
  }
  // wagon + Alvin (the cast-sheet Alvin, same art as the menu)
  // D-049: a run has no Alvin and no wagon — the animal IS the lead
  // on foot, so neither is drawn in a run.
  // D-027: the wagon trails BEHIND Alvin along his own recent path
  // (WAGON_HIST): it swings around corners behind him instead of
  // teleporting to a fixed offset when he turns, which was half of
  // the "moving sideways" read. Its view follows the travel
  // direction at the anchor — the narrow rear view up/down, the side
  // view left/right. The wagon's centre sits 50px behind Alvin's
  // centre on the path when travelling up/down (a clear gap, as the
  // up view already had) and 33px when travelling left/right
  // (hitched close, as before).
  if (!G.run) {
  const wFacing = wagonFacing();
  ents.push({ y: Math.max(G.ay + 3, wFacing.y + 20), fn: () => {
    // Wagon wobble: a gentle rock + tiny sway, pure functions of
    // Alvin's own distance walked (same step length as his bob), so
    // it rocks in phase with his steps and can never jump — when he
    // stops, the wagon simply rests at whatever small angle it had.
    const wStep = STEP_LEN;
    const wob = 0.04 * Math.sin(Math.PI * G.alvinDist / wStep);
    const wobY = 0.5 - 0.5 * Math.cos(2 * Math.PI * G.alvinDist / wStep); // one dip per step, like the bob
    // D-048 R18: the wagon's ground shadow — in world space, so the wobble never tilts it
    ctx.fillStyle = "rgba(30,45,25,0.25)";
    ctx.beginPath(); ctx.ellipse(wFacing.x, wFacing.y - 20 + wobY + 39, (wFacing.dir === "up" || wFacing.dir === "down") ? 18 : 27, 6, 0, 0, 7); ctx.fill();
    ctx.save(); ctx.translate(wFacing.x, wFacing.y - 20 + wobY); ctx.scale(3, 3);
    ctx.translate(0, 7); ctx.rotate(wob); ctx.translate(0, -7); // pivot at the wheelbase
    drawWagon(ctx, 0, 0, rescuedCount(), seasonKey(), G.alvinDist, wFacing.dir); ctx.restore();
    drawWalkChar(ctx, "alvin", G.ax, G.ay + 3, 51, G.alvinDir, G.alvinMoving, G.alvinDist);
  } });
  } // D-049: end of the journey-only wagon + Alvin
  // player (walk-sheet frames when the lead has one; feet on the tile point)
  ents.push({ y: G.py, fn: () => {
    drawWalkChar(ctx, G.lead, G.px, G.py + 3, G.lead === "lily" ? 36 : 45,
      G.faceDir, G.moving, G.walkDist);
  } });
  ents.sort((a, b) => a.y - b.y);
  for (const e of ents) e.fn();
  resetTransform();
  // night tint (screen space, so it always covers the real screen;
  // the lantern hole tracks the player's screen position). The tint
  // canvas lives at backing resolution: it is painted in backing px
  // and blitted 1:1 under the identity transform.
  const dark = darkness();
  const phase = skyPhase();
  if (dark > 0.02 || phase === "day") {
    if (tintCanvas.width !== VW * RES || tintCanvas.height !== VH * RES) { tintCanvas.width = VW * RES; tintCanvas.height = VH * RES; }
    const tg = tintCanvas.getContext("2d");
    tg.clearRect(0, 0, VW * RES, VH * RES);
    if (dark > 0.02) {
      // the sky gradient (Pass 12) replaces the old flat wash —
      // same 0.42 max alpha, only the colour is hour-shaped now
      const sk = skySeason();
      const stops = skyTintStops(sk, phase, dark);
      const grad = tg.createLinearGradient(0, 0, 0, VH * RES);
      grad.addColorStop(0, stops[0]); grad.addColorStop(1, stops[1]);
      tg.fillStyle = grad; tg.fillRect(0, 0, VW * RES, VH * RES);
      drawSkyLayer(tg, sk, phase, dark, camX, camY, viewW, viewH, S);
    } else {
      drawDayClouds(tg, skySeason());
    }
    if (dark > 0.02 && hasItem("lantern")) {
      const px = (G.px - camX) * S * RES, py = (G.py - TILE / 2 - camY) * S * RES;
      const grad = tg.createRadialGradient(px, py, 54 * S * RES, px, py, 222 * S * RES);
      grad.addColorStop(0, "rgba(0,0,0,0.95)"); grad.addColorStop(1, "rgba(0,0,0,0)");
      tg.globalCompositeOperation = "destination-out";
      tg.fillStyle = grad; tg.beginPath(); tg.arc(px, py, 222 * S * RES, 0, 7); tg.fill();
      tg.globalCompositeOperation = "source-over";
    }
    // weather, on the tint canvas after the lantern hole — the
    // rain shows in the lantern light too (Pass 13)
    drawWeather(tg, dark, camX, camY, viewW, viewH, S);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(tintCanvas, 0, 0);
    resetTransform();
  }
  drawHUD();
}
// Seasonal HUD chip tints (Pass 18): the dark chips keep their light
// text in every season — summer keeps the exact old fill, the others
// shift the dark tone (warm brown fall, slate winter, fresh green
// spring) while the pass-15 seasonal rule stays on top.
const SEASON_HUD = {
  summer: { chip: "rgba(16,26,12,0.82)" },
  spring: { chip: "rgba(14,26,16,0.82)" },
  fall: { chip: "rgba(28,20,10,0.82)" },
  winter: { chip: "rgba(12,20,28,0.82)" },
};
function hudSeason() { return SEASON_HUD[seasonKey()] || SEASON_HUD.summer; }
function drawPanel(x, y, w, h) {
  ctx.fillStyle = hudSeason().chip; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#cdbf9f"; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  // the same seasonal inner rule the white boxes wear (Pass 15),
  // kept quiet on the dark green — the chips belong to the same family
  ctx.save(); ctx.globalAlpha = 0.7;
  ctx.strokeStyle = boxSeason().rule; ctx.lineWidth = 1;
  ctx.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
  ctx.restore();
}
// A light chip for the objective (Pass 18): seasonal paper with the
// seasonal rule, so the objective reads as a paper label among the
// dark chips — and its text stays dark on a light chip in every season.
function drawLightPanel(x, y, w, h) {
  ctx.fillStyle = boxSeason().paper; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#282828"; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.save(); ctx.globalAlpha = 0.7;
  ctx.strokeStyle = boxSeason().rule; ctx.lineWidth = 1;
  ctx.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
  ctx.restore();
}
// Clamp a screen-space box so it can never leave the visible area:
// the size caps at VW-12 / VH-12 and the origin keeps a 6px margin
// on every side. Returns [x, y, w, h]. Every panel draw routes its
// rect through here (or derives its size from VW/VH the same way).
function clampBox(x, y, w, h) {
  w = Math.min(w, VW - 12); h = Math.min(h, VH - 12);
  x = clamp(x, 6, Math.max(6, VW - 6 - w));
  y = clamp(y, 6, Math.max(6, VH - 6 - h));
  return [x, y, w, h];
}
// Pokemon-style menu box: white fill, dark double border, rounded
// corners. Text on these boxes uses INK / DIM / ACCENT / SEL.
const INK = "#282828", DIMTXT = "#707070", ACCENT = "#43307e", SELTXT = "#b03030";
function rrPath(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
// Pass 15 — the UI boxes dress for the season: a thin coloured
// inner rule, a paper tint (warmer in fall/winter, cooler in
// spring/summer), and a small mark beside the ▼ prompt. Summer
// keeps the old paper (#f8f8f0) exactly. The rule sits between the
// grey border (+4.5) and the text column (text starts at +12, the
// battle plates at +7), so it can never touch a glyph; the mark
// sits in the gap the D-007 ▼ reserve leaves between the text tail
// and the arrow itself.
const SEASON_BOX = {
  summer: { paper: "#f8f8f0", rule: "#3d7a35", mark: "berry", markColor: "#4a3f9e" },
  fall:   { paper: "#f7efdc", rule: "#c98a2a", mark: "leaf",  markColor: "#c98a2a" },
  winter: { paper: "#f6f0e4", rule: "#4a7a9e", mark: "flake", markColor: "#7aa8c8" },
  spring: { paper: "#f4f8ef", rule: "#d97a9e", mark: "petal", markColor: "#e89ab0" },
};
function boxSeason() { return SEASON_BOX[seasonKey()] || SEASON_BOX.summer; }
function drawBox(x, y, w, h, sprig) {
  const bs = boxSeason();
  rrPath(x + 1, y + 1, w - 2, h - 2, 7);
  ctx.fillStyle = bs.paper; ctx.fill();
  ctx.strokeStyle = "#282828"; ctx.lineWidth = 2; ctx.stroke();
  rrPath(x + 4.5, y + 4.5, w - 9, h - 9, 4);
  ctx.strokeStyle = "#a8a8a0"; ctx.lineWidth = 1; ctx.stroke();
  // the seasonal inner rule — inside the grey border, outside the
  // text column, so it frames the words without ever touching them
  rrPath(x + 6.5, y + 6.5, w - 13, h - 13, 3);
  ctx.strokeStyle = bs.rule; ctx.lineWidth = 1; ctx.stroke();
  if (sprig) drawBoxSprig(x, y, w, h);
}
// A tiny blueberry sprig in a dialogue box's bottom-left corner,
// inside the rule frame and below the last text line (the text
// column starts at +12 and the third line ends a line above it),
// so it ornaments the box without ever covering a word.
function drawBoxSprig(bx, by, w, h) {
  drawBerryCluster(ctx, bx + 11, by + h - 11, 0.35);
}
// The seasonal mark beside the ▼ prompt, drawn at the prompt's own
// spot: (x, y) is where the ▼ is drawn, the mark sits just left of
// it, in the gap the D-007 reserve leaves. It blinks with the ▼.
function drawMoreMark(x, y) {
  const bs = boxSeason();
  const cx = x - 6, cy = y + 5;
  if (bs.mark === "leaf") {
    ctx.fillStyle = bs.markColor;
    ctx.beginPath(); ctx.ellipse(cx, cy, 3, 2, -0.6, 0, 7); ctx.fill();
    ctx.fillRect(cx + 2, cy + 1, 2, 1); // stem
  } else if (bs.mark === "flake") {
    ctx.strokeStyle = bs.markColor; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 3, cy); ctx.lineTo(cx + 3, cy);
    ctx.moveTo(cx, cy - 3); ctx.lineTo(cx, cy + 3);
    ctx.moveTo(cx - 2, cy - 2); ctx.lineTo(cx + 2, cy + 2);
    ctx.moveTo(cx - 2, cy + 2); ctx.lineTo(cx + 2, cy - 2);
    ctx.stroke();
  } else if (bs.mark === "petal") {
    ctx.fillStyle = bs.markColor;
    ctx.beginPath(); ctx.ellipse(cx, cy, 2.5, 1.8, 0.5, 0, 7); ctx.fill();
  } else { // berry
    ctx.fillStyle = "#4a3f9e"; ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, 7); ctx.fill();
    ctx.fillStyle = "#a99be0"; ctx.beginPath(); ctx.arc(cx - 0.8, cy - 0.8, 0.8, 0, 7); ctx.fill();
    ctx.fillStyle = "#d8d4f0"; ctx.fillRect(cx - 0.5, cy - 3.5, 1, 1); // crown
  }
}
function drawHpBar(x, y, w, frac) {
  frac = clamp(frac, 0, 1);
  ctx.fillStyle = "#282828"; ctx.fillRect(x - 1, y - 1, w + 2, 10);
  ctx.fillStyle = "#e8e0c8"; ctx.fillRect(x, y, w, 8);
  ctx.fillStyle = frac > 0.5 ? "#58c850" : (frac > 0.25 ? "#f8b800" : "#f84030");
  if (frac > 0) ctx.fillRect(x, y, Math.max(1, w * frac), 8);
  if (frac > 0) { // D-048 R35: a 1px highlight along the top of the filled portion
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillRect(x, y, Math.max(1, w * frac), 2);
  }
}
function drawText(text, x, y, size, color, align, heavy) {
  ctx.font = "bold " + (size || 11) + "px 'Courier New', monospace";
  ctx.textAlign = align || "left"; ctx.textBaseline = "top";
  ctx.fillStyle = color || "#f2ead8";
  ctx.fillText(text, x, y);
  // D-023: heavy=true strokes the text in its own colour (font-weight
  // 900 renders identically to bold in this Chromium — measured: the
  // same 1599 ink px — so stroking is what makes it bolder: +47% ink
  // at lineWidth 0.8, clean edges). Default off: every other caller
  // keeps its current look.
  if (heavy) {
    ctx.save();
    ctx.lineWidth = 0.8; ctx.lineJoin = "round";
    ctx.strokeStyle = color || "#f2ead8";
    ctx.strokeText(text, x, y);
    ctx.restore();
  }
}
function objectiveText() {
  if (G.run) return TEXT.run.objective; // the run's whole goal, one line
  if (!G.arrived) {
    return rescuedCount() < 12 ? fmt(TEXT.world.objectiveJourney, { n: rescuedCount(), t: totalGather() }) : TEXT.world.objectiveBarn;
  }
  const eg = G.endgame;
  if (!eg || eg.longTending) return TEXT.world.objectiveLong;
  const honey = G.bag["honey"] || 0;
  if (eg.wineStep === 0) {
    return (eg.totalHarvested >= 300 && honey >= 2) ? TEXT.world.objectiveWine : fmt(TEXT.world.objectiveTend, { n: eg.totalHarvested });
  }
  return (eg.totalHarvested >= 450 && honey >= 2) ? TEXT.world.objectiveWine : fmt(TEXT.world.objectiveWine2, { n: eg.totalHarvested });
}
function drawHUD() {
  drawPanel(6, 6, 168, 40);
  // D-042: a run has no berry economy and no wagon count — the berry
  // chip and the wagon line stay hidden; Alvin's level and HP stay,
  // because the animal still fights (its own moves are D-043).
  if (!G.run) {
    ctx.fillStyle = "#4a3a8e"; ctx.beginPath(); ctx.arc(17, 17, 5, 0, 7); ctx.fill();
    ctx.fillStyle = "#6a55c9"; ctx.beginPath(); ctx.arc(15, 15, 2, 0, 7); ctx.fill();
    drawText(G.berries + "", 58, 11, 12, "#ffd97a", "right"); // right-aligned: a 5-digit count used to touch "Alvin Lv" (D-007)
  }
  // D-049: the HUD names the fighter, not always Alvin — in a run
  // it is the animal, with the animal's real max HP (st()'s maxHp
  // was alvinMaxHp(), wrong in a run: 33 for a Lv 5 cow whose real
  // max is 46).
  drawText(fighterName() + " Lv " + G.lv, 62, 11, 11);
  // hp bar
  ctx.fillStyle = "#3a2a22"; ctx.fillRect(62, 27, 104, 7);
  const frac = clamp(G.hp / fighterMaxHp(), 0, 1);
  ctx.fillStyle = frac > 0.5 ? "#58c850" : (frac > 0.25 ? "#f8b800" : "#f84030");
  ctx.fillRect(62, 27, 104 * frac, 7);
  if (!G.run) drawText("wagon " + rescuedCount() + "/12", 27, 26, 10, "#cdbf9f");
  // objective — its own row under the top bar (D-007): on a phone
  // the chip used to sit on the top row, where it covered the berry
  // count and Alvin's level and ran under the clock, hiding the
  // objective's own tail ("· Plants 0/96"). The font still steps
  // down until the chip fits the screen width, so it can never clip.
  const obj = objectiveText();
  let osize = 10;
  ctx.font = "bold " + osize + "px 'Courier New', monospace";
  let w = ctx.measureText(obj).width + 16;
  // the 8px floor still overflows the chip for the longest endgame
  // objective (65 chars) at the real 316px phone width — the text
  // spilled ~4px past the paper on both sides (Pass 18, measured in
  // the browser: 312px of text in a 304px chip). One more step, to
  // 7px, holds it inside the chip; shorter objectives never go there
  while (w > VW - 12 && osize > 7) {
    osize -= 1;
    ctx.font = "bold " + osize + "px 'Courier New', monospace";
    w = ctx.measureText(obj).width + 16;
  }
  w = Math.min(w, VW - 12);
  drawLightPanel(VW / 2 - w / 2, 48, w, 18);
  drawText(obj, VW / 2, 52, osize, INK, "center");
  ctx.fillStyle = "#c98a2a"; ctx.fillRect(VW / 2 - w / 2 + 6, 67, w - 12, 1); // D-048 R29: gold underline under the objective
  // day / clock (top-right) — the size steps down for 3-digit days
  // so "Day 123 23:59" still fits its panel (D-007)
  const hh = String(Math.floor(G.clockMin / 60)).padStart(2, "0");
  const mm = String(Math.floor(G.clockMin % 60)).padStart(2, "0");
  const dayStr = "Day " + (G.endgame ? G.endgame.day : G.day) + " " + hh + ":" + mm;
  let dsize = 10;
  ctx.font = "bold " + dsize + "px 'Courier New', monospace";
  while (ctx.measureText(dayStr).width > 70 && dsize > 8) {
    dsize -= 1;
    ctx.font = "bold " + dsize + "px 'Courier New', monospace";
  }
  // D-048 R28: a sun by day, a crescent by night, at the day chip's left edge
  const phase = skyPhase();
  drawPanel(VW - 100, 6, 94, 18);
  if (phase === "night") {
    ctx.fillStyle = "#f2ead8"; ctx.beginPath(); ctx.arc(VW - 91, 15, 4, 0, 7); ctx.fill();
    ctx.fillStyle = hudSeason().chip; ctx.beginPath(); ctx.arc(VW - 89, 14, 3.5, 0, 7); ctx.fill();
  } else {
    ctx.fillStyle = "#ffd97a"; ctx.beginPath(); ctx.arc(VW - 91, 15, 4, 0, 7); ctx.fill();
    ctx.strokeStyle = "#ffd97a"; ctx.lineWidth = 1;
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(VW - 91 + Math.cos(a) * 5.5, 15 + Math.sin(a) * 5.5);
      ctx.lineTo(VW - 91 + Math.cos(a) * 7, 15 + Math.sin(a) * 7);
      ctx.stroke();
    }
  }
  drawText(dayStr, VW - 43, 10, dsize, "#cdbf9f", "center");
  // area toast — below the objective row now, so the two never stack (D-007)
  if (G.time < G.areaToastT && G.areaKey) {
    ctx.font = "bold 22px Georgia, serif";
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(10,16,8,0.55)";
    const name = TEXT.areas[G.areaKey];
    const tw = Math.min(ctx.measureText(name).width + 28, VW - 12);
    ctx.fillRect(VW / 2 - tw / 2, 70, tw, 34);
    ctx.fillStyle = "#f2ead8"; ctx.fillText(name, VW / 2, 76);
    // D-048 R50: a gold rule under the area name, inside the band
    ctx.fillStyle = "#c98a2a"; ctx.fillRect(VW / 2 - tw / 2 + 12, 100, tw - 24, 1);
  }
  // toast (anchored to the real bottom edge) — the size steps down,
  // and a toast that still won't fit wraps to two lines in a taller
  // panel, so long toasts never spill past the panel edge (D-007)
  if (G.toast && G.time < G.toast.until && !G.dialogue) {
    let tsize = 11;
    ctx.font = "bold " + tsize + "px 'Courier New', monospace";
    let tw = ctx.measureText(G.toast.text).width + 20;
    while (tw > VW - 12 && tsize > 9) {
      tsize -= 1;
      ctx.font = "bold " + tsize + "px 'Courier New', monospace";
      tw = ctx.measureText(G.toast.text).width + 20;
    }
    if (tw <= VW - 12) {
      drawPanel(VW / 2 - tw / 2, VH - 38, tw, 20);
      ctx.fillStyle = "#c98a2a"; ctx.fillRect(VW / 2 - tw / 2, VH - 38, tw, 2); // D-048 R48: gold top border on the toast
      drawText(G.toast.text, VW / 2, VH - 33, tsize, "#ffd97a", "center");
    } else {
      const mc = Math.max(10, Math.floor((VW - 12 - 20) / (tsize * 0.6)));
      const tlines = wrapText(G.toast.text, mc).slice(0, 2);
      const w2 = Math.min(VW - 12, Math.max(...tlines.map(l => l.length)) * tsize * 0.6 + 20);
      drawPanel(VW / 2 - w2 / 2, VH - 52, w2, 34);
      ctx.fillStyle = "#c98a2a"; ctx.fillRect(VW / 2 - w2 / 2, VH - 52, w2, 2); // D-048 R48: gold top border on the toast
      tlines.forEach((ln, i) => drawText(ln, VW / 2, VH - 47 + i * 13, tsize, "#ffd97a", "center"));
    }
  }
}
function drawDialogue() {
  const d = G.dialogue; if (!d) return;
  const w = Math.min(VW - 16, 620), h = 66;
  const bx = (VW - w) / 2, by = VH - h - 10; // real bottom edge, centered
  drawBox(bx, by, w, h, true); // dialogue box: sprig in the corner (Pass 15)
  ctx.fillStyle = "#c98a2a"; ctx.fillRect(bx + 12, by + 8, w - 24, 1); // D-048 R30: gold rule inside the top edge
  const line = d.lines[d.i];
  const maxChars = dialogueWrapChars();
  const pages = textPages(line, maxChars);
  if (d.page === undefined) d.page = 0;
  if (d.page >= pages.length) d.page = pages.length - 1;
  const shown = pages[d.page].substring(0, Math.min(pages[d.page].length, d.chars | 0));
  const wrapped = wrapText(shown, maxChars);
  ctx.font = "bold 12px 'Courier New', monospace";
  ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillStyle = INK;
  wrapped.slice(0, 3).forEach((ln, i) => ctx.fillText(ln, bx + 12, by + 10 + i * 16));
  if (d.chars >= pages[d.page].length) { // blinking down-arrow: more waits
    if (((G.time / 400) | 0) % 2 === 0) { drawMoreMark(bx + w - 22, by + h - 18); drawText("▼", bx + w - 22, by + h - 18, 11, SELTXT); }
  }
}
function drawChoice() {
  const c = G.choice; if (!c) return;
  const w = Math.min(300, VW - 16), h = 44 + c.options.length * 16;
  const bx = (VW - w) / 2, by = Math.max(8, VH - h - 86); // floats just above the dialogue zone
  drawBox(bx, by, w, h);
  const wrapped = wrapText(c.prompt, clamp(Math.floor((w - 28) / 7.2), 10, 34));
  ctx.font = "bold 11px 'Courier New', monospace";
  ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillStyle = ACCENT;
  wrapped.slice(0, 2).forEach((ln, i) => ctx.fillText(ln, bx + 14, by + 10 + i * 13));
  ctx.font = "bold 12px 'Courier New', monospace";
  c.options.forEach((o, i) => {
    const y = by + 10 + wrapped.length * 13 + 4 + i * 16;
    if (i === c.sel) { ctx.fillStyle = SELTXT; ctx.fillText(">", bx + 14, y); }
    ctx.fillStyle = INK;
    ctx.fillText(o, bx + 28, y);
  });
}

// ---------------- drawing: title / select / controls ----------------
// A little blueberry cluster: three berries with crowns and two
// leaves. Used for the title's berry band and corner sprigs.
// Seasonal berry colours for the title band's clusters (Pass 16):
// the band is the game's signature and stays put — only the berries
// change: gold in fall, frosted pale in winter, blueberry blue in
// spring/summer. The logo sprigs keep the blueberry blue always.
const SEASON_TITLE_BERRY = {
  summer: ["#4a3f9e", "#a99be0", "#d8d4f0"],
  spring: ["#4a3f9e", "#a99be0", "#d8d4f0"],
  fall: ["#c98a2a", "#f4d06a", "#8a5a30"],
  winter: ["#a8c8e8", "#e8f2ff", "#ffffff"],
};
function drawBerryCluster(g, cx, cy, s, cols, soft) {
  const berry = (cols && cols[0]) || "#4a3f9e", hi = (cols && cols[1]) || "#a99be0", crown = (cols && cols[2]) || "#d8d4f0";
  g.fillStyle = "#3d7a35";
  g.beginPath(); g.ellipse(cx - 7 * s, cy - 2 * s, 5 * s, 2.5 * s, -0.5, 0, 7); g.fill();
  g.beginPath(); g.ellipse(cx + 7 * s, cy - 2 * s, 5 * s, 2.5 * s, 0.5, 0, 7); g.fill();
  const offs = [[-4, 0], [4, 0], [0, 4]];
  for (const o of offs) {
    g.fillStyle = berry; g.beginPath(); g.arc(cx + o[0] * s, cy + o[1] * s, 4.5 * s, 0, 7); g.fill();
    // D-051: on the title screen the soft variant draws NO highlight
    // dot and NO crown at all. D-041 had shrunk and dimmed them
    // (0.9x radius, 0.5 alpha), but the ablation proved they are the
    // white dots Daniel kept seeing: on the dark band every berry
    // still carried a pale dot and a pale crown tick. The berries keep
    // their colour, leaves and shape; only the two pale marks per
    // berry go away. The in-game dialogue-box sprig (drawBoxSprig)
    // never passes soft, so its full highlight is untouched.
    if (!soft) {
      g.fillStyle = hi; g.beginPath(); g.arc(cx + o[0] * s - 1.5 * s, cy + o[1] * s - 1.5 * s, 1.5 * s, 0, 7); g.fill();
      g.fillStyle = crown; g.fillRect(cx + o[0] * s - 1, cy + o[1] * s - 4.5 * s, 2, 2); // crown
    }
  }
}
function drawTitleScene() {
  // Closer farmyard diorama: the ground renders on a 32px grid
  // (15x10 tiles across the stage — near the in-game framing)
  // instead of the old 16px farmyard, with the house, barn, fence
  // and berry rows all scaled up to match and the wanderers at
  // near in-game size. Backdrop extends past the stage edges so a
  // zoomed title screen has no dark bands.
  const v = stageView();
  const smooth = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
  for (let ty = Math.floor(v.y0 / 32); ty <= Math.floor(v.y1 / 32); ty++)
    for (let tx = Math.floor(v.x0 / 32); tx <= Math.floor(v.x1 / 32); tx++) {
      let ch = ".";
      if (tx < 0 || tx > 14 || ty < 0 || ty > 9) {
        const h = hash2(tx * 3 + 11, ty * 5 + 7) % 16;
        ch = h === 0 ? "W" : (h <= 2 ? "M" : ".");
      }
      ctx.drawImage(tileCanvas(ch, tx, ty, 0), tx * 32, ty * 32, 32, 32);
    }
  ctx.imageSmoothingEnabled = smooth;
  // dawn sky behind the title band, with a low sun and a distant
  // tree line along the horizon. The dawn follows the loaded
  // save's season (summer at boot, before any save is loaded) —
  // spring pink, fall redder, winter pale; summer is exactly the
  // old sky
  const tsk = skySeason();
  const tseason = seasonKey(); // the yard follows the loaded save's season, like the sky
  const sky = ctx.createLinearGradient(0, v.y0, 0, 132);
  sky.addColorStop(0, "rgb(" + tsk.dawn[0] + ")"); sky.addColorStop(0.6, "rgb(" + tsk.dawn[1] + ")"); sky.addColorStop(1, "rgb(" + tsk.dawn[2] + ")");
  ctx.fillStyle = sky; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, 132 - v.y0);
  ctx.fillStyle = hexA(tsk.sun, 0.35); ctx.beginPath(); ctx.arc(v.x0 + 44, 104, 21, 0, 7); ctx.fill();
  ctx.fillStyle = tsk.sun; ctx.beginPath(); ctx.arc(v.x0 + 44, 104, 13, 0, 7); ctx.fill();
  ctx.fillStyle = "#3d7a35";
  for (let x = Math.floor(v.x0 / 18) * 18; x < v.x1; x += 18) {
    const r = 8 + hash2(x, 7) % 7;
    ctx.beginPath(); ctx.arc(x + 9, 126, r, 0, 7); ctx.fill();
  }
  // a couple of clouds high in the sky — only visible where the
  // stage view extends above the stage on tall screens
  ctx.fillStyle = tsk.cloud;
  for (let i = 0; i < 2; i++) {
    const cx = v.x0 + ((i * 211 + G.time * 6) % Math.max(1, v.x1 - v.x0 + 160)) - 80;
    const cy = -150 + i * 62;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 30, 9, 0, 0, 7);
    ctx.ellipse(cx + 20, cy + 4, 20, 8, 0, 0, 7);
    ctx.fill();
  }
  // D-048 R23: two tiny birds crossing the dawn sky, riding the same drift as the clouds
  ctx.strokeStyle = "rgba(60,50,40,0.7)"; ctx.lineWidth = 1.5;
  for (let k = 0; k < 2; k++) {
    const bxx = v.x0 + ((k * 260 + G.time * 8) % Math.max(1, v.x1 - v.x0 + 120)) - 60, byy = 34 + k * 22;
    ctx.beginPath(); ctx.moveTo(bxx - 4, byy); ctx.quadraticCurveTo(bxx, byy - 3, bxx + 4, byy); ctx.stroke();
  }
  // seasonal scatter on the open lawn (Pass 16): fallen leaves in
  // fall, snow patches in winter, petals in spring; summer stays
  // clean, as before. Deterministic positions in the lawn between
  // the buildings (x 132–316) and above the fence — clear of the
  // house, barn, fence, path, and berry rows.
  if (tseason !== "summer") {
    for (let i = 0; i < 12; i++) {
      const sx = 132 + (hash2(i * 13 + 5, 9) % 184);
      const sy = 152 + (hash2(i * 7 + 3, 4) % 36);
      if (tseason === "fall") {
        ctx.fillStyle = i % 2 ? "#c96a2e" : "#d9a832";
        ctx.beginPath(); ctx.ellipse(sx, sy, 3, 2, (i % 3 - 1) * 0.5, 0, 7); ctx.fill();
      } else if (tseason === "winter") {
        ctx.fillStyle = "rgba(238,242,246,0.55)";
        ctx.beginPath(); ctx.ellipse(sx, sy, 8, 3, 0, 0, 7); ctx.fill();
      } else { // spring petals on the lawn — D-015: soft, not near-white
        ctx.fillStyle = i % 2 ? "rgba(244,178,196,0.9)" : "rgba(255,255,255,0.55)";
        ctx.beginPath(); ctx.ellipse(sx, sy, 3, 2, (i % 3 - 1) * 0.5, 0, 7); ctx.fill();
      }
    }
  }
  // house and barn, scaled up 1.5x and sitting below the title band
  ctx.save(); ctx.translate(24, 126); ctx.scale(1.5, 1.5); drawHouseProp(ctx, 0, 0); ctx.restore();
  ctx.save(); ctx.translate(330, 122); ctx.scale(1.5, 1.5); drawBarnProp(ctx, 0, 0); ctx.restore();
  // fence
  ctx.fillStyle = "#8a5a33";
  for (let x = 132; x < 318; x += 16) { ctx.fillRect(x, 194, 4, 12); }
  ctx.fillRect(132, 198, 186, 3);
  if (tseason === "winter") { // snow caps the rail and the posts
    ctx.fillStyle = "rgba(238,242,246,0.85)";
    ctx.fillRect(132, 197, 186, 2);
    for (let x = 132; x < 318; x += 16) { ctx.fillRect(x, 193, 4, 2); }
  }
  // path
  ctx.fillStyle = "#c9b083"; ctx.fillRect(v.x0, 214, v.x1 - v.x0, 14);
  if (tseason === "fall") { // leaves drifted onto the path
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? "#c96a2e" : "#d9a832";
      ctx.beginPath(); ctx.ellipse(150 + hash2(i * 17 + 2, 6) % 180, 217 + hash2(i * 5 + 1, 8) % 8, 3, 2, 0, 0, 7); ctx.fill();
    }
  } else if (tseason === "spring") { // blossom flecks on the path — D-015: soft, not near-white
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? "rgba(244,178,196,0.9)" : "rgba(255,255,255,0.55)";
      ctx.beginPath(); ctx.ellipse(150 + hash2(i * 17 + 2, 6) % 180, 217 + hash2(i * 5 + 1, 8) % 8, 2.5, 2, 0, 0, 7); ctx.fill();
    }
  }
  // blueberry rows, in fruit and in flower, scaled up to match
  const fake = { stage: 4, weeds: false, needsWater: false, blanket: false };
  const fake2 = { stage: 2, weeds: false, needsWater: false, blanket: false };
  for (let i = 0; i < 6; i++) {
    ctx.save(); ctx.translate(96 + i * 52, 236); ctx.scale(1.75, 1.75); drawPlantedBush(ctx, 0, 0, fake, G.time); ctx.restore();
    ctx.save(); ctx.translate(96 + i * 52, 264); ctx.scale(1.75, 1.75); drawPlantedBush(ctx, 0, 0, fake2, G.time); ctx.restore();
  }
  // wanderers — walk-sheet frames when a sheet exists, else the cast portrait
  for (const w of G.wanderers) {
    const moving = w.wait <= 0;
    const wpx = w.key === "lily" ? 30 : (w.isDog ? 44 : 38);
    drawWalkChar(ctx, w.key, w.x, w.y + 15, wpx, w.dir || "down", moving, w.dist || 0);
  }
  // drifting petals over the yard — seasonal (Pass 16): pink petals
  // in spring, gold/red leaves in fall, slow snow in winter. D-015:
  // the pale summer petals were near-white (0.85–0.9 alpha) and read
  // as white specks on the lawn — softened to 0.55. D-051: the
  // ablation showed the summer motes still read as pale specks
  // (only ~90px, but the only unexplained pale marks on the lawn),
  // so the drift is skipped in summer entirely — the title keeps
  // its clouds, birds and wanderers for life. Spring petals, fall
  // leaves and winter snow keep drifting: coloured, they read as
  // what they are.
  const drift = {
    summer: { cols: ["rgba(238,242,255,0.55)"], w: 3, h: 2, pxS: 7, pyS: 11 },
    spring: { cols: ["rgba(244,178,196,0.9)", "rgba(255,255,255,0.55)"], w: 3.5, h: 2.5, pxS: 8, pyS: 12 },
    fall: { cols: ["#d9a832", "#c96a2e"], w: 3, h: 2, pxS: 7, pyS: 9 },
    winter: { cols: ["rgba(255,255,255,0.9)"], w: 2, h: 2, pxS: 4, pyS: 5 },
  }[tseason] || { cols: ["rgba(238,242,255,0.85)"], w: 3, h: 2, pxS: 7, pyS: 11 };
  if (tseason !== "summer") for (let i = 0; i < 5; i++) { // D-051: no summer drift (see above)
    const px = v.x0 + ((i * 97 + G.time * drift.pxS) % Math.max(1, v.x1 - v.x0));
    const py = 150 + ((i * 61 + G.time * drift.pyS) % 140);
    ctx.fillStyle = drift.cols[i % drift.cols.length];
    ctx.beginPath(); ctx.ellipse(px, py, drift.w, drift.h, Math.sin(G.time + i) * 0.6, 0, 7); ctx.fill();
  }
  // blueberry band along the bottom edge — anchored to the bottom
  // of the stage view (not the 10-tile stage), so on tall screens
  // it hugs the screen's bottom edge instead of floating mid-frame
  // with grass below it. The yard's grass already extends to the
  // view edge, so the band sits on the lawn at the bottom; on
  // desktop v.y1 is 320, so the band stays exactly where it was.
  // Clusters skip the centre strip where the book links overlay it.
  const bandY = v.y1 - 14;
  ctx.fillStyle = "#2c5a2e"; ctx.fillRect(v.x0, bandY, v.x1 - v.x0, 14);
  const bandBerry = SEASON_TITLE_BERRY[tseason] || SEASON_TITLE_BERRY.summer;
  for (let x = Math.floor(v.x0 / 44) * 44; x < v.x1; x += 44) {
    const cx = x + 22;
    if (cx > 170 && cx < 310) continue;
    drawBerryCluster(ctx, cx, bandY + 5, 1, bandBerry, true); // +5, not +7: the cluster's
    // berries overhang its centre by ~8.5 units, so centred at +7
    // they would poke 1.5 units past the band's bottom edge — which
    // is now the screen edge and would clip them
  }
}
function drawTitle() {
  drawTitleScene();
  const v = stageView();
  ctx.fillStyle = "rgba(10,18,8,0.45)"; ctx.fillRect(v.x0, 0, v.x1 - v.x0, 128);
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  // berry sprigs flanking the logo (cropped on narrow phones, where
  // the small cluster under the subtitle carries the motif instead)
  // D-041: soft highlights on the title screen — the pale dots read
  // as white speckles at full strength.
  drawBerryCluster(ctx, 24, 26, 1.6, null, true);
  drawBerryCluster(ctx, 456, 26, 1.6, null, true);
  // the name must fit the visible (safe) width even at full zoom
  ctx.font = "bold 34px Georgia, serif";
  const nameW = ctx.measureText(TEXT.title.name).width, visW = v.x1 - v.x0;
  if (nameW > visW - 20) ctx.font = "bold " + Math.max(16, Math.floor(34 * (visW - 20) / nameW)) + "px Georgia, serif";
  // embossed logo: deep-blue base, mid-blue layer, gold face, cream top light
  ctx.fillStyle = "#1e2a6e"; ctx.fillText(TEXT.title.name, 243, 22);
  ctx.fillStyle = "#2a4a9e"; ctx.fillText(TEXT.title.name, 241, 20);
  ctx.fillStyle = "#ffd97a"; ctx.fillText(TEXT.title.name, 240, 18);
  ctx.fillStyle = "rgba(255,240,176,0.75)"; ctx.fillText(TEXT.title.name, 240, 17);
  ctx.font = "italic bold 13px Georgia, serif"; ctx.fillStyle = "#f2ead8";
  ctx.fillText(TEXT.title.sub, 240, 56);
  drawBerryCluster(ctx, 240, 70, 0.9, null, true);
  ctx.fillStyle = "#ffd97a"; ctx.fillRect(205, 80, 70, 1); // D-048 R21: gold rule under the subtitle
  const items = titleItems();
  G._titleItems = items;
  ctx.font = "bold 15px 'Courier New', monospace";
  items.forEach((it, i) => {
    const y = 84 + i * 20;
    if (i === G.titleSel) { ctx.fillStyle = "#ffd97a"; ctx.fillText(">", 168, y); }
    ctx.fillStyle = i === G.titleSel ? "#ffd97a" : "#f2ead8";
    ctx.fillText(it, 240, y);
  });
  // D-050: the three slots, so a player can tell them apart at a
  // glance — the active slot is gold and marked. The block sits on
  // a STRONG dark strip (0.7, not the 0.45 the "Inspired by" line
  // uses): the title's wanderers roam this exact band, and at 0.45
  // they showed through and muddied the rows.
  const slotY = 84 + items.length * 20 + 12;
  ctx.fillStyle = "rgba(10,18,8,0.7)";
  ctx.fillRect(240 - 152, slotY - 5, 304, 3 * 16 + 9);
  ctx.font = "bold 10px 'Courier New', monospace";
  ctx.textAlign = "left"; ctx.textBaseline = "top";
  for (let n = 1; n <= 3; n++) {
    const s = slotSummary(n);
    const line = s ? fmt(TEXT.title.slotLine, { n: n, day: s.day, plants: s.plants, berries: s.berries })
                   : fmt(TEXT.title.slotEmpty, { n: n });
    const y = slotY + (n - 1) * 16;
    ctx.fillStyle = n === G.slot ? "#ffd97a" : "#cdbf9f";
    if (n === G.slot) ctx.fillText(">", 240 - 144, y);
    ctx.fillText(line, 240 - 134, y);
  }
  ctx.textAlign = "center";
  if (!G.worldReady && !G.loadError) drawText(TEXT.title.growing, 240, 296, 11, "#cdbf9f", "center");
  if (G.loadError) drawText(TEXT.misc.noWorld, 240, 296, 11, "#e88", "center");
  if (G.worldReady) {
    // D-048 R22: a soft dark strip behind the line, so it never sits on the diorama bushes
    ctx.font = "bold 11px 'Courier New', monospace";
    const iw = ctx.measureText(TEXT.title.inspired).width;
    ctx.fillStyle = "rgba(10,18,8,0.45)";
    ctx.fillRect(240 - iw / 2 - 8, 293, iw + 16, 17);
    drawText(TEXT.title.inspired, 240, 296, 11, "#cdbf9f", "center");
  }
}
// Select-portrait height for a lead: its in-game height (every lead
// draws at width 45 in play), scaled together so the tallest lead
// fits the 52px portrait cell. At width 45 the sheet heights are
// Frank 54, Constance 58, Jeremiah 72, Zoey 40, Lily 36, Oma 63,
// so the scale is 52/72: Lily lands at ~63% of Constance and Zoey
// at ~69%, and every portrait's feet share one baseline. A fixed
// 52 for everyone made the children as tall as the adults here —
// Lily and Zoey took up the full portrait height. Falls back to 52
// while a sheet is still loading.
// D-042: the select screen lists the family leads, plus — once any
// kind is unlocked — a SURVIVAL RUN tile; the run screen lists the
// unlocked animals plus a back tile. One list, one grid (4 + 3),
// the same arrows + confirm on every input. No perks: the unlock
// itself (playing as the animal) is the reward for now.
function selectList() {
  const mode = G.selectMode || "journey";
  if (mode === "run") {
    return unlockedKinds().map(k => ({ type: "animal", key: k }))
      .concat([{ type: "mode", key: "journey" }]);
  }
  const list = LEAD_KEYS.map(k => ({ type: "lead", key: k }));
  if (unlockedKinds().length) list.push({ type: "mode", key: "run" });
  return list;
}
function selectPortraitH(key, list) {
  const im = walkImg(key);
  if (!im) return 52;
  const meta = walkMeta(key, im);
  const at45 = 45 * (meta.b - meta.t) / (meta.r - meta.l);
  let tallest = 0;
  for (const e of list) {
    if (e.type === "mode") continue;
    const im2 = walkImg(e.key);
    if (!im2) return 52;
    const m2 = walkMeta(e.key, im2);
    tallest = Math.max(tallest, 45 * (m2.b - m2.t) / (m2.r - m2.l));
  }
  return tallest > 0 ? at45 * 52 / tallest : 52;
}
function drawSelect() {
  // backdrop fills the whole screen, even where the zoomed stage
  // view extends past the 480x320 stage
  const v = stageView();
  ctx.fillStyle = "#20391a"; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
  for (let ty = Math.floor(v.y0 / 16); ty <= Math.floor(v.y1 / 16); ty++)
    for (let tx = Math.floor(v.x0 / 16); tx <= Math.floor(v.x1 / 16); tx++)
      ctx.drawImage(tileCanvas(".", tx, ty, 0), tx * 16, ty * 16);
  // D-048 R25: a soft vignette over the grass backdrop, so the eye stays on the box
  const svg = ctx.createRadialGradient(240, 160, 120, 240, 160, 340);
  svg.addColorStop(0, "rgba(8,12,8,0)"); svg.addColorStop(1, "rgba(8,12,8,0.22)");
  ctx.fillStyle = svg; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
  // the box narrows to the visible safe zone when the stage is zoomed
  const bw = Math.min(420, (v.x1 - v.x0) - 16), bx = 240 - bw / 2;
  drawBox(bx, 14, bw, 292);
  const list = selectList();
  const n = list.length;
  drawText((G.selectMode || "journey") === "run" ? TEXT.select.runHeading : TEXT.select.heading, 240, 24, 16, ACCENT, "center");
  ctx.fillStyle = "#c98a2a"; ctx.fillRect(200, 44, 80, 1); // D-048 R26: gold rule under the heading
  // two rows (4 + 3) so every portrait stays inside the safe zone;
  // the row width is the row's own count, so a short row centres
  list.forEach((e, i) => {
    const row = i < 4 ? 0 : 1, colI = row === 0 ? i : i - 4, cols = row === 0 ? Math.min(4, n) : Math.max(0, n - 4);
    const x = 240 + (colI - (cols - 1) / 2) * 82, y = row === 0 ? 46 : 118;
    const label = e.type === "lead" ? TEXT.leads[e.key].name
      : e.type === "animal" ? TEXT.animals[e.key].name
      : e.key === "run" ? TEXT.select.runTile : TEXT.select.journeyTile;
    // every portrait cell wears a thin seasonal inner rule (Pass 16,
    // the pass-15 SEASON_BOX rule) — the selected lead's 2px red box
    // draws over it. The cell geometry is the D-007 selection box.
    ctx.font = "bold 10px 'Courier New', monospace";
    const nw = Math.max(54, ctx.measureText(label).width + 12);
    ctx.strokeStyle = boxSeason().rule; ctx.globalAlpha = 0.7; ctx.lineWidth = 1;
    ctx.strokeRect(x - nw / 2, y - 5, nw, 74); ctx.globalAlpha = 1;
    if (i === G.selIdx) {
      // D-048 R24: a soft gold halo behind the selected cell
      ctx.fillStyle = "rgba(255,217,122,0.18)";
      ctx.fillRect(x - nw / 2 - 4, y - 9, nw + 8, 82);
      // the box fits the lead's name: "Jeremiah" used to stick out
      // past the sides and the bottom edge struck through it (D-007)
      ctx.strokeStyle = SELTXT; ctx.lineWidth = 2; ctx.strokeRect(x - nw / 2, y - 5, nw, 74);
    }
    if (e.type === "mode") {
      // a mode tile has no portrait — a big arrow in the cell, the
      // label below it like every other entry
      drawText(e.key === "run" ? "→" : "←", x, y + 14, 24, i === G.selIdx ? SELTXT : INK, "center");
    } else {
      // the portrait IS the in-game character: the walk sheet's
      // down-facing stand frame (cast PNG only while it loads), at
      // true relative size and sharing the y+52 baseline
      // D-048 R19: a soft ground shadow under the portrait's feet, so the cell reads as a floor
      ctx.fillStyle = "rgba(30,45,25,0.22)";
      ctx.beginPath(); ctx.ellipse(x, y + 52, 20, 2.5, 0, 0, 7); ctx.fill();
      const ph = selectPortraitH(e.key, list);
      if (!drawWalkPortrait(ctx, e.key, x, y + 52 - ph, ph)) {
        if (e.type === "lead") {
          const im = IMG.cast[e.key];
          if (im && imgReady(im)) {
            const pw = ph * im.width / im.height;
            ctx.drawImage(im, x - pw / 2, y + 52 - ph, pw, ph);
          } else {
            ctx.fillStyle = "#d8d4c4"; ctx.fillRect(x - 16, y + 6, 32, 40);
          }
        } else {
          // an animal has no cast portrait — a blank cell while its sheet loads
          ctx.fillStyle = "#d8d4c4"; ctx.fillRect(x - 16, y + 6, 32, 40);
        }
      }
    }
    drawText(label, x + 1, y + 56, 10, i === G.selIdx ? SELTXT : INK, "center");
  });
  // description block for the selected entry
  const sel = list[G.selIdx];
  let title, lines;
  if (sel.type === "lead") {
    const lead = TEXT.leads[sel.key];
    title = lead.name.toUpperCase();
    lines = [TEXT.select.sigLabel + " " + lead.sigDesc, TEXT.select.perkLabel + " " + lead.perkDesc];
  } else if (sel.type === "animal") {
    title = TEXT.animals[sel.key].name.toUpperCase();
    lines = [TEXT.select.runLabel + " " + TEXT.run.blurb, TEXT.animals[sel.key].runDesc];
  } else if (sel.key === "run") {
    title = TEXT.select.runTile;
    lines = [TEXT.select.runDesc, unlockedKinds().map(k => TEXT.animals[k].name).join(" · ")];
  } else {
    title = TEXT.select.heading;
    lines = [TEXT.select.journeyDesc, ""];
  }
  drawText(title, 240, 192, 14, ACCENT, "center");
  ctx.font = "bold 11px 'Courier New', monospace"; ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.fillStyle = INK;
  // the wrap is derived from the box, not fixed: at 52 chars the
  // lines overhung both box edges on a phone (D-007)
  const selChars = Math.min(52, Math.floor((bw - 24) / 6.6));
  wrapText(lines[0], selChars).forEach((ln, i) => ctx.fillText(ln, 240, 212 + i * 14));
  if (lines[1]) wrapText(lines[1], selChars).forEach((ln, i) => ctx.fillText(ln, 240, 242 + i * 14));
  drawText((G.selectMode || "journey") === "run" ? TEXT.select.runHint : TEXT.select.hint, 240, 272, 10, DIMTXT, "center");
  drawText(TEXT.misc.chooseLead, 240, 286, 10, DIMTXT, "center");
}
function drawControlsBody(bx, by, bw) { // body of the controls box, at its origin; bw = box width
  drawText(TEXT.controls.heading, bx + bw / 2, by + 16, 16, ACCENT, "center");
  // the longest line is 46 chars: at the full 360px box it fits at
  // 12px from bx+32; in a narrower box step down a size and margin.
  // Measure it: the 12px line used to lose its last letter past the
  // box's right edge on the title screen (D-007)
  const narrow = bw < 360;
  let fsize = narrow ? 11 : 12, tx = bx + (narrow ? 20 : 32);
  // measure the real longest line: the old 0.6em-per-char estimate
  // under-read the fallback monospace at 11px, so the Gamepad and
  // Touch lines ran past the box's right edge at 360px (Pass 15,
  // verified pre-existing against HEAD). Step the size down once,
  // the D-007 way (12 -> 11 with the margin to match), then pull the
  // margin in before shrinking the text any further, never below 9px.
  const lineW = () => {
    ctx.font = "bold " + fsize + "px 'Courier New', monospace";
    return Math.max(...TEXT.controls.lines.map(l => ctx.measureText(l).width));
  };
  if (lineW() > bw - (tx - bx) - 8 && fsize === 12) { fsize = 11; tx = bx + 20; }
  if (lineW() > bw - (tx - bx) - 8) tx = bx + 12;
  while (lineW() > bw - (tx - bx) - 8 && fsize > 9) fsize -= 1;
  ctx.font = "bold " + fsize + "px 'Courier New', monospace"; ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillStyle = INK;
  TEXT.controls.lines.forEach((ln, i) => ctx.fillText(ln, tx, by + 52 + i * 20));
  const m = TEXT.controls.music + ": " + (Music.on ? TEXT.controls.on : TEXT.controls.off);
  ctx.fillStyle = G.ctrlSel === 0 ? SELTXT : INK;
  ctx.fillText((G.ctrlSel === 0 ? "> " : "  ") + m, tx, by + 52 + TEXT.controls.lines.length * 20 + 8);
  ctx.fillStyle = G.ctrlSel === 1 ? SELTXT : INK;
  ctx.fillText((G.ctrlSel === 1 ? "> " : "  ") + TEXT.controls.back, tx, by + 52 + TEXT.controls.lines.length * 20 + 32);
}
function drawControls() {
  ctx.fillStyle = "#1d2b1a"; ctx.fillRect(0, 0, 480, 320);
  drawBox(60, 24, 360, 272);
  drawControlsBody(60, 24, 360);
}

// ---------------- battles ----------------
const FOE_STATS = {
  beetle: { hp: 14, atk: 4, xp: 9 }, bird: { hp: 12, atk: 3, xp: 9 },
  deer: { hp: 20, atk: 5, xp: 13 }, chokeweed: { hp: 16, atk: 4, xp: 12 },
  goose: { hp: 18, atk: 5, xp: 13 }, frost: { hp: 16, atk: 6, xp: 13 },
  thief: { hp: 18, atk: 5, xp: 14 }, // D-038: mid-route foe, same band as deer/goose
  stag: { hp: 48, atk: 8, xp: 30 }, barber: { hp: 42, atk: 7, xp: 28 },
};
// ---------------- foe distance scaling (Daniel, Dec 4, 2026) ------
// A foe's strength scales with the STRAIGHT-LINE distance (in tiles)
// between the encounter and the starting house (G.startTile), instead
// of the old westward-x "progress" plus a per-rescue HP bonus (the
// rescue term double-counted journey progress — distance carries it
// now, and north/south distance counts too). Within the grace radius
// foes are at their unscaled FOE_STATS baseline, so the opening
// stretch is never harder than the old baseline; the factor then
// grows linearly to its caps at DIST_SCALE_FULL_TILES (the house ->
// barn distance is ~501 tiles, so the caps land at the barn end).
// One factor drives every battle foe — bosses included: there is no
// second boss multiplier to stack on top, so at their crossings the
// Stag/Barber land within a point or two of their old effective
// stats. XP scales with the HP multiplier, so distant fights pay
// proportionally more. In a survival run the D-043 0.65 factor still
// applies AFTER this one (see startBattle).
const DIST_SCALE_GRACE_TILES = 30; // no scaling within this radius of the house
const DIST_SCALE_FULL_TILES = 500; // full strength at this distance from the house
const DIST_SCALE_HP_MAX = 1.8;     // HP (and XP) multiplier cap at full distance
const DIST_SCALE_ATK_MAX = 1.5;    // ATK multiplier cap at full distance
function foeDistScale(pt) {
  const d = Math.hypot(pt.x - G.startTile.x, pt.y - G.startTile.y);
  const t = clamp((d - DIST_SCALE_GRACE_TILES) / (DIST_SCALE_FULL_TILES - DIST_SCALE_GRACE_TILES), 0, 1);
  return { t: t, hp: 1 + t * (DIST_SCALE_HP_MAX - 1), atk: 1 + t * (DIST_SCALE_ATK_MAX - 1) };
}
const MOVE_DEFS = [
  { id: "bark", lv: 1 }, { id: "nudge", lv: 1 }, { id: "bound", lv: 5 },
  { id: "guard", lv: 8 }, { id: "dig", lv: 11 },
];
function knownMoves() {
  if (G.run) return ANIMAL_MOVE_DEFS[G.run.animal].filter(m => m.lv <= G.lv);
  return MOVE_DEFS.filter(m => m.lv <= G.lv);
}
// ---------------- animal combat (D-043) ----------------
// In a survival run the animal fights with its own moves, not
// Alvin's. Same shape as Alvin's five (two at Lv 1, one at Lv 5
// that startles, a utility at Lv 8, a heavy one at Lv 11) so the
// fight menu, XP curve, and level gates all work unchanged — only
// the names, hit lines (TEXT.animalMoves), and effects differ.
// fx: "none" damage, "skip" damage + 30% foe loses its turn,
// "guard" no damage, halve incoming for 2 turns, "heal" +8 HP.
// Base HP per kind is the animal's honest sturdiness (a moose is
// not a chicken); +3 per level, against Alvin's 22 + 8/3 per level.
// calm is the kind's CALM bonus: sheep soothe, geese and moose do not.
const ANIMAL_STATS = {
  cow: { maxHp: 34, calm: 0.05 },
  chicken: { maxHp: 24, calm: 0 },
  sheep: { maxHp: 30, calm: 0.10 },
  duck: { maxHp: 26, calm: 0.05 },
  goose: { maxHp: 28, calm: -0.05 },
  moose: { maxHp: 38, calm: -0.05 },
};
const ANIMAL_MOVE_DEFS = {
  cow: [
    { id: "low", lv: 1, base: 5, fx: "none" },
    { id: "headbutt", lv: 1, base: 4, fx: "none" },
    { id: "trample", lv: 5, base: 7, fx: "skip" },
    { id: "steady", lv: 8, base: 0, fx: "guard" },
    { id: "charge", lv: 11, base: 9, fx: "none" },
  ],
  chicken: [
    { id: "peck", lv: 1, base: 5, fx: "none" },
    { id: "scratch", lv: 1, base: 4, fx: "none" },
    { id: "flutter", lv: 5, base: 7, fx: "skip" },
    { id: "dustbath", lv: 8, base: 0, fx: "heal" },
    { id: "spurkick", lv: 11, base: 9, fx: "none" },
  ],
  sheep: [
    { id: "baa", lv: 1, base: 5, fx: "none" },
    { id: "headbutt", lv: 1, base: 4, fx: "none" },
    { id: "ram", lv: 5, base: 7, fx: "skip" },
    { id: "woolshield", lv: 8, base: 0, fx: "guard" },
    { id: "stampede", lv: 11, base: 9, fx: "none" },
  ],
  duck: [
    { id: "quack", lv: 1, base: 5, fx: "none" },
    { id: "peck", lv: 1, base: 4, fx: "none" },
    { id: "splash", lv: 5, base: 7, fx: "skip" },
    { id: "dive", lv: 8, base: 0, fx: "guard" },
    { id: "wingbuffet", lv: 11, base: 9, fx: "none" },
  ],
  goose: [
    { id: "honk", lv: 1, base: 5, fx: "none" },
    { id: "bite", lv: 1, base: 4, fx: "none" },
    { id: "wingslap", lv: 5, base: 7, fx: "skip" },
    { id: "graze", lv: 8, base: 0, fx: "heal" },
    { id: "wingrush", lv: 11, base: 9, fx: "none" },
  ],
  moose: [
    { id: "bellow", lv: 1, base: 5, fx: "none" },
    { id: "stomp", lv: 1, base: 4, fx: "none" },
    { id: "antlersweep", lv: 5, base: 7, fx: "skip" },
    { id: "antlerguard", lv: 8, base: 0, fx: "guard" },
    { id: "trample", lv: 11, base: 9, fx: "none" },
  ],
};
// Bramble healing (D-043): a bramble eaten in a run restores 8 HP —
// the same as a heal move, about a quarter of a Lv 1 animal and a
// sixth at Lv 5. Worth detouring for, never a full heal.
const BRAMBLE_HEAL = 8;
function animalMaxHp(kind) {
  kind = kind || (G.run && G.run.animal);
  return Math.round(ANIMAL_STATS[kind].maxHp + (G.lv - 1) * 3);
}
function animalAtk() { return Math.round(G.lv * 2 / 3); } // same rate as Alvin
function fighterName() { return G.run ? TEXT.animals[G.run.animal].name : "Alvin"; }
function fighterMaxHp() { return G.run ? animalMaxHp() : alvinMaxHp(); }
function fighterTurn() {
  return G.run ? fmt(TEXT.battle.animalTurn, { kind: TEXT.animals[G.run.animal].name.toLowerCase() }) : TEXT.battle.alvinTurn;
}
function moveName(id) {
  return G.run ? TEXT.animalMoves[G.run.animal].moves[id] : TEXT.alvin.moves[id];
}
function startBattle(foeKey, opts) {
  opts = opts || {};
  const pt = playerTile();
  const dist = foeDistScale(pt); // distance-from-house scaling (see FOE_STATS)
  const base = FOE_STATS[foeKey];
  // D-043: a run animal fights alone — no family LEAD moves, no bag,
  // no Frank heal — against foes scaled for a journey Alvin WITH
  // all of that. At 1.0 the Stag (83 HP, ~12 atk at the crossing)
  // is a wall, not a threat: a Lv 5 moose (50 HP, ~10/round) would
  // take ~48 before killing it. At 0.65 the Stag is 54 HP / 8 atk:
  // six rounds, ~40 taken — winnable with a bramble beforehand, a
  // guard, or a CALM finish below 35%. Thieves and random foes scale
  // with it, so the whole run stays tense but passable.
  const runScale = G.run ? 0.65 : 1;
  G.battle = {
    foe: foeKey, def: TEXT.foes[foeKey], boss: !!opts.boss,
    foeLv: Math.max(2, Math.round(3 + dist.t * 7 + (opts.boss ? 4 : 0))), // plate display only
    foeHp: Math.round(base.hp * dist.hp * runScale), foeMax: Math.round(base.hp * dist.hp * runScale),
    foeAtk: Math.round(base.atk * dist.atk * runScale),
    xpVal: Math.round(base.xp * dist.hp),
    phase: "msg", msgQueue: [], afterMsgs: null, sel: 0,
    guardTurns: 0, pieUsed: false, entangled: false, entangleSpent: false, foeSkip: false,
    onWin: opts.onWin || null, shake: 0,
  };
  const B = G.battle;
  G.battleFx = 0.66; // encounter flash plays before the battle is revealed
  const intro = [B.def.intro];
  if (G.lead === "lily" && !B.boss && Math.random() < 0.25) {
    battleMsg(intro.concat([TEXT.battle.lilyRelent, B.def.relent]), () => endBattleWin(true));
  } else {
    battleMsg(intro, () => { B.phase = "menu"; });
  }
}
function battleMsg(msgs, after) {
  const B = G.battle; if (!B) return;
  B.msgQueue = msgs.slice(); B.afterMsgs = after || null; B.phase = "msg"; B.chars = 0;
}
function endBattleWin(byCalm) {
  const B = G.battle; if (!B) return;
  let xp = byCalm ? Math.max(1, Math.round(B.xpVal / 2)) : B.xpVal;
  G.xp += xp;
  // D-043: in a run the animal gains the XP and learns its own moves
  const name = fighterName(), kind = G.run && G.run.animal;
  const msgs = [fmt(G.run ? TEXT.battle.animalXpGain : TEXT.battle.xpGain, { name: name, xp: xp })];
  while (G.xp >= xpNext() && G.lv < 12) {
    G.xp -= xpNext(); G.lv++;
    msgs.push(fmt(G.run ? TEXT.battle.animalLevelUp : TEXT.battle.levelUp, { name: name, lv: G.lv }));
    const defs = G.run ? ANIMAL_MOVE_DEFS[kind] : MOVE_DEFS;
    for (const m of defs) if (m.lv === G.lv) msgs.push(fmt(G.run ? TEXT.battle.animalLearned : TEXT.battle.learned, { name: name, move: moveName(m.id) }));
    G.hp = Math.min(fighterMaxHp(), G.hp + 6);
  }
  const onWin = B.onWin;
  battleMsg(msgs, () => { G.battle = null; G.encCooldown = 8; if (onWin) onWin(); });
}
function endBattleEscape() {
  G.battle = null; G.encCooldown = 8;
}
function endBattleFlag() {
  const B = G.battle;
  // D-043: a run loss ends the run — there is no waking at a rest
  // with berries to spill (a run has no berries, no rest). Back to
  // the run screen on the select list; the journey save is untouched
  // (saveGame already no-ops in a run).
  if (G.run) {
    const kind = G.run.animal;
    battleMsg(TEXT.run.lost.map(l => fmt(l, { kind: TEXT.animals[kind].name.toLowerCase() })), () => {
      G.battle = null; G.run = null; G.runWon = false;
      G.mode = "select"; G.selectMode = "run"; G.selIdx = 0;
    });
    return;
  }
  // D-038: a thief's win is a robbery, not just a spill — say so
  // before the wake line. The cut itself is the same 10% the flag
  // has always taken (floor of berries * 0.9), so the reset — wake
  // at the last rest, Alvin healed — is identical.
  const msgs = [TEXT.battle.flag];
  if (B.foe === "thief") msgs.push(TEXT.battle.thiefRobbed);
  msgs.push(TEXT.battle.flagWake);
  battleMsg(msgs, () => {
    G.battle = null;
    G.berries = Math.floor(G.berries * 0.9);
    G.hp = alvinMaxHp();
    G.px = G.restX; G.py = G.restY; G.trail = [];
    G.ax = G.px - 54; G.ay = G.py;
    G.encCooldown = 10;
  });
}
function foeAct() {
  const B = G.battle; if (!B) return;
  if (B.foeHp <= 0) { battleMsg([fmt(TEXT.battle.foeYields, { foe: B.def.name })], () => endBattleWin(false)); return; }
  if (B.foeSkip) {
    B.foeSkip = false;
    B.entangleSpent = false; // D-037: same reset as the menu path below
    battleMsg([fmt(TEXT.battle.foeStartled, { foe: B.def.name })], () => { B.phase = "menu"; });
    return;
  }
  const msgs = [];
  let dmg = B.foeAtk + ((Math.random() * 4) | 0) - 1;
  const kind = G.run && G.run.animal; // D-043: the foe's lines name the fighter
  if (B.foe === "goose" && Math.random() < 0.3) { msgs.push(TEXT.battle.foeHonk); dmg = Math.max(1, dmg - 2); }
  else if (B.foe === "chokeweed" && !B.entangleSpent && Math.random() < 0.25) { msgs.push(G.run ? fmt(TEXT.battle.animalEntangle, { kind: kind }) : TEXT.battle.foeEntangle); B.entangled = true; B.entangleSpent = true; }
  else if (B.foe === "frost" && Math.random() < 0.3) { msgs.push(G.run ? fmt(TEXT.battle.animalChill, { kind: kind }) : TEXT.battle.foeChill); dmg += 1; }
  else msgs.push(fmt(TEXT.battle.foeHit, { foe: B.def.name }));
  if (B.foe === "frost" && hasItem("frost-blanket")) dmg = Math.ceil(dmg / 2);
  if (B.guardTurns > 0) { dmg = Math.ceil(dmg / 2); B.guardTurns--; }
  dmg = Math.max(1, dmg);
  G.hp -= dmg; B.shake = 6;
  msgs.push(fmt(G.run ? TEXT.battle.animalDamage : TEXT.battle.foeDamage, { name: fighterName(), dmg: dmg }));
  battleMsg(msgs, () => {
    if (G.hp <= 0) { endBattleFlag(); return; }
    if (B.entangled) {
      // D-037: the tangle costs Alvin exactly ONE extra foe hit and
      // then the player ALWAYS gets a turn again. The old code let
      // the chained foeAct re-entangle at 25% a link, so the chain
      // could run on — hit after hit with no menu, no shears, no
      // escape — until Alvin flagged. The extra hit still hurts
      // (the choke matters), and the shears still end it outright
      // on the player's next turn, but the chain can never run away.
      B.entangled = false;
      battleMsg([G.run ? fmt(TEXT.battle.animalTangled, { name: fighterName() }) : TEXT.battle.tangled], () => foeAct());
      return;
    }
    B.entangleSpent = false; // a new round may entangle again, but only once per round
    B.phase = "menu";
  });
}
function doMove(id) {
  const B = G.battle;
  // D-043: the animal's own moves — same damage plumbing as Alvin's
  // (base + atk, ±15% roll, shake), driven by ANIMAL_MOVE_DEFS.
  if (G.run) {
    const kind = G.run.animal;
    const def = ANIMAL_MOVE_DEFS[kind].find(m => m.id === id);
    const msgs = [TEXT.animalMoves[kind].hits[id]];
    let dmg = 0;
    if (def.fx === "guard") { B.guardTurns = 2; }
    else if (def.fx === "heal") {
      const h = 8;
      G.hp = Math.min(animalMaxHp(), G.hp + h);
      msgs.push(fmt(TEXT.battle.animalHeal, { name: fighterName(), n: h }));
    } else {
      dmg = def.base + animalAtk();
      if (def.fx === "skip" && Math.random() < 0.3) B.foeSkip = true;
    }
    if (dmg > 0) {
      dmg = Math.max(1, Math.round(dmg * (0.85 + Math.random() * 0.3)));
      B.foeHp -= dmg; B.shake = 6;
      msgs.push(fmt(TEXT.battle.landsFor, { n: dmg }));
    }
    battleMsg(msgs, () => foeAct());
    return;
  }
  let dmg = 0; const msgs = [];
  if (id === "bark") { dmg = 5 + alvinAtk(); msgs.push(TEXT.battle.barkHit); }
  else if (id === "nudge") { dmg = 4 + alvinAtk(); msgs.push(TEXT.battle.nudgeHit); }
  else if (id === "bound") { dmg = 7 + alvinAtk(); msgs.push(TEXT.battle.boundHit); if (Math.random() < 0.3) B.foeSkip = true; }
  else if (id === "dig") { dmg = (8 + alvinAtk()) * (hasItem("trowel") ? 1.5 : 1); msgs.push(TEXT.battle.digHit); }
  else if (id === "guard") { B.guardTurns = 2; msgs.push(TEXT.battle.guardUp); }
  if (dmg > 0) {
    dmg = Math.max(1, Math.round(dmg * (0.85 + Math.random() * 0.3)));
    B.foeHp -= dmg; B.shake = 6;
    msgs.push("It lands for " + dmg + ".");
  }
  battleMsg(msgs, () => foeAct());
}
function doCalm(bonus) {
  const B = G.battle;
  if (B.boss && B.foeHp > B.foeMax * 0.35) {
    battleMsg([TEXT.battle.calmTry, TEXT.battle.calmBossLocked], () => { B.phase = "menu"; });
    return;
  }
  let chance = B.def.temper + (bonus || 0) + (B.foeHp < B.foeMax * 0.5 ? 0.15 : 0);
  if (G.lead === "constance") chance += 0.1;
  if (G.run) chance += ANIMAL_STATS[G.run.animal].calm; // D-043: sheep soothe, geese and moose do not
  if (Math.random() < chance) {
    battleMsg([TEXT.battle.calmTry, TEXT.battle.calmWin, B.def.relent], () => endBattleWin(true));
  } else {
    battleMsg([TEXT.battle.calmTry, TEXT.battle.calmFail], () => foeAct());
  }
}
function doLead() {
  const B = G.battle;
  // D-043: in a run LEAD is the animal's signature (TEXT.battle.animalSig)
  if (G.run) { doAnimalSig(); return; }
  const lead = G.lead;
  if (lead === "frank") {
    const heal = Math.round(alvinMaxHp() * 0.4);
    G.hp = Math.min(alvinMaxHp(), G.hp + heal);
    battleMsg([TEXT.battle.sigText.frank, fmt(TEXT.battle.healGain, { n: heal })], () => foeAct());
  } else if (lead === "constance") {
    doCalm(0.35);
  } else if (lead === "jeremiah") {
    if (G.berries < 3) { battleMsg([TEXT.battle.sigNoBerries], () => { B.phase = "menu"; }); return; }
    G.berries -= 3;
    const dmg = Math.round((12 + G.lv * 1.5) * (0.9 + Math.random() * 0.2));
    B.foeHp -= dmg; B.shake = 8;
    battleMsg([TEXT.battle.sigText.jeremiah, fmt(TEXT.battle.landsFor, { n: dmg })], () => foeAct());
  } else if (lead === "zoey") {
    battleMsg([TEXT.battle.sigText.zoey, TEXT.battle.runWin], () => endBattleEscape());
  } else if (lead === "lily") {
    if (Math.random() < 0.5 && !(B.boss && B.foeHp > B.foeMax * 0.35)) {
      battleMsg([TEXT.battle.lilyLead, B.def.relent], () => endBattleWin(true));
    } else {
      B.foeSkip = true;
      battleMsg([TEXT.battle.lilyLead], () => foeAct());
    }
  } else if (lead === "oma") {
    if (B.pieUsed) { battleMsg([TEXT.battle.sigPieUsed], () => { B.phase = "menu"; }); return; }
    B.pieUsed = true;
    G.hp = alvinMaxHp();
    battleMsg([TEXT.battle.sigText.oma, TEXT.battle.pieUsed], () => foeAct());
  }
}
// D-043: the animal's LEAD signature — one per kind, repeatable,
// costs the turn like every LEAD. Cow grazes (heals 35% max),
// chicken startles (foe loses its turn), sheep soothes (CALM with
// a bonus), duck paddles away (always escapes, bosses excepted),
// goose charges (heavy damage), moose stamps (damage + a startle
// chance). All built from the existing mechanics, no new state.
function doAnimalSig() {
  const B = G.battle, kind = G.run.animal;
  const line = TEXT.battle.animalSig[kind];
  if (kind === "cow") {
    const heal = Math.round(animalMaxHp() * 0.35);
    G.hp = Math.min(animalMaxHp(), G.hp + heal);
    battleMsg([line, fmt(TEXT.battle.animalHeal, { name: fighterName(), n: heal })], () => foeAct());
  } else if (kind === "chicken") {
    B.foeSkip = true;
    battleMsg([line, fmt(TEXT.battle.foeStartled, { foe: B.def.name })], () => foeAct());
  } else if (kind === "sheep") {
    battleMsg([line], () => doCalm(0.35));
  } else if (kind === "duck") {
    if (B.boss) { battleMsg([line, TEXT.battle.runFail], () => foeAct()); return; }
    battleMsg([line, TEXT.battle.animalRunWin], () => endBattleEscape());
  } else if (kind === "goose") {
    const dmg = Math.round((12 + G.lv * 1.5) * (0.9 + Math.random() * 0.2));
    B.foeHp -= dmg; B.shake = 8;
    battleMsg([line, fmt(TEXT.battle.landsFor, { n: dmg })], () => foeAct());
  } else if (kind === "moose") {
    const dmg = Math.round(8 + G.lv);
    if (Math.random() < 0.3) B.foeSkip = true;
    B.foeHp -= dmg; B.shake = 8;
    battleMsg([line, fmt(TEXT.battle.landsFor, { n: dmg })], () => foeAct());
  }
}
function doRun() {
  const B = G.battle;
  if (B.boss) { battleMsg([TEXT.battle.runFail], () => foeAct()); return; }
  const chance = G.lead === "zoey" ? 1 : 0.75;
  if (Math.random() < chance) battleMsg([G.run ? TEXT.battle.animalRunWin : TEXT.battle.runWin], () => endBattleEscape());
  else battleMsg([TEXT.battle.runFail], () => foeAct());
}
function usableBagItems() {
  const usable = ["blueberries", "basket", "pie", "honey", "compost", "shears"];
  return usable.filter(k => (G.bag[k] || 0) > 0 && (k !== "shears" || G.battle.foe === "chokeweed" || true));
}
function doBagItem(key) {
  const B = G.battle;
  if ((G.bag[key] || 0) <= 0) { B.phase = "menu"; return; }
  if (key === "shears" && B.foe !== "chokeweed") {
    battleMsg([TEXT.battle.shearsWrong], () => { B.phase = "bag"; });
    return;
  }
  G.bag[key]--;
  if (key === "blueberries") { G.hp = Math.min(alvinMaxHp(), G.hp + 10); battleMsg([TEXT.battle.eatBlueberries], () => foeAct()); }
  else if (key === "basket") { G.hp = Math.min(alvinMaxHp(), G.hp + 30); battleMsg([TEXT.battle.eatBasket], () => foeAct()); }
  else if (key === "pie") { G.hp = alvinMaxHp(); battleMsg([TEXT.battle.pieUsed], () => foeAct()); }
  else if (key === "honey") { const h = Math.round(alvinMaxHp() / 2); G.hp = Math.min(alvinMaxHp(), G.hp + h); battleMsg([fmt(TEXT.battle.eatHoney, { n: h })], () => foeAct()); }
  else if (key === "compost") { B.foeHp -= 6; B.shake = 5; battleMsg([TEXT.battle.compostHit, fmt(TEXT.battle.landsFor, { n: 6 })], () => foeAct()); }
  else if (key === "shears") { B.foeHp = 0; battleMsg([TEXT.battle.shearsWin], () => foeAct()); }
}
function updateBattle(dt) {
  const B = G.battle; if (!B) return;
  if (B.shake > 0) B.shake -= dt * 10;
  if (B.phase === "msg") {
    B.chars = (B.chars || 0) + dt * 55;
    if (Input.confirm()) {
      const cur = B.msgQueue[0] || "";
      if ((B.chars || 0) < cur.length) { B.chars = cur.length; return; }
      B.msgQueue.shift(); B.chars = 0;
      if (!B.msgQueue.length) { const a = B.afterMsgs; B.afterMsgs = null; if (a) a(); }
    }
    return;
  }
  if (B.phase === "menu") {
    const n = TEXT.battle.menu.length;
    if (Input.up()) B.sel = (B.sel + n - 1) % n;
    if (Input.down()) B.sel = (B.sel + 1) % n;
    if (Input.left()) B.sel = (B.sel + n - 1) % n;
    if (Input.right()) B.sel = (B.sel + 1) % n;
    if (Input.confirm()) {
      const pick = TEXT.battle.menu[B.sel];
      if (pick === "FIGHT") { B.phase = "fight"; B.sel = 0; }
      else if (pick === "LEAD") doLead();
      else if (pick === "BAG") { B.phase = "bag"; B.sel = 0; }
      else if (pick === "CALM") doCalm(0);
      else if (pick === "RUN") doRun();
    }
    return;
  }
  if (B.phase === "fight") {
    const moves = knownMoves();
    // two-column grid, linear like the main menu (D-007)
    if (Input.up() || Input.left()) B.sel = (B.sel + moves.length - 1) % moves.length;
    if (Input.down() || Input.right()) B.sel = (B.sel + 1) % moves.length;
    if (Input.back()) { B.phase = "menu"; B.sel = 0; return; }
    if (Input.confirm()) doMove(moves[B.sel].id);
    return;
  }
  if (B.phase === "bag") {
    const items = usableBagItems();
    if (!items.length) { battleMsg([TEXT.battle.bagEmpty], () => { B.phase = "menu"; }); return; }
    if (Input.up() || Input.left()) B.sel = (B.sel + items.length - 1) % items.length;
    if (Input.down() || Input.right()) B.sel = (B.sel + 1) % items.length;
    if (Input.back()) { B.phase = "menu"; B.sel = 0; return; }
    if (Input.confirm()) doBagItem(items[B.sel]);
    return;
  }
}
function drawBattleFlash() {
  // Pokemon-style encounter transition: ~0.66s of alternating
  // full-screen black/white flashes (three rounds), ending in a
  // white-out that cuts straight to the battle screen. Drawn in
  // screen space over the frozen world.
  const T = 0.66, t = T - Math.max(0, G.battleFx);
  if (t > 0.54) { // D-048 R36: the final white-out blooms from the centre instead of slamming full-screen
    const u = (t - 0.54) / 0.12; // 0..1 over the last 0.12s
    const rg = ctx.createRadialGradient(VW / 2, VH / 2, 10, VW / 2, VH / 2, Math.max(10, 420 * u));
    rg.addColorStop(0, "rgba(255,255,255,1)"); rg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = rg; ctx.fillRect(0, 0, VW, VH);
    return;
  }
  const col = (Math.floor(t / 0.09) % 2 === 0) ? "#ffffff" : "#000000";
  ctx.fillStyle = col;
  ctx.fillRect(0, 0, VW, VH);
}
// ---------------- battle backdrops (Pass 14) ----------------
// A trial happens where it starts: the backdrop is the terrain
// under the player's feet, sampled straight out of the world —
// the same seasonal atlas tiles the overworld bakes
// (tileCanvas32), a 10-wide by 4-tall patch centred on the
// player tile, so a fight in the woods looks like the woods, a
// fight on the road looks like the road, and a fight at the
// river's edge has the river in it. The sky above it is the
// season's day sky (summer keeps the old backdrop's colours
// exactly), and the Pass 12 hour tint (skyTintStops) washes over
// backdrop and fighters alike at dusk and night, exactly as it
// does the world — the plates and message box are drawn after
// the tint, like the HUD. The old flat fills and their 40
// speckles are gone with the old backdrop.
const SEASON_BATTLE_SKY = {
  summer: { sky: "#a8d8f0", horizon: "#cfe8b8" },
  fall: { sky: "#a8c4e8", horizon: "#eed9a8" },
  winter: { sky: "#b4c4dc", horizon: "#e4e8f0" },
  spring: { sky: "#a8d4e8", horizon: "#f0d8e0" },
};
// the nearest stand or house, if one is close enough to see
// from the fight (12 tiles) — its silhouette stands faintly
// behind the fighters at the horizon
function battleLandmark(pt) {
  let best = null, bestD = 13;
  for (const s of G.stands) {
    const d = Math.abs(s.x + 1 - pt.x) + Math.abs(s.y - pt.y);
    if (d < bestD) { bestD = d; best = { kind: "stand", dx: (s.x + 1) - pt.x, d: d }; }
  }
  for (const p of G.props) {
    if (p.kind !== "worldhouse" && p.kind !== "house" && p.kind !== "barn") continue;
    const d = Math.abs(p.x + p.w / 2 - pt.x) + Math.abs(p.y + p.h / 2 - pt.y);
    if (d < bestD) { bestD = d; best = { kind: p.kind, dx: (p.x + p.w / 2) - pt.x, d: d }; }
  }
  return best;
}
function drawBattleBg(B) {
  const pt = playerTile();
  const season = seasonKey();
  const sk = skySeason();
  const phase = skyPhase();
  const dark = darkness();
  const wframe = ((G.time / 450) | 0) % 2;
  const bs = SEASON_BATTLE_SKY[season] || SEASON_BATTLE_SKY.summer;
  // sky: the season's day gradient (summer = the old backdrop)
  const grad = ctx.createLinearGradient(0, 0, 0, 150);
  grad.addColorStop(0, bs.sky); grad.addColorStop(1, bs.horizon);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 480, 150);
  // day clouds drift across the sky band; the low sun glows at
  // dawn and dusk and the stars and moon come out at night — the
  // same seeded sky as Pass 12, sized for the stage instead of
  // the full screen (the moon keeps Pass 12's hours: night, or
  // dusk after 20:00, or dawn before 06:00)
  const h = G.clockMin / 60;
  if (phase === "day") {
    ctx.fillStyle = sk.cloud;
    for (let i = 0; i < 3; i++) {
      const cx = ((i * 311 + G.time * 0.006) % 720) - 120, cy = 18 + i * 26;
      ctx.globalAlpha = 0.3;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 34, 9, 0, 0, 7);
      ctx.ellipse(cx + 20, cy + 4, 20, 8, 0, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (phase === "dawn" || phase === "dusk") {
    const glow = phase === "dawn" ? Math.sin(Math.PI * clamp((h - 5) / 3, 0, 1))
      : Math.sin(Math.PI * clamp((h - 17) / 4, 0, 1));
    if (glow > 0.02) {
      const sx = phase === "dawn" ? 440 : 40, sy = 108;
      const sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, 60);
      sg.addColorStop(0, "rgba(" + (phase === "dawn" ? sk.dawn[2] : sk.dusk[2]) + "," + (0.30 * glow).toFixed(3) + ")");
      sg.addColorStop(1, "rgba(" + (phase === "dawn" ? sk.dawn[2] : sk.dusk[2]) + ",0)");
      ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, 60, 0, 7); ctx.fill();
      ctx.fillStyle = sk.sun; ctx.globalAlpha = 0.85 * glow;
      ctx.beginPath(); ctx.arc(sx, sy - 4, 10, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  if (dark > 0.10) {
    const starA = dark / 0.42;
    ctx.fillStyle = sk.star;
    for (let i = 0; i < 26; i++) {
      const sx = (hash2(i, 101) % 1000) / 1000 * 480, sy = (hash2(i, 103) % 1000) / 1000 * 118;
      ctx.globalAlpha = (0.25 + 0.55 * starA * (0.6 + 0.4 * ((hash2(i, 107) % 100) / 100))).toFixed(3);
      const big = (hash2(i, 109) % 100) < 20;
      ctx.fillRect(sx, sy, big ? 2 : 1, big ? 2 : 1);
    }
    ctx.globalAlpha = 1;
    // the moon: its phase follows the day count, like Pass 12
    if (phase === "night" || (phase === "dusk" && h > 20) || (phase === "dawn" && h < 6)) {
      const day = G.endgame ? G.endgame.day : G.day;
      const ph = (((day - 1) % 29) + 29) % 29 / 29;
      const L = (1 - Math.cos(2 * Math.PI * ph)) / 2; // 0 new -> 1 full
      const mr = 13 * (sk.moonR || 1);
      drawMoon(ctx, 412, 40, mr, sk.moon, L); // D-035: craters + glow + spherical shade
      if (L < 0.98) { // the dark side is the night sky itself, like the overworld moon
        ctx.save();
        ctx.beginPath(); ctx.arc(412, 40, mr, 0, 7); ctx.clip();
        ctx.fillStyle = grad;
        const d = 2 * mr * L; // 0 at new (fully dark) -> 2r at full (no shadow)
        ctx.beginPath(); ctx.arc(ph < 0.5 ? 412 - d : 412 + d, 40, mr, 0, 7); ctx.fill();
        ctx.restore();
      }
    }
  }
  // D-048 R33: distant hills behind the treeline — two soft layered silhouettes in the sky band,
  // kept clear of the dawn/dusk sun spots (x 40 and x 440)
  ctx.fillStyle = "rgba(122,154,106,0.55)";
  ctx.beginPath(); ctx.arc(150, 136, 48, 0, 7); ctx.arc(330, 134, 56, 0, 7); ctx.fill();
  ctx.fillStyle = "rgba(90,138,82,0.6)";
  ctx.beginPath(); ctx.arc(240, 138, 64, 0, 7); ctx.fill();
  // the nearest landmark, faint behind the fighters
  const lm = battleLandmark(pt);
  if (lm) {
    // west landmarks sit left, east landmarks right — clear of
    // the foe, who owns the middle-right of the stage
    const cx = lm.dx < 0 ? 70 : 430;
    ctx.globalAlpha = 0.25;
    if (lm.kind === "stand") {
      const st = SEASON_STAND[season] || SEASON_STAND.summer;
      ctx.fillStyle = "#6e4a2a"; ctx.fillRect(cx - 34, 108, 4, 42); ctx.fillRect(cx + 30, 108, 4, 42);
      ctx.fillStyle = st.awning; ctx.fillRect(cx - 38, 96, 76, 12);
      ctx.fillStyle = st.stripe;
      for (let s = 0; s < 4; s++) ctx.fillRect(cx - 38 + s * 19 + 8, 96, 9, 12);
    } else {
      // a distant roofline, sitting on the horizon so the
      // treeline grounds its base instead of floating in the sky
      ctx.fillStyle = "#5a3a28";
      ctx.beginPath(); ctx.moveTo(cx - 30, 122); ctx.lineTo(cx, 100); ctx.lineTo(cx + 30, 122); ctx.closePath(); ctx.fill();
      ctx.fillRect(cx - 24, 122, 48, 28);
    }
    ctx.globalAlpha = 1;
  }
  // distant treeline along the horizon — the world is wooded
  // around Berryhill, so a fight always has trees behind it.
  // The canopies overlap into one continuous row sitting whole
  // above the ground line (spaced-out dots read as bubbles, and
  // a flat-bottomed row reads as a hedge); the Stag darkens and
  // deepens them: his fight is deep in the trees.
  const stag = B.foe === "stag";
  ctx.fillStyle = stag ? "#1e3a1a" : "#3a6e3a";
  for (let i = 0; i < 28; i++) {
    const cx = i * 17 + (hash2(i, 113) % 10) - 5;
    const r = (stag ? 12 : 9) + (hash2(i, 127) % (stag ? 6 : 5));
    ctx.beginPath(); ctx.arc(cx, (stag ? 128 : 130) + (hash2(i, 139) % 5) - 2, r, 0, 7); ctx.fill();
  }
  if (stag) {
    const dg = ctx.createLinearGradient(0, 0, 0, 90);
    dg.addColorStop(0, "rgba(10,20,10,0.30)"); dg.addColorStop(1, "rgba(10,20,10,0)");
    ctx.fillStyle = dg; ctx.fillRect(0, 0, 480, 90);
  }
  // the ground: a patch of the real world around the player
  let tx0 = pt.x - 5;
  let ty0 = pt.y - 2;
  // a fight at the river's edge should show the river: if the
  // nearest water within 8 tiles isn't already in the patch's
  // visible heart (rows 0-1, columns 2-7), pull the patch so
  // the water lands there instead of hiding at an edge or
  // behind the message box
  {
    let nw = null;
    for (let r = 1; r <= 8 && !nw; r++) {
      for (let dy = -r; dy <= r && !nw; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (tileAt(pt.x + dx, pt.y + dy) === "~") { nw = { x: pt.x + dx, y: pt.y + dy }; break; }
      }
    }
    if (nw) {
      const rx = nw.x - tx0, ry = nw.y - ty0;
      if (ry < 0 || ry > 1 || rx < 2 || rx > 7) { tx0 = nw.x - 5; ty0 = nw.y - 1; }
    }
  }
  // the Barber's river: if the patch shows no water at all, his
  // fight still runs at the water's edge — row 0 becomes the
  // river itself, painted from the nearest real water tile
  let riverTile = null;
  {
    let hasWater = false;
    for (let ry = 0; ry < 4 && !hasWater; ry++) for (let rx = 0; rx < 10; rx++) {
      if (tileAt(tx0 + rx, ty0 + ry) === "~") { hasWater = true; break; }
    }
    if (B.foe === "barber" && !hasWater) {
      for (let r = 1; r <= 40 && !riverTile; r++) {
        for (let dy = -r; dy <= r && !riverTile; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (tileAt(pt.x + dx, pt.y + dy) === "~") { riverTile = { x: pt.x + dx, y: pt.y + dy }; break; }
        }
      }
    }
  }
  const waterRects = [];
  for (let ry = 0; ry < 4; ry++) for (let rx = 0; rx < 10; rx++) {
    const tx = tx0 + rx, ty = ty0 + ry;
    let ch = tileAt(tx, ty);
    if (riverTile && ry === 0) ch = "~"; // the river runs along the horizon
    if (ch === "~") waterRects.push([rx * 48, 144 + ry * 48]);
    const wx = riverTile && ry === 0 ? riverTile.x + rx : tx;
    const wy = riverTile && ry === 0 ? riverTile.y : ty;
    const timg = tileCanvas32(ch, wx, wy, wframe);
    const th = timg.height * TILE / timg.width; // 48, or 72 for tree tiles
    ctx.drawImage(timg, rx * 48, 144 + ry * 48 - (th - TILE), TILE, th);
  }
  // the river's sparkle where water shows in the patch
  if (waterRects.length) {
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < waterRects.length * 2; i++) {
      const r = waterRects[i % waterRects.length];
      const sx = r[0] + (hash2(i, 131) % 44) + 2, sy = r[1] + (hash2(i, 137) % 40) + 4;
      ctx.globalAlpha = (0.25 + 0.35 * Math.abs(Math.sin(G.time / 500 + i))).toFixed(3);
      ctx.fillRect(sx, sy, 3, 1);
    }
    ctx.globalAlpha = 1;
  }
  // D-048 R34: grass tufts along the ground patch's bottom edge (the foreground, above the message box)
  ctx.strokeStyle = "#3e7d33"; ctx.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    const tx = 16 + i * 76 + ((hash2(i, 149) % 20) - 10);
    const sway = Math.sin(G.time / 700 + i * 1.3) * 1.5;
    ctx.beginPath();
    ctx.moveTo(tx, 244); ctx.quadraticCurveTo(tx + sway, 236, tx + sway * 2, 232);
    ctx.moveTo(tx + 4, 244); ctx.quadraticCurveTo(tx + 4 + sway, 238, tx + 4 + sway * 2, 235);
    ctx.stroke();
  }
  return { waterRow0: !!riverTile };
}
function drawBattle() {
  const B = G.battle; if (!B) return;
  const bg = drawBattleBg(B); // the terrain the fight started on (Pass 14)
  const shakeX = B.shake > 0 ? ((Math.random() * 4) | 0) - 2 : 0;
  // foe
  const fim = IMG.foes[B.foe];
  // D-033: foes drew ~96-119 stage px tall against Alvin's 52 —
  // 1.9-2.3x his height, gigantic. Regular foes cap at 76 (~1.5x
  // Alvin), bosses (Stag, Barber) at 96 (~1.85x): still clearly
  // bigger, no longer towering over the whole stage.
  const foeCap = B.boss ? 96 : 76;
  let foeW = 80;
  if (B.foe === "thief") {
    // D-040: the walk sheet's down-facing stand frame, at the
    // regular-foe cap; the procedural robber stays as the fallback
    // if the sheet never loads. The portrait's width at the cap
    // sizes the ground shadow below.
    if (drawWalkPortrait(ctx, "thief", 330 + shakeX, 128 - foeCap, foeCap)) {
      const tm = walkMeta("thief", walkImg("thief"));
      foeW = foeCap * (tm.r - tm.l) / (tm.b - tm.t);
    } else {
      drawThief(ctx, 330 + shakeX, 128, foeCap, "left");
      foeW = 60;
    }
  } else if (fim && imgReady(fim)) {
    const sc = Math.min(foeCap / fim.width, foeCap / fim.height);
    const w = fim.width * sc, h = fim.height * sc;
    foeW = w;
    ctx.drawImage(fim, 330 - w / 2 + shakeX, 128 - h, w, h);
  } else {
    ctx.fillStyle = "#7a4a8e"; ctx.fillRect(290 + shakeX, 50, 80, 80);
  }
  // the foe's shadow sits on the ground — or, when the fight
  // runs at the river's edge and row 0 is water, on the far
  // bank just above it, never as a hole in the river. It scales
  // with the foe now (D-033), instead of the old fixed 52px
  // ellipse that belonged to the 120px giant.
  ctx.fillStyle = "rgba(30,60,25,0.35)"; ctx.beginPath(); ctx.ellipse(330, bg.waterRow0 ? 138 : 146, Math.max(22, foeW * 0.44), Math.max(4, 8 * foeW / 120), 0, 0, 7); ctx.fill();
  // lead + Alvin — the same walk-sheet frames the overworld plays
  // (drawWalkChar falls back to the cast portrait until a sheet loads)
  if (G.run) {
    // D-043: in a run the animal IS the fighter — no trainer, no
    // Alvin. The animal stands in Alvin's spot, at Alvin's size,
    // drawn from its own walk sheet; the lead shadow goes with it.
    ctx.fillStyle = "rgba(30,60,25,0.35)"; ctx.beginPath(); ctx.ellipse(152, 268, 40, 6, 0, 0, 7); ctx.fill();
    ctx.save();
    ctx.translate(0, -Math.abs(Math.sin(G.time / 130)) * 1.5);
    drawWalkChar(ctx, G.run.animal, 152, 263, 68, "down", false, 0);
    ctx.restore();
  } else {
    ctx.fillStyle = "rgba(30,60,25,0.35)"; ctx.beginPath(); ctx.ellipse(128, 265, 66, 7, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(30,60,25,0.35)"; ctx.beginPath(); ctx.ellipse(152, 268, 40, 6, 0, 0, 7); ctx.fill(); // Alvin's shadow (Pass 14)
    drawWalkChar(ctx, G.lead, 76, 250, 58, "down", false, 0);
    ctx.save();
    ctx.translate(0, -Math.abs(Math.sin(G.time / 130)) * 1.5);
    drawWalkChar(ctx, "alvin", 152, 263, 68, "down", false, 0);
    ctx.restore();
  }
  // the hour tint washes over backdrop and fighters alike
  // (Pass 12, as in the world) — the plates stay above it
  const dark = darkness();
  if (dark > 0.02) {
    const stops = skyTintStops(skySeason(), skyPhase(), dark);
    const tg = ctx.createLinearGradient(0, 0, 0, 320);
    tg.addColorStop(0, stops[0]); tg.addColorStop(1, stops[1]);
    ctx.fillStyle = tg; ctx.fillRect(0, 0, 480, 320);
  }
  // soft vignette, so the eye stays on the fighters
  const vg = ctx.createRadialGradient(240, 150, 120, 240, 160, 340);
  vg.addColorStop(0, "rgba(8,12,8,0)"); vg.addColorStop(1, "rgba(8,12,8,0.20)");
  ctx.fillStyle = vg; ctx.fillRect(0, 0, 480, 320);
  // foe info plate (top-left): name, Lv, HP bar
  drawBox(10, 10, 208, 48);
  drawText(B.def.name, 22, 17, 14, B.boss ? SELTXT : INK, undefined, true); // D-022: 12 -> 14 (longest name "Berry-Thief Bird" is 134px at 14, Lv starts at 167)
  drawText("Lv " + B.foeLv, 206, 17, 13, INK, "right", true);
  ctx.fillStyle = "#c98a2a"; ctx.fillRect(22, 32, 184, 1); // D-048 R41: gold rule under the foe name row
  drawText("HP", 22, 35, 11, "#e8a020", undefined, true);
  drawHpBar(42, 35, 164, B.foeHp / B.foeMax);
  // Alvin info plate (bottom-right): name, Lv, HP bar + numeric HP
  // D-043: in a run the plate names the animal and its own max HP
  drawBox(262, 184, 208, 56);
  drawText(fighterName(), 274, 191, 15, INK, undefined, true); // D-022: 13 -> 15
  drawText("Lv " + G.lv, 458, 191, 14, INK, "right", true);
  drawText("HP", 274, 210, 11, "#e8a020", undefined, true);
  drawHpBar(294, 210, 164, G.hp / fighterMaxHp());
  drawText(Math.max(0, G.hp) + " / " + fighterMaxHp(), 458, 225, 12, DIMTXT, "right", true);
  // message / command box
  drawBox(10, 246, 460, 66, true); // dialogue box: sprig in the corner (Pass 15)
  // D-022: battle text 12px -> 15px stage (12px stage renders ~8 CSS px on
  // a 360px phone, stage scale 0.658). Courier advances 0.6em (measured:
  // 9.0px/char at 15px), so the box's 436px of text run minus a 3-char
  // reserve for the ▼ corner wraps at 43 chars; the longest battle line
  // (flagWake, 109 chars) still fits its 3 lines. Leading 18px, so the
  // 66px box and its y hold exactly (lines 256/274/292, bottom 307).
  ctx.font = "bold 15px 'Courier New', monospace"; ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillStyle = INK;
  // D-023: bfill strokes every battle string in its own colour (the
  // same +47%-ink technique as drawText's heavy flag — font-weight 900
  // is a no-op in this Chromium, so stroking is the bolding). The
  // stroke adds ~0.4px per side; every D-022 bound keeps >=4px of
  // margin. It reads ctx.fillStyle at call time, so set the colour
  // first, exactly as the fillText calls below already do.
  const bfill = (s, x, y) => { ctx.save(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 0.8; ctx.lineJoin = "round"; ctx.fillText(s, x, y); ctx.strokeText(s, x, y); ctx.restore(); };
  if (B.phase === "msg") {
    const cur = B.msgQueue[0] || "";
    const shown = cur.substring(0, Math.min(cur.length, (B.chars || 0) | 0));
    wrapText(shown, 43).slice(0, 3).forEach((ln, i) => bfill(ln, 22, 256 + i * 18));
    if ((B.chars || 0) >= cur.length && cur.length > 0) {
      if (((G.time / 400) | 0) % 2 === 0) { drawMoreMark(448, 294); drawText("▼", 448, 294, 12, SELTXT, undefined, true); }
    }
  } else if (B.phase === "menu") {
    bfill(fighterTurn(), 22, 256);
    ctx.font = "bold 14px 'Courier New', monospace"; // menu items 14px; prompt (15px, 189px) ends at 211, col 1 at 300
    TEXT.battle.menu.forEach((m, i) => {
      const x = 300 + (i % 2) * 82, y = 254 + ((i / 2) | 0) * 20;
      if (i === B.sel) { ctx.fillStyle = SELTXT; bfill(">", x - 12, y); }
      ctx.fillStyle = INK;
      bfill(m, x, y);
    });
  } else if (B.phase === "fight") {
    bfill(fighterTurn(), 22, 256);
    ctx.font = "bold 14px 'Courier New', monospace"; // moves 14px; cols 228/336: the 15px prompt (ends 211) must clear the ">" marker at col1-12 (216), and "Guard Stance" (101px) ends 329, col 2 at 336 ends 437
    knownMoves().forEach((m, i) => {
      // two columns like the main menu (D-007): five moves in one
      // column ran "Dig" out below the box
      const x = 228 + (i % 2) * 108, y = 254 + ((i / 2) | 0) * 20;
      if (i === B.sel) { ctx.fillStyle = SELTXT; bfill(">", x - 12, y); }
      ctx.fillStyle = INK;
      bfill(moveName(m.id), x, y);
    });
  } else if (B.phase === "bag") {
    // bag items 13px, not 14: the longest label ("Pruning Shears x9",
    // 133px at 13px) overflows the box at 14px in col 2 (143px from 330
    // ends 473). The prompt is 12px here, not 13: at 13px its tail
    // ("?", ends 186) touches the row-0 ">" marker at 188; at 12px it
    // ends 173 and the marker clears by ~15px. Col 1's longest
    // ("Blueberry Pie x9", 125px) ends 325, col 2 at 330 ends 463.
    ctx.font = "bold 12px 'Courier New', monospace";
    bfill(fighterTurn(), 22, 256);
    ctx.font = "bold 13px 'Courier New', monospace";
    usableBagItems().forEach((k, i) => {
      // two columns like the main menu (D-007): six items in one
      // column ran the last two out below the box
      const x = 200 + (i % 2) * 130, y = 254 + ((i / 2) | 0) * 20;
      if (i === B.sel) { ctx.fillStyle = SELTXT; bfill(">", x - 12, y); }
      ctx.fillStyle = INK;
      bfill(TEXT.items[k].name + " x" + G.bag[k], x, y);
    });
  }
}

// ---------------- shop ----------------
G.ctrlSel = 0; G.controlsOpen = false; G.alvinFace = 1;
function shopRows(standIdx, isBarn) {
  const rows = [{ type: "rest" }];
  for (const k of Object.keys(TEXT.items)) {
    // No stand or shop sells raw blueberries — you don't buy berries
    // with berries. The fruit itself comes from forage and harvest.
    if (k === "blueberries") continue;
    if (!isBarn && ITEM_META[k].minStand > standIdx) continue;
    rows.push({ type: "item", key: k });
  }
  rows.push({ type: "leave" });
  return rows;
}
function openShop(standIdx, isBarn) {
  if (!isBarn && G.stands[standIdx]) G.stands[standIdx].visited = true;
  G.shop = { standIdx: standIdx, isBarn: !!isBarn, sel: 0, rows: shopRows(standIdx, isBarn) };
}
function shopPrice(key) {
  let p = TEXT.items[key].price;
  if (G.lead === "constance") p = Math.max(1, Math.round(p * 0.8));
  return p;
}
function updateShop(dt) {
  const S = G.shop;
  if (Input.up()) S.sel = (S.sel + S.rows.length - 1) % S.rows.length;
  if (Input.down()) S.sel = (S.sel + 1) % S.rows.length;
  if (Input.back()) { G.shop = null; return; }
  if (!Input.confirm()) return;
  const row = S.rows[S.sel];
  if (row.type === "leave") { G.shop = null; return; }
  if (row.type === "rest") {
    G.hp = alvinMaxHp(); G.restX = G.px; G.restY = G.py;
    G.shop = null; toast(TEXT.shop.rested, 3200); saveGame(true); return;
  }
  const key = row.key, def = TEXT.items[key];
  if (def.kind !== "food" && hasItem(key)) { toast(TEXT.shop.owned); return; }
  const price = shopPrice(key);
  if (G.berries < price) { toast(TEXT.shop.cantAfford); return; }
  G.berries -= price; G.bag[key] = (G.bag[key] || 0) + 1;
  toast(fmt(TEXT.shop.bought, { item: def.name }));
}
function drawShop() {
  const S = G.shop; if (!S) return;
  const w = Math.min(424, VW - 16);
  // the box grows with its contents (D-007): at 12-13 rows the old
  // fixed 276px height left "Leave the stand" half-clipped by the
  // bottom border and the selected item's description outside the
  // box entirely, unreadable on the grass
  const h = Math.min(62 + S.rows.length * 17 + 6 + 24 + 14, VH - 16);
  const bx = (VW - w) / 2, by = (VH - h) / 2; // centered panel, capped to the screen
  drawBox(bx, by, w, h);
  drawText(S.isBarn ? TEXT.shop.barnShop : TEXT.shop.heading, bx + 16, by + 10, 15, ACCENT);
  // D-048 R31: a small drawn berry before the berry count (measured, so a 5-digit count never touches it)
  ctx.font = "bold 12px 'Courier New', monospace";
  const bcw = ctx.measureText(G.berries + " " + TEXT.shop.berries).width;
  const bcx = bx + w - 16 - bcw - 10;
  ctx.fillStyle = "#4a3f9e"; ctx.beginPath(); ctx.arc(bcx, by + 16, 4, 0, 7); ctx.fill();
  ctx.fillStyle = "#a99be0"; ctx.beginPath(); ctx.arc(bcx - 1.5, by + 15, 1.5, 0, 7); ctx.fill();
  drawText(G.berries + " " + TEXT.shop.berries, bx + w - 16, by + 12, 12, ACCENT, "right");
  if (!S.isBarn) {
    ctx.font = "bold 10px 'Courier New', monospace"; ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillStyle = DIMTXT;
    wrapText(TEXT.shop.keeperLine, clamp(Math.floor((w - 32) / 6.02), 20, 62)).slice(0, 2).forEach((ln, i) => ctx.fillText(ln, bx + 16, by + 32 + i * 12));
  }
  S.rows.forEach((row, i) => {
    const y = by + 62 + i * 17;
    if (i === S.sel) { drawText(">", bx + 12, y, 12, SELTXT); }
    if (row.type === "rest") { drawText(TEXT.shop.restRow, bx + 30, y, 11, INK); return; }
    if (row.type === "leave") { drawText(TEXT.shop.leave, bx + 30, y, 11, INK); return; }
    const def = TEXT.items[row.key];
    const im = IMG.items[row.key];
    if (im && imgReady(im)) ctx.drawImage(im, bx + 28, y - 2, 16, 16);
    drawText(def.name + (G.bag[row.key] ? " x" + G.bag[row.key] : ""), bx + 50, y, 11, INK);
    const right = (def.kind !== "food" && hasItem(row.key)) ? TEXT.shop.owned : shopPrice(row.key) + " " + TEXT.shop.berries;
    drawText(right, bx + w - 16, y, 11, DIMTXT, "right");
  });
  const selRow = S.rows[S.sel];
  if (selRow && selRow.type === "item") {
    ctx.font = "bold 10px 'Courier New', monospace"; ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillStyle = DIMTXT;
    wrapText(TEXT.items[selRow.key].desc, clamp(Math.floor((w - 32) / 6.02), 20, 62)).slice(0, 2).forEach((ln, i) => ctx.fillText(ln, bx + 16, by + 62 + S.rows.length * 17 + 6 + i * 12));
  }
}

// ---------------- endgame ----------------
function seasonKey() {
  if (!G.endgame) return "summer";
  const order = ["summer", "fall", "winter", "spring"];
  return order[Math.floor((G.endgame.day - 1) / 30) % 4];
}
// The field: rows of 12 walkable tiles south of the barn, up to 8
// rows — room for all 96 gatherable plants (12 named + 84 wild).
// Deterministic from the grid, so saves don't need to store it.
function fieldTilesList() {
  const barn = G.barnTile;
  const tiles = [];
  let rowsUsed = 0;
  for (let y = barn.y + 4; y <= barn.y + 30 && tiles.length < 96 && rowsUsed < 8; y++) {
    const row = [];
    for (let x = barn.x - 18; x <= barn.x + 21; x++) {
      const c = tileAt(x, y);
      if (".FM".indexOf(c) < 0 || structSolidAt(x, y)) continue;
      if (G.sites.some(s => s.x === x && s.y === y)) continue;
      row.push({ x: x, y: y });
    }
    if (!row.length) continue;
    row.sort((a, b) => Math.abs(a.x - (barn.x + 1)) - Math.abs(b.x - (barn.x + 1)));
    const take = row.slice(0, 12).sort((a, b) => a.x - b.x);
    for (const t of take) { if (tiles.length < 96) tiles.push(t); }
    rowsUsed++;
  }
  return tiles;
}
function setupEndgame() {
  const tiles = fieldTilesList();
  G.endgame = {
    day: 1, totalHarvested: 0, wineStep: 0, longTending: false,
    seedlingsPlanted: 0, scarecrowPlaced: false, frostTonight: false,
    fieldTiles: tiles, bushes: [],
  };
  const plantAt = (i, data) => {
    const t = tiles[i];
    if (!t) return;
    G.endgame.bushes.push(Object.assign(
      { x: t.x, y: t.y, stage: 0, needsWater: true, weeds: false, blanket: false }, data));
  };
  // named bushes first, in order; wild gathers fill in after
  TEXT.plants.forEach((p, i) => plantAt(i, { name: p.name, unnamed: false }));
  let idx = TEXT.plants.length;
  for (const id of G.wildOrder) {
    plantAt(idx++, { name: TEXT.wild.bushName, unnamed: true, wildId: id });
  }
}
function doArrival() {
  G.arrived = true;
  setupEndgame();
  saveGame(true);
  startDialogue(TEXT.scenes.arrival, null);
}
function tendOne(b) {
  const eg = G.endgame;
  if (seasonKey() === "winter") { toast(TEXT.tend.winterRest, 3000); return; }
  if (b.weeds) { b.weeds = false; toast(fmt(TEXT.tend.weeded, { name: b.name })); return; }
  if (b.needsWater) {
    if (!hasItem("watering-can")) { toast(TEXT.tend.noCan, 3000); return; }
    b.needsWater = false; toast(fmt(TEXT.tend.watered, { name: b.name })); return;
  }
  if (b.stage === 4) {
    let n = 40 + ((Math.random() * 31) | 0);
    if (hasItem("compost")) n += 5;
    G.berries += n; eg.totalHarvested += n;
    b.stage = 2; b.needsWater = true;
    toast(fmt(TEXT.tend.harvest, { name: b.name, n: n }), 3200);
    saveGame(true);
    return;
  }
  if (eg.frostTonight && hasItem("frost-blanket")) {
    b.blanket = !b.blanket;
    toast(fmt(b.blanket ? TEXT.tend.blanketed : TEXT.tend.unblanketed, { name: b.name }));
    return;
  }
  toast(fmt(TEXT.tend.notRipe, { name: b.name, stage: TEXT.tend.stages[b.stage] }), 2600);
}
function tendBush(b) {
  if (G.lead === "oma") {
    let any = false;
    for (const o of G.endgame.bushes) if (o.y === b.y) { tendOneSilent(o); any = true; }
    if (any) toast(TEXT.tend.rowTended, 3000);
    return;
  }
  tendOne(b);
}
function tendOneSilent(b) { // Oma's row-wide tending: same care, no toasts
  if (seasonKey() === "winter") return;
  if (b.weeds) { b.weeds = false; return; }
  if (b.needsWater && hasItem("watering-can")) { b.needsWater = false; return; }
  if (b.stage === 4) {
    const n = 40 + ((Math.random() * 31) | 0);
    G.berries += n; G.endgame.totalHarvested += n;
    b.stage = 2; b.needsWater = true;
  }
}
function barnMenu() {
  const eg = G.endgame;
  const opts = [], acts = [];
  opts.push(TEXT.shop.restRow); acts.push(() => restAtBarn());
  opts.push(TEXT.tend.sleep); acts.push(() => {
    startChoice(TEXT.tend.sleepQ, [TEXT.tend.sleep, TEXT.tend.stay], i => { if (i === 0) doSleep(); });
  });
  const honey = G.bag["honey"] || 0;
  const wineReady = eg && ((eg.wineStep === 0 && eg.totalHarvested >= 300 && honey >= 2) ||
    (eg.wineStep === 1 && eg.totalHarvested >= 450 && honey >= 2) ||
    (eg.longTending && eg.totalHarvested >= 150 && honey >= 2));
  if (wineReady) { opts.push(TEXT.tend.wineAtBarn); acts.push(() => doWine()); }
  if ((G.bag["seedlings"] || 0) > 0) { opts.push(TEXT.items.seedlings.name); acts.push(() => plantSeedling()); }
  if (hasItem("scarecrow") && eg && !eg.scarecrowPlaced) {
    opts.push(TEXT.items.scarecrow.name); acts.push(() => {
      eg.scarecrowPlaced = true; toast(TEXT.tend.scarecrowPlaced, 3200); saveGame(true);
    });
  }
  opts.push(TEXT.shop.heading); acts.push(() => openShop(4, true));
  opts.push(TEXT.shop.leave); acts.push(() => {});
  startChoice(TEXT.areas.barn, opts, i => acts[i]());
}
function plantSeedling() {
  const eg = G.endgame;
  const t = (eg.fieldTiles || []).find(t => !eg.bushes.some(b => b.x === t.x && b.y === t.y));
  if (!t) { toast(TEXT.tend.fieldFull, 2600); return; }
  G.bag["seedlings"]--;
  eg.seedlingsPlanted++;
  eg.bushes.push({ name: fmt(TEXT.tend.seedlingName, { n: eg.seedlingsPlanted }), x: t.x, y: t.y, stage: 0, needsWater: true, weeds: false, blanket: false, unnamed: true });
  toast(TEXT.tend.seedlingPlanted, 3200);
  saveGame(true);
}
function doSleep() {
  const eg = G.endgame; if (!eg) return;
  const season = seasonKey();
  // the night just passed: frost bites the unblanketed
  if (eg.frostTonight && season !== "winter") {
    for (const b of eg.bushes) {
      if (b.stage > 0 && !b.blanket && Math.random() < 0.4) {
        b.stage--; toast(fmt(TEXT.tend.frostBit, { name: b.name }), 3200);
      }
      b.blanket = false;
    }
  }
  eg.day++; G.clockMin = 7 * 60;
  G.hp = alvinMaxHp(); G.restX = G.px; G.restY = G.py;
  const rain = Math.random() < 0.3;
  const newSeason = seasonKey();
  if (newSeason !== "winter") {
    for (const b of eg.bushes) {
      if (rain) b.needsWater = false;
      else if (b.stage > 0 && Math.random() < 0.35) b.needsWater = true;
      if (Math.random() < 0.25) b.weeds = true;
      if (!b.needsWater && !b.weeds && b.stage < 4) {
        const chance = G.lead === "frank" ? 0.75 : 0.55;
        if (Math.random() < chance) b.stage++;
      }
      if (!eg.scarecrowPlaced && b.stage === 4 && Math.random() < 0.12) b.stage = 3; // a deer got in
    }
  }
  // wild plants gathered since arrival take their place in the field
  for (const id of G.wildOrder) {
    if (eg.bushes.some(b => b.wildId === id)) continue;
    const t = (eg.fieldTiles || []).find(t => !eg.bushes.some(b => b.x === t.x && b.y === t.y));
    if (!t) break;
    eg.bushes.push({ name: TEXT.wild.bushName, x: t.x, y: t.y, stage: 0, needsWater: true, weeds: false, blanket: false, unnamed: true, wildId: id });
  }
  eg.frostTonight = (newSeason === "spring" || newSeason === "fall") && Math.random() < 0.35;
  const weather = rain ? TEXT.tend.weatherRain : (eg.frostTonight ? TEXT.tend.weatherFrost : TEXT.tend.weatherClear);
  toast(TEXT.tend.slept, 2400);
  setTimeout(() => toast(fmt(TEXT.tend.morning, { weather: weather, season: TEXT.tend.seasons[newSeason], day: eg.day }), 4200), 1500);
  saveGame(true);
}
function doWine() {
  const eg = G.endgame;
  G.bag["honey"] -= 2;
  if (eg.wineStep === 0) {
    eg.wineStep = 1;
    startDialogue(TEXT.scenes.wineReady.concat(TEXT.scenes.wine1), () => saveGame(true));
  } else if (eg.wineStep === 1) {
    eg.wineStep = 2;
    startDialogue(TEXT.scenes.wine2, () => {
      startDialogue(TEXT.scenes.tasting, () => {
        startDialogue(TEXT.scenes.closing, () => { eg.longTending = true; saveGame(true); });
      });
    });
  } else {
    eg.totalHarvested -= 150;
    startDialogue([TEXT.scenes.wine2[2], TEXT.scenes.wine2[3]], () => saveGame(true));
  }
}

// ---------------- intro cutscene ----------------
// Plays once per NEW GAME, between the title and character select.
// Daniel's rule: the novel itself, in the novel's own order — the
// car ride home (May), why blueberries, starting small (fall
// 2022), the sprouts, and then the game's own moving-day scatter.
// A step list of {scene, lines, minT}: dialogue advances on confirm
// like normal dialogue; when a step's lines run out, the scene
// plays on silently until minT, then the next step begins. B / Esc
// skips to the NEXT step (on the last step, out of the cutscene).
// All animation is a pure function of the step clock, so nothing
// here can get stuck.
let INTRO_STEPS = null;
function startIntro() {
  const T = TEXT.intro;
  INTRO_STEPS = [
    { scene: "drive", lines: T.ride, minT: 6, boxTop: true, pan: 240 },
    { scene: "idea", lines: T.talk, minT: 6, boxTop: true, pan: 240 },
    { scene: "why", lines: T.why, minT: 7, pan: 256, z: 1.2 },
    { scene: "seeds", lines: T.seeds, minT: 8, boxTop: true, pan: 245 },
    { scene: "sprouts", lines: T.sprouts, minT: 5, boxTop: true, pan: 245 },
    { scene: "scatter", lines: T.scatter, minT: 8, boxTop: true, pan: 330 },
    { scene: "map", lines: T.map, minT: 4.5, pan: 240 },
  ];
  G.intro = { step: 0, t: 0, line: 0, chars: 0, page: 0, tail: 0 };
  G.mode = "intro";
}
function endIntro() {
  G.intro = null;
  G.mode = "select";
  G.selIdx = 0;
  G.selectMode = "journey"; // D-042: the select screen always opens on the family
}
function updateIntro(dt) {
  const I = G.intro;
  if (!I || !INTRO_STEPS) { endIntro(); return; }
  if (Input.back()) { // B / Esc skips to the NEXT step, not out of the cutscene
    I.step++; I.t = 0; I.line = 0; I.chars = 0; I.page = 0; I.tail = 0;
    if (I.step >= INTRO_STEPS.length) { endIntro(); return; }
    return;
  }
  I.t += dt;
  const st = INTRO_STEPS[I.step];
  if (I.line < st.lines.length) {
    const pages = textPages(st.lines[I.line], introWrapChars());
    if (I.page === undefined) I.page = 0;
    if (I.page >= pages.length) I.page = pages.length - 1;
    const pageText = pages[I.page];
    I.chars += dt * 55;
    if (I.chars > pageText.length) I.chars = pageText.length; // cap: "complete" stays exact
    if (Input.confirm()) {
      if (I.chars < pageText.length) I.chars = pageText.length;
      else if (I.page < pages.length - 1) { I.page++; I.chars = 0; }
      else { I.line++; I.page = 0; I.chars = 0; }
    }
  } else if (I.t >= st.minT) {
    I.tail += dt;
    if (I.tail > 0.7) {
      I.step++; I.t = 0; I.line = 0; I.chars = 0; I.page = 0; I.tail = 0;
      if (I.step >= INTRO_STEPS.length) { endIntro(); return; }
    }
  }
}
function seg(t, a, b) { return clamp((t - a) / (b - a), 0, 1); }
function easeOutBack(p) {
  const c = 1.70158;
  return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
}
// -- scene 1/2 backdrop: golden-hour roadside with vineyard rows --
function drawVineBand(y, s, off) {
  const v = stageView();
  const spacing = 52 * s;
  const shift = ((off % spacing) + spacing) % spacing;
  ctx.fillStyle = "#5d3a1e";
  ctx.fillRect(v.x0 - 4, y - 24 * s, v.x1 - v.x0 + 8, 1.6 * s); // the wire
  for (let x = v.x0 - spacing - shift; x < v.x1 + spacing; x += spacing) {
    ctx.fillRect(x, y - 27 * s, 3 * s, 27 * s); // post
    ctx.fillRect(x - 8 * s, y - 23 * s, 19 * s, 2 * s); // crossbar
    ctx.fillStyle = "#2f7d33";
    for (let k = 0; k < 3; k++) {
      ctx.beginPath(); ctx.arc(x + (k + 0.6) * spacing / 3, y - 26 * s, 7.5 * s, 0, 7); ctx.fill();
    }
    ctx.fillStyle = "#55a83e";
    for (let k = 0; k < 3; k++) {
      ctx.beginPath(); ctx.arc(x + (k + 0.45) * spacing / 3, y - 29 * s, 4 * s, 0, 7); ctx.fill();
    }
    ctx.fillStyle = "#5d3a1e";
  }
}
function drawFarVines(y, off) { // hazy vineyard rows on the far hill (Pass 17)
  const v = stageView();
  const spacing = 34;
  const shift = ((off % spacing) + spacing) % spacing;
  ctx.fillStyle = "#7aa05e";
  for (let x = v.x0 - spacing - shift; x < v.x1 + spacing; x += spacing) {
    ctx.fillRect(x, y - 12, 2, 12);
    ctx.beginPath(); ctx.arc(x + 8, y - 11, 4, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 16, y - 12, 3, 0, 7); ctx.fill();
  }
}
function drawIntroWheel(x, y, r, ang) {
  ctx.fillStyle = "#26221e";
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = "#8f959c"; ctx.lineWidth = 2;
  for (let k = 0; k < 3; k++) {
    const a = ang + k * Math.PI / 3;
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(a) * r * 0.78, y - Math.sin(a) * r * 0.78);
    ctx.lineTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78);
    ctx.stroke();
  }
  ctx.fillStyle = "#c9ccd4";
  ctx.beginPath(); ctx.arc(x, y, 2.5, 0, 7); ctx.fill();
}
function drawIntroTruck(x, groundY, wheelAng, bob) {
  const y = groundY - (bob || 0);
  ctx.fillStyle = "rgba(30,45,25,0.25)";
  ctx.fillRect(x - 62, groundY + 2, 130, 4); // shadow stays on the road
  ctx.fillStyle = "#8a3b2a"; // deep red-brown, silhouette-simple
  ctx.fillRect(x - 60, y - 34, 122, 20); // body band
  ctx.fillRect(x - 60, y - 41, 46, 8); // bed wall
  ctx.fillStyle = "#a85f32"; // two pots riding in the bed
  ctx.fillRect(x - 54, y - 49, 10, 9); ctx.fillRect(x - 40, y - 49, 10, 9);
  ctx.fillStyle = "#3e7d33";
  ctx.beginPath(); ctx.arc(x - 49, y - 50, 4, 0, 7); ctx.arc(x - 35, y - 50, 4, 0, 7); ctx.fill();
  ctx.fillStyle = "#8a3b2a";
  ctx.fillRect(x + 16, y - 56, 46, 24); // cab
  ctx.fillStyle = "#bcd8e8";
  ctx.fillRect(x + 35, y - 52, 21, 14); // window
  ctx.fillStyle = "rgba(255,255,255,0.85)"; // the low sun glinting off the glass
  ctx.fillRect(x + 38, y - 50, 3, 10); ctx.fillRect(x + 43, y - 50, 2, 10);
  // Frank at the wheel: head, beard, a flannel shoulder
  ctx.fillStyle = "#e8b88a";
  ctx.beginPath(); ctx.arc(x + 43, y - 44, 6, 0, 7); ctx.fill();
  ctx.fillStyle = "#5d3a1e"; ctx.fillRect(x + 37, y - 51, 12, 4); // hair
  ctx.fillStyle = "#7a4a26"; ctx.fillRect(x + 38, y - 41, 10, 4); // beard
  ctx.fillStyle = "#a33327"; ctx.fillRect(x + 36, y - 38, 13, 6); // shoulder
  drawIntroWheel(x - 38, y - 11, 11, wheelAng);
  drawIntroWheel(x + 36, y - 11, 11, wheelAng);
}
function drawIntroStand(x, groundY) {
  ctx.fillStyle = "#6f4a26";
  ctx.fillRect(x, groundY - 76, 4, 76); ctx.fillRect(x + 66, groundY - 76, 4, 76); // posts
  for (let i = 0; i < 5; i++) { // striped canopy
    ctx.fillStyle = i % 2 ? "#f2ead8" : "#b03a2e";
    ctx.fillRect(x - 6 + i * 17, groundY - 88, 17, 12);
  }
  ctx.fillStyle = "#8a5a33"; ctx.fillRect(x - 2, groundY - 34, 74, 8); // counter
  ctx.fillStyle = "#a85f32"; // crates, one of them berries
  ctx.fillRect(x + 6, groundY - 46, 20, 12); ctx.fillRect(x + 44, groundY - 46, 20, 12);
  ctx.fillStyle = "#4a3a8e";
  for (let k = 0; k < 5; k++) ctx.fillRect(x + 9 + (k % 3) * 6, groundY - 44 + ((k / 3) | 0) * 5, 3, 3);
  ctx.fillStyle = "#e8c832"; ctx.fillRect(x + 52, groundY - 44, 4, 6); // honey glint
}
function drawIntroDrive(I, parked) {
  const v = stageView();
  const t = I.t;
  const scroll = parked ? 0 : t;
  ctx.fillStyle = "#ef9f4d"; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, 62 - v.y0);
  ctx.fillStyle = "#f4b95e"; ctx.fillRect(v.x0, 62, v.x1 - v.x0, 50);
  ctx.fillStyle = "#f8d98a"; ctx.fillRect(v.x0, 112, v.x1 - v.x0, 40);
  ctx.fillStyle = "rgba(255,217,122,0.28)"; // low golden sun + halo
  ctx.beginPath(); ctx.arc(405, 115, 42, 0, 7); ctx.fill();
  ctx.fillStyle = "#ffd97a";
  ctx.beginPath(); ctx.arc(405, 115, 25, 0, 7); ctx.fill();
  ctx.fillStyle = "rgba(255,217,122,0.14)"; // low sun rays, fanning up
  for (const [dx, dy] of [[-62, -34], [-30, -52], [6, -56], [40, -48], [66, -26]]) {
    ctx.beginPath(); ctx.moveTo(405, 115); ctx.lineTo(405 + dx, 115 + dy); ctx.lineTo(405 + dx + 10, 115 + dy + 4); ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = "rgba(60,50,40,0.7)"; ctx.lineWidth = 1.5; // birds, riding the evening
  for (let k = 0; k < 3; k++) {
    const bxx = ((110 + t * 5 + k * 150) % 560) - 40, byy = 84 + k * 14;
    ctx.beginPath(); ctx.moveTo(bxx - 5, byy); ctx.quadraticCurveTo(bxx, byy - 4, bxx + 5, byy); ctx.stroke();
  }
  ctx.fillStyle = "#6fa055"; // the far hill, hazier, with its own vineyard rows
  ctx.fillRect(v.x0, 124, v.x1 - v.x0, 18);
  ctx.beginPath(); ctx.arc(140, 126, 26, 0, 7); ctx.arc(380, 124, 34, 0, 7); ctx.fill();
  drawFarVines(140, scroll * 14);
  ctx.fillStyle = "#3a6b2f"; // hill line
  ctx.fillRect(v.x0, 140, v.x1 - v.x0, 26);
  ctx.beginPath(); ctx.arc(90, 142, 34, 0, 7); ctx.arc(300, 140, 44, 0, 7); ctx.arc(470, 142, 30, 0, 7); ctx.fill();
  ctx.fillStyle = "#4c8a3a"; ctx.fillRect(v.x0, 152, v.x1 - v.x0, 96); // vineyard ground
  drawVineBand(178, 0.55, scroll * 26);
  drawVineBand(216, 0.95, scroll * 58);
  // D-048 R37: grass fringe along the road's top edge, where the road meets the vineyard ground
  ctx.fillStyle = "#4c8a3a";
  for (let x = v.x0; x < v.x1; x += 9) {
    const bh = 3 + (hash2(x, 31) % 4);
    ctx.fillRect(x, 248 - bh, 2, bh);
  }
  ctx.fillStyle = "#c8ab7c"; ctx.fillRect(v.x0, 248, v.x1 - v.x0, v.y1 - 248); // the road
  ctx.fillStyle = "#e8d9ae";
  const dashOff = parked ? 0 : (t * 58) % 46;
  for (let x = v.x0 - dashOff; x < v.x1; x += 46) ctx.fillRect(x, 292, 24, 3);
  if (!parked) {
    // D-028: the truck was ~1.5x too big for the people (wheels a
    // metre and a third across). At 0.75x it reads as a truck in the
    // landscape without towering over the vineyard rows.
    ctx.save(); ctx.translate(150, 258); ctx.scale(0.75, 0.75); ctx.translate(-150, -258);
    drawIntroTruck(150, 258, t * 58 / 11, Math.sin(t * 9) * 0.9);
    ctx.restore();
  } else {
    ctx.save(); ctx.translate(138, 258); ctx.scale(0.75, 0.75); ctx.translate(-138, -258);
    drawIntroTruck(138, 258, 0, 0);
    ctx.restore();
    ctx.save(); ctx.translate(322, 258); ctx.scale(0.65, 0.65); ctx.translate(-322, -258);
    drawIntroStand(322, 258);
    ctx.restore();
    if (I.line >= 2) { // the thought lands: bubbles up to a berry cluster
      // the big bubble sits 10 lower than before, clear of the top
      // dialogue box (D-028: the box moved to the top on this step)
      ctx.fillStyle = "rgba(248,248,240,0.85)";
      ctx.beginPath(); ctx.arc(196, 206, 4, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(216, 182, 6, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(242, 154, 9, 0, 7); ctx.fill();
      ctx.fillStyle = "rgba(248,248,240,0.94)";
      ctx.beginPath(); ctx.ellipse(306, 118, 66, 40, 0, 0, 7); ctx.fill();
      const berry = [[284, 108], [300, 102], [316, 108], [292, 120], [308, 120], [300, 130]];
      for (const b of berry) {
        ctx.fillStyle = "#4a3a8e";
        ctx.beginPath(); ctx.arc(b[0], b[1], 8, 0, 7); ctx.fill();
        ctx.fillStyle = "#8f7fe0";
        ctx.beginPath(); ctx.arc(b[0] - 2.5, b[1] - 2.5, 2.6, 0, 7); ctx.fill();
      }
      ctx.fillStyle = "#3e7d33"; ctx.fillRect(298, 92, 4, 7); // stem
    }
  }
}
// -- scene: why blueberries (evening at home; Frank thinks it through) --
// The elimination plays inside one big thought bubble over Frank:
// grapes and the bleach bottle, the blackberry lattices, the
// raspberry weed, and at last the blueberry bush and its pruning.
function drawIntroWhy(I) {
  drawIntroYard();
  ctx.fillStyle = "rgba(30,45,25,0.20)"; // long evening shadows, stretching east
  ctx.beginPath(); ctx.ellipse(140, 263, 26, 4, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(196, 275, 28, 4, 0, 0, 7); ctx.fill();
  drawWalkChar(ctx, "constance", 128, 242, 22, "right", false, 0, "fall");
  drawWalkChar(ctx, "frank", 182, 254, 22, "down", false, 0, "fall");
  const lrng = mulberry32(2022); // fallen leaves on the path
  for (let k = 0; k < 8; k++) {
    ctx.fillStyle = ["#c98a2a", "#b03a2e", "#e8a020"][k % 3];
    ctx.fillRect(160 + lrng() * 160, 218 + lrng() * 10, 3, 2);
  }
  // the trail up to the thought
  ctx.fillStyle = "rgba(248,248,240,0.85)";
  ctx.beginPath(); ctx.arc(202, 208, 3.5, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(224, 182, 5.5, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(252, 152, 8, 0, 7); ctx.fill();
  const bx = 300, by = 100; // bubble centre (D-032: shifted left and
  // narrowed from 316/108 so the whole bubble fits the zoomed view)
  // D-048 R42: a soft shadow under the big thought bubble, so it floats over the yard
  ctx.fillStyle = "rgba(30,45,25,0.15)";
  ctx.beginPath(); ctx.ellipse(bx + 6, by + 66, 80, 8, 0, 0, 7); ctx.fill();
  ctx.fillStyle = "rgba(248,248,240,0.94)";
  ctx.beginPath(); ctx.ellipse(bx, by, 96, 62, 0, 0, 7); ctx.fill();
  const line = I.line;
  if (line === 0) { // grapes: a trellis, and the bleach dip
    ctx.strokeStyle = "#5d3a1e"; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(bx - 62, by + 34); ctx.lineTo(bx - 62, by - 26);
    ctx.moveTo(bx - 8, by + 34); ctx.lineTo(bx - 8, by - 26);
    ctx.moveTo(bx - 70, by - 18); ctx.lineTo(bx, by - 18);
    ctx.stroke();
    ctx.fillStyle = "#2f7d33";
    for (const [ox, oy] of [[-58, -24], [-38, -30], [-18, -24], [-48, -12], [-28, -12]]) {
      ctx.beginPath(); ctx.arc(bx + ox, by + oy, 9, 0, 7); ctx.fill();
    }
    ctx.fillStyle = "#5b2d8e";
    for (const [ox, oy] of [[-44, -2], [-34, 4], [-50, 8]]) {
      ctx.beginPath(); ctx.arc(bx + ox, by + oy, 3.4, 0, 7); ctx.fill();
    }
    // the bleach bottle, and a shoe that must be dipped
    ctx.fillStyle = "#eef1f3"; ctx.fillRect(bx + 26, by - 6, 15, 24);
    ctx.fillStyle = "#2b6cb0"; ctx.fillRect(bx + 26, by + 2, 15, 7);
    ctx.fillStyle = "#7ec8f2";
    ctx.beginPath(); ctx.arc(bx + 33, by - 13, 3.6, 0, 7); ctx.fill();
    ctx.fillRect(bx + 32, by - 10, 2, 4);
    ctx.fillStyle = "#6f4a26";
    ctx.fillRect(bx + 20, by + 24, 26, 7); ctx.fillRect(bx + 40, by + 19, 6, 6); // the shoe
  } else if (line === 1) { // blackberries: the adjustable metal lattices
    ctx.strokeStyle = "#8f959c"; ctx.lineWidth = 2;
    ctx.strokeRect(bx - 58, by - 30, 116, 62);
    ctx.beginPath();
    for (let k = 1; k < 5; k++) { ctx.moveTo(bx - 58 + k * 23, by - 30); ctx.lineTo(bx - 58 + k * 23, by + 32); }
    for (let k = 1; k < 3; k++) { ctx.moveTo(bx - 58, by - 30 + k * 21); ctx.lineTo(bx + 58, by - 30 + k * 21); }
    ctx.moveTo(bx - 58, by + 32); ctx.lineTo(bx + 58, by - 30);
    ctx.moveTo(bx - 58, by - 30); ctx.lineTo(bx + 58, by + 32);
    ctx.stroke();
    ctx.fillStyle = "#26221e";
    for (const [ox, oy] of [[-40, -12], [-12, 8], [18, -18], [40, 14], [2, 22]]) {
      ctx.beginPath(); ctx.arc(bx + ox, by + oy, 3.6, 0, 7); ctx.fill();
    }
  } else if (line === 2) { // raspberries: suspiciously similar to a weed
    ctx.strokeStyle = "#3e7d33"; ctx.lineWidth = 2;
    const rng = mulberry32(77);
    ctx.beginPath();
    for (let k = 0; k < 14; k++) {
      const x0 = bx - 52 + rng() * 104, bend = (rng() - 0.5) * 36;
      ctx.moveTo(x0, by + 34);
      ctx.quadraticCurveTo(x0 + bend, by + 4, x0 + bend * 1.6, by - 22 - rng() * 12);
    }
    ctx.stroke();
    ctx.fillStyle = "#c03a5a";
    for (const [ox, oy] of [[-34, -8], [6, -20], [30, 2], [-8, 12], [44, -14]]) {
      ctx.beginPath(); ctx.arc(bx + ox, by + oy, 3.2, 0, 7); ctx.fill();
    }
  } else { // blueberries: the bush, its canes, and the heavy hand
    ctx.strokeStyle = "#7a4a26"; ctx.lineWidth = 3;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const fx = (k - 3.5) * 9;
      ctx.moveTo(bx - 20, by + 36);
      ctx.quadraticCurveTo(bx - 20 + fx * 0.5, by + 8, bx - 20 + fx, by - 16 - Math.abs(3.5 - k) * -2);
    }
    ctx.stroke();
    ctx.fillStyle = "#2f7d33";
    for (const [ox, oy, r] of [[-44, -18, 13], [-22, -26, 15], [2, -22, 13], [-34, -4, 11], [-10, -8, 12]]) {
      ctx.beginPath(); ctx.arc(bx + ox, by + oy, r, 0, 7); ctx.fill();
    }
    ctx.fillStyle = "#4a3a8e";
    for (const [ox, oy] of [[-40, -14], [-24, -22], [-6, -16], [-30, -2], [-14, -6]]) {
      ctx.beginPath(); ctx.arc(bx + ox, by + oy, 3.4, 0, 7); ctx.fill();
      ctx.fillStyle = "#8f7fe0";
      ctx.beginPath(); ctx.arc(bx + ox - 1, by + oy - 1, 1.2, 0, 7); ctx.fill();
      ctx.fillStyle = "#4a3a8e";
    }
    // the shears, open at the bush's right
    ctx.strokeStyle = "#5a6068"; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(bx + 38, by + 2); ctx.lineTo(bx + 66, by - 14);
    ctx.moveTo(bx + 38, by + 2); ctx.lineTo(bx + 68, by + 12);
    ctx.stroke();
    ctx.strokeStyle = "#8a3b2a"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(bx + 33, by - 2, 5, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.arc(bx + 33, by + 7, 5, 0, 7); ctx.stroke();
    if (line >= 5) { // a cut cane, lying where it fell
      ctx.strokeStyle = "#7a4a26"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(bx + 8, by + 34); ctx.lineTo(bx + 34, by + 28); ctx.stroke();
    }
  }
}
// -- scene: starting small / sprouts (the dining room) --
// A refrigerator for the cold-stratified seeds, and the china
// cabinet the tray lived on top of. In the sprouts step the tray
// comes down to a low table, green, and gets its watering.
function drawIntroSeeds(I, sprouted) {
  const v = stageView();
  const t = I.t;
  ctx.fillStyle = "#7a4a34"; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, 206 - v.y0); // wall
  ctx.fillStyle = "#5d3a24"; ctx.fillRect(v.x0, 206, v.x1 - v.x0, 46); // wainscot
  ctx.fillStyle = "#8a5a33"; ctx.fillRect(v.x0, 252, v.x1 - v.x0, v.y1 - 252); // floor
  ctx.fillStyle = "rgba(60,36,18,0.35)";
  for (let y = 266; y < v.y1; y += 14) ctx.fillRect(v.x0, y, v.x1 - v.x0, 1.5);
  // a window, winter light — D-028: at person scale (a window is
  // ~1.2m, not 5.5m), low on the wall where a window belongs
  ctx.fillStyle = "#4a3220"; ctx.fillRect(205, 204, 20, 22);
  ctx.fillStyle = "#cfe0e8"; ctx.fillRect(207, 206, 16, 18);
  ctx.fillStyle = "#e8f0f2"; ctx.fillRect(207, 206, 16, 7);
  ctx.fillStyle = "#4a3220"; ctx.fillRect(214, 206, 2, 18); ctx.fillRect(207, 214, 16, 2);
  // a small framed print on the wall between window and cabinet
  ctx.fillStyle = "#4a3220"; ctx.fillRect(255, 198, 12, 10);
  ctx.fillStyle = "#cfe0e8"; ctx.fillRect(257, 200, 8, 6);
  ctx.fillStyle = "#4c8a3a"; ctx.fillRect(257, 204, 8, 2);
  ctx.fillStyle = "#ffd97a"; ctx.beginPath(); ctx.arc(261, 202, 1.5, 0, 7); ctx.fill();
  // a second small print, and a wall clock on the bare wall
  ctx.fillStyle = "#4a3220"; ctx.fillRect(96, 196, 10, 8);
  ctx.fillStyle = "#cfe0e8"; ctx.fillRect(98, 198, 6, 4);
  ctx.fillStyle = "#f2ead8"; ctx.beginPath(); ctx.arc(325, 178, 6, 0, 7); ctx.fill();
  ctx.fillStyle = "#4a3220"; ctx.beginPath(); ctx.arc(325, 178, 6, 0, 7); ctx.stroke();
  ctx.fillStyle = "#4a3220"; ctx.fillRect(325, 173, 1, 4); ctx.fillRect(325, 178, 3, 1);
  // a bookshelf, and a doorway at the room's far end
  ctx.fillStyle = "#4a3220"; ctx.fillRect(60, 222, 12, 30);
  ctx.fillStyle = "#3a2818"; ctx.fillRect(60, 232, 12, 1); ctx.fillRect(60, 242, 12, 1);
  ctx.fillStyle = "#b03a2e"; ctx.fillRect(62, 224, 2, 8); ctx.fillStyle = "#2f7d33"; ctx.fillRect(65, 224, 2, 8);
  ctx.fillStyle = "#c9a24a"; ctx.fillRect(68, 224, 2, 8); ctx.fillStyle = "#4a3a8e"; ctx.fillRect(62, 234, 2, 8);
  ctx.fillStyle = "#8a5a33"; ctx.fillRect(65, 247, 5, 2);
  ctx.fillStyle = "#4a3220"; ctx.fillRect(430, 218, 16, 34);
  ctx.fillStyle = "#6f4a26"; ctx.fillRect(432, 220, 12, 32);
  ctx.fillStyle = "#ffd97a"; ctx.fillRect(441, 236, 2, 2);
  ctx.fillStyle = "#3a2818"; ctx.fillRect(428, 216, 20, 2);
  // the refrigerator — a fridge is a person's height, not six of them
  ctx.fillStyle = "#dde2e5"; ctx.fillRect(110, 222, 13, 30);
  ctx.fillStyle = "#c3c9cd"; ctx.fillRect(110, 234, 13, 1);
  ctx.fillStyle = "#8f959c"; ctx.fillRect(120, 228, 1, 4); ctx.fillRect(120, 238, 1, 6);
  ctx.fillStyle = "#e8c832"; ctx.fillRect(113, 240, 2, 2); // a magnet, and a note
  ctx.fillStyle = "#f6f0fa"; ctx.fillRect(115, 238, 4, 5);
  ctx.fillStyle = "#8f959c"; ctx.fillRect(116, 240, 2, 1); ctx.fillRect(116, 242, 2, 1); // lines on the note
  ctx.fillStyle = "#c03a5a"; ctx.fillRect(118, 240, 1, 1); // a second magnet
  ctx.fillStyle = "#a85f32"; ctx.fillRect(114, 218, 3, 4); // the cinnamon jar, on top of the fridge
  ctx.fillStyle = "#5d3a1e"; ctx.fillRect(114, 217, 3, 1);
  ctx.fillStyle = "#f2ead8"; ctx.fillRect(115, 219, 1, 2);
  // the china cabinet — a cabinet is a person's height and a bit
  ctx.fillStyle = "#4a3220"; ctx.fillRect(350, 218, 26, 34);
  ctx.fillStyle = "#93aeb2"; ctx.fillRect(353, 221, 9, 12); ctx.fillRect(364, 221, 9, 12);
  ctx.fillStyle = "#4a3220"; ctx.fillRect(353, 233, 20, 1); ctx.fillRect(353, 240, 20, 1);
  ctx.fillStyle = "#3a2818"; ctx.fillRect(348, 216, 30, 2); // crown moulding on top
  ctx.fillStyle = "rgba(255,255,255,0.35)"; // glass glints, window light on the panes
  ctx.fillRect(355, 222, 1, 10); ctx.fillRect(367, 222, 1, 10);
  ctx.fillStyle = "#c9a24a"; ctx.fillRect(357, 245, 1, 1); ctx.fillRect(369, 245, 1, 1); // drawer knobs
  ctx.fillStyle = "#f2ead8"; // plates behind the glass
  for (const [px, py] of [[357, 225], [363, 225], [368, 225], [360, 230]]) {
    ctx.beginPath(); ctx.arc(px, py, 2, 0, 7); ctx.fill();
  }
  ctx.fillStyle = "#6f4a26"; ctx.fillRect(353, 243, 20, 5); // drawers
  // the tray on top of the cabinet: peat pellets, then green
  ctx.fillStyle = "#6f4a26"; ctx.fillRect(352, 214, 16, 2);
  ctx.fillStyle = "#4a3220";
  for (let k = 0; k < 6; k++) ctx.fillRect(354 + k * 2, 215, 2, 1);
  ctx.fillStyle = "#f6f0fa"; ctx.fillRect(370, 214, 4, 2); // the folded towel, waiting on the cabinet top
  ctx.fillStyle = "#c3c9cd"; ctx.fillRect(370, 215, 4, 1);
  ctx.fillStyle = "#a85f32"; ctx.fillRect(371, 213, 1, 1); ctx.fillRect(373, 214, 1, 1); // cinnamon specks
  if (sprouted) {
    ctx.fillStyle = "#4c8a3a";
    for (let k = 0; k < 6; k++) {
      const sx = 355 + k * 2;
      ctx.fillRect(sx, 211, 1, 3); ctx.fillRect(sx - 1, 210, 3, 1);
    }
  } else {
    ctx.fillStyle = "#d8c9a0"; // the seeds themselves, barely
    for (let k = 0; k < 6; k++) ctx.fillRect(354 + k * 2, 215, 1, 1);
  }
  if (!sprouted) {
    // the dining table and chairs, at person scale, mid-room
    ctx.fillStyle = "#6f4a26"; ctx.fillRect(265, 244, 30, 3);
    ctx.fillRect(268, 247, 2, 5); ctx.fillRect(290, 247, 2, 5);
    // D-048 R38: a small vase of blueberry sprigs on the dining table
    ctx.fillStyle = "#7a9ab0"; ctx.fillRect(278, 238, 4, 6);
    ctx.fillStyle = "#3e7d33"; ctx.fillRect(279, 234, 1, 4); ctx.fillRect(281, 235, 1, 3);
    ctx.fillStyle = "#4a3a8e"; ctx.fillRect(278, 232, 2, 2); ctx.fillRect(281, 234, 2, 2);
    ctx.fillStyle = "#4a3220";
    ctx.fillRect(252, 242, 2, 10); ctx.fillRect(252, 246, 8, 2); // chair, left
    ctx.fillRect(308, 242, 2, 10); ctx.fillRect(302, 246, 8, 2); // chair, right
    // Frank carries the folded towel from fridge to cabinet, then works there
    introWalkTo("frank", 150, 252, 330, 252, t, 0.8, 4.6, 22);
    if (I.line <= 1) { // the folded, damp paper towel, cinnamon and all
      const fx = lerp(150, 330, seg(t, 0.8, 4.6));
      ctx.fillStyle = "#f6f0fa"; ctx.fillRect(fx + 4, 246, 5, 3);
      ctx.fillStyle = "#a85f32";
      ctx.fillRect(fx + 6, 247, 1, 1); ctx.fillRect(fx + 8, 248, 1, 1);
    }
    drawWalkChar(ctx, "constance", 196, 266, 22, "right", false, 0, "fall");
    const st = INTRO_STEPS[I.step];
    if (I.line >= st.lines.length - 2) // Jeremiah, for the neighbours
      drawWalkChar(ctx, "jeremiah", 240, 272, 20, "right", false, 0, "fall");
    return;
  }
  // sprouts: a tray down on the low table, and Frank tending it
  ctx.fillStyle = "rgba(255,230,150,0.10)"; // the window's light, falling on the table
  ctx.beginPath(); ctx.moveTo(210, 226); ctx.lineTo(222, 226); ctx.lineTo(258, 252); ctx.lineTo(246, 252); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#8a3b2a"; ctx.beginPath(); ctx.ellipse(292, 270, 26, 3, 0, 0, 7); ctx.fill(); // a braided rug
  ctx.fillStyle = "#a85f32"; ctx.beginPath(); ctx.ellipse(292, 270, 20, 2, 0, 0, 7); ctx.fill();
  ctx.fillStyle = "#6f4a26"; ctx.fillRect(276, 244, 16, 3);
  ctx.fillRect(278, 247, 2, 5); ctx.fillRect(288, 247, 2, 5);
  ctx.fillStyle = "#4a3220"; ctx.fillRect(277, 241, 14, 2);
  ctx.fillStyle = "#4c8a3a";
  for (let k = 0; k < 5; k++) { // two small leaves on a stem, each one
    const sx = 279 + k * 2;
    ctx.fillRect(sx, 238, 1, 3);
    ctx.fillRect(sx - 1, 237, 3, 1);
  }
  ctx.fillStyle = "#a8d88a"; // window light catching the leaf tops
  for (let k = 0; k < 5; k++) ctx.fillRect(278 + k * 2, 237, 1, 1);
  drawWalkChar(ctx, "constance", 368, 252, 22, "left", false, 0, "fall");
  drawWalkChar(ctx, "alvin", 168, 268, 26, "right", false, 0, "fall");
  if (I.line >= 2) { // the watering: gentle, and often
    drawWalkChar(ctx, "frank", 226, 254, 22, "right", false, 0, "fall");
    ctx.fillStyle = "#8f959c";
    ctx.fillRect(238, 240, 4, 3); ctx.fillRect(242, 241, 3, 1);
    ctx.fillStyle = "#7ec8f2";
    for (let i = 0; i < 9; i++) {
      const ph = (t * 1.4 + i * 0.37) % 1;
      ctx.fillRect(244 + ph * 6, 242 + ph * ph * 5, 1, 1);
    }
  } else {
    drawWalkChar(ctx, "frank", 226, 254, 22, "right", false, 0, "fall");
  }
}
// -- scene 3/4 backdrop: the yard at home (title diorama, no wanderers) --
function drawIntroYard() {
  const v = stageView();
  for (let ty = Math.floor(v.y0 / 16); ty <= Math.floor(v.y1 / 16); ty++)
    for (let tx = Math.floor(v.x0 / 16); tx <= Math.floor(v.x1 / 16); tx++)
      ctx.drawImage(tileCanvas(".", tx, ty, 0), tx * 16, ty * 16);
  ctx.fillStyle = "#c9b083"; ctx.fillRect(v.x0, 216, v.x1 - v.x0, 14); // path
  // the yard scenes are fall 2022 evenings at home: fall dressing, lights on
  // D-028: the house and barn were drawn at 1x, so the door was barely
  // taller than a person and the house read as a dollhouse next to
  // them. At 1.4x/1.3x the door is ~1.6x character height — the game's
  // own canon — and the fence posts are a metre tall, as a fence is.
  ctx.save(); ctx.translate(26, 42); ctx.scale(1.4, 1.4); drawHouseProp(ctx, 0, 0, "fall", true); ctx.restore();
  ctx.save(); ctx.translate(368, 40); ctx.scale(1.3, 1.3); drawBarnProp(ctx, 0, 0, "fall", true); ctx.restore();
  ctx.fillStyle = "#8a5a33";
  for (let x = 150; x < 340; x += 14) ctx.fillRect(x, 118, 3, 16);
  ctx.fillRect(150, 121, 190, 2);
}
function introWalkTo(key, x0, y0, x1, y1, t, t0, t1, wpx) {
  const p = seg(t, t0, t1);
  const x = lerp(x0, x1, p), y = lerp(y0, y1, p);
  const moving = p > 0 && p < 1;
  const dir = Math.abs(x1 - x0) > Math.abs(y1 - y0)
    ? (x1 < x0 ? "left" : "right") : (y1 < y0 ? "up" : "down");
  drawWalkChar(ctx, key, x, y, wpx, moving ? dir : "down", moving,
    Math.hypot(x1 - x0, y1 - y0) * p, "fall");
}
// -- scene: the scatter --
function drawIntroScatter(I) {
  const t = I.t;
  drawIntroYard();
  // D-048 R39: long evening shadows under the family, Alvin, and the wagon — the why scene has them, the scatter did not
  ctx.fillStyle = "rgba(30,45,25,0.20)";
  for (const [sx, sy, rx] of [[256, 248, 20], [292, 260, 22], [228, 266, 16], [210, 258, 14], [368, 268, 20], [340, 270, 24]]) {
    ctx.beginPath(); ctx.ellipse(sx + 14, sy, rx, 3.5, 0, 0, 7); ctx.fill();
  }
  // the family, watching it happen
  drawWalkChar(ctx, "constance", 256, 246, 22, "right", false, 0, "fall");
  drawWalkChar(ctx, "frank", 292, 258, 22, "right", false, 0, "fall");
  drawWalkChar(ctx, "zoey", 228, 264, 20, "right", false, 0, "fall");
  drawWalkChar(ctx, "lily", 210, 256, 18, "right", false, 0, "fall");
  // moving day: boxes by the house door, taped and waiting, and a suitcase
  // D-028: a moving box is knee-high, not person-high
  ctx.fillStyle = "#b98a56"; ctx.fillRect(104, 230, 12, 10); ctx.fillRect(120, 233, 10, 8);
  ctx.fillRect(107, 222, 9, 8);
  ctx.fillStyle = "#8a5a33"; ctx.fillRect(104, 230, 12, 1); ctx.fillRect(120, 233, 10, 1); ctx.fillRect(107, 222, 9, 1);
  ctx.fillStyle = "#d8c9a0"; ctx.fillRect(109, 230, 1, 10); ctx.fillRect(124, 233, 1, 8); ctx.fillRect(111, 222, 1, 8); // tape
  ctx.fillStyle = "#6f4a26"; ctx.fillRect(132, 235, 9, 6); // the suitcase
  ctx.fillStyle = "#4a3220"; ctx.fillRect(135, 233, 3, 2);
  // the goose: saunters in, then thinks better of it
  let gooseX;
  if (t < 2.5) gooseX = 580;
  else if (t < 4.2) gooseX = lerp(580, 404, seg(t, 2.5, 4.2));
  else gooseX = lerp(404, 600, seg(t, 4.2, 6.0));
  const gim = IMG.foes.goose;
  if (gim && imgReady(gim)) {
    const gw = 42, gh = gw * gim.height / gim.width;
    ctx.fillStyle = "rgba(30,45,25,0.28)"; // D-048 R20: the goose's own ground shadow
    ctx.beginPath(); ctx.ellipse(gooseX, 252, 18, 3, 0, 0, 7); ctx.fill();
    ctx.drawImage(gim, gooseX - gw / 2, 250 - gh, gw, gh);
  } else {
    ctx.fillStyle = "#f2f2ee";
    ctx.beginPath(); ctx.ellipse(gooseX, 240, 16, 9, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(gooseX - 13, 232, 5, 0, 7); ctx.fill();
    ctx.fillStyle = "#e8a832"; ctx.fillRect(gooseX - 20, 231, 6, 3);
  }
  // Alvin: sits, sees, chases
  if (t < 4) drawWalkChar(ctx, "alvin", 368, 266, 26, "right", false, 0, "fall");
  else if (t < 5.6) {
    const p = seg(t, 4, 5.6);
    drawWalkChar(ctx, "alvin", lerp(368, 452, p), lerp(266, 252, p), 26, "right", true, p * 90, "fall");
  } else drawWalkChar(ctx, "alvin", 452, 252, 26, "left", false, 0, "fall");
  // the wagon, and the tip
  const wx = 340, wy = 268;
  const tip = t < 5.2 ? 0 : 0.8 * easeOutBack(seg(t, 5.2, 6.2));
  ctx.save();
  ctx.translate(wx, wy); ctx.rotate(tip); ctx.scale(3, 3);
  drawWagon(ctx, 0, -13, 6, "fall", 0);
  ctx.restore();
  // the burst: berries, leaves, and pot shards, arcing out to rest
  if (t > 6.0) {
    const lt = t - 6.0, rng = mulberry32(4242);
    for (let i = 0; i < 30; i++) {
      const ang = rng() * Math.PI, sp = 30 + rng() * 90;
      const rx = wx + Math.cos(ang) * sp * (0.4 + rng() * 0.9), ry = 272 + rng() * 14;
      const p = clamp(lt / 0.9, 0, 1);
      const x = lerp(wx + 6, rx, p), y = lerp(wy - 30, ry, p) - Math.sin(p * Math.PI) * 44;
      ctx.fillStyle = ["#4a3a8e", "#5d4fb0", "#3e7d33", "#8a5a33"][i % 4];
      ctx.fillRect(x, y, 3, 3);
    }
  }
}
// -- scene 5: the whole valley, and where they all landed --
function drawIntroMap(t) {
  const v = stageView();
  ctx.fillStyle = "#16240f";
  ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
  const cols = G.cols || 813, rows = G.rows || 467; // world may still be loading
  const ms = Math.min(456 / cols, 250 / rows);
  const fit = { s: ms, w: cols * ms, h: rows * ms };
  const ox = 240 - fit.w / 2, oy = 152 - fit.h / 2;
  const base = ensureMapCanvas();
  if (base) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(base, ox, oy, fit.w, fit.h);
    ctx.imageSmoothingEnabled = false;
    ctx.strokeStyle = "#cdbf9f"; ctx.lineWidth = 1;
    ctx.strokeRect(ox - 0.5, oy - 0.5, fit.w + 1, fit.h + 1);
  } else { // world still loading: a plain valley will do
    ctx.fillStyle = "#2f7d33"; ctx.fillRect(ox, oy, fit.w, fit.h);
    ctx.fillStyle = "#2b83f0"; ctx.fillRect(ox + fit.w * 0.24, oy, fit.w * 0.05, fit.h);
  }
  // D-048 R40: a small compass rose in the map's top-right corner (N up the valley).
  // It sits at the top-right corner of the map AS VISIBLE: at phone size the
  // stage is cropped left and right (menuZoom), so the map's own corner can
  // fall off-screen — clamp to the visible stage rect instead.
  const crx = Math.min(ox + fit.w, v.x1) - 18, cry = oy + 16;
  ctx.fillStyle = "#ffd97a";
  ctx.beginPath(); ctx.moveTo(crx, cry - 8); ctx.lineTo(crx + 3, cry + 4); ctx.lineTo(crx - 3, cry + 4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#f2ead8";
  ctx.beginPath(); ctx.moveTo(crx, cry + 8); ctx.lineTo(crx + 3, cry - 4); ctx.lineTo(crx - 3, cry - 4); ctx.closePath(); ctx.fill();
  ctx.font = "bold 8px 'Courier New', monospace"; ctx.textAlign = "center"; ctx.textBaseline = "top";
  ctx.fillStyle = "#ffd97a"; ctx.fillText("N", crx, cry - 14);
  const MX = tx => ox + tx * fit.s, MY = ty => oy + ty * fit.s;
  const org = G.startTile ? { x: MX(G.startTile.x), y: MY(G.startTile.y) } : { x: ox + fit.w * 0.85, y: oy + fit.h * 0.45 };
  // home pulses at the start; sparkles arc out and land everywhere
  const pulse = 3 + Math.sin(t * 4) * 1.2;
  ctx.fillStyle = "#ffd97a";
  ctx.beginPath(); ctx.arc(org.x, org.y, pulse, 0, 7); ctx.fill();
  // the road west, drawing itself in: home to the barn land, dashed gold
  const end = (G.endTile && G.endTile.x) ? { x: MX(G.endTile.x), y: MY(G.endTile.y) } : { x: ox + fit.w * 0.24, y: oy + fit.h * 0.55 };
  const rp = clamp(t / 3.5, 0, 1);
  ctx.save();
  ctx.strokeStyle = "rgba(255,217,122,0.85)"; ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]); ctx.lineDashOffset = -t * 8;
  ctx.beginPath(); ctx.moveTo(org.x, org.y);
  ctx.lineTo(lerp(org.x, end.x, rp), lerp(org.y, end.y, rp)); ctx.stroke();
  ctx.restore();
  if (t > 3) { // the barn, waiting at the far end
    ctx.fillStyle = "rgba(255,217,122,0.30)";
    ctx.beginPath(); ctx.arc(end.x, end.y, 5, 0, 7); ctx.fill();
    ctx.fillStyle = "#8a3b2a"; ctx.fillRect(end.x - 3, end.y - 2, 6, 4);
    ctx.fillStyle = "#5d3a1e";
    ctx.beginPath(); ctx.moveTo(end.x - 4, end.y - 2); ctx.lineTo(end.x, end.y - 6); ctx.lineTo(end.x + 4, end.y - 2); ctx.closePath(); ctx.fill();
  }
  const rng = mulberry32(20240);
  for (let i = 0; i < 44; i++) {
    const tx = 16 + rng() * (cols - 32), ty = 14 + rng() * (rows - 28);
    const lt = t - i * 0.085;
    if (lt < 0) continue;
    const dx = MX(tx), dy = MY(ty);
    if (lt < 1.15) { // in flight: a little arc across the valley
      const p = lt / 1.15;
      const x = lerp(org.x, dx, p), y = lerp(org.y, dy, p) - Math.sin(p * Math.PI) * 42;
      ctx.fillStyle = ["#b79aff", "#ffd97a", "#ffffff"][i % 3];
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    } else if (lt < 2.6) { // landed: a fading twinkle
      ctx.globalAlpha = 1 - (lt - 1.15) / 1.45;
      ctx.fillStyle = ["#b79aff", "#ffd97a", "#ffffff"][i % 3];
      const s = 2.2;
      ctx.fillRect(dx - s, dy - 0.8, s * 2, 1.6);
      ctx.fillRect(dx - 0.8, dy - s, 1.6, s * 2);
      ctx.globalAlpha = 1;
    }
  }
}
function drawIntroCard(text) {
  const v = stageView();
  ctx.fillStyle = "rgba(10,18,8,0.55)";
  ctx.fillRect(v.x0, 118, v.x1 - v.x0, 46);
  ctx.font = "italic bold 24px Georgia, serif";
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  ctx.fillStyle = "#ffd97a";
  ctx.fillText(text, 240, 128);
}
function drawIntroDialogue() {
  const I = G.intro, st = INTRO_STEPS[I.step];
  if (I.line >= st.lines.length) return; // the scene plays out in quiet
  const line = st.lines[I.line];
  // clamp the box to the VISIBLE stage rect (the zoomed title
  // transform can crop the 480-wide stage on a narrow screen)
  const v = stageView();
  const w = Math.min(448, (v.x1 - v.x0) - 32), h = 66;
  // D-028: on the steps whose action plays low on the stage (the dining
  // room floor, the scatter), the box goes at the TOP so the words
  // never cover the people, the goose, or the tipping wagon.
  const bx = (v.x0 + v.x1) / 2 - w / 2, by = st.boxTop ? v.y0 + 8 : 320 - 76;
  drawBox(bx, by, w, h, true); // dialogue box: sprig in the corner (Pass 15)
  const pages = textPages(line, introWrapChars());
  if (I.page === undefined) I.page = 0;
  if (I.page >= pages.length) I.page = pages.length - 1;
  const shown = pages[I.page].substring(0, Math.min(pages[I.page].length, I.chars | 0));
  const wrapped = wrapText(shown, introWrapChars());
  ctx.font = "bold 12px 'Courier New', monospace";
  ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillStyle = INK;
  wrapped.slice(0, 3).forEach((ln, i) => ctx.fillText(ln, bx + 12, by + 10 + i * 16));
  if (I.chars >= pages[I.page].length && ((G.time / 400) | 0) % 2 === 0) {
    drawMoreMark(bx + w - 22, by + h - 18); drawText("▼", bx + w - 22, by + h - 18, 11, SELTXT);
  }
}
function drawIntro() {
  const I = G.intro;
  if (!I || !INTRO_STEPS) return;
  const st = INTRO_STEPS[I.step];
  if (st.scene === "drive") drawIntroDrive(I, false);
  else if (st.scene === "idea") drawIntroDrive(I, true);
  else if (st.scene === "why") drawIntroWhy(I);
  else if (st.scene === "seeds") drawIntroSeeds(I, false);
  else if (st.scene === "sprouts") drawIntroSeeds(I, true);
  else if (st.scene === "scatter") drawIntroScatter(I);
  else if (st.scene === "map") drawIntroMap(I.t);
  if (st.cardText && st.card === "last" && I.line === st.lines.length - 1) drawIntroCard(st.cardText);
  if (st.cardText && st.card === "timed" && I.t < 2.2) drawIntroCard(st.cardText);
  drawIntroDialogue();
  ctx.globalAlpha = 0.75;
  // the last step has nothing after it, so B there leaves the cutscene
  const skipLabel = I.step >= INTRO_STEPS.length - 1 ? TEXT.intro.skipLast : TEXT.intro.skip;
  // the skip label sits opposite the dialogue box, so it never sits on it
  if (st.boxTop) drawText(skipLabel, stageView().x1 - 8, 312, 10, "#f2ead8", "right");
  else drawText(skipLabel, stageView().x1 - 8, 8, 10, "#f2ead8", "right");
  ctx.globalAlpha = 1;
}

// ---------------- overlays: pause / register / controls ----------------
function drawPause() {
  ctx.fillStyle = "rgba(8,14,6,0.6)"; ctx.fillRect(0, 0, VW, VH);
  const [bx, by, bw, bh] = clampBox((VW - 180) / 2, (VH - 236) / 2, 180, 236);
  drawBox(bx, by, bw, bh, true); // D-048 R27: sprig + seasonal rule under the heading
  drawText(TEXT.pause.heading, VW / 2, by + 10, 14, ACCENT, "center");
  ctx.fillStyle = boxSeason().rule; ctx.fillRect(bx + 18, by + 28, bw - 36, 2);
  const opts = [TEXT.pause.resume, TEXT.pause.bag, TEXT.pause.map, TEXT.pause.register, TEXT.pause.journal, TEXT.pause.controls, TEXT.pause.saveQuit];
  opts.forEach((o, i) => {
    const y = by + 40 + i * 26;
    if (i === G.pauseSel) drawText(">", bx + 18, y, 12, SELTXT);
    drawText(o, bx + 32, y, 12, INK);
  });
}
// ---------------- the bag (D-029) ----------------
// Items used outside battle, from the pause menu: the healing foods
// heal Alvin with the same effects as in a trial (the battle text is
// reused for the result line). Battle-only items and tools stay in
// the list with their description and a note saying why they cannot
// be used here — nothing is consumed unless it actually heals.
function bagRows() {
  const rows = Object.keys(TEXT.items).filter(k => (G.bag[k] || 0) > 0);
  // D-053: feed Alvin a loose berry (+1 HP each) — an action row, not
  // an item. Only outside a run: in a run Alvin isn't the fighter
  // and the run carries no loose berries.
  if (!G.run) rows.push("feed");
  return rows;
}
const BAG_HEAL = { blueberries: 10, basket: 30, pie: "full", honey: "half" };
const BAG_BATTLE_ONLY = { shears: 1, compost: 1 };
function useBagItem(key) {
  if (key === "feed") { // D-053: one loose berry, +1 HP. Repeated
    // presses feed one at a time (the bag UI has only Z/X, so a
    // feed-1/feed-5 choice would need a second key; one berry per
    // press fits the existing rows + Z). Full HP and 0 berries both
    // refuse without consuming.
    if (G.hp >= alvinMaxHp()) { G.bagMsg = TEXT.bag.full; return; }
    if (G.berries <= 0) { G.bagMsg = TEXT.bag.noBerries; return; }
    G.berries--; G.hp = Math.min(alvinMaxHp(), G.hp + 1);
    G.bagMsg = TEXT.bag.fed;
    return;
  }
  if (!BAG_HEAL[key]) {
    G.bagMsg = BAG_BATTLE_ONLY[key] ? TEXT.bag.battleOnly : TEXT.bag.notUsable;
    return;
  }
  if (G.hp >= alvinMaxHp()) { G.bagMsg = TEXT.bag.full; return; }
  G.bag[key]--;
  if (key === "blueberries") { G.hp = Math.min(alvinMaxHp(), G.hp + 10); G.bagMsg = TEXT.battle.eatBlueberries; }
  else if (key === "basket") { G.hp = Math.min(alvinMaxHp(), G.hp + 30); G.bagMsg = TEXT.battle.eatBasket; }
  else if (key === "pie") { G.hp = alvinMaxHp(); G.bagMsg = TEXT.battle.pieUsed; }
  else if (key === "honey") { const h = Math.round(alvinMaxHp() / 2); G.hp = Math.min(alvinMaxHp(), G.hp + h); G.bagMsg = fmt(TEXT.battle.eatHoney, { n: h }); }
}
// D-055: the bag box sizes to its contents. The old layout anchored
// the message line at by + bh - 42 in a fixed 300-tall box while the
// description sat in flow below the rows (by + 58 + rows*16 + 8),
// so with 9+ rows the two collided. Now everything stacks in flow
// with reserved slots — rows, description (2 lines), the note slot
// (2 lines, kept even when the selected row shows no note, so the
// message and hint never jump as the cursor moves), the message slot
// (2 lines, kept even with no message), the hint — and the box
// height follows: 164 + rows*16 (372 at the 13-row maximum).
// D-056: on a short screen where that box would not fit
// (164 + rows*16 > VH - 12, e.g. a 13-row bag in landscape at
// VH~316), the row list SCROLLS instead of falling back to the old
// fixed box. The box goes full-height (VH - 12) and shows as many
// rows as fit in the space left after the fixed header (58) and the
// fixed below-list block (106: gap + description + note slot +
// message slot + hint) — 8 of 13 rows at VH 316. The window
// follows the cursor (G.bagTop, kept here so it also repairs
// programmatic cursor moves); the cursor itself still wraps at the
// ends exactly as before, and wrapping snaps the window to the top
// or bottom. Portrait is untouched: the content-sized box, no
// scrolling, bagTop forced to 0.
function bagLayout() {
  const rows = bagRows();
  const bhNew = 164 + rows.length * 16;
  const scroll = bhNew > VH - 12;
  const bh = scroll ? VH - 12 : bhNew;
  const [bx, by, bw] = clampBox((VW - 360) / 2, (VH - bh) / 2, 360, bh);
  const vis = scroll ? Math.max(1, Math.floor((bh - 164) / 16)) : rows.length;
  if (typeof G.bagTop !== "number" || isNaN(G.bagTop)) G.bagTop = 0; // old saves predate D-056
  if (scroll) {
    if (G.bagSel < G.bagTop) G.bagTop = G.bagSel;
    if (G.bagSel >= G.bagTop + vis) G.bagTop = G.bagSel - vis + 1;
    if (G.bagTop > Math.max(0, rows.length - vis)) G.bagTop = Math.max(0, rows.length - vis);
    if (G.bagTop < 0) G.bagTop = 0;
  } else G.bagTop = 0;
  const descY = by + 58 + vis * 16 + 8;
  return { rows, scroll, vis, top: G.bagTop, bx, by, bw, bh,
    descY, noteY: descY + 26,
    msgY: descY + 56,
    hintY: descY + 82 };
}
function drawBag() {
  ctx.fillStyle = "rgba(8,14,6,0.6)"; ctx.fillRect(0, 0, VW, VH);
  const L = bagLayout();
  const { bx, by, bw, bh } = L;
  drawBox(bx, by, bw, bh);
  drawText(TEXT.bag.heading, VW / 2, by + 10, 14, ACCENT, "center");
  drawText("Alvin " + Math.max(0, G.hp) + " / " + alvinMaxHp() + " HP", VW / 2, by + 30, 11, DIMTXT, "center");
  ctx.fillStyle = boxSeason().rule; ctx.fillRect(bx + 18, by + 44, bw - 36, 2);
  const rows = L.rows;
  if (!rows.length) {
    drawText(TEXT.bag.empty, VW / 2, by + 70, 11, INK, "center");
  } else {
    if (G.bagSel >= rows.length) G.bagSel = rows.length - 1;
    // D-056: in scroll mode only the window [top, top+vis) is drawn;
    // in the content-sized mode the window is the whole list.
    const start = L.scroll ? L.top : 0;
    const end = L.scroll ? Math.min(rows.length, L.top + L.vis) : rows.length;
    for (let i = start; i < end; i++) {
      const k = rows[i];
      const y = by + 58 + (i - start) * 16;
      if (k === "feed") { // D-053: the feed row shows the loose-berry count
        const im = IMG.items.blueberries;
        if (im && imgReady(im)) ctx.drawImage(im, bx + 18, y - 9, 12, 12);
        if (i === G.bagSel) drawText(">", bx + 34, y, 12, SELTXT);
        drawText(TEXT.bag.feedName + " x" + G.berries, bx + 48, y, 11, INK);
        continue;
      }
      const def = TEXT.items[k];
      const im = IMG.items[k];
      if (im && imgReady(im)) ctx.drawImage(im, bx + 18, y - 9, 12, 12);
      if (i === G.bagSel) drawText(">", bx + 34, y, 12, SELTXT);
      drawText(def.name + " x" + G.bag[k], bx + 48, y, 11, INK);
    }
    // D-056: scroll indicator — small gold triangles at the right
    // edge of the list area (the register's sparkle gold), shown
    // only in scroll mode and only in the direction with more rows.
    if (L.scroll) {
      ctx.fillStyle = "#c98a2a";
      const tx = bx + bw - 16;
      if (L.top > 0) { // more above
        ctx.beginPath(); ctx.moveTo(tx, by + 58 + 2); ctx.lineTo(tx + 8, by + 58 + 2); ctx.lineTo(tx + 4, by + 58 - 4); ctx.closePath(); ctx.fill();
      }
      if (L.top + L.vis < rows.length) { // more below
        const dy = by + 58 + L.vis * 16;
        ctx.beginPath(); ctx.moveTo(tx, dy - 8); ctx.lineTo(tx + 8, dy - 8); ctx.lineTo(tx + 4, dy - 2); ctx.closePath(); ctx.fill();
      }
    }
    const selKey = rows[G.bagSel];
    if (selKey) {
      wrapText(selKey === "feed" ? TEXT.bag.feedDesc : TEXT.items[selKey].desc, clamp(Math.floor((bw - 32) / 6.02), 20, 62)).slice(0, 2).forEach((ln, i) => drawText(ln, bx + 18, L.descY + i * 12, 10, DIMTXT));
      if (selKey !== "feed" && !BAG_HEAL[selKey]) {
        const note = BAG_BATTLE_ONLY[selKey] ? TEXT.bag.battleOnly : TEXT.bag.notUsable;
        // D-048 R47: the note used to be drawn unwrapped and clipped
        // at the box's right edge at phone width — wrap it like the
        // description above it
        wrapText(note, clamp(Math.floor((bw - 32) / 6.02), 20, 62)).slice(0, 2).forEach((ln, i) => drawText(ln, bx + 18, L.noteY + i * 12, 10, SELTXT));
      }
    }
  }
  if (G.bagMsg) {
    wrapText(G.bagMsg, clamp(Math.floor((bw - 32) / 6.02), 20, 62)).slice(0, 2).forEach((ln, i) => drawText(ln, VW / 2, L.msgY + i * 12, 11, ACCENT, "center"));
  }
  drawText(TEXT.bag.hint, VW / 2, L.hintY, 10, DIMTXT, "center");
}
// Seasonal register status colours (Pass 18): summer keeps the exact
// greens/greys; the awaiting grey never goes lighter — winter darkens
// it to hold the contrast on the pale winter paper.
const SEASON_REGISTER = {
  summer: { rescued: "#3e8e3e", awaiting: "#7a7a7a" },
  spring: { rescued: "#2f9e3e", awaiting: "#6a6a6a" },
  fall: { rescued: "#7a8a2e", awaiting: "#6a6a6a" },
  winter: { rescued: "#2f7a5a", awaiting: "#666666" },
};
function registerSeason() { return SEASON_REGISTER[seasonKey()] || SEASON_REGISTER.summer; }
function drawRegister() {
  ctx.fillStyle = "rgba(8,14,6,0.6)"; ctx.fillRect(0, 0, VW, VH);
  const [bx, by, bw, bh] = clampBox((VW - 376) / 2, (VH - 276) / 2, 376, 276);
  drawBox(bx, by, bw, bh);
  drawText(TEXT.register.heading, VW / 2, by + 10, 14, ACCENT, "center");
  drawText(rescuedCount() + " " + TEXT.register.count, VW / 2, by + 30, 11, DIMTXT, "center");
  // seasonal header rule: the season's rule colour divides the heading
  // from the rows
  ctx.fillStyle = boxSeason().rule; ctx.fillRect(bx + 18, by + 40, bw - 36, 2);
  TEXT.plants.forEach((p, i) => {
    const y = by + 44 + i * 14;
    const got = !!G.rescues[p.name];
    if (got) { // D-048 R49: a gold sparkle before a rescued name
      const sx = bx + 10, sy = y + 5;
      ctx.fillStyle = "#c98a2a";
      ctx.beginPath();
      ctx.moveTo(sx, sy - 4); ctx.lineTo(sx + 1.2, sy - 1.2); ctx.lineTo(sx + 4, sy); ctx.lineTo(sx + 1.2, sy + 1.2);
      ctx.lineTo(sx, sy + 4); ctx.lineTo(sx - 1.2, sy + 1.2); ctx.lineTo(sx - 4, sy); ctx.lineTo(sx - 1.2, sy - 1.2);
      ctx.closePath(); ctx.fill();
    }
    drawText(p.name, bx + 18, y, 11, got ? ACCENT : INK);
    // the variety column pulls left when the box narrows (D-007):
    // at the phone width the 25-char status started inside the
    // variety column on every row — the audit's pixel read of a
    // 5-8px gap was wrong; the arithmetic (variety ends bx+190,
    // status starts bx+134 at bw=300) and the fresh screenshot
    // both show the overlap
    const varX = bw < 340 ? bx + 84 : bx + 118;
    drawText("'" + p.variety + "'", varX, y, 11, DIMTXT);
    drawText(got ? TEXT.register.rescued : TEXT.register.awaiting, bx + bw - 16, y, 10, got ? registerSeason().rescued : registerSeason().awaiting, "right");
  });
  drawText(fmt(TEXT.register.wild, { n: wildFoundCount() }), VW / 2, by + 218, 11, INK, "center");
  drawText(fmt(TEXT.register.total, { n: totalGather() }), VW / 2, by + 232, 11, ACCENT, "center");
  if (totalGather() >= 96) drawText(TEXT.register.full, VW / 2, by + 246, 10, registerSeason().rescued, "center");
  drawText(TEXT.register.hint, VW / 2, by + 260, 10, DIMTXT, "center");
}
// ---------------- the field journal (D-046) ----------------
// One screen, four sections, left/right to switch. Every entry is
// two lines — name, then its note once found ("not yet found" until
// then; the note is the reward for finding it). D-054: the old
// one-line layout ("name — note") clipped on a phone — the longest
// rows measured 324 units against a 260-unit budget, and trimming
// the notes was ruled out, so the layout changed instead. Two lines
// fix it by measurement: the longest name anywhere is 114 units
// (against a 260-unit name budget, leaf tick included) and the
// longest note is 258 units (against a 268-unit note budget — the
// note line gets the full box width, no tick reserve). The box
// height follows the row count. On a short screen (landscape) where
// two-line rows would not fit, the layout falls back to the old
// one-line rows exactly as before — no viewport gets worse than
// today; the wider landscape box (376) fits even the longest
// one-line row (324 units). Everything derives from live state:
// rescues for the Twelve, greetings for animals, visits for places,
// the novel finds for the book's plants.
function journalLayout(sec) {
  const rows = journalRows(sec);
  // two-line rows need 58 (header) + 24 per entry + 24 (footer);
  // the fallback is the D-046 one-line layout, 250 tall, pitch 13.
  const twoLine = (58 + rows.length * 24 + 24) <= VH - 12;
  const bh = twoLine ? 58 + rows.length * 24 + 24 : 250;
  const [bx, by, bw] = clampBox((VW - 376) / 2, (VH - bh) / 2, 376, bh);
  return { rows, twoLine, bx, by, bw, bh, pitch: twoLine ? 24 : 13, noteDy: twoLine ? 12 : 0 };
}
function journalRows(sec) {
  if (sec === 0) {
    const rows = TEXT.plants.map(p => ({ name: p.name, note: TEXT.journal.plants[p.name], found: !!G.rescues[p.name] }));
    rows.push({ name: "Wild Blueberries", note: fmt(TEXT.journal.wildLine, { n: wildFoundCount() }), found: true });
    return rows;
  }
  if (sec === 1) {
    // D-052: each kind's row carries its greeting count, "x out of y"
    // (e.g. "Cow 3/7") — the totals come from the live animal roster
    // via animalCounts(). A kind counts as found once any one of it
    // is greeted, as before; 0/7 shows "not yet found".
    const { total, greeted } = animalCounts();
    return ANIMAL_TYPES.map(k => ({ name: TEXT.animals[k].name + " " + (greeted[k] || 0) + "/" + (total[k] || 0), note: TEXT.journal.animals[k], found: !!(greeted[k] || 0) }));
  }
  if (sec === 2) {
    const rows = [{ name: "Home", note: TEXT.journal.places.house, found: true }];
    for (const s of G.stands) rows.push({ name: s.name, note: TEXT.journal.places.stand, found: !!s.visited });
    rows.push({ name: "The Barn", note: TEXT.journal.places.barn, found: !!G.arrived });
    rows.push({ name: TEXT.journal.placeNames.stag, note: TEXT.journal.places.stag, found: !!G.bosses.stag });
    rows.push({ name: TEXT.journal.placeNames.barber, note: TEXT.journal.places.barber, found: !!G.bosses.barber });
    return rows;
  }
  const kinds = novelKindsFound();
  return NOVEL_KINDS.map(k => ({ name: TEXT.journal.novel[k].name, note: TEXT.journal.novel[k].note, found: !!kinds[k] }));
}
function drawJournal() {
  ctx.fillStyle = "rgba(8,14,6,0.6)"; ctx.fillRect(0, 0, VW, VH);
  const L = journalLayout(G.journalSec);
  const { bx, by, bw, bh } = L;
  drawBox(bx, by, bw, bh);
  drawText(TEXT.journal.heading, VW / 2, by + 10, 14, ACCENT, "center");
  const secs = TEXT.journal.sections;
  const tabW = (bw - 36) / secs.length;
  secs.forEach((s, i) => {
    const x = bx + 18 + i * tabW;
    drawText(s, x + tabW / 2, by + 32, 10, i === G.journalSec ? SELTXT : DIMTXT, "center");
    if (i === G.journalSec) { ctx.fillStyle = boxSeason().rule; ctx.fillRect(x + 4, by + 44, tabW - 8, 2); }
  });
  ctx.fillStyle = boxSeason().rule; ctx.fillRect(bx + 18, by + 48, bw - 36, 2);
  const rows = L.rows;
  rows.forEach((r, i) => {
    const y = by + 58 + i * L.pitch;
    const col = r.found ? INK : DIMTXT;
    if (L.twoLine) { // D-054: name over its note — nothing can clip
      drawText(r.name, bx + 18, y, 10, col);
      drawText(r.found ? r.note : TEXT.journal.notYet, bx + 18, y + L.noteDy, 10, col);
    } else { // short-screen fallback: the old one-line layout
      drawText(r.name + " — " + (r.found ? r.note : TEXT.journal.notYet), bx + 18, y, 10, col);
    }
    if (r.found) { // D-048 R46: a small leaf tick at the right edge of a found row
      const lx = bx + bw - 26, ly = y + 5;
      ctx.fillStyle = "#3e8e3e";
      ctx.beginPath(); ctx.ellipse(lx, ly, 4, 2.5, -0.5, 0, 7); ctx.fill();
      ctx.strokeStyle = "#2f6e2f"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(lx - 3, ly + 1); ctx.lineTo(lx + 4, ly - 1); ctx.stroke();
    }
  });
  drawText(TEXT.journal.hint, VW / 2, by + bh - 16, 10, DIMTXT, "center");
}
function drawControlsOverlay() {
  ctx.fillStyle = "rgba(8,14,6,0.6)"; ctx.fillRect(0, 0, VW, VH);
  const [bx, by, bw, bh] = clampBox((VW - 360) / 2, (VH - 272) / 2, 360, 272);
  drawBox(bx, by, bw, bh);
  drawControlsBody(bx, by, bw);
}
function handleControlsInput(exitFn) {
  if (Input.up() || Input.down()) G.ctrlSel = G.ctrlSel === 0 ? 1 : 0;
  if (G.ctrlSel === 0 && (Input.left() || Input.right() || Input.confirm())) Music.setOn(!Music.on);
  else if (G.ctrlSel === 1 && Input.confirm()) { exitFn(); return; }
  if (Input.back()) exitFn();
}

// ---------------- title / select updates ----------------
// D-050: the title menu is one list — New Game, Continue (only
// when the active slot holds a save), Save Slot (cycles 1→2→3),
// Controls. The slots themselves are drawn by drawTitle.
function titleItems() {
  const items = [TEXT.title.newGame];
  if (G.hasSave) items.push(TEXT.title.continueGame);
  items.push(fmt(TEXT.title.saveSlot, { n: G.slot }));
  items.push(TEXT.title.controls);
  return items;
}
// D-050: New Game into an occupied slot confirms first — the slot's
// own summary is in the prompt, so the player knows what they
// would erase. An empty slot goes straight to the intro.
function newGameConfirm() {
  if (!slotHas(G.slot)) { startIntro(); return; }
  const s = slotSummary(G.slot);
  const prompt = s ? fmt(TEXT.title.overwriteQ, { n: G.slot, day: s.day, plants: s.plants, berries: s.berries })
                   : fmt(TEXT.title.overwriteQPlain, { n: G.slot });
  startChoice(prompt, [TEXT.title.overwriteYes, TEXT.title.overwriteNo], idx => { if (idx === 0) startIntro(); });
}
function updateTitle(dt) {
  for (const w of G.wanderers) {
    if (w.wait > 0) { w.wait -= dt; continue; }
    const dx = w.tx - w.x, dy = w.ty - w.y, d = Math.hypot(dx, dy);
    if (d < 3) {
      w.tx = 30 + Math.random() * 410; w.ty = 150 + Math.random() * 72;
      w.wait = Math.random() * 1.6;
    } else {
      w.x += dx / d * 26 * dt; w.y += dy / d * 26 * dt;
      w.dist = (w.dist || 0) + 26 * dt;
      if (Math.abs(dx) > Math.abs(dy)) { w.dir = dx < 0 ? "left" : "right"; w.face = dx < 0 ? -1 : 1; }
      else w.dir = dy < 0 ? "up" : "down";
    }
  }
  // D-050: a Yes/No on the title (the slot-overwrite confirm) is
  // handled before the menu, by the same handler as in the field.
  if (G.choice) { updateChoiceInput(); return; }
  const items = titleItems();
  if (Input.up()) G.titleSel = (G.titleSel + items.length - 1) % items.length;
  if (Input.down()) G.titleSel = (G.titleSel + 1) % items.length;
  if (Input.confirm()) {
    // Index-based, not string-based: the Save Slot label carries the
    // slot number, so its text changes as it cycles.
    const n = items.length, i = G.titleSel;
    if (i === 0) { newGameConfirm(); }
    else if (i === n - 1) { G.controlsFrom = "title"; G.ctrlSel = 0; G.mode = "controls"; }
    else if (i === n - 2) { setSlot(G.slot % 3 + 1); }
    else if (G.worldReady && loadGame()) { G.mode = "play"; toast(TEXT.world.welcomeBack, 3000); }
  }
}
function updateSelect(dt) {
  const list = selectList();
  const n = list.length;
  if (G.selIdx >= n) G.selIdx = n - 1;
  if (Input.left()) G.selIdx = (G.selIdx + n - 1) % n;
  if (Input.right()) G.selIdx = (G.selIdx + 1) % n;
  if (Input.down() && G.selIdx < 4 && G.selIdx + 4 < n) G.selIdx = Math.min(n - 1, G.selIdx + 4); // two-row grid
  if (Input.up() && G.selIdx >= 4) G.selIdx -= 4;
  if (Input.back()) {
    if ((G.selectMode || "journey") === "run") { G.selectMode = "journey"; G.selIdx = 0; return; }
    G.mode = "title"; return;
  }
  if (Input.confirm() && G.worldReady) {
    const e = list[G.selIdx];
    if (e.type === "lead") newGame(e.key);
    else if (e.type === "animal") startRun(e.key);
    else { G.selectMode = e.key === "run" ? "run" : "journey"; G.selIdx = 0; }
  }
}

// ---------------- main loop ----------------
const bookEl = document.getElementById("booklinks");
let linksShown = null;
function setLinks(show) {
  if (show === linksShown) return;
  linksShown = show;
  bookEl.classList.toggle("hidden", !show);
}
function update(dt) {
  Input.pollPad();
  G.time += dt * 1000;
  Music.soft = G.mode !== "title";
  Music.setTheme(G.battle ? "fortress" : "terra"); // D-047: battles get the fortress
  if (G.mode === "title") updateTitle(dt);
  else if (G.mode === "intro") updateIntro(dt);
  else if (G.mode === "select") updateSelect(dt);
  else if (G.mode === "controls") {
    handleControlsInput(() => { G.mode = "title"; });
  } else if (G.mode === "play") {
    if (G.controlsOpen) {
      handleControlsInput(() => { G.controlsOpen = false; G.paused = true; });
    } else if (G.registerOpen) {
      if (Input.back() || Input.registerKey()) G.registerOpen = false;
    } else if (G.journalOpen) {
      const secs = TEXT.journal.sections.length;
      if (Input.left()) G.journalSec = (G.journalSec + secs - 1) % secs;
      if (Input.right()) G.journalSec = (G.journalSec + 1) % secs;
      if (Input.back() || Input.pauseKey()) { G.journalOpen = false; G.paused = true; G.pauseSel = 4; }
    } else if (G.mapOpen) {
      if (Input.back() || Input.pauseKey()) { G.mapOpen = false; G.paused = true; }
    } else if (G.bagOpen) {
      const rows = bagRows();
      const n = Math.max(1, rows.length);
      if (Input.up()) G.bagSel = (G.bagSel + n - 1) % n;
      if (Input.down()) G.bagSel = (G.bagSel + 1) % n;
      if (Input.confirm() && rows.length) useBagItem(rows[G.bagSel]);
      if (Input.back() || Input.pauseKey()) { G.bagOpen = false; G.paused = true; G.pauseSel = 1; }
    } else if (G.paused) {
      const opts = 7;
      if (Input.up()) G.pauseSel = (G.pauseSel + opts - 1) % opts;
      if (Input.down()) G.pauseSel = (G.pauseSel + 1) % opts;
      if (Input.confirm()) {
        if (G.pauseSel === 0) G.paused = false;
        else if (G.pauseSel === 1) { G.paused = false; G.bagOpen = true; G.bagSel = 0; G.bagTop = 0; G.bagMsg = null; }
        else if (G.pauseSel === 2) { G.paused = false; G.mapOpen = true; }
        else if (G.pauseSel === 3) { G.paused = false; G.registerOpen = true; }
        else if (G.pauseSel === 4) { G.paused = false; G.journalOpen = true; G.journalSec = 0; }
        else if (G.pauseSel === 5) { G.paused = false; G.controlsOpen = true; G.ctrlSel = 0; }
        else if (G.pauseSel === 6) { saveGame(true); G.paused = false; G.mode = "title"; }
      }
      if (Input.pauseKey()) G.paused = false;
    } else {
      if (!G.dialogue && !G.choice && !G.battle && !G.shop) {
        if (Input.pauseKey()) { G.paused = true; G.pauseSel = 0; }
        else if (Input.registerKey()) G.registerOpen = true;
      }
      updatePlay(dt);
    }
  }
  setLinks(G.mode === "title" || (G.mode === "play" && G.paused));
  Input.endFrame();
}
// Title / select / controls / battle are authored on a 480x320
// stage; they draw through a uniform scale-to-fit transform,
// centered, with the letterbox showing the page-dark color.
// Title and select additionally ZOOM on small screens (see
// menuZoom) so the menu no longer sits tiny in a tall phone screen.
const STAGE = { s: 1, ox: 0, oy: 0 }; // current stage transform (CSS px)
function menuZoom() {
  const fit = Math.min(VW / 480, VH / 320);
  if (fit >= 1.2) return 1; // already large (desktop, landscape): no zoom
  let z = 1 + 1.45 * (1.2 - fit) / 1.2;   // taper: 1.5 at fit 0 -> 1.0 at fit 1.2
  z = Math.min(z, VW / (350 * fit));      // keep >= ~350 stage px visible across
  z = Math.min(z, VH / (330 * fit));      // keep the full stage height in view
  return clamp(z, 1, 1.5);
}
function stageTransform(zoomed, extra) {
  const fit = Math.min(VW / 480, VH / 320);
  const s = fit * (zoomed ? menuZoom() : 1) * (extra && extra.z ? extra.z : 1);
  // D-032: an optional pan recentres the visible window on a stage
  // x other than 240 (the default is exactly the old centring).
  const panX = extra && extra.panX !== undefined ? extra.panX : 240;
  const ox = VW / 2 - panX * s, oy = (VH - 320 * s) / 2;
  STAGE.s = s; STAGE.ox = ox; STAGE.oy = oy;
  ctx.setTransform(s * RES, 0, 0, s * RES, ox * RES, oy * RES);
}
// D-032: the cutscene camera zooms in 1.3x and pans to the action of
// each step, so the people read bigger on screen. The D-028 relative
// scale is untouched — the whole stage is magnified, people and
// backgrounds together. The map step is exempt: the whole valley is
// the content there, and zooming it would crop the valley.
function introCamera() {
  const I = G.intro;
  if (!I || !INTRO_STEPS) return { z: 1, panX: 240 };
  const st = INTRO_STEPS[I.step];
  if (!st || st.scene === "map") return { z: 1, panX: 240 };
  // D-032: most steps zoom 1.3x; the why step carries the widest
  // scene (people + the whole thought bubble), so it zooms 1.2x —
  // still clearly bigger than the old 1.0x, and the bubble fits.
  return { z: st.z || 1.3, panX: st.pan || 240 };
}
// The stage-space rect currently visible on screen (for backdrops
// that must fill the screen beyond the 480x320 stage when zoomed).
function stageView() {
  return {
    x0: -STAGE.ox / STAGE.s, y0: -STAGE.oy / STAGE.s,
    x1: (VW - STAGE.ox) / STAGE.s, y1: (VH - STAGE.oy) / STAGE.s,
  };
}
function resetTransform() { baseTransform(); }
function draw() {
  resetTransform();
  ctx.fillStyle = "#101410"; ctx.fillRect(0, 0, VW, VH); // page dark / letterbox
  if (G.mode === "title") { stageTransform(true); drawTitle(); resetTransform(); if (G.choice) drawChoice(); }
  else if (G.mode === "intro") { stageTransform(true, introCamera()); drawIntro(); resetTransform(); }
  else if (G.mode === "select") { stageTransform(true); drawSelect(); resetTransform(); }
  else if (G.mode === "controls") { stageTransform(false); drawControls(); resetTransform(); }
  else if (G.mode === "play") {
    if (G.battle && G.battleFx <= 0) { stageTransform(false); drawBattle(); resetTransform(); }
    else {
      if (G.worldReady) drawWorld();
      else { ctx.fillStyle = "#20391a"; ctx.fillRect(0, 0, VW, VH); drawText(TEXT.title.growing, VW / 2, VH / 2 - 8, 12, "#cdbf9f", "center"); }
      if (G.dialogue) drawDialogue();
      if (G.choice) drawChoice();
      if (G.shop) drawShop();
      if (G.paused) drawPause();
      if (G.bagOpen) drawBag();
      if (G.registerOpen) drawRegister();
      if (G.journalOpen) drawJournal();
      if (G.mapOpen) drawMap();
      if (G.controlsOpen) drawControlsOverlay();
      if (G.battle) drawBattleFlash();
    }
  }
}
Input.init();
let lastTs = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  update(dt);
  draw();
}
requestAnimationFrame(frame);

})();
