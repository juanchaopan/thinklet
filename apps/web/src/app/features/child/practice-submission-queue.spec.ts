import type { PracticeSubmissionResponse } from '@thinklet/contracts';
import { deferred } from '../../../testing/lesson-player';
import { ApiError } from '../../core/api';
import {
  PracticeSubmissionQueue,
  type InvalidSubmissionCode,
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
  const onUnitLocked = vi.fn();
  const invalid: Array<{ part: string; code: InvalidSubmissionCode }> = [];
  const queue = new PracticeSubmissionQueue({
    send,
    onScored: (item) => scored.push(item.part),
    onOfflineChange: (offline) => offlineChanges.push(offline),
    onBookGone,
    onUnitLocked,
    onItemInvalid: (item, code) => invalid.push({ part: item.part, code }),
  });
  return { queue, scored, offlineChanges, onBookGone, onUnitLocked, invalid };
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

  it('notifies onUnitLocked on 403 unit_locked and clears the queue without marking offline', async () => {
    const { queue, onUnitLocked, offlineChanges } = createHarness(() =>
      Promise.reject(new ApiError(403, 'unit_locked')),
    );

    queue.enqueue(entry('(a)'));
    await vi.waitFor(() => {
      expect(onUnitLocked).toHaveBeenCalledTimes(1);
    });
    expect(queue.pendingCount).toBe(0);
    expect(offlineChanges).toEqual([]);
    queue.destroy();
  });

  it('notifies onItemInvalid and clears remaining submissions on item_not_found and invalid_request', async () => {
    const sent: string[] = [];
    const { queue, scored, invalid } = createHarness((item) => {
      sent.push(item.part);
      if (item.part === '(missing)') {
        return Promise.reject(new ApiError(404, 'item_not_found'));
      }
      if (item.part === '(bad)') {
        return Promise.reject(new ApiError(400, 'invalid_request'));
      }
      return Promise.resolve(okResponse());
    });

    queue.enqueue(entry('(missing)'));
    queue.enqueue(entry('(after-missing)'));
    await vi.waitFor(() => {
      expect(invalid).toEqual([{ part: '(missing)', code: 'item_not_found' }]);
    });
    expect(queue.pendingCount).toBe(0);
    expect(sent).toEqual(['(missing)']);
    expect(scored).toEqual([]);

    queue.enqueue(entry('(bad)'));
    queue.enqueue(entry('(after-bad)'));
    await vi.waitFor(() => {
      expect(invalid).toEqual([
        { part: '(missing)', code: 'item_not_found' },
        { part: '(bad)', code: 'invalid_request' },
      ]);
    });
    expect(queue.pendingCount).toBe(0);
    expect(sent).toEqual(['(missing)', '(bad)']);
    expect(scored).toEqual([]);
    queue.destroy();
  });

  it('unblocks new submissions immediately after reset() while an old request is still hung', async () => {
    const hung = deferred<PracticeSubmissionResponse>();
    const { queue, scored } = createHarness((item) => {
      if (item.part === '(hung)') {
        return hung.promise;
      }
      return Promise.resolve(okResponse());
    });

    queue.enqueue(entry('(hung)'));
    queue.reset();

    // A new submission must flush immediately without waiting for the hung request from the old epoch.
    queue.enqueue(entry('(fresh)'));
    await vi.waitFor(() => {
      expect(scored).toEqual(['(fresh)']);
    });

    // When the hung request eventually resolves, it must be ignored.
    hung.resolve(okResponse());
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(scored).toEqual(['(fresh)']);
    expect(queue.pendingCount).toBe(0);
    queue.destroy();
  });
});
