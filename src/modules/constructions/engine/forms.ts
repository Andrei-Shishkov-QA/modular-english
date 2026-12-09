import type { Modifier, Variant } from '../content-schema.ts';
import { assemble, type Grammar } from './assemble.ts';
import type { Filler } from './fillers.ts';
import type { ConstructionsPack } from './pack.ts';
import { wordsFor } from './words.ts';

/**
 * «Как строится» в карточке конструкции (v0.2): одна и та же фраза в разных формах —
 * я / он / они, вчера, «не», вопрос. Собирается тем же сборщиком, что и задания.
 */

export interface FormRow {
  /** Что поменялось: «я», «он, она», «вчера», «не», «вопрос». */
  label: string;
  en: string;
}

const ROWS: readonly { label: string; subject: string; mods: Modifier[] }[] = [
  { label: 'я', subject: 'i', mods: [] },
  { label: 'он, она', subject: 'he', mods: [] },
  { label: 'мы, вы, они', subject: 'they', mods: [] },
  { label: 'вчера', subject: 'she', mods: ['past'] },
  { label: 'не', subject: 'i', mods: ['neg'] },
  { label: 'вопрос', subject: 'you', mods: ['q'] },
];

export function formsOf(
  variant: Variant,
  pack: Pick<ConstructionsPack, 'subjects' | 'collocations'>,
  grammar: Grammar,
): FormRow[] {
  const { pools } = wordsFor({
    variant,
    stage: 1,
    subjects: pack.subjects,
    collocations: pack.collocations,
    userWords: [],
    attempts: [],
  });
  const out: FormRow[] = [];
  for (const row of ROWS) {
    if (!row.mods.every((m) => variant.modifiers.includes(m))) continue;
    const fillers: Record<string, Filler> = {};
    let ok = true;
    for (const [slot, spec] of Object.entries(variant.slots)) {
      const f =
        spec.type === 'subject'
          ? pickSubject(pack.subjects, row.subject, spec.only)
          : spec.type === 'noun_phrase'
            ? pools.nouns[0]
            : pools.verbs[0];
      if (!f) ok = false;
      else fillers[slot] = f;
    }
    if (!ok) continue;
    try {
      out.push({ label: row.label, en: assemble(variant, fillers, row.mods, grammar).en });
    } catch {
      // эта форма у разновидности не собирается — просто не показываем строку
    }
  }
  return out;
}

function pickSubject(
  subjects: ConstructionsPack['subjects'],
  id: string,
  only: readonly string[] | undefined,
): Filler | undefined {
  const allowed = only ? subjects.filter((s) => only.includes(s.id)) : subjects;
  const s = allowed.find((x) => x.id === id) ?? (only ? undefined : allowed[0]);
  return s ? { kind: 'subject', subject: s } : undefined;
}
