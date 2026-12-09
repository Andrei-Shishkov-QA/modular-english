import type { Asr } from '@ports/asr';
import type { Recorder } from './utterance';

/**
 * Распознавание Whisper прямо в телефоне (ADR-0019): без интернета после первой загрузки.
 * Проба: библиотека transformers.js берётся с CDN по требованию (в сборку не входит),
 * модель (onnx-community/whisper-*.en) скачивается с Hugging Face один раз и кэшируется.
 */

const CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';

type Pipe = (audio: Float32Array) => Promise<{ text?: string } | { text?: string }[]>;
interface ProgressInfo {
  status?: string;
  file?: string;
  loaded?: number;
  total?: number;
}
interface Transformers {
  pipeline(
    task: string,
    model: string,
    opts: Record<string, unknown> & { progress_callback?: (p: ProgressInfo) => void },
  ): Promise<Pipe>;
}

export function toFloat(pcm: Int16Array): Float32Array {
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = (pcm[i] ?? 0) / 32768;
  return out;
}

/** Общий прогресс по всем файлам модели, 0…1. */
export function progressTracker(report: (p: number) => void) {
  const files = new Map<string, { loaded: number; total: number }>();
  return (p: ProgressInfo) => {
    if (p.status !== 'progress' || !p.file || !p.total) return;
    files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
    let loaded = 0;
    let total = 0;
    for (const f of files.values()) {
      loaded += f.loaded;
      total += f.total;
    }
    report(total ? loaded / total : 0);
  };
}

export function createWhisperAsr(opts: {
  size: 'tiny' | 'base' | 'small';
  /** v0.1.7: на видеочипе в fp32 Safari на iPhone падал от нехватки памяти — по умолчанию процессор. */
  gpu?: boolean;
  recorder: Recorder;
  load?: () => Promise<Transformers>;
  hasGpu?: () => boolean;
}): Asr {
  const load =
    opts.load ?? (() => import(/* @vite-ignore */ CDN) as unknown as Promise<Transformers>);
  let pipe: Promise<Pipe> | null = null;
  const prepare = (progress: (p: number) => void = () => {}) => {
    pipe ??= load()
      .then((tf) => {
        const hasGpu =
          opts.hasGpu ?? (() => !!(globalThis as { navigator?: { gpu?: unknown } }).navigator?.gpu);
        const gpu = !!opts.gpu && hasGpu();
        if (opts.gpu && !gpu) throw new Error('Видеочип недоступен в этом браузере (нет WebGPU)');
        return tf.pipeline(
          'automatic-speech-recognition',
          `onnx-community/whisper-${opts.size}.en`,
          {
            device: gpu ? 'webgpu' : 'wasm',
            // Облегчённые веса: q8 на процессоре; на видеочипе — fp16 кодировщик и q4 декодер.
            dtype: gpu ? { encoder_model: 'fp16', decoder_model_merged: 'q4' } : 'q8',
            progress_callback: progressTracker(progress),
          },
        );
      })
      .catch((e: unknown) => {
        pipe = null;
        throw e;
      });
    return pipe;
  };
  return {
    engine: `Whisper ${opts.size}${opts.gpu ? ' (GPU)' : ''}`,
    isAvailable: () => true,
    async prepare(progress) {
      await prepare(progress);
    },
    async listen({ timeoutMs, limit }) {
      const run = await prepare();
      const u = await opts.recorder.record({ waitMs: timeoutMs ?? 8000, limit });
      if (!u) return null;
      const t0 = performance.now();
      const out = await run(toFloat(u.pcm));
      const recognizeMs = Math.round(performance.now() - t0);
      const text = (Array.isArray(out) ? out[0]?.text : out.text)?.trim() ?? '';
      if (!text) return null;
      return {
        text,
        alternatives: [text],
        timing: { onsetMs: u.onsetMs, speechMs: u.speechMs, recognizeMs },
      };
    },
    cancel: () => opts.recorder.stop(),
    level: () => opts.recorder.level(),
  };
}
