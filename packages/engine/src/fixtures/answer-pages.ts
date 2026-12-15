import type { WorkflowFile } from '@thinklet/contracts';

// A practice workflow written only for the engine's tests: one page for
// each part, answered on one placeholder, either with one answer for the
// part or with a row of points. The rules under test know none of its
// names.

export const answerPages: WorkflowFile = {
  summary: '测试用的练习流程：一页一个小题，选一个，或者给每个框打记号。',
  grades: { from: 'grade-3', to: 'grade-5' },
  params: {
    title: { type: 'text', required: true },
    parts: {
      type: 'list',
      required: true,
      each: {
        tag: { type: 'text', required: true },
        sheet: { type: 'sketch' },
        options: { type: 'pick-input' },
        answer: { type: 'answers' },
        points: {
          type: 'list',
          each: { item: {}, answer: { type: 'answers', required: true } },
        },
      },
    },
  },
  controls: {
    picker: { needs: ['answer'], inputs: '$part.options' },
    submit: { needs: ['submit'], component: 'hand-in' },
    card: { needs: ['card'], component: 'tally', inputs: { title: '$title' } },
  },
  layouts: {
    page: {
      place: { main: 'picker', foot: 'submit', card: 'card' },
      regions: { card: { over: 'main' } },
      variants: [
        { columns: ['minmax(0, 1fr)'], rows: ['minmax(0, 1fr)', 'auto'], areas: ['main', 'foot'] },
      ],
    },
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

/** A practice's parameters: a part with one point and two accepted answers, a part with a row of three points. */
export const answerParams = {
  title: '选一选',
  parts: [
    { tag: '(a)', sheet: 'one-two', options: { choices: ['A', 'B'] }, answer: ['B', 'b'] },
    {
      tag: '(b)',
      options: { boxes: 3 },
      points: [{ item: 0, answer: ['tick'] }, { item: 1, answer: ['cross'] }, { answer: [3] }],
    },
  ],
};
