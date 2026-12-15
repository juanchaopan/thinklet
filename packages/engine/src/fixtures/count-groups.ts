import type { WorkflowFile } from '@thinklet/contracts';

// A workflow written only for the engine's tests: read the question, then
// go through groups one by one, counting the items of a group of kind
// `count` and asking for an answer where the group gives one. The rules
// under test know none of its names.

export const countGroups: WorkflowFile = {
  summary: '测试用的流程：先读题，再一组一组地数，有答案的组请孩子作答。',
  grades: { from: 'grade-1', to: 'grade-2' },
  params: {
    title: { type: 'text', required: true },
    voice: { type: 'folder', required: true },
    picture: { type: 'file' },
    lines: { type: 'map', of: 'speech', required: true },
    groups: {
      type: 'list',
      required: true,
      each: {
        tag: { type: 'text', required: true },
        kind: { type: { oneOf: ['count', 'skip'] }, required: true },
        size: { type: 'number', required: { $kind: ['count'] } },
        lines: { type: 'map', of: 'speech' },
        options: { type: 'choice-input' },
        answer: { type: 'answers' },
        items: {
          type: 'list',
          each: { id: { type: 'text', required: true }, odd: { type: 'boolean' } },
        },
      },
    },
  },
  controls: {
    narrator: { needs: ['narrate'], inputs: { folder: '$voice' } },
    board: { needs: ['show'], inputs: { title: '$title', no: '$item.no', units: '$book.units' } },
    answer: { needs: ['answer'], inputs: '$group.options' },
  },
  screens: { wide: { minWidth: 900 } },
  layouts: {
    stage: {
      place: { main: 'board', dock: 'narrator' },
      variants: [
        { columns: ['minmax(0, 1fr)'], rows: ['minmax(0, 1fr)', 'auto'], areas: ['main', 'dock'] },
      ],
    },
  },
  scenes: {
    read: {
      title: '读题',
      layout: 'stage',
      steps: [
        {
          do: {
            control: 'narrator',
            call: 'narrate.say',
            with: '$lines.read.question',
            wait: true,
          },
        },
      ],
    },
    count: {
      title: '数',
      layout: 'stage',
      when: { '$group.kind': 'count' },
      steps: [{ do: { control: 'board', call: 'show.count', with: '$group.size' } }],
    },
    item: {
      title: '一个一个地看',
      layout: 'stage',
      steps: [
        {
          when: { '$entry.odd': true },
          do: { control: 'board', call: 'show.mark', with: '$entry.id' },
        },
      ],
    },
    choose: {
      title: '选出来',
      layout: 'stage',
      params: { on: { default: 'answer' } },
      place: { main: '$on' },
      forward: 'done',
      steps: [{ await: { control: '$on', event: 'answer.given', accept: '$group.answer' } }],
    },
  },
  sequence: [
    { scene: 'read', segment: '读题' },
    {
      for: '$groups',
      as: 'group',
      segment: '$group.tag',
      start: [{ do: { control: 'board', call: 'show.clear', with: [] } }],
      sequence: [
        'count',
        { for: '$group.items', as: 'entry', when: { '$group.kind': 'count' }, sequence: ['item'] },
        { scene: 'choose', when: { has: '$group.answer' } },
      ],
    },
  ],
};

/** An item's parameters for the workflow: a group of two items, a group skipped, a group with no answer. */
export const countParams = {
  title: '数一数',
  voice: 'voice',
  picture: 'pictures/box.webp',
  lines: { 'read.question': '一共有几个？' },
  groups: [
    {
      tag: '(a)',
      kind: 'count',
      size: 2,
      answer: ['2'],
      items: [
        { id: 'x', odd: true },
        { id: 'y', odd: false },
      ],
    },
    { tag: '(b)', kind: 'skip', answer: ['0'], items: [{ id: 'z' }] },
    { tag: '(c)', kind: 'count', size: 0, items: [] },
  ],
};
