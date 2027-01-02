import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  bookFileSchema,
  componentCatalogSchema,
  componentManifestSchema,
  componentManifestsIndexSchema,
  conditionSchema,
  isFolderPath,
  itemFileSchema,
  paramSpecSchema,
  sequenceEntrySchema,
  SPEECH_TONES,
  speechObjectSchema,
  speechToneSchema,
  speechValueSchema,
  stepSchema,
  themeFileSchema,
  workflowFileSchema,
} from './lesson-files.js';
import { THEME_CONSTANT_NAMES } from './theme-constants.js';

/** Whether a schema accepts a value. */
function accepts(schema: z.ZodType, value: unknown): boolean {
  return schema.safeParse(value).success;
}

/** A copy of an object without one of its keys. */
function without(value: object, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([name]) => name !== key));
}

/** A small workflow of every part: a scene that asks, a list repeated, a layout of two variants. */
const workflow = {
  summary: '测试用的流程：读题，然后一组一组地答。',
  grades: { from: 'grade-1', to: 'grade-3' },
  params: {
    title: { type: 'text', required: true, note: '标题' },
    kind: { type: { oneOf: ['a', 'b'] } },
    lines: { type: 'map', of: 'speech' },
    groups: {
      type: 'list',
      required: true,
      each: { tag: { type: 'text', required: true }, size: { required: { $kind: ['a'] } } },
    },
  },
  controls: {
    narrator: { needs: ['narrate'], component: 'voice-box', inputs: { lines: '$lines' } },
    answer: { needs: ['answer'], uses: ['positions'], inputs: '$group', state: { open: false } },
  },
  screens: { wide: { minWidth: 900, minAspect: 1.2 } },
  layouts: {
    stage: {
      place: { main: 'answer', dock: 'narrator', side: null },
      regions: {
        main: { fit: 'contain', width: 760, zoom: [0.6, 1.6], overflow: 'wheel' },
        dock: { regions: ['narrator'], flow: 'row', align: 'center' },
      },
      variants: [
        {
          when: 'wide',
          columns: [{ share: 'side' }, { share: 'main' }],
          rows: ['minmax(0, 1fr)', 'auto'],
          areas: ['side main', 'dock dock'],
          regions: { side: { width: 240 } },
        },
        { columns: ['1fr'], rows: ['1fr', 'auto'], areas: ['main', 'dock'] },
      ],
    },
  },
  scenes: {
    read: {
      title: '读题',
      layout: 'stage',
      steps: [
        { do: { control: 'narrator', call: 'narrate.say', with: '$lines.read', wait: true } },
      ],
    },
    ask: {
      layout: 'stage',
      params: { on: { default: 'answer' } },
      place: { main: '$on' },
      forward: 'done',
      when: { has: '$group.tag' },
      exit: { answer: { kind: 'fly', to: { control: 'narrator', item: '$group.tag' } } },
      steps: [
        {
          together: [
            { do: { control: 'narrator', call: 'narrate.say', with: '$group.tag' } },
            { when: { $kind: ['a', 'b'] }, do: { control: '$on', call: 'point', with: null } },
          ],
        },
        {
          await: {
            control: '$on',
            event: 'answer.given',
            accept: '$group.answer',
            right: [{ do: { control: 'narrator', call: 'narrate.say', with: '$lines.right' } }],
            wrong: [{ steps: [], then: 'retry' }, { then: 'show' }],
          },
        },
        { exit: 'answer', motion: { kind: 'fade' } },
        { enter: '$on' },
      ],
      answer: { control: '$on', accept: '$group.answer' },
    },
  },
  sequence: [
    { scene: 'read', segment: '读题' },
    { for: '$groups', as: 'group', segment: '$group.tag', start: [], sequence: ['ask'] },
  ],
};

