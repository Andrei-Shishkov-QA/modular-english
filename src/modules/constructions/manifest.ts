import type { ModuleManifest } from '@core/api';

/** Манифест модуля конструкций (ADR-0004). Сам модуль загружается лениво. */
export const manifest: ModuleManifest = {
  id: 'constructions',
  version: '0.1.0',
  title: 'Конструкции',
  surfaces: ['screen'],
  levels: [1, 2, 3],
  mechanics: [
    { id: 'tiles', title: 'Сборка из плиток', levels: [1] },
    { id: 'slot', title: 'Подстановка в слот', levels: [2] },
    { id: 'mutation', title: 'Мутация по маркеру', levels: [3] },
    { id: 'prompt', title: 'Перевод по подсказке', levels: [2, 3] },
  ],
  services: { required: ['storage', 'clock', 'random'], optional: ['speech', 'recognition'] },
  content: { pack: 'constructions' },
  load: async () => (await import('./module')).constructionsModule,
};
