import type { Construction } from '../content-schema.ts';
import { FREQUENCY_LABEL, type ConstructionProgress } from '../engine/overview.ts';
import { liveVariants } from '../engine/pack.ts';
import s from './lesson.module.css';

/**
 * Экран «Конструкции» (ADR-0014 §5, §7): порядок изучения, метка частоты, этап,
 * замок по порядку и «Я это знаю»; «На A2 говорят иначе»; «Послушать у носителей» (C-67).
 */

export const STAGE_NAMES = ['не начата', 'форма', 'расширение', 'автоматизм', 'выучена'] as const;

/** YouGlish — только ссылка, работает только онлайн (ADR-0004: исключение для C-67). */
export function youglishUrl(query: string): string {
  return `https://youglish.com/pronounce/${encodeURIComponent(query)}/english`;
}

function Listen({ c, online }: { c: Construction; online: boolean }) {
  const q = liveVariants(c).find((v) => v.listen)?.listen?.youglish;
  if (!q || !online) return null;
  return (
    <a
      class={s['btn']}
      href={youglishUrl(q)}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="youglish"
    >
      Послушать у носителей
    </a>
  );
}

export function ConstructionList(props: {
  list: readonly ConstructionProgress[];
  online: boolean;
  onKnowIt: (c: Construction) => void;
}) {
  const titleOf = new Map(props.list.map((p) => [p.construction.id, p.construction.title]));
  return (
    <section data-testid="construction-list">
      <h2>Порядок изучения</h2>
      <ol class={s['examples']}>
        {props.list.map((p, i) => {
          const c = p.construction;
          const prev = i > 0 ? props.list[i - 1]?.construction.title : undefined;
          return (
            <li
              key={c.id}
              class={s['card']}
              data-testid="construction"
              data-stage={p.stage}
              data-locked={p.locked}
            >
              <p class={s['meta']}>
                <span class={s['new']}>{FREQUENCY_LABEL[c.frequency]}</span> · {c.cefr} · этап{' '}
                {p.stage} — {STAGE_NAMES[p.stage]}
              </p>
              <p>
                <b>
                  {p.locked ? '🔒 ' : ''}
                  {c.title}
                </b>{' '}
                — {c.meaning}
              </p>
              {p.locked && prev && (
                <p class={s['meta']}>Откроется, когда «{prev}» дойдёт до этапа 2.</p>
              )}
              {(c.evolvesTo ?? []).map((e) => (
                <p key={e.id} class={s['meta']}>
                  На {e.cefr} говорят иначе: {titleOf.get(e.id) ?? e.note}
                  {titleOf.has(e.id) ? ` — ${e.note}` : ''}
                </p>
              ))}
              <div class={s['row']}>
                {p.stage < 3 && (
                  <button
                    type="button"
                    class={s['btn']}
                    data-testid="know-it"
                    onClick={() => props.onKnowIt(c)}
                  >
                    Я это знаю
                  </button>
                )}
                <Listen c={c} online={props.online} />
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
