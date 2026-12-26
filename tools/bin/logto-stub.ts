import { startLogtoStub } from '../../apps/api/test/support/logto-stub.ts';

// `task dev` runs this to play Logto's Management API and webhook on the
// development machine with the stand-in the tests use. It listens on
// LOGTO_STUB_PORT, accepts the M2M app id and secret of the local .env,
// and reports every deletion a second later to the api's webhook at
// API_ORIGIN signed with LOGTO_WEBHOOK_SIGNING_KEY, as Logto reports one
// after it is done.

/** How long after a deletion it is reported, so the api has finished its own deletion first. */
const REPORT_DELAY_MS = 1_000;

/** The value of a variable the stand-in cannot start without. */
function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`${name} is not set; copy it from .env.example to .env`);
  }
  return value;
}

const stub = await startLogtoStub({
  port: Number(required('LOGTO_STUB_PORT')),
  m2mAppId: required('LOGTO_M2M_APP_ID'),
  m2mAppSecret: required('LOGTO_M2M_APP_SECRET'),
  webhookSigningKey: required('LOGTO_WEBHOOK_SIGNING_KEY'),
  webhookUrl: new URL('/api/webhooks/logto', required('API_ORIGIN')).toString(),
  delivery: REPORT_DELAY_MS,
});
console.log(`Logto stand-in listening on ${stub.origin}`);

const stop = () => {
  void stub.close().then(() => process.exit(0));
};
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