describe('workflowFileSchema', () => {
  it('accepts a workflow of every part', () => {
    expect(workflowFileSchema.safeParse(workflow).error).toBeUndefined();
  });

  it('requires the summary, the grades and the sequence', () => {
    for (const key of [
      'summary',
      'grades',
      'params',
      'controls',
      'layouts',
      'scenes',
      'sequence',
    ]) {
      expect(accepts(workflowFileSchema, without(workflow, key)), key).toBe(false);
    }
    expect(accepts(workflowFileSchema, { ...workflow, sequence: [] })).toBe(false);
  });

  it('rejects an unknown part, a grade that is not an id and an unknown region setting', () => {
    expect(accepts(workflowFileSchema, { ...workflow, script: 'x' })).toBe(false);
    const grades = { from: '一年级', to: 'grade-3' };
    expect(accepts(workflowFileSchema, { ...workflow, grades })).toBe(false);
    const stage = workflow.layouts.stage;
    const badRegion = { ...stage, regions: { main: { fit: 'cover' } } };
    expect(accepts(workflowFileSchema, { ...workflow, layouts: { stage: badRegion } })).toBe(false);
    const noVariants = { ...stage, variants: [] };
    expect(accepts(workflowFileSchema, { ...workflow, layouts: { stage: noVariants } })).toBe(
      false,
    );
  });

  it('rejects a name with a dot, which a reference could not reach', () => {
    const params = { ...workflow.params, 'a.b': { type: 'text' } };
    expect(accepts(workflowFileSchema, { ...workflow, params })).toBe(false);
  });

  it('rejects a scene without a layout or with an unknown key', () => {
    const scenes = (scene: object) => ({
      ...workflow,
      scenes: { ...workflow.scenes, extra: scene },
    });
    expect(accepts(workflowFileSchema, scenes({ title: '没有排法' }))).toBe(false);
    expect(accepts(workflowFileSchema, scenes({ layout: 'stage', script: 'x' }))).toBe(false);
    expect(accepts(workflowFileSchema, scenes({ layout: 'stage', forward: 'always' }))).toBe(false);
  });
});

describe('paramSpecSchema', () => {
  it('accepts types, conditions on siblings, a list of fields and a map of a type', () => {
    for (const spec of [
      {},
      { type: 'text', required: true },
      { type: { oneOf: ['x', 1, true] } },
      { type: 'number', required: { $kind: ['a', 'b'] } },
      { type: 'list', each: { id: { type: 'text' } } },
      { type: 'map', of: 'speech' },
      { type: 'map', of: { oneOf: ['x'] } },
    ]) {
      expect(accepts(paramSpecSchema, spec), JSON.stringify(spec)).toBe(true);
    }
  });

  it('rejects an unknown key, a type that is not a name and an empty oneOf', () => {
    for (const spec of [
      { type: 'text', default: 'x' },
      { type: 'Text' },
      { type: { oneOf: [] } },
      { each: { 'a.b': {} } },
    ]) {
      expect(accepts(paramSpecSchema, spec), JSON.stringify(spec)).toBe(false);
    }
  });
});

describe('conditionSchema', () => {
  it('takes references and `has`', () => {
    expect(accepts(conditionSchema, { '$part.kind': 'a', $b: [1, 2], has: '$c' })).toBe(true);
  });

  it('rejects a key that is neither', () => {
    expect(accepts(conditionSchema, { kind: 'a' })).toBe(false);
    expect(accepts(conditionSchema, { $kind: { a: 1 } })).toBe(false);
  });
});

describe('stepSchema', () => {
  it('rejects a step of two kinds, an unknown motion and a wrong turn with no `then`', () => {
    for (const step of [
      { do: { control: 'a', call: 'b' }, exit: 'a' },
      { exit: 'a', motion: { kind: 'spin' } },
      { await: { control: 'a', event: 'e', accept: 'x', wrong: [{ steps: [] }] } },
      { do: { control: 'a' } },
      { together: 'a' },
    ]) {
      expect(accepts(stepSchema, step), JSON.stringify(step)).toBe(false);
    }
  });
});

describe('sequenceEntrySchema', () => {
  it('takes a scene name, a scene entry and a for entry', () => {
    for (const entry of [
      'read',
      { scene: 'read', with: { on: 'blank' }, segment: 1 },
      { for: '$parts', sequence: ['read'] },
    ]) {
      expect(accepts(sequenceEntrySchema, entry), JSON.stringify(entry)).toBe(true);
    }
  });

  it('rejects a for that is not a reference and a for with no sequence', () => {
    expect(accepts(sequenceEntrySchema, { for: 'parts', sequence: [] })).toBe(false);
    expect(accepts(sequenceEntrySchema, { for: '$parts' })).toBe(false);
    expect(accepts(sequenceEntrySchema, { scene: 'read', start: [] })).toBe(false);
  });
});

describe('itemFileSchema', () => {
  const item = {
    workflow: 'count-groups',
    theme: 'plain',
    components: { answer: 'choice' },
    params: { title: '数一数' },
  };

  it('accepts the four parts, and an item with no components or params', () => {
    expect(accepts(itemFileSchema, item)).toBe(true);
    expect(accepts(itemFileSchema, { workflow: 'count-groups', theme: 'plain' })).toBe(true);
  });

  it('rejects anything else, a missing workflow and a name that is not lower case', () => {
    expect(accepts(itemFileSchema, { ...item, title: '数一数' })).toBe(false);
    expect(accepts(itemFileSchema, without(item, 'workflow'))).toBe(false);
    expect(accepts(itemFileSchema, { ...item, theme: 'Plain' })).toBe(false);
    expect(accepts(itemFileSchema, { ...item, components: { answer: 'a b' } })).toBe(false);
  });
});

