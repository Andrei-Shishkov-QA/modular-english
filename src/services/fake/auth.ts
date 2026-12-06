import type { Auth, User } from '@ports/auth';

export const FAKE_USER: User = {
  id: '0193a000-0000-7000-8000-000000000001',
  displayName: 'Тест',
  kind: 'local',
};

/** Вход для тестов: фиксированный пользователь, профили в памяти. */
export function createFakeAuth(first: User = FAKE_USER): Auth {
  const profiles: User[] = [{ ...first }];
  let currentId = first.id;
  return {
    currentUser: () => profiles.find((p) => p.id === currentId) as User,
    listProfiles: async () => profiles.map((p) => ({ ...p })),
    async switchProfile(id) {
      if (!profiles.some((p) => p.id === id)) throw new Error(`Нет профиля ${id}`);
      currentId = id;
    },
    async adoptProfile(user) {
      if (!profiles.some((p) => p.id === user.id)) profiles.push({ ...user });
    },
  };
}
