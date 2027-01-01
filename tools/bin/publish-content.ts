import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createS3MirrorStore,
  credentialsFilePath,
  executePublishSteps,
  loadPublishCredentials,
  parsePublishArgs,
  preparePublishContext,
  readLocalMirrorFiles,
  systemGhRunner,
} from '../src/publish-content.ts';

// Content publish CLI (`task publish-content -- <target> [--mirror-only]`):
// 1. Loads target S3 credentials from `.env.publish.<target>` (never prints secrets).
// 2. Verifies clean `content/`, runs `task content`, and builds `RECORDS_ITEMS`.
// 3. Runs `content-records.yml` (`action=check`) via `gh` and aborts on failure.
// 4. Mirrors `content/` to the target bucket (upload new/changed FIRST, delete extra keys AFTER).
// 5. Runs `content-import.yml` via `gh` unless `--mirror-only` was passed.

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const cliOptions = parsePublishArgs(argv);
const credentials = loadPublishCredentials(
  credentialsFilePath(repoRoot, cliOptions.target, process.env['CONTENT_PUBLISH_ENV_FILE']),
);
const { target, mirrorOnly, contentDir, itemsJson } = preparePublishContext(repoRoot, argv);
const gh = systemGhRunner(repoRoot);

const localFiles = readLocalMirrorFiles(contentDir);
const { store, close } = createS3MirrorStore(credentials);
try {
  await executePublishSteps({
    target,
    mirrorOnly,
    itemsJson,
    bucket: credentials.bucket,
    contentDir,
    localFiles,
    store,
    runner: gh,
  });
} finally {
  close();
}
