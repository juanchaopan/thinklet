import type { INestApplicationContext } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { CoverImportSummary } from '../../src/modules/book/cover-import.service.js';
import type { ContentImportSummary } from '../../src/modules/lesson/content-import.service.js';
import { startLogtoStub, type LogtoStub } from './logto-stub.js';
import {
  accessTo,
  apiEnvironment,
  coverImportEnvironment,
  migrate,
  spawnBuiltEntry,
  startServices,
  TEST_LOGTO,
  type BuiltProcess,
  type ServiceAccess,
  type StartedServices,
  type StorageAccess,
} from './containers.js';
import { freePort, waitForHttp, type WatchedProcess } from './process.js';
import { seedSampleBooks } from './sample-books.js';
import { uploadSampleCovers } from './sample-covers.js';

/** The path of Logto's webhook on the api. */
const WEBHOOK_PATH = '/api/webhooks/logto';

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
 * Starts the Logto stand-in with the tests' M2M credentials and webhook signing
 * key. It holds its reports to the webhook until a test delivers them, so a
 * test decides when Logto's notification arrives.
 */
export function startTestLogtoStub(): Promise<LogtoStub> {
  return startLogtoStub({ ...TEST_LOGTO, delivery: 'manual' });
}

export interface AppWithServices {
  app: NestExpressApplication;
  services: StartedServices;
  /** The Logto stand-in the application deletes accounts at, reporting to its webhook. */
  logto: LogtoStub;
  /** The connection URL of the migrated database the application uses. */
  databaseUrl: string;
  /** Closes the application, the stand-in and removes the containers. */
  stop: () => Promise<void>;
}

export interface StartAppOptions {
  /** Enables `/api/ops/*` routes with this Bearer secret when set. */
  opsApiKey?: string;
  /** Seeds the 31 sample books and imports their covers for catalog and cover tests. */
  withSampleBooks?: boolean;
}

/**
 * Starts the throwaway database, storage, Redis and OIDC provider and the
 * Logto stand-in, migrates the database (optionally seeding the 31 sample
 * books and importing their covers), and starts the application against them.
 * The application listens on the loopback, so the stand-in can call its
 * webhook as Logto would.
 */
export async function startAppWithServices(
  options: StartAppOptions = {},
): Promise<AppWithServices> {
  const services = await startServices();
  let logto: LogtoStub | undefined;
  try {
    logto = await startTestLogtoStub();
    const databaseUrl = services.database.getConnectionUri();
    await migrate(databaseUrl);
    if (options.withSampleBooks) {
      await seedSampleBooks(databaseUrl);
      await uploadSampleCovers(services.storage);
      await importCovers(databaseUrl, services.storage);
    }
    const access = {
      ...accessTo(services, logto.origin),
      ...(options.opsApiKey === undefined ? {} : { opsApiKey: options.opsApiKey }),
    };
    const app = await startApp(apiEnvironment(access));
    await app.listen(0, '127.0.0.1');
    logto.reportTo(`${await app.getUrl()}${WEBHOOK_PATH}`);
    const started = logto;
    const stop = async () => {
      await app.close();
      await started.close();
      await services.stop();
    };
    return { app, services, logto, databaseUrl, stop };
  } catch (error) {
    await logto?.close();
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
export async function startAppWithoutServices(
  siteConfig?: ServiceAccess['siteConfig'],
): Promise<AppWithoutServices> {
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
      ...(siteConfig === undefined ? {} : { siteConfig }),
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
  /** The Logto stand-in the built api deletes accounts at, reporting to its webhook. */
  logto: LogtoStub;
  /** The address the built api listens on. */
  api: string;
  /** Stops the api, waits for it to exit and returns everything it wrote. */
  stopApp: () => Promise<string>;
  /** Stops the api if it still runs, closes the stand-in and removes the containers. */
  stop: () => Promise<void>;
}

/**
 * Migrates the services, runs the built api against them and the stand-in,
 * and waits until it answers.
 */
async function runMigratedBuiltApp(
  services: StartedServices,
  logto: LogtoStub,
): Promise<{ running: RunningProcess; port: number }> {
  const databaseUrl = services.database.getConnectionUri();
  await migrate(databaseUrl);
  const port = await freePort();
  const running = runBuiltApp({
    ...apiEnvironment(accessTo(services, logto.origin)),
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
 * Starts the throwaway services and the Logto stand-in, migrates the
 * database and runs the built api against them, for tests that read what
 * the api writes, as the platform's log collector would.
 */
export async function startBuiltAppWithServices(): Promise<BuiltAppWithServices> {
  const services = await startServices();
  let logto: LogtoStub | undefined;
  let started: { running: RunningProcess; port: number };
  try {
    logto = await startTestLogtoStub();
    started = await runMigratedBuiltApp(services, logto);
  } catch (error) {
    await logto?.close();
    await services.stop();
    throw error;
  }
  const { running, port } = started;
  const api = `http://127.0.0.1:${port}`;
  logto.reportTo(`${api}${WEBHOOK_PATH}`);
  const stand = logto;
  return {
    services,
    logto: stand,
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
