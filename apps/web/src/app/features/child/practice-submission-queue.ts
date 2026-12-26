import type { PracticeSubmissionResponse } from '@thinklet/contracts';
import { asApiError, isSignedOut } from '../../core/failures';
import type { PartOutcome } from '../../shared/lesson/engine';

/** One practice part waiting to reach the backend scoring endpoint. */
export interface QueuedPracticeSubmission {
  readonly bookId: string;
  readonly item: string;
  readonly part: string;
  readonly answers: Record<string, unknown>;
}

/** Terminal rejection codes indicating the submitted practice item or payload is invalid. */
export type InvalidSubmissionCode = 'item_not_found' | 'invalid_request';

/** Callbacks wiring the submission queue to the child player page and network events. */
export interface PracticeSubmissionQueueOptions {
  readonly send: (entry: QueuedPracticeSubmission) => Promise<PracticeSubmissionResponse>;
  readonly onScored: (entry: QueuedPracticeSubmission, outcome: PartOutcome) => void;
  readonly onOfflineChange: (offline: boolean) => void;
  readonly onBookGone: () => void;
  readonly onUnitLocked?: () => void;
  readonly onItemInvalid: (entry: QueuedPracticeSubmission, code: InvalidSubmissionCode) => void;
  readonly windowRef?: Window | null;
}

/**
 * Serial queue for child practice part submissions (lessons.md, 断网).
 *
 * Sends submitted parts in order. When a network or transient server failure
 * blocks delivery, keeps the part queued, marks the player offline so the
 * offline card can show at round end, and flushes automatically when the
 * browser emits `online` or the child taps 再试一次. Terminal rejections
 * (`book_not_found`, `item_not_found`, `invalid_request`) clear the queue and
 * notify the page so the practice round never stalls waiting for a score.
 */
export class PracticeSubmissionQueue {
  private readonly queue: QueuedPracticeSubmission[] = [];
  private readonly windowRef: Window | null;
  private flushingEpoch: number | null = null;
  private flushAgain = false;
  private offline = false;
  private epoch = 0;

  private readonly handleOnline = (): void => {
    if (this.queue.length > 0) {
      this.retry();
    }
  };

  constructor(private readonly options: PracticeSubmissionQueueOptions) {
    this.windowRef = options.windowRef === undefined ? globalThis.window : options.windowRef;
    this.windowRef?.addEventListener('online', this.handleOnline);
  }

  /** Number of submissions still waiting to be acknowledged by the backend. */
  get pendingCount(): number {
    return this.queue.length;
  }

  /** Adds a submitted part to the queue and attempts delivery immediately. */
  enqueue(entry: QueuedPracticeSubmission): void {
    this.queue.push(entry);
    void this.flush();
  }

  /** Retries sending any queued submissions (invoked on `online` or 再试一次). */
  retry(): void {
    if (this.queue.length > 0) {
      void this.flush();
    }
  }

  /** Discards pending submissions and clears offline state when switching items. */
  reset(): void {
    this.epoch += 1;
    this.queue.length = 0;
    this.flushAgain = false;
    this.setOffline(false);
  }

  /** Stops listening for browser online events and drops queued work. */
  destroy(): void {
    this.windowRef?.removeEventListener('online', this.handleOnline);
    this.reset();
  }

  private setOffline(next: boolean): void {
    if (this.offline === next) {
      return;
    }
    this.offline = next;
    this.options.onOfflineChange(next);
  }

  private needsAnotherPass(runEpoch: number): boolean {
    return runEpoch === this.epoch && this.flushAgain && this.queue.length > 0;
  }

  private async flush(): Promise<void> {
    const runEpoch = this.epoch;
    if (this.flushingEpoch === runEpoch) {
      this.flushAgain = true;
      return;
    }
    this.flushingEpoch = runEpoch;
    try {
      do {
        this.flushAgain = false;
        await this.drain(runEpoch);
      } while (this.needsAnotherPass(runEpoch));
    } finally {
      if (this.flushingEpoch === runEpoch) {
        this.flushingEpoch = null;
      }
    }
  }

  private async drain(runEpoch: number): Promise<void> {
    while (runEpoch === this.epoch && this.queue.length > 0) {
      const entry = this.queue[0];
      try {
        const response = await this.options.send(entry);
        if (runEpoch !== this.epoch) {
          return;
        }
        this.queue.shift();
        this.options.onScored(entry, { result: response.result, points: response.points });
      } catch (error) {
        if (runEpoch !== this.epoch) {
          return;
        }
        this.handleError(entry, error);
        return;
      }
    }
    if (runEpoch === this.epoch) {
      this.setOffline(false);
    }
  }

  /** Handles a failed submission: terminal errors clear the queue and notify; transient errors mark offline. */
  private handleError(entry: QueuedPracticeSubmission, error: unknown): void {
    if (isSignedOut(error)) {
      this.queue.length = 0;
      this.setOffline(false);
      return;
    }
    const code = asApiError(error).code;
    if (code === 'book_not_found') {
      this.queue.length = 0;
      this.setOffline(false);
      this.options.onBookGone();
      return;
    }
    if (code === 'unit_locked') {
      this.queue.length = 0;
      this.setOffline(false);
      this.options.onUnitLocked?.();
      return;
    }
    if (code === 'item_not_found' || code === 'invalid_request') {
      this.queue.length = 0;
      this.setOffline(false);
      this.options.onItemInvalid(entry, code);
      return;
    }
    this.setOffline(true);
  }
}
