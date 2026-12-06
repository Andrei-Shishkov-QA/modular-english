import type { Auth, ProfileState, ProfileStore, User } from '@ports/auth';

export const DEFAULT_PROFILE_NAME = 'Я';

/**
 * Локальный вход (ADR-0008): при первом запуске создаёт профиль на устройстве.
 * Профили хранятся через `ProfileStore` (настройки устройства в ядре).
 */
export async function createLocalAuth(store: ProfileStore, newId: () => string): Promise<Auth> {
  let state: ProfileState | null = await store.load();
  if (!state || !state.profiles.some((p) => p.id === state?.currentUserId)) {
    const user: User = { id: newId(), displayName: DEFAULT_PROFILE_NAME, kind: 'local' };
    state = { profiles: [...(state?.profiles ?? []), user], currentUserId: user.id };
    await store.save(state);
  }
  let current: ProfileState = state;

  const save = async (next: ProfileState) => {
    await store.save(next);
    current = next;
  };

  return {
    currentUser: () => current.profiles.find((p) => p.id === current.currentUserId) as User,
    listProfiles: async () => current.profiles.map((p) => ({ ...p })),
    async switchProfile(id) {
      if (!current.profiles.some((p) => p.id === id)) throw new Error(`Нет профиля ${id}`);
      await save({ ...current, currentUserId: id });
    },
    async adoptProfile(user) {
      if (current.profiles.some((p) => p.id === user.id)) return;
      await save({ ...current, profiles: [...current.profiles, { ...user }] });
    },
  };
}
