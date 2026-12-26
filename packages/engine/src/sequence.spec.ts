import type { WorkflowFile } from '@thinklet/contracts';
import { describe, expect, it } from 'vitest';
import { countGroups, countParams } from './fixtures/count-groups.js';
import { resolve } from './references.js';
import { expandSequence, itemScope, type BookUnitContext } from './sequence.js';

const book: BookUnitContext[] = [
  {
    no: '1',
    title: '数数',
    items: [
      { name: 'count-1', kind: 'lecture', no: '1', title: '数一数' },
      { name: 'count-1-practice-1', kind: 'practice', no: '1-1', progress: { got: 1, total: 3 } },
    ],
  },
];

const scope = itemScope(countGroups, countParams, { name: 'count-1', book });

/** The scenes a workflow expands into for some parameters, as `name:segment`. */
function scenesOf(workflow: WorkflowFile, params: Record<string, unknown>) {
  const expansion = expandSequence(workflow, itemScope(workflow, params, { name: 'x', book: [] }));
  return expansion.scenes.map((scene) => `${scene.name}:${scene.segment}`);
}

describe('itemScope', () => {
  it('binds each parameter by its name and path', () => {
    expect(scope['title']).toEqual({ value: '数一数', path: 'title' });
    expect(resolve('$groups.0.tag', scope)).toEqual({ value: '(a)', path: 'groups.0.tag' });
  });

  it('gives the item its number in the book, and the book’s units with their items by id', () => {
    expect(resolve('$item', scope).value).toEqual({ name: 'count-1', no: '1' });
    expect(resolve('$book.units.0.items.1', scope).value).toEqual({
      id: 'count-1-practice-1',
      kind: 'practice',
      no: '1-1',
      title: undefined,
      progress: { got: 1, total: 3 },
    });
    expect(resolve('$book.units.0.locked', scope).value).toBeUndefined();

    const lockedScope = itemScope(countGroups, countParams, {
      name: 'count-1',
      book: [
        ...book,
        { no: '2', title: '进阶', locked: true, items: [{ name: 'u2', kind: 'lecture', no: '2' }] },
      ],
    });
    expect(resolve('$book.units.1.locked', lockedScope).value).toBe(true);
  });

  it('gives no number to an item the book does not list', () => {
    const other = itemScope(countGroups, countParams, { name: 'other', book });
    expect(resolve('$item.no', other).value).toBeUndefined();
  });

  it('gives every value of each declared type by its path', () => {
    expect(resolve('$paths.speech', scope).value).toEqual({
      'lines.read.question': '一共有几个？',
    });
    expect(resolve('$paths.answers', scope).value).toEqual({
      'groups.0.answer': ['2'],
      'groups.1.answer': ['0'],
    });
  });

  it('turns folders and files into addresses when the context says how', () => {
    const located = itemScope(countGroups, countParams, {
      name: 'count-1',
      book,
      address: (path) => `https://site.test/items/count-1/${path}`,
    });
    expect(resolve('$voice', located).value).toBe('https://site.test/items/count-1/voice/');
    expect(resolve('$voice', scope).value).toBe('voice');
  });

  it('lets the names the engine gives win over a parameter of the same name', () => {
    const params = { ...countParams, item: 'mine' };
    const named = itemScope(countGroups, params, { name: 'count-1', book });
    expect(resolve('$item.name', named).value).toBe('count-1');
  });
});

