import { expect, test, type Page } from '@playwright/test';

// Шаг 6: занятие от начала до итога на настоящем пакете R-01 (Chromium + WebKit iPhone).

async function solveTiles(page: Page) {
  const tiles = page.getByTestId('tile');
  await expect(tiles.first()).toBeVisible();
  const n = await tiles.count();
  for (let i = 0; i < n; i++) await page.locator(`[data-testid="tile"][data-order="${i}"]`).click();
  await page.getByRole('button', { name: 'Готово' }).click();
}

test('занятие от начала до итога: знакомство → плитки → вслух → итог', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('constructions-link').click();
  const list = page.getByTestId('construction');
  await expect(list).toHaveCount(10);
  await expect(list.first()).toContainText('Ядро — учить первым');
  await expect(list.nth(1)).toHaveAttribute('data-locked', 'true');
  await page.getByTestId('start-normal').click();

  const intro = page.getByTestId('intro');
  await expect(intro).toBeVisible();
  await expect(intro.locator('li')).not.toHaveCount(0);
  await intro.getByRole('button', { name: 'Попробовать' }).click();

  await solveTiles(page);
  await expect(page.getByTestId('verdict')).toContainText('Верно');
  await page.getByTestId('next').click();

  await page.getByTestId('stage-go').click(); // экран «Новый этап»
  await expect(page.getByTestId('task')).toHaveAttribute('data-mechanic', 'slot');
  await page.getByTestId('said').click();
  await expect(page.getByTestId('reference')).toBeVisible();
  await page.getByTestId('self-ok').click();
  await expect(page.getByText('Заданий: 2')).toBeVisible();

  await page.getByTestId('stop').click();
  await expect(page.getByTestId('summary-counts')).toContainText('Заданий: 2 · верно: 2');
  await expect(page.getByTestId('summary-table').locator('tbody tr')).toHaveCount(1);
  await page.getByTestId('finish').click();
  await expect(page.getByTestId('start')).toBeVisible();
  await expect(list.first()).toHaveAttribute('data-stage', '1');

  // всё записано в журнал ядра — видно в настройках («Мои данные»)
  await page.goto('./#/settings');
  await expect(page.getByTestId('data-counts')).toContainText('Попыток: 2');
});

test('модуль работает офлайн после первого открытия', async ({ page, context }) => {
  await page.goto('./#/m/constructions');
  await expect(page.getByTestId('start')).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('start')).toBeVisible();
  await expect(page.getByTestId('module-inactive')).toHaveCount(0);
});

test('главная: тема и цвет меняются и сохраняются', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'sunset');
  await page.getByTestId('settings-link').click();
  await page.getByRole('radio', { name: 'Тёмная' }).click();
  await page.getByRole('radio', { name: 'Океан' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'ocean');
  await page.waitForTimeout(300); // запись в IndexedDB — асинхронная
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'ocean');
});

test('главная: «Начать занятие» сразу открывает занятие', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('lesson-link').click();
  await expect(page.getByTestId('intro')).toBeVisible();
});
