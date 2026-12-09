import { onsetDetector, rms } from '@shared/onset';
import { concat, downsample, toInt16 } from '@shared/pcm';

/**
 * Запись одной фразы с микрофона (ADR-0019): ждёт начала речи, пишет до паузы
 * 0,9 с после неё (или до 8 с) и отдаёт 16-битный PCM 16 кГц. Микрофон открывается
 * один раз и дальше переиспользуется — iPhone не спрашивает разрешение каждый раз.
 */

export interface Utterance {
  pcm: Int16Array;
  rate: number;
  /** Сколько мс от начала ожидания до начала речи. */
  onsetMs: number;
  /** Сколько мс длилась речь (без паузы в конце). */
  speechMs: number;
}

const SILENCE_END_MS = 900;
const PRE_ROLL_MS = 300;

type AudioCtor = typeof AudioContext;

export interface Recorder {
  record(opts?: {
    waitMs?: number;
    maxMs?: number;
    limit?: number | undefined;
  }): Promise<Utterance | null>;
  stop(): void;
  level(): number;
}

export function createRecorder(): Recorder {
  let ctx: AudioContext | null = null;
  let node: ScriptProcessorNode | null = null;
  let onChunk: ((c: Float32Array) => void) | null = null;
  let stopNow: (() => void) | null = null;
  let last = 0;

  async function ensure(): Promise<AudioContext> {
    if (ctx) return ctx;
    const w = globalThis as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) throw new Error('Браузер не даёт звук');
    const c = new Ctor();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
    });
    await c.resume();
    const src = c.createMediaStreamSource(stream);
    node = c.createScriptProcessor(2048, 1, 1);
    node.onaudioprocess = (e) => {
      const chunk = new Float32Array(e.inputBuffer.getChannelData(0));
      last = rms(chunk);
      onChunk?.(chunk);
    };
    src.connect(node);
    node.connect(c.destination);
    ctx = c;
    return c;
  }

  return {
    async record({ waitMs = 8000, maxMs = 8000, limit } = {}) {
      const c = await ensure();
      const rate = c.sampleRate;
      const chunkMs = (2048 / rate) * 1000;
      const chunks: Float32Array[] = [];
      const noise: number[] = [];
      let detect: ReturnType<typeof onsetDetector> | null = null;
      let elapsed = 0;
      let speechAt = -1;
      let quietMs = 0;
      return new Promise<Utterance | null>((resolve) => {
        const finish = (ok: boolean) => {
          onChunk = null;
          stopNow = null;
          if (!ok || speechAt < 0) return resolve(null);
          const from = Math.max(0, Math.floor((speechAt - PRE_ROLL_MS) / chunkMs));
          const pcm = toInt16(downsample(concat(chunks.slice(from)), rate));
          const speechMs = Math.max(0, Math.round(elapsed - speechAt - quietMs));
          resolve({ pcm, rate: 16000, onsetMs: Math.round(speechAt), speechMs });
        };
        stopNow = () => finish(false);
        onChunk = (chunk) => {
          chunks.push(chunk);
          const level = rms(chunk);
          elapsed += chunkMs;
          if (elapsed < 250) return void noise.push(level);
          detect ??= onsetDetector(
            noise.sort((a, b) => a - b)[noise.length >> 1] ?? 0,
            undefined,
            limit,
          );
          if (speechAt < 0) {
            const at = detect.push(level, elapsed);
            if (at !== null) speechAt = at;
            else if (elapsed > waitMs) finish(true);
            return;
          }
          quietMs = level < detect.limit / 1.5 ? quietMs + chunkMs : 0;
          if (quietMs >= SILENCE_END_MS || elapsed - speechAt > maxMs) finish(true);
        };
      });
    },
    stop: () => stopNow?.(),
    level: () => last,
  };
}
