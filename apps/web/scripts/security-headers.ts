// The security response headers of every page and static file of the web app
// (`.docs/design/interfaces.md`, "安全响应头"). This one list is what the
// generated vercel.json, the end-to-end test server and `ng serve` send;
// angular.json cannot import it, so a unit test keeps its copy equal.
// Responses under `/api` carry the api's own headers instead.

/** Header name to value, in the casing they are sent with. */
export const WEB_SECURITY_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  // Scripts, images, fonts and requests only from this origin; inline styles
  // are allowed because the Angular runtime inserts component styles as
  // <style> elements. Audio plays from this origin and from blob: addresses
  // made on the page: the sound component's silent clip, looped to keep a
  // phone's audio able to play (decision 0046). No page may embed this one.
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self'",
    "font-src 'self'",
    "media-src 'self' blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  // Device features the platform does not use; only names Chrome knows, since
  // an unknown one is reported as a console error.
  'Permissions-Policy': [
    'accelerometer=()',
    'camera=()',
    'geolocation=()',
    'gyroscope=()',
    'magnetometer=()',
    'microphone=()',
    'payment=()',
    'usb=()',
  ].join(', '),
  // No request a page makes, and no link it follows, carries its address, so
  // a family code in `/join/<code>` or a token in `/child/qr/<token>` never
  // leaves the page in a Referer.
  'Referrer-Policy': 'no-referrer',
});

/** Immutable one-year cache header for build-hashed lesson component assets. */
export const COMPONENT_IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

/** Revalidation cache header for lesson component index files (`manifests.json`, `catalog.json`). */
export const COMPONENT_REVALIDATE_CACHE_CONTROL = 'public, max-age=0, must-revalidate';

const COMPONENT_VERSIONED_PREFIX = '/lesson/components/v/';
const COMPONENT_INDEX_PATHS: readonly string[] = Object.freeze([
  '/lesson/components/manifests.json',
  '/lesson/components/catalog.json',
]);

/**
 * Cache-Control rules for published lesson component files
 * (`.docs/design/interfaces.md`, "前端静态组件缓存头"), shared by the
 * generated vercel.json and the end-to-end static server.
 */
export const COMPONENT_CACHE_HEADER_RULES: ReadonlyArray<{
  readonly source: string;
  readonly cacheControl: string;
}> = Object.freeze([
  Object.freeze({
    source: `${COMPONENT_VERSIONED_PREFIX}:path*`,
    cacheControl: COMPONENT_IMMUTABLE_CACHE_CONTROL,
  }),
  ...COMPONENT_INDEX_PATHS.map((source) =>
    Object.freeze({ source, cacheControl: COMPONENT_REVALIDATE_CACHE_CONTROL }),
  ),
]);

/** Returns the Cache-Control header value for a published lesson component path, or null. */
export function componentCacheControl(pathname: string): string | null {
  if (
    pathname.startsWith(COMPONENT_VERSIONED_PREFIX) &&
    pathname.length > COMPONENT_VERSIONED_PREFIX.length
  ) {
    return COMPONENT_IMMUTABLE_CACHE_CONTROL;
  }
  if (COMPONENT_INDEX_PATHS.includes(pathname)) {
    return COMPONENT_REVALIDATE_CACHE_CONTROL;
  }
  return null;
}
