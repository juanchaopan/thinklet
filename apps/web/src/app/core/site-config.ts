import { Injectable, inject, signal } from '@angular/core';
import { siteConfigResponseSchema, type SiteConfigResponse } from '@thinklet/contracts';
import { Api } from './api';

/** Fallback configuration used before loading completes or when `/api/site-config` fails. */
export const EMPTY_SITE_CONFIG: SiteConfigResponse = {
  icpFiling: null,
  publicSecurityFiling: null,
  supportEmail: null,
};

/**
 * Loads public site compliance configuration (`GET /api/site-config`) once
 * and exposes it as a readonly signal. Any network, HTTP or parse failure
 * silently keeps the all-null fallback so public and legal pages never break
 * or show an error toast.
 */
@Injectable({ providedIn: 'root' })
export class SiteConfig {
  private readonly api = inject(Api);

  private readonly current = signal<SiteConfigResponse>(EMPTY_SITE_CONFIG);
  private loading: Promise<SiteConfigResponse> | undefined;

  readonly config = this.current.asReadonly();

  /** Loads the configuration once; later calls share the same request. */
  load(): Promise<SiteConfigResponse> {
    this.loading ??= this.fetch();
    return this.loading;
  }

  /** Clears the cached configuration so the next `load()` fetches again. */
  reset(): void {
    this.loading = undefined;
    this.current.set(EMPTY_SITE_CONFIG);
  }

  private async fetch(): Promise<SiteConfigResponse> {
    try {
      const loaded = await this.api.get('/api/site-config', siteConfigResponseSchema);
      this.current.set(loaded);
      return loaded;
    } catch {
      return this.current();
    }
  }
}
