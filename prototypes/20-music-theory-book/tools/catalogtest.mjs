// Checks the component catalog (components/catalog.json) against the
// folders on disk: every component folder, components/<category>/<name>/
// with a component.json, is listed under its own category; every name
// the catalog lists has that folder; no name stands in two categories;
// and every name a manifest needs is in the catalog.
// Usage: node catalogtest.mjs
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'components');
const catalog = JSON.parse(readFileSync(join(root, 'catalog.json'), 'utf8'));
const fails = [];
const listed = {};
for (const [cat, names] of Object.entries(catalog)) {
  for (const n of names) {
    if (listed[n]) fails.push(`${n} is listed under both ${listed[n]} and ${cat}`);
    listed[n] = cat;
    if (!existsSync(join(root, cat, n, 'component.json'))) fails.push(`${cat}/${n} is listed but has no folder with a component.json`);
  }
}
let folders = 0;
for (const cat of readdirSync(root)) {
  const dir = join(root, cat);
  if (!statSync(dir).isDirectory()) continue;
  if (!catalog[cat]) fails.push(`folder ${cat}/ is not a category of the catalog`);
  for (const n of readdirSync(dir)) {
    const m = join(dir, n, 'component.json');
    if (!existsSync(m)) continue;
    folders++;
    if (listed[n] !== cat) fails.push(`${cat}/${n} is ${listed[n] ? 'listed under ' + listed[n] : 'not listed'} in the catalog`);
    for (const need of JSON.parse(readFileSync(m, 'utf8')).needs || []) if (!listed[need]) fails.push(`${n} needs ${need}, which the catalog does not list`);
  }
}
console.log(`catalog: ${Object.keys(listed).length} components in ${Object.keys(catalog).length} categories; ${folders} folders on disk`);
fails.forEach((f) => console.log('FAIL ' + f));
console.log(fails.length ? 'FAIL' : 'PASS');
process.exit(fails.length ? 1 : 0);
