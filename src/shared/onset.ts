/**
 * Детектор начала речи (C-91): чистые функции над кадрами громкости.
 * Речь началась, когда громкость держится выше порога несколько кадров подряд —
 * так одиночный щелчок или стук не считается ответом.
 */

/** Громкость кадра (RMS) из сэмплов -1…1. */
export function rms(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] ?? 0;
    sum += v * v;
  }
  return Math.sqrt(sum / samples.length);
}

export interface OnsetOptions {
  /** Минимальный порог громкости, даже в полной тишине. */
  minThreshold: number;
  /** Во сколько раз громче фона должен быть голос. */
  overNoise: number;
  /** Сколько кадров подряд выше порога. */
  frames: number;
}

export const ONSET_DEFAULTS: OnsetOptions = { minThreshold: 0.02, overNoise: 3, frames: 3 };

export function threshold(noiseFloor: number, o: OnsetOptions = ONSET_DEFAULTS): number {
  return Math.max(o.minThreshold, noiseFloor * o.overNoise);
}

/**
 * Следит за кадрами. `push(level, atMs)` возвращает время начала речи (время первого кадра
 * из серии), когда серия набралась, иначе `null`.
 */
export function onsetDetector(noiseFloor: number, o: OnsetOptions = ONSET_DEFAULTS) {
  const limit = threshold(noiseFloor, o);
  let run = 0;
  let firstAt = 0;
  return {
    limit,
    push(level: number, atMs: number): number | null {
      if (level < limit) {
        run = 0;
        return null;
      }
      if (run === 0) firstAt = atMs;
      run++;
      return run >= o.frames ? firstAt : null;
    },
  };
}
