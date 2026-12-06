import type { App } from './boot';

/**
 * Тестовые данные для ручной проверки бэкапа (страница #/dev/data), пока нет модулей.
 * Пишутся обычным путём: сессия → журнал попыток → знание. Модуль — `dev`.
 */
export async function addTestAttempts(app: App, count = 5): Promise<number> {
  const { core, platform } = app;
  const u = core.forUser(app.user.value.id);
  const rnd = platform.random.fork('dev-data');
  await u.sessions.start('dev', { mode: 'short' });
  try {
    for (let i = 0; i < count; i++) {
      const shownAt = platform.clock.monotonic();
      const n = rnd.int(1, 1_000_000);
      await u.journal.record({
        moduleId: 'dev',
        mechanicId: 'test',
        level: 1,
        itemRef: `dev:item-${rnd.int(1, 3)}`,
        lexiconRefs: [],
        modifiers: [],
        expected: `test phrase ${n}`,
        promptKey: `test phrase ${n}`,
        answer: `test phrase ${n}`,
        result: rnd.pick(['correct', 'correct', 'wrong'] as const),
        checkedBy: 'auto',
        responseMs: rnd.int(800, 5000),
        shownAt,
      });
    }
  } finally {
    await u.sessions.finish();
  }
  app.dataVersion.value++;
  return count;
}