describe('bookFileSchema', () => {
  const book = {
    units: [{ lecture: 'count', practices: ['count-practice-1', 'count-practice-2'] }],
    shared: { seats: 'shared/seats.yaml' },
  };

  it('accepts units and shared files, including optional free flags on units', () => {
    expect(accepts(bookFileSchema, book)).toBe(true);
    expect(accepts(bookFileSchema, { units: book.units })).toBe(true);
    const withFree = {
      units: [
        { lecture: 'count', practices: ['count-practice-1'], free: true },
        { lecture: 'sort', practices: [], free: false },
        { lecture: 'add', practices: [] },
      ],
    };
    expect(bookFileSchema.parse(withFree)).toEqual(withFree);
    expect(
      accepts(bookFileSchema, { units: [{ lecture: 'count', practices: [], free: 'yes' }] }),
    ).toBe(false);
  });

  it('rejects a title or grades, which live in the books table, and no units', () => {
    expect(accepts(bookFileSchema, { ...book, title: '书' })).toBe(false);
    expect(accepts(bookFileSchema, { ...book, grades: { from: 4 } })).toBe(false);
    expect(accepts(bookFileSchema, { units: [] })).toBe(false);
    expect(accepts(bookFileSchema, { units: [{ lecture: 'count' }] })).toBe(false);
  });

  it('rejects a shared file outside the book folder', () => {
    for (const path of [
      '../other/seats.yaml',
      '/shared/seats.yaml',
      'https://example.com/x.yaml',
    ]) {
      expect(accepts(bookFileSchema, { ...book, shared: { seats: path } }), path).toBe(false);
    }
  });
});

describe('themeFileSchema', () => {
  const constants = Object.fromEntries(THEME_CONSTANT_NAMES.map((name) => [name, '#000000']));

  it('accepts a value for every constant', () => {
    expect(accepts(themeFileSchema, { summary: '黑', constants })).toBe(true);
  });

  it('rejects a missing constant, one that is not a theme constant and an empty value', () => {
    expect(accepts(themeFileSchema, { constants: without(constants, 'ink') })).toBe(false);
    const extra = { ...constants, 'score-ink': '#000' };
    expect(accepts(themeFileSchema, { constants: extra })).toBe(false);
    expect(accepts(themeFileSchema, { constants: { ...constants, ink: '' } })).toBe(false);
  });

  it('names every constant once', () => {
    expect(new Set(THEME_CONSTANT_NAMES).size).toBe(THEME_CONSTANT_NAMES.length);
  });
});

describe('componentManifestSchema', () => {
  const manifest = {
    needs: ['sound'],
    implements: ['answer', 'positions'],
    scripts: ['choice.js', 'lib/helpers.js'],
    styles: ['choice.css'],
    credit: '采样：某某，CC BY 3.0',
  };

  it('accepts paths inside the folder', () => {
    expect(accepts(componentManifestSchema, manifest)).toBe(true);
  });

  it('rejects an address, a path from the root and a path out of the folder', () => {
    for (const path of [
      'https://cdn.example.com/x.js',
      '//cdn.example.com/x.js',
      '/x.js',
      '../x.js',
      'a/../../x.js',
      'c:\\x.js',
    ]) {
      expect(accepts(componentManifestSchema, { ...manifest, scripts: [path] }), path).toBe(false);
    }
  });

  it('rejects a manifest that leaves out what it implements', () => {
    expect(accepts(componentManifestSchema, without(manifest, 'implements'))).toBe(false);
  });
});

