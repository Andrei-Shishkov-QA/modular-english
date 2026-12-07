import type { Network } from '@ports/network';

/** Сеть для тестов: включается и выключается вручную. */
export interface FakeNetwork extends Network {
  set(online: boolean): void;
}

export function createFakeNetwork(online = true): FakeNetwork {
  let on = online;
  return { online: () => on, set: (v) => void (on = v) };
}
