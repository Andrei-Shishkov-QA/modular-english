import type { Mic, MicOpenResult, MicSession } from '@ports/mic';
import { noiseFloorOf, onsetDetector, rms, threshold } from '@shared/onset';

/**
 * Микрофон в браузере (C-91): getUserMedia + анализатор громкости Web Audio.
 * Звук никуда не записывается и не отправляется — только громкость кадров.
 */

const NOISE_MS = 400;
/** Перед каждой фразой — короткий замер фона: человек в это время читает подсказку. */
const REFLOOR_MS = 240;
const FRAME_MS = 20;

type AudioCtor = typeof AudioContext;

function audioCtor(): AudioCtor | undefined {
  const w = globalThis as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return w.AudioContext ?? w.webkitAudioContext;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createWebMic(): Mic {
  const media = globalThis.navigator?.mediaDevices;
  const Ctor = audioCtor();
  return {
    isAvailable: () => !!media?.getUserMedia && !!Ctor,

    async open(): Promise<MicOpenResult> {
      if (!media?.getUserMedia || !Ctor) {
        return { ok: false, reason: 'unsupported', message: 'Браузер не даёт микрофон' };
      }
      // Звук на iPhone включается только из нажатия — создаём до первого ожидания.
      const ctx = new Ctor();
      let stream: MediaStream;
      try {
        stream = await media.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
        });
      } catch (e) {
        void ctx.close();
        const name = (e as DOMException).name;
        const denied = name === 'NotAllowedError' || name === 'SecurityError';
        return { ok: false, reason: denied ? 'denied' : 'error', message: String(e) };
      }
      await ctx.resume();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      const read = () => {
        analyser.getFloatTimeDomainData(buf);
        return rms(buf);
      };

      const measure = async (ms: number) => {
        const levels: number[] = [];
        for (let t = 0; t < ms; t += FRAME_MS) {
          await wait(FRAME_MS);
          levels.push(read());
        }
        return noiseFloorOf(levels);
      };
      let floor = await measure(NOISE_MS);
      let last = { peak: 0, limit: 0 };

      let cancelled = false;
      const session: MicSession = {
        level: read,
        noiseFloor: () => floor,
        lastAttempt: () => last,
        autoLimit: () => threshold(floor),
        async waitForSpeech(opts = {}) {
          cancelled = false;
          const start = performance.now();
          const timeout = opts.timeoutMs ?? 10_000;
          floor = await measure(REFLOOR_MS);
          const detect = onsetDetector(floor, undefined, opts.limit);
          last = { peak: 0, limit: detect.limit };
          while (!cancelled && performance.now() - start < timeout) {
            const level = read();
            last.peak = Math.max(last.peak, level);
            const at = detect.push(level, performance.now());
            if (at !== null) return Math.round(at - start);
            await wait(FRAME_MS);
          }
          return null;
        },
        cancel: () => void (cancelled = true),
        close() {
          cancelled = true;
          stream.getTracks().forEach((t) => t.stop());
          void ctx.close();
        },
      };
      return { ok: true, session };
    },
  };
}
