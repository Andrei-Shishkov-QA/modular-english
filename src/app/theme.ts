import type { SettingsScope } from '@core/settings/settings';

/**
 * Оформление (v0.2, макеты): тема и цветовая схема — настройки устройства.
 * Применяются атрибутами на <html>; цвета — в styles.css.
 */

export const THEME_KEY = 'theme';
export const SCHEME_KEY = 'scheme';

export const THEMES = [
  { id: 'system', title: 'Системная' },
  { id: 'light', title: 'Светлая' },
  { id: 'dark', title: 'Тёмная' },
] as const;

export const SCHEMES = [
  { id: 'sunset', title: 'Закат', light: '#d9480f', dark: '#ff8a3d' },
  { id: 'red', title: 'Гранат', light: '#dc2626', dark: '#ff6b6b' },
  { id: 'indigo', title: 'Индиго', light: '#4f46e5', dark: '#818cf8' },
  { id: 'emerald', title: 'Изумруд', light: '#047857', dark: '#34d399' },
  { id: 'ocean', title: 'Океан', light: '#0369a1', dark: '#38bdf8' },
  { id: 'plum', title: 'Слива', light: '#9333ea', dark: '#c084fc' },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];
export type SchemeId = (typeof SCHEMES)[number]['id'];

export interface Look {
  theme: ThemeId;
  scheme: SchemeId;
}

export const DEFAULT_LOOK: Look = { theme: 'system', scheme: 'sunset' };

/** Цвет полосы статуса iPhone под фон темы. */
const BAR = { light: '#f6f6f4', dark: '#121214' };

export async function loadLook(settings: SettingsScope): Promise<Look> {
  const theme = await settings.get<string>(THEME_KEY);
  const scheme = await settings.get<string>(SCHEME_KEY);
  return {
    theme: THEMES.find((t) => t.id === theme)?.id ?? DEFAULT_LOOK.theme,
    scheme: SCHEMES.find((s) => s.id === scheme)?.id ?? DEFAULT_LOOK.scheme,
  };
}

/** Сохранить только то, что поменяли. */
export async function saveLook(settings: SettingsScope, change: Partial<Look>): Promise<void> {
  if (change.theme) await settings.set(THEME_KEY, change.theme);
  if (change.scheme) await settings.set(SCHEME_KEY, change.scheme);
}

/** Применить оформление к странице. */
export function applyLook(doc: Document, look: Look): void {
  const root = doc.documentElement;
  root.dataset['theme'] = look.theme;
  root.dataset['scheme'] = look.scheme;
  for (const meta of doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const media = meta.dataset['media'] ?? meta.media;
    meta.dataset['media'] = media;
    const dark = look.theme === 'dark' || (look.theme === 'system' && media.includes('dark'));
    meta.content = dark ? BAR.dark : BAR.light;
    // Явная тема — одна полоса для любого режима системы.
    meta.media = look.theme === 'system' ? media : '';
  }
}
