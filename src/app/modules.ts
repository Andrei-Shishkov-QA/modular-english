import type { ModuleManifest } from '@core/api';
import { bundledPacks } from '@core/content/bundled';
import { startModule, type ModuleState } from '@core/modules/host';
import { GOOGLE_KEY, selectedAsr } from './recognition';
import { voicedSpeech } from '@core/speech/voices';
import { manifest as constructions } from '@modules/constructions/manifest';
import type { App } from './boot';

/** Модули приложения (ADR-0004): новый модуль — новая строка здесь. */
export const MANIFESTS: readonly ModuleManifest[] = [constructions];

/** Ключ настройки устройства с выбранным голосом (ADR-0009). */
export const VOICE_KEY = 'voiceId';

const log = {
  warn: (m: string, x?: unknown) => console.warn(m, x ?? ''),
  error: (m: string, x?: unknown) => console.error(m, x ?? ''),
};

const started = new Map<string, Promise<ModuleState>>();

/** Запустить модуль для текущего пользователя (один раз на пользователя и модуль). */
export function moduleFor(app: App, id: string): Promise<ModuleState> {
  const userId = app.user.value.id;
  const key = `${userId}/${id}`;
  let p = started.get(key);
  if (!p) {
    const manifest = MANIFESTS.find((m) => m.id === id);
    const raw = app.platform.speech;
    p = manifest
      ? startModule(manifest, {
          user: app.core.forUser(userId),
          clock: app.platform.clock,
          random: app.platform.random,
          speech: raw ? voicedSpeech(raw, () => app.core.deviceSettings.get(VOICE_KEY)) : undefined,
          recognition: selectedAsr(
            app.platform.asrEngines(() => app.core.deviceSettings.get<string>(GOOGLE_KEY)),
            app.core.deviceSettings,
          ),
          packs: bundledPacks(),
          log,
          online: () => app.platform.network.online(),
        })
      : Promise.resolve({ status: 'inactive', reasons: [`модуля «${id}» нет`] });
    started.set(key, p);
  }
  return p;
}
