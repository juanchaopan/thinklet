import type { INestApplicationContext } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { CoverImportSummary } from '../../src/modules/book/cover-import.service.js';
import type { ContentImportSummary } from '../../src/modules/lesson/content-import.service.js';
import { startAuthingStub, type AuthingStub } from './authing-stub.js';
import {
  accessTo,
  apiEnvironment,
  coverImportEnvironment,
  importBuiltCovers,
  migrate,
  spawnBuiltEntry,
  startServices,
  TEST_AUTHING,
  type BuiltProcess,
  type StartedServices,
  type StorageAccess,
} from './containers.js';
import { freePort, waitForHttp, type WatchedProcess } from './process.js';
import { uploadSampleCovers } from './sample-covers.js';

/** The path of Authing's webhook on the api. */
const WEBHOOK_PATH = '/api/webhooks/authing';

/**
 * Starts the Nest application in this test process with the given
 * environment. The configuration is read when the application module is
 * first imported, so the module registry is reset for every application.
 */
export async function startApp(
  environment: Record<string, string>,
): Promise<NestExpressApplication> {
  Object.assign(process.env, environment);
  vi.resetModules();
  const { createApp } = await import('../../src/create-app.js');
  const app = await createApp();
  await app.init();
  return app;
}

/** Runs work inside a fresh `RebuildModule` application context bound to the given database and storage. */
async function withRebuildContext<T>(
  databaseUrl: string,
  storage: StorageAccess,
  work: (context: INestApplicationContext) => Promise<T>,
): Promise<T> {
  Object.assign(process.env, coverImportEnvironment(databaseUrl, storage));
  vi.resetModules();
  const { NestFactory } = await import('@nestjs/core');
  const { RebuildModule } = await import('../../src/rebuild.module.js');
  const context = await NestFactory.createApplicationContext(RebuildModule, {
    abortOnError: false,
    logger: false,
  });
  try {
    return await work(context);
  } finally {
    await context.close();
  }
}

/**
 * Runs the cover import in this test process, as rebuild.ts runs it, from
 * the covers in the storage into the database. Like startApp it sets the
 * environment and resets the module registry first, so the import reads
 * this configuration. A failure is thrown as it is.
 */
export function importCovers(
  databaseUrl: string,
  storage: StorageAccess,
): Promise<CoverImportSummary> {
  return withRebuildContext(databaseUrl, storage, async (context) => {
    const { CoverImportService } = await import('../../src/modules/book/cover-import.service.js');
    return context.get(CoverImportService).importCovers();
  });
}

/**
 * Runs the lesson content import in this test process, as rebuild.ts runs it,
 * from object storage into `lesson_units` and `lesson_items`.
 */
export function importLessonContent(
  databaseUrl: string,
  storage: StorageAccess,
): Promise<ContentImportSummary> {
  return withRebuildContext(databaseUrl, storage, async (context) => {
    const { ContentImportService } =
      await import('../../src/modules/lesson/content-import.service.js');
    return context.get(ContentImportService).importContent();
  });
}

/**
 * Starts the Authing stand-in with the tests' user pool and webhook secret.
 * It holds its reports to the webhook until a test delivers them, so a test
 * decides when Authing's notification arrives.
 */
export function startTestAuthingStub(): Promise<AuthingStub> {
  return startAuthingStub({ ...TEST_AUTHING, delivery: 'manual' });
}

export interface AppWithServices {
  app: NestExpressApplication;
  services: StartedServices;
  /** The Authing stand-in the application deletes accounts at, reporting to its webhook. */
  authing: AuthingStub;
  /** The connection URL of the migrated database the application uses. */
  databaseUrl: string;
  /** Closes the application, the stand-in and removes the containers. */
  stop: () => Promise<void>;
}

export interface StartAppOptions {
  /** Enables `/api/ops/*` routes with this Bearer secret when set. */
  opsApiKey?: string;
}

/**
 * Starts the throwaway database, storage, Redis and OIDC provider and the
 * Authing stand-in, migrates the database, uploads the sample covers into
 * the storage and imports them, and starts the application against them.
 * The application listens on the loopback, so the stand-in can call its
 * webhook as Authing would.
 */
