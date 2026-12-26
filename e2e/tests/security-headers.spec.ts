import { expect, test } from '@playwright/test';
import { siteConfigResponseSchema } from '@thinklet/contracts';

// The security response headers from `.docs/design/interfaces.md`, with the
// `media-src 'self' blob:` that decision 0046 adds for the sound component's
// silent clip, stated here on their own rather than imported from the apps so
// the test checks the design and not the code under test. Names are lower
// case, as Playwright reports them.
const PERMISSIONS_POLICY =
  'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()';

const SHARED_HEADERS = {
  'x-content-type-options': 'nosniff',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': PERMISSIONS_POLICY,
  'referrer-policy': 'no-referrer',
};

const WEB_HEADERS = {
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  ...SHARED_HEADERS,
};

const API_HEADERS = {
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  ...SHARED_HEADERS,
};

/** An invitation address: the family code in it must not leave the page in a Referer. */
const INVITATION_PATH = '/join/7KQ4MZ';

const COMPONENT_REVALIDATE_CACHE_CONTROL = 'public, max-age=0, must-revalidate';
const COMPONENT_IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

/**
 * The security headers of a response, each name present even when the
 * response lacks it, so a missing header and a wrong value both show up in
 * the diff. A header sent twice arrives joined into one value and fails too.
 */
function securityHeaders(headers: Record<string, string>): Record<string, string | undefined> {
  return Object.fromEntries(Object.keys(WEB_HEADERS).map((name) => [name, headers[name]]));
}

test.describe('security response headers', () => {
  test(
    'the home page carries the web security headers',
    { tag: ['@smoke', '@production-safe'] },
    async ({ request }) => {
      const response = await request.get('/');

      expect(response.ok()).toBe(true);
      expect(securityHeaders(response.headers())).toEqual(WEB_HEADERS);
    },
  );

  test(
    'GET /api/health through the web origin carries the api security headers',
    { tag: ['@smoke', '@production-safe'] },
    async ({ request }) => {
      const response = await request.get('/api/health');

      expect(response.ok()).toBe(true);
      expect(securityHeaders(response.headers())).toEqual(API_HEADERS);
    },
  );

  test(
    'GET /api/site-config through the web origin returns 200 with valid JSON, public Cache-Control and api security headers',
    { tag: ['@smoke', '@production-safe'] },
    async ({ request }) => {
      const response = await request.get('/api/site-config');

      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toMatch(/^application\/json/);
      expect(securityHeaders(response.headers())).toEqual(API_HEADERS);
      expect(response.headers()['cache-control']).toMatch(/\bpublic\b/);
      siteConfigResponseSchema.parse(await response.json());
    },
  );

  test('a page at an invitation address carries the web security headers', async ({ request }) => {
    const response = await request.get(INVITATION_PATH);

    expect(response.ok()).toBe(true);
    expect(securityHeaders(response.headers())).toEqual(WEB_HEADERS);
  });

  test('the requests of a page at an invitation address carry no Referer', async ({ page }) => {
    const apiRequest = page.waitForRequest((sent) =>
      new URL(sent.url()).pathname.startsWith('/api/'),
    );

    await page.goto(INVITATION_PATH);

    const headers = await (await apiRequest).allHeaders();
    expect(headers['referer']).toBeUndefined();
  });

  test(
    'published lesson component index and versioned assets carry web security and cache headers',
    { tag: ['@smoke', '@production-safe'] },
    async ({ request }) => {
      const manifestsResponse = await request.get('/lesson/components/manifests.json');
      expect(manifestsResponse.ok()).toBe(true);
      expect(securityHeaders(manifestsResponse.headers())).toEqual(WEB_HEADERS);
      expect(manifestsResponse.headers()['cache-control']).toBe(COMPONENT_REVALIDATE_CACHE_CONTROL);

      const manifests = (await manifestsResponse.json()) as {
        version: string;
        components: Record<string, { category: string; scripts: string[] }>;
      };
      expect(manifests.version).toMatch(/^v\/[a-f0-9]+\/$/);
      const runtime = manifests.components['runtime'];
      expect(runtime).toBeDefined();
      expect(runtime?.scripts.length).toBeGreaterThan(0);

      const assetPath = `/lesson/components/${manifests.version}${runtime.category}/runtime/${runtime.scripts[0]}`;
      const assetResponse = await request.get(assetPath);
      expect(assetResponse.ok()).toBe(true);
      expect(securityHeaders(assetResponse.headers())).toEqual(WEB_HEADERS);
      expect(assetResponse.headers()['cache-control']).toBe(COMPONENT_IMMUTABLE_CACHE_CONTROL);

      const catalogResponse = await request.get('/lesson/components/catalog.json');
      expect(catalogResponse.ok()).toBe(true);
      expect(securityHeaders(catalogResponse.headers())).toEqual(WEB_HEADERS);
      expect(catalogResponse.headers()['cache-control']).toBe(COMPONENT_REVALIDATE_CACHE_CONTROL);
    },
  );
});
