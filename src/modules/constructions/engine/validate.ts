import type { Collocation, Subject, Variant } from '../content-schema.ts';
import { AssembleError, assemble, modifierSets, type Grammar } from './assemble.ts';
import { checkCards } from './cards-validate.ts';
import { checkUnderstand } from './understand-validate.ts';
import type { Filler } from './fillers.ts';
import { MODALS } from './morphology.ts';
import { readPack, type ContentFile } from './pack.ts';

export { kindOf, type ContentFile, type FileKind } from './pack.ts';

/**
 * Проверка пакета контента конструкций (ADR-0006 «Проверка контента», ADR-0013).
 * Чистая функция: на входе — разобранные JSON-файлы с путями, на выходе — ошибки и предупреждения.
 */

export interface Report {
  errors: string[];
  warnings: string[];
  constructions: number;
  variants: number;
}

const MIN_EXAMPLES = 6;
const MIN_FILLERS = 10;

/** Шаблон русской фразы (ADR-0021): слоты, формы, служебные глаголы из словаря. */
function checkHint(v: Variant, ruVerbs: Grammar['ruVerbs'], add: (m: string) => void): void {
  for (const m of v.hint.matchAll(/\{([^}]*)\}/g)) {
    const inner = m[1] ?? '';
    if (inner === 'не') continue;
    const [spec = '', agree] = inner.split('@');
    if (agree !== undefined && v.slots[agree]?.type !== 'noun_phrase') {
      add(`${v.id}: в hint {${inner}} — согласовать можно только с существительным`);
    }
    if (spec.includes('|')) {
      const need = agree ? 4 : 3;
      if (spec.split('|').length !== need) add(`${v.id}: в hint {${inner}} нужно ${need} формы`);
    } else if (spec.startsWith('~')) {
      if (!ruVerbs?.has(spec.slice(1))) add(`${v.id}: глагола «${spec.slice(1)}» нет в ru-verbs`);
    } else {
      const [slot = '', kase] = spec.split(':');
      const type = v.slots[slot]?.type;
      if (!type) add(`${v.id}: в hint неизвестный слот {${inner}}`);
      const fits = { dat: 'subject', acc: 'noun_phrase' }[kase ?? ''] ?? 'verb_phrase';
      if (type && kase !== undefined && type !== fits) {
        add(`${v.id}: в hint {${inner}} — такая форма не подходит к слоту`);
      }
    }
  }
}

function checkVariant(v: Variant, ruVerbs: Grammar['ruVerbs'], add: (m: string) => void): void {
  const used = v.pattern.flatMap((p) => ('slot' in p ? [p.slot] : []));
  for (const s of used)
    if (!v.slots[s]) add(`${v.id}: слот ${s} есть в pattern, но не описан в slots`);
  for (const s of Object.keys(v.slots)) {
    if (!used.includes(s)) add(`${v.id}: слот ${s} описан, но не используется в pattern`);
  }
  checkHint(v, ruVerbs, add);
  const finite = v.pattern.filter((p) => 'finite' in p && p.finite);
  if (finite.length > 1) add(`${v.id}: спрягаемый глагол (finite) должен быть один`);
  if (v.modifiers.length > 0 && finite.length === 0) {
    add(`${v.id}: модификаторам нужен спрягаемый глагол (finite: true)`);
  }
  const f = finite[0];
  if (f && 'verb' in f && MODALS[f.verb] && !MODALS[f.verb]?.past && v.modifiers.includes('past')) {
    add(`${v.id}: у «${f.verb}» нет прошедшего времени — уберите past`);
  }
}

const FIRST_FILLERS = 4;

/** Слова этапа «Форма»: есть в словосочетаниях и подходят к слоту разновидности. */
function checkFirstFillers(
  v: Variant,
  coll: ReadonlyMap<string, Collocation>,
  errors: string[],
  warnings: string[],
): void {
  const types = new Set(Object.values(v.slots).map((s) => s.type));
  if (!types.has('noun_phrase') && !types.has('verb_phrase')) return;
  for (const id of v.firstFillers ?? []) {
    const c = coll.get(id);
    if (!c) errors.push(`${v.id}: firstFillers → «${id}» нет в collocations.json`);
    else if (!c.slotTypes.some((t) => types.has(t))) {
      errors.push(`${v.id}: firstFillers → «${id}» не подходит ни к одному слоту`);
    }
  }
  const n = v.firstFillers?.length ?? 0;
  if (n < FIRST_FILLERS)
    warnings.push(`${v.id}: слов для этапа «Форма» ${n}, нужно ${FIRST_FILLERS}`);
}

