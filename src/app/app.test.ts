import { describe, expect, it } from 'vitest';
import { createFakeServices } from '@services/fake';
import { applyBackup, downloadBackup, pickBackup } from './backup-flow';
import { boot } from './boot';
import { addTestAttempts } from './dev-data';
import { describeReport, importFromFile } from './words-flow';
import type { Platform } from './platform';

function platform(): Platform & ReturnType<typeof createFakeServices> {
  return { ...createFakeServices(), speech: undefined };
}

describe('запуск приложения', () => {
  it('создаёт локальный профиль и при следующем запуске берёт его же', async () => {
    const p = platform();
    const a = await boot(p, '0.0.2');
    const b = await boot(p, '0.0.2');
    expect(b.user.value.id).toBe(a.user.value.id);
    expect(await a.core.deviceSettings.get('currentUserId')).toBe(a.user.value.id);
  });
});

describe('бэкап на экране', () => {
  it('скачать → стереть → загрузить → заменить: данные и профиль на месте', async () => {
    const p = platform();
    const app = await boot(p, '0.0.2');
    expect(await addTestAttempts(app)).toBe(5);
    expect(app.dataVersion.value).toBe(1);
    expect(await downloadBackup(app)).toContain('попыток 5');
    const saved = p.files.saved[0];
    expect(saved?.name).toMatch(/^modular-english-backup-.*\.json$/);

    await app.core.destroyAll();
    p.clock.advance(1);
    const fresh = await boot(p, '0.0.2');
    expect(fresh.user.value.id).not.toBe(app.user.value.id);
    expect((await fresh.core.forUser(fresh.user.value.id).counts()).attempts).toBe(0);

    p.files.toPick.push({ name: saved?.name ?? '', text: saved?.text ?? '' });
    const picked = await pickBackup(fresh);
    if (picked.kind !== 'ready') throw new Error(picked.kind);
    expect(picked.currentHasData).toBe(false);
    expect(picked.parsed.counts.attempts).toBe(5);
    expect(await applyBackup(fresh, picked.parsed)).toContain('попыток 5');
    expect(fresh.user.value.id).toBe(app.user.value.id);
    expect((await fresh.core.forUser(fresh.user.value.id).counts()).attempts).toBe(5);
    expect(await fresh.auth.listProfiles()).toHaveLength(2);
  });

  it('ничего не выбрано, чужой файл, отмена сохранения', async () => {
    const p = platform();
    const app = await boot(p, '0.0.2');
    expect(await pickBackup(app)).toEqual({ kind: 'none' });
    p.files.toPick.push({ name: 'x.json', text: '{"a":1}' });
    expect(await pickBackup(app)).toMatchObject({ kind: 'error' });
    p.files.saveText = async () => 'cancelled';
    expect(await downloadBackup(app)).toBe('Сохранение отменено.');
    p.files.saveText = async () => 'shared';
    expect(await downloadBackup(app)).toContain('Сохранить в Файлы');
  });

  it('если на устройстве уже есть данные — это видно до замены', async () => {
    const p = platform();
    const app = await boot(p, '0.0.2');
    await addTestAttempts(app, 1);
    await downloadBackup(app);
    p.files.toPick.push({ name: 'b.json', text: p.files.saved[0]?.text ?? '' });
    expect(await pickBackup(app)).toMatchObject({ kind: 'ready', currentHasData: true });
  });
});

describe('импорт слов на экране', () => {
  it('выбран CSV — отчёт; не Duocards — ошибка; ничего не выбрано — ничего', async () => {
    const p = platform();
    const app = await boot(p, '0.0.4');
    expect(await importFromFile(app)).toEqual({ kind: 'none' });
    p.files.toPick.push({ name: 'x.csv', text: 'a;b\n' });
    expect(await importFromFile(app)).toMatchObject({ kind: 'error', message: /Duocards/ });
    p.files.toPick.push({
      name: 'd.csv',
      text: 'front,back\nissue,проблема\ndefect,проблема\n,x\n',
    });
    const r = await importFromFile(app);
    if (r.kind !== 'done') throw new Error(r.kind);
    expect(describeReport(r.report)).toBe(
      'Записей в файле: 3. Добавлено 2, дополнено новыми значениями 0, уже было 0, связано синонимов 1, не прочитано 1.',
    );
    expect(app.dataVersion.value).toBe(1);
  });
});
