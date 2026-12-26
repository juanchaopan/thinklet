import { deleteOwnAccount, notify, userDeletedNotification } from '../support/account-deletion.js';
import { startBuiltAppWithServices, type BuiltAppWithServices } from '../support/app.js';
import { TEST_LOGTO } from '../support/containers.js';
import { query } from '../support/database.js';
import { createFamily, signInParent } from '../support/families.js';
import { signLogtoWebhook } from '../support/logto-stub.js';

/** The personal data of the parents whose accounts are deleted, each value its own. */
const PERSONAL = {
  name: '周子航logs',
  email: 'zihang.logs@example.com',
  familyName: '林悦的家logs',
};

/** The subject of the parent at the identity provider, read from the database. */
async function subjectOf(databaseUrl: string, parentId: string): Promise<string> {
  const [row] = await query<{ oidc_subject: string }>(
    databaseUrl,
    'select oidc_subject from parents where id = $1',
    [parentId],
  );
  return row?.oidc_subject ?? '';
}

/**
 * Deletes accounts every way the api knows on the running api: a parent's
 * own deletion that Logto refuses, then one it takes, Logto's notifications
 * with a forged signature and with a valid one; then stops the api and
 * answers everything it wrote.
 */
async function logsOfDeletions(
  started: BuiltAppWithServices,
): Promise<{ written: string; forgedSignature: string; validSignature: string }> {
  const { api, logto, services } = started;
  const databaseUrl = services.database.getConnectionUri();
  const parent = await signInParent(api, { name: PERSONAL.name, email: PERSONAL.email });
  const admin = await signInParent(api, { name: PERSONAL.name, email: PERSONAL.email });
  await createFamily(api, admin, { name: PERSONAL.familyName, timezone: 'Asia/Shanghai' });
  const adminSubject = await subjectOf(databaseUrl, admin.id);

  logto.failDeletions('error');
  const refused = await deleteOwnAccount(api, parent);
  logto.failDeletions(undefined);
  const deleted = await deleteOwnAccount(api, parent);
  const reports = await logto.deliverReports();
  const payload = userDeletedNotification(adminSubject);
  const rawPayload = JSON.stringify(payload);
  const forgedSignature = signLogtoWebhook(rawPayload, 'forged-signing-key');
  const validSignature = signLogtoWebhook(rawPayload, TEST_LOGTO.webhookSigningKey);
  const forged = await notify(api, payload, 'forged-signing-key');
  const reported = await notify(api, payload);

  expect([refused.status, deleted.status, forged.status, reported.status]).toEqual([
    502, 204, 401, 200,
  ]);
  expect(reports.map(({ status }) => status)).toEqual([200]);
  return { written: await started.stopApp(), forgedSignature, validSignature };
}

// Deleting accounts goes through Logto's Management API with the M2M app
// secret and a Bearer token, and Logto's webhook proves itself with an
// HMAC-SHA256 signature: none of the secrets, tokens, or signatures is ever
// logged, nor the deleted parents' personal data. A failure of Logto is
// logged with its status only. The built api runs as a separate process and
// everything it writes is read, as the platform's log collector would.
describe('Logs of deleting accounts', () => {
  let started: BuiltAppWithServices | undefined;
  let written = '';
  let forgedSignature = '';
  let validSignature = '';

  beforeAll(async () => {
    started = await startBuiltAppWithServices();
    ({ written, forgedSignature, validSignature } = await logsOfDeletions(started));
  });

  afterAll(async () => {
    await started?.stop();
  });

  it('hold the requests and the failure of Logto with its status', () => {
    expect(written).toContain('/api/me');
    expect(written).toContain('/api/webhooks/logto');
    expect(written).toContain('Logto management API failed');
    expect(written).toContain('status 500');
  });

  it('hold no secret of Logto, no management token and no webhook signature', () => {
    const tokens = started?.logto.issuedTokens ?? [];

    expect(tokens.length).toBeGreaterThan(0);
    for (const secret of [
      TEST_LOGTO.m2mAppSecret,
      TEST_LOGTO.webhookSigningKey,
      'forged-signing-key',
      forgedSignature,
      validSignature,
      ...tokens,
    ]) {
      expect(written).not.toContain(secret);
    }
  });

  it("hold none of the deleted parents' personal data", () => {
    for (const value of Object.values(PERSONAL)) {
      expect(written).not.toContain(value);
    }
  });
});
