/**
 * Единственный публичный вход в ядро для модулей (ADR-0002, ADR-0004).
 * Модули импортируют отсюда только типы; живые объекты приходят в контексте.
 *
 * Шаг 2 (скелет): здесь только заглушка контракта. Поля ModuleContext
 * и ModuleManifest появятся в шагах 3–6 и будут меняться только добавлением.
 */

export interface ModuleManifest {
  id: string;
  version: string;
  title: string;
}

/** Версия контракта ядра для модулей. */
export type CoreApiVersion = 0;
