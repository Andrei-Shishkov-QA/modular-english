import { useState } from 'preact/hooks';
import { LEVELS, type Level } from '../engine/status.ts';
import s from './v3.ts';

/** «Учу A1 ▾»: тап — всплывающий выбор уровня; меняется сразу везде (ADR-0025). */
export function LevelChip(props: { level: Level; onChange: (l: Level) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div class={s['chip']}>
      <button
        type="button"
        class={s['chipBtn']}
        data-testid="level-chip"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Учу <b>{props.level}</b> ▾
      </button>
      {open && (
        <div class={s['pop']} role="dialog" aria-label="Уровень, который учу">
          <span class={s['muted']}>Учу уровень · меняется везде</span>
          <div class={s['grid5']}>
            {LEVELS.map((l) => (
              <button
                key={l}
                type="button"
                class={`${s['pill']} ${l === props.level ? s['on'] : ''}`}
                data-testid={`level-${l}`}
                onClick={() => {
                  setOpen(false);
                  props.onChange(l);
                }}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
