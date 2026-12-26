import type { Router } from '@angular/router';
import { screen, within } from '@testing-library/angular';
import type {
  BookContentsResponse,
  ItemFile,
  LessonItemResponse,
  PracticeContentItem,
  PracticePartResult,
  PracticeSubmissionRequest,
  PracticeSubmissionResponse,
  ThemeFile,
  UpdateStudySessionRequest,
  WorkflowFile,
} from '@thinklet/contracts';
import { http, HttpResponse, type HttpHandler } from 'msw';
import type { MockInstance } from 'vitest';
import { userEvent } from 'vitest/browser';
import { lessonComponents } from '../app/shared/lesson/engine';
import { ABRSM_BOOK_ID } from './library';
import { worker } from './network';
import { nextFrames } from './pointer';
import { errorBody, LINYUE_FAMILY_ID } from './sample-data';

// Synthetic, self-contained lesson fixtures and MSW backend for player
// component tests (Unit 20). Uses real published stage/teach/music
// components and in-memory silent WAV recordings; never references real book
// content or real exam questions.

export const TEST_HASH_A = 'a'.repeat(64);
export const TEST_HASH_B = 'b'.repeat(64);
export const TEST_HASH_FRESH = 'c'.repeat(64);

export const LECTURE_ITEM = 'rhythm-intro';
export const PRACTICE_ITEM_1 = 'rhythm-practice-1';
export const PRACTICE_ITEM_2 = 'rhythm-practice-2';

const PART_TAGS = ['(a)', '(b)', '(c)'] as const;

/** Warm paper theme constants matching the etude design theme. */
export const ETUDE_THEME: ThemeFile = {
  summary: '暖色的练习本',
  constants: {
    light: '#ffffff',
    'light-warm': '#ffeccd',
    shade: '#46301a',
    edge: '#7a5836',
    dark: '#000000',
    'paper-a': '#fffaf1',
    'paper-b': '#f2e6d1',
    'paper-back': '#dcc8a6',
    'sheet-a': '#fffdf7',
    'sheet-b': '#f7efdf',
    ivory: '#fffdf8',
    ink: '#241a12',
    'ink-soft': '#6b5238',
    'ink-strong': '#1d1710',
    staff: '#3a2e22',
    caption: '#2a2118',
    accent: '#7b4dff',
    'accent-ink': '#4b23c9',
    wrong: '#c8452f',
    'wood-a': '#e9c98f',
    'wood-b': '#cfa264',
    'wood-ink': '#4a3016',
    ebony: '#2a211a',
    bubble: '#2a2118',
    'bubble-ink': '#fff8ec',
    glass: 'rgba(24, 18, 44, .86)',
    'glass-hi': 'rgba(44, 34, 76, .92)',
    'glass-ink': '#fbf8f3',
    'glass-accent': '#a98bff',
    button: '#6d3cf0',
    'button-hi': '#9a7bff',
    'glass-photo': '#3a2f5c',
    alert: '#e86e5a',
    'alert-ink': '#ffd9d0',
    'glass-right': '#0f8045',
    'glass-right-ink': '#ffffff',
    'glass-wrong': '#c0213f',
    'glass-wrong-ink': '#ffffff',
    'backdrop-a': '#4a3628',
    'backdrop-b': '#241a14',
    'backdrop-c': '#160f0b',
    frame: '#f6efe4',
    'frame-glow-a': '#ffc496',
    'frame-glow-b': '#c4b0ff',
    'frame-glow-c': '#ffe2be',
    'frame-shade': '#503418',
  },
};

const STAGE_SCREENS = {
  wide: { minWidth: 900, minAspect: 1.15 },
  tall: { minWidth: 600 },
};

const STAGE_VARIANTS: WorkflowFile['layouts'][string]['variants'] = [
  {
    when: 'wide',
    columns: ['minmax(0, 1fr)'],
    rows: ['auto', 'minmax(0, 1fr)', 'auto'],
    areas: ['top', 'main', 'dock'],
  },
  {
    when: 'tall',
    columns: ['auto', 'minmax(0, 1fr)', 'auto'],
    rows: ['auto', 'minmax(0, 1fr)', 'auto'],
    areas: ['parts title exits', 'main main main', 'dock dock dock'],
    regions: { main: { width: 560 }, top: { regions: [] } },
  },
  {
    columns: ['minmax(0, 1fr)', 'auto'],
    rows: ['auto', 'auto', 'minmax(0, 1fr)', 'auto'],
    areas: ['title exits', 'parts parts', 'main main', 'dock dock'],
    regions: {
      title: { align: 'start' },
      main: { width: 420, zoom: [0.6, 1.2] },
      top: { regions: [] },
    },
  },
];

