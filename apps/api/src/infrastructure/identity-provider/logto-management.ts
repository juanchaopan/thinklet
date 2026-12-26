import { Logger } from '@nestjs/common';
import { z } from 'zod';

/** How long each call to Logto's Management API may take (`.docs/design/interfaces.md`, "调用的外部接口"). */
export const MANAGEMENT_TIMEOUT_MS = 10_000;

/** OIDC token endpoint where M2M credentials are exchanged for a Management API token. */
export const LOGTO_TOKEN_PATH = '/oidc/token';

/** Management API users endpoint prefix (`DELETE /api/users/<id>`). */
export const LOGTO_USERS_PATH = '/api/users';

/** The step of deleting a user that failed: getting the management token or deleting. */
export type ManagementStep = 'token' | 'delete';

/**
 * Logto did not delete the user: it answered with an error, a malformed
 * response, or no answer within the timeout. The message names the step
 * and what went wrong, never a token or a secret.
 */
export class IdentityProviderError extends Error {
  override readonly name = 'IdentityProviderError';

  constructor(
    readonly step: ManagementStep,
    readonly reason: string,
  ) {
    super(`Logto management API failed at ${step}: ${reason}`);
  }
}

/** A successful token response: at minimum a non-empty access token. */
const tokenAnswerSchema = z.object({
  access_token: z.string().min(1),
});

/** What the client needs: Logto's root origin and the M2M application credentials. */
export interface LogtoManagementOptions {
  endpoint: string;
  /** Optional Management API resource URI; defaults to `${endpoint}/api`. */
  managementResource?: string;
  m2mAppId: string;
  m2mAppSecret: string;
  timeoutMs?: number;
  /** The fetch the calls are made with; Node's own unless a test gives another. */
  fetch?: typeof fetch;
}

/** Why a call got no answer: it ran out of time or could not reach Logto. */
function noAnswer(error: unknown): string {
  return error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'unreachable';
}

/**
 * Parses JSON from a response body, or returns undefined when it is not valid
 * JSON. Transport/abort errors while reading the body are rethrown so the
 * caller classifies them as timeout or unreachable rather than bad status.
 */
async function jsonOf(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
}

/**
 * Logto Management API client, used to delete a parent's account in Logto
 * when the parent deletes their account on this site. Every deletion
 * requests a fresh M2M access token with Basic auth and `client_credentials`
 * for `managementResource` (defaulting to `<endpoint>/api`), then calls
 * `DELETE /api/users/<encodeURIComponent(id)>`. Each call times out after
 * MANAGEMENT_TIMEOUT_MS. Failures log only the step, reason and HTTP status
 * (never a token, secret or response body) and throw IdentityProviderError.
 */
export class LogtoManagement {
  private readonly logger = new Logger(LogtoManagement.name);
  private readonly timeoutMs: number;
  private readonly fetch: typeof fetch;
  private readonly basicAuthHeader: string;
  private readonly apiResource: string;

  constructor(private readonly options: LogtoManagementOptions) {
    this.timeoutMs = options.timeoutMs ?? MANAGEMENT_TIMEOUT_MS;
    this.fetch = options.fetch ?? fetch;
    const credentials = Buffer.from(`${options.m2mAppId}:${options.m2mAppSecret}`, 'utf8').toString(
      'base64',
    );
    this.basicAuthHeader = `Basic ${credentials}`;
    this.apiResource = options.managementResource ?? `${options.endpoint}/api`;
  }

  /** Deletes the user with the given id in Logto; resolves once Logto confirms deletion. */
  async deleteUser(userId: string): Promise<void> {
    const accessToken = await this.requestAccessToken();
    await this.deleteUserWithToken(userId, accessToken);
  }

  private async requestAccessToken(): Promise<string> {
    let response: Response;
    let body: unknown;
    try {
      response = await this.fetch(new URL(LOGTO_TOKEN_PATH, this.options.endpoint), {
        method: 'POST',
        headers: {
          authorization: this.basicAuthHeader,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          resource: this.apiResource,
          scope: 'all',
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      body = await jsonOf(response);
    } catch (error) {
      throw this.failure('token', noAnswer(error));
    }
    const parsed = tokenAnswerSchema.safeParse(body);
    if (!response.ok || !parsed.success) {
      throw this.failure('token', `status ${response.status}`, response.status);
    }
    return parsed.data.access_token;
  }

  private async deleteUserWithToken(userId: string, accessToken: string): Promise<void> {
    let response: Response;
    try {
      response = await this.fetch(
        new URL(`${LOGTO_USERS_PATH}/${encodeURIComponent(userId)}`, this.options.endpoint),
        {
          method: 'DELETE',
          headers: { authorization: `Bearer ${accessToken}` },
          redirect: 'error',
          signal: AbortSignal.timeout(this.timeoutMs),
        },
      );
      await response.body?.cancel().catch(() => undefined);
    } catch (error) {
      throw this.failure('delete', noAnswer(error));
    }
    if (!response.ok) {
      throw this.failure('delete', `status ${response.status}`, response.status);
    }
  }

  private failure(step: ManagementStep, reason: string, status?: number): IdentityProviderError {
    this.logger.error(
      { step, reason, ...(status === undefined ? {} : { status }) },
      'Logto management API failed',
    );
    return new IdentityProviderError(step, reason);
  }
}
