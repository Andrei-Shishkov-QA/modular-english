import { latestResults, stepSummary } from '../engine/understand.ts';
import type { AttemptLike } from '../engine/stages.ts';
import type { UnderstandFile, UStepId } from '../understand-schema.ts';
import s from './understand.module.css';

/**
 * Блок «Понять» в карточке конструкции (ADR-0024): справка (свёрнута, тезисы)
 * и шаги: Выбери шаблон → Устройство → Вопросник. Порядок подсказан номерами, не замками.
 */
export function UnderstandBlock(props: {
  file: UnderstandFile;
  history: readonly AttemptLike[];
  onStep: (step: UStepId) => void;
}) {
  const latest = latestResults(props.file, props.history);
  return (
    <div class={s['block']} data-testid="understand-block">
      <p class={s['label']}>Понять</p>
      <details class={s['more']} data-testid="u-info">
        <summary>Справка</summary>
        <ul>
          {props.file.info.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </details>
      {props.file.steps.map((step, i) => {
        const sum = stepSummary(step, latest);
        return (
          <button
            key={step.id}
            type="button"
            class={s['step']}
            data-testid={`u-step-${step.id}`}
            onClick={() => props.onStep(step.id)}
          >
            <span class={s['num']}>{i + 1}</span>
            <span class={s['stepTitle']}>{step.title}</span>
            <span class={s['muted']}>
              {sum.done === 0 ? `${sum.total} заданий` : `верно ${sum.ok} из ${sum.total}`}
            </span>
          </button>
        );
      })}
    </div>
  );
}
