// probe-jitter-see — render Frank's + Alvin's side-row walk cells side by
// side with a shared baseline + centre line, so the frame-to-frame shift
// is visible. Saves tests/shots/jitter-frames.png.
const L = require('./lib');
const fs = require('fs');
(async () => {
  const { browser, page, errors } = await L.launch({ clearSave: true });
  await L.newGameViaUI(page, 0);
  const dataUrl = await L.ev(page, async () => {
    const c = document.createElement('canvas');
    const SCALE = 1;
    c.width = 3 * 256 * SCALE + 40;
    c.height = 2 * 256 * SCALE + 40;
    const g = c.getContext('2d');
    g.fillStyle = '#223322'; g.fillRect(0, 0, c.width, c.height);
    for (const [ri, key] of ['frank', 'alvin'].entries()) {
      const im = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('load failed: ' + key));
        img.src = 'assets/sprites/walk/' + key + '.png';
      });
      const cw = im.naturalWidth / 3, ch = im.naturalHeight / 4;
      const row = 2; // right-facing
      for (let col = 0; col < 3; col++) {
        const dx = 20 + col * 256 * SCALE, dy = 20 + ri * 256 * SCALE;
        // cell frame + centre line + baseline (feet = bottom of cell)
        g.strokeStyle = '#888'; g.strokeRect(dx, dy, 256 * SCALE, 256 * SCALE);
        g.strokeStyle = '#f55';
        g.beginPath(); g.moveTo(dx + 128 * SCALE, dy); g.lineTo(dx + 128 * SCALE, dy + 256 * SCALE); g.stroke();
        g.strokeStyle = '#5f5';
        g.beginPath(); g.moveTo(dx, dy + 255 * SCALE); g.lineTo(dx + 256 * SCALE, dy + 255 * SCALE); g.stroke();
        g.drawImage(im, col * cw, row * ch, cw, ch, dx, dy, 256 * SCALE, 256 * SCALE);
        g.fillStyle = '#fff'; g.font = '16px sans-serif';
        g.fillText(key + ' R col' + col, dx + 4, dy + 18);
      }
    }
    return c.toDataURL('image/png');
  });
  fs.writeFileSync('shots/jitter-frames.png', Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log('INFO wrote shots/jitter-frames.png errors=' + errors.length);
  await browser.close();
  process.exit(0);
})().catch(e => { console.log('FATAL ' + e.stack); process.exit(1); });