describe('componentManifestsIndexSchema', () => {
  const index = {
    version: 'v/0123456789ab/',
    components: {
      sound: {
        category: 'base',
        needs: [],
        implements: [],
        scripts: ['sound.js'],
        styles: [],
      },
      piano: {
        category: 'music',
        needs: ['sound'],
        implements: ['play'],
        scripts: ['piano.js'],
        styles: ['piano.css'],
        credit: '钢琴音色：某某，CC BY 3.0',
      },
    },
  };

  it('accepts a valid build hash version prefix and component entries', () => {
    expect(accepts(componentManifestsIndexSchema, index)).toBe(true);
    expect(
      accepts(componentManifestsIndexSchema, { ...index, version: `v/${'a'.repeat(64)}/` }),
    ).toBe(true);
    expect(accepts(componentManifestsIndexSchema, { version: 'v/deadbeef/', components: {} })).toBe(
      true,
    );
  });

  it('rejects a version prefix that is not a safe v/<hex>/ folder', () => {
    for (const version of [
      '',
      'v/',
      'v/0123456/',
      'v/0123456789ab',
      'v/0123456789AB/',
      `v/${'a'.repeat(65)}/`,
      '/v/0123456789ab/',
      '../v/0123456789ab/',
      'h/0123456789ab/',
      'https://cdn.example.com/v/0123456789ab/',
    ]) {
      expect(accepts(componentManifestsIndexSchema, { ...index, version }), version).toBe(false);
    }
  });

  it('rejects unknown keys, missing categories, bad names and outside-folder paths', () => {
    expect(accepts(componentManifestsIndexSchema, { ...index, extra: true })).toBe(false);
    expect(accepts(componentManifestsIndexSchema, without(index, 'version'))).toBe(false);
    expect(
      accepts(componentManifestsIndexSchema, {
        ...index,
        components: { sound: without(index.components.sound, 'category') },
      }),
    ).toBe(false);
    expect(
      accepts(componentManifestsIndexSchema, {
        ...index,
        components: { sound: { ...index.components.sound, extra: 1 } },
      }),
    ).toBe(false);
    expect(
      accepts(componentManifestsIndexSchema, {
        ...index,
        components: { BadName: index.components.sound },
      }),
    ).toBe(false);
    expect(
      accepts(componentManifestsIndexSchema, {
        ...index,
        components: { sound: { ...index.components.sound, scripts: ['../escape.js'] } },
      }),
    ).toBe(false);
  });
});

describe('componentCatalogSchema', () => {
  it('accepts each component in one category', () => {
    expect(accepts(componentCatalogSchema, { stage: ['close'], teach: ['choice'] })).toBe(true);
  });

  it('rejects a component in two categories', () => {
    expect(accepts(componentCatalogSchema, { stage: ['close'], teach: ['close'] })).toBe(false);
  });
});

describe('isFolderPath', () => {
  it('takes relative paths, a `..` inside a name included', () => {
    for (const path of ['voice', 'voice/', 'a/b.mp3', 'a..b/c']) {
      expect(isFolderPath(path), path).toBe(true);
    }
  });

  it('rejects an empty path and what is not a string', () => {
    expect(isFolderPath('')).toBe(false);
    expect(isFolderPath(3)).toBe(false);
  });
});

describe('speech schemas', () => {
  it('accepts the four supported tones and rejects unknown ones', () => {
    expect(SPEECH_TONES).toEqual(['explain', 'ask', 'praise', 'hint']);
    for (const tone of SPEECH_TONES) {
      expect(accepts(speechToneSchema, tone), tone).toBe(true);
    }
    for (const tone of ['', 'excited', 'EXPLAIN', 1, null]) {
      expect(accepts(speechToneSchema, tone), String(tone)).toBe(false);
    }
  });

  it('accepts non-empty strings and strict speech objects with optional say, tone and focus', () => {
    for (const value of [
      '一起看看这一小节。',
      { text: '4/4 拍' },
      { text: '4/4 拍', say: '四四拍' },
      { text: '答对啦！', tone: 'praise' },
      { text: '想一想，哪个更长？', tone: 'ask', focus: ['哪个', '更长'] },
      {
        text: '先看末两位。',
        say: '先看末两位，二十八能被四整除。',
        tone: 'hint',
        focus: ['末两位'],
      },
      { text: '4 × 25 = 100', say: '四乘二十五等于一百', tone: 'explain', focus: ['四乘二十五'] },
    ]) {
      expect(accepts(speechValueSchema, value), JSON.stringify(value)).toBe(true);
    }
    expect(accepts(speechObjectSchema, { text: '讲解', tone: 'explain', focus: ['重点'] })).toBe(
      true,
    );
  });

  it('rejects empty text, empty say, invalid tone, bad focus and unknown keys', () => {
    for (const value of [
      '',
      '   ',
      123,
      null,
      ['文字'],
      {},
      { text: '' },
      { text: ' \t\n ' },
      { say: '缺少字幕' },
      { text: '字幕', say: '' },
      { text: '字幕', say: '   ' },
      { text: '字幕', tone: 'cheer' },
      { text: '字幕', focus: [] },
      { text: '字幕', focus: [''] },
      { text: '字幕', focus: ['   '] },
      { text: '字幕', focus: ['关键', '关键'] },
      { text: '字幕', focus: ['关键', ' 关键 '] },
      { text: '字幕', instruct: '自由提示词' },
      { text: '字幕', extra: true },
    ]) {
      expect(accepts(speechValueSchema, value), JSON.stringify(value)).toBe(false);
    }
    expect(accepts(speechObjectSchema, '纯字符串')).toBe(false);
  });
});
