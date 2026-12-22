import type { PracticeSubmissionResponse } from '@thinklet/contracts';
import { deferred } from '../../../testing/lesson-player';
import { ApiError } from '../../core/api';
import {
  PracticeSubmissionQueue,
  type QueuedPracticeSubmission,
} from './practice-submission-queue';

function entry(part: string): QueuedPracticeSubmission {
  return { bookId: 'b1', item: 'practice-1', part, answers: { '': '6/8' } };
}

function okResponse(): PracticeSubmissionResponse {
  return { result: 'right', points: [{ id: '', right: true, correct: '6/8' }] };
}

function createHarness(
  send: (item: QueuedPracticeSubmission) => Promise<PracticeSubmissionResponse>,
) {
  const scored: string[] = [];
  const offlineChanges: boolean[] = [];
  const onBookGone = vi.fn();
  const queue = new PracticeSubmissionQueue({
    send,
    onScored: (item) => scored.push(item.part),
    onOfflineChange: (offline) => offlineChanges.push(offline),
    onBookGone,
  });
  return { queue, scored, offlineChanges, onBookGone };
}

describe('PracticeSubmissionQueue', () => {
  it('delivers submissions in order and updates scored outcomes', async () => {
    const sent: string[] = [];
    const { queue, scored, offlineChanges } = createHarness(async (item) => {
      sent.push(item.part);
      return Promise.resolve(okResponse());
    });

    queue.enqueue(entry('(a)'));
    queue.enqueue(entry('(b)'));
    await vi.waitFor(() => {
      expect(scored).toEqual(['(a)', '(b)']);
    });
    expect(sent).toEqual(['(a)', '(b)']);
    expect(offlineChanges).toEqual([]);
    expect(queue.pendingCount).toBe(0);
    queue.destroy();
  });

  it('marks offline on network failure, keeps queued items, and flushes on online and retry', async () => {
    let fail = true;
    const { queue, scored, offlineChanges } = createHarness(async () => {
      if (fail) {
        throw new ApiError(0, 'network');
      }
      return Promise.resolve(okResponse());
    });

    queue.enqueue(entry('(a)'));
    await vi.waitFor(() => {
      expect(offlineChanges).toEqual([true]);
    });
    expect(queue.pendingCount).toBe(1);

    queue.enqueue(entry('(b)'));
    await vi.waitFor(() => {
      expect(queue.pendingCount).toBe(2);
    });

    // Retry while still offline keeps items queued.
    queue.retry();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(scored).toEqual([]);
    expect(queue.pendingCount).toBe(2);

    // Coming back online automatically flushes every queued part.
    fail = false;
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => {
      expect(scored).toEqual(['(a)', '(b)']);
    });
    expect(offlineChanges).toEqual([true, false]);
    expect(queue.pendingCount).toBe(0);
    queue.destroy();
  });

  it('notifies bookGone on 404 book_not_found and clears the queue', async () => {
    const { queue, onBookGone } = createHarness(() =>
      Promise.reject(new ApiError(404, 'book_not_found')),
    );

    queue.enqueue(entry('(a)'));
    await vi.waitFor(() => {
      expect(onBookGone).toHaveBeenCalledTimes(1);
    });
    expect(queue.pendingCount).toBe(0);
    queue.destroy();
  });

  it('drops invalid entries without stalling and ignores stale responses after reset', async () => {
    const first = deferred<PracticeSubmissionResponse>();
    const { queue, scored } = createHarness((item) => {
      if (item.part === '(a)') {
        return first.promise;
      }
      if (item.part === '(bad)') {
        return Promise.reject(new ApiError(400, 'invalid_request'));
      }
      return Promise.resolve(okResponse());
    });

    queue.enqueue(entry('(a)'));
    queue.reset();
    first.resolve(okResponse());
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(scored).toEqual([]);

    queue.enqueue(entry('(bad)'));
    queue.enqueue(entry('(c)'));
    await vi.waitFor(() => {
      expect(scored).toEqual(['(c)']);
    });
    queue.destroy();
  });
});
