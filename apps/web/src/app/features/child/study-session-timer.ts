import type { StudySessionResponse } from '@thinklet/contracts';
import { childStudySessionPath } from './child-books';

/** Foreground interval between periodic study-session PATCH updates (interfaces.md, 学习时间). */
export const STUDY_SESSION_INTERVAL_MS = 60_000;

/** Callbacks and environment hooks for `StudySessionTimer`. */
export interface StudySessionTimerOptions {
  readonly openSession: (bookId: string, itemName: string) => Promise<StudySessionResponse>;
  readonly updatePeriodic: (sessionId: string, seconds: number) => Promise<void>;
  readonly onOpenError?: (error: unknown) => void;
  readonly sendKeepalive?: (sessionId: string, seconds: number) => Promise<void>;
  readonly documentTarget?: EventTarget;
  readonly windowTarget?: EventTarget;
  readonly isVisible?: () => boolean;
  readonly now?: () => number;
  readonly intervalMs?: number;
}

interface SessionState {
  sessionId: string | null;
  accumulatedMs: number;
  visibleSince: number | null;
  lastSentSeconds: number;
  closed: boolean;
  pendingKeepalive: boolean;
}

/** Sends a `keepalive` PATCH so the browser delivers the final duration when hiding or closing. */
function defaultKeepalive(sessionId: string, seconds: number): Promise<void> {
  return fetch(childStudySessionPath(sessionId), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seconds }),
    credentials: 'same-origin',
    keepalive: true,
  })
    .then(() => undefined)
    .catch(() => undefined);
}

/**
 * Tracks foreground study time for one opened lecture or practice item
 * (lessons.md, 学习记录; interfaces.md, 书的目录和学习).
 *
 * Counts seconds only while `document.visibilityState === 'visible'`. Opens a
 * session via `POST .../sessions`, sends periodic `PATCH` updates every 60 s
 * while foregrounded, pauses when hidden, and flushes with `fetch(...,
 * { keepalive: true })` on `visibilitychange` (to hidden), `pagehide`, item
 * switch, leave or destroy.
 */
export class StudySessionTimer {
  private readonly documentRef: EventTarget | null;
  private readonly windowRef: EventTarget | null;
  private readonly isVisible: () => boolean;
  private readonly now: () => number;
  private readonly intervalMs: number;
  private readonly sendKeepalive: (sessionId: string, seconds: number) => Promise<void>;

  private active: SessionState | null = null;
  private periodicTimer: ReturnType<typeof setTimeout> | undefined;
  private listening = false;

  private readonly handleVisibility = (): void => {
    const state = this.active;
    if (state === null || state.closed) {
      return;
    }
    if (this.isDocumentVisible()) {
      this.resume(state);
    } else {
      this.pause(state);
      this.flushKeepalive(state);
    }
  };

  private readonly handlePageHide = (): void => {
    const state = this.active;
    if (state === null || state.closed) {
      return;
    }
    this.pause(state);
    this.flushKeepalive(state);
  };

  constructor(private readonly options: StudySessionTimerOptions) {
    this.documentRef = options.documentTarget ?? document;
    this.windowRef = options.windowTarget ?? (typeof window === 'undefined' ? null : window);
    this.isVisible = options.isVisible ?? (() => document.visibilityState === 'visible');
    this.now = options.now ?? (() => Date.now());
    this.intervalMs = options.intervalMs ?? STUDY_SESSION_INTERVAL_MS;
    this.sendKeepalive = options.sendKeepalive ?? defaultKeepalive;
  }

  /** Flushes any previous session and opens a fresh one for `(bookId, itemName)`. */
  start(bookId: string, itemName: string): void {
    this.stop();
    this.attachListeners();
    const state: SessionState = {
      sessionId: null,
      accumulatedMs: 0,
      visibleSince: this.isDocumentVisible() ? this.now() : null,
      lastSentSeconds: 0,
      closed: false,
      pendingKeepalive: false,
    };
    this.active = state;
    if (state.visibleSince !== null) {
      this.schedulePeriodic(state);
    }
    void this.open(state, bookId, itemName);
  }

  /** Stops counting for the current session and sends a final `keepalive` update if time accrued. */
  stop(): void {
    const state = this.active;
    if (state === null) {
      return;
    }
    this.pause(state);
    state.closed = true;
    this.flushKeepalive(state);
    this.active = null;
  }

  /** Stops the active session and removes document and window listeners. */
  destroy(): void {
    this.stop();
    if (!this.listening) {
      return;
    }
    this.listening = false;
    this.documentRef?.removeEventListener('visibilitychange', this.handleVisibility);
    this.windowRef?.removeEventListener('pagehide', this.handlePageHide);
  }

  private async open(state: SessionState, bookId: string, itemName: string): Promise<void> {
    try {
      const response = await this.options.openSession(bookId, itemName);
      state.sessionId = response.id;
      if (state.closed || state.pendingKeepalive) {
        this.flushKeepalive(state);
      }
    } catch (error) {
      // Study-time logging failures must not interrupt the player unless the host handles them (e.g. unit_locked).
      if (state === this.active && !state.closed) {
        this.options.onOpenError?.(error);
      }
    }
  }

  private attachListeners(): void {
    if (this.listening) {
      return;
    }
    this.listening = true;
    this.documentRef?.addEventListener('visibilitychange', this.handleVisibility);
    this.windowRef?.addEventListener('pagehide', this.handlePageHide);
  }

  private isDocumentVisible(): boolean {
    return this.isVisible();
  }

  private pause(state: SessionState): void {
    clearTimeout(this.periodicTimer);
    this.periodicTimer = undefined;
    if (state.visibleSince !== null) {
      state.accumulatedMs += Math.max(0, this.now() - state.visibleSince);
      state.visibleSince = null;
    }
  }

  private resume(state: SessionState): void {
    if (state.visibleSince !== null || state.closed) {
      return;
    }
    state.visibleSince = this.now();
    this.schedulePeriodic(state);
  }

  private schedulePeriodic(state: SessionState): void {
    clearTimeout(this.periodicTimer);
    this.periodicTimer = setTimeout(() => {
      this.tick(state);
    }, this.intervalMs);
  }

  private tick(state: SessionState): void {
    if (state !== this.active || state.closed || !this.isDocumentVisible()) {
      return;
    }
    if (state.visibleSince !== null) {
      state.accumulatedMs += Math.max(0, this.now() - state.visibleSince);
      state.visibleSince = this.now();
    }
    const seconds = Math.floor(state.accumulatedMs / 1000);
    if (state.sessionId !== null && seconds > state.lastSentSeconds) {
      void this.options
        .updatePeriodic(state.sessionId, seconds)
        .then(() => {
          state.lastSentSeconds = Math.max(state.lastSentSeconds, seconds);
        })
        .catch(() => undefined);
    }
    this.schedulePeriodic(state);
  }

  private flushKeepalive(state: SessionState): void {
    const seconds = Math.floor(state.accumulatedMs / 1000);
    if (state.sessionId === null) {
      if (seconds > state.lastSentSeconds) {
        state.pendingKeepalive = true;
      }
      return;
    }
    if (seconds <= state.lastSentSeconds) {
      return;
    }
    state.lastSentSeconds = seconds;
    state.pendingKeepalive = false;
    void this.sendKeepalive(state.sessionId, seconds);
  }
}
