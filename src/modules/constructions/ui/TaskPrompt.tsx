import { useState } from 'preact/hooks';
import type { Modifier } from '../content-schema.ts';
import type { Grammar } from '../engine/assemble.ts';
import type { Planned } from '../engine/lesson.ts';
import { baseSentence } from '../engine/mechanics.ts';
import s from './task.module.css';
import { stageText } from './stage-texts.ts';
import { StageSheet } from './StageSheet.tsx';

/**
 * Верх задания (макет v0.2): плашка «конструкция · этап» с ⓘ (шторка «что делать»),
 * что сказать — крупно, метки изменений («вчера», «не», «вопрос»), подсказка-формула:
 * на этапах 1–2 открыта, дальше свёрнута.
 */

const LABEL = {
  tiles: 'Собери фразу из слов',
  slot: 'Скажи по-английски',
  mutation: 'Переделай фразу',
  prompt: 'Скажи по-английски',
} as const;

export const MOD_LABEL: Record<Modifier, string> = { neg: 'не', q: 'вопрос', past: 'вчера' };

export function TaskPrompt(props: { planned: Planned; grammar: Grammar; ru: string }) {
  const { planned: p } = props;
  const stage = p.stage.stage;
  const [sheet, setSheet] = useState(false);
  const [hint, setHint] = useState(stage <= 2);
  const c = p.construction;
  const mutation = p.mechanic === 'mutation';
  const big = mutation ? baseSentence(p.variant, p.task.fillers, props.grammar) : props.ru;

  return (
    <div class={s['top']}>
      <button
        type="button"
        class={s['chip']}
        data-testid="stage-chip"
        onClick={() => setSheet(true)}
      >
        <span>
          {c.title} ·{' '}
          <b>
            этап {stage}: {stageText(stage).name.toLowerCase()}
          </b>
        </span>
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          role="img"
          aria-label="Что делать на этом этапе"
        >
          <g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v6M12 7.5v.5" />
          </g>
        </svg>
      </button>

      <p class={s['label']}>
        {LABEL[p.mechanic]}
        {p.retry ? ' · ещё раз' : ''}
      </p>
      <p class={s['say']} data-testid="prompt">
        {big}
      </p>
      <div class={s['tags']} data-testid="mods">
        {p.task.modifiers.map((m) => (
          <span key={m} class={`${s['tag']} ${p.stage.step === m ? s['fresh'] : ''}`}>
            {mutation ? 'сделай: ' : p.stage.step === m ? 'новое: ' : ''}
            {MOD_LABEL[m]}
          </span>
        ))}
        {p.newWords.length > 0 && <span class={s['tag']}>новое слово</span>}
      </div>

      {c.formula && p.mechanic !== 'tiles' && (
        <div class={s['hint']} data-testid="hint">
          <button
            type="button"
            class={s['hintToggle']}
            aria-expanded={hint}
            data-testid="hint-toggle"
            onClick={() => setHint(!hint)}
          >
            Подсказка <span aria-hidden="true">{hint ? '▴' : '▾'}</span>
          </button>
          {hint && (
            <>
              <p class={s['formula']}>{c.formula}</p>
              <p class={s['muted']}>{c.explanation}</p>
            </>
          )}
        </div>
      )}

      {sheet && <StageSheet planned={p} onClose={() => setSheet(false)} />}
    </div>
  );
}
