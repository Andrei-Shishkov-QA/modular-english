import { Page } from '@ui/Page';
import styles from './Home.module.css';

export function Home({ version }: { version: string }) {
  return (
    <Page title="Модульный английский">
      <p class={styles['version']} data-testid="app-version">
        Версия {version}
      </p>
      <p>Тренажёр английских конструкций до автоматизма.</p>
      <p class={styles['note']}>Это скелет приложения. Первые занятия появятся в версии 0.1.0.</p>
    </Page>
  );
}
