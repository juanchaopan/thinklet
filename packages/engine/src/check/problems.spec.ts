import {
  bookFileSchema,
  componentCatalogSchema,
  itemFileSchema,
  stepSchema,
  workflowFileSchema,
} from '@thinklet/contracts';
import { describe, expect, it } from 'vitest';
import { countGroups } from '../fixtures/count-groups.js';
import { formatProblem, inFile, parseWith } from './problems.js';

/** What does not fit a schema, path by path. */
function problems(schema: Parameters<typeof parseWith>[0], value: unknown): string[] {
  const parsed = parseWith(schema, value);
  return parsed.ok ? [] : parsed.problems;
}

describe('parseWith', () => {
  it('gives the value read when it fits', () => {
    const parsed = parseWith(itemFileSchema, { workflow: 'w', theme: 't' });
    expect(parsed).toEqual({ ok: true, value: { workflow: 'w', theme: 't' } });
  });

  it('says what is missing and what has the wrong kind of value', () => {
    expect(problems(itemFileSchema, { theme: 3 })).toEqual(['缺少 workflow', 'theme 应该是文字']);
    expect(problems(itemFileSchema, [])).toEqual(['整个文件 应该是一组字段']);
    expect(problems(bookFileSchema, { units: 'u' })).toEqual(['units 应该是列表']);
  });

  it('says which fields do not belong, and which values are not among the choices', () => {
    expect(problems(itemFileSchema, { workflow: 'w', theme: 't', notes: 1 })).toEqual([
      '整个文件 里不该有 notes',
    ]);
    const workflow = { ...countGroups, scenes: { read: { layout: 'stage', forward: 'later' } } };
    expect(problems(workflowFileSchema, workflow)).toEqual([
      'scenes.read.forward 应该是 done 之一',
    ]);
  });

  it('says what is empty, too small or too long', () => {
    expect(problems(bookFileSchema, { units: [] })).toEqual(['units 不能是空的']);
    const screens = { wide: { minWidth: -1 } };
    expect(problems(workflowFileSchema, { ...countGroups, screens })).toEqual([
      'screens.wide.minWidth 不能小于 0',
    ]);
    const long = 'a'.repeat(61);
    expect(problems(itemFileSchema, { workflow: long, theme: 't' })).toEqual([
      'workflow 不能超过 60',
    ]);
  });

  it('says a name is not written as names are', () => {
    expect(problems(itemFileSchema, { workflow: 'Big', theme: 't' })).toEqual([
      'workflow 的写法不对',
    ]);
  });

  it('says a path leaves its folder, and a name is listed twice', () => {
    const book = { units: [{ lecture: 'a', practices: [] }], shared: { x: '../x.yaml' } };
    expect(problems(bookFileSchema, book)).toEqual([
      'shared.x 要写所在文件夹里的相对路径，不写网址、不从根开始、不跳出文件夹',
    ]);
    expect(problems(componentCatalogSchema, { base: ['a'], teach: ['a'] })).toEqual([
      'teach.0 重复了',
    ]);
  });

  it('follows the branch of a union that got furthest', () => {
    const found = problems(stepSchema, { do: { control: 'board', cal: 'show' } });
    expect(found.sort()).toEqual(['do 里不该有 cal', '缺少 do.call'].sort());
  });
});

describe('problems in files', () => {
  it('puts the file first', () => {
    const [problem] = inFile('themes/plain.yaml', ['缺少 constants.ink']);
    expect(problem && formatProblem(problem)).toBe('themes/plain.yaml：缺少 constants.ink');
  });
});
