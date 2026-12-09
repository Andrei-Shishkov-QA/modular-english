import type { Construction } from '../content-schema.ts';
import { FREQUENCY_LABEL, type ConstructionProgress } from '../engine/overview.ts';
import s from './list.module.css';

/**
 * Экран «Конструкции» (ADR-0014 §5, §7; макет v0.2): порядок изучения, этап и полоска,
 * замок по порядку, метка частоты, «На A2 говорят иначе». Тап — карточка конструкции.
 */

export const STAGE_NAMES = ['не начата', 'форма', 'свои слова', 'автоматизм', 'выучена'] as const;

const stageLabel = (stage: number) =>
  stage === 0 ? 'Новая' : stage === 4 ? 'Изучена' : `Этап ${stage} из 4`;

export function ConstructionList(props: {
  list: readonly ConstructionProgress[];
  onOpen: (c: Construction) => void;
  onSources: () => void;
}) {
  const titleOf = new Map(props.list.map((p) => [p.construction.id, p.construction.title]));
  return (
    <section data-testid="construction-list">
      <h2 class={s['h2']}>Порядок изучения</h2>
      <p class={s['muted']}>Уровень A1 · изучайте сверху вниз</p>
      <ol class={s['list']}>
        {props.list.map((p, i) => {
          const c = p.construction;
          const prev = i > 0 ? props.list[i - 1]?.construction.title : undefined;
          const example = c.variants[0]?.examples[0];
          return (
            <li key={c.id}>
              <button
                type="button"
                class={`${s['item']} ${p.locked ? s['locked'] : ''}`}
                data-testid="construction"
                data-stage={p.stage}
                data-locked={p.locked}
                onClick={() => props.onOpen(c)}
              >
                <span class={s['top']}>
                  <b class={s['title']}>{c.title}</b>
                  {p.locked ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" role="img" aria-label="Закрыта">
                      <g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                        <rect x="5" y="11" width="14" height="9" rx="2" />
                        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                      </g>
                    </svg>
                  ) : (
                    <span class={s['stage']}>{stageLabel(p.stage)}</span>
                  )}
                </span>
                <span class={s['muted']}>
                  {c.grammar ? `${c.grammar} · ` : ''}
                  {FREQUENCY_LABEL[c.frequency]}
                </span>
                {example && (
                  <span class={s['example']}>
                    {example.en} · {example.ru}
                  </span>
                )}
                {!p.locked && (
                  <span class={s['bar']} aria-hidden="true">
                    <span style={{ width: `${p.stage * 25}%` }} />
                  </span>
                )}
                {p.locked && prev && (
                  <span class={s['muted']}>Откроется, когда «{prev}» дойдёт до этапа 2.</span>
                )}
                {(c.evolvesTo ?? []).map((e) => (
                  <span key={e.id} class={s['muted']}>
                    На {e.cefr} говорят иначе: {titleOf.get(e.id) ?? e.note}
                    {titleOf.has(e.id) ? ` — ${e.note}` : ''}
                  </span>
                ))}
              </button>
            </li>
          );
        })}
      </ol>
      <p class={s['foot']}>
        <button
          type="button"
          class={s['link']}
          data-testid="sources-link"
          onClick={props.onSources}
        >
          Источники примеров
        </button>
      </p>
    </section>
  );
}
