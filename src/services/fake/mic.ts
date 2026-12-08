import type { Mic, MicOpenResult } from '@ports/mic';

/** Микрофон для тестов: заранее заданные времена начала речи (null — молчание). */
export interface FakeMic extends Mic {
  readonly onsets: (number | null)[];
  deny: boolean;
}

export function createFakeMic(onsets: (number | null)[] = []): FakeMic {
  const mic: FakeMic = {
    onsets: [...onsets],
    deny: false,
    isAvailable: () => true,
    async open(): Promise<MicOpenResult> {
      if (mic.deny) return { ok: false, reason: 'denied', message: 'запрещено' };
      return {
        ok: true,
        session: {
          waitForSpeech: async () => mic.onsets.shift() ?? null,
          level: () => 0.1,
          noiseFloor: () => 0.01,
          autoLimit: () => 0.025,
          lastAttempt: () => ({ peak: 0.03, limit: 0.025 }),
          cancel: () => {},
          close: () => {},
        },
      };
    },
  };
  return mic;
}
