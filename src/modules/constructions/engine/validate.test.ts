import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { V } from './test-kit.ts';
import { kindOf, validatePack, type ContentFile } from './validate.ts';

const grammar = (name: string): ContentFile => ({
  path: `grammar/${name}.json`,
  data: JSON.parse(readFileSync(`content/constructions/grammar/${name}.json`, 'utf8')),
});
const GRAMMAR_FILES = ['subjects', 'modifiers', 'irregular-verbs'].map(grammar);

const example = {
  en: 'I want to go.',
  ru: 'Я хочу пойти.',
  source: { type: 'tatoeba', enId: 1, ruId: 2, author: 'x', license: 'CC BY 2.0 FR' },
};

const construction = (variants: object[], id = 'cx.want-to') => ({
  path: `a1/${id}.json`,
  data: {
    id,
    cefr: 'A1',
    type: 'verb_pattern',
    priority: 10,
    frequency: 'core',
    evolvesTo: [{ id: 'cx.would-like', cefr: 'A2', note: 'вежливее' }],
    title: 'want to',
    meaning: 'хотеть',
    explanation: 'После want — to.',
    variants,
  },
});

const colls = (n: number, type: 'verb_phrase' | 'noun_phrase') => ({
  path: 'lexicon/collocations.json',
  data: Array.from({ length: n }, (_, i) => ({
    id: `col.v${i}`,
    en: type === 'verb_phrase' ? { verb: 'check', rest: `thing ${i}` } : { text: `the thing ${i}` },
    ru: `штука ${i}`,
    slotTypes: [type],
  })),
});

describe('проверка пакета конструкций', () => {
  it('вид файла — по пути', () => {
    expect(kindOf('a1/want-to.json')).toBe('construction');
    expect(kindOf('lexicon/collocations.json')).toBe('collocations');
    expect(kindOf('grammar/irregular-verbs.json')).toBe('irregular-verbs');
    expect(kindOf('pack.json')).toBeNull();
  });

  it('правильный пакет: ошибок нет, предупреждения про мало примеров', () => {
    const r = validatePack([
      ...GRAMMAR_FILES,
      construction([
        {
          ...V.wantTo,
          examples: [example],
          firstFillers: ['col.v0', 'col.v1', 'col.v2', 'col.v3'],
        },
      ]),
      colls(10, 'verb_phrase'),
    ]);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([
      'cx.want-to: evolvesTo → «cx.would-like» пока нет в пакете',
      'cx.want-to.base: примеров 1, нужно 6–8',
    ]);
    expect(r).toMatchObject({ constructions: 1, variants: 1 });
  });

  it('ошибки схемы, дубли ID, слоты, finite, модальные, пустые примеры; мало словосочетаний', () => {
    const bad = (over: object) => ({ ...V.wantTo, examples: [example], ...over });
    const r = validatePack([
      ...GRAMMAR_FILES,
      { path: 'grammar/subjects.json', data: [{ id: 'x' }] },
      construction([
        bad({ id: 'v.unknown-slot', pattern: [{ slot: 'SUBJ' }, { slot: 'X', finite: true }] }),
        bad({ id: 'v.unused', slots: { ...V.wantTo.slots, EXTRA: { type: 'noun_phrase' } } }),
        bad({ id: 'v.hint', hint: '{NOPE}' }),
        bad({ id: 'v.forms', hint: '{SUBJ} {a|b} {ACT:dat} {SUBJ:impf}' }),
        bad({
          id: 'v.two-finite',
          pattern: [{ slot: 'SUBJ' }, { verb: 'a', finite: true }, { slot: 'ACT', finite: true }],
        }),
        bad({ id: 'v.no-finite', pattern: [{ slot: 'SUBJ' }, { text: 'x' }, { slot: 'ACT' }] }),
        bad({
          id: 'v.must',
          pattern: [{ slot: 'SUBJ' }, { verb: 'must', finite: true }, { slot: 'ACT' }],
        }),
        bad({
          id: 'v.q-order',
          pattern: [{ verb: 'want', finite: true }, { slot: 'SUBJ' }, { slot: 'ACT' }],
        }),
        bad({ id: 'v.no-examples', examples: [] }),
        bad({ id: 'v.old', retired: true, examples: [] }),
        bad({ id: 'cx.want-to' }),
        bad({ id: 'v.fillers', firstFillers: ['col.v0', 'col.nope', 'col.n0'] }),
      ]),
      construction([{ ...V.wantTo, pattern: 'oops' }], 'cx.broken'),
      {
        path: 'lexicon/collocations.json',
        data: [
          ...colls(3, 'verb_phrase').data,
          ...colls(1, 'noun_phrase').data.map((c) => ({ ...c, id: 'col.n0' })),
        ],
      },
    ]);
    const text = r.errors.join('\n');
    expect(text).toMatch(/grammar\/subjects\.json: 0\.en/);
    expect(text).toMatch(/a1\/cx\.broken\.json: variants\.0\.pattern/);
    expect(text).toMatch(/v\.unknown-slot: слот X есть в pattern, но не описан/);
    expect(text).toMatch(/v\.unused: слот EXTRA описан, но не используется/);
    expect(text).toMatch(/v\.hint: в hint неизвестный слот \{NOPE\}/);
    expect(text).toMatch(/v\.forms: в hint \{a\|b\} нужно 3 формы/);
    expect(text).toMatch(
      /v\.forms: в hint \{SUBJ:impf\} — :impf бывает только у глагольного слота/,
    );
    expect(text).toMatch(/v\.forms: в hint \{ACT:dat\} — падеж :dat бывает только у подлежащего/);
    expect(text).toMatch(/v\.two-finite: спрягаемый глагол \(finite\) должен быть один/);
    expect(text).toMatch(/v\.no-finite: модификаторам нужен спрягаемый глагол/);
    expect(text).toMatch(/v\.must: у «must» нет прошедшего/);
    expect(text).toMatch(/v\.q-order \[q\]: не собирается — .*подлежащее/);
    expect(text).toMatch(/v\.no-examples: нет ни одного примера/);
    expect(text).not.toMatch(/v\.old/);
    expect(text).toMatch(/ID «cx\.want-to» встречается 2 раза/);
    expect(text).toMatch(/v\.fillers: firstFillers → «col\.nope» нет в collocations\.json/);
    expect(text).toMatch(/v\.fillers: firstFillers → «col\.n0» не подходит ни к одному слоту/);
    expect(r.warnings).toContain('словосочетаний для verb_phrase: 3, нужно не меньше 10 (C-41)');
    expect(r.warnings).toContain('v.hint: слов для этапа «Форма» 0, нужно 4');
  });
});
