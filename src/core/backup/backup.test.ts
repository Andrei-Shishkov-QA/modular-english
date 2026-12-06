import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Migration } from '@ports/storage';
import { createFakeServices } from '@services/fake';
import { openCore } from '../core';
import { attemptInput } from '../journal/attempt-fixture';
import { MIGRATIONS, SCHEMA_VERSION } from '../storage/schema';
import { BackupError, backupFileName, parseBackup } from './backup';

async function withData(attempts = 3) {
  const svc = createFakeServices();
  const core = await openCore(svc, { appVersion: '0.0.2' });
  const u = core.forUser('u1');
  await u.settings.set('sessionMinutes', 10);
  await u.sessions.start('constructions');
  for (let i = 0; i < attempts; i++) {
    svc.clock.advance(60_000);
    await u.journal.record(attemptInput({ promptKey: `p${i}`, itemRef: `c:${i % 2}` }));
  }
  await u.sessions.finish();
  return { svc, core, u };
}

const envelope = (over: object = {}) =>
  JSON.stringify({
    format: 'modular-english-backup',
    formatVersion: 1,
    schemaVersion: 1,
    appVersion: '0.0.2',
    exportedAt: 1,
    deviceId: 'd',
    userId: 'u1',
    data: {},
    ...over,
  });

describe('бэкап', () => {
  it('имя файла — по местной дате', () => {
    expect(backupFileName(new Date(2026, 11, 6, 23, 50).getTime())).toBe(
      'modular-english-backup-2026-12-06.json',
    );
  });

  it('экспорт: формат ADR-0003, данные одного пользователя', async () => {
    const { core } = await withData();
    await core.forUser('u2').settings.set('x', 1);
    const out = await core.backup.export('u1');
    const file = JSON.parse(out.text);
    expect(file).toMatchObject({
      format: 'modular-english-backup',
      formatVersion: 1,
      schemaVersion: SCHEMA_VERSION,
      appVersion: '0.0.2',
      deviceId: core.deviceId,
      userId: 'u1',
    });
    expect(out.counts).toEqual({ items: 0, knowledge: 2, attempts: 3, sessions: 1, settings: 1 });
    expect(out.fileName).toMatch(/^modular-english-backup-\d{4}-\d{2}-\d{2}\.json$/);
  });

  it('бэкап → стереть всё → восстановить = те же данные (на другом «устройстве»)', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: 8 }), async (n) => {
        const { core } = await withData(n);
        const before = await core.backup.export('u1');
        const fresh = await openCore(createFakeServices({ seed: 9 }), { appVersion: '0.0.2' });
        const parsed = fresh.backup.parse(before.text);
        expect(parsed.counts).toEqual(before.counts);
        await fresh.backup.restore(parsed);
        const after = await fresh.backup.export('u1');
        // Знание пересчитано на новом устройстве: отличается только deviceId (C-76).
        const norm = (t: string) => {
          const d = JSON.parse(t).data;
          for (const k of d.knowledge) k.deviceId = '-';
          return d;
        };
        expect(norm(after.text)).toEqual(norm(before.text));
        expect(await fresh.forUser('u1').counts()).toEqual(before.counts);
      }),
      { numRuns: 15 },
    );
  });

  it('восстановление заменяет данные только этого пользователя и пересчитывает знание', async () => {
    const { core, svc } = await withData(2);
    const text = (await core.backup.export('u1')).text;
    const other = core.forUser('u2');
    await other.sessions.start('constructions');
    await other.journal.record(attemptInput());
    const u = core.forUser('u1');
    await u.sessions.start('constructions');
    svc.clock.advance(1000);
    await u.journal.record(attemptInput({ promptKey: 'после бэкапа' }));

    await core.backup.restore(core.backup.parse(text));
    expect(await u.journal.seen('после бэкапа')).toBe(false);
    expect((await core.forUser('u1').counts()).attempts).toBe(2);
    expect((await other.counts()).attempts).toBe(1);
  });

  it('понятные ошибки: не JSON, чужой формат, файл новее приложения', () => {
    const msg = (t: string) => {
      try {
        parseBackup(t);
      } catch (e) {
        expect(e).toBeInstanceOf(BackupError);
        return (e as Error).message;
      }
      throw new Error('ожидалась ошибка');
    };
    expect(msg('не json')).toContain('не бэкап');
    expect(msg('{"format":"other"}')).toContain('не бэкап');
    expect(msg(envelope({ schemaVersion: SCHEMA_VERSION + 1, appVersion: '9.0.0' }))).toContain(
      'Обновите приложение',
    );
    expect(msg(envelope({ formatVersion: 2 }))).toContain('Обновите');
    expect(msg(envelope({ data: { secrets: [] } }))).toContain('неизвестный раздел');
    expect(msg(envelope({ data: { sessions: [{ id: 'x' }] } }))).toContain('Повреждена запись 1');
  });

  it('запись чужого профиля внутри файла — ошибка', async () => {
    const { core } = await withData(1);
    const file = JSON.parse((await core.backup.export('u1')).text);
    file.data.attempts[0].userId = 'u2';
    expect(() => parseBackup(JSON.stringify(file))).toThrow('другому профилю');
  });

  it('старый бэкап мигрирует до текущей версии теми же функциями, что база', async () => {
    const { core } = await withData(1);
    const v1File = JSON.parse((await core.backup.export('u1')).text);
    const next: Migration = {
      version: SCHEMA_VERSION + 1,
      description: 'учебная: пометить сессии',
      data: { sessions: (r) => ({ ...(r as object), moduleId: 'migrated' }) },
    };
    const parsed = parseBackup(JSON.stringify(v1File), [...MIGRATIONS, next], SCHEMA_VERSION + 1);
    expect(parsed.schemaVersion).toBe(SCHEMA_VERSION);
    expect(parsed.snapshot['sessions']?.[0]).toMatchObject({ moduleId: 'migrated' });
  });
});
