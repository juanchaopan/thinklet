import * as z from 'zod';
import './runtime.js';

/** The version of the user agreement and privacy policy a login agrees to (`.docs/design/rules.md`, "协议同意与法律协议页"). */
export const CONSENT_VERSION = '2026-12-26';

/** Response body of `POST /api/auth/logout`: the Logto address the browser goes to next. */
export const logoutResponseSchema = z.strictObject({
  endSessionUrl: z.url(),
});

export type LogoutResponse = z.infer<typeof logoutResponseSchema>;
