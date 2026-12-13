import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { App } from '../boot';
import { SPEED, SPEED_KEY } from '../speed';
import s from './Settings.module.css';

/** Фраза для пробы — из карточек, у неё точно есть запись Google. */
const SAMPLE = "I'm ready.";

/**
 * Скорость речи (ADR-0025): настройка устройства, один ползунок вместо кнопки «медленно».
 * Действует на все фразы приложения; долгое нажатие на ▶ замедляет ещё сильнее.
 */
export function SpeedSetting({ app }: { app: App }) {
  const rate = useSignal<number>(SPEED.default);
  const speech = app.platform.speech;

  useEffect(() => {
    void app.core.deviceSettings.get<number>(SPEED_KEY).then((r) => {
      if (typeof r === 'number') rate.value = r;
    });
  }, []);

  const change = (r: number) => {
    rate.value = r;
    speech?.setRate?.(r);
    void app.core.deviceSettings.set(SPEED_KEY, r);
  };

  return (
    <div class={s['speed']} data-testid="speed">
      <label for="speed-range">
        Скорость речи · <b data-testid="speed-value">{Math.round(rate.value * 100)}%</b>
      </label>
      <input
        id="speed-range"
        type="range"
        min={SPEED.min}
        max={SPEED.max}
        step={SPEED.step}
        value={rate.value}
        onInput={(e) => change(Number((e.target as HTMLInputElement).value))}
      />
      <button
        type="button"
        class={s['try']}
        data-testid="speed-try"
        onClick={() => void speech?.speak(SAMPLE, { lang: 'en-US' }).catch(() => {})}
      >
        ▶ Послушать
      </button>
    </div>
  );
}
