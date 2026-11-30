import { test as base } from '@playwright/test';

export const test = base.extend<{ protectedPreviewManifest: void }>({
  protectedPreviewManifest: [async ({ context, baseURL, browserName }, use) => {
    const origin = baseURL ? new URL(baseURL).origin : null;
    // Linux WebKit's internal manifest fetch can omit the Preview cookie even
    // with a credentialed manifest link. Replay only that static request using
    // the same authorized cookie jar as page.request, without following SSO
    // redirects or touching app/API/other-origin requests.
    if (browserName !== 'webkit' || !origin || !new URL(origin).hostname.endsWith('.vercel.app')
      || !process.env.E2E_EXPECTED_DEPLOYMENT_SHA) {
      await use();
      return;
    }

    await context.route(url => url.origin === origin && url.pathname === '/manifest.webmanifest', async route => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      const response = await context.request.get(route.request().url(), { maxRedirects: 0, failOnStatusCode: false });
      if (response.status() !== 200 || !response.headers()['content-type']?.includes('application/manifest+json')) {
        await route.abort();
        throw new Error(`Authenticated Preview manifest returned an invalid response (HTTP ${response.status()}).`);
      }
      await route.fulfill({ response });
    });
    await use();
  }, { auto: true }],
});
