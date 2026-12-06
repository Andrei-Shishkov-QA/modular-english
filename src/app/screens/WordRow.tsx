import type { ItemRecord } from '@core/storage/records';
import type { Pos } from '@core/lexicon/pos';
import styles from './Words.module.css';

export const POS_LABELS: [Pos, string][] = [
  ['noun', 'сущ.'],
  ['verb', 'глаг.'],
  ['adj', 'прил.'],
  ['adv', 'нар.'],
  ['other', 'другое'],
];

const STATUS: Record<ItemRecord['posStatus'], string> = {
  unknown: 'угадано, спорное',
  suggested: 'угадано',
  confirmed: 'выбрано вами',
};

/** Строка словаря: слово, перевод и выбор части речи одним нажатием. */
export function WordRow({
  item,
  busy,
  onPick,
}: {
  item: ItemRecord;
  busy: boolean;
  onPick: (pos: Pos) => void;
}) {
  const ru = item.senses.map((s) => (s.note ? `${s.ru} (${s.note})` : s.ru)).join('; ');
  return (
    <li class={styles['row']} data-testid="word-row">
      <div>
        <strong>{item.en}</strong> — {ru}
        <span class={styles[item.posStatus]}> · {STATUS[item.posStatus]}</span>
      </div>
      <div class={styles['pos']} role="group" aria-label={`Часть речи: ${item.en}`}>
        {POS_LABELS.map(([pos, label]) => (
          <button
            type="button"
            key={pos}
            disabled={busy}
            aria-pressed={item.pos === pos}
            class={item.pos === pos ? styles['picked'] : ''}
            onClick={() => onPick(pos)}
          >
            {label}
          </button>
        ))}
      </div>
    </li>
  );
}
