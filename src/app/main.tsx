import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { Page } from '@ui/Page';
import { boot } from './boot';
import { createPlatform } from './platform';
import { Router } from './router';
import { applyLook, loadLook } from './theme';
import './styles.css';

// Сервис-воркер: кэширует приложение для работы офлайн и тихо обновляет его.
// Приложение с экрана «Домой» на iPhone само почти не проверяет обновления (v0.1.2 не
// доезжала) — проверяем при каждом возврате в приложение и раз в минуту.
registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => void reg.update().catch(() => {});
    setInterval(check, 60_000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
  },
});

const root = document.getElementById('root');
if (root) {
  render(<Page title="Модульный английский">Загрузка…</Page>, root);
  boot(createPlatform(), __APP_VERSION__).then(
    async (app) => {
      applyLook(document, await loadLook(app.core.deviceSettings));
      render(<Router app={app} />, root);
    },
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
