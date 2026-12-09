import { signal } from '@preact/signals';
import type { App } from './boot';
import { DevData } from './screens/DevData';
import { Home } from './screens/Home';
import { ModuleScreen } from './screens/ModuleScreen';
import { VoiceSettings } from './screens/VoiceSettings';
import { Words } from './screens/Words';
import { AsrSpike, GOOGLE_KEY, SENS_KEY } from './spike/AsrSpike';
import { MicSpike } from './spike/MicSpike';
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

export function Router({ app }: { app: App }) {
  switch (route.value) {
    case '/spike/tts': // скрытая страница спайка озвучки (C-28, C-77)
      return <TtsSpike speech={app.platform.speech} />;
    case '/words':
      return <Words app={app} />;
    case '/m/constructions':
      return <ModuleScreen app={app} id="constructions" title="Конструкции" />;
    case '/settings/voice':
      return <VoiceSettings app={app} />;
    case '/dev/asr': // проверка распознавания речи (ADR-0019, C-28)
      return (
        <AsrSpike
          engines={[
            ...app.platform.asrEngines(() => app.core.deviceSettings.get<string>(GOOGLE_KEY)),
            ...(app.platform.asr ? [app.platform.asr] : []),
          ]}
          sensStore={{
            get: () => app.core.deviceSettings.get<number>(SENS_KEY),
            set: (v) => app.core.deviceSettings.set(SENS_KEY, v),
          }}
          keyStore={{
            get: () => app.core.deviceSettings.get<string>(GOOGLE_KEY),
            set: (k) => app.core.deviceSettings.set(GOOGLE_KEY, k),
          }}
          random={app.platform.random}
          clock={app.platform.clock}
        />
      );
    case '/dev/mic': // проверка микрофона: начало речи без кнопки «Сказал» (C-91)
      return <MicSpike mic={app.platform.mic} random={app.platform.random} />;
    case '/dev/data': // скрытая страница тестовых данных для проверки бэкапа
      return <DevData app={app} />;
    default:
      return <Home app={app} />;
  }
}
