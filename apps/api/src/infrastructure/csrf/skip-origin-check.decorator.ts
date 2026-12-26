import { SetMetadata } from '@nestjs/common';

/** Metadata key the Origin check reads to let a route's changes through from anywhere. */
export const SKIPS_ORIGIN_CHECK = 'thinklet:skips-origin-check';

/**
 * Marks a controller or a route whose changes do not come from the site's
 * pages, so the Origin check does not apply. Only Logto's webhook and the
 * platform ops routes are (`.docs/design/interfaces.md`, "通用约定"):
 * Logto's servers send the webhook with an HMAC-SHA256 signature, and ops
 * routes require the Bearer API key.
 */
export const SkipOriginCheck = (): ClassDecorator & MethodDecorator =>
  SetMetadata(SKIPS_ORIGIN_CHECK, true);
