import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { page } from 'vitest/browser';
import '../app/shared/lesson/components/base/runtime/runtime';
import { stubChildShelf } from './child-books';
import { useFixedClock } from './clock';
import { stubLibrary } from './library';
import { startWorker, takeUnhandledApiRequests, worker } from './network';
import { emulateReducedMotion, emulateTouch, moveMouseOffPage } from './pointer';
import { stubSiteConfig } from './sample-data';
import { VIEWPORTS } from './viewports';

// Runs before every component test file (angular.json `setupFiles`). Each
// test starts from the same state: a fixed clock, the desktop viewport with
// a mouse that rests off the page and full motion, the window scrolled to
// its top, empty local storage and only the books' api stubbed. Test data is
// written as fixed values in the tests, never generated randomly, so
// screenshots and assertions repeat exactly.
//
// The library is a signed-in parent's `/` and the child's books are on the
// home page every child login ends at, which many tests pass through on
// their way, so every test starts with the design's library, children and
// 小米's books served (testing/library.ts, testing/child-books.ts); a test's
// own stubs come later and win.
//
// The lesson component scripts register with the global LessonComponents
// as soon as they run. A test file imports them as modules, and the bundler
// may run a module shared by several test files before any other, so the
// runtime component, whose script sets that global in the app too, is put
// on the page here, before any test file is imported.
//
// Test files are not isolated: several run one after another on the same
// browser page, in an order that depends on how many workers share them out.
// Nothing a test leaves behind may reach the next one, so each test ends by
// waiting for the requests it started, then tearing down its app with every
// listener the app holds, and only then checks what reached the api. The
// window's scroll position belongs to the browser page as well, so a test
// that scrolls (to the end of the library, say) never leaves the next one's
// page scrolled down.

/** How long the app may stay busy after a test before the test fails. */
const SETTLE_TIMEOUT = 5000;

beforeAll(async () => {
  await startWorker();
});

beforeEach(async () => {
  useFixedClock();
  localStorage.clear();
  stubChildShelf(stubLibrary());
  stubSiteConfig();
  await page.viewport(VIEWPORTS.desktop.width, VIEWPORTS.desktop.height);
  window.scrollTo(0, 0);
  await emulateTouch(false);
  await emulateReducedMotion(false);
  await moveMouseOffPage();
});

/**
 * Resolves once the app has nothing left in progress: no api request without
 * its answer, no navigation, no change detection still to run, and no image
 * element still fetching a cover through the service worker. Angular counts
 * every HttpClient request as pending until it is answered, while `<img>`
 * fetches run outside Angular and must also finish before `afterEach` resets
 * the MSW handlers. A test that rendered nothing gets an empty app, which is
 * settled at once.
 */
async function appSettled(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new Error(
          `The app was still busy ${SETTLE_TIMEOUT} ms after the test: a request without an answer or a navigation that never ended`,
        ),
      );
    }, SETTLE_TIMEOUT);
  });
  try {
    await Promise.race([
      TestBed.inject(ApplicationRef)
        .whenStable()
        .then(() =>
          Promise.all(
            Array.from(document.images, (image) => image.decode().catch(() => undefined)),
          ),
        ),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// Vitest runs the afterEach hooks of a file in reverse order, so this one
// runs before the TestBed teardown that the Angular builder registers, and a
// hook that fails skips the ones after it. The teardown is therefore done
// here, and every check comes after it.
afterEach(async () => {
  // Restore real timers so Angular's change detection and the settle timeout
  // run normally, while keeping `Date` fixed at `FIXED_NOW` through teardown
  // so `onDestroy` hooks measuring elapsed wall time do not see a clock jump.
  vi.useRealTimers();
  useFixedClock();
  let unhandled: string[];
  try {
    await appSettled();
  } finally {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    worker.resetHandlers();
    unhandled = takeUnhandledApiRequests();
  }
  expect(unhandled, 'api requests without a stub').toEqual([]);
});
