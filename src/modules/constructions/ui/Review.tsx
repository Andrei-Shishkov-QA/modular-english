import { useEffect, useState } from 'preact/hooks';
import type { ModuleContext } from '@core/api';
import { parseCardRef, type CardsProgress } from '../engine/cards-progress.ts';
import { LEVELS, type Level } from '../engine/status.ts';
import { loadPortion, savePortion } from '../prefs.ts';
import { cxName } from './CxList.tsx';
import { PortionPicker } from './PortionPicker.tsx';
import s from './v3.ts';

/**
 * «Повторение» (ADR-0025): отдельное место для повторения не одной конструкции, а многих.
 * «Все изученные» или «Выбрать»: уровни → конструкции галочками. Сначала то, что пора
 * повторить по FSRS, потом начатые конструкции. Порция — здесь же.
 */
export function Review(props: {
  ctx: ModuleContext;
  list: readonly CardsProgress[];
  due: ReadonlySet<string>;
  level: Level;
  onBack: () => void;
  onStart: (scope: ReadonlySet<string> | undefined) => void;
}) {
  const started = props.list.filter((p) => p.cards.length > 0 && p.info.started);
  const [pick, setPick] = useState(false);
  const [levels, setLevels] = useState<ReadonlySet<Level>>(new Set([props.level]));
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    new Set(started.map((p) => p.construction.id)),
  );
  const [portion, setPortion] = useState(15);
  useEffect(() => void loadPortion(props.ctx).then(setPortion), []);

  const scope = pick ? chosen : new Set(started.map((p) => p.construction.id));
  const owner = new Map<string, string>();
  for (const p of props.list) for (const c of p.cards) owner.set(c.id, p.construction.id);
  const dueN = [...props.due].filter((r) => {
    const id = owner.get(parseCardRef(r)?.cardId ?? '');
    return id !== undefined && scope.has(id);
  }).length;

  const toggle = <T,>(set: ReadonlySet<T>, x: T) => {
    const next = new Set(set);
    if (next.has(x)) next.delete(x);
    else next.add(x);
    return next;
  };

  return (
    <section data-testid="review">
      <button type="button" class={s['link']} data-testid="review-back" onClick={props.onBack}>
        ‹ Конструкции
      </button>
      <h2 class={s['title']}>Повторение</h2>
      <div class={s['grid2']}>
        <button
          type="button"
          class={`${s['pill']} ${!pick ? s['on'] : ''}`}
          data-testid="review-all"
          onClick={() => setPick(false)}
        >
          Все изученные
        </button>
        <button
          type="button"
          class={`${s['pill']} ${pick ? s['on'] : ''}`}
          data-testid="review-pick"
          onClick={() => setPick(true)}
        >
          Выбрать
        </button>
      </div>
      {pick && (
        <div class={s['panel']}>
          <span class={s['muted']}>Уровни</span>
          <div class={s['grid5']}>
            {LEVELS.map((l) => (
              <button
                key={l}
                type="button"
                class={`${s['pill']} ${levels.has(l) ? s['on'] : ''}`}
                onClick={() => setLevels(toggle(levels, l))}
              >
                {l}
              </button>
            ))}
          </div>
          {LEVELS.filter((l) => levels.has(l)).map((l) => {
            const mine = props.list.filter((p) => p.construction.cefr === l && p.cards.length > 0);
            if (mine.length === 0) {
              return (
                <p key={l} class={s['muted']}>
                  {l}: пока нет конструкций
                </p>
              );
            }
            const ids = mine.filter((p) => p.info.started).map((p) => p.construction.id);
            const all = ids.every((id) => chosen.has(id));
            return (
              <div key={l}>
                <div class={s['top']}>
                  <span class={s['muted']}>
                    {l} · выбрано {ids.filter((id) => chosen.has(id)).length} из {ids.length}
                  </span>
                  <button
                    type="button"
                    class={s['link']}
                    onClick={() => {
                      const next = new Set(chosen);
                      for (const id of ids) {
                        if (all) next.delete(id);
                        else next.add(id);
                      }
                      setChosen(next);
                    }}
                  >
                    {all ? 'ни одной' : 'все'}
                  </button>
                </div>
                {mine.map((p) => (
                  <label key={p.construction.id} class={s['check']}>
                    <input
                      type="checkbox"
                      disabled={!p.info.started}
                      checked={chosen.has(p.construction.id)}
                      onChange={() => setChosen(toggle(chosen, p.construction.id))}
                    />
                    {cxName(p.construction)}
                    {!p.info.started && <span class={s['muted']}> · не начата</span>}
                  </label>
                ))}
              </div>
            );
          })}
        </div>
      )}
      <p class={s['muted']} data-testid="review-due">
        Пора повторить: <b class={s['due']}>{dueN}</b> · дальше — карточки начатых конструкций
      </p>
      <p class={s['label']}>Карточек в порции</p>
      <PortionPicker
        value={portion}
        onChange={(n) => {
          setPortion(n);
          void savePortion(props.ctx, n);
        }}
      />
      {scope.size === 0 ? (
        <p class={s['muted']} data-testid="review-empty">
          Пока нечего повторять — начните заниматься любой конструкцией.
        </p>
      ) : (
        <button
          type="button"
          class={s['cta']}
          data-testid="review-start"
          onClick={() => props.onStart(pick ? chosen : undefined)}
        >
          Начать
        </button>
      )}
    </section>
  );
}
