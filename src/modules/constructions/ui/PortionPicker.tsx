import { useState } from 'preact/hooks';
import { clampPortion, PORTION_MAX, PORTION_MIN, PORTIONS } from '../prefs.ts';
import s from './v3.ts';

/** Порция (ADR-0025): 10 / 15 / 20 одним тапом или своё число. */
export function PortionPicker(props: { value: number; onChange: (n: number) => void }) {
  const preset = (PORTIONS as readonly number[]).includes(props.value);
  const [custom, setCustom] = useState(!preset);
  return (
    <div data-testid="portion-picker">
      <div class={s['grid4']}>
        {PORTIONS.map((n) => (
          <button
            key={n}
            type="button"
            class={`${s['pill']} ${!custom && props.value === n ? s['on'] : ''}`}
            data-testid={`portion-${n}`}
            onClick={() => {
              setCustom(false);
              props.onChange(n);
            }}
          >
            {n}
          </button>
        ))}
        <button
          type="button"
          class={`${s['pill']} ${custom ? s['on'] : ''}`}
          data-testid="portion-custom"
          onClick={() => setCustom(true)}
        >
          Своё
        </button>
      </div>
      {custom && (
        <input
          class={s['input']}
          type="number"
          inputMode="numeric"
          min={PORTION_MIN}
          max={PORTION_MAX}
          value={props.value}
          aria-label="Своё число карточек"
          data-testid="portion-input"
          onChange={(e) => {
            const v = Number((e.target as HTMLInputElement).value);
            if (Number.isFinite(v) && v > 0) props.onChange(clampPortion(v));
          }}
        />
      )}
    </div>
  );
}
