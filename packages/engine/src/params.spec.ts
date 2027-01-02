import type { ParamDeclarations } from '@thinklet/contracts';
import { describe, expect, it } from 'vitest';
import { countGroups, countParams } from './fixtures/count-groups.js';
import {
  checkParams,
  declaredAt,
  declaredTypes,
  elementOf,
  isRequired,
  locateParams,
  typeOf,
  valuesOfType,
  type Declared,
} from './params.js';

const declarations = countGroups.params;

describe('typeOf', () => {
  it('names a declared type, oneOf, or any when none is declared', () => {
    expect(typeOf({ type: 'text' })).toBe('text');
    expect(typeOf({ type: { oneOf: ['a'] } })).toBe('oneOf');
    expect(typeOf({})).toBe('any');
    expect(typeOf(undefined)).toBe('any');
  });
});

describe('isRequired', () => {
  it('is required always, never, or when a sibling has one of some values', () => {
    expect(isRequired({ required: true }, {})).toBe(true);
    expect(isRequired({}, {})).toBe(false);
    expect(isRequired({ required: false }, {})).toBe(false);
    const spec = { required: { $kind: ['count', 'sum'] } };
    expect(isRequired(spec, { kind: 'count' })).toBe(true);
    expect(isRequired(spec, { kind: 'skip' })).toBe(false);
    expect(isRequired(spec, {})).toBe(false);
  });
});

describe('checkParams', () => {
  it('accepts parameters that match the declarations', () => {
    expect(checkParams(declarations, countParams)).toEqual([]);
  });

  it('reports a required parameter left out, at any depth', () => {
    const noTitle = Object.fromEntries(
      Object.entries(countParams).filter(([name]) => name !== 'title'),
    );
    expect(checkParams(declarations, noTitle)).toEqual(['缺少必填的参数 title']);
    const groups = [{ kind: 'skip', items: [{ odd: true }] }];
    expect(checkParams(declarations, { ...countParams, groups })).toEqual([
      '缺少必填的参数 groups.0.tag',
      '缺少必填的参数 groups.0.items.0.id',
    ]);
  });

  it('requires a field when a sibling has one of the listed values', () => {
    const groups = [
      { tag: '(a)', kind: 'count' },
      { tag: '(b)', kind: 'skip' },
    ];
    expect(checkParams(declarations, { ...countParams, groups })).toEqual([
      '缺少必填的参数 groups.0.size',
    ]);
  });

  it('reports a value of the wrong type', () => {
    const params = {
      ...countParams,
      title: 3,
      groups: [{ tag: '(a)', kind: 'add', size: '2', items: [{ id: 'x', odd: 'yes' }] }],
    };
    expect(checkParams(declarations, params)).toEqual([
      'title 应该是 text',
      'groups.0.kind 应该是 count、skip 之一',
      'groups.0.size 应该是 number',
      'groups.0.items.0.odd 应该是 boolean',
    ]);
  });

  it('checks a list element is a set of fields, and every value of a map by its `of`', () => {
    const params = { ...countParams, lines: { read: 2, ok: { text: '好' } }, groups: ['(a)'] };
    expect(checkParams(declarations, params)).toEqual([
      'lines.read 应该是 speech（非空字符串或 { text, say?, tone?, focus? }）',
      'groups.0 应该是一组字段',
    ]);
    expect(checkParams(declarations, { ...countParams, lines: [] })).toEqual(['lines 应该是 map']);
    expect(checkParams(declarations, { ...countParams, groups: {} })).toEqual([
      'groups 应该是 list',
    ]);
  });

  it('validates speech values with the strict speech contract', () => {
    const validLines = {
      plain: '先读题。',
      textOnly: { text: '只有字幕。' },
      full: {
        text: '4/4 拍有几拍？',
        say: '四四拍有几拍？',
        tone: 'ask',
        focus: ['四四拍', '几拍'],
      },
      praise: { text: '答对啦！', tone: 'praise' },
      hint: { text: '再想想。', tone: 'hint' },
      explain: { text: '这样拆分。', tone: 'explain', focus: ['拆分'] },
    };
    expect(checkParams(declarations, { ...countParams, lines: validLines })).toEqual([]);

    const invalidCases: ReadonlyArray<readonly [string, unknown]> = [
      ['emptyString', ''],
      ['blankString', '   '],
      ['emptyText', { text: '' }],
      ['blankText', { text: '  ' }],
      ['emptySay', { text: '字幕', say: '   ' }],
      ['badTone', { text: '字幕', tone: 'shout' }],
      ['emptyFocus', { text: '字幕', focus: [] }],
      ['blankFocus', { text: '字幕', focus: ['  '] }],
      ['duplicateFocus', { text: '字幕', focus: ['重点', ' 重点 '] }],
      ['extraKey', { text: '字幕', unknown: 1 }],
    ];
    for (const [name, bad] of invalidCases) {
      expect(checkParams(declarations, { ...countParams, lines: { [name]: bad } }), name).toEqual([
        `lines.${name} 应该是 speech（非空字符串或 { text, say?, tone?, focus? }）`,
      ]);
    }
  });

  it('reports a parameter the workflow does not declare', () => {
    expect(checkParams(declarations, { ...countParams, colour: 'red' })).toEqual([
      'colour 不是流程声明的参数',
    ]);
    const groups = [{ tag: '(a)', kind: 'skip', note: 'x' }];
    expect(checkParams(declarations, { ...countParams, groups })).toEqual([
      'groups.0.note 不是流程声明的参数',
    ]);
  });

  it('takes folders and files only inside the item folder', () => {
    for (const voice of ['https://example.com/voice', '/voice', '../voice', 'a/../../voice']) {
      expect(checkParams(declarations, { ...countParams, voice }), voice).toEqual([
        'voice 应该是这道题文件夹里的一个文件夹（相对路径，不写网址）',
      ]);
    }
    expect(checkParams(declarations, { ...countParams, picture: '/box.webp' })).toEqual([
      'picture 应该是这道题文件夹里的一个文件（相对路径，不写网址）',
    ]);
  });

  it('takes any value of an interface type it has no check for, and of no type', () => {
    const open: ParamDeclarations = { a: { type: 'choice-input' }, b: {}, c: { type: 'list' } };
    expect(checkParams(open, { a: [1], b: { x: 1 }, c: [1, 'x'] })).toEqual([]);
  });
});

