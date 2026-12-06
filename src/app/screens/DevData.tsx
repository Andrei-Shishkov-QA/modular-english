import { useSignal } from '@preact/signals';
import { Page } from '@ui/Page';
import type { App } from '../boot';
import { addTestAttempts } from '../dev-data';
import styles from './Home.module.css';

/**
 * Скрытая страница #/dev/data: тестовые попытки и полная очистка данных на устройстве.
 * Нужна, чтобы проверить бэкап руками и в e2e, пока нет модулей.
 */
export function DevData({ app }: { app: App }) {
  const status = useSignal('');
  const confirm = useSignal(false);
  const busy = useSignal(false);

  async function add() {
    busy.value = true;
    const n = await addTestAttempts(app);
    status.value = `Добавлено тестовых попыток: ${n}.`;
    busy.value = false;
  }

  async function wipe() {
    busy.value = true;
    await app.core.destroyAll();
    window.location.hash = '#/';
    window.location.reload();
  }

  return (
    <Page title="Тестовые данные">
      <p class={styles['note']}>
        Служебная страница для проверки бэкапа. Профиль: {app.user.value.id}
      </p>
      <div class={styles['buttons']}>
        <button type="button" disabled={busy.value} onClick={add}>
          Добавить 5 тестовых попыток
        </button>
        {!confirm.value ? (
          <button type="button" disabled={busy.value} onClick={() => (confirm.value = true)}>
            Стереть все данные на устройстве
          </button>
        ) : (
          <button type="button" class={styles['danger']} disabled={busy.value} onClick={wipe}>
            Точно стереть? Нажмите ещё раз
          </button>
        )}
      </div>
      <p role="status" data-testid="dev-status">
        {status.value}
      </p>
      <p>
        <a href="#/">← На главный экран</a>
      </p>
    </Page>
  );
}
