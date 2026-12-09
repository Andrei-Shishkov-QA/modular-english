import { describe, expect, it } from 'vitest';
import { createWhisperAsr, progressTracker, toFloat } from './asr-whisper';

const utt = { pcm: new Int16Array([16384, -32768]), rate: 16000, onsetMs: 300, speechMs: 1200 };
const recorder = (u: typeof utt | null) => ({
  record: async () => u,
  stop: () => {},
  level: () => 0.2,
});

describe('распознавание Whisper', () => {
  it('16 бит → -1…1; прогресс по всем файлам модели', () => {
    expect(Array.from(toFloat(utt.pcm))).toEqual([0.5, -1]);
    const seen: number[] = [];
    const track = progressTracker((p) => seen.push(p));
    track({ status: 'initiate', file: 'a' });
    track({ status: 'progress', file: 'a', loaded: 50, total: 100 });
    track({ status: 'progress', file: 'b', loaded: 0, total: 100 });
    expect(seen).toEqual([0.5, 0.25]);
  });

  it('модель грузится один раз; текст и время; тишина — null; ошибка загрузки — повтор', async () => {
    let loads = 0;
    const models: string[] = [];
    let fail = true;
    const tf = {
      pipeline: async (
        _t: string,
        model: string,
        o: { progress_callback?: (p: object) => void },
      ) => {
        loads++;
        if (fail) {
          fail = false;
          throw new Error('offline');
        }
        o.progress_callback?.({ status: 'progress', file: 'm', loaded: 1, total: 1 });
        models.push(model);
        return async () => ({ text: ' We are ready. ' });
      },
    };
    const w = createWhisperAsr({ size: 'base', recorder: recorder(utt), load: async () => tf });
    await expect(w.prepare?.(() => {})).rejects.toThrow('offline');
    const p: number[] = [];
    await w.prepare?.((x) => p.push(x));
    expect(p).toEqual([1]);
    expect(await w.listen({ lang: 'en-US' })).toMatchObject({
      text: 'We are ready.',
      timing: { onsetMs: 300, speechMs: 1200 },
    });
    expect(loads).toBe(2);
    expect(models[0]).toBe('onnx-community/whisper-base.en');
    expect(w.engine).toBe('Whisper base');
    expect(w.level?.()).toBe(0.2);
    w.cancel();
    const gpuless = createWhisperAsr({
      size: 'base',
      gpu: true,
      recorder: recorder(utt),
      load: async () => tf,
    });
    expect(gpuless.engine).toBe('Whisper base (GPU)');
    await expect(gpuless.prepare?.(() => {})).rejects.toThrow('нет WebGPU');
    const silent = createWhisperAsr({
      size: 'tiny',
      recorder: recorder(null),
      load: async () => tf,
    });
    expect(await silent.listen({ lang: 'en-US' })).toBeNull();
  });
});
