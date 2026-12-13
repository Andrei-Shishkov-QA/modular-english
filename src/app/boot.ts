import { signal, type Signal } from '@preact/signals';
import { openCore, type Core } from '@core/core';
import type { SettingsScope } from '@core/settings/settings';
import type { Auth, ProfileStore, User } from '@ports/auth';
import { createLocalAuth } from '@services/web/auth';
import type { Platform } from './platform';
import { SPEED_KEY } from './speed';

/** Всё, что нужно экранам: сервисы, ядро, вход и текущий пользователь. */
export interface App {
  platform: Platform;
  core: Core;
  auth: Auth;
  user: Signal<User>;
  /** Растёт при каждом изменении данных — экраны перечитывают счётчики. */
  dataVersion: Signal<number>;
}

/** Профили хранятся в настройках устройства: `device:profiles`, `device:currentUserId` (ADR-0003). */
export function profileStore(settings: SettingsScope): ProfileStore {
  return {
    async load() {
      const profiles = await settings.get<User[]>('profiles');
      const currentUserId = await settings.get<string>('currentUserId');
      return profiles && currentUserId ? { profiles, currentUserId } : null;
    },
    async save(state) {
      await settings.set('profiles', state.profiles);
      await settings.set('currentUserId', state.currentUserId);
    },
  };
}

export async function boot(platform: Platform, appVersion: string): Promise<App> {
  const core = await openCore(platform, { appVersion });
  const auth = await createLocalAuth(profileStore(core.deviceSettings), core.newId);
  const user = auth.currentUser();
  await core.forUser(user.id).sessions.abandonStale();
  const rate = await core.deviceSettings.get<number>(SPEED_KEY);
  if (typeof rate === 'number') platform.speech?.setRate?.(rate);
  return { platform, core, auth, user: signal(user), dataVersion: signal(0) };
}
