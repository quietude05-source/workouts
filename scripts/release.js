// Stamps sw.js with a fingerprint of the app's files, so every change reaches installed copies
// and shows them the Update button. Run `npm run release` after changing the app.
// `--check` (part of `npm test`) fails if the stamp is out of date.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const swPath = path.join(root, 'sw.js');
const sw = fs.readFileSync(swPath, 'utf8');
const assets = [...sw.match(/const ASSETS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './');

const hash = crypto.createHash('sha256');
// the worker's own code counts too, apart from the stamp itself
hash.update(sw.replace(/const VERSION = '[^']*';/, ''));
for (const file of assets) hash.update(file).update(fs.readFileSync(path.join(root, file)));
const stamp = hash.digest('hex').slice(0, 10);
const current = sw.match(/const VERSION = '([^']*)';/)[1];

if (current === stamp) console.log(`sw.js is up to date (${stamp})`);
else if (process.argv.includes('--check')) {
  console.error('sw.js is out of date: run `npm run release` so installed copies get the Update button.');
  process.exit(1);
} else {
  fs.writeFileSync(swPath, sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${stamp}';`));
  console.log(`sw.js stamped ${stamp}`);
}
