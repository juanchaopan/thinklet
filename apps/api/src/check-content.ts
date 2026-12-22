// Entry point of the local content check (`task content`, decision 0047):
// checks the content working folder `content/` (or an explicit directory)
// with `@thinklet/engine` and `abcjs` without connecting to the database
// or object storage. Workflow `grades` are not checked because the book
// table is not read.
import '@thinklet/contracts';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatProblem } from '@thinklet/engine';
import { checkLocalContent } from './modules/lesson/content-reader.js';

/** Default content working folder at the repository root (`content/`). */
const defaultContentDirectory = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'content',
);

/** Resolves the target directory from CLI arguments, `CONTENT_DIR`, or the default worktree. */
function targetDirectory(): string {
  const args = process.argv.slice(2).filter((arg) => arg !== '--');
  const explicit = args.at(0) ?? process.env['CONTENT_DIR'];
  if (!explicit) {
    return defaultContentDirectory;
  }
  const base = process.env['INIT_CWD'] || process.cwd();
  return resolve(base, explicit);
}

const directory = targetDirectory();

try {
  const report = await checkLocalContent(directory);
  if (report.problems.length > 0) {
    console.error(`Content check failed with ${report.problems.length} problem(s):`);
    for (const problem of report.problems) {
      console.error(`- ${formatProblem(problem)}`);
    }
    process.exitCode = 1;
  } else {
    const units = report.books.reduce((total, book) => total + book.units.length, 0);
    const items = report.books.reduce(
      (total, book) =>
        total + book.units.reduce((count, unit) => count + 1 + unit.practices.length, 0),
      0,
    );
    console.log(
      `Content check passed: ${report.books.length} book(s), ${units} unit(s), ${items} item(s).`,
    );
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Content check failed: could not read ${directory}: ${message}`);
  process.exitCode = 1;
}
