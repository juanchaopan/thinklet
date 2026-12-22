import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  componentIndexSource,
  main,
  readComponentIndex,
  writeComponentIndex,
} from './write-component-index.ts';

let folder: string;

/** Writes a file under the test's components folder. */
function put(path: string, content: unknown): void {
  const file = join(folder, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
}

const manifest = (implemented: string[], needs: string[] = []) => ({
  needs,
  implements: implemented,
  scripts: ['main.js'],
  styles: [],
});

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'component-index-'));
  put('catalog.json', { base: ['beep'], teach: ['picker'] });
  put('base/beep/component.json', manifest([]));
  put('teach/picker/component.json', manifest(['answer', 'show'], ['beep']));
});

afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('readComponentIndex', () => {
  it('lists every component with its category, interfaces and needs', () => {
    expect(readComponentIndex(folder)).toEqual({
      beep: { category: 'base', implements: [], needs: [] },
      picker: { category: 'teach', implements: ['answer', 'show'], needs: ['beep'] },
    });
  });

  it.each([
    ['a path out of its folder', '../beep/main.js'],
    ['a full address', 'https://cdn.example.com/lib.js'],
    ['a path from the root', '/lib.js'],
  ])('rejects a manifest that names %s', (_kind, path) => {
    put('teach/picker/component.json', { ...manifest([]), scripts: [path] });
    expect(() => readComponentIndex(folder)).toThrow(
      `${join(folder, 'teach', 'picker', 'component.json')} 不符合清单的格式`,
    );
  });

  it('reports every component without a manifest and every need the catalog does not list', () => {
    put('catalog.json', { base: ['beep', 'hum'], teach: ['picker'] });
    put('teach/picker/component.json', manifest([], ['drum']));
    expect(() => readComponentIndex(folder)).toThrow(
      [
        `${join(folder, 'base', 'hum', 'component.json')} 读不出来`,
        '组件 hum 没有清单 component.json',
        '组件 picker 要的组件 drum 不在目录里',
      ].join('\n'),
    );
  });

  it('rejects a catalog that puts a component in two categories', () => {
    put('catalog.json', { base: ['beep'], teach: ['picker', 'beep'] });
    expect(() => readComponentIndex(folder)).toThrow('一个组件只属于一类');
  });

  it('names a catalog that is not JSON', () => {
    put('catalog.json', '{');
    expect(() => readComponentIndex(folder)).toThrow(`${join(folder, 'catalog.json')} 不是 JSON`);
  });
});

describe('componentIndexSource', () => {
  it('exports the index as a typed constant', () => {
    const source = componentIndexSource({ beep: { category: 'base', implements: [], needs: [] } });
    expect(source).toContain("import type { ComponentIndex } from '../component-index.js';");
    expect(source).toContain('export const COMPONENT_INDEX: ComponentIndex = {\n  "beep": {');
  });
});

describe('writeComponentIndex', () => {
  it('writes the index and leaves a file that already holds it alone', () => {
    const output = join(folder, 'out', 'component-index.ts');
    expect(writeComponentIndex(folder, output)).toBe(true);
    expect(readFileSync(output, 'utf8')).toBe(componentIndexSource(readComponentIndex(folder)));
    const written = statSync(output).mtimeMs;
    expect(writeComponentIndex(folder, output)).toBe(false);
    expect(statSync(output).mtimeMs).toBe(written);
  });
});

describe('main', () => {
  it('writes the file the arguments name', () => {
    const output = join(folder, 'index.ts');
    expect(main([folder, output])).toBe(0);
    expect(readFileSync(output, 'utf8')).toContain('"picker"');
  });

  it('fails without both arguments', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(main([folder])).toBe(1);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('Usage'));
  });

  it('fails with the problems of the folder', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    put('catalog.json', '{');
    expect(main([folder, join(folder, 'index.ts')])).toBe(1);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('不是 JSON'));
  });
});
