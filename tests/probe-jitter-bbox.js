// probe-jitter-bbox — per-cell bounding boxes of the walk sheets:
// the feet (maxY) and head (minY) per frame. If the feet sit at
// different heights in different frames, the character hops each
// frame change; if the head height varies, the body bobs.
const L = require('./lib');
(async () => {
  const { browser, page, errors } = await L.launch({ clearSave: true });
  await L.newGameViaUI(page, 0);
  const boxes = await L.ev(page, async () => {
    const out = {};
    for (const key of ['frank', 'alvin', 'constance', 'zoey', 'lily', 'jeremiah', 'oma']) {
      const im = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('load failed: ' + key));
        img.src = 'assets/sprites/walk/' + key + '.png';
      });
      const c = document.createElement('canvas');
      c.width = im.naturalWidth; c.height = im.naturalHeight;
      const g = c.getContext('2d');
      g.drawImage(im, 0, 0);
      const data = g.getImageData(0, 0, c.width, c.height).data;
      const cw = im.naturalWidth / 3, ch = im.naturalHeight / 4;
      const rows = [];
      for (let row = 0; row < 4; row++) {
        const cols = [];
        for (let col = 0; col < 3; col++) {
          let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
          const x0 = Math.round(col * cw), y0 = Math.round(row * ch);
          const x1 = Math.round((col + 1) * cw), y1 = Math.round((row + 1) * ch);
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
            if (data[(y * c.width + x) * 4 + 3] > 8) {
              const lx = x - x0, ly = y - y0;
              if (lx < minX) minX = lx; if (lx > maxX) maxX = lx;
              if (ly < minY) minY = ly; if (ly > maxY) maxY = ly;
            }
          }
          cols.push({ col, minX, maxX, minY, maxY, w: maxX - minX + 1, h: maxY - minY + 1 });
        }
        rows.push({ row, cols });
      }
      out[key] = rows;
    }
    return out;
  });
  for (const key of Object.keys(boxes)) {
    console.log('INFO ' + key + ' per-cell bbox (within-cell px):');
    for (const r of boxes[key]) {
      const s = r.cols.map(c => 'c' + c.col + ': x[' + c.minX + '..' + c.maxX + '] y[' + c.minY + '..' + c.maxY + ']').join('  ');
      console.log('  row ' + r.row + ' ' + s);
    }
  }
  console.log('INFO errors=' + errors.length);
  await browser.close();
  process.exit(0);
})().catch(e => { console.log('FATAL ' + e.stack); process.exit(1); });
