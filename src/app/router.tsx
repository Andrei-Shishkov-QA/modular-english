import { signal } from '@preact/signals';
import type { Platform } from './platform';
import { Home } from './screens/Home';
import { TtsSpike } from './spike/TtsSpike';

/**
 * Hash-маршруты (ADR-0001): GitHub Pages не умеет отдавать SPA по любым путям.
 * Неизвестный адрес ведёт на главный экран.
 */
export function routeFromHash(hash: string): string {
  const path = hash.replace(/^#/, '');
  return path === '' ? '/' : path;
}

const route = signal(routeFromHash(window.location.hash));
window.addEventListener('hashchange', () => {
  route.value = routeFromHash(window.location.hash);
});

export function Router({ platform }: { platform: Platform }) {
  switch (route.value) {
    case '/spike/tts': // скрытая страница спайка озвучки (C-28, C-77)
      return <TtsSpike speech={platform.speech} />;
    default:
      return <Home version={__APP_VERSION__} />;
  }
}
