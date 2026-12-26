import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSetupLogtoGhRunner,
  formatSetupLogtoSummary,
  loadLogtoSetupCredentials,
  parseSetupLogtoArgs,
  resolveSetupLogtoEnvPath,
  runSetupLogto,
} from '../src/setup-logto.ts';

// Idempotent Logto tenant setup CLI (`task setup-logto -- <target> [...flags]`):
// reads M2M credentials from a local uncommitted env file, configures the OIDC
// app, sign-in experience, legal URLs, User.Deleted webhook and optional Google
// connector via Logto Management API, verifies OIDC discovery, and syncs
// OIDC_*/LOGTO_* variables and secrets to the target GitHub environment via stdin.

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

try {
  const command = parseSetupLogtoArgs(process.argv.slice(2));
  if (command.kind === 'help') {
    console.log(command.usage);
    process.exit(0);
  }

  const envPath = resolveSetupLogtoEnvPath(
    repoRoot,
    command.envFile,
    process.env['LOGTO_SETUP_ENV_FILE'],
  );
  const credentials = loadLogtoSetupCredentials(envPath, command.target);
  const summary = await runSetupLogto(command, credentials, {
    fetch: (input, init) => globalThis.fetch(input, init),
    gh: createSetupLogtoGhRunner(repoRoot),
  });
  console.log(formatSetupLogtoSummary(summary));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exit(1);
}
