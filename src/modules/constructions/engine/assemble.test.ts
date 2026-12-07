import { describe, expect, it } from 'vitest';
import type { Modifier } from '../content-schema.ts';
import { assemble, AssembleError, modifierSets } from './assemble.ts';
import type { VerbFiller } from './fillers.ts';
import { GRAMMAR, np, subj, V, vp } from './test-kit.ts';

const build = (
  v: keyof typeof V,
  s: string,
  mods: Modifier[],
  extra: Record<string, unknown> = {},
) => assemble(V[v], { SUBJ: subj(s), ...extra } as never, mods, GRAMMAR);

const logs = vp('check', 'the logs', 'проверить логи');

describe('сборщик: обычный глагол (want to)', () => {
  it.each([
    ['he', [], 'He wants to check the logs.', 'он хотеть проверить логи'],
    ['i', ['neg'], "I don't want to check the logs.", 'я [не] хотеть проверить логи'],
    ['she', ['q'], 'Does she want to check the logs?', 'она хотеть проверить логи?'],
    ['they', ['past'], 'They wanted to check the logs.', '[вчера] они хотеть проверить логи'],
    [
      'he',
      ['past', 'neg'],
      "He didn't want to check the logs.",
      '[вчера] он [не] хотеть проверить логи',
    ],
    ['we', ['past', 'q'], 'Did we want to check the logs?', '[вчера] мы хотеть проверить логи?'],
    ['you', ['q'], 'Do you want to check the logs?', 'ты хотеть проверить логи?'],
  ] as const)('%s %j → %s', (s, mods, en, hint) => {
    const r = build('wantTo', s, [...mods], { ACT: logs });
    expect(r.en).toBe(en);
    expect(r.hint).toBe(hint);
  });

  it('отпечаток фразы — нормализованный эталон', () => {
    expect(build('wantTo', 'i', ['neg'], { ACT: logs }).promptKey).toBe(
      'i do not want to check the logs',
    );
  });
});

describe('сборщик: be и модальные', () => {
  it.each([
    ['i', [], 'I am ready.'],
    ['he', ['neg'], "He isn't ready."],
    ['i', ['neg'], 'I am not ready.'],
    ['they', ['q'], 'Are they ready?'],
    ['i', ['past'], 'I was ready.'],
    ['we', ['past', 'neg'], "We weren't ready."],
    ['she', ['past', 'q'], 'Was she ready?'],
  ] as const)('be: %s %j → %s', (s, mods, en) => {
    expect(build('beReady', s, [...mods]).en).toBe(en);
  });

  it.each([
    ['he', [], 'He can check the logs.'],
    ['he', ['neg'], "He can't check the logs."],
    ['you', ['q'], 'Can you check the logs?'],
    ['i', ['past'], 'I could check the logs.'],
    ['we', ['past', 'neg'], "We couldn't check the logs."],
    ['they', ['past', 'q'], 'Could they check the logs?'],
  ] as const)('can: %s %j → %s', (s, mods, en) => {
    expect(build('can', s, [...mods], { ACT: logs }).en).toBe(en);
  });
});

describe('сборщик: глагол в слоте (Present / Past Simple)', () => {
  it.each([
    ['he', [], 'go', 'home', 'He goes home.'],
    ['he', ['past'], 'go', 'home', 'He went home.'],
    ['she', ['neg'], 'go', 'home', "She doesn't go home."],
    ['they', ['q'], 'go', 'home', 'Do they go home?'],
    ['he', ['past', 'q'], 'write', 'a report', 'Did he write a report?'],
    ['she', [], 'fix', 'the bug', 'She fixes the bug.'],
    ['he', ['past'], 'stop', 'the test', 'He stopped the test.'],
    ['he', ['past'], 'admit', 'it', 'He admitted it.'],
    ['he', [], 'study', '', 'He studies.'],
    ['you', ['q'], 'be', 'here', 'Are you here?'],
  ] as const)('%s %j %s %s → %s', (s, mods, verb, rest, en) => {
    expect(build('simple', s, [...mods], { ACT: vp(verb, rest) }).en).toBe(en);
  });
});

describe('сборщик: существительное с артиклем слота', () => {
  it.each([
    ['report', 'I need a report.'],
    ['update', 'I need an update.'],
    ['guidelines', 'I need guidelines.'],
    ['hour', 'I need an hour.'],
    ['user', 'I need a user.'],
  ])('%s → %s', (word, en) => {
    expect(build('need', 'i', [], { OBJ: np(word) }).en).toBe(en);
  });

  it('готовая группа из контента — без лишнего артикля', () => {
    expect(build('need', 'he', ['neg'], { OBJ: np('the logs', 'логи', true) }).en).toBe(
      "He doesn't need the logs.",
    );
  });

  it('конструкция без слотов и модификаторов', () => {
    expect(assemble(V.thanks, {}, [], GRAMMAR)).toMatchObject({
      en: 'Thank you.',
      hint: 'спасибо',
    });
  });
});

