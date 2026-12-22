import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  componentCatalogSchema,
  componentManifestSchema,
  type ComponentManifest,
} from '@thinklet/contracts';
import { buildComponentIndex, type ComponentIndex } from '../src/component-index.ts';

// Writes the component index this package exports: every component of a
// components folder (its `catalog.json` and each component's
// `<category>/<name>/component.json`) with its category, the interfaces it
// implements and the components it needs. The build runs it before tsc, so
// the content checks of the api and the web engine know the components
// without reading the web app. A catalog or manifest that does not hold,
// or a component it cannot index, stops the build.
//   node scripts/write-component-index.ts <components folder> <output file>

/** Reads a JSON file, naming the file when it is missing or not JSON. */
function readJson(file: string): unknown {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    throw new Error(`${file} 读不出来`);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(`${file} 不是 JSON`);
  }
}

/** A component's manifest; throws when it is missing or does not hold. */
function readManifest(file: string): ComponentManifest {
  const manifest = componentManifestSchema.safeParse(readJson(file));
  if (!manifest.success) {
    throw new Error(`${file} 不符合清单的格式（needs、implements、scripts、styles、credit）`);
  }
  return manifest.data;
}

/** The index of the components under a folder; throws with every problem found. */
export function readComponentIndex(folder: string): ComponentIndex {
  const catalogFile = join(folder, 'catalog.json');
  const catalog = componentCatalogSchema.safeParse(readJson(catalogFile));
  if (!catalog.success) {
    throw new Error(`${catalogFile} 不对：每一类是组件名的列表，一个组件只属于一类`);
  }
  const manifests: Record<string, ComponentManifest> = {};
  const problems: string[] = [];
  for (const [category, names] of Object.entries(catalog.data)) {
    for (const name of names) {
      try {
        manifests[name] = readManifest(join(folder, category, name, 'component.json'));
      } catch (error) {
        problems.push((error as Error).message);
      }
    }
  }
  const built = buildComponentIndex(catalog.data, manifests);
  problems.push(...built.problems);
  if (problems.length > 0) throw new Error(problems.join('\n'));
  return built.index;
}

/** The TypeScript module that exports an index. */
export function componentIndexSource(index: ComponentIndex): string {
  return [
    "// Written by scripts/write-component-index.ts from the web app's component",
    '// catalog and manifests at build time; it is not edited by hand.',
    "import type { ComponentIndex } from '../component-index.js';",
    '',
    '/** Every lesson component of the web app, by its name. */',
    `export const COMPONENT_INDEX: ComponentIndex = ${JSON.stringify(index, null, 2)};`,
    '',
  ].join('\n');
}

/**
 * Writes the index of a components folder into a file, leaving the file
 * untouched when it already holds that index; returns whether it changed.
 */
export function writeComponentIndex(folder: string, output: string): boolean {
  const source = componentIndexSource(readComponentIndex(folder));
  let current: string | undefined;
  try {
    current = readFileSync(output, 'utf8');
  } catch {
    current = undefined;
  }
  if (current === source) return false;
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, source);
  return true;
}

/** Writes the index the arguments name; returns the exit code. */
export function main(args: readonly string[]): number {
  if (args.length !== 2) {
    console.error('Usage: write-component-index.ts <components folder> <output file>');
    return 1;
  }
  const [folder = '', output = ''] = args;
  try {
    writeComponentIndex(folder, output);
    return 0;
  } catch (error) {
    console.error((error as Error).message);
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2));
}
