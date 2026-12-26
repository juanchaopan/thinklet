import { accessSync, constants, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadOpsEnv, parseOpsArgs, resolveOpsEnvPath, runOpsCommand } from '../src/ops.ts';

// Local platform ops CLI (`task ops -- <target> <subcommand> [...flags]`):
// reads target origin and OPS_API_KEY from `.env.ops.<target>` (never echoed),
// calls `/api/ops/*` over HTTPS, and writes key/audit CSV exports to `ops-output/`.

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

try {
  const command = parseOpsArgs(process.argv.slice(2));
  if (command.kind === 'help') {
    console.log(command.usage);
    process.exit(0);
  }

  const envPath = resolveOpsEnvPath(repoRoot, command.target, process.env['OPS_ENV_FILE']);
  const env = loadOpsEnv(envPath);
  const result = await runOpsCommand(command, env, {
    repoRoot,
    fetch: (input, init) => globalThis.fetch(input, init),
    ensureDir: (dirPath) => {
      mkdirSync(dirPath, { recursive: true });
      accessSync(dirPath, constants.W_OK);
    },
    writeFile: (filePath, content, options) => {
      mkdirSync(dirname(filePath), { recursive: true });
      writeFileSync(filePath, content, {
        encoding: 'utf8',
        ...(options?.sensitive ? { mode: 0o600 } : {}),
        ...(options?.exclusive ? { flag: 'wx' } : {}),
      });
    },
  });
  console.log(result.output);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exit(1);
}
