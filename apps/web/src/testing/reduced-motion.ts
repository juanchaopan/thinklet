import { emulateReducedMotion } from './pointer';

// The tests of a file that run with the system's "reduce motion" on, so
// what moves on screen arrives at once; it is off again after them, for
// the files that run next on the same browser page.

/** Turns "reduce motion" on before the file's tests and off after them. */
export function withReducedMotion(): void {
  beforeAll(async () => {
    await emulateReducedMotion(true);
  });
  afterAll(async () => {
    await emulateReducedMotion(false);
  });
}
