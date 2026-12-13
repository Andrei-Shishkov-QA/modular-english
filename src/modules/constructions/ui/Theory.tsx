import { useMemo } from 'preact/hooks';
import type { Construction } from '../content-schema.ts';
import { formsOf } from '../engine/forms.ts';
import type { ConstructionsPack } from '../engine/pack.ts';
import type { AttemptLike } from '../engine/stages.ts';
import { latestResults, stepSummary } from '../engine/understand.ts';
import type { UnderstandFile, UStepId } from '../understand-schema.ts';
import type { Say } from './speak.ts';
import s from './v3.ts';

/**
 * «Теория · можно пропустить» (ADR-0025): одна свёрнутая строка. Внутри — «Как строится»
 * (формула, формы, объяснение, примеры носителей, справка), «Что можно сказать»
 * (плашки 2×N) и «Тесты по теории» (шаги «Понять», ADR-0024) — если они есть.
 */
export function Theory(props: {
  construction: Construction;
  pack: ConstructionsPack;
  say: Say;
  understand?: UnderstandFile | undefined;
  history: readonly AttemptLike[];
  onStep: (step: UStepId) => void;
}) {
  const c = props.construction;
  const variant = c.variants[0];
  const forms = useMemo(
    () => (variant ? formsOf(variant, props.pack, props.pack.grammar) : []),
    [variant, props.pack],
  );
  const examples = c.variants.flatMap((v) => v.examples).slice(0, 3);
  const latest = props.understand ? latestResults(props.understand, props.history) : null;

  return (
    <div class={s['box']}>
      <details class={s['acc']} data-testid="theory">
        <summary>
          <span>
            Теория <span class={s['muted']}>· можно пропустить</span>
          </span>
        </summary>
        <div class={s['inner']}>
          <details class={s['acc']} open>
            <summary>Как строится</summary>
            <div class={s['body']} data-testid="card-forms">
              {c.formula && <p class={s['formula']}>{c.formula}</p>}
              {forms.length > 0 && (
                <p class={s['muted']}>{forms.map((f) => `${f.label}: ${f.en}`).join(' · ')}</p>
              )}
              <p class={s['muted']}>{c.explanation}</p>
              {examples.length > 0 && <p class={s['muted']}>Примеры носителей</p>}
              {examples.map((e) => (
                <div key={e.source.enId} class={s['ex']}>
                  <button
                    type="button"
                    class={s['play']}
                    aria-label="Послушать"
                    onClick={() => props.say(e.en)}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
                    </svg>
                  </button>
                  <span>
                    {e.en} <span class={s['muted']}>· {e.ru}</span>
                  </span>
                </div>
              ))}
              {props.understand && (
                <ul class={s['muted']} data-testid="u-info">
                  {props.understand.info.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              )}
            </div>
          </details>
          {c.uses && (
            <details class={s['acc']}>
              <summary>Что можно сказать</summary>
              <div class={`${s['grid2']} ${s['body']}`} data-testid="card-uses">
                {c.uses.map((u) => (
                  <div key={u.en} class={s['use']}>
                    <span class={s['useLabel']}>{u.label}</span>
                    <span>{u.en}</span>
                  </div>
                ))}
              </div>
            </details>
          )}
          {props.understand && latest && (
            <details class={s['acc']} data-testid="understand-block">
              <summary>Тесты по теории</summary>
              <div class={s['body']}>
                {props.understand.steps.map((step, i) => {
                  const sum = stepSummary(step, latest);
                  return (
                    <button
                      key={step.id}
                      type="button"
                      class={s['step']}
                      data-testid={`u-step-${step.id}`}
                      onClick={() => props.onStep(step.id)}
                    >
                      <span>
                        {i + 1}. {step.title}
                      </span>
                      <span class={s['muted']}>
                        {sum.done === 0
                          ? `${sum.total} заданий`
                          : `верно ${sum.ok} из ${sum.total}`}{' '}
                        ›
                      </span>
                    </button>
                  );
                })}
              </div>
            </details>
          )}
        </div>
      </details>
    </div>
  );
}
