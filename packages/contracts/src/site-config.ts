import * as z from 'zod';
import './runtime.js';

/** Public security filing record shown in the public footer when both fields are configured. */
export const publicSecurityFilingSchema = z.strictObject({
  number: z.string().min(1),
  code: z.string().regex(/^[0-9]+$/),
});

/** Response body of `GET /api/site-config`: public filing notices and support email. */
export const siteConfigResponseSchema = z.strictObject({
  icpFiling: z.string().min(1).nullable(),
  publicSecurityFiling: publicSecurityFilingSchema.nullable(),
  supportEmail: z.email().nullable(),
});

export type PublicSecurityFiling = z.infer<typeof publicSecurityFilingSchema>;
export type SiteConfigResponse = z.infer<typeof siteConfigResponseSchema>;
