import type { Modifier, ModifierInfo, Variant } from '../content-schema.ts';
import { assemble, type Grammar } from './assemble.ts';
import type { Filler } from './fillers.ts';
import type { Stage } from './stages.ts';

/**
 * Механики MVP (C-45, C-46, C-40; ADR-0014): что показать и какой уровень сложности
 * записать в журнал. Ответ — вслух + «Сказал» или плитками (режим «не могу говорить»).
 */

export type MechanicId = 'tiles' | 'slot' | 'mutation' | 'prompt';

/** Механика по этапу: 0 — плитки после знакомства; 1 — подстановка; 2 — подстановка и мутация; 3+ — перевод. */
export function mechanicFor(stage: Stage, mods: readonly Modifier[], turn: number): MechanicId {
  if (stage === 0) return 'tiles';
  if (stage === 1) return 'slot';
  if (stage === 2) return mods.length > 0 && turn % 2 === 1 ? 'mutation' : 'slot';
  return 'prompt';
}

/** Уровень сложности 1–3 (C-12) для журнала. */
export function levelOf(m: MechanicId, stage: Stage): 1 | 2 | 3 {
  if (m === 'tiles') return 1;
  if (m === 'mutation') return 3;
  if (m === 'prompt') return stage >= 3 ? 3 : 2;
  return 2;
}

/** Рамка подстановки: слоты — «___», глагол, который нужно поставить в форму, — в скобках: «___ [want] to ___». */
export function frameOf(v: Variant): string {
  const word = (p: Variant['pattern'][number]) =>
    'text' in p ? p.text : 'verb' in p ? (p.finite ? `[${p.verb}]` : p.verb) : '___';
  return v.pattern.map(word).join(' ');
}

/** Мутация: та же фраза без модификаторов — её нужно перестроить по маркерам. */
export function baseSentence(v: Variant, fillers: Readonly<Record<string, Filler>>, g: Grammar) {
  return assemble(v, fillers, [], g).en;
}

/** Маркеры мутации на экране: [−] [?] [YESTERDAY]. */
export function markersOf(mods: readonly Modifier[], info: readonly ModifierInfo[]): string[] {
  return mods.map((m) => info.find((x) => x.id === m)?.marker ?? m);
}

/** Плитки: слова эталона без точки и знака вопроса, по порядку. */
export function tilesOf(en: string): string[] {
  return en
    .replace(/[.?!]$/, '')
    .split(/\s+/)
    .filter(Boolean);
}

/** Собранное из плиток совпадает с эталоном (регистр первой буквы не важен). */
export function tilesCorrect(picked: readonly string[], en: string): boolean {
  const want = tilesOf(en).map((w) => w.toLowerCase());
  return picked.length === want.length && picked.every((w, i) => w.toLowerCase() === want[i]);
}
