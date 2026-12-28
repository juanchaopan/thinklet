// Records an item's narration the way production `task narrate` (tools/src/narration.ts) does.
// Uses a sibling staging directory so shifted/reused files NEVER clobber unread sources in-place!
// Usage: node narrate-item.mjs <content folder> <book | --example> <item> [--force]
import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  unlinkSync,
  copyFileSync,
} from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..', '..');
const require = createRequire(import.meta.url);
const YAML = require(
  require.resolve('yaml', {
    paths: [repoRoot, resolve(repoRoot, 'packages/engine'), resolve(repoRoot, 'tools'), process.cwd()],
  }),
);

const sandbox = { URL };
vm.runInNewContext(
  readFileSync(join(here, '..', 'engine', 'params.js'), 'utf8') + '\nthis.LessonParams = LessonParams;',
  sandbox,
);
const { LessonParams } = sandbox;

const VOICE = 'zh-CN-XiaoxiaoNeural';
const PACKAGE = 'edge-tts==7.3.1';

export function fileOf(path) {
  return String(path).replace(/[^A-Za-z0-9]+/g, '-') + '.mp3';
}

export function spokenLines(workflow, item) {
  const found = LessonParams.paths(workflow.params, item.params, 'speech');
  return Object.entries(found).map(([path, v]) => {
    const l = typeof v === 'string' ? { text: v } : v;
    return { path, text: l.text, say: l.say, file: fileOf(path) };
  });
}

const args = process.argv.slice(2);
const force = args.includes('--force');
const [root, book, name] = args.filter((a) => a !== '--force');

if (root && book && name) {
  const folder =
    book === '--example' ? join(root, '..', 'examples', name) : join(root, 'books', book, 'items', name);
  const item = YAML.parse(readFileSync(join(folder, 'item.yaml'), 'utf8'));
  const workflow = YAML.parse(readFileSync(join(root, 'workflows', item.workflow + '.yaml'), 'utf8'));
  const dir = join(folder, item.params.narration);
  mkdirSync(dir, { recursive: true });

  const manifestFile = join(dir, 'manifest.json');
  const old = !force && existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : {};
  const byHash = {};
  Object.entries(old).forEach(([f, m]) => {
    if (existsSync(join(dir, f)) && !byHash[m.hash]) byHash[m.hash] = f;
  });

  const manifest = {};
  const keep = new Set();
  const toReuse = [];
  const toRecord = [];

  for (const line of spokenLines(workflow, item)) {
    const spoken = line.say ?? line.text;
    const hash = createHash('sha256').update(`${VOICE}|${PACKAGE}|${spoken}`).digest('hex').slice(0, 16);
    manifest[line.file] = { path: line.path, text: line.text, hash };
    keep.add(line.file);
    if (!force && old[line.file]?.hash === hash && existsSync(join(dir, line.file))) continue;
    if (!force && byHash[hash]) {
      toReuse.push({ from: byHash[hash], to: line.file });
      continue;
    }
    toRecord.push({ ...line, spoken });
  }

  // Stage all reused copies and fresh recordings in a sibling temp dir BEFORE moving into place,
  // matching production tools/src/narration.ts so shifted targets can NEVER clobber unread sources.
  const needsStaging = toReuse.length > 0 || toRecord.length > 0;
  const stageDir = needsStaging ? mkdtempSync(join(dir, '.narrate-stage-')) : null;
  try {
    const staged = [];
    if (stageDir) {
      for (const mv of toReuse) {
        copyFileSync(join(dir, mv.from), join(stageDir, mv.to));
        staged.push(mv.to);
        console.log(`reused ${mv.from} as ${mv.to}`);
      }
      for (const line of toRecord) {
        execFileSync(
          'uvx',
          ['--python', '3.12', PACKAGE, '--voice', VOICE, '--text', line.spoken, '--write-media', join(stageDir, line.file)],
          { stdio: ['ignore', 'ignore', 'inherit'] },
        );
        staged.push(line.file);
        console.log(`recorded ${line.file}  ${line.text}`);
      }
      for (const file of staged) {
        copyFileSync(join(stageDir, file), join(dir, file));
      }
    }
    for (const f of readdirSync(dir)) {
      if (f.endsWith('.mp3') && !keep.has(f)) {
        unlinkSync(join(dir, f));
        console.log(`removed ${f}`);
      }
    }
    writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
  } finally {
    if (stageDir) rmSync(stageDir, { recursive: true, force: true });
  }
  console.log(`${Object.keys(manifest).length} lines in ${manifestFile}`);
}