function commonStageControls(
  titleInputs: Record<string, string>,
  titleState?: Record<string, unknown>,
): WorkflowFile['controls'] {
  return {
    close: { needs: ['leave'], component: 'close' },
    menu: {
      needs: ['questions'],
      component: 'question-menu',
      inputs: { units: '$book.units', current: '$item.name' },
    },
    segments: { needs: ['parts'], component: 'part-switch' },
    title: {
      needs: ['title'],
      component: 'question-title',
      inputs: titleInputs,
      ...(titleState ? { state: titleState } : {}),
    },
  };
}

/** Synthetic lecture workflow using real stage, score and choice components. */
export const LECTURE_WORKFLOW: WorkflowFile = {
  summary: '测试用讲题流程：先听讲读谱，再试一试作答并总结。',
  grades: { from: 'grade-4', to: 'grade-8' },
  params: {
    title: { type: 'text', required: true },
    prompt: { type: 'text', required: true },
    'prompt-gloss': { type: 'text' },
    narration: { type: 'folder', required: true },
    score: { type: 'abc', required: true },
    lines: { type: 'map', of: 'speech', required: true },
    question: { type: 'answer-input', required: true },
    answer: { type: 'answers', required: true },
  },
  controls: {
    ...commonStageControls(
      { no: '$item.no', title: '$title', text: '$prompt', gloss: '$prompt-gloss' },
      { open: false },
    ),
    prev: { needs: ['back'], component: 'scene-prev' },
    narrator: {
      needs: ['narrate'],
      component: 'narration',
      inputs: { folder: '$narration', buttons: ['pause', 'rate'] },
    },
    next: { needs: ['forward'], component: 'scene-next' },
    replay: { needs: ['restart'], component: 'replay' },
    score: {
      needs: ['point'],
      uses: ['play', 'positions'],
      component: 'score',
      inputs: { abc: '$score', playable: true, short: true },
    },
    answer: {
      needs: ['answer', 'point'],
      uses: ['positions'],
      component: 'choice',
      inputs: '$question',
    },
  },
  screens: STAGE_SCREENS,
  layouts: {
    stage: {
      place: {
        close: 'close',
        menu: 'menu',
        parts: 'segments',
        title: 'title',
        prev: 'prev',
        narrator: 'narrator',
        next: 'next',
        replay: 'replay',
        score: 'score',
        answer: 'answer',
      },
      // `main` comes before `exits` and `top` so fixed/drop-down stage panels
      // (`question-menu`, `question-title`) paint above the main column.
      regions: {
        parts: { align: 'start' },
        title: { align: 'center' },
        main: {
          regions: ['score', 'answer'],
          flow: 'column',
          fit: 'contain',
          width: 760,
          zoom: [0.6, 1.4],
          overflow: 'wheel',
        },
        dock: {
          regions: ['prev', 'narrator', 'next', 'replay'],
          flow: 'row',
          grow: 'narrator',
        },
        exits: { regions: ['menu', 'close'], flow: 'row', align: 'end' },
        top: {
          regions: ['parts', 'title', 'menu', 'close'],
          flow: 'row',
          grow: 'title',
          shrink: 'parts',
        },
      },
      variants: STAGE_VARIANTS,
    },
  },
  scenes: {
    read: {
      title: '读题',
      layout: 'stage',
      place: { answer: null },
      steps: [
        { do: { control: 'narrator', call: 'narrate.say', with: '$lines.intro', wait: true } },
      ],
    },
    check: {
      title: '试一试',
      layout: 'stage',
      forward: 'done',
      steps: [
        {
          await: {
            control: 'answer',
            event: 'answer.given',
            accept: '$answer',
            right: [
              {
                do: { control: 'narrator', call: 'narrate.say', with: '$lines.finish', wait: true },
              },
            ],
            wrong: [
              {
                then: 'retry',
                steps: [
                  {
                    do: {
                      control: 'narrator',
                      call: 'narrate.say',
                      with: '$lines.retry',
                      wait: true,
                    },
                  },
                ],
              },
              { then: 'show' },
            ],
          },
        },
      ],
    },
  },
  sequence: [
    { scene: 'read', segment: '读题' },
    { scene: 'check', segment: '(a)' },
  ],
};

