/**
 * Правила слоёв из ADR-0002. Нарушение = красный PR.
 * Запуск: npm run check-layers. Тесты (*.test.*) из проверки исключены.
 * Сами правила проверяются тестом tests/unit/layers.test.ts на учебных нарушениях.
 */
const IMPL = '^src/services/(web|fake|native)/';

module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      comment: 'Циклические зависимости запрещены везде.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'shared-only-shared',
      comment: 'shared — чистые утилиты: импортирует только shared, без пакетов.',
      severity: 'error',
      from: { path: '^src/shared/' },
      to: { pathNot: '^src/shared/' },
    },
    {
      name: 'ports-only-shared',
      comment: 'Интерфейсы сервисов зависят только от shared.',
      severity: 'error',
      from: { path: '^src/services/ports/' },
      to: { path: '^src/', pathNot: '^src/(services/ports|shared)/' },
    },
    {
      name: 'impl-only-ports-shared',
      comment: 'Реализация сервиса видит только порты, shared и свою папку.',
      severity: 'error',
      from: { path: IMPL },
      to: { path: '^src/', pathNot: '^src/(services/$1|services/ports|shared)/' },
    },
    {
      name: 'core-boundaries',
      comment: 'Ядро не знает о модулях, ui, app и реализациях сервисов.',
      severity: 'error',
      from: { path: '^src/core/' },
      to: { path: `^src/(modules|ui|app)/|${IMPL}` },
    },
    {
      name: 'content-only-from-core-content',
      comment: 'Файлы content/ читает только загрузчик core/content.',
      severity: 'error',
      from: { pathNot: '^src/core/content/' },
      to: { path: '^content/' },
    },
    {
      name: 'module-not-other-module',
      comment: 'Модуль не импортирует другой модуль (правило 2).',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/' },
      to: { path: '^src/modules/', pathNot: '^src/modules/$1/' },
    },
    {
      name: 'module-not-core-internals',
      comment: 'Из ядра модулю доступен только core/api.',
      severity: 'error',
      from: { path: '^src/modules/' },
      to: { path: '^src/core/', pathNot: '^src/core/api\\.ts$' },
    },
    {
      name: 'module-not-impl-or-app',
      comment: 'Модуль получает сервисы через контекст, а не импортом реализаций.',
      severity: 'error',
      from: { path: '^src/modules/' },
      to: { path: `^src/app/|${IMPL}` },
    },
    {
      name: 'module-types-only-from-core-and-ports',
      comment: 'Из core/api и портов модуль импортирует только типы (import type).',
      severity: 'error',
      from: { path: '^src/modules/' },
      to: { path: '^src/(core/api\\.ts$|services/ports/)', dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'ui-only-shared',
      comment: 'ui — компоненты без бизнес-логики: видят только ui и shared.',
      severity: 'error',
      from: { path: '^src/ui/' },
      to: { path: '^src/', pathNot: '^src/(ui|shared)/' },
    },
    {
      name: 'not-to-unresolvable',
      comment: 'Импорт, который не находится, — ошибка.',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true, pathNot: '^virtual:' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '\\.test\\.tsx?$' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};
