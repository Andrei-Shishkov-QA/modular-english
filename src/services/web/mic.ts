import type { Mic, MicOpenResult, MicSession } from '@ports/mic';
import { onsetDetector, rms } from '@shared/onset';

/**
 * Микрофон в браузере (C-91): getUserMedia + анализатор громкости Web Audio.
 * Звук никуда не записывается и не отправляется — только громкость кадров.
 */

const NOISE_MS = 400;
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
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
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

      let floor = 0;
      for (let t = 0; t < NOISE_MS; t += FRAME_MS) {
        await wait(FRAME_MS);
        floor = Math.max(floor, read());
      }

      let cancelled = false;
      const session: MicSession = {
        level: read,
        noiseFloor: () => floor,
        async waitForSpeech(opts = {}) {
          cancelled = false;
          const start = performance.now();
          const timeout = opts.timeoutMs ?? 10_000;
          const detect = onsetDetector(floor);
          while (!cancelled && performance.now() - start < timeout) {
            const at = detect.push(read(), performance.now());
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
