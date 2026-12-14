// Checks the component catalog (components/catalog.json) against the
// folders on disk: every component folder, components/<category>/<name>/
// with a component.json, is listed under its own category; every name
// the catalog lists has that folder; no name stands in two categories;
// every name a manifest needs is in the catalog; and every manifest
// gives only the fields a manifest has: needs, scripts and styles (lists
// of names or paths) and credit (the line naming the work the component
// carries and its licence, shown at the foot of a book's page; a
// non-empty string when given).
// Usage: node catalogtest.mjs
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'components');
const catalog = JSON.parse(readFileSync(join(root, 'catalog.json'), 'utf8'));
const LISTS = ['needs', 'scripts', 'styles'];
const FIELDS = [...LISTS, 'credit'];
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
const credits = [];
for (const cat of readdirSync(root)) {
  const dir = join(root, cat);
  if (!statSync(dir).isDirectory()) continue;
  if (!catalog[cat]) fails.push(`folder ${cat}/ is not a category of the catalog`);
  for (const n of readdirSync(dir)) {
    const m = join(dir, n, 'component.json');
    if (!existsSync(m)) continue;
    folders++;
    if (listed[n] !== cat) fails.push(`${cat}/${n} is ${listed[n] ? 'listed under ' + listed[n] : 'not listed'} in the catalog`);
    const man = JSON.parse(readFileSync(m, 'utf8'));
    Object.keys(man).filter((k) => !FIELDS.includes(k)).forEach((k) => fails.push(`${n}'s manifest gives ${k}, which a manifest does not have`));
    LISTS.forEach((k) => { if (man[k] !== undefined && !(Array.isArray(man[k]) && man[k].every((x) => typeof x === 'string'))) fails.push(`${n}'s ${k} is not a list of strings`); });
    if (man.credit !== undefined) {
      if (typeof man.credit !== 'string' || !man.credit.trim()) fails.push(`${n}'s credit is not a line of words`);
      else credits.push(n);
    }
    for (const need of man.needs || []) if (!listed[need]) fails.push(`${n} needs ${need}, which the catalog does not list`);
  }
}
console.log(`catalog: ${Object.keys(listed).length} components in ${Object.keys(catalog).length} categories; ${folders} folders on disk; credits: ${credits.join(', ') || 'none'}`);
fails.forEach((f) => console.log('FAIL ' + f));
console.log(fails.length ? 'FAIL' : 'PASS');
process.exit(fails.length ? 1 : 0);
