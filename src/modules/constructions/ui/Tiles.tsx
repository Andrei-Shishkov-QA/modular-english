import { useMemo, useState } from 'preact/hooks';
import type { Random } from '@ports/random';
import { tilesOf } from '../engine/mechanics.ts';
import s from './lesson.module.css';

/**
 * Сборка из плиток (C-40): для знакомства и режима «не могу говорить» (ADR-0014 §6).
 * Время до ответа — до первой плитки.
 */
export function Tiles(props: {
  en: string;
  random: Random;
  onFirst: () => void;
  onDone: (picked: string[]) => void;
}) {
  const words = useMemo(() => tilesOf(props.en), [props.en]);
  const order = useMemo(() => {
    const idx = words.map((_, i) => i);
    const shuffled = props.random.shuffle(idx);
    return shuffled.every((v, i) => v === i) && idx.length > 1 ? [...idx].reverse() : shuffled;
  }, [words]);
  const [picked, setPicked] = useState<number[]>([]);

  const tap = (i: number) => {
    if (picked.length === 0) props.onFirst();
    const next = picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i];
    setPicked(next);
  };

  return (
    <div>
      <p class={s['picked']} data-testid="tiles-picked">
        {picked.map((i) => words[i]).join(' ') || '…'}
      </p>
      <div class={s['row']}>
        {order.map((i) => (
          <button
            key={i}
            type="button"
            class={`${s['tile']} ${picked.includes(i) ? s['used'] : ''}`}
            data-testid="tile"
            data-order={i}
            onClick={() => tap(i)}
          >
            {words[i]}
          </button>
        ))}
      </div>
      <p class={s['row']}>
        <button
          type="button"
          class={s['primary']}
          disabled={picked.length !== words.length}
          onClick={() => props.onDone(picked.map((i) => words[i] as string))}
        >
          Готово
        </button>
        <button type="button" class={s['btn']} onClick={() => setPicked([])}>
          Сначала
        </button>
      </p>
    </div>
  );
}
