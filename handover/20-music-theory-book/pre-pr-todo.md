# To do before the PR of #20

- **Rewrite two layout files whole**: `apps/web/src/app/shared/lesson/engine/layout.ts` and `layout-fit.ts` were patched in place in unit 6 (`placeItems`, `narrowTo`). Rewrite them whole so they read as written in one go, unless a later unit already did.
- **One pitch and ornament table**: `music/score`, `teach/fact-card` and `teach/teach-paper` each keep their own pitch and ornament tables (fact-card plays ornaments out in semiquavers, score fits them inside the note). Consider one shared helper in teach-paper during the simplification pass.
- **The full web component suite** has not run green since unit 8, because a full run on this machine was killed for low memory. Run it once with nothing else running (`pnpm exec task test-component`). If memory is still not enough, leave it to CI and tell the user. Then check that:
  - the whole-suite coverage stays at 80% or more. `components/base/runtime/runtime.ts` shows 0%, because it is loaded by the test setup, although every component spec runs it;
  - the `login-failed-dialog` phone screenshot is stable (unit 9 Part A, 703839f).
- **Watch these in CI**:
  - integration flakiness under load: audit clock skew, child-books 401;
  - component flakes seen once: the child-qr countdown off by one second, typing timeouts on the children and family pages, and book cover images arriving late with no stub.
- **The new `submitted` field** (design e14153d): unit 16 returns it, including the contracts schema; units 19 and 20 pass it on.
- **Ignores added in unit 8**: coverage excludes the demo files (`angular.json`), and jscpd ignores `components/**/demo.html`. List both in the PR description.
- **Fixed stage layers** (`position: fixed`) must have no transformed ancestor. Check this on the player pages (unit 20) and in e2e.
- **Book intro text**: it was taken from the prototype. Offer it to the user for a change.
- **Minor**: a few `Last changed:` dates in `.docs/` read 2026-12-14 for changes made on 2026-12-15.
- **Before opening the PR**, run every check listed in `AGENTS.md` ("开 PR 前"), including a simplification pass, a code review at medium depth and a security review, each by a reviewer that did not write the code.
