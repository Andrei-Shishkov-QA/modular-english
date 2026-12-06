import { useSignal } from '@preact/signals';
import { applyBackup, downloadBackup, pickBackup, type PickOutcome } from '../backup-flow';
import type { App } from '../boot';
import styles from './Home.module.css';

type Ready = Extract<PickOutcome, { kind: 'ready' }>;

const when = (ms: number) =>
  new Date(ms).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

/** Кнопки «Скачать бэкап» / «Загрузить бэкап» и подтверждение замены (правило 5). */
export function BackupPanel({ app }: { app: App }) {
  const busy = useSignal(false);
  const message = useSignal('');
  const failed = useSignal(false);
  const pending = useSignal<Ready | null>(null);

  async function run(fn: () => Promise<string | void>) {
    busy.value = true;
    failed.value = false;
    try {
      const m = await fn();
      if (m) message.value = m;
    } catch (e) {
      failed.value = true;
      message.value = e instanceof Error ? e.message : String(e);
    } finally {
      busy.value = false;
    }
  }

  const download = () => run(() => downloadBackup(app));

  const pick = () =>
    run(async () => {
      pending.value = null;
      const r = await pickBackup(app);
      if (r.kind === 'error') throw new Error(r.message);
      if (r.kind === 'ready') pending.value = r;
      return r.kind === 'ready' ? '' : 'Файл не выбран.';
    });

  const apply = (p: Ready) =>
    run(async () => {
      const m = await applyBackup(app, p.parsed);
      pending.value = null;
      return m;
    });

  const p = pending.value;
  return (
    <section>
      <div class={styles['buttons']}>
        <button type="button" disabled={busy.value} onClick={download}>
          Скачать бэкап
        </button>
        <button type="button" disabled={busy.value} onClick={pick}>
          Загрузить бэкап
        </button>
      </div>

      {p && (
        <div class={styles['card']} data-testid="restore-confirm">
          <p>
            Файл «{p.fileName}» от {when(p.parsed.exportedAt)}, версия {p.parsed.appVersion}:
            попыток {p.parsed.counts.attempts}, сессий {p.parsed.counts.sessions}, слов{' '}
            {p.parsed.counts.items}.
          </p>
          <p>
            {p.currentHasData
              ? 'Текущие данные на этом устройстве будут заменены. Сначала можно скачать их.'
              : 'На этом устройстве данных нет — будут записаны данные из файла.'}
          </p>
          <div class={styles['buttons']}>
            {p.currentHasData && (
              <button type="button" disabled={busy.value} onClick={download}>
                Скачать текущие
              </button>
            )}
            <button type="button" disabled={busy.value} onClick={() => apply(p)}>
              Заменить данные
            </button>
            <button type="button" disabled={busy.value} onClick={() => (pending.value = null)}>
              Отмена
            </button>
          </div>
        </div>
      )}

      <p
        role="status"
        data-testid="backup-status"
        class={failed.value ? styles['warn'] : styles['note']}
      >
        {message.value}
      </p>
    </section>
  );
}
