// Disposable local-dev preview helper for an inactive book (lives ONLY on scratch/38-logic-book-core).
// Grants or revokes `family_books` + `book_assignments` in the local Docker Postgres
// without touching any production code, auth checks, or the book's `inactive` status.
// Usage:
//   node prototypes/38-logic-book-core/tools/dev-preview-book.mjs grant [bookId]
//   node prototypes/38-logic-book-core/tools/dev-preview-book.mjs revoke [bookId]
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..');
const [action, bookId = 'thinking-adventure-grade-6'] = process.argv.slice(2);

if (!['grant', 'revoke'].includes(action)) {
  console.error('Usage: node dev-preview-book.mjs <grant|revoke> [bookId]');
  process.exit(1);
}
if (!/^[a-z0-9-]{1,60}$/.test(bookId)) {
  console.error(`Invalid bookId: ${bookId}`);
  process.exit(1);
}

// Read DATABASE_URL from env or repo .env and strictly require localhost
let dbUrl = process.env.DATABASE_URL || '';
if (!dbUrl && existsSync(join(repoRoot, '.env'))) {
  const m = readFileSync(join(repoRoot, '.env'), 'utf8').match(/^DATABASE_URL=(.+)$/m);
  if (m) dbUrl = m[1].trim().replace(/^['"]|['"]$/g, '');
}
if (!dbUrl) {
  console.error('DATABASE_URL not found in environment or .env');
  process.exit(1);
}
const parsed = new URL(dbUrl);
if (!['localhost', '127.0.0.1'].includes(parsed.hostname)) {
  console.error(`Refusing to run against non-local host: ${parsed.hostname}`);
  process.exit(1);
}

const sql =
  action === 'grant'
    ? `
BEGIN;
INSERT INTO family_books (family_id, book_id)
  SELECT id, '${bookId}' FROM families
  ON CONFLICT (family_id, book_id) DO NOTHING;
INSERT INTO book_assignments (child_id, family_id, book_id)
  SELECT id, family_id, '${bookId}' FROM children
  ON CONFLICT (child_id, book_id) DO NOTHING;
COMMIT;
SELECT
  (SELECT count(*) FROM family_books WHERE book_id = '${bookId}') AS family_grants,
  (SELECT count(*) FROM book_assignments WHERE book_id = '${bookId}') AS child_assignments;
`
    : `
BEGIN;
DELETE FROM book_assignments WHERE book_id = '${bookId}';
DELETE FROM family_books WHERE book_id = '${bookId}';
COMMIT;
SELECT
  (SELECT count(*) FROM family_books WHERE book_id = '${bookId}') AS family_grants,
  (SELECT count(*) FROM book_assignments WHERE book_id = '${bookId}') AS child_assignments;
`;

const container = process.env.LOCAL_PG_CONTAINER || 'thinklet-postgres-1';
const out = execFileSync(
  'docker',
  ['exec', '-i', container, 'psql', '-U', parsed.username || 'thinklet', '-d', parsed.pathname.slice(1) || 'thinklet'],
  { input: sql, encoding: 'utf8' },
);
console.log(out.trim());