/** Пробная сборка каждой разновидности с каждым набором модификаторов (ADR-0006, п. 7). */
function smoke(
  v: Variant,
  grammar: Grammar,
  subjects: readonly Subject[],
  add: (m: string) => void,
) {
  const subject: Subject = subjects[0] ?? {
    id: 'he',
    en: 'he',
    ru: 'он',
    ruForm: 'm',
    ruDat: 'ему',
    person: 3,
    number: 'sg',
  };
  const fillers: Record<string, Filler> = {};
  for (const [slot, spec] of Object.entries(v.slots)) {
    if (spec.type === 'subject') fillers[slot] = { kind: 'subject', subject };
    else if (spec.type === 'noun_phrase') {
      fillers[slot] = { kind: 'np', text: 'report', ru: 'отчёт', hasDet: false, ref: 'x' };
    } else
      fillers[slot] = {
        kind: 'vp',
        verb: 'check',
        rest: 'the logs',
        ru: 'проверить логи',
        ref: 'x',
      };
  }
  for (const mods of modifierSets(v.modifiers)) {
    try {
      assemble(v, fillers, mods, grammar);
    } catch (e) {
      const why = e instanceof AssembleError ? e.message : String(e);
      add(`${v.id} [${mods.join('+') || 'aff'}]: не собирается — ${why}`);
    }
  }
}

export function validatePack(files: readonly ContentFile[]): Report {
  const warnings: string[] = [];
  const { pack, errors } = readPack(files);
  const { constructions, collocations, subjects, grammar } = pack;

  const ids = new Map<string, number>();
  const seen = (id: string) => ids.set(id, (ids.get(id) ?? 0) + 1);
  constructions.forEach((c) => {
    seen(c.id);
    c.variants.forEach((v) => seen(v.id));
  });
  collocations.forEach((c) => seen(c.id));
  for (const [id, n] of ids) if (n > 1) errors.push(`ID «${id}» встречается ${n} раза`);

  const knownIds = new Set(ids.keys());
  for (const c of constructions) {
    for (const e of c.evolvesTo ?? []) {
      if (!knownIds.has(e.id)) warnings.push(`${c.id}: evolvesTo → «${e.id}» пока нет в пакете`);
    }
  }
  const collById = new Map(collocations.map((c) => [c.id, c]));

  const live = constructions.flatMap((c) => c.variants.filter((v) => !v.retired));
  for (const v of live) {
    checkVariant(v, grammar.ruVerbs, (m) => errors.push(m));
    if (!errors.some((e) => e.startsWith(`${v.id}:`)))
      smoke(v, grammar, subjects, (m) => errors.push(m));
    checkFirstFillers(v, collById, errors, warnings);
    if (v.examples.length === 0) errors.push(`${v.id}: нет ни одного примера носителей`);
    else if (v.examples.length < MIN_EXAMPLES) {
      warnings.push(`${v.id}: примеров ${v.examples.length}, нужно 6–8`);
    }
  }
  for (const [cx, list] of pack.cards) {
    const mods = constructions.find((c) => c.id === cx)?.variants.flatMap((v) => v.modifiers ?? []);
    errors.push(...checkCards(cx, list, knownIds, mods ? new Set(mods) : undefined));
  }
  for (const file of pack.understand.values()) errors.push(...checkUnderstand(file, knownIds));
  for (const type of ['noun_phrase', 'verb_phrase'] as const) {
    const needed = live.some((v) => Object.values(v.slots).some((s) => s.type === type));
    const have = collocations.filter((c) => c.slotTypes.includes(type)).length;
    if (needed && have < MIN_FILLERS) {
      warnings.push(`словосочетаний для ${type}: ${have}, нужно не меньше ${MIN_FILLERS} (C-41)`);
    }
  }
  return { errors, warnings, constructions: constructions.length, variants: live.length };
}
