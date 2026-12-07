import { useState } from 'preact/hooks';
import type { Pos } from '@core/api';
import s from './lesson.module.css';

/**
 * «Не подходит» у подставленного слова (C-82): выбрать часть речи или «не подставлять».
 * Задание не засчитывается ни верным, ни ошибкой.
 */
const CHOICES: [Pos, string][] = [
  ['noun', 'Существительное'],
  ['verb', 'Глагол'],
  ['adj', 'Прилагательное'],
  ['adv', 'Наречие'],
  ['other', 'Не подставлять это слово'],
];

export function NotFit(props: {
  words: { id: string; en: string }[];
  onPick: (id: string, pos: Pos) => void;
}) {
  const [open, setOpen] = useState(false);
  if (props.words.length === 0) return null;
  if (!open) {
    return (
      <button type="button" class={s['btn']} data-testid="not-fit" onClick={() => setOpen(true)}>
        Не подходит
      </button>
    );
  }
  return (
    <div class={s['card']} data-testid="not-fit-panel">
      {props.words.map((w) => (
        <div key={w.id}>
          <p>
            Слово <b>{w.en}</b> — это:
          </p>
          <div class={s['row']}>
            {CHOICES.map(([pos, label]) => (
              <button
                key={pos}
                type="button"
                class={s['btn']}
                onClick={() => props.onPick(w.id, pos)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ))}
      <p>
        <button type="button" class={s['btn']} onClick={() => setOpen(false)}>
          Отмена
        </button>
      </p>
    </div>
  );
}
