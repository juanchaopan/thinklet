import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  componentCatalogSchema,
  componentManifestSchema,
  componentManifestsIndexSchema,
  isFolderPath,
  type ComponentManifestEntry,
  type ComponentManifestsIndex,
} from '@thinklet/contracts';

// Publishes the lesson components (architecture: "组件"). They are plain
// scripts the component registry puts on the page, so they are not part of
// the Angular build: tsc compiles them with tsconfig.components.json, one
// .js file per source file, into the output folder, and this script puts
// each component's other files (its manifest, stylesheets, demo page and
// assets) beside them. A component that ships an outside library or font
// lists in its vendor.json the npm package and the files to take from it,
// the package's license among them; they are copied from the web app's
// dependencies into the component's published folder, so the library comes
// from a pinned package that the license check and Renovate see, and the
// site serves it itself. angular.json publishes the output folder at
// COMPONENTS_URL_PATH, where the registry looks for the catalog. Last, every
// script and stylesheet a manifest names must be in the output.
//   node scripts/build-components.ts

/** The web app's folder. */
export const WEB_ROOT = fileURLToPath(new URL('..', import.meta.url));
/** The components' sources, under the web app's folder. */
export const COMPONENTS_SOURCE = 'src/app/shared/lesson/components';
/** The published components, under the web app's folder. */
export const COMPONENTS_OUTPUT = 'dist/lesson-components';
/** Where the site serves the published components (the registry's COMPONENTS_FOLDER). */
export const COMPONENTS_URL_PATH = 'lesson/components';
/** A component's list of files to take from an npm package; it is not published. */
export const VENDOR_FILE = 'vendor.json';
/** The build-generated manifests index at the root of the published components folder. */
export const MANIFESTS_FILE = 'manifests.json';
/** Directory prefix holding the build-hashed immutable copy of published component files. */
export const VERSIONED_PREFIX = 'v/';

const BUILD_HASH_LENGTH = 12;
const DEMO_FILES = new Set(['demo.html', 'demo.js']);
const INDEX_FILES = new Set(['catalog.json', MANIFESTS_FILE]);

/** Folders that hold test output, never published. */
const SKIPPED_FOLDERS = new Set(['__screenshots__']);

/** Whether a path is a component's vendor.json. */
const isVendorFile = (path: string): boolean => path.split('/').at(-1) === VENDOR_FILE;

/** Whether a published output path belongs in the build-hashed version directory. */
function isVersionedComponentFile(path: string): boolean {
  if (path.startsWith(VERSIONED_PREFIX) || INDEX_FILES.has(path) || !path.includes('/')) {
    return false;
  }
  return !DEMO_FILES.has(path.split('/').at(-1) ?? '');
}

function compareCodePoints(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Every file under a folder, as paths relative to it with forward slashes. */
export function filesUnder(folder: string, prefix = ''): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = `${prefix}${entry.name}`;
    if (!entry.isDirectory()) return [path];
    if (SKIPPED_FOLDERS.has(entry.name)) return [];
    return filesUnder(join(folder, entry.name), `${path}/`);
  });
}

function copy(from: string, to: string): void {
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}

/** Copies every file of the sources that tsc does not compile and that is published; returns their paths. */
export function copyComponentFiles(source: string, output: string): string[] {
  const published = filesUnder(source).filter(
    (path) => !path.endsWith('.ts') && !isVendorFile(path),
  );
  for (const path of published) copy(join(source, path), join(output, path));
  return published;
}

/** A vendor.json: the package and, for each file taken from it, the path in the component's folder. */
interface VendorFiles {
  package: string;
  files: Record<string, string>;
}

function parseVendorFiles(file: string): VendorFiles {
  const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<VendorFiles>;
  const { package: name, files } = raw;
  const paths = typeof files === 'object' ? Object.entries(files) : [];
  const valid =
    typeof name === 'string' &&
    paths.length > 0 &&
    paths.every(([from, to]) => isFolderPath(from) && isFolderPath(to));
  if (!valid) {
    throw new Error(
      `${file}: "package" names an npm package and "files" maps paths inside it to paths inside the component's folder`,
    );
  }
  return { package: name, files: Object.fromEntries(paths) };
}

/**
 * Copies the files each component's vendor.json takes from an npm package
 * that the web app depends on (installed under `<webRoot>/node_modules`)
 * into the component's published folder; returns their published paths.
 */
