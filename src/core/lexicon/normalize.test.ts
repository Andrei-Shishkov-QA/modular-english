import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv';
import { enKey, isSentence, ruKey, splitSenses } from './normalize';
import { ruPos, slotTagsFor, suggestPos } from './pos';

describe('CSV', () => {
  it('кавычки, удвоенные кавычки, запятые и переносы строк внутри поля, CRLF, BOM, пустые строки', () => {
    const text = '﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n"line1\nline2",z\nlast,';
    expect(parseCsv(text)).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
      ['line1\nline2', 'z'],
      ['last', ''],
    ]);
  });

  it('одиночный \\r тоже конец строки; файл без перевода строки в конце', () => {
    expect(parseCsv('a\rb')).toEqual([['a'], ['b']]);
    expect(parseCsv('')).toEqual([]);
  });
});

describe('ключи', () => {
  it.each([
    ['Get over (she got over)', 'get over'],
    ['to remain', 'remain'],
    ['  I   couldn’t reproduce it! ', "i couldn't reproduce it"],
    ['to', 'to'],
    ['Got it!', 'got it'],
  ])('enKey(%s) = %s', (en, key) => {
    expect(enKey(en)).toBe(key);
  });

  it('ruKey: регистр, ё, знаки по краям', () => {
    expect(ruKey(' Ещё раз! ')).toBe('еще раз');
  });

  it.each([
    ['I knew it!', true],
    ['She is very talented, albeit inexperienced', true],
    ['steps to reproduce', false],
    ['Get over (she got over)', false],
    ['issue', false],
  ])('isSentence(%s) = %s', (en, yes) => {
    expect(isSentence(en)).toBe(yes);
  });
});

describe('значения', () => {
  it('точка с запятой и запятая делят; пометки в скобках сохраняются; дубли убираются', () => {
    expect(splitSenses('проблема; задача (в трекере), Проблема', false)).toEqual([
      { ru: 'проблема', ruKey: 'проблема' },
      { ru: 'задача', ruKey: 'задача', note: 'в трекере' },
    ]);
  });

  it('придаточное после запятой — не новое значение; у предложения запятые не делят', () => {
    expect(splitSenses('лучшее, что когда-либо было', false)).toHaveLength(1);
    expect(splitSenses('Не могли бы вы повторить вопрос, пожалуйста?', true)).toHaveLength(1);
    expect(splitSenses(' , ; ', false)).toEqual([]);
  });
});

describe('часть речи', () => {
  const guess = (en: string, back: string) => suggestPos(en, splitSenses(back, false), false);

  it.each([
    ['reproduce', 'воспроизвести', 'verb'],
    ['requirement', 'требование', 'noun'],
    ['necessity', 'необходимость', 'noun'],
    ['sole', 'единственный', 'adj'],
    ['outstanding', 'выдающийся', 'adj'],
    ['alarmingly', 'тревожно', 'adv'],
    ['therefore', 'поэтому', 'adv'],
    ['get in', 'сесть', 'verb'],
    ['go', 'идти', 'verb'],
    ['almost', 'почти', 'adv'],
    ['culprit', 'виновник', 'noun'],
    ['side effect', 'побочное действие', 'noun'],
    ['according to', 'согласно', 'other'],
  ] as const)('%s — %s → %s', (en, back, pos) => {
    expect(guess(en, back).pos).toBe(pos);
  });

  it('спорные: значения расходятся, слово бывает и сущ., и глаголом, английское окончание против', () => {
    expect(guess('escalate', 'эскалация, поднимать').doubtful).toBe(true);
    expect(guess('struggle', 'борьба').doubtful).toBe(true);
    expect(guess('to offer', 'предложение').doubtful).toBe(true);
    expect(guess('precise', 'точный').doubtful).toBe(true);
    expect(guess('culprit', 'виновник').doubtful).toBe(false);
  });

  it('предложение — «другое», без сомнений; пустое значение — не догадка', () => {
    expect(suggestPos('I knew it!', [], true)).toEqual({ pos: 'other', doubtful: false });
    expect(ruPos('!!!')).toBeNull();
    expect(ruPos('один два три четыре')).toBeNull();
  });

  it('слоты: сущ. → noun_phrase, глагол → verb_phrase, остальное — никуда', () => {
    expect(slotTagsFor('noun')).toEqual(['noun_phrase']);
    expect(slotTagsFor('verb')).toEqual(['verb_phrase']);
    expect(slotTagsFor('adj')).toEqual([]);
  });
});
