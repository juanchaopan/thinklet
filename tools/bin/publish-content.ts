import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CONTENT_IMPORT_WORKFLOW,
  CONTENT_RECORDS_WORKFLOW,
  createS3MirrorStore,
  credentialsFilePath,
  dispatchAndWatchWorkflow,
  executeBucketMirror,
  importWorkflowArgs,
  loadPublishCredentials,
  preparePublishContext,
  readLocalMirrorFiles,
  recordsWorkflowArgs,
  systemGhRunner,
  validateTarget,
} from '../src/publish-content.ts';

// Content publish CLI (`task publish-content -- <target>`):
// 1. Loads target S3 credentials from `.env.publish.<target>` (never prints secrets).
// 2. Verifies clean `content/`, runs `task content`, and builds `RECORDS_ITEMS`.
// 3. Runs `content-records.yml` (`action=check`) via `gh` and aborts on failure.
// 4. Mirrors `content/` to the target bucket (upload new/changed FIRST, delete extra keys AFTER).
// 5. Runs `content-import.yml` via `gh` and waits for it to finish.

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const rawTarget = process.argv.slice(2).find((arg) => arg !== '--');
const credentials = loadPublishCredentials(
  credentialsFilePath(repoRoot, validateTarget(rawTarget), process.env['CONTENT_PUBLISH_ENV_FILE']),
);
const { target, contentDir, itemsJson } = preparePublishContext(repoRoot, process.argv.slice(2));
const gh = systemGhRunner(repoRoot);

console.log(`Checking child records on ${target} via ${CONTENT_RECORDS_WORKFLOW}...`);
await dispatchAndWatchWorkflow({
  workflow: CONTENT_RECORDS_WORKFLOW,
  dispatchArgs: recordsWorkflowArgs(target, 'check', itemsJson),
  runner: gh,
});

console.log(`Mirroring ${contentDir} to bucket ${credentials.bucket} (${target})...`);
const localFiles = readLocalMirrorFiles(contentDir);
const { store, close } = createS3MirrorStore(credentials);
try {
  const summary = await executeBucketMirror(store, localFiles);
  console.log(
    `Bucket mirror finished: ${summary.uploaded} uploaded, ${summary.skipped} unchanged, ${summary.deleted} deleted.`,
  );
} finally {
  close();
}

console.log(`Importing content on ${target} via ${CONTENT_IMPORT_WORKFLOW}...`);
await dispatchAndWatchWorkflow({
  workflow: CONTENT_IMPORT_WORKFLOW,
  dispatchArgs: importWorkflowArgs(target),
  runner: gh,
});
console.log(`Content publish to ${target} succeeded.`);
