import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Counts } from '@core/backup/backup';
import { Page } from '@ui/Page';
import type { App } from '../boot';
import { applyLook, DEFAULT_LOOK, loadLook, saveLook, SCHEMES, THEMES, type Look } from '../theme';
import { BackupPanel } from './BackupPanel';
import styles from './Home.module.css';
import s from './Settings.module.css';

/** Настройки (v0.2): оформление, голос и распознавание, мои данные и бэкап, служебное. */
export function Settings({ app }: { app: App }) {
  const look = useSignal<Look>(DEFAULT_LOOK);
  const counts = useSignal<Counts | null>(null);
  const userId = app.user.value.id;
  const version = app.dataVersion.value;

  useEffect(() => {
    void loadLook(app.core.deviceSettings).then((l) => (look.value = l));
  }, []);
  useEffect(() => {
    void app.core
      .forUser(userId)
      .counts()
      .then((c) => (counts.value = c));
  }, [userId, version]);

  const change = (next: Partial<Look>) => {
    look.value = { ...look.value, ...next };
    applyLook(document, look.value);
    void saveLook(app.core.deviceSettings, next);
  };

  const c = counts.value;
  const persisted = app.core.persistence.persisted;
  return (
    <Page title="Настройки" back={{ href: '#/', label: 'Главная' }}>
      <h2 class={styles['h2']}>Оформление</h2>
      <div class={s['segments']} role="radiogroup" aria-label="Тема" data-testid="theme">
        {THEMES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={look.value.theme === t.id}
            class={look.value.theme === t.id ? s['on'] : ''}
            onClick={() => change({ theme: t.id })}
          >
            {t.title}
          </button>
        ))}
      </div>
      <div class={s['swatches']} role="radiogroup" aria-label="Цвет" data-testid="scheme">
        {SCHEMES.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={look.value.scheme === x.id}
            class={`${s['swatch']} ${look.value.scheme === x.id ? s['picked'] : ''}`}
            style={{ '--l': x.light, '--d': x.dark }}
            onClick={() => change({ scheme: x.id })}
          >
            <span class={s['dot']} aria-hidden="true" />
            {x.title}
          </button>
        ))}
      </div>

      <h2 class={styles['h2']}>Звук и микрофон</h2>
      <nav class={s['links']}>
        <a href="#/settings/voice" data-testid="voice-link">
          Голос озвучки
        </a>
        <a href="#/settings/asr" data-testid="asr-link">
          Распознавание речи
        </a>
        <a href="#/dev/mic" data-testid="mic-link">
          Проверка микрофона
        </a>
      </nav>

      <h2 class={styles['h2']}>Мои данные</h2>
      <p data-testid="data-counts">
        {c ? `Попыток: ${c.attempts} · сессий: ${c.sessions} · слов: ${c.items}` : 'Считаю…'}
      </p>
      <p class={persisted ? styles['ok'] : styles['warn']} data-testid="persistence">
        {persisted
          ? 'Браузер обещал не стирать данные. Бэкап всё равно полезен.'
          : 'Браузер может стереть данные, если сайт долго не открывать. Скачивайте бэкап.'}
      </p>
      <BackupPanel app={app} />
      <p class={styles['note']}>
        <a href="#/dev/data">Служебное: тестовые данные</a>
      </p>
    </Page>
  );
}
