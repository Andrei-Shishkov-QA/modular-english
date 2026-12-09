import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Counts } from '@core/backup/backup';
import { Page } from '@ui/Page';
import type { App } from '../boot';
import { BackupPanel } from './BackupPanel';
import styles from './Home.module.css';

export function Home({ app }: { app: App }) {
  const counts = useSignal<Counts | null>(null);
  const userId = app.user.value.id;
  const version = app.dataVersion.value;

  useEffect(() => {
    void app.core
      .forUser(userId)
      .counts()
      .then((c) => (counts.value = c));
  }, [userId, version]);

  const c = counts.value;
  const persisted = app.core.persistence.persisted;

  return (
    <Page title="Модульный английский">
      <p class={styles['version']} data-testid="app-version">
        Версия {app.core.appVersion}
      </p>
      <p>Тренажёр английских конструкций до автоматизма.</p>
      <p>
        <a href="#/m/constructions" class={styles['main']} data-testid="constructions-link">
          Конструкции — занятие 10 минут
        </a>
      </p>

      <h2 class={styles['h2']}>Мои данные</h2>
      <p data-testid="data-counts">
        {c ? `Попыток: ${c.attempts} · сессий: ${c.sessions} · слов: ${c.items}` : 'Считаю…'}
      </p>
      <p>
        <a href="#/words" data-testid="words-link">
          Мои слова{c ? ` (${c.items})` : ''} — импорт из Duocards
        </a>
      </p>
      <p class={persisted ? styles['ok'] : styles['warn']} data-testid="persistence">
        {persisted
          ? 'Браузер обещал не стирать данные. Бэкап всё равно полезен.'
          : 'Браузер может стереть данные, если сайт долго не открывать. Скачивайте бэкап.'}
      </p>
      <p>
        <a href="#/settings/voice" data-testid="voice-link">
          Голос озвучки
        </a>{' '}
        ·{' '}
        <a href="#/settings/asr" data-testid="asr-link">
          Распознавание речи
        </a>
      </p>
      <BackupPanel app={app} />
      <p class={styles['note']}>
        {/* В приложении с экрана «Домой» адресной строки нет — поэтому ссылка, а не только адрес. */}
        <a href="#/dev/data">Служебное: тестовые данные</a> ·{' '}
        <a href="#/dev/mic" data-testid="mic-link">
          проверка микрофона
        </a>
      </p>
    </Page>
  );
}
