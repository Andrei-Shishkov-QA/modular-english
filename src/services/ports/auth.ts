/**
 * Порт входа (ADR-0005, ADR-0008). Сейчас — локальный профиль на устройстве;
 * потом — аккаунт на сервере. `id` пользователя = `userId` во всех записях.
 */
export interface User {
  id: string;
  displayName: string;
  kind: 'local' | 'account';
}

export interface Auth {
  currentUser(): User;
  listProfiles(): Promise<User[]>;
  switchProfile(id: string): Promise<void>;
  /**
   * Принять профиль из бэкапа: если такого `id` на устройстве нет — добавить.
   * Нужен, чтобы данные из бэкапа остались с тем же `userId` (для будущей синхронизации).
   */
  adoptProfile(user: User): Promise<void>;
  // signUp / signIn / linkAccount — появятся в ADR про сервер (ADR-0008)
}

/** Где локальный вход хранит профили. Реализацию даёт app (настройки устройства в ядре). */
export interface ProfileState {
  profiles: User[];
  currentUserId: string;
}

export interface ProfileStore {
  load(): Promise<ProfileState | null>;
  save(state: ProfileState): Promise<void>;
}
