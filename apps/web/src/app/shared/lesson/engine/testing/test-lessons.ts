import type { ControlSpec, ItemFile, LayoutSpec, WorkflowFile } from '@thinklet/contracts';
import type { BookUnitContext } from '@thinklet/engine';

// A lecture and a practice written only for the engine's tests, as the
// browser receives them from the backend: plain objects, never YAML. The
// engine knows none of their names; that they run to the end without a
// line of the engine written for them is what the tests show.

/** The navigation every test lesson has, each in a region of its own, and a title that shows the book. */
const NAVIGATION: Record<string, ControlSpec> = {
  back: { needs: ['back'], component: 'test-back' },
  forward: { needs: ['forward'], component: 'test-forward' },
  parts: { needs: ['parts'], component: 'test-parts' },
  leave: { needs: ['leave'], component: 'test-leave' },
  title: {
    needs: ['title'],
    component: 'test-title',
    inputs: { title: '$title', units: '$book.units' },
  },
};

/** A layout with a top row, a main area with a side, a bottom row, and a cover over the main area. */
function stageLayout(place: Record<string, string>): LayoutSpec {
  return {
    place,
    regions: { cover: { over: 'main' } },
    variants: [
      {
        columns: ['auto', 'minmax(0, 1fr)', 'auto'],
        rows: ['auto', 'minmax(0, 1fr)', 'auto'],
        areas: ['tabs title close', 'prev main side', 'foot foot next'],
      },
    ],
  };
}

/**
 * A lecture: read the title, then for each mark say its line while the
 * answer control steps aside, draw the mark and, where the mark has an
 * answer, ask the child for it. A first wrong answer gets a hint and
 * another try; a second one is shown the answer.
 */
export const testLectureWorkflow: WorkflowFile = {
  summary: '测试用的讲题流程：先读题，再一个一个地画记号，有答案的记号请孩子作答。',
  grades: { from: 'grade-1', to: 'grade-2' },
  params: {
    title: { type: 'text', required: true },
    marks: {
      type: 'list',
      required: true,
      each: {
        id: { type: 'text', required: true },
        line: { type: 'text', required: true },
        answer: { type: 'answers' },
      },
    },
  },
  controls: {
    narrator: { needs: ['narrate'], component: 'test-narrator' },
    board: { needs: ['show'], component: 'test-board', inputs: { title: '$title' } },
    answer: { needs: ['answer'], component: 'test-answer', inputs: { title: '$title' } },
    restart: { needs: ['restart'], component: 'test-restart' },
    ...NAVIGATION,
  },
  layouts: {
    stage: stageLayout({
      tabs: 'parts',
      title: 'title',
      close: 'leave',
      prev: 'back',
      main: 'board',
      side: 'answer',
      foot: 'narrator',
      next: 'forward',
      cover: 'restart',
    }),
  },
  scenes: {
    read: {
      title: '读题',
      layout: 'stage',
      steps: [
        { do: { control: 'narrator', call: 'narrate.say', with: '$title', wait: true } },
        { do: { control: 'board', call: 'show.mark', with: 'title' } },
      ],
    },
    draw: {
      title: '画记号',
      layout: 'stage',
      steps: [
        {
          together: [
            { do: { control: 'narrator', call: 'narrate.say', with: '$mark.line', wait: true } },
            { exit: 'answer' },
          ],
        },
        { enter: 'answer' },
        { do: { control: 'board', call: 'show.mark', with: '$mark.id' } },
      ],
    },
    ask: {
      title: '请你答',
      layout: 'stage',
      forward: 'done',
      steps: [
        {
          await: {
            control: 'answer',
            event: 'answer.given',
            accept: '$mark.answer',
            right: [{ do: { control: 'board', call: 'show.mark', with: 'right' } }],
            wrong: [
              {
                steps: [{ do: { control: 'board', call: 'show.mark', with: 'hint' } }],
                then: 'retry',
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
    {
      for: '$marks',
      as: 'mark',
      segment: '$mark.id',
      sequence: ['draw', { scene: 'ask', when: { has: '$mark.answer' } }],
    },
  ],
};

/** A lecture's item: three marks, the second asked for. Its scenes: read, 甲, 乙, ask 乙, 丙. */
export const testLecture: ItemFile = {
  workflow: 'test-lecture',
  theme: 'test',
  params: {
    title: '画一画',
    marks: [
      { id: '甲', line: '先画甲' },
      { id: '乙', line: '再画乙', answer: ['3'] },
      { id: '丙', line: '最后画丙' },
    ],
  },
};

/** A practice: one page for each part, answered with one answer or a row of points. */
export const testPracticeWorkflow: WorkflowFile = {
  summary: '测试用的练习流程：一页一个小题，选一个，或者给每个框写一个。',
  grades: { from: 'grade-3', to: 'grade-5' },
  params: {
    title: { type: 'text', required: true },
    parts: {
      type: 'list',
      required: true,
      each: {
        tag: { type: 'text', required: true },
        answer: { type: 'answers' },
        points: {
          type: 'list',
          each: { item: {}, answer: { type: 'answers', required: true } },
        },
      },
    },
  },
  controls: {
    picker: { needs: ['answer'], component: 'test-answer', inputs: { tag: '$part.tag' } },
    submit: { needs: ['submit'], component: 'test-submit' },
    card: { needs: ['card'], component: 'test-card' },
    feedback: { needs: ['feedback'], component: 'test-feedback' },
    ...NAVIGATION,
  },
  layouts: {
    page: stageLayout({
      tabs: 'parts',
      title: 'title',
      close: 'leave',
      prev: 'back',
      main: 'picker',
      side: 'submit',
      next: 'forward',
      cover: 'card',
    }),
  },
  scenes: {
    page: {
      title: '作答',
      layout: 'page',
      answer: { control: 'picker', accept: '$part.answer', points: '$part.points' },
    },
  },
  sequence: [{ for: '$parts', as: 'part', segment: '$part.tag', sequence: ['page'] }],
};

/** A practice's item: a part with one answer, a part with two points, a part with one answer. */
export const testPractice: ItemFile = {
  workflow: 'test-practice',
  theme: 'test',
  params: {
    title: '填一填',
    parts: [
      { tag: '1', answer: ['A'] },
      {
        tag: '2',
        points: [
          { item: 0, answer: ['x'] },
          { item: 1, answer: ['y'] },
        ],
      },
      { tag: '3', answer: ['C'] },
    ],
  },
};

/** The test book: one unit holding the test lecture, with the progress a page gives it. */
export function testBook(progress: unknown): BookUnitContext[] {
  return [{ no: '1', items: [{ name: 'test-lecture', kind: 'lecture', no: '1', progress }] }];
}
