import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// Сценарий 4 из ADR-0007: бэкап → очистка данных → восстановление → данные на месте.
// Меню «Поделиться» (iPhone) в безголовом браузере не проверить — оно в ручном чек-листе,
// поэтому здесь Web Share выключен и файл всегда скачивается.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'share', { value: undefined, configurable: true });
    Object.defineProperty(Navigator.prototype, 'canShare', {
      value: undefined,
      configurable: true,
    });
  });
});

const counts = (page: Page) => page.getByTestId('data-counts');

async function wipe(page: Page) {
  await page.goto('./#/dev/data');
  await page.getByRole('button', { name: 'Стереть все данные на устройстве' }).click();
  await page.getByRole('button', { name: /Точно стереть/ }).click();
  await expect(page.getByRole('heading', { name: 'Модульный английский' })).toBeVisible();
  await page.goto('./#/settings');
}

test('бэкап → очистка → восстановление', async ({ page }) => {
  await page.goto('./#/settings');
  await expect(counts(page)).toHaveText(/Попыток: 0/);

  await page.goto('./#/dev/data');
  const profile = await page.getByText(/Профиль:/).textContent();
  await page.getByRole('button', { name: 'Добавить 5 тестовых попыток' }).click();
  await expect(page.getByTestId('dev-status')).toHaveText(/5/);

  await page.goto('./#/settings');
  await expect(counts(page)).toHaveText('Попыток: 5 · сессий: 1 · слов: 0');

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать бэкап' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^modular-english-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const file = await download.path();
  const json = JSON.parse(readFileSync(file, 'utf8'));
  expect(json.format).toBe('modular-english-backup');
  expect(json.data.attempts).toHaveLength(5);
  await expect(page.getByTestId('backup-status')).toHaveText(/Бэкап скачан/);

  await wipe(page);
  await expect(counts(page)).toHaveText(/Попыток: 0/);

  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Загрузить бэкап' }).click();
  await (await choosing).setFiles(file);
  const confirm = page.getByTestId('restore-confirm');
  await expect(confirm).toContainText('попыток 5');
  await expect(confirm).toContainText('данных нет');
  await confirm.getByRole('button', { name: 'Заменить данные' }).click();

  await expect(page.getByTestId('backup-status')).toHaveText(/Бэкап восстановлен/);
  await expect(counts(page)).toHaveText('Попыток: 5 · сессий: 1 · слов: 0');

  // Профиль из бэкапа стал текущим и остаётся им после перезапуска.
  await page.reload();
  await expect(counts(page)).toHaveText(/Попыток: 5/);
  await page.goto('./#/dev/data');
  await expect(page.getByText(/Профиль:/)).toHaveText(profile ?? '');
});

test('чужой файл — понятная ошибка, данные не тронуты', async ({ page }) => {
  await page.goto('./#/settings');
  await expect(counts(page)).toHaveText(/Попыток: \d+/);
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Загрузить бэкап' }).click();
  await (
    await choosing
  ).setFiles({
    name: 'notes.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"hello":"world"}'),
  });
  await expect(page.getByTestId('backup-status')).toHaveText(/не бэкап/);
  await expect(page.getByTestId('restore-confirm')).toHaveCount(0);
});
