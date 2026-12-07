import { expect, test } from '@playwright/test';

// Шаг 6, часть 1: модуль конструкций встраивается ядром и получает пакет контента,
// в том числе офлайн. Экран занятия — часть 2.
test('модуль конструкций запускается и видит пакет контента офлайн', async ({ page, context }) => {
  await page.goto('./#/m/constructions');
  await expect(page.getByTestId('constructions-placeholder')).toContainText('Конструкций в пакете');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('constructions-placeholder')).toBeVisible();
  await expect(page.getByTestId('module-inactive')).toHaveCount(0);
});
