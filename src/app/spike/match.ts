/**
 * Оценка сказанного на странице проверки распознавания (ADR-0019):
 * ✓ — слово в слово; ≈ — те же слова на тех же местах, но какое-то расслышано похоже
 * (logs/locks, mom/home); ✗ — другие слова или другой порядок.
 */

export type Grade = 'exact' | 'close' | 'wrong';

/** Слова без регистра и знаков: «Don't» = «dont». */
export function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function sameWords(said: string, expected: string): boolean {
  return words(said).join(' ') === words(expected).join(' ');
}

export function editDistance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0] ?? 0;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j] ?? 0;
      d[j] = Math.min(tmp + 1, (d[j - 1] ?? 0) + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length] ?? 0;
}

/**
 * Слово «похоже»: короткие (до 3 букв) — только точно, иначе до 2 букв разницы.
 * Но разница в окончании — это грамматика (need/needs, work/worked): не «похоже», а ошибка.
 */
const similar = (a: string, b: string) =>
  a === b ||
  (Math.min(a.length, b.length) > 3 &&
    !a.startsWith(b) &&
    !b.startsWith(a) &&
    editDistance(a, b) <= 2);

export function grade(said: string, expected: string): Grade {
  const s = words(said);
  const e = words(expected);
  if (s.join(' ') === e.join(' ')) return 'exact';
  if (s.length === e.length && s.every((w, i) => similar(w, e[i] ?? ''))) return 'close';
  return 'wrong';
}

/** Лучшая оценка по всем вариантам распознавания. */
export function bestGrade(alternatives: readonly string[], expected: string): Grade {
  const order: Grade[] = ['exact', 'close', 'wrong'];
  let best: Grade = 'wrong';
  for (const a of alternatives) {
    const g = grade(a, expected);
    if (order.indexOf(g) < order.indexOf(best)) best = g;
  }
  return best;
}
