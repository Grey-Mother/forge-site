// Fails the build when a link inside the site leads to a page or a heading that is not there.
import { existsSync, globSync, readFileSync } from 'node:fs';

const ids = (file) => new Set([...readFileSync(file, 'utf8').matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id));
const bad = [];
const base = process.env.BASE_PATH ?? '';
for (const file of globSync('dist/**/*.html')) {
  for (const [, href] of readFileSync(file, 'utf8').matchAll(/<a\s[^>]*href="([/#][^"]*)"/g)) {
    const [full, hash] = href.split('#');
    const path = full && full.replace(base, '');
    if (full && !`${full}/`.startsWith(`${base}/`)) bad.push(`${file}: ${href} is outside ${base}`);
    const target = path ? `dist${path}${path.endsWith('/') ? 'index.html' : ''}` : file;
    if (!existsSync(target) || (hash && !ids(target).has(decodeURIComponent(hash)))) bad.push(`${file}: ${href}`);
  }
}
if (bad.length) {
  console.error(`Broken links:\n${[...new Set(bad)].join('\n')}`);
  process.exit(1);
}
console.log('Every link inside the site leads somewhere.');