/** Synthetic practice workflow mirroring answer-sheet across wide, tablet and phone viewports. */
export const PRACTICE_WORKFLOW: WorkflowFile = {
  summary: '测试用练习流程：一次一个小题，提交后标出对错并弹出小题卡片。',
  grades: { from: 'grade-4', to: 'grade-8' },
  params: {
    title: { type: 'text', required: true },
    prompt: { type: 'text', required: true },
    'prompt-gloss': { type: 'text' },
    parts: {
      type: 'list',
      required: true,
      each: {
        tag: { type: 'text', required: true },
        material: { type: 'abc' },
        options: { type: 'answer-input', required: true },
        answer: { type: 'answers' },
      },
    },
  },
  controls: {
    ...commonStageControls({ no: '$item.no', title: '$title' }),
    sound: { needs: ['feedback'], component: 'feedback-sound' },
    prompt: {
      component: 'question-text',
      inputs: { text: '$prompt', gloss: '$prompt-gloss' },
    },
    material: {
      needs: ['point'],
      component: 'score',
      inputs: { abc: '$part.material', short: true },
    },
    answer: {
      needs: ['answer'],
      component: 'choice',
      inputs: '$part.options',
    },
    submit: { needs: ['submit'], component: 'submit-button' },
    card: {
      needs: ['card'],
      component: 'part-card',
      inputs: { no: '$item.no', title: '$title' },
    },
  },
  screens: STAGE_SCREENS,
  layouts: {
    sheet: {
      place: {
        close: 'close',
        menu: 'menu',
        parts: 'segments',
        title: 'title',
        sound: 'sound',
        prompt: 'prompt',
        material: 'material',
        answer: 'answer',
        submit: 'submit',
        card: 'card',
      },
      regions: {
        parts: { align: 'start' },
        title: { align: 'center' },
        main: {
          regions: ['prompt', 'material', 'answer'],
          flow: 'column',
          fit: 'contain',
          width: 760,
          zoom: [0.6, 1.5],
          overflow: 'wheel',
        },
        dock: { regions: ['submit'], flow: 'row', grow: 'submit', maxWidth: 760 },
        submit: { align: 'center' },
        exits: { regions: ['sound', 'menu', 'close'], flow: 'row', align: 'end' },
        top: {
          regions: ['parts', 'title', 'sound', 'menu', 'close'],
          flow: 'row',
          grow: 'title',
          shrink: 'parts',
        },
        card: { over: 'main' },
      },
      variants: STAGE_VARIANTS,
    },
  },
  scenes: {
    sheet: {
      title: '作答',
      layout: 'sheet',
      answer: { control: 'answer', accept: '$part.answer' },
    },
  },
  sequence: [
    {
      for: '$parts',
      as: 'part',
      segment: '$part.tag',
      sequence: [{ scene: 'sheet' }],
    },
  ],
};

function choiceInput(ids: readonly string[]) {
  return {
    shape: 'list',
    options: ids.map((id) => ({ id, parts: [{ text: id }], name: id })),
  };
}

export const LECTURE_DOC: ItemFile = {
  workflow: 'test-lecture',
  theme: 'etude',
  params: {
    title: '判断拍号',
    prompt: '为下面这一小节选出正确的拍号。',
    'prompt-gloss': 'Tick one box for the correct time signature of this bar.',
    narration: 'narration',
    score: 'X:1\nL:1/8\nK:C\nCDE FGA|',
    lines: {
      intro: '这一小节有六个八分音符，三个一组。',
      retry: '再数一数，三个八分音符为一拍。',
      finish: '答对了，每小节两拍附点四分音符，是六八拍。',
    },
    question: choiceInput(['3/4', '6/8', '2/4']),
    answer: '6/8',
  },
};

function practiceDoc(
  title: string,
  answers: readonly [string, string, string],
  redacted: boolean,
): ItemFile {
  const specs: Array<{ tag: string; abc: string; choices: readonly string[]; answer: string }> = [
    {
      tag: '(a)',
      abc: 'X:1\nL:1/8\nK:C\nCDE FGA|',
      choices: ['3/4', '6/8', '2/4'],
      answer: answers[0],
    },
    {
      tag: '(b)',
      abc: 'X:1\nL:1/4\nK:C\nC D E|',
      choices: ['3/4', '4/4', '6/8'],
      answer: answers[1],
    },
    {
      tag: '(c)',
      abc: 'X:1\nL:1/4\nK:C\nC D|',
      choices: ['2/4', '3/4', '6/8'],
      answer: answers[2],
    },
  ];
  return {
    workflow: 'answer-sheet',
    theme: 'etude',
    params: {
      title,
      prompt: '选出这一小节正确的拍号。',
      'prompt-gloss': 'Tick one box for the correct time signature.',
      parts: specs.map((spec) => ({
        tag: spec.tag,
        material: spec.abc,
        options: choiceInput(spec.choices),
        ...(redacted ? {} : { answer: spec.answer }),
      })),
    },
  };
}

