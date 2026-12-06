import { describe, expect, it } from 'vitest';
import {
  fromCollocation,
  fromLexicon,
  indefinite,
  looksPlural,
  nounPhrase,
  type NounFiller,
} from './fillers.ts';
import { verbForm } from './morphology.ts';
import { checkAnswer, normalizeAnswer } from './normalize.ts';
import { GRAMMAR } from './test-kit.ts';

const f = (base: string, form: Parameters<typeof verbForm>[1]) =>
  verbForm(base, form, GRAMMAR.irregular);

describe('формы глагола', () => {
  it.each([
    ['work', 'works', 'worked', 'working'],
    ['fix', 'fixes', 'fixed', 'fixing'],
    ['watch', 'watches', 'watched', 'watching'],
    ['study', 'studies', 'studied', 'studying'],
    ['play', 'plays', 'played', 'playing'],
    ['stop', 'stops', 'stopped', 'stopping'],
    ['bake', 'bakes', 'baked', 'baking'],
    ['agree', 'agrees', 'agreed', 'agreeing'],
    ['lie', 'lies', 'lied', 'lying'],
    ['open', 'opens', 'opened', 'opening'],
    ['go', 'goes', 'went', 'going'],
    ['have', 'has', 'had', 'having'],
  ])('%s → %s / %s / %s', (base, s, past, ing) => {
    expect([f(base, 's'), f(base, 'past'), f(base, 'ing')]).toEqual([s, past, ing]);
    expect(f(base, 'base')).toBe(base);
  });

  it('V3: из таблицы или как правильная прошедшая', () => {
    expect(f('write', 'pp')).toBe('written');
    expect(f('check', 'pp')).toBe('checked');
    expect(f('be', 'ing')).toBe('being');
  });
});

describe('заполнители и артикли', () => {
  it('a / an, множественное число', () => {
    expect(['apple', 'hour', 'university', 'update', 'bug', 'one'].map(indefinite)).toEqual([
      'an',
      'an',
      'a',
      'an',
      'a',
      'a',
    ]);
    expect(['guidelines', 'crops', 'bus', 'analysis', 'glass', 'logs'].map(looksPlural)).toEqual([
      true,
      true,
      false,
      false,
      false,
      true,
    ]);
  });

  it('артикль слота: the / без артикля', () => {
    const w: NounFiller = { kind: 'np', text: 'report', ru: '', hasDet: false, ref: 'r' };
    expect(nounPhrase(w, { type: 'noun_phrase', det: 'the' })).toBe('the report');
    expect(nounPhrase(w, { type: 'noun_phrase' })).toBe('report');
  });

  it('словосочетание контента и слово пользователя', () => {
    expect(
      fromCollocation({
        id: 'col.check-logs',
        en: { verb: 'check', rest: 'the logs' },
        ru: 'проверить логи',
        slotTypes: ['verb_phrase'],
      }),
    ).toEqual([
      {
        kind: 'vp',
        verb: 'check',
        rest: 'the logs',
        ru: 'проверить логи',
        ref: 'constructions:col.check-logs',
      },
    ]);
    expect(
      fromCollocation({
        id: 'col.x',
        en: { verb: 'go' },
        ru: 'идти',
        slotTypes: ['verb_phrase'],
      })[0],
    ).toMatchObject({ rest: '' });
    expect(
      fromCollocation({
        id: 'col.bug',
        en: { text: 'the bug' },
        ru: 'баг',
        slotTypes: ['noun_phrase'],
      }),
    ).toEqual([
      { kind: 'np', text: 'the bug', ru: 'баг', hasDet: true, ref: 'constructions:col.bug' },
    ]);
    expect(
      fromLexicon({
        id: 'w1',
        enKey: 'get over',
        senses: [{ ru: 'преодолеть' }],
        slotTags: ['verb_phrase'],
      }),
    ).toEqual([{ kind: 'vp', verb: 'get', rest: 'over', ru: 'преодолеть', ref: 'w1' }]);
    expect(
      fromLexicon({ id: 'w2', enKey: 'report', senses: [], slotTags: ['noun_phrase', 'x'] }),
    ).toEqual([{ kind: 'np', text: 'report', ru: '', hasDet: false, ref: 'w2' }]);
    expect(fromLexicon({ id: 'w3', enKey: 'nice', senses: [], slotTags: [] })).toEqual([]);
  });
});

describe('нормализация и проверка ответа', () => {
  it.each([
    ["I don't want to check the logs.", 'i do not want to check the logs'],
    ['I DO NOT want to check  the logs', 'i do not want to check the logs'],
    ['He can’t go!', 'he can not go'],
    ['He cannot go', 'he can not go'],
    [
      "She won't. They're here, I'm sure; we've done; you'll see; I'd go",
      'she will not they are here i am sure we have done you will see i would go',
    ],
    ["It's 'fine' — let's go", 'it is fine let us go'],
  ])('%s → %s', (text, norm) => {
    expect(normalizeAnswer(text)).toBe(norm);
  });

  it('сокращения и регистр не важны; ошибка — видно, каких слов не хватает', () => {
    expect(
      checkAnswer('i do not want to check the logs', "I don't want to check the logs."),
    ).toEqual({
      correct: true,
      missing: [],
    });
    expect(checkAnswer('I not want check logs', "I don't want to check the logs.")).toEqual({
      correct: false,
      missing: ['do', 'not', 'want', 'to', 'check', 'the', 'logs'],
    });
    expect(checkAnswer('He wants to check the log', 'He wants to check the logs.').missing).toEqual(
      ['logs'],
    );
  });
});
