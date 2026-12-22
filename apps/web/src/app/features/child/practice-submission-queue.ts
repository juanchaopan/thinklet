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

/** Callbacks wiring the submission queue to the child player page and network events. */
export interface PracticeSubmissionQueueOptions {
  readonly send: (entry: QueuedPracticeSubmission) => Promise<PracticeSubmissionResponse>;
  readonly onScored: (entry: QueuedPracticeSubmission, outcome: PartOutcome) => void;
  readonly onOfflineChange: (offline: boolean) => void;
  readonly onBookGone: () => void;
  readonly windowRef?: Window | null;
}

/**
 * Serial queue for child practice part submissions (lessons.md, 断网).
 *
 * Sends submitted parts in order. When a network or transient server failure
 * blocks delivery, keeps the part queued, marks the player offline so the
 * offline card can show at round end, and flushes automatically when the
 * browser emits `online` or the child taps 再试一次.
 */
export class PracticeSubmissionQueue {
  private readonly queue: QueuedPracticeSubmission[] = [];
  private readonly windowRef: Window | null;
  private flushing = false;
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

  private needsAnotherPass(): boolean {
    return this.flushAgain && this.queue.length > 0;
  }

  private async flush(): Promise<void> {
    if (this.flushing) {
      this.flushAgain = true;
      return;
    }
    this.flushing = true;
    try {
      do {
        this.flushAgain = false;
        await this.drain();
      } while (this.needsAnotherPass());
    } finally {
      this.flushing = false;
    }
  }

  private async drain(): Promise<void> {
    while (this.queue.length > 0) {
      const entry = this.queue[0];
      const runEpoch = this.epoch;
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
        if (this.handleError(error)) {
          continue;
        }
        return;
      }
    }
    this.setOffline(false);
  }

  /** Handles a failed submission; returns true when the entry was dropped and draining can continue. */
  private handleError(error: unknown): boolean {
    if (isSignedOut(error)) {
      this.queue.length = 0;
      this.setOffline(false);
      return false;
    }
    const code = asApiError(error).code;
    if (code === 'book_not_found') {
      this.queue.length = 0;
      this.setOffline(false);
      this.options.onBookGone();
      return false;
    }
    if (code === 'item_not_found' || code === 'invalid_request') {
      this.queue.shift();
      return true;
    }
    this.setOffline(true);
    return false;
  }
}
