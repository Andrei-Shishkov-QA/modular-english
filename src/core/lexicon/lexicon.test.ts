import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createFakeServices } from '@services/fake';
import { openCore } from '../core';
import { ImportFormatError } from './duocards';

const SAMPLE = readFileSync('tests/fixtures/duocards-sample.csv', 'utf8');

async function setup() {
  const svc = createFakeServices();
  const core = await openCore(svc, { appVersion: '0.0.4' });
  return { svc, core, lex: core.forUser('u1').lexicon };
}

const byEn = async (lex: Awaited<ReturnType<typeof setup>>['lex']) =>
  new Map((await lex.list()).map((i) => [i.enKey, i]));

describe('импорт Duocards', () => {
  it('отчёт: добавлено / объединено / пропущено / ошибки / синонимы', async () => {
    const { lex } = await setup();
    const r = await lex.importDuocards(SAMPLE);
    expect(r).toMatchObject({ total: 21, added: 18, merged: 1, skipped: 1, synonymLinks: 2 });
    expect(r.errors).toEqual([{ record: 18, reason: 'нет английской стороны' }]);
    expect(r.needsReview).toBeGreaterThan(0);
  });

  it('записи словаря: значения, пометки, подсказка, «выучено», происхождение', async () => {
    const { lex } = await setup();
    await lex.importDuocards(SAMPLE);
    const w = await byEn(lex);
    expect(w.get('issue')).toMatchObject({
      kind: 'word',
      learned: true,
      senses: [
        { ru: 'проблема', ruKey: 'проблема' },
        { ru: 'задача', ruKey: 'задача', note: 'в трекере' },
      ],
      origin: { type: 'duocards', publishedAt: '2026-10-14T12:30:20.974Z' },
    });
    expect(w.get('get over')?.senses.map((s) => s.ru)).toEqual([
      'Преодолеть',
      'забыть',
      'пережить',
    ]);
    expect(w.get('get over')?.origin).toMatchObject({ hint: 'He got over his fear.' });
    expect(w.get('remain')?.en).toBe('to remain');
    expect(w.get('not quite')?.origin).toMatchObject({
      hint: "It is not quite finished.\nI don't quite understand.",
    });
    expect(w.get('say "hello"')?.kind).toBe('phrase');
    const q = w.get('can you repeat the question, please');
    expect(q).toMatchObject({ pos: 'other', posStatus: 'confirmed', slotTags: [] });
    expect(q?.senses).toHaveLength(1);
  });

  it('синонимы связаны в обе стороны: issue ↔ defect, assess ↔ evaluate', async () => {
    const { lex } = await setup();
    await lex.importDuocards(SAMPLE);
    const w = await byEn(lex);
    const id = (k: string) => w.get(k)?.id;
    expect(w.get('issue')?.synonymIds).toEqual([id('defect')]);
    expect(w.get('defect')?.synonymIds).toEqual([id('issue')]);
    expect(w.get('assess')?.synonymIds).toEqual([id('evaluate')]);
  });

  it('повторный импорт того же файла ничего не меняет (C-62)', async () => {
    const { svc, lex } = await setup();
    await lex.importDuocards(SAMPLE);
    const before = await lex.list();
    svc.clock.advance(60_000);
    const again = await lex.importDuocards(SAMPLE);
    expect(again).toMatchObject({ added: 0, merged: 0, synonymLinks: 0, skipped: 20 });
    expect(await lex.list()).toEqual(before);
  });

  it('свойство: импорт любой части файла дважды = один раз; ничего не дублируется', async () => {
    const lines = SAMPLE.trim().split('\r\n');
    const header = lines[0] as string;
    const body = lines
      .slice(1)
      .join('\r\n')
      .split(/\r\n(?=")/);
    await fc.assert(
      fc.asyncProperty(fc.subarray(body, { minLength: 1 }), async (picked) => {
        const { lex } = await setup();
        const file = [header, ...picked].join('\r\n');
        await lex.importDuocards(file);
        const once = await lex.list();
        await lex.importDuocards(file);
        expect(await lex.list()).toEqual(once);
        const keys = once.map((i) => i.enKey);
        expect(new Set(keys).size).toBe(keys.length);
      }),
      { numRuns: 30 },
    );
  });

  it('новый перевод того же слова из другого файла — новое значение, а не новая запись', async () => {
    const { lex } = await setup();
    await lex.importDuocards(SAMPLE);
    const r = await lex.importDuocards('front,back\nIssue,выпуск (журнала)\n');
    expect(r).toMatchObject({ added: 0, merged: 1 });
    const issue = (await byEn(lex)).get('issue');
    expect(issue?.senses.at(-1)).toEqual({ ru: 'выпуск', ruKey: 'выпуск', note: 'журнала' });
  });

  it('не Duocards — понятная ошибка; пустой перевод или слово — ошибка строки', async () => {
    const { lex } = await setup();
    await expect(lex.importDuocards('word;translation\n')).rejects.toBeInstanceOf(
      ImportFormatError,
    );
    const r = await lex.importDuocards('back,front\n,hello\nпривет,!!!\n');
    expect(r.errors).toEqual([
      { record: 2, reason: 'нет перевода у «hello»' },
      { record: 3, reason: 'пустое слово «!!!»' },
    ]);
    expect(r.added).toBe(0);
  });

  it('словарь у каждого профиля свой (ADR-0008)', async () => {
    const { core, lex } = await setup();
    await lex.importDuocards(SAMPLE);
    expect(await core.forUser('u2').lexicon.list()).toEqual([]);
    expect((await core.forUser('u1').counts()).items).toBe(18);
  });
});

describe('часть речи и слоты (C-82)', () => {
  it('угаданная часть речи действует сразу: слова идут в слоты без подтверждения', async () => {
    const { lex } = await setup();
    await lex.importDuocards(SAMPLE);
    const w = await byEn(lex);
    expect(w.get('requirement')).toMatchObject({
      posStatus: 'suggested',
      slotTags: ['noun_phrase'],
    });
    expect(w.get('struggle')).toMatchObject({ posStatus: 'unknown', slotTags: ['noun_phrase'] });
    expect(w.get('reproduce')?.slotTags).toEqual(['verb_phrase']);
    expect(w.get('meticulous')?.slotTags).toEqual([]);
    const nouns = (await lex.find({ slotTag: 'noun_phrase' })).map((i) => i.enKey);
    expect(nouns).toEqual(expect.arrayContaining(['requirement', 'struggle', 'deadline']));
    expect(nouns).not.toContain('can you repeat the question, please');
    expect(await lex.find({ slotTag: 'noun_phrase', limit: 1 })).toHaveLength(1);
  });

  it('исправить вручную: struggle — глагол; чужой или неизвестный id не трогается', async () => {
    const { core, lex } = await setup();
    await lex.importDuocards(SAMPLE);
    const id = (await byEn(lex)).get('struggle')?.id as string;
    expect(await core.forUser('u2').lexicon.setPos(id, 'noun')).toBe(0);
    expect(await lex.setPos('нет-такого', 'noun')).toBe(0);
    expect(await lex.setPos(id, 'verb')).toBe(1);
    expect((await byEn(lex)).get('struggle')).toMatchObject({
      pos: 'verb',
      posStatus: 'confirmed',
      slotTags: ['verb_phrase'],
    });
    expect((await lex.find({ slotTag: 'noun_phrase' })).map((i) => i.enKey)).not.toContain(
      'struggle',
    );
  });
});
