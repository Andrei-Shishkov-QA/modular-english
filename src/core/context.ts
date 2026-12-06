import type { Clock } from '@ports/clock';
import type { Random } from '@ports/random';
import type { Storage } from '@ports/storage';

/** Что нужно всем частям ядра. Собирается один раз в createCore. */
export interface CoreDeps {
  storage: Storage;
  clock: Clock;
  random: Random;
  appVersion: string;
  deviceId: string;
  /** Новый UUIDv7 (время — из Clock, случайные биты — из своего потока Random). */
  newId(): string;
}
