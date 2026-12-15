import type { Step, WorkflowFile } from '@thinklet/contracts';
import { withReducedMotion } from '../../../../testing/reduced-motion';
import { createProcess, LectureProcess, PracticeProcess } from './index';
import { closeLessons, goOn, openLecture, type OpenLesson } from './testing/open-lesson';
import { TestBench } from './testing/test-components';
import {
  testLecture,
  testLectureWorkflow,
  testPractice,
  testPracticeWorkflow,
} from './testing/test-lessons';
import { TEST_THEME } from './testing/test-stage';

// What a lecture and a practice share: preparing, the steps of a scene,
// going back to where a value came up, and what the page hears.

/** The test lecture with other steps in its first scene. */
function withRead(steps: Step[]): WorkflowFile {
  const read = { title: '读题', layout: 'stage', steps };
  return { ...testLectureWorkflow, scenes: { ...testLectureWorkflow.scenes, read } };
}

function partOf(lecture: OpenLesson<LectureProcess>): unknown {
  return (lecture.control('test-parts').last('parts.set') as { current: number }).current;
}

withReducedMotion();
afterEach(closeLessons);

describe('a course', () => {
  it('lets each component prepare what its inputs name, each set of inputs once', async () => {
    const bench = new TestBench();
    const lecture = createProcess('lecture', {
      item: testLecture,
      workflow: testLectureWorkflow,
      theme: TEST_THEME,
      name: 'test-lecture',
      registry: bench.registry,
    });
    const progress: Array<[number | null, string]> = [];
    await lecture.prepare((fraction, text) => progress.push([fraction, text]));
    expect(lecture).toBeInstanceOf(LectureProcess);
    expect(bench.prepared).toEqual([{ title: '画一画' }]);
    expect(progress).toEqual([[1, 'board']]);
  });

  it('is ready at once when nothing it shows needs preparing', async () => {
    const practice = createProcess('practice', {
      item: testPractice,
      workflow: testPracticeWorkflow,
      theme: TEST_THEME,
      name: 'test-practice',
      registry: new TestBench().registry,
      role: 'parent',
    });
    const progress: Array<[number | null, string]> = [];
    await practice.prepare((fraction, text) => progress.push([fraction, text]));
    expect(practice).toBeInstanceOf(PracticeProcess);
    expect(progress).toEqual([[1, '']]);
  });

  it('goes back to the scene where a value came up when a control asks', async () => {
    const lecture = openLecture();
    lecture.bench.instant = true;
    while (partOf(lecture) !== 2) await goOn(lecture);
    lecture.press('test-board', 'go.origin', { ref: 'marks.0.line' });
    expect(partOf(lecture)).toBe(1);
    expect(lecture.control('test-board').marks).toEqual(['title']);
    lecture.press('test-board', 'go.origin', { ref: 'nowhere' });
    expect(partOf(lecture)).toBe(1);
  });

  it('hands a command the place on screen it is reached from', async () => {
    const lecture = openLecture({
      workflow: withRead([
        { do: { control: 'board', call: 'show.mark', with: 'from', from: 'answer' } },
      ]),
    });
    await vi.waitFor(() => {
      expect(lecture.control('test-board').marks).toEqual(['from']);
    });
    const [call] = lecture.control('test-board').calls;
    expect(call?.context).toMatchObject({
      hurry: false,
      ref: null,
      from: { left: expect.any(Number) as unknown, width: expect.any(Number) as unknown },
    });
  });

  it('tells the page what went wrong on stage', async () => {
    const workflow = withRead([{ do: { control: 'board', call: 'show.fail' } }]);
    const lecture = openLecture({ workflow });
    await vi.waitFor(() => {
      expect(lecture.events).toEqual([{ type: 'problem', text: '画不出来' }]);
    });
  });

  it('stops telling a listener that stopped listening, and takes its stage away when closed', () => {
    const lecture = openLecture();
    const heard: unknown[] = [];
    const stop = lecture.process.on((event) => heard.push(event));
    stop();
    lecture.press('test-leave', 'leave.press');
    expect(heard).toEqual([]);
    const control = lecture.control('test-board');
    lecture.process.destroy();
    expect(control.element.isConnected).toBe(false);
    lecture.press('test-leave', 'leave.press');
    expect(lecture.events).toEqual([{ type: 'leave' }]);
  });
});