/** Valid 50ms silent 8kHz mono PCM WAV buffer so narration audio decodes and ends quickly. */
export function silentWavBytes(): Uint8Array {
  const sampleRate = 8000;
  const pcmBytes = 800;
  const header = new Uint8Array(44 + pcmBytes);
  const view = new DataView(header.buffer);
  header.set(new TextEncoder().encode('RIFF'), 0);
  header.set(new TextEncoder().encode('WAVEfmt '), 8);
  header.set(new TextEncoder().encode('data'), 36);
  const fields: ReadonlyArray<readonly [number, number, 2 | 4]> = [
    [4, 36 + pcmBytes, 4],
    [16, 16, 4],
    [20, 1, 2],
    [22, 1, 2],
    [24, sampleRate, 4],
    [28, sampleRate * 2, 4],
    [32, 2, 2],
    [34, 16, 2],
    [40, pcmBytes, 4],
  ];
  for (const [offset, value, width] of fields) {
    if (width === 2) {
      view.setUint16(offset, value, true);
    } else {
      view.setUint32(offset, value, true);
    }
  }
  return header;
}

const NARRATION_MANIFEST = {
  'intro.wav': { path: 'lines.intro', text: '这一小节有六个八分音符，三个一组。' },
  'retry.wav': { path: 'lines.retry', text: '再数一数，三个八分音符为一拍。' },
  'finish.wav': { path: 'lines.finish', text: '答对了，每小节两拍附点四分音符，是六八拍。' },
};

const PRACTICE_ANSWERS: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map([
  [
    PRACTICE_ITEM_1,
    new Map([
      ['(a)', '6/8'],
      ['(b)', '3/4'],
      ['(c)', '2/4'],
    ]),
  ],
  [
    PRACTICE_ITEM_2,
    new Map([
      ['(a)', '6/8'],
      ['(b)', '3/4'],
      ['(c)', '2/4'],
    ]),
  ],
]);

export interface RecordedWrite {
  readonly method: string;
  readonly path: string;
  readonly body?: unknown;
}

/** Stateful in-memory backend for child and parent player MSW tests. */
export class FakeLessonBackend {
  readonly bookId = ABRSM_BOOK_ID;
  readonly familyId = LINYUE_FAMILY_ID;
  readonly versions = new Map<string, string>([
    [LECTURE_ITEM, TEST_HASH_A],
    [PRACTICE_ITEM_1, TEST_HASH_A],
    [PRACTICE_ITEM_2, TEST_HASH_B],
  ]);
  watched = false;
  readonly submitted = new Map<string, boolean>([
    [PRACTICE_ITEM_1, false],
    [PRACTICE_ITEM_2, false],
  ]);
  readonly results = new Map<string, Record<string, PracticePartResult>>([
    [PRACTICE_ITEM_1, { '(a)': 'none', '(b)': 'none', '(c)': 'none' }],
    [PRACTICE_ITEM_2, { '(a)': 'none', '(b)': 'none', '(c)': 'none' }],
  ]);

  offlineSubmissions = false;
  acquired = true;
  childAssigned = true;
  failNextItemLoad = false;

  readonly writes: RecordedWrite[] = [];
  readonly watchedItems: string[] = [];
  readonly submissions: Array<{ item: string; part: string; answers: Record<string, unknown> }> =
    [];
  readonly sessions: Array<{ id: string; item: string }> = [];
  readonly sessionPatches: Array<{ id: string; seconds: number }> = [];
  readonly fetchedItems: Array<{ role: 'child' | 'parent'; name: string; v: string | null }> = [];
  contentsRequests = 0;

  private sessionSeq = 0;

