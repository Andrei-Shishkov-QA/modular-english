import type { Asr, AsrResult } from '@ports/asr';

/** Распознавание для тестов: заранее заданные ответы (null — тишина, Error — ошибка). */
export function createFakeAsr(answers: (AsrResult | null | Error)[] = []): Asr {
  const queue = [...answers];
  return {
    engine: 'тестовый',
    isAvailable: () => true,
    async listen() {
      const a = queue.shift() ?? null;
      if (a instanceof Error) throw a;
      return a;
    },
    cancel: () => {},
  };
}
