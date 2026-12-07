import type { Network } from '@ports/network';

/** Браузер: navigator.onLine (false — точно нет сети; true — сеть, скорее всего, есть). */
export function createWebNetwork(
  nav: { onLine: boolean } | undefined = globalThis.navigator,
): Network {
  return { online: () => nav?.onLine ?? true };
}
