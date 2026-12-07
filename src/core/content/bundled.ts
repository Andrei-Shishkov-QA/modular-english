import { sourceFromLoaders, type PackSource } from './content';

/**
 * Пакеты контента, собранные в приложение (ADR-0015): Vite кладёт каждый JSON
 * в отдельный файл, сервис-воркер кэширует их вместе с приложением — контент работает офлайн.
 * Загружаются лениво, только когда нужен модуль.
 */
const modules = import.meta.glob<unknown>(
  ['../../../content/*/**/*.json', '!../../../content/schema/**'],
  { import: 'default' },
);

export function bundledPacks(): PackSource {
  return sourceFromLoaders(modules);
}
