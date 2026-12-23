import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  COMPONENT_CACHE_HEADER_RULES,
  COMPONENT_IMMUTABLE_CACHE_CONTROL,
  COMPONENT_REVALIDATE_CACHE_CONTROL,
  componentCacheControl,
  WEB_SECURITY_HEADERS,
} from './security-headers.ts';

interface AngularJson {
  projects: Record<string, { architect: { serve: { options: { headers?: unknown } } } }>;
}

describe('WEB_SECURITY_HEADERS', () => {
  it('holds exactly the values of the design', () => {
    // Written out in full, so a directive lost or reordered in the list shows
    // up here. `media-src 'self' blob:` lets the sound component loop its
    // silent clip from a blob: address (decision 0046).
    expect(WEB_SECURITY_HEADERS).toEqual({
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Permissions-Policy':
        'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()',
      'Referrer-Policy': 'no-referrer',
    });
  });

  it('is what ng serve sends, through the copy in angular.json', async () => {
    const angularJson = JSON.parse(
      await readFile(new URL('../angular.json', import.meta.url), 'utf8'),
    ) as AngularJson;

    expect(angularJson.projects['web']?.architect.serve.options.headers).toEqual(
      WEB_SECURITY_HEADERS,
    );
  });
});

describe('componentCacheControl', () => {
  it('defines immutable caching for versioned component files and revalidation for index files', () => {
    expect(COMPONENT_CACHE_HEADER_RULES).toEqual([
      {
        source: '/lesson/components/v/:path*',
        cacheControl: COMPONENT_IMMUTABLE_CACHE_CONTROL,
      },
      {
        source: '/lesson/components/manifests.json',
        cacheControl: COMPONENT_REVALIDATE_CACHE_CONTROL,
      },
      {
        source: '/lesson/components/catalog.json',
        cacheControl: COMPONENT_REVALIDATE_CACHE_CONTROL,
      },
    ]);
  });

  it('matches versioned component paths and index files only', () => {
    expect(componentCacheControl('/lesson/components/v/0123456789ab/music/piano/piano.json')).toBe(
      'public, max-age=31536000, immutable',
    );
    expect(componentCacheControl('/lesson/components/manifests.json')).toBe(
      'public, max-age=0, must-revalidate',
    );
    expect(componentCacheControl('/lesson/components/catalog.json')).toBe(
      'public, max-age=0, must-revalidate',
    );
    expect(componentCacheControl('/lesson/components/v/')).toBeNull();
    expect(componentCacheControl('/lesson/components/music/piano/piano.json')).toBeNull();
    expect(componentCacheControl('/index.html')).toBeNull();
  });
});