  contents(role: 'child' | 'parent'): BookContentsResponse {
    return {
      unlocked: true,
      units: [
        {
          number: 1,
          title: '判断拍号',
          free: true,
          locked: false,
          items: [
            {
              name: LECTURE_ITEM,
              kind: 'lecture',
              v: this.versions.get(LECTURE_ITEM) ?? TEST_HASH_A,
              watched: role === 'child' && this.watched,
            },
            this.practiceEntry(PRACTICE_ITEM_1, role, TEST_HASH_A),
            this.practiceEntry(PRACTICE_ITEM_2, role, TEST_HASH_B),
          ],
        },
      ],
      components: ['piano', 'sound', 'abcjs'],
    };
  }

  payload(name: string, role: 'child' | 'parent'): LessonItemResponse | null {
    const files = `/api/books/${this.bookId}/items/${name}/files/`;
    if (name === LECTURE_ITEM) {
      return { item: LECTURE_DOC, workflow: LECTURE_WORKFLOW, theme: ETUDE_THEME, files };
    }
    if (name === PRACTICE_ITEM_1 || name === PRACTICE_ITEM_2) {
      return {
        item: practiceDoc('判断拍号', ['6/8', '3/4', '2/4'], role === 'child'),
        workflow: PRACTICE_WORKFLOW,
        theme: ETUDE_THEME,
        files,
      };
    }
    return null;
  }

  score(item: string, part: string, answers: Record<string, unknown>): PracticeSubmissionResponse {
    const expected = PRACTICE_ANSWERS.get(item)?.get(part) ?? '6/8';
    const given = answers[''];
    const answered = typeof given === 'string' && given !== '';
    const right = answered && given === expected;
    const result: PracticePartResult = !answered ? 'none' : right ? 'right' : 'wrong';
    this.submitted.set(item, true);
    const map = this.results.get(item);
    if (map) {
      map[part] = result;
    }
    return {
      result,
      points: [{ id: '', right, correct: expected }],
    };
  }

  nextSessionId(): string {
    this.sessionSeq += 1;
    return `00000000-0000-4000-8000-${String(this.sessionSeq).padStart(12, '0')}`;
  }

  private practiceEntry(
    name: string,
    role: 'child' | 'parent',
    fallbackVersion: string,
  ): PracticeContentItem {
    const map = this.results.get(name);
    const parts = PART_TAGS.map((tag) => ({
      tag,
      result: role === 'child' && map ? map[tag] : ('none' as const),
    }));
    return {
      name,
      kind: 'practice',
      v: this.versions.get(name) ?? fallbackVersion,
      submitted: role === 'child' && (this.submitted.get(name) ?? false),
      parts,
    };
  }
}

function respondItem(
  backend: FakeLessonBackend,
  role: 'child' | 'parent',
  name: string,
  url: string,
): Response {
  const v = new URL(url).searchParams.get('v');
  backend.fetchedItems.push({ role, name, v });
  if (role === 'child' && !backend.childAssigned) {
    return HttpResponse.json(errorBody('book_not_found'), { status: 404 });
  }
  if (role === 'parent' && !backend.acquired) {
    return HttpResponse.json(errorBody('book_not_acquired'), { status: 409 });
  }
  if (backend.failNextItemLoad) {
    backend.failNextItemLoad = false;
    return HttpResponse.json(errorBody('internal'), { status: 500 });
  }
  if (v !== backend.versions.get(name)) {
    return HttpResponse.json(errorBody('item_not_found'), { status: 404 });
  }
  const body = backend.payload(name, role);
  return body
    ? HttpResponse.json(body)
    : HttpResponse.json(errorBody('item_not_found'), { status: 404 });
}

function respondNarration(
  backend: FakeLessonBackend,
  name: string,
  url: string,
  makeOk: () => Response,
): Response {
  const v = new URL(url).searchParams.get('v');
  if (v !== backend.versions.get(name)) {
    return HttpResponse.json(errorBody('not_found'), { status: 404 });
  }
  return makeOk();
}

