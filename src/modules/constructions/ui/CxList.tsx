import type { Construction } from '../content-schema.ts';
import { LEVELS, STATUS_LABEL, type Level, type Status } from '../engine/status.ts';
import { LevelChip } from './LevelChip.tsx';
import s from './v3.ts';

/**
 * Экран «Конструкции» v0.3 (ADR-0025, прототип): уровень слева, английское название, строка
 * по-русски, справа статус по уровню «Учу» и полоска из 4 этапов. Сверху «Учу A1 ▾» и
 * «Повторение». Тап — карточка конструкции.
 */
export interface CxItem {
  construction: Construction;
  locked: boolean;
  status: Status;
  /** Этап 1–5 (для data-stage); пройдено этапов — по полоске. */
  stage: number;
  doneStages: number;
  /** Подпись для старых тестов и чтения с экрана: «Новая», «Этап 2 из 4»… */
  label: string;
}

export const cxName = (c: Construction) => c.name ?? c.title;
export const cxSub = (c: Construction) => (c.subtitle ?? c.meaning).replace(/\.$/, '');

export function StatusDot({ status }: { status: Status }) {
  return (
    <span
      class={`${s['dot']} ${s[`dot_${status}`]}`}
      role="img"
      aria-label={STATUS_LABEL[status]}
      data-status={status}
    />
  );
}

export function CxList(props: {
  items: readonly CxItem[];
  level: Level;
  onLevel: (l: Level) => void;
  due: number;
  onReview: () => void;
  onOpen: (c: Construction) => void;
  onSources: () => void;
}) {
  const debt = props.items.filter((x) => x.status === 'debt').length;
  const lowest = LEVELS.find((l) =>
    props.items.some((x) => x.status === 'debt' && x.construction.cefr === l),
  );
  return (
    <section data-testid="construction-list">
      <div class={s['bar']}>
        <div class={s['legend']}>
          {(['now', 'keep', 'debt', 'later'] as const).map((st) => (
            <span key={st}>
              <StatusDot status={st} />
              {STATUS_LABEL[st]}
            </span>
          ))}
        </div>
        <LevelChip level={props.level} onChange={props.onLevel} />
      </div>
      <button type="button" class={s['ghost']} data-testid="review-open" onClick={props.onReview}>
        <span>Повторение</span>
        <span class={s['due']}>{props.due} ›</span>
      </button>
      {debt > 0 && (
        <p class={s['debt']} data-testid="debt">
          Долг {lowest}: {debt} — не выучены конструкции ниже уровня «Учу»
        </p>
      )}
      <ol class={s['list']}>
        {props.items.map((x) => {
          const c = x.construction;
          return (
            <li key={c.id}>
              <button
                type="button"
                class={`${s['row']} ${x.locked ? s['locked'] : ''}`}
                data-testid="construction"
                data-stage={x.stage}
                data-locked={x.locked}
                aria-label={`${cxName(c)} · ${x.label}`}
                onClick={() => props.onOpen(c)}
              >
                <span class={s['lv']}>{c.cefr}</span>
                <span>
                  <span class={s['name']}>{cxName(c)}</span>
                  <span class={s['sub']}>{cxSub(c)}</span>
                </span>
                <span class={s['right']}>
                  {x.locked ? (
                    <span class={s['muted']}>закрыта</span>
                  ) : (
                    <StatusDot status={x.status} />
                  )}
                  <span class={s['segs']} aria-hidden="true">
                    {[0, 1, 2, 3].map((i) => (
                      <span key={i} class={i < x.doneStages ? s['done'] : ''} />
                    ))}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        class={`${s['link']} ${s['center']}`}
        data-testid="sources-link"
        onClick={props.onSources}
      >
        Источники примеров
      </button>
    </section>
  );
}
