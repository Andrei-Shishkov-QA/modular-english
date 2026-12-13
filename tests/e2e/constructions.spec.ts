import { expect, test, type Page } from '@playwright/test';

// Карточки как в DuoCards (ADR-0023) на настоящем пакете (Chromium + WebKit iPhone).

/** Смахнуть карточку мышью/пальцем от x0 на dx. */
async function swipe(page: Page, x0: number, dx: number) {
  const box = await page.getByTestId('card-face').boundingBox();
  if (!box) throw new Error('нет карточки');
  const y = box.y + box.height / 2;
  await page.mouse.move(x0, y);
  await page.mouse.down();
  await page.mouse.move(x0 + dx / 2, y + 2, { steps: 5 });
  await page.mouse.move(x0 + dx, y + 2, { steps: 5 });
  await page.mouse.up();
}

test('занятие на карточках: на слух → «Показать» → кнопки и смахивание → итог', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByTestId('constructions-link').click();
  const list = page.getByTestId('construction');
  await expect(list).toHaveCount(10);
  await expect(list.first()).toContainText('to be + adjective');
  await expect(page.getByTestId('start')).toHaveCount(0); // занятия по программе скрыты
  await list.first().click();
  await page.getByTestId('study').click();

  const card = page.getByTestId('flashcard');
  await expect(card).toHaveAttribute('data-direction', 'listen');
  await expect(page.getByTestId('stage-pill')).toContainText('этап 1: на слух');
  await expect(page.getByTestId('card-en')).toHaveCount(0);

  // 1) кнопка «Знаю»
  await page.getByTestId('reveal').click();
  await expect(page.getByTestId('card-en')).toBeVisible();
  await expect(page.getByTestId('card-ru')).toBeVisible();
  await page.getByTestId('know').click();
  await expect(page.getByTestId('cards-count')).toHaveText('1');

  // 2) смахивание вправо — знаю (от середины экрана)
  await page.getByTestId('reveal').click();
  const width = page.viewportSize()?.width ?? 400;
  await swipe(page, width / 2 - 40, 160);
  await expect(page.getByTestId('cards-count')).toHaveText('2');

  // 3) от самого края — жест системы, карточка не уезжает
  await page.getByTestId('reveal').click();
  await swipe(page, 4, 200);
  await expect(page.getByTestId('know')).toBeVisible();
  await expect(page.getByTestId('cards-count')).toHaveText('2');

  // 4) влево — не знаю
  await swipe(page, width / 2 + 40, -160);
  await expect(page.getByTestId('cards-count')).toHaveText('3');

  // ✕ — сразу выход без итога (ADR-0025): ответы уже в журнале
  await page.getByTestId('stop').click();
  await expect(page.getByTestId('construction-card')).toBeVisible();
  await expect(page.getByTestId('card-stages')).toContainText('2 / 32');
  await page.getByTestId('card-back').click();
  await expect(list.first()).toHaveAttribute('aria-label', /Этап 1 из 4/);

  // всё записано в журнал ядра — видно в настройках («Мои данные»)
  await page.goto('./#/settings');
  await expect(page.getByTestId('data-counts')).toContainText('Попыток: 3');
});

test('модуль работает офлайн после первого открытия', async ({ page, context }) => {
  await page.goto('./#/m/constructions');
  await expect(page.getByTestId('construction-list')).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('construction-list')).toBeVisible();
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

test('главная: занятий по программе нет; прямой адрес занятия ещё работает', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('constructions-link')).toBeVisible();
  await expect(page.getByTestId('lesson-link')).toHaveCount(0);
  await expect(page.getByTestId('review-link')).toHaveCount(0);
  await page.goto('./#/m/constructions/normal');
  await expect(page.getByTestId('flashcard')).toBeVisible();
});

test('«Понять»: шаг «Выбери шаблон» — тап, пометка и «почему», в журнал', async ({ page }) => {
  await page.goto('./#/m/constructions');
  await page.getByTestId('construction').first().click();
  await page.getByTestId('theory').locator('summary').first().click();
  await page.getByTestId('understand-block').locator('summary').click();
  await page.getByTestId('u-step-pick').click();
  await page.getByTestId('u-why').click();
  await expect(page.getByTestId('u-why-text')).toBeVisible();
  await page.locator('[data-testid="u-option"][data-right="true"]').click();
  await expect(page.getByTestId('u-verdict')).toHaveAttribute('data-ok', 'true');
  await page.getByTestId('u-next').click();
  await expect(page.getByTestId('u-count')).toHaveText('2 / 6');
  await page.getByTestId('u-stop').click();
  await page.getByTestId('theory').locator('summary').first().click();
  await page.getByTestId('understand-block').locator('summary').click();
  await expect(page.getByTestId('u-step-pick')).toContainText('верно 1 из 6');
});
