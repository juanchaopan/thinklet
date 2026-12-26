import { expect, type APIRequestContext } from '@playwright/test';
import {
  opsBatchKeysResponseSchema,
  opsDeliverKeyResponseSchema,
  opsSendNoticeResponseSchema,
  type OpsBatchKeysRequest,
  type OpsBatchKeysResponse,
  type OpsDeliverKeyRequest,
  type OpsDeliverKeyResponse,
  type OpsSendNoticeRequest,
  type OpsSendNoticeResponse,
} from '@thinklet/contracts';

/** Authorization header for `/api/ops/*` using the throwaway key set by `run-e2e.ts`. */
function opsHeaders(): Record<string, string> {
  const key = process.env['TEST_OPS_API_KEY'];
  if (!key) {
    throw new Error('Set TEST_OPS_API_KEY to the ops API key of the site (task test-e2e sets it)');
  }
  return { Authorization: `Bearer ${key}` };
}

/** Mints a batch of single-use unlock keys via `POST /api/ops/unlock-keys/batch`. */
export async function opsBatchUnlockKeys(
  request: APIRequestContext,
  body: OpsBatchKeysRequest,
): Promise<OpsBatchKeysResponse> {
  const response = await request.post('/api/ops/unlock-keys/batch', {
    data: body,
    headers: opsHeaders(),
  });
  expect(response.status()).toBe(201);
  return opsBatchKeysResponseSchema.parse(await response.json());
}

/** Sends a parent inbox notice or warning via `POST /api/ops/inbox/notice`. */
export async function opsSendNotice(
  request: APIRequestContext,
  body: OpsSendNoticeRequest,
): Promise<OpsSendNoticeResponse> {
  const response = await request.post('/api/ops/inbox/notice', {
    data: body,
    headers: opsHeaders(),
  });
  expect(response.status()).toBe(201);
  return opsSendNoticeResponseSchema.parse(await response.json());
}

/** Delivers an inbox-bound unlock key card via `POST /api/ops/inbox/deliver-key`. */
export async function opsDeliverKey(
  request: APIRequestContext,
  body: OpsDeliverKeyRequest,
): Promise<OpsDeliverKeyResponse> {
  const response = await request.post('/api/ops/inbox/deliver-key', {
    data: body,
    headers: opsHeaders(),
  });
  expect(response.status()).toBe(201);
  return opsDeliverKeyResponseSchema.parse(await response.json());
}
