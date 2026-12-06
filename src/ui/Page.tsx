import type { ComponentChildren } from 'preact';
import styles from './Page.module.css';

interface Props {
  title: string;
  children?: ComponentChildren;
}

/** Каркас экрана: заголовок и содержимое. Без бизнес-логики. */
export function Page({ title, children }: Props) {
  return (
    <main class={styles['page']}>
      <h1 class={styles['title']}>{title}</h1>
      {children}
    </main>
  );
}