function childWriteHandlers(backend: FakeLessonBackend): HttpHandler[] {
  return [
    http.post(
      `/api/child/books/${backend.bookId}/items/:name/parts/:tag/submission`,
      async ({ params, request }) => {
        const body = (await request.json()) as PracticeSubmissionRequest;
        const item = String(params['name']);
        const part = String(params['tag']);
        backend.writes.push({ method: 'POST', path: new URL(request.url).pathname, body });
        if (backend.offlineSubmissions) return HttpResponse.error();
        if (!backend.childAssigned) {
          return HttpResponse.json(errorBody('book_not_found'), { status: 404 });
        }
        backend.submissions.push({ item, part, answers: body.answers });
        return HttpResponse.json(backend.score(item, part, body.answers));
      },
    ),
    http.put(`/api/child/books/${backend.bookId}/items/:name/watched`, ({ params, request }) => {
      const item = String(params['name']);
      backend.writes.push({ method: 'PUT', path: new URL(request.url).pathname });
      if (!backend.childAssigned) {
        return HttpResponse.json(errorBody('book_not_found'), { status: 404 });
      }
      backend.watched = true;
      backend.watchedItems.push(item);
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`/api/child/books/${backend.bookId}/items/:name/sessions`, ({ params, request }) => {
      const item = String(params['name']);
      backend.writes.push({ method: 'POST', path: new URL(request.url).pathname });
      if (!backend.childAssigned) {
        return HttpResponse.json(errorBody('book_not_found'), { status: 404 });
      }
      const id = backend.nextSessionId();
      backend.sessions.push({ id, item });
      return HttpResponse.json({ id }, { status: 201 });
    }),
    http.patch('/api/child/study-sessions/:id', async ({ params, request }) => {
      const id = String(params['id']);
      const body = (await request.json()) as UpdateStudySessionRequest;
      backend.writes.push({ method: 'PATCH', path: new URL(request.url).pathname, body });
      backend.sessionPatches.push({ id, seconds: body.seconds });
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}

function readAndAssetHandlers(backend: FakeLessonBackend, wav: Uint8Array): HttpHandler[] {
  return [
    http.get(`/api/child/books/${backend.bookId}/contents`, () => {
      backend.contentsRequests += 1;
      if (!backend.childAssigned) {
        return HttpResponse.json(errorBody('book_not_found'), { status: 404 });
      }
      return HttpResponse.json(backend.contents('child'));
    }),
    http.get(`/api/child/books/${backend.bookId}/items/:name`, ({ params, request }) =>
      respondItem(backend, 'child', String(params['name']), request.url),
    ),
    http.get(`/api/families/${backend.familyId}/books/${backend.bookId}/contents`, () => {
      backend.contentsRequests += 1;
      return HttpResponse.json(backend.contents('parent'));
    }),
    http.get(
      `/api/families/${backend.familyId}/books/${backend.bookId}/items/:name`,
      ({ params, request }) => respondItem(backend, 'parent', String(params['name']), request.url),
    ),
    http.get(
      `/api/books/${backend.bookId}/items/:name/files/narration/manifest.json`,
      ({ params, request }) =>
        respondNarration(backend, String(params['name']), request.url, () =>
          HttpResponse.json(NARRATION_MANIFEST),
        ),
    ),
    http.get(
      `/api/books/${backend.bookId}/items/:name/files/narration/:clip`,
      ({ params, request }) =>
        respondNarration(
          backend,
          String(params['name']),
          request.url,
          () => new HttpResponse(wav, { headers: { 'Content-Type': 'audio/wav' } }),
        ),
    ),
  ];
}

/** Registers MSW handlers for child player, parent preview and item asset files. */
export function stubLessonBackend(backend = new FakeLessonBackend()): FakeLessonBackend {
  worker.use(...readAndAssetHandlers(backend, silentWavBytes()), ...childWriteHandlers(backend));
  return backend;
}

function secondBookFixture(
  bookId: string,
  role: 'child' | 'parent',
): { contents: BookContentsResponse; payload: LessonItemResponse } {
  return {
    contents: {
      unlocked: true,
      units: [
        {
          number: 1,
          title: '第二册拍号',
          free: true,
          locked: false,
          items: [
            {
              name: PRACTICE_ITEM_1,
              kind: 'practice',
              v: TEST_HASH_A,
              submitted: false,
              parts: [{ tag: '(a)', result: 'none' }],
            },
          ],
        },
      ],
      components: ['sound', 'abcjs'],
    },
    payload: {
      item: {
        workflow: 'answer-sheet',
        theme: 'etude',
        params: {
          title: '第二册拍号',
          prompt: '选出第二册的拍号。',
          parts: [
            {
              tag: '(a)',
              material: 'X:1\nL:1/8\nK:C\nCDE FGA BCD|',
              options: choiceInput(['9/8', '12/8']),
              ...(role === 'parent' ? { answer: '9/8' } : {}),
            },
          ],
        },
      },
      workflow: PRACTICE_WORKFLOW,
      theme: ETUDE_THEME,
      files: `/api/books/${bookId}/items/${PRACTICE_ITEM_1}/files/`,
    },
  };
}

/** Registers MSW handlers for a second book containing `PRACTICE_ITEM_1` with distinct title and options. */
export function stubSecondBookPractice(
  bookId: string,
  role: 'child' | 'parent',
): { readonly submissions: string[] } {
  const submissions: string[] = [];
  const prefix =
    role === 'child'
      ? `/api/child/books/${bookId}`
      : `/api/families/${LINYUE_FAMILY_ID}/books/${bookId}`;
  const { contents, payload } = secondBookFixture(bookId, role);
  const handlers: HttpHandler[] = [
    http.get(`${prefix}/contents`, () => HttpResponse.json(contents)),
    http.get(`${prefix}/items/${PRACTICE_ITEM_1}`, () => HttpResponse.json(payload)),
  ];
  if (role === 'child') {
    handlers.push(
      http.post(`${prefix}/items/${PRACTICE_ITEM_1}/parts/:tag/submission`, ({ params }) => {
        submissions.push(String(params['tag']));
        return HttpResponse.json({
          result: 'right',
          points: [{ id: '', right: true, correct: '9/8' }],
        });
      }),
      http.post(`${prefix}/items/:name/sessions`, () =>
        HttpResponse.json({ id: '00000000-0000-4000-8000-000000000099' }, { status: 201 }),
      ),
    );
  }
  worker.use(...handlers);
  return { submissions };
}

/** Creates a manually resolvable promise for deterministic async unit tests. */
export function deferred<T>(): {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** Switches from the open lecture to practice 1 after bumping its version hash and asserts a fresh-hash fetch. */
export async function expectStaleRefreshToPractice1(
  backend: FakeLessonBackend,
  role: 'child' | 'parent',
  readyButtonLabel: string,
): Promise<void> {
  backend.versions.set(PRACTICE_ITEM_1, TEST_HASH_FRESH);
  await userEvent.click(screen.getByRole('button', { name: '换一道题' }));
  await userEvent.click(screen.getByRole('button', { name: /练习 1/ }));
  expect(
    await screen.findByRole('button', { name: readyButtonLabel }, { timeout: 10_000 }),
  ).toBeTruthy();
  expect(
    backend.fetchedItems.some(
      (entry) =>
        entry.role === role && entry.name === PRACTICE_ITEM_1 && entry.v === TEST_HASH_FRESH,
    ),
  ).toBe(true);
}

/** Confirms a modal dialog by clicking its action button and waits for the expected route URL. */
export async function confirmDialogAndExpectUrl(
  dialogName: string,
  buttonLabel: string,
  router: Router,
  expectedUrl: string,
): Promise<void> {
  const dialog = await screen.findByRole('dialog', { name: dialogName });
  await userEvent.click(within(dialog).getByRole('button', { name: buttonLabel }));
  await vi.waitFor(() => {
    expect(router.url).toBe(expectedUrl);
  });
}

/** Resets module-level mute in `feedback-sound` between tests when that component has been loaded. */
export function resetFeedbackSoundMute(): void {
  const create = lessonComponents.get('feedback-sound')?.create;
  if (!create) {
    return;
  }
  const host = document.createElement('div');
  const instance = create(
    host,
    {},
    {
      mode: 'practice',
      moveMs: 0,
      swap: (change: () => void) => {
        change();
      },
      lift: () => undefined,
    },
  );
  instance.call('feedback.set', { muted: false });
  instance.stop();
}

/**
 * Verifies that no ancestor of a `position: fixed` element creates a new
 * containing block via CSS `transform`, `filter`, `perspective` or
 * `will-change: transform` (pre-pr-todo.md).
 */
export function expectNoTransformedAncestor(element: HTMLElement): void {
  let ancestor = element.parentElement;
  while (ancestor !== null) {
    const style = getComputedStyle(ancestor);
    expect(style.transform).toBe('none');
    expect(style.filter).toBe('none');
    expect(style.perspective).toBe('none');
    expect(style.willChange).not.toContain('transform');
    ancestor = ancestor.parentElement;
  }
}

/** Waits for any `<img>` elements on the page to finish loading before MSW handlers reset. */
export async function waitForImages(): Promise<void> {
  await Promise.all(Array.from(document.images, (image) => image.decode().catch(() => undefined)));
}

/** Prevents headless Chromium from entering OS fullscreen so viewport resizing for screenshots stays allowed. */
export function stubRequestFullscreen(): MockInstance<() => Promise<void>> {
  return vi.spyOn(document.documentElement, 'requestFullscreen').mockResolvedValue(undefined);
}

/** Asserts the retired 准备好了 / 开始 interstitial never appears. */
export function expectNoStartScreen(): void {
  expect(screen.queryByText('准备好了')).toBeNull();
  expect(screen.queryByRole('button', { name: '开始' })).toBeNull();
}

const STAGE_RELAYOUT_SETTLE_MS = 350;

/**
 * Waits past StageLayout's 220 ms resize relayout timer, then triggers a clean
 * full-stage paint pass so deferred non-fluid control redraws (such as `choice`
 * replacing a transformed option tile) do not leave Chromium's software
 * compositor with a partial-tile rasterization diff against full-frame baselines.
 */
export async function waitForStageRelayout(): Promise<void> {
  await nextFrames();
  await new Promise<void>((resolve) => {
    setTimeout(resolve, STAGE_RELAYOUT_SETTLE_MS);
  });
  await nextFrames();
  const stage = document.querySelector<HTMLElement>('.lx-stage');
  if (stage !== null) {
    stage.style.visibility = 'hidden';
    await nextFrames();
    stage.style.visibility = '';
    await nextFrames();
  }
}

/**
 * Clicks `target` and verifies synchronous fullscreen request + audio unlock
 * (either via `Sound.unlock()` if loaded, or via `LessonPlaybackBoot.context`).
 */
export async function clickEntryAndExpectBoot(
  target: HTMLElement,
  requestFullscreenSpy: MockInstance<() => Promise<void>>,
  expectedFullscreenCalls: number,
): Promise<void> {
  const globals = globalThis as {
    Sound?: { unlock: () => void };
    LessonPlaybackBoot?: LessonPlaybackBoot;
  };
  const soundUnlockSpy =
    typeof globals.Sound?.unlock === 'function' ? vi.spyOn(globals.Sound, 'unlock') : null;
  await userEvent.click(target);
  expect(requestFullscreenSpy).toHaveBeenCalledTimes(expectedFullscreenCalls);
  if (soundUnlockSpy !== null) {
    expect(soundUnlockSpy).toHaveBeenCalled();
    soundUnlockSpy.mockRestore();
  } else {
    expect(globals.LessonPlaybackBoot?.context).toBeInstanceOf(AudioContext);
  }
}

/**
 * Verifies clicking `target` degrades silently when `requestFullscreen`
 * rejects or is absent (e.g. iOS Safari), restoring `requestFullscreenSpy`.
 */
export async function expectFullscreenDegradesSilently(
  target: HTMLElement,
  requestFullscreenSpy: MockInstance<() => Promise<void>>,
): Promise<MockInstance<() => Promise<void>>> {
  requestFullscreenSpy.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'));
  await expect(userEvent.click(target)).resolves.toBeUndefined();

  requestFullscreenSpy.mockRestore();
  const originalDescriptor = Object.getOwnPropertyDescriptor(
    document.documentElement,
    'requestFullscreen',
  );
  Object.defineProperty(document.documentElement, 'requestFullscreen', {
    value: undefined,
    configurable: true,
  });
  try {
    await expect(userEvent.click(target)).resolves.toBeUndefined();
  } finally {
    if (originalDescriptor) {
      Object.defineProperty(document.documentElement, 'requestFullscreen', originalDescriptor);
    } else {
      Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
    }
  }
  return stubRequestFullscreen();
}

/** Pauses any silent boot audio and clears `globalThis.LessonPlaybackBoot` between tests. */
export function resetPlaybackBoot(): void {
  const globals = globalThis as { LessonPlaybackBoot?: LessonPlaybackBoot };
  const boot = globals.LessonPlaybackBoot;
  if (boot === undefined) {
    return;
  }
  boot.media?.pause();
  for (const spare of boot.spares) {
    spare.pause();
  }
  void boot.context?.close().catch(() => undefined);
  delete globals.LessonPlaybackBoot;
}

/** Restores the fullscreen spy, clears playback boot and `feedback-sound` mute state, and waits for images to decode. */
export async function cleanupLessonPlayerTest(
  requestFullscreenSpy: MockInstance<() => Promise<void>>,
): Promise<void> {
  requestFullscreenSpy.mockRestore();
  resetPlaybackBoot();
  resetFeedbackSoundMute();
  await waitForImages();
}
