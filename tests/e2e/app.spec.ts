import { expect, test } from '@playwright/test';
import pkg from '../../package.json' with { type: 'json' };

test('главный экран: название и версия', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Модульный английский' })).toBeVisible();
  await expect(page.getByTestId('app-version')).toHaveText(`Версия ${pkg.version}`);
});

test('манифест PWA: имя, режим приложения, иконки', async ({ page, request }) => {
  await page.goto('./');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBeTruthy();
  const manifest = await (await request.get(href ?? '')).json();
  expect(manifest.name).toBe('Модульный английский');
  expect(manifest.display).toBe('standalone');
  const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  for (const icon of manifest.icons) {
    expect((await request.get(icon.src)).ok()).toBe(true);
  }
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
});

test('после первого открытия работает офлайн', async ({ page, context }) => {
  await page.goto('./');
  // Ждём, пока сервис-воркер установится и возьмёт страницу под контроль.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('app-version')).toBeVisible();
  await page.goto('./#/spike/tts');
  await expect(page.getByRole('heading', { name: 'Спайк: озвучка' })).toBeVisible();
  await context.setOffline(false);
});

test('скрытая страница спайка озвучки открывается и показывает отчёт', async ({ page }) => {
  await page.goto('./#/spike/tts');
  await expect(page.getByRole('heading', { name: 'Спайк: озвучка' })).toBeVisible();
  // В безголовом браузере голосов может не быть — страница всё равно должна дать отчёт.
  const unavailable = page.getByTestId('tts-unavailable');
  const summary = page.getByTestId('tts-summary');
  await expect(unavailable.or(summary)).toBeVisible();
  if (await summary.isVisible()) {
    await expect(summary).not.toHaveText('Загружаю голоса…');
    await page.locator('input[type="range"]').fill('0.75');
    await expect(page.getByTestId('tts-rate')).toHaveText('0.75');
  }
  await expect(page.getByText('Спайк TTS — отчёт')).toBeVisible();
});

test('сервис-воркер включает новую версию сразу, не ждёт закрытия окон', async ({ request }) => {
  // Регрессия v0.0.2: новая версия скачивалась, но ждала, пока закроют все окна приложения.
  const sw = await (await request.get('sw.js')).text();
  expect(sw).toContain('self.skipWaiting()');
  expect(sw).toContain('clientsClaim()');
});
