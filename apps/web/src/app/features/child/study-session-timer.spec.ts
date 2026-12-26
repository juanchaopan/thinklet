import { deferred } from '../../../testing/lesson-player';
import { STUDY_SESSION_INTERVAL_MS, StudySessionTimer } from './study-session-timer';

function createTimerHarness(
  openSession: (bookId: string, item: string) => Promise<{ id: string }>,
  onPeriodic?: (id: string, seconds: number) => Promise<void>,
  onOpenError?: (error: unknown) => void,
) {
  let clock = 0;
  let visible = true;
  const documentTarget = new EventTarget();
  const windowTarget = new EventTarget();
  const periodic: Array<{ id: string; seconds: number }> = [];
  const keepalives: Array<{ id: string; seconds: number }> = [];
  const timer = new StudySessionTimer({
    openSession,
    updatePeriodic: async (id, seconds) => {
      periodic.push({ id, seconds });
      if (onPeriodic) {
        return onPeriodic(id, seconds);
      }
      return Promise.resolve();
    },
    onOpenError,
    sendKeepalive: async (id, seconds) => {
      keepalives.push({ id, seconds });
      return Promise.resolve();
    },
    documentTarget,
    windowTarget,
    isVisible: () => visible,
    now: () => clock,
  });
  return {
    timer,
    periodic,
    keepalives,
    advanceClock: (ms: number) => {
      clock += ms;
    },
    setVisibility: (state: DocumentVisibilityState) => {
      visible = state === 'visible';
      documentTarget.dispatchEvent(new Event('visibilitychange'));
    },
    dispatchPageHide: () => {
      windowTarget.dispatchEvent(new Event('pagehide'));
    },
  };
}

describe('StudySessionTimer', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts only foreground time, sends periodic 60s PATCH, pauses when hidden, and flushes keepalive on hide/leave (AC9)', async () => {
    vi.useFakeTimers();
    const openSession = vi.fn().mockResolvedValue({ id: 'session-1' });
    const { timer, periodic, keepalives, advanceClock, setVisibility } =
      createTimerHarness(openSession);

    timer.start('abrsm', 'rhythm-intro');
    await Promise.resolve();
    expect(openSession).toHaveBeenCalledWith('abrsm', 'rhythm-intro');

    // 60 seconds foreground -> periodic PATCH { seconds: 60 }.
    advanceClock(STUDY_SESSION_INTERVAL_MS);
    await vi.advanceTimersByTimeAsync(STUDY_SESSION_INTERVAL_MS);
    expect(periodic).toEqual([{ id: 'session-1', seconds: 60 }]);

    // 25 more seconds foreground, then tab hidden -> keepalive PATCH { seconds: 85 }.
    advanceClock(25_000);
    await vi.advanceTimersByTimeAsync(25_000);
    setVisibility('hidden');
    expect(keepalives).toEqual([{ id: 'session-1', seconds: 85 }]);

    // 3 minutes while hidden -> ZERO periodic or keepalive PATCHes!
    advanceClock(180_000);
    await vi.advanceTimersByTimeAsync(180_000);
    expect(periodic).toHaveLength(1);
    expect(keepalives).toHaveLength(1);

    // Back in foreground for 15 seconds, then stop -> keepalive PATCH { seconds: 100 }.
    setVisibility('visible');
    advanceClock(15_000);
    await vi.advanceTimersByTimeAsync(15_000);
    timer.stop();
    expect(keepalives).toEqual([
      { id: 'session-1', seconds: 85 },
      { id: 'session-1', seconds: 100 },
    ]);

    timer.destroy();
  });

  it('retries the duration on the next keepalive flush when a periodic heartbeat fails', async () => {
    vi.useFakeTimers();
    const openSession = vi.fn().mockResolvedValue({ id: 'session-retry' });
    const { timer, periodic, keepalives, advanceClock } = createTimerHarness(openSession, () =>
      Promise.reject(new Error('network error')),
    );

    timer.start('abrsm', 'rhythm-intro');
    await Promise.resolve();

    // 60s periodic heartbeat fails, so lastSentSeconds stays at 0.
    advanceClock(STUDY_SESSION_INTERVAL_MS);
    await vi.advanceTimersByTimeAsync(STUDY_SESSION_INTERVAL_MS);
    expect(periodic).toEqual([{ id: 'session-retry', seconds: 60 }]);

    // Stopping without further time elapsed flushes those 60 seconds via keepalive.
    timer.stop();
    expect(keepalives).toEqual([{ id: 'session-retry', seconds: 60 }]);
    timer.destroy();
  });

  it('sends a keepalive PATCH on pagehide and flushes pending keepalive once POST sessions resolves', async () => {
    vi.useFakeTimers();
    const opened = deferred<{ id: string }>();
    const { timer, keepalives, advanceClock, dispatchPageHide } = createTimerHarness(
      () => opened.promise,
    );

    timer.start('abrsm', 'rhythm-intro');
    advanceClock(12_000);
    dispatchPageHide();
    expect(keepalives).toEqual([]);

    opened.resolve({ id: 'session-delayed' });
    await Promise.resolve();
    expect(keepalives).toEqual([{ id: 'session-delayed', seconds: 12 }]);
    timer.destroy();
  });

  it('flushes the previous session and opens a fresh session when switching items', async () => {
    vi.useFakeTimers();
    let count = 0;
    const { timer, keepalives, advanceClock } = createTimerHarness(() =>
      Promise.resolve({ id: `session-${++count}` }),
    );

    timer.start('abrsm', 'rhythm-intro');
    await Promise.resolve();
    advanceClock(18_000);
    timer.start('abrsm', 'rhythm-practice-1');
    await Promise.resolve();
    expect(keepalives).toEqual([{ id: 'session-1', seconds: 18 }]);

    advanceClock(10_000);
    timer.destroy();
    expect(keepalives).toEqual([
      { id: 'session-1', seconds: 18 },
      { id: 'session-2', seconds: 10 },
    ]);
  });

  it('ignores delayed openSession errors after stop() or switching to another item', async () => {
    const pendingSession = () => {
      let reject!: (reason: unknown) => void;
      const promise = new Promise<{ id: string }>((_, rej) => {
        reject = rej;
      });
      return { promise, reject };
    };

    const first = pendingSession();
    const onOpenError = vi.fn();
    const { timer } = createTimerHarness(() => first.promise, undefined, onOpenError);

    // 1. Stopped before openSession rejects -> onOpenError must NOT fire.
    timer.start('abrsm', 'locked-item');
    timer.stop();
    first.reject(new Error('unit_locked'));
    await Promise.resolve();
    await Promise.resolve();
    expect(onOpenError).not.toHaveBeenCalled();

    // 2. Switched to another item before openSession rejects -> onOpenError must NOT fire.
    const second = pendingSession();
    const third = pendingSession();
    let switchCalls = 0;
    const onSwitchError = vi.fn();
    const switched = createTimerHarness(
      () => (++switchCalls === 1 ? second.promise : third.promise),
      undefined,
      onSwitchError,
    );
    switched.timer.start('abrsm', 'item-1');
    switched.timer.start('abrsm', 'item-2');
    second.reject(new Error('unit_locked'));
    await Promise.resolve();
    await Promise.resolve();
    expect(onSwitchError).not.toHaveBeenCalled();

    // 3. Rejecting while the session is still active DOES notify onOpenError.
    const activeError = new Error('unit_locked');
    third.reject(activeError);
    await Promise.resolve();
    await Promise.resolve();
    expect(onSwitchError).toHaveBeenCalledExactlyOnceWith(activeError);

    timer.destroy();
    switched.timer.destroy();
  });
});
