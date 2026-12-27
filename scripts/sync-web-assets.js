const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const dest = path.join(root, 'android', 'app', 'src', 'main', 'assets');
const files = ['index.html', 'manifest.webmanifest', 'sw.js', 'icon.svg'];

fs.mkdirSync(dest, { recursive: true });
for (const name of files) {
  const src = path.join(root, name);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing web asset: ${src}`);
  }
  fs.copyFileSync(src, path.join(dest, name));
}
console.log(`Synced ${files.length} web assets to ${path.relative(root, dest)}`);
