import { createFakeAsr } from './asr';
import { createFakeAuth } from './auth';
import { createFakeClock } from './clock';
import { createFakeFiles } from './files';
import { createFakeMic } from './mic';
import { createFakeNetwork } from './network';
import { createFakeRandom } from './random';
import { createFakeStorage } from './storage';

/** Полный набор поддельных сервисов для тестов ядра и модулей (ADR-0005). */
export function createFakeServices(opts: { seed?: number; start?: number } = {}) {
  return {
    storage: createFakeStorage(),
    clock: createFakeClock(opts.start),
    random: createFakeRandom(opts.seed),
    files: createFakeFiles(),
    mic: createFakeMic(),
    asr: createFakeAsr(),
    asrEngines: () => [createFakeAsr()],
    network: createFakeNetwork(),
    auth: createFakeAuth(),
  };
}

export type FakeServices = ReturnType<typeof createFakeServices>;
