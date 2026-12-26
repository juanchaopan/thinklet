import { createHmac, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

// A stand-in for Logto's Management API and its webhook, for tests and the
// development machine: it exchanges the M2M app id and secret (via Basic
// auth + client_credentials form) for a Bearer access token, deletes users
// at `DELETE /api/users/:id`, and reports every deletion to the api's
// webhook signed with HMAC-SHA256 in `logto-signature-sha-256`. It imports
// nothing but Node.js, so the end-to-end environment and `task dev`, which
// Node.js runs directly, can start it too. It keeps everything in memory.

/** OIDC token endpoint where M2M credentials are exchanged for a Management API token. */
export const STUB_TOKEN_PATH = '/oidc/token';
/** Management API users endpoint prefix (`DELETE /api/users/:id`). */
export const STUB_USERS_PATH = '/api/users';
/** The header Logto's webhook carries its HMAC-SHA256 signature in. */
export const STUB_WEBHOOK_SIGNATURE_HEADER = 'logto-signature-sha-256';
/** The event Logto's webhook reports deleted users with. */
export const STUB_USER_DELETED_EVENT = 'User.Deleted';

/** Computes Logto's lowercase hex HMAC-SHA256 signature for a raw webhook payload. */
export function signLogtoWebhook(payload: string | Buffer, signingKey: string): string {
  return createHmac('sha256', signingKey).update(payload).digest('hex');
}

/** What a deletion does instead of succeeding: answer with an error, or never answer. */
export type DeletionFailure = 'error' | 'hang';

/**
 * When deletions are reported to the webhook: once the test asks for it
 * (`manual`), or by itself that many milliseconds after the deletion.
 */
export type WebhookDelivery = 'manual' | number;

export interface LogtoStubOptions {
  m2mAppId: string;
  m2mAppSecret: string;
  webhookSigningKey: string;
  /** The interface to listen on; the loopback unless given. */
  host?: string;
  /** The port to listen on; a free one unless given. */
  port?: number;
  /** The api's webhook address; it can also be given later with `reportTo`. */
  webhookUrl?: string;
  delivery?: WebhookDelivery;
}

/** A notification the stand-in sent to the webhook and the status the webhook answered. */
export interface DeliveredReport {
  userId: string;
  status: number;
}

export interface LogtoStub {
  /** The root origin of the Management API, `LOGTO_ENDPOINT` for the api. */
  readonly origin: string;
  /** The ids of the users deleted so far, in order. */
  readonly deletedUserIds: readonly string[];
  /** Every management token handed out so far, for tests that look for them where they must not be. */
  readonly issuedTokens: readonly string[];
  /** Sets the address of the api's webhook. */
  reportTo: (webhookUrl: string) => void;
  /** Makes every deletion fail as given from now on, or succeed again when undefined. */
  failDeletions: (failure: DeletionFailure | undefined) => void;
  /** Deletes users as the platform team does in Logto's console, queuing one webhook per user. */
  deleteInConsole: (userIds: string[]) => void;
  /** Sends every report not sent yet and answers what the webhook said to each. */
  deliverReports: () => Promise<DeliveredReport[]>;
  /** Waits until every report sent by itself has been answered. */
  settled: () => Promise<void>;
  /** Stops listening and drops every connection, also one left hanging. */
  close: () => Promise<void>;
}

/** Reads the raw UTF-8 body of a request. */
async function textOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Writes a JSON response with the given status. */
function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

/** Extracts and decodes `:id` from `DELETE /api/users/:id`, or returns undefined if malformed. */
function userIdFromPath(url: string | undefined): string | undefined {
  const prefix = `${STUB_USERS_PATH}/`;
  if (!url?.startsWith(prefix)) {
    return undefined;
  }
  const segment = url.slice(prefix.length);
  if (segment === '' || segment.includes('/') || segment.includes('?')) {
    return undefined;
  }
  try {
    const decoded = decodeURIComponent(segment);
    return decoded === '' ? undefined : decoded;
  } catch {
    return undefined;
  }
}

/** Starts the stand-in and resolves once it listens. */
export async function startLogtoStub(options: LogtoStubOptions): Promise<LogtoStub> {
  const issuedTokens: string[] = [];
  const deletedUserIds: string[] = [];
  const held: string[] = [];
  const inFlight = new Set<Promise<unknown>>();
  const pendingTimers = new Set<() => void>();
  let closed = false;
  let webhookUrl = options.webhookUrl;
  let failure: DeletionFailure | undefined;
  const delivery = options.delivery ?? 'manual';
  const expectedBasic = `Basic ${Buffer.from(
    `${options.m2mAppId}:${options.m2mAppSecret}`,
    'utf8',
  ).toString('base64')}`;
  let stubOrigin = '';

  /**
   * Posts one `User.Deleted` notification to the webhook signed with
   * HMAC-SHA256 over the exact raw JSON string.
   */
  const send = async (userId: string): Promise<DeliveredReport> => {
    if (webhookUrl === undefined) {
      throw new Error('The stand-in has no webhook address to report to');
    }
    const payload = JSON.stringify({
      event: STUB_USER_DELETED_EVENT,
      data: { id: userId },
    });
    const signature = signLogtoWebhook(payload, options.webhookSigningKey);
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [STUB_WEBHOOK_SIGNATURE_HEADER]: signature,
      },
      body: payload,
      signal: AbortSignal.timeout(5_000),
    });
    await response.arrayBuffer();
    return { userId, status: response.status };
  };

  /** Holds the report, or sends it by itself after the delay. */
  const report = (userId: string): void => {
    if (delivery === 'manual') {
      held.push(userId);
      return;
    }
    if (closed) {
      return;
    }
    const sending = new Promise<boolean>((resolve) => {
      const cancel = (): void => {
        clearTimeout(timer);
        pendingTimers.delete(cancel);
        resolve(false);
      };
      const timer = setTimeout(() => {
        pendingTimers.delete(cancel);
        resolve(true);
      }, delivery);
      timer.unref();
      pendingTimers.add(cancel);
    })
      .then((shouldSend) => (shouldSend && !closed ? send(userId) : undefined))
      .catch((error: unknown) => {
        console.error('The Logto stand-in could not report a deletion:', error);
      });
    inFlight.add(sending);
    void sending.finally(() => inFlight.delete(sending));
  };

  const issueToken = (
    request: IncomingMessage,
    response: ServerResponse,
    rawBody: string,
  ): void => {
    if (request.headers.authorization !== expectedBasic) {
      sendJson(response, 401, { error: 'invalid_client' });
      return;
    }
    const form = new URLSearchParams(rawBody);
    if (
      form.get('grant_type') !== 'client_credentials' ||
      form.get('resource') !== `${stubOrigin}/api`
    ) {
      sendJson(response, 400, { error: 'invalid_request' });
      return;
    }
    const token = randomUUID();
    issuedTokens.push(token);
    sendJson(response, 200, {
      access_token: token,
      expires_in: 3600,
      token_type: 'Bearer',
      scope: 'all',
    });
  };

  const deleteUser = (request: IncomingMessage, response: ServerResponse, userId: string): void => {
    const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];
    if (token === undefined || !issuedTokens.includes(token)) {
      sendJson(response, 401, { message: 'Unauthorized' });
      return;
    }
    if (failure === 'hang') {
      return;
    }
    if (failure === 'error') {
      sendJson(response, 500, { message: 'Stand-in refused the deletion' });
      return;
    }
    deletedUserIds.push(userId);
    response.writeHead(204);
    response.end();
    report(userId);
  };

  const server = createServer((request, response) => {
    void textOf(request)
      .then((rawBody) => {
        if (request.method === 'POST' && request.url === STUB_TOKEN_PATH) {
          issueToken(request, response, rawBody);
          return;
        }
        if (request.method === 'DELETE') {
          const userId = userIdFromPath(request.url);
          if (userId !== undefined) {
            deleteUser(request, response, userId);
            return;
          }
        }
        sendJson(response, 404, { message: 'Not Found' });
      })
      .catch(() => {
        // Ignore abrupt client disconnects while reading the request body.
      });
  });
  await new Promise<void>((resolve) => {
    server.listen(options.port ?? 0, options.host ?? '127.0.0.1', resolve);
  });
  const { address, port } = server.address() as AddressInfo;
  const host = address.includes(':') ? `[${address}]` : address;
  stubOrigin = `http://${host}:${String(port)}`;

  return {
    origin: stubOrigin,
    deletedUserIds,
    issuedTokens,
    reportTo: (url) => {
      webhookUrl = url;
    },
    failDeletions: (next) => {
      failure = next;
    },
    deleteInConsole: (userIds) => {
      for (const userId of userIds) {
        deletedUserIds.push(userId);
        report(userId);
      }
    },
    deliverReports: async () => {
      const delivered: DeliveredReport[] = [];
      for (const userId of held.splice(0)) {
        delivered.push(await send(userId));
      }
      return delivered;
    },
    settled: async () => {
      await Promise.all([...inFlight]);
    },
    close: async () => {
      closed = true;
      for (const cancel of [...pendingTimers]) {
        cancel();
      }
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