export function copyVendorFiles(source: string, output: string, webRoot: string): string[] {
  const copied: string[] = [];
  for (const list of filesUnder(source).filter(isVendorFile)) {
    const folder = dirname(list);
    const vendor = parseVendorFiles(join(source, list));
    const packageFolder = join(webRoot, 'node_modules', vendor.package);
    for (const [from, to] of Object.entries(vendor.files)) {
      const file = join(packageFolder, from);
      if (!existsSync(file)) {
        throw new Error(`${join(source, list)}: ${vendor.package} has no ${from}`);
      }
      copy(file, join(output, folder, to));
      copied.push(`${folder}/${to}`);
    }
  }
  return copied;
}

/** Compiles the components with tsconfig.components.json into the output folder. */
export function compileComponents(webRoot: string, output: string): void {
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  execFileSync(
    process.execPath,
    [tsc, '-p', join(webRoot, 'tsconfig.components.json'), '--outDir', output],
    { stdio: 'inherit' },
  );
}

/** The scripts and stylesheets the published manifests name that are not published. */
export function missingFiles(output: string): string[] {
  const catalog = componentCatalogSchema.parse(
    JSON.parse(readFileSync(join(output, 'catalog.json'), 'utf8')),
  );
  return Object.entries(catalog).flatMap(([category, names]) =>
    names.flatMap((name) => {
      const folder = join(output, category, name);
      const manifest = componentManifestSchema.parse(
        JSON.parse(readFileSync(join(folder, 'component.json'), 'utf8')),
      );
      return [...manifest.scripts, ...manifest.styles]
        .filter((path) => !existsSync(join(folder, path)))
        .map((path) => `${category}/${name}/${path}`);
    }),
  );
}

/** Deterministic 12-character SHA-256 hex digest over sorted relative paths and file bytes. */
export function computeComponentsHash(output: string, files: readonly string[]): string {
  const hash = createHash('sha256');
  for (const path of [...files].sort(compareCodePoints)) {
    const bytes = readFileSync(join(output, path));
    hash.update(path);
    hash.update('\0');
    hash.update(String(bytes.length));
    hash.update('\0');
    hash.update(bytes);
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, BUILD_HASH_LENGTH);
}

/**
 * Copies published component files (excluding `demo.html` and `demo.js`) into
 * `v/<hash>/` and writes the validated `manifests.json` index at `output`'s
 * root, leaving unhashed paths and `catalog.json` intact for demos and
 * no-index fallback.
 */
export function publishVersionedComponents(output: string): ComponentManifestsIndex {
  const files = filesUnder(output).filter(isVersionedComponentFile).sort(compareCodePoints);
  const version = `${VERSIONED_PREFIX}${computeComponentsHash(output, files)}/`;
  for (const path of files) {
    copy(join(output, path), join(output, version, path));
  }
  const catalog = componentCatalogSchema.parse(
    JSON.parse(readFileSync(join(output, 'catalog.json'), 'utf8')),
  );
  const components: Record<string, ComponentManifestEntry> = {};
  for (const [category, names] of Object.entries(catalog)) {
    for (const name of names) {
      const manifest = componentManifestSchema.parse(
        JSON.parse(readFileSync(join(output, category, name, 'component.json'), 'utf8')),
      );
      components[name] = { category, ...manifest };
    }
  }
  const index = componentManifestsIndexSchema.parse({ version, components });
  writeFileSync(join(output, MANIFESTS_FILE), `${JSON.stringify(index, null, 2)}\n`);
  return index;
}

/** Publishes the components of a web app's folder into an output folder; returns the files written. */
export function buildComponents(
  webRoot: string = WEB_ROOT,
  output: string = join(webRoot, COMPONENTS_OUTPUT),
): string[] {
  const source = join(webRoot, COMPONENTS_SOURCE);
  rmSync(output, { recursive: true, force: true });
  compileComponents(webRoot, output);
  copyComponentFiles(source, output);
  copyVendorFiles(source, output, webRoot);
  const missing = missingFiles(output);
  if (missing.length > 0) {
    throw new Error(`Files the component manifests name were not published: ${missing.join(', ')}`);
  }
  publishVersionedComponents(output);
  return filesUnder(output);
}

/** Publishes the components; returns the exit code. */
export function main(): number {
  try {
    buildComponents();
    return 0;
  } catch (error) {
    console.error((error as Error).message);
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = main();
}
