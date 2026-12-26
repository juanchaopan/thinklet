import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { http, HttpResponse } from 'msw';
import { worker } from '../../testing/network';
import { SITE_CONFIG_WITH_FILING, stubError } from '../../testing/sample-data';
import { EMPTY_SITE_CONFIG, SiteConfig } from './site-config';

function siteConfig(): SiteConfig {
  TestBed.configureTestingModule({ providers: [provideHttpClient()] });
  return TestBed.inject(SiteConfig);
}

describe('SiteConfig', () => {
  it('starts empty and loads the public site configuration once', async () => {
    let calls = 0;
    worker.use(
      http.get('/api/site-config', () => {
        calls += 1;
        return HttpResponse.json(SITE_CONFIG_WITH_FILING);
      }),
    );
    const service = siteConfig();

    expect(service.config()).toEqual(EMPTY_SITE_CONFIG);

    const [first, second] = await Promise.all([service.load(), service.load()]);

    expect(first).toEqual(SITE_CONFIG_WITH_FILING);
    expect(second).toEqual(SITE_CONFIG_WITH_FILING);
    expect(service.config()).toEqual(SITE_CONFIG_WITH_FILING);
    expect(calls).toBe(1);
  });

  it.each([
    ['the server returns 500', () => stubError('get /api/site-config', 500, 'internal')],
    [
      'the request gets no answer',
      () => worker.use(http.get('/api/site-config', () => HttpResponse.error())),
    ],
    [
      'the body breaks its contract',
      () =>
        worker.use(
          http.get('/api/site-config', () =>
            HttpResponse.json({ icpFiling: 123, publicSecurityFiling: null, supportEmail: null }),
          ),
        ),
    ],
  ])('silently keeps the empty fallback when %s', async (_case, fail) => {
    fail();
    const service = siteConfig();

    expect(await service.load()).toEqual(EMPTY_SITE_CONFIG);
    expect(service.config()).toEqual(EMPTY_SITE_CONFIG);
  });

  it('retries on a later load after a transient failure and caches once it succeeds', async () => {
    let calls = 0;
    worker.use(
      http.get('/api/site-config', () => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json({ error: { code: 'internal' } }, { status: 500 });
        }
        return HttpResponse.json(SITE_CONFIG_WITH_FILING);
      }),
    );
    const service = siteConfig();

    expect(await service.load()).toEqual(EMPTY_SITE_CONFIG);
    expect(service.config()).toEqual(EMPTY_SITE_CONFIG);

    expect(await service.load()).toEqual(SITE_CONFIG_WITH_FILING);
    expect(service.config()).toEqual(SITE_CONFIG_WITH_FILING);

    expect(await service.load()).toEqual(SITE_CONFIG_WITH_FILING);
    expect(calls).toBe(2);
  });
});