export async function startAppWithServices(
  options: StartAppOptions = {},
): Promise<AppWithServices> {
  const services = await startServices();
  let authing: AuthingStub | undefined;
  try {
    authing = await startTestAuthingStub();
    const databaseUrl = services.database.getConnectionUri();
    await migrate(databaseUrl);
    await uploadSampleCovers(services.storage);
    await importCovers(databaseUrl, services.storage);
    const access = {
      ...accessTo(services, authing.origin),
      ...(options.opsApiKey === undefined ? {} : { opsApiKey: options.opsApiKey }),
    };
    const app = await startApp(apiEnvironment(access));
    await app.listen(0, '127.0.0.1');
    authing.reportTo(`${await app.getUrl()}${WEBHOOK_PATH}`);
    const started = authing;
    const stop = async () => {
      await app.close();
      await started.close();
      await services.stop();
    };
    return { app, services, authing, databaseUrl, stop };
  } catch (error) {
    await authing?.close();
    await services.stop();
    throw error;
  }
}

export interface AppWithoutServices {
  app: NestExpressApplication;
  /** The port the database, the bucket, Redis and the OIDC issuer point at, on which nothing listens. */
  closedPort: number;
}

/**
 * Starts the application with the database, the bucket, Redis and the OIDC
 * issuer pointing at a closed port, for tests that need no container: every
 * health check fails at once, so GET /api/health answers 503.
 */
export async function startAppWithoutServices(): Promise<AppWithoutServices> {
  const closedPort = await freePort();
  const app = await startApp(
    apiEnvironment({
      databaseUrl: `postgresql://thinklet:not-used@127.0.0.1:${closedPort}/thinklet`,
      storage: {
        endpoint: `http://127.0.0.1:${closedPort}`,
        bucket: 'bucket',
        accessKeyId: 'access-key-id',
        secretAccessKey: 'secret-access-key',
      },
      oidc: {
        issuer: `http://127.0.0.1:${closedPort}/default`,
        clientId: 'client-id',
        clientSecret: 'client-secret',
      },
      redisUrl: `redis://127.0.0.1:${closedPort}`,
    }),
  );
  return { app, closedPort };
}

export type RunningProcess = BuiltProcess & WatchedProcess;

/**
 * Runs the built long-running entry point (dist/main.js) as a separate
 * process with only the given variables, plus what the OS needs to start it.
 */
export function runBuiltApp(environment: Record<string, string>): RunningProcess {
  const { child, output } = spawnBuiltEntry('main.js', environment);
  const exited = new Promise<number | null>((resolve) => child.on('exit', resolve));
  return { child, output, exited };
}

export interface BuiltAppWithServices {
  services: StartedServices;
  /** The Authing stand-in the built api deletes accounts at, reporting to its webhook. */
  authing: AuthingStub;
  /** The address the built api listens on. */
  api: string;
  /** Stops the api, waits for it to exit and returns everything it wrote. */
  stopApp: () => Promise<string>;
  /** Stops the api if it still runs, closes the stand-in and removes the containers. */
  stop: () => Promise<void>;
}

/**
 * Migrates the services, uploads the sample covers and imports them with
 * the built import, runs the built api against them and the stand-in and
 * waits until it answers.
 */
async function runMigratedBuiltApp(
  services: StartedServices,
  authing: AuthingStub,
): Promise<{ running: RunningProcess; port: number }> {
  const databaseUrl = services.database.getConnectionUri();
  await migrate(databaseUrl);
  await uploadSampleCovers(services.storage);
  await importBuiltCovers(databaseUrl, services.storage);
  const port = await freePort();
  const running = runBuiltApp({
    ...apiEnvironment(accessTo(services, authing.origin)),
    PORT: String(port),
  });
  try {
    await waitForHttp(running, port);
  } catch (error) {
    running.child.kill();
    throw error;
  }
  return { running, port };
}

/**
 * Starts the throwaway services and the Authing stand-in, migrates the
 * database and runs the built api against them, for tests that read what
 * the api writes, as the platform's log collector would.
 */
export async function startBuiltAppWithServices(): Promise<BuiltAppWithServices> {
  const services = await startServices();
  let authing: AuthingStub | undefined;
  let started: { running: RunningProcess; port: number };
  try {
    authing = await startTestAuthingStub();
    started = await runMigratedBuiltApp(services, authing);
  } catch (error) {
    await authing?.close();
    await services.stop();
    throw error;
  }
  const { running, port } = started;
  const api = `http://127.0.0.1:${port}`;
  authing.reportTo(`${api}${WEBHOOK_PATH}`);
  const stand = authing;
  return {
    services,
    authing: stand,
    api,
    stopApp: async () => {
      running.child.kill();
      await running.exited;
      return running.output();
    },
    stop: async () => {
      running.child.kill();
      await stand.close();
      await services.stop();
    },
  };
}