describe('valuesOfType', () => {
  it('finds every value of a type by its path, inside lists and maps', () => {
    expect(valuesOfType(declarations, countParams, 'speech')).toEqual({
      'lines.read.question': '一共有几个？',
    });
    expect(valuesOfType(declarations, countParams, 'answers')).toEqual({
      'groups.0.answer': ['2'],
      'groups.1.answer': ['0'],
    });
    expect(valuesOfType(declarations, countParams, 'boolean')).toEqual({
      'groups.0.items.0.odd': true,
      'groups.0.items.1.odd': false,
    });
  });

  it('finds a list or a map itself without looking inside', () => {
    expect(Object.keys(valuesOfType(declarations, countParams, 'list'))).toEqual(['groups']);
  });
});

describe('declaredTypes', () => {
  it('names every type, those of list fields and map values included', () => {
    expect([...declaredTypes(declarations)].sort()).toEqual(
      [
        'answers',
        'boolean',
        'choice-input',
        'file',
        'folder',
        'list',
        'map',
        'number',
        'oneOf',
        'speech',
        'text',
      ].sort(),
    );
  });
});

describe('locateParams', () => {
  const address = (path: string, kind: string) => `/files/${path}?${kind}`;

  it('turns folders and files into addresses, a folder with a trailing slash', () => {
    const located = locateParams(declarations, countParams, address);
    expect(located['voice']).toBe('/files/voice/?folder');
    expect(located['picture']).toBe('/files/pictures/box.webp?file');
    expect(located['groups']).toEqual(countParams.groups);
  });

  it('finds them inside lists and maps and leaves the rest as it is', () => {
    const nested: ParamDeclarations = {
      clips: { type: 'list', each: { file: { type: 'file' } } },
      sounds: { type: 'map', of: 'file' },
      other: { type: 'map' },
    };
    const params = {
      clips: [{ file: 'a.mp3', note: 'x' }, 'b'],
      sounds: { up: 'up.mp3' },
      other: { x: 'y' },
      extra: 1,
    };
    expect(locateParams(nested, params, address)).toEqual({
      clips: [{ file: '/files/a.mp3?file', note: 'x' }, 'b'],
      sounds: { up: '/files/up.mp3?file' },
      other: { x: 'y' },
      extra: 1,
    });
  });
});

describe('declaredAt', () => {
  const top: Declared = { kind: 'fields', fields: declarations };
  const at = (path: string) => declaredAt(top, path.split('.'));

  it('follows fields, list elements and map values, a map key with dots first', () => {
    expect(at('title')).toEqual({ kind: 'spec', spec: { type: 'text', required: true } });
    expect(at('groups.0.items.1.id')).toEqual({
      kind: 'spec',
      spec: { type: 'text', required: true },
    });
    expect(at('lines.read.question')).toEqual({ kind: 'spec', spec: { type: 'speech' } });
    expect(at('groups.0.options.a.b')).toEqual({ kind: 'any' });
  });

  it('is null for a field not declared, a step into a leaf and an element by a name', () => {
    expect(at('colour')).toBeNull();
    expect(at('title.length')).toBeNull();
    expect(at('groups.first')).toBeNull();
    expect(at('groups.0.kind.x')).toBeNull();
    expect(at('groups.0.items.0.odd.x')).toBeNull();
    expect(at('constructor')).toBeNull();
  });

  it('is open past any value, a map with no `of` and a list with no `each`', () => {
    expect(declaredAt({ kind: 'any' }, ['a', 'b'])).toEqual({ kind: 'any' });
    expect(declaredAt({ kind: 'spec', spec: { type: 'map' } }, ['a', 'b'])).toEqual({
      kind: 'any',
    });
    expect(declaredAt({ kind: 'spec', spec: { type: 'list' } }, ['0', 'b'])).toEqual({
      kind: 'any',
    });
    expect(declaredAt({ kind: 'spec', spec: {} }, ['a'])).toEqual({ kind: 'any' });
  });
});

describe('elementOf', () => {
  it('is a list’s fields, any for an open value, null for what is not a list', () => {
    expect(elementOf({ kind: 'spec', spec: { type: 'list', each: { id: {} } } })).toEqual({
      kind: 'fields',
      fields: { id: {} },
    });
    expect(elementOf({ kind: 'spec', spec: { type: 'list' } })).toEqual({ kind: 'any' });
    expect(elementOf({ kind: 'any' })).toEqual({ kind: 'any' });
    expect(elementOf({ kind: 'spec', spec: { type: 'choice-input' } })).toEqual({ kind: 'any' });
    expect(elementOf({ kind: 'spec', spec: { type: 'text' } })).toBeNull();
    expect(elementOf({ kind: 'spec', spec: { type: 'map' } })).toBeNull();
    expect(elementOf({ kind: 'fields', fields: {} })).toBeNull();
  });
});
