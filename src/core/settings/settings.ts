import type { Storage } from '@ports/storage';
import type { SettingRecord } from '../storage/records';
import { STORES } from '../storage/schema';

/**
 * Настройки (ADR-0003): устройства (`device:<key>` — голос, профили, deviceId)
 * и пользователя (`user:<userId>:<key>` — длительность занятия и т.п.).
 * В бэкап попадают только настройки пользователя.
 */
export interface SettingsScope {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
}

interface Env {
  storage: Storage;
  now(): number;
  deviceId(): string;
}

function scope(env: Env, kind: 'device' | 'user', userId: string | null): SettingsScope {
  const id = (key: string) => (kind === 'device' ? `device:${key}` : `user:${userId}:${key}`);
  return {
    async get<T>(key: string) {
      const rec = await env.storage.get<SettingRecord>(STORES.settings, id(key));
      return rec?.value as T | undefined;
    },
    async set<T>(key: string, value: T) {
      const rec: SettingRecord = {
        id: id(key),
        scope: kind,
        userId,
        key,
        value,
        updatedAt: env.now(),
        deviceId: env.deviceId(),
      };
      await env.storage.transaction([STORES.settings], 'readwrite', (tx) =>
        tx.put(STORES.settings, rec),
      );
    },
  };
}

export function deviceSettings(env: Env): SettingsScope {
  return scope(env, 'device', null);
}

export function userSettings(env: Env, userId: string): SettingsScope {
  return scope(env, 'user', userId);
}
