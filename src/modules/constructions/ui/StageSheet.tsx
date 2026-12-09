import type { Planned } from '../engine/lesson.ts';
import { nextStageLine, stageText } from './stage-texts.ts';
import s from './task.module.css';

/** Шторка по ⓘ в задании и экран «Новый этап» (макет v0.2): что тренируем и что делать. */
export function StageBody(props: { stage: number }) {
  const t = stageText(props.stage);
  const next = nextStageLine(props.stage);
  return (
    <>
      <div class={s['block']}>
        <p class={s['caps']}>Что тренируем</p>
        <p>{t.train}</p>
      </div>
      <div class={s['block']}>
        <p class={s['caps']}>Что ты делаешь</p>
        <ol class={s['steps']}>
          {t.steps.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
      </div>
      {next && <p class={s['muted']}>{next}</p>}
    </>
  );
}

export function StageSheet(props: { planned: Planned; onClose: () => void }) {
  const stage = props.planned.stage.stage;
  return (
    <div class={s['backdrop']} onClick={props.onClose}>
      <div
        class={s['sheet']}
        role="dialog"
        aria-modal="true"
        aria-label="Что делать на этом этапе"
        data-testid="stage-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <p class={s['caps']}>
          {props.planned.construction.title} · этап {stage} из 4
        </p>
        <h2 class={s['h']}>{stageText(stage).name}</h2>
        <StageBody stage={stage} />
        <button
          type="button"
          class={s['primary']}
          data-testid="sheet-close"
          onClick={props.onClose}
        >
          Понятно
        </button>
      </div>
    </div>
  );
}

/** Один раз при входе на новый этап (запоминается в настройках пользователя). */
export function StageIntro(props: { planned: Planned; onNext: () => void }) {
  const stage = props.planned.stage.stage;
  return (
    <section class={s['intro']} data-testid="stage-intro">
      <p class={s['caps']}>{props.planned.construction.title} · новый этап</p>
      <h2 class={s['h']}>
        Этап {stage}: {stageText(stage).name.toLowerCase()}
      </h2>
      <StageBody stage={stage} />
      <button type="button" class={s['primary']} data-testid="stage-go" onClick={props.onNext}>
        Поехали
      </button>
    </section>
  );
}
