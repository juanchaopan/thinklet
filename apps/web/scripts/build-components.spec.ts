import { componentManifestsIndexSchema } from '@thinklet/contracts';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  buildComponents,
  COMPONENTS_OUTPUT,
  COMPONENTS_SOURCE,
  COMPONENTS_URL_PATH,
  copyComponentFiles,
  copyVendorFiles,
  filesUnder,
  MANIFESTS_FILE,
  missingFiles,
  publishVersionedComponents,
  VERSIONED_PREFIX,
  WEB_ROOT,
} from './build-components.ts';

interface AssetEntry {
  glob: string;
  input: string;
  output?: string;
}

interface AngularJson {
  projects: Record<string, { architect: { build: { options: { assets: AssetEntry[] } } } }>;
}

/** Writes a file, making its folders. */
function put(file: string, content: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
}

describe('buildComponents', () => {
  let output: string;
  let published: string[];

  beforeAll(() => {
    output = mkdtempSync(join(tmpdir(), 'components-'));
    published = buildComponents(WEB_ROOT, output);
  }, 120_000);

  afterAll(() => {
    rmSync(output, { recursive: true, force: true });
  });

  it('compiles each source file to one script and publishes no TypeScript', () => {
    const sources = filesUnder(join(WEB_ROOT, COMPONENTS_SOURCE)).filter(
      (path) => path.endsWith('.ts') && !path.endsWith('.spec.ts') && !path.endsWith('.d.ts'),
    );
    expect(sources.length).toBeGreaterThan(0);
    for (const source of sources) expect(published).toContain(source.replace(/\.ts$/, '.js'));
    expect(published.filter((path) => path.endsWith('.ts'))).toEqual([]);
  });

  it('publishes the catalog, the manifests, the stylesheets and the assets, but no vendor list', () => {
    expect(published).toEqual(
      expect.arrayContaining([
        'catalog.json',
        'base/sound/component.json',
        'base/font-caveat/font-caveat.css',
        'music/piano/component.json',
        'music/piano/piano.json',
      ]),
    );
    expect(published.filter((path) => path.endsWith('vendor.json'))).toEqual([]);
  });

  it('copies the score library and the fonts with their licenses', () => {
    expect(published).toEqual(
      expect.arrayContaining([
        'base/abcjs/abcjs-basic-min.js',
        'base/abcjs/LICENSE.md',
        'base/font-caveat/files/caveat-latin-600-normal.woff2',
        'base/font-caveat/LICENSE',
        'base/font-cormorant-garamond/files/cormorant-garamond-latin-700-normal.woff2',
        'base/font-cormorant-garamond/LICENSE',
      ]),
    );
    expect(readFileSync(join(output, 'base/abcjs/LICENSE.md'), 'utf8')).toContain('MIT');
    expect(readFileSync(join(output, 'base/font-caveat/LICENSE'), 'utf8')).toContain(
      'SIL OPEN FONT LICENSE',
    );
  });

  it('writes manifests.json and copies published component files without demos into v/<hash>/', () => {
    const index = componentManifestsIndexSchema.parse(
      JSON.parse(readFileSync(join(output, MANIFESTS_FILE), 'utf8')),
    );
    expect(index.version).toMatch(new RegExp(`^${VERSIONED_PREFIX}[a-f0-9]{12}/$`));
    expect(index.components['piano']).toMatchObject({
      category: 'music',
      needs: expect.arrayContaining(['sound']),
      scripts: ['piano.js'],
    });
    expect(index.components['runtime']).toMatchObject({
      category: 'base',
      scripts: ['runtime.js'],
    });

    expect(published).toEqual(
      expect.arrayContaining([
        MANIFESTS_FILE,
        `${index.version}base/runtime/runtime.js`,
        `${index.version}base/abcjs/abcjs-basic-min.js`,
        `${index.version}base/font-caveat/files/caveat-latin-600-normal.woff2`,
        `${index.version}music/piano/piano.json`,
      ]),
    );
    const versionedFiles = published.filter((path) => path.startsWith(VERSIONED_PREFIX));
    expect(versionedFiles.filter((path) => /(?:^|\/)demo\.(?:html|js)$/.test(path))).toEqual([]);
    // Unhashed demos and catalog remain intact alongside the versioned output.
    expect(published).toEqual(
      expect.arrayContaining(['catalog.json', 'music/piano/demo.html', 'music/piano/demo.js']),
    );
  });

  it('leaves no script or stylesheet a manifest names unpublished', () => {
    expect(missingFiles(output)).toEqual([]);
  });

  it("publishes the piano's 21 samples, C2 to C7 three semitones apart, as MP3", () => {
    const samples = JSON.parse(
      readFileSync(join(output, 'music/piano/piano.json'), 'utf8'),
    ) as Record<string, string>;
    expect(Object.keys(samples).map(Number)).toEqual(
      Array.from({ length: 21 }, (_, index) => 36 + index * 3),
    );
    for (const sample of Object.values(samples)) {
      const bytes = Buffer.from(sample, 'base64');
      const id3 = bytes.subarray(0, 3).toString('latin1') === 'ID3';
      const frame = bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0;
      expect(id3 || frame).toBe(true);
    }
  });

  it('is what the site serves at the folder the registry reads', () => {
    const angularJson = JSON.parse(
      readFileSync(join(WEB_ROOT, 'angular.json'), 'utf8'),
    ) as AngularJson;
    expect(angularJson.projects['web']?.architect.build.options.assets).toContainEqual({
      glob: '**/*',
      input: COMPONENTS_OUTPUT,
      output: COMPONENTS_URL_PATH,
    });
    const registry = readFileSync(
      join(WEB_ROOT, 'src/app/shared/lesson/engine/registry.ts'),
      'utf8',
    );
    expect(registry).toContain(`export const COMPONENTS_FOLDER = '${COMPONENTS_URL_PATH}/';`);
  });
});

