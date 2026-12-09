import { useMemo } from 'preact/hooks';
import type { Construction } from '../content-schema.ts';
import { formsOf } from '../engine/forms.ts';
import { FREQUENCY_LABEL, type ConstructionProgress } from '../engine/overview.ts';
import type { ConstructionsPack } from '../engine/pack.ts';
import s from './card.module.css';
import type { Say } from './speak.ts';

/**
 * Карточка конструкции (макет v0.2): что это, как строится, примеры, путь по этапам;
 * «Заниматься · 5 минут» (только эта конструкция) и «Я это уже знаю».
 */

export const STAGES = [
  { name: 'Знакомство', what: 'Слушаешь примеры и собираешь фразу из плиток.' },
  {
    name: 'Форма',
    what: 'Видишь русскую фразу — говоришь её целиком. Слова одни и те же, меняется одно: кто, потом «не», вопрос, «вчера».',
  },
  {
    name: 'Свои слова',
    what: 'То же, но с твоими словами из DuoCards, по 3 за раз. Иногда — переделать готовую фразу: в вопрос, в «не», во «вчера».',
  },
  {
    name: 'Автоматизм',
    what: 'Вперемешку с другими конструкциями, без подсказки. Цель — начать говорить быстрее чем за 3 секунды.',
  },
  { name: 'Выучена', what: 'Иногда повторяем, чтобы не забылась.' },
] as const;

export function ConstructionCard(props: {
  progress: ConstructionProgress;
  /** Чья очередь перед этой (для замка). */
  prevTitle: string | undefined;
  pack: ConstructionsPack;
  say: Say;
  onStudy: (c: Construction) => void;
  onKnowIt: (c: Construction) => void;
}) {
  const { progress: p, pack } = props;
  const c = p.construction;
  const variant = c.variants[0];
  const forms = useMemo(
    () => (variant ? formsOf(variant, pack, pack.grammar) : []),
    [variant, pack],
  );
  const examples = c.variants.flatMap((v) => v.examples).slice(0, 3);

  return (
    <section class={s['card']} data-testid="construction-card" data-locked={p.locked}>
      <div class={s['head']}>
        <p class={s['kicker']}>
          {FREQUENCY_LABEL[c.frequency]} · {c.cefr}
        </p>
        <h2 class={s['title']}>{c.title}</h2>
        <p class={s['muted']}>{c.meaning}</p>
      </div>

      {p.locked && (
        <p class={s['lock']} data-testid="card-locked">
          Пока закрыта.
          {props.prevTitle ? ` Откроется, когда «${props.prevTitle}» дойдёт до этапа 2.` : ''}{' '}
          Читать можно уже сейчас.
        </p>
      )}

      <div class={s['box']} data-testid="card-forms">
        <p class={s['label']}>Как строится</p>
        {c.formula && <p class={s['formula']}>{c.formula}</p>}
        {forms.length > 0 && (
          <dl class={s['forms']}>
            {forms.map((f) => (
              <div key={f.label}>
                <dt>{f.label}</dt>
                <dd>{f.en}</dd>
              </div>
            ))}
          </dl>
        )}
        <p class={s['muted']}>{c.explanation}</p>
        {c.grammar && <p class={s['small']}>В учебниках: {c.grammar}</p>}
      </div>

      {examples.length > 0 && (
        <div class={s['stack']}>
          <p class={s['label']}>Примеры от носителей</p>
          {examples.map((e) => (
            <div key={e.source.enId} class={s['example']}>
              <button
                type="button"
                class={s['play']}
                aria-label="Послушать"
                onClick={() => props.say(e.en)}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
                </svg>
              </button>
              <div>
                <p class={s['en']}>{e.en}</p>
                <p class={s['muted']}>{e.ru}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      <div class={s['stack']} data-testid="card-stages">
        <p class={s['label']}>Путь по этапам</p>
        {STAGES.map((st, i) => {
          const here = !p.locked && i === p.stage;
          return (
            <div key={st.name} class={`${s['stage']} ${here ? s['here'] : ''}`}>
              <span class={`${s['dot']} ${!p.locked && i <= p.stage ? s['done'] : ''}`}>{i}</span>
              <div>
                <p class={s['stageName']}>
                  {st.name}
                  {here && <span class={s['you']}> · ты здесь</span>}
                </p>
                <p class={s['muted']}>{st.what}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div class={s['actions']}>
        {!p.locked && (
          <button
            type="button"
            class={s['primary']}
            data-testid="study"
            onClick={() => props.onStudy(c)}
          >
            Заниматься · 5 минут
          </button>
        )}
        {p.stage < 3 && (
          <button
            type="button"
            class={s['secondary']}
            data-testid="know-it"
            onClick={() => props.onKnowIt(c)}
          >
            Я это уже знаю — проверка из 5 заданий
          </button>
        )}
      </div>
    </section>
  );
}
