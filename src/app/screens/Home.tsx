import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { Page } from '@ui/Page';
import type { App } from '../boot';
import styles from './Home.module.css';

/** Главная (макет v0.2): занятие, разделы, настройки — шестерёнкой. Данные и бэкап — в настройках. */
/**
 * Занятия по всей программе (10 / 5 минут, «Повторение») пока скрыты: учим по одной
 * конструкции из её карточки (решение Андрея 2026-12-11). Код маршрутов остаётся.
 */
const PROGRAM_LESSONS = false;

export function Home({ app }: { app: App }) {
  const words = useSignal<number | null>(null);
  const userId = app.user.value.id;
  const version = app.dataVersion.value;

  useEffect(() => {
    void app.core
      .forUser(userId)
      .counts()
      .then((c) => (words.value = c.items));
  }, [userId, version]);

  const persisted = app.core.persistence.persisted;
  const settings = (
    <a href="#/settings" class={styles['icon']} aria-label="Настройки" data-testid="settings-link">
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
          <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
          <circle cx="12" cy="12" r="3" />
        </g>
      </svg>
    </a>
  );

  return (
    <Page title="Модульный английский" action={settings} small>
      {app.core.appVersion.includes('-beta') && (
        <p class={styles['beta']} data-testid="beta-banner">
          Бета-версия: здесь новое до выкладки. <a href="../">Основная версия</a>
        </p>
      )}
      {PROGRAM_LESSONS && (
        <section class={styles['hero']}>
          <p class={styles['kicker']}>Конструкции</p>
          <p class={styles['heroTitle']}>Занятие на 10 минут</p>
          <p class={styles['heroSub']}>Разминка, повторение и новое — по порядку.</p>
          <a href="#/m/constructions/normal" class={styles['heroBtn']} data-testid="lesson-link">
            Начать занятие
          </a>
          <a href="#/m/constructions/short" class={styles['heroLink']} data-testid="short-link">
            Короткое — 5 минут
          </a>
        </section>
      )}

      <p class={styles['section']}>Разделы</p>
      <nav class={styles['rows']}>
        <Row
          href="#/m/constructions"
          letter="К"
          title="Конструкции"
          sub="Порядок изучения и карточки"
          testId="constructions-link"
        />
        <Row
          href="#/words"
          letter="С"
          title="Слова"
          sub={`Мой словарь и импорт из DuoCards${words.value === null ? '' : ` · ${words.value}`}`}
          testId="words-link"
        />
        {PROGRAM_LESSONS && (
          <Row
            href="#/m/constructions/review"
            letter="П"
            title="Повторение"
            sub="Только то, что пора повторить"
            testId="review-link"
          />
        )}
      </nav>

      {!persisted && (
        <p class={styles['warn']} data-testid="persistence">
          Браузер может стереть данные, если сайт долго не открывать. Бэкап — в{' '}
          <a href="#/settings">настройках</a>.
        </p>
      )}
      <p class={styles['foot']}>
        <span data-testid="app-version">Версия {app.core.appVersion}</span> · данные хранятся на
        этом телефоне
      </p>
    </Page>
  );
}

function Row(props: { href: string; letter: string; title: string; sub: string; testId: string }) {
  return (
    <a href={props.href} class={styles['row']} data-testid={props.testId}>
      <span class={styles['letter']} aria-hidden="true">
        {props.letter}
      </span>
      <span class={styles['rowText']}>
        <span class={styles['rowTitle']}>{props.title}</span>
        <span class={styles['rowSub']}>{props.sub}</span>
      </span>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" class={styles['chev']}>
        <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" />
      </svg>
    </a>
  );
}