describe('copying', () => {
  let folder: string;
  let source: string;
  let output: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'components-copy-'));
    source = join(folder, 'source');
    output = join(folder, 'output');
  });

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it('copies every file but TypeScript, vendor lists and screenshot baselines', () => {
    put(join(source, 'base/beep/component.json'), {});
    put(join(source, 'base/beep/beep.ts'), '');
    put(join(source, 'base/beep/beep-api.d.ts'), '');
    put(join(source, 'base/beep/beep.spec.ts'), '');
    put(join(source, 'base/beep/beep.css'), '');
    put(join(source, 'base/beep/vendor.json'), {});
    put(join(source, 'base/beep/__screenshots__/beep.spec.ts/beep-linux.png'), '');
    expect(copyComponentFiles(source, output).sort()).toEqual([
      'base/beep/beep.css',
      'base/beep/component.json',
    ]);
    expect(existsSync(join(output, 'base/beep/beep.css'))).toBe(true);
  });

  it("copies a package's files into the component's folder", () => {
    put(join(source, 'base/score/vendor.json'), {
      package: 'abcjs',
      files: { 'LICENSE.md': 'licenses/LICENSE.md' },
    });
    expect(copyVendorFiles(source, output, WEB_ROOT)).toEqual(['base/score/licenses/LICENSE.md']);
    expect(readFileSync(join(output, 'base/score/licenses/LICENSE.md'), 'utf8')).toContain('MIT');
  });

  it.each([
    ['a target out of the folder', { package: 'abcjs', files: { 'LICENSE.md': '../LICENSE.md' } }],
    ['a source out of the package', { package: 'abcjs', files: { '../x/LICENSE': 'LICENSE' } }],
    ['no package', { files: { 'LICENSE.md': 'LICENSE.md' } }],
    ['no files', { package: 'abcjs', files: {} }],
  ])('rejects a vendor list with %s', (_kind, vendor) => {
    put(join(source, 'base/score/vendor.json'), vendor);
    expect(() => copyVendorFiles(source, output, WEB_ROOT)).toThrow(
      '"package" names an npm package',
    );
  });

  it('names a file the package does not have', () => {
    put(join(source, 'base/score/vendor.json'), {
      package: 'abcjs',
      files: { 'dist/missing.js': 'missing.js' },
    });
    expect(() => copyVendorFiles(source, output, WEB_ROOT)).toThrow('abcjs has no dist/missing.js');
  });

  it('lists the scripts and stylesheets a manifest names that are not published', () => {
    put(join(output, 'catalog.json'), { base: ['beep'] });
    put(join(output, 'base/beep/component.json'), {
      needs: [],
      implements: [],
      scripts: ['beep.js'],
      styles: ['beep.css'],
    });
    put(join(output, 'base/beep/beep.css'), '');
    expect(missingFiles(output)).toEqual(['base/beep/beep.js']);
  });

  it('produces a deterministic build hash that changes when a published file changes and ignores demos', () => {
    const seed = (target: string, scriptBody: string, demoBody: string) => {
      put(join(target, 'catalog.json'), { base: ['beep'] });
      put(join(target, 'base/beep/component.json'), {
        needs: [],
        implements: ['show'],
        scripts: ['beep.js'],
        styles: ['beep.css'],
      });
      put(join(target, 'base/beep/beep.js'), scriptBody);
      put(join(target, 'base/beep/beep.css'), '.beep {}');
      put(join(target, 'base/beep/demo.html'), demoBody);
      put(join(target, 'base/beep/demo.js'), demoBody);
    };

    const firstOut = join(folder, 'out-1');
    const secondOut = join(folder, 'out-2');
    const changedOut = join(folder, 'out-3');
    seed(firstOut, 'console.log(1);', '<p>demo 1</p>');
    seed(secondOut, 'console.log(1);', '<p>demo 2</p>');
    seed(changedOut, 'console.log(2);', '<p>demo 1</p>');

    const first = publishVersionedComponents(firstOut);
    const second = publishVersionedComponents(secondOut);
    const changed = publishVersionedComponents(changedOut);

    expect(first.version).toBe(second.version);
    expect(changed.version).not.toBe(first.version);
    expect(existsSync(join(firstOut, first.version, 'base/beep/beep.js'))).toBe(true);
    expect(existsSync(join(firstOut, first.version, 'base/beep/demo.html'))).toBe(false);
    expect(existsSync(join(firstOut, first.version, 'base/beep/demo.js'))).toBe(false);
  });
});
