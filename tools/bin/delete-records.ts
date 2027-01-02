import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import {
  confirmDeleteRecords,
  CONTENT_RECORDS_WORKFLOW,
  dispatchAndWatchWorkflow,
  parseTargetOnlyArg,
  preparePublishContext,
  recordsWorkflowArgs,
  systemGhRunner,
} from '../src/publish-content.ts';

// Deletes orphaned child records for items and practice parts removed from
// `content/` on a target deployment (`task delete-records -- <target>`):
// verifies clean committed content, asks for explicit confirmation, then
// dispatches and watches `content-records.yml` (`action=delete`) via `gh`.

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const targetArg = parseTargetOnlyArg(process.argv.slice(2));
const { target, itemsJson } = preparePublishContext(repoRoot, targetArg);

const rl = createInterface({ input: process.stdin, output: process.stdout });
let confirmed: boolean;
try {
  confirmed = await confirmDeleteRecords(target, (prompt) => rl.question(prompt));
} finally {
  rl.close();
}

if (!confirmed) {
  console.log('已取消，未执行删除。');
  process.exit(1);
}

console.log(`Deleting orphaned child records on ${target} via ${CONTENT_RECORDS_WORKFLOW}...`);
await dispatchAndWatchWorkflow({
  workflow: CONTENT_RECORDS_WORKFLOW,
  dispatchArgs: recordsWorkflowArgs(target, 'delete', itemsJson),
  runner: systemGhRunner(repoRoot),
});
console.log(`Deleted orphaned child records on ${target}.`);
