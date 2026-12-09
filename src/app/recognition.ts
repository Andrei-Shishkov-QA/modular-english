import type { Asr } from '@ports/asr';
import { limitForSensitivity } from '@shared/onset';

/**
 * Распознавание для модулей (ADR-0020): движок, выбранный на экране «Распознавание речи».
 * Google — по умолчанию (стабильнее), Apple — запасной бесплатный, «выключено» — самопроверка.
 * Настройки устройства (в бэкап не идут): движок, ключ Google, чувствительность.
 */

export type AsrEngine = 'google' | 'apple' | 'off';
export const ENGINE_KEY = 'asr.engine';
export const GOOGLE_KEY = 'asr.googleKey';
export const SENS_KEY = 'mic.sensitivity';

export interface Settings {
  get<T>(key: string): Promise<T | undefined>;
}

export class RecognitionOff extends Error {
  override name = 'RecognitionOff';
  constructor() {
    super('Распознавание выключено');
  }
}

export function selectedAsr(
  engines: { google: Asr; apple?: Asr | undefined },
  settings: Settings,
): Asr {
  const engine = async (): Promise<Asr | null> => {
    const e = (await settings.get<AsrEngine>(ENGINE_KEY)) ?? 'google';
    if (e === 'off') return null;
    if (e === 'apple') return engines.apple ?? null;
    return engines.google;
  };
  let current: Asr | null = null;
  return {
    engine: 'выбранный',
    isAvailable: () => true,
    async ready() {
      const a = await engine();
      if (!a) return false;
      if (a === engines.google) return !!(await settings.get<string>(GOOGLE_KEY))?.trim();
      return true;
    },
    async listen(opts) {
      const a = await engine();
      if (!a) throw new RecognitionOff();
      current = a;
      const sens = await settings.get<number>(SENS_KEY);
      return a.listen({
        ...opts,
        limit: opts.limit ?? (sens ? limitForSensitivity(sens) : undefined),
      });
    },
    cancel: () => current?.cancel(),
    level: () => current?.level?.() ?? 0,
  };
}
