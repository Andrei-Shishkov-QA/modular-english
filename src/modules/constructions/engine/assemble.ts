import type { Modifier, ModifierInfo, Part, Variant } from '../content-schema.ts';
import { nounPhrase, type Filler, type SubjectFiller } from './fillers.ts';
import { MODALS, verbForm, type IrregularTable } from './morphology.ts';
import { normalizeAnswer } from './normalize.ts';

/**
 * Сборщик фразы (C-41…C-44, ADR-0013): разновидность шаблона + заполнители слотов +
 * модификаторы → английский эталон и русская подсказка. Чистая функция.
 */

export interface Grammar {
  irregular: IrregularTable;
  modifiers: readonly ModifierInfo[];
}

export interface Assembled {
  en: string;
  hint: string;
  /** Отпечаток фразы: нормализованный эталон (ADR-0003, C-41, C-47). */
  promptKey: string;
}

export class AssembleError extends Error {
  override name = 'AssembleError';
}

/** Допустимые наборы модификаторов: отрицание и вопрос не вместе; прошедшее — с любым из них. */
export function modifierSets(allowed: readonly Modifier[]): Modifier[][] {
  const has = (m: Modifier) => allowed.includes(m);
  const sets: Modifier[][] = [[]];
  if (has('neg')) sets.push(['neg']);
  if (has('q')) sets.push(['q']);
  if (has('past')) {
    sets.push(['past']);
    if (has('neg')) sets.push(['past', 'neg']);
    if (has('q')) sets.push(['past', 'q']);
  }
  return sets;
}

interface Person {
  i: boolean;
  third: boolean;
  plural: boolean;
}

function personOf(f: SubjectFiller | undefined): Person {
  const s = f?.subject;
  return {
    i: s?.person === 1 && s.number === 'sg',
    third: s?.person === 3 && s.number === 'sg',
    plural: s?.number === 'pl' || s?.person === 2,
  };
}

/** Спрягаемый глагол: что ставится на его место и какой вспомогательный выносится в вопросе. */
function conjugate(
  verb: string,
  mods: readonly Modifier[],
  p: Person,
  irregular: IrregularTable,
): { word: string; aux: string } {
  const past = mods.includes('past');
  const neg = mods.includes('neg');
  if (verb === 'be') {
    const form = past ? (p.i || p.third ? 'was' : 'were') : p.i ? 'am' : p.third ? 'is' : 'are';
    const word = neg ? (form === 'am' ? 'am not' : `${form}n't`) : form;
    return { word, aux: form };
  }
  const modal = MODALS[verb];
  if (modal) {
    if (past && !modal.past) throw new AssembleError(`У «${verb}» нет прошедшего времени`);
    const form = past ? (modal.past as string) : verb;
    const word = neg ? (past ? (modal.pastNeg as string) : modal.neg) : form;
    return { word, aux: form };
  }
  const doAux = past ? 'did' : p.third ? 'does' : 'do';
  if (mods.includes('q')) return { word: verb, aux: doAux };
  if (neg) return { word: `${doAux}n't ${verb}`, aux: doAux };
  return { word: verbForm(verb, past ? 'past' : p.third ? 's' : 'base', irregular), aux: doAux };
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function assemble(
  variant: Variant,
  fillers: Readonly<Record<string, Filler>>,
  mods: readonly Modifier[],
  grammar: Grammar,
): Assembled {
  for (const m of mods) {
    if (!variant.modifiers.includes(m)) {
      throw new AssembleError(`${variant.id}: модификатор «${m}» недопустим`);
    }
  }
  const slotOf = (part: Part) => ('slot' in part ? part.slot : null);
  const subjectSlot = Object.entries(variant.slots).find(([, s]) => s.type === 'subject')?.[0];
  const subject = subjectSlot ? (fillers[subjectSlot] as SubjectFiller | undefined) : undefined;
  const person = personOf(subject);
  const finiteAt = variant.pattern.findIndex((p) => 'finite' in p && p.finite);
  const subjectAt = variant.pattern.findIndex((p) => slotOf(p) === subjectSlot);
  const question = mods.includes('q');
  if (mods.length > 0 && finiteAt < 0) {
    throw new AssembleError(`${variant.id}: модификаторам нужен спрягаемый глагол (finite)`);
  }
  if (question && (subjectAt < 0 || subjectAt > finiteAt)) {
    throw new AssembleError(`${variant.id}: для вопроса подлежащее должно стоять до глагола`);
  }

  let aux = '';
  const words = variant.pattern.map((part, i): string => {
    if ('text' in part) return part.text;
    const finite = i === finiteAt;
    if ('verb' in part) {
      if (!finite) return part.verb;
      const c = conjugate(part.verb, mods, person, grammar.irregular);
      aux = c.aux;
      return question && (part.verb === 'be' || MODALS[part.verb]) ? '' : c.word;
    }
    const f = fillers[part.slot];
    const spec = variant.slots[part.slot];
    if (!f || !spec) throw new AssembleError(`${variant.id}: нечем заполнить слот ${part.slot}`);
    if (f.kind === 'subject') return f.subject.en;
    if (f.kind === 'np') return nounPhrase(f, spec);
    if (finite) {
      const c = conjugate(f.verb, mods, person, grammar.irregular);
      aux = c.aux;
      const inverted = question && (f.verb === 'be' || MODALS[f.verb]);
      return [inverted ? '' : c.word, f.rest].filter(Boolean).join(' ');
    }
    return [verbForm(f.verb, part.form ?? 'base', grammar.irregular), f.rest]
      .filter(Boolean)
      .join(' ');
  });
  if (question) words.splice(subjectAt, 0, aux);
  const body = words.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  const en = capitalize(body) + (question ? '?' : '.');
  return { en, hint: hintFor(variant, fillers, mods, grammar), promptKey: normalizeAnswer(en) };
}

/** Русская подсказка: «[не, вчера] он хотеть проверить логи?» (C-44). */
function hintFor(
  variant: Variant,
  fillers: Readonly<Record<string, Filler>>,
  mods: readonly Modifier[],
  grammar: Grammar,
): string {
  const body = variant.hint.replace(/\{([A-Z][A-Z0-9_]*)\}/g, (_, slot: string) => {
    const f = fillers[slot];
    if (!f) return `{${slot}}`;
    return f.kind === 'subject' ? f.subject.ru : f.ru;
  });
  const info = (m: Modifier) => grammar.modifiers.find((x) => x.id === m)?.hintRu ?? m;
  const prefix = mods.filter((m) => m !== 'q').map(info);
  const head = prefix.length > 0 ? `[${prefix.join(', ')}] ` : '';
  return `${head}${body}${mods.includes('q') ? info('q') : ''}`;
}
