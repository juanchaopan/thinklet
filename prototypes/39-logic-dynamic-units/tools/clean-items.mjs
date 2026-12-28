import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const YAML = require(
  require.resolve('yaml', {
    paths: [process.cwd(), resolve(process.cwd(), 'packages/engine'), resolve(process.cwd(), 'tools')],
  }),
);

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const itemsDir = join(ROOT, 'content', 'books', 'thinking-adventure-grade-6', 'items');
const files = readdirSync(itemsDir)
  .map((d) => join(itemsDir, d, 'item.yaml'))
  .filter((f) => existsSync(f));
files.push(join(ROOT, 'examples', 'angle-two-positions', 'item.yaml'));

let fixedBold = 0;
let fixedTextDollar = 0;
let fixedLatexText = 0;

function cleanSubtitleText(line) {
  let out = line;
  // Remove $...$ wrappers and convert common LaTeX tokens in subtitle text to clean plain math
  if (out.includes('$')) {
    out = out
      .replace(/\$/g, '')
      .replace(/\\times/g, '×')
      .replace(/\\div/g, '÷')
      .replace(/\\le\b/g, '≤')
      .replace(/\\ge\b/g, '≥')
      .replace(/\\neq\b/g, '≠')
      .replace(/\\to\b/g, '→')
      .replace(/\\angle\s*/g, '∠')
      .replace(/\^\\circ/g, '°')
      .replace(/\\text\{([^}]*)\}/g, '$1')
      .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)');
    fixedTextDollar++;
  }
  return out;
}

for (const f of files) {
  let raw = readFileSync(f, 'utf8');
  const orig = raw;
  raw = raw.replace(/\*\*([^*]+)\*\*/g, (_, inner) => {
    fixedBold++;
    return inner;
  });
  const lines = raw.split('\n');
  for (let i = 0; i < lines.length - 1; i++) {
    if (/^\s*text:\s/.test(lines[i]) && /^\s*say:\s/.test(lines[i + 1])) {
      const cleaned = cleanSubtitleText(lines[i]);
      if (cleaned !== lines[i]) lines[i] = cleaned;
    }
    // Also clean single-line inline `{ text: '...$...', say: '...' }` if any
    if (/text:\s*'[^']*\$/.test(lines[i]) && /say:/.test(lines[i])) {
      lines[i] = cleanSubtitleText(lines[i]);
      fixedLatexText++;
    }
  }
  raw = lines.join('\n');
  if (raw !== orig) {
    YAML.parse(raw);
    writeFileSync(f, raw, 'utf8');
    console.log('Cleaned:', basename(dirname(f)));
  }
}
console.log({ fixedBold, fixedTextDollar, fixedLatexText });
