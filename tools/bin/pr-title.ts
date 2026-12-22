import { parseArgs } from 'node:util';
import { CONTENT_BRANCH, parseBranch, type Branch } from '../src/branch.ts';
import { branchTitleProblems, conventionalTitleProblems } from '../src/commit-message.ts';

// The PR title check: the same title rules as commitlint applies to commit
// messages, for the kind of the PR's head branch. A PR from the content
// branch, which is never merged, or from a branch of no known kind fails.
//   --title <title> --branch <head branch>

const { values } = parseArgs({
  options: {
    title: { type: 'string' },
    branch: { type: 'string' },
  },
});
if (values.title === undefined || values.branch === undefined) {
  console.error('Pass --title <title> and --branch <head branch>.');
  process.exit(2);
}

/** Problems of the head branch itself, which no title can fix. */
function headBranchProblems(name: string, branch: Branch): string[] {
  switch (branch.kind) {
    case 'content':
      return [`"${CONTENT_BRANCH}" holds only the books' content and is never merged.`];
    case 'other':
      return [
        `"${name}" is not an issue branch (<type>/<number>-<name>), release/<version>, renovate/* or scratch/* branch.`,
      ];
    default:
      return [];
  }
}

const branch = parseBranch(values.branch);
const branchProblems = headBranchProblems(values.branch, branch);
const problems =
  branchProblems.length > 0
    ? branchProblems
    : [...conventionalTitleProblems(values.title), ...branchTitleProblems(values.title, branch)];

if (problems.length > 0) {
  console.error(
    [`PR title "${values.title}" fails:`, ...problems.map((problem) => `  ${problem}`)].join('\n'),
  );
  process.exit(1);
}
console.log('PR title check passed.');
