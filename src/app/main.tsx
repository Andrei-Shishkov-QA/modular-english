import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { Page } from '@ui/Page';
import { boot } from './boot';
import { createPlatform } from './platform';
import { Router } from './router';
import './styles.css';

// Сервис-воркер: кэширует приложение для работы офлайн и тихо обновляет его.
registerSW({ immediate: true });

const root = document.getElementById('root');
if (root) {
  render(<Page title="Модульный английский">Загрузка…</Page>, root);
  boot(createPlatform(), __APP_VERSION__).then(
    (app) => render(<Router app={app} />, root),
    (e: unknown) =>
      render(
        <Page title="Не удалось запустить">
          <p>Хранилище браузера недоступно. Закройте другие вкладки приложения и откройте снова.</p>
          <p data-testid="boot-error">{e instanceof Error ? e.message : String(e)}</p>
        </Page>,
        root,
      ),
  );
}
