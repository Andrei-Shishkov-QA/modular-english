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
  /** Порог не выше этого: иначе шумный фон «съедает» тихое начало фразы. */
  maxThreshold: number;
  /** Во сколько раз громче фона должен быть голос. */
  overNoise: number;
  /** Сколько кадров подряд выше порога. */
  frames: number;
}

// v0.1.2: на iPhone фон 0.055 давал порог 0.165 — голос ловился в 4 из 10 попыток.
export const ONSET_DEFAULTS: OnsetOptions = {
  minThreshold: 0.012,
  maxThreshold: 0.06,
  overNoise: 2.5,
  frames: 3,
};

/** Фон — медиана громкости кадров тишины: один щелчок не задирает порог. */
export function noiseFloorOf(levels: readonly number[]): number {
  if (levels.length === 0) return 0;
  const s = [...levels].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] as number;
}

export function threshold(noiseFloor: number, o: OnsetOptions = ONSET_DEFAULTS): number {
  return Math.min(o.maxThreshold, Math.max(o.minThreshold, noiseFloor * o.overNoise));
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
