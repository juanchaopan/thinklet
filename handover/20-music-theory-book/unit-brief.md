# Brief for every work unit of issue #20

You build ONE work unit of GitHub issue #20 (the book 英皇乐理五级精讲: lesson engine, components, API and pages) in the thinklet repo (Windows 11; Git Bash and PowerShell; Docker Desktop running). Work on the checked-out branch `feature/20-music-theory-book`; continue from the commits already on it. Never switch branches in this checkout; read other branches with `git show <branch>:<path>` / `git ls-tree`.

## Read before coding
- The plan: the issue comment on #20 that starts with "Step implement: 计划" (Chinese). Read its two convention blocks at the top, your unit, and skim the neighbouring units so you do not do their work.
- What earlier units left you: `handover/20-music-theory-book/unit-notes.md` on branch `scratch/20-music-theory-book`.
- `AGENTS.md`, `REVIEW.md`, `.docs/architecture.md` (the parts your unit touches), the decisions it cites, and the design docs in `.docs/design/` your unit relies on (`interfaces.md`, `data.md`, `rules.md`, `lessons.md`, `look.md`, `README.md`, `screens/`).
- The prototype on branch `scratch/20-music-theory-book`: `prototypes/20-music-theory-book/` (lesson engine, components, content, tools, `handbook-draft.md`) and `prototypes/20-book-pages/`. Port it; do not rewrite from scratch, but follow the docs wherever the prototype differs (the plan lists the known differences).
- The dev-workflow rules, if this machine has them: `~/.claude/skills/dev-workflow/skills/issue/workflow.md` (branches and commits, tests, secrets) and `~/.claude/skills/dev-workflow/skills/implement/SKILL.md` (Build, Screens).

## Hard rules
- Every file you change or create: write the whole file in one go (read it first if it exists). No in-place patching: no partial edit tools, no `sed -i`, no `>>`, no `prettier --write`, no `eslint --fix`, no replace scripts in Python or `node -e`. To format a file, run `pnpm exec prettier <file>` (prints to stdout) and write that output back as the whole file. Touch only the files your unit needs.
- Code comments in English; they say only what the code does and why, never history (no "now", "no longer", "changed to", "added", "fixed", "previously"). Docs and UI text in Simplified Chinese, same rule.
- Code is generic: no flow, item or component name inside the engine; no personal details anywhere.
- Content files (the real book, items, workflows, themes, recordings, the ABRSM cover) never go into this branch. Tests use their own small fixtures. Do not copy real exam questions.
- Never commit secrets; never print secret values. Keep the user's email out of everything.
- The machine is low on memory: run one heavy command (test suite, build, e2e) at a time; do not leave dev servers running. If a run is killed for low memory, do not restart it; report it. Run the specs your unit touches, not the whole component suite.
- Never use `--no-verify` or skip hooks. If a hook fails, fix the cause.
- `.docs/` is not changed in this step. If your unit shows that the architecture or design must change, stop and report instead of working around it.
- Do not touch `apps/web/src/app/shared/lesson/engine/layout.ts` or `layout-fit.ts` unless your unit needs to; if it does, rewrite them whole.
- Screenshot baselines only in the Linux Playwright image: `handover/20-music-theory-book/scripts/run-component-specs.sh` on the scratch branch (copy `scripts/` out of the branch to a folder outside the repo and run it from inside the repo). When `@thinklet/engine` exports change, set `CLEAR_VITE=true`.

## Commits
Write the message to a file and `git commit -F <file>`:
```
feat(<scope>): <summary in English, header at most 100 characters, ending with> (#20)

<the attribution trailer lines of the agent that writes the commit, if any>

Step: implement
```
The type must be `feat`; the last line is `Step: implement`. One or a few commits per unit. When the unit is done and its checks pass, push: `git push origin feature/20-music-theory-book` (the pre-push hook runs typecheck, build and the affected unit tests; it can take several minutes).

## Before you finish
Run the checks and tests your unit touches (`pnpm exec task --list` lists them): `typecheck`, `lint`, `format`, `architecture`, `duplicates`, and the test subjects for your unit (`test-unit`, the component specs you touched, `test-integration`, `test-migration`, `test-e2e` restricted to the specs you touched where the task allows it). Fix what fails. The untracked `prototypes/` folder at the repo root, if present, comes from other branches: leave it alone and keep it out of commits.

## Report back
Commits (hash and header), files by area, tests added and their results, checks run, anything left open or that contradicts the docs, and anything the next units need to know (add it to `unit-notes.md`).
