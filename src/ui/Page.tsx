import type { ComponentChildren } from 'preact';
import styles from './Page.module.css';

interface Props {
  title: string;
  /** Ссылка «назад» над заголовком: адрес и подпись. */
  back?: { href: string; label: string };
  /** Кнопка справа от заголовка (например, настройки). */
  action?: ComponentChildren;
  /** Строка под заголовком. */
  subtitle?: string;
  /** Заголовок поменьше — для длинного названия на главной. */
  small?: boolean;
  children?: ComponentChildren;
}

/** Каркас экрана: «назад», заголовок и содержимое. Без бизнес-логики. */
export function Page({ title, back, action, subtitle, small, children }: Props) {
  return (
    <main class={styles['page']}>
      {back && (
        <a href={back.href} class={styles['back']} data-testid="back">
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" />
          </svg>
          {back.label}
        </a>
      )}
      <div class={styles['head']}>
        <h1 class={`${styles['title']} ${small ? styles['small'] : ''}`}>{title}</h1>
        {action}
      </div>
      {subtitle && <p class={styles['subtitle']}>{subtitle}</p>}
      {children}
    </main>
  );
}