describe('expandSequence', () => {
  const expansion = expandSequence(countGroups, scope);
  const at = (index: number) => {
    const scene = expansion.scenes[index];
    if (scene === undefined) throw new Error(`no scene ${index}`);
    return scene;
  };

  it('repeats a for entry for each element, in order, leaving out what its conditions leave out', () => {
    expect(expansion.scenes.map((scene) => `${scene.name}:${scene.segment}`)).toEqual([
      'read:0',
      'count:1',
      'item:1',
      'item:1',
      'choose:1',
      'choose:2',
      'count:3',
    ]);
    expect(expansion.scenes.map((scene) => scene.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('labels each segment by its `segment`, the parts of a practice', () => {
    expect(expansion.segments.map((segment) => segment.label)).toEqual([
      '读题',
      '(a)',
      '(b)',
      '(c)',
    ]);
  });

  it('binds the element of each for to its name, with its path among the parameters', () => {
    expect(resolve('$entry', at(2).scope)).toEqual({
      value: { id: 'x', odd: true },
      path: 'groups.0.items.0',
    });
    expect(resolve('$entry.id', at(3).scope)).toEqual({ value: 'y', path: 'groups.0.items.1.id' });
    expect(resolve('$group.answer', at(4).scope)).toEqual({
      value: ['2'],
      path: 'groups.0.answer',
    });
  });

  it('gives a scene its parameters’ defaults', () => {
    expect(at(4).scene).toBe(countGroups.scenes['choose']);
    expect(resolve('$on', at(4).scope)).toEqual({ value: 'answer', path: null });
  });

  it('runs a for element’s start steps as its first scene begins, whichever scene that is', () => {
    expect(expansion.scenes.map((scene) => scene.start.length)).toEqual([0, 1, 0, 0, 0, 1, 1]);
  });

  it('preserves outer pending start steps ahead of inner for start steps on nested loops', () => {
    const outerStart = { do: { control: 'board', call: 'board.reset' } };
    const innerStart = { do: { control: 'board', call: 'board.mark', with: '$entry.id' } };
    const workflow: WorkflowFile = {
      ...countGroups,
      sequence: [
        {
          for: '$groups',
          as: 'group',
          start: [outerStart],
          sequence: [
            {
              for: '$group.items',
              as: 'entry',
              start: [innerStart],
              sequence: ['item'],
            },
          ],
        },
      ],
    };
    // Group (a) has 2 items (outer+inner on first, inner on second); (b) has 0; (c) has 1 (outer+inner).
    const nested = expandSequence(workflow, scope);
    expect(nested.scenes.map((scene) => scene.start)).toEqual([
      [outerStart, innerStart],
      [innerStart],
      [outerStart, innerStart],
    ]);
  });

  it('does not create a segment when a scene entry is skipped by its own scene.when', () => {
    const workflow: WorkflowFile = {
      ...countGroups,
      scenes: {
        ...countGroups.scenes,
        gated: { layout: 'stage', params: { show: { default: false } }, when: { $show: true } },
      },
      sequence: [
        { scene: 'gated', segment: 'skipped' },
        { scene: 'gated', segment: 'shown', with: { show: true } },
      ],
    };
    const result = expandSequence(workflow, scope);
    expect(result.segments).toEqual([{ label: 'shown' }]);
    expect(result.scenes.map((scene) => `${scene.name}:${scene.segment}`)).toEqual(['gated:0']);
  });

  it('takes a scene’s parameters from `with`, constants or references', () => {
    const workflow: WorkflowFile = {
      ...countGroups,
      sequence: [
        { scene: 'choose', with: { on: 'blank' } },
        { scene: 'choose', with: { on: '$title' } },
      ],
    };
    const scopes = expandSequence(workflow, scope).scenes.map((scene) => scene.scope);
    expect(scopes.map((each) => resolve('$on', each))).toEqual([
      { value: 'blank', path: null },
      { value: '数一数', path: 'title' },
    ]);
  });

  it('numbers a segment whose label names nothing, and leaves out scenes the workflow does not define', () => {
    const workflow: WorkflowFile = {
      ...countGroups,
      sequence: [
        { scene: 'read', segment: '$groups.9.tag' },
        'missing',
        { scene: 'read', segment: 7 },
      ],
    };
    const result = expandSequence(workflow, scope);
    expect(result.scenes.map((scene) => scene.name)).toEqual(['read', 'read']);
    expect(result.segments.map((segment) => segment.label)).toEqual(['1', '7']);
  });

  it('repeats nothing for a list that is not given', () => {
    const noGroups = Object.fromEntries(
      Object.entries(countParams).filter(([name]) => name !== 'groups'),
    );
    expect(scenesOf(countGroups, noGroups)).toEqual(['read:0']);
  });

  it('is driven by the files alone: another workflow of its own names expands the same way', () => {
    const workflow: WorkflowFile = {
      ...countGroups,
      params: {
        rows: { type: 'list', each: { label: { type: 'text' }, show: { type: 'boolean' } } },
      },
      scenes: { line: { layout: 'stage', when: { '$row.show': true } } },
      sequence: [{ for: '$rows', as: 'row', segment: '$row.label', sequence: ['line'] }],
    };
    const rows = [
      { label: '一', show: true },
      { label: '二', show: false },
      { label: '三', show: true },
    ];
    expect(scenesOf(workflow, { rows })).toEqual(['line:0', 'line:2']);
  });
});
