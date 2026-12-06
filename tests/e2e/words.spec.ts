import { expect, test } from '@playwright/test';

// Шаг 4: импорт CSV Duocards → отчёт → повторный импорт ничего не добавляет → подтверждение части речи.
const SAMPLE = 'tests/fixtures/duocards-sample.csv';

async function importSample(page: import('@playwright/test').Page) {
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Импорт из Duocards (CSV)' }).click();
  await (await choosing).setFiles(SAMPLE);
}

test('импорт Duocards: отчёт, без дублей, подтверждение части речи', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('words-link').click();
  await expect(page.getByTestId('words-empty')).toContainText('Слов пока нет');

  await importSample(page);
  const report = page.getByTestId('import-report');
  await expect(report).toContainText('Записей в файле: 21. Добавлено 18');
  await expect(report).toContainText('запись 18: нет английской стороны');

  await importSample(page);
  await expect(report).toContainText('Добавлено 0, дополнено новыми значениями 0, уже было 20');

  // Спорное слово: выбрать часть речи вручную.
  await page.getByRole('tab', { name: /Проверить/ }).click();
  const struggle = page.getByTestId('word-row').filter({ hasText: 'struggle' });
  await struggle.getByRole('button', { name: 'глаг.' }).click();
  await page.getByRole('tab', { name: /Все/ }).click();
  await expect(
    page.getByTestId('word-row').filter({ hasText: 'struggle' }).getByText('подтверждено'),
  ).toBeVisible();

  // Остальные предложенные — одной кнопкой.
  await page.getByRole('button', { name: /Подтвердить все предложенные/ }).click();
  await expect(page.getByRole('tab', { name: /Предложено \(0\)/ })).toBeVisible();
  await expect(
    page.getByTestId('word-row').filter({ hasText: 'requirement' }).getByText('подтверждено'),
  ).toBeVisible();

  await page.getByRole('link', { name: '← На главный экран' }).click();
  await expect(page.getByTestId('data-counts')).toContainText('слов: 18');
});
