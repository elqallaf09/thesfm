import { expect } from '@playwright/test';
import { test } from './protected-preview-manifest';

test('the PWA manifest keeps one same-origin credentialed link and its installation identity', async ({ page }) => {
  await page.goto('/');
  const link = page.locator('head link[rel="manifest"]');
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute('href', '/manifest.webmanifest');
  await expect(link).toHaveAttribute('crossorigin', 'use-credentials');

  const response = await page.request.get('/manifest.webmanifest', { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/manifest+json');
  expect(await response.json()).toMatchObject({
    id: '/sfm-app',
    start_url: '/today',
    scope: '/',
    display: 'standalone',
  });
});
