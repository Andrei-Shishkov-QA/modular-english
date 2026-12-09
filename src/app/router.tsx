import { signal } from '@preact/signals';
import type { App } from './boot';
import { DevData } from './screens/DevData';
import { Home } from './screens/Home';
import { ModuleScreen } from './screens/ModuleScreen';
import { VoiceSettings } from './screens/VoiceSettings';
import { Words } from './screens/Words';
import { GOOGLE_KEY } from './recognition';
import { RecognitionSettings } from './screens/RecognitionSettings';
import { Settings } from './screens/Settings';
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
    case '/m/constructions/normal': // занятие сразу с главной (v0.2)
    case '/m/constructions/short':
    case '/m/constructions/review':
      return (
        <ModuleScreen
          key={route.value}
          app={app}
          id="constructions"
          title="Конструкции"
          params={{ view: 'lesson', mode: route.value.split('/')[3] }}
        />
      );
    case '/settings':
      return <Settings app={app} />;
    case '/settings/voice':
      return <VoiceSettings app={app} />;
    case '/settings/asr': // распознавание речи (ADR-0020)
    case '/dev/asr':
      return (
        <RecognitionSettings
          engines={app.platform.asrEngines(() => app.core.deviceSettings.get<string>(GOOGLE_KEY))}
          settings={app.core.deviceSettings}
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
