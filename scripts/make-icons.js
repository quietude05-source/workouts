// Renders icons/icon.svg and icons/icon-maskable.svg to the PNG sizes the PWA manifest needs.
// Run scripts/build-logo.py first if the logo changed.
// Usage: node scripts/make-icons.js   (needs Playwright with Chromium installed)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const dir = path.join(__dirname, '..', 'icons');
const jobs = [
  ['icon.svg', 'icon-192.png', 192], ['icon.svg', 'icon-512.png', 512],
  ['icon.svg', 'apple-touch-icon.png', 180], ['icon-maskable.svg', 'icon-maskable-512.png', 512],
  ['icon.svg', 'favicon-16.png', 16], ['icon.svg', 'favicon-32.png', 32], ['icon.svg', 'favicon-48.png', 48]
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [src, out, size] of jobs) {
    const svg = fs.readFileSync(path.join(dir, src), 'utf8');
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`);
    await page.screenshot({ path: path.join(dir, out), omitBackground: true });
    console.log('wrote', out);
  }
  await browser.close();
  // favicon.ico: 16, 32 and 48 px PNG images packed into one ICO file
  const sizes = [16, 32, 48];
  const pngs = sizes.map((n) => fs.readFileSync(path.join(dir, `favicon-${n}.png`)));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  sizes.forEach((n, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(n, e); head.writeUInt8(n, e + 1); head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(pngs[i].length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += pngs[i].length;
  });
  fs.writeFileSync(path.join(dir, 'favicon.ico'), Buffer.concat([head, ...pngs]));
  console.log('wrote favicon.ico');
})();
