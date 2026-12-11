import type { UnderstandFile } from '../understand-schema.ts';

/**
 * Проверка заданий «Понять» (ADR-0024): id без повторов, верный ответ есть среди вариантов,
 * варианты-конструкции существуют, у «Собери» ответ складывается из плашек.
 */
export function checkUnderstand(file: UnderstandFile, known: ReadonlySet<string>): string[] {
  const errors: string[] = [];
  const add = (m: string) => errors.push(`understand ${file.construction}: ${m}`);
  if (!known.has(file.construction)) add('такой конструкции нет в пакете');
  const steps = file.steps.map((s) => s.id);
  if (new Set(steps).size !== steps.length) add('шаг повторяется');
  const ids = new Set<string>();
  for (const step of file.steps) {
    for (const g of step.groups) {
      for (const t of g.tasks) {
        if (ids.has(t.id)) add(`${t.id}: id повторяется`);
        ids.add(t.id);
        if (t.type === 'choice') {
          if (new Set(t.options).size !== t.options.length) add(`${t.id}: варианты повторяются`);
          for (const o of t.options) {
            if (o.startsWith('cx.') && !known.has(o)) add(`${t.id}: нет конструкции ${o}`);
          }
        } else if (t.type === 'build') {
          const left = [...t.chips];
          for (const w of t.answer) {
            const i = left.indexOf(w);
            if (i < 0) add(`${t.id}: «${w}» нет среди плашек`);
            else left.splice(i, 1);
          }
          if (new Set(t.chips).size !== t.chips.length) add(`${t.id}: плашки повторяются`);
        } else {
          if (!t.items.some((x) => x.ok) || t.items.every((x) => x.ok)) {
            add(`${t.id}: нужны и подходящие, и неподходящие пункты`);
          }
        }
      }
    }
  }
  return errors;
}