describe('сборщик: ошибки контента ловятся', () => {
  it('недопустимый модификатор, пустой слот, модальный без прошедшего', () => {
    expect(() => build('need', 'i', ['past'], { OBJ: np('x') })).toThrow('недопустим');
    expect(() => build('wantTo', 'i', [])).toThrow('нечем заполнить слот ACT');
    const must = {
      ...V.can,
      id: 'cx.must',
      pattern: [{ slot: 'SUBJ' }, { verb: 'must', finite: true }, { slot: 'ACT' }],
    };
    expect(() =>
      assemble(must as never, { SUBJ: subj('i'), ACT: logs }, ['past'], GRAMMAR),
    ).toThrow(AssembleError);
  });

  it('модификатор без спрягаемого глагола; вопрос, где подлежащее после глагола', () => {
    const noFinite = { ...V.thanks, modifiers: ['neg'] as Modifier[] };
    expect(() => assemble(noFinite, {}, ['neg'], GRAMMAR)).toThrow('finite');
    const inverted = {
      ...V.wantTo,
      pattern: [{ verb: 'want', finite: true as const }, { slot: 'SUBJ' }, { slot: 'ACT' }],
    };
    expect(() => assemble(inverted, { SUBJ: subj('i'), ACT: logs }, ['q'], GRAMMAR)).toThrow(
      'подлежащее',
    );
  });

  it('пометка модификатора, которой нет в справочнике, — его код', () => {
    const r = assemble(V.wantTo, { SUBJ: subj('i'), ACT: logs }, ['neg'], {
      ...GRAMMAR,
      modifiers: [],
    });
    expect(r.hint).toBe('я [neg] хотеть проверить логи');
    expect(assemble({ ...V.thanks, hint: '{X} спасибо' }, {}, [], GRAMMAR).hint).toBe(
      '{X} спасибо',
    );
  });
});

describe('русская подсказка: согласование (v0.1.1)', () => {
  const ready = { ...V.beReady, hint: '{SUBJ} {готов|готова|готовы}' };
  const need = { ...V.need, hint: '{SUBJ:dat} нужно {OBJ}' };
  it.each([
    ['we', ['neg'], 'мы [не] готовы'],
    ['she', ['past', 'neg'], '[вчера] она [не] готова'],
    ['he', ['q'], 'он готов?'],
    ['i', [], 'я готов'],
  ] as const)('%s %j → %s', (s, mods, hint) => {
    expect(assemble(ready, { SUBJ: subj(s) }, [...mods], GRAMMAR).hint).toBe(hint);
  });

  it('дательный падеж: «ей [не] нужно…»; [не] не в начале фразы — в начало', () => {
    expect(
      assemble(need, { SUBJ: subj('she'), OBJ: np('report', 'отчёт') }, ['neg'], GRAMMAR).hint,
    ).toBe('ей [не] нужно отчёт');
    const late = { ...V.wantTo, hint: 'хотеть {ACT}: {SUBJ}' };
    expect(assemble(late, { SUBJ: subj('i'), ACT: logs }, ['neg'], GRAMMAR).hint).toBe(
      '[не] хотеть проверить логи: я',
    );
    expect(assemble({ ...V.thanks, hint: '{a|b}' }, {}, [], GRAMMAR).hint).toBe('a');
  });
});

describe('русская подсказка: вид глагола (v0.1.1)', () => {
  const like = { ...V.simple, hint: '{SUBJ} любить {ACT:impf}' };
  const act: VerbFiller = { ...logs, ruImpf: 'проверять логи' };
  it('несовершенный вид для привычного, совершенный — в прошедшем; нет пары — как есть', () => {
    const h = (mods: Modifier[], a = act) =>
      assemble(like, { SUBJ: subj('he'), ACT: a }, mods, GRAMMAR).hint;
    expect(h([])).toBe('он любить проверять логи');
    expect(h(['past'])).toBe('[вчера] он любить проверить логи');
    expect(h([], logs)).toBe('он любить проверить логи');
  });
});

describe('наборы модификаторов', () => {
  it('отрицание и вопрос не вместе; прошедшее — с каждым', () => {
    expect(modifierSets(['neg', 'q', 'past'])).toEqual([
      [],
      ['neg'],
      ['q'],
      ['past'],
      ['past', 'neg'],
      ['past', 'q'],
    ]);
    expect(modifierSets([])).toEqual([[]]);
    expect(modifierSets(['past'])).toEqual([[], ['past']]);
  });
});
