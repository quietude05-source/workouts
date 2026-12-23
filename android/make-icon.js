// Renders the logo to the size Android's shaped icons need: node android/make-icon.js
// Android may crop the icon to the middle 61%, so the eagle is drawn smaller than on the web icon.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const svg = fs.readFileSync(path.join(__dirname, '..', 'icons', 'icon-maskable.svg'), 'utf8');
const res = path.join(__dirname, 'res');
const SCALE = 0.8;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const shoot = async (size, scale, out, radius) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" style="display:block;border-radius:${radius}" `)}</body>`);
    await page.evaluate((k) => {
      const root = document.querySelector('svg');
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('transform', `translate(256 256) scale(${k}) translate(-256 -256)`);
      // everything after the background rectangle is the eagle
      [...root.children].filter((el) => !/^(defs|rect)$/.test(el.tagName)).forEach((el) => g.appendChild(el));
      root.appendChild(g);
    }, scale);
    const file = path.join(res, out);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await page.screenshot({ path: file, omitBackground: true });
    console.log('wrote', out);
  };
  await shoot(432, SCALE, 'drawable-nodpi/ic_launcher_art.png', '0');
  await shoot(192, 1, 'mipmap-xxxhdpi/ic_launcher.png', '22%'); // Android 7, which has no shaped icons
  await shoot(480, 1.2, 'drawable-nodpi/logo.png', '12%'); // shown while the app loads, sized like Android's own start screen
  await browser.close();
})();
