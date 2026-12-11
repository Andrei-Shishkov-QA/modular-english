import { describe, expect, it } from 'vitest';
import type { Modifier } from '../content-schema.ts';
import { assemble } from './assemble.ts';
import type { NounFiller, VerbFiller } from './fillers.ts';
import { rulePast } from './hint-ru.ts';
import { GRAMMAR, np, subj, V, vp } from './test-kit.ts';

// Естественная русская фраза задания (ADR-0021).

const logs: VerbFiller = { ...vp('check', 'the logs', 'проверить логи'), ruImpf: 'проверять логи' };
const coffee: VerbFiller = vp('drink', 'coffee', 'пить кофе');
const hint = (v: typeof V.wantTo, s: string, mods: Modifier[], rest = {}) =>
  assemble(v, { SUBJ: subj(s), ...rest }, mods, GRAMMAR).hint;

describe('русская фраза: быть + прилагательное', () => {
  it.each([
    ['i', [], 'Я готов.'],
    ['we', ['neg'], 'Мы не готовы.'],
    ['she', ['past', 'neg'], 'Вчера она не была готова.'],
    ['you', ['past', 'q'], 'Вчера ты был готов?'],
  ] as const)('%s %j → %s', (s, mods, expected) => {
    expect(hint(V.beReady, s, [...mods])).toBe(expected);
  });
});

describe('русская фраза: глагол действия по лицу и времени', () => {
  const simple = { ...V.simple, hint: '{SUBJ} {ACT:pres}' };
  const will = { ...V.simple, hint: '{SUBJ} {ACT:fut}', modifiers: ['neg', 'q'] as Modifier[] };
  it('настоящее; «вчера» — совершенный вид, с «не» — несовершенный', () => {
    expect(hint(simple, 'he', [], { ACT: logs })).toBe('Он проверяет логи.');
    expect(hint(simple, 'she', ['past'], { ACT: logs })).toBe('Вчера она проверила логи.');
    expect(hint(simple, 'they', ['past', 'neg'], { ACT: logs })).toBe(
      'Вчера они не проверяли логи.',
    );
  });
  it('будущее: совершенный вид — своей формой, несовершенный — «буду …»', () => {
    expect(hint(will, 'you', ['q'], { ACT: logs })).toBe('Ты проверишь логи?');
    expect(hint(will, 'we', ['neg'], { ACT: coffee })).toBe('Мы не будем пить кофе.');
  });
  it('нет форм в словаре (свои слова) — начальная форма, прошедшее — по правилу', () => {
    expect(hint(simple, 'i', [], { ACT: coffee })).toBe('Я пить кофе.');
    expect(hint(simple, 'i', ['past'], { ACT: coffee })).toBe('Вчера я пил кофе.');
  });
});

describe('русская фраза: согласование с дополнением', () => {
  const need = {
    ...V.need,
    hint: '{SUBJ:dat} {не} {нужен|нужна|нужно|нужны@OBJ} {~быть@OBJ} {OBJ}',
  };
  const flat: NounFiller = { ...np('a flat', 'квартира'), ruGender: 'f', ruAcc: 'квартиру' };
  it('по роду; род неизвестен — «нужно: …»; винительный падеж', () => {
    expect(hint(need, 'she', ['neg'], { OBJ: flat })).toBe('Ей не нужна квартира.');
    expect(hint(need, 'i', [], { OBJ: np('a dentist', 'стоматолог') })).toBe(
      'Мне нужно: стоматолог.',
    );
    const like = { ...V.need, hint: '{SUBJ} хотел бы {OBJ:acc}', modifiers: [] };
    expect(hint(like, 'i', [], { OBJ: flat })).toBe('Я хотел бы квартиру.');
  });
  it('прошедшее по правилу: -ть → -л, -ться → -лся; не глагол — нет', () => {
    expect(rulePast('гулять', 1)).toBe('гуляла');
    expect(rulePast('встречаться', 2)).toBe('встречались');
    expect(rulePast('нести', 0)).toBeUndefined();
  });
});
