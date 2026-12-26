import { provideRouter } from '@angular/router';
import { render } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/accessibility';
import { EMPTY_SITE_CONFIG, SITE_CONFIG_WITH_FILING } from '../../../testing/sample-data';
import { expectFilingLinks, expectFooterWithoutFiling } from '../../../testing/site-config';
import { SiteFooter } from './site-footer';

describe('SiteFooter', () => {
  it('shows the legal links and copyright without filing links when config is empty', async () => {
    await render(SiteFooter, {
      inputs: { config: EMPTY_SITE_CONFIG },
      providers: [provideRouter([])],
    });

    expectFooterWithoutFiling();
    await expectNoAxeViolations();
  });

  it('renders external ICP and public security filing links when configured', async () => {
    await render(SiteFooter, {
      inputs: { config: SITE_CONFIG_WITH_FILING },
      providers: [provideRouter([])],
    });

    expectFilingLinks();
    await expectNoAxeViolations();
  });
});
