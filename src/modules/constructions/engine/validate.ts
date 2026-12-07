import {
  FILE_SCHEMAS,
  type Collocation,
  type Construction,
  type ModifierInfo,
  type Subject,
  type Variant,
} from '../content-schema.ts';
import { AssembleError, assemble, modifierSets, type Grammar } from './assemble.ts';
import type { Filler } from './fillers.ts';
import { irregularTable, MODALS } from './morphology.ts';

/**
 * Проверка пакета контента конструкций (ADR-0006 «Проверка контента», ADR-0013).
 * Чистая функция: на входе — разобранные JSON-файлы с путями, на выходе — ошибки и предупреждения.
 */

export type FileKind = keyof typeof FILE_SCHEMAS;

export interface ContentFile {
  path: string;
  data: unknown;
}

export interface Report {
  errors: string[];
  warnings: string[];
  constructions: number;
  variants: number;
}

/** Что лежит в файле — по его пути внутри пакета. */
export function kindOf(path: string): FileKind | null {
  if (/^(a1|a2|b1|b2)\/[^/]+\.json$/.test(path)) return 'construction';
  if (path === 'lexicon/collocations.json') return 'collocations';
  if (path === 'grammar/subjects.json') return 'subjects';
  if (path === 'grammar/modifiers.json') return 'modifiers';
  if (path === 'grammar/irregular-verbs.json') return 'irregular-verbs';
  return null;
}

const MIN_EXAMPLES = 6;
const MIN_FILLERS = 10;

function checkVariant(v: Variant, add: (m: string) => void): void {
  const used = v.pattern.flatMap((p) => ('slot' in p ? [p.slot] : []));
  for (const s of used)
    if (!v.slots[s]) add(`${v.id}: слот ${s} есть в pattern, но не описан в slots`);
  for (const s of Object.keys(v.slots)) {
    if (!used.includes(s)) add(`${v.id}: слот ${s} описан, но не используется в pattern`);
  }
  for (const m of v.hint.matchAll(/\{([^}]*)\}/g)) {
    if (!v.slots[m[1] ?? '']) add(`${v.id}: в hint неизвестный слот {${m[1]}}`);
  }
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
  const subject = subjects[0] ?? { id: 'he', en: 'he', ru: 'он', person: 3, number: 'sg' };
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
  const errors: string[] = [];
  const warnings: string[] = [];
  const constructions: Construction[] = [];
  let collocations: Collocation[] = [];
  let subjects: Subject[] = [];
  let modifiers: ModifierInfo[] = [];
  let irregular: Grammar['irregular'] = new Map();

  for (const f of files) {
    const kind = kindOf(f.path);
    if (!kind) continue;
    const r = FILE_SCHEMAS[kind].safeParse(f.data);
    if (!r.success) {
      for (const issue of r.error.issues.slice(0, 5)) {
        errors.push(`${f.path}: ${issue.path.join('.') || '(корень)'} — ${issue.message}`);
      }
      continue;
    }
    if (kind === 'construction') constructions.push(r.data as Construction);
    if (kind === 'collocations') collocations = r.data as Collocation[];
    if (kind === 'subjects') subjects = r.data as Subject[];
    if (kind === 'modifiers') modifiers = r.data as ModifierInfo[];
    if (kind === 'irregular-verbs') irregular = irregularTable(r.data as never);
  }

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

  const grammar: Grammar = { irregular, modifiers };
  const live = constructions.flatMap((c) => c.variants.filter((v) => !v.retired));
  for (const v of live) {
    checkVariant(v, (m) => errors.push(m));
    if (!errors.some((e) => e.startsWith(`${v.id}:`)))
      smoke(v, grammar, subjects, (m) => errors.push(m));
    checkFirstFillers(v, collById, errors, warnings);
    if (v.examples.length === 0) errors.push(`${v.id}: нет ни одного примера носителей`);
    else if (v.examples.length < MIN_EXAMPLES) {
      warnings.push(`${v.id}: примеров ${v.examples.length}, нужно 6–8`);
    }
  }
  for (const type of ['noun_phrase', 'verb_phrase'] as const) {
    const needed = live.some((v) => Object.values(v.slots).some((s) => s.type === type));
    const have = collocations.filter((c) => c.slotTypes.includes(type)).length;
    if (needed && have < MIN_FILLERS) {
      warnings.push(`словосочетаний для ${type}: ${have}, нужно не меньше ${MIN_FILLERS} (C-41)`);
    }
  }
  return { errors, warnings, constructions: constructions.length, variants: live.length };
}
