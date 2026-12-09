import { describe, expect, it } from 'vitest';
import { base64, concat, downsample, toInt16 } from '@shared/pcm';
import { createGoogleAsr, parseReply, requestBody } from './asr-google';

const utt = { pcm: new Int16Array([1, -1, 300]), rate: 16000, onsetMs: 420, speechMs: 1500 };
const recorder = (u: typeof utt | null) => ({
  record: async () => u,
  stop: () => {},
  level: () => 0.1,
});

describe('звук для распознавания', () => {
  it('48 кГц → 16 кГц усреднением; в 16 бит с ограничением', () => {
    expect(Array.from(downsample(new Float32Array([0, 0.3, 0.6, 1, 1, 1]), 48000))).toEqual([
      expect.closeTo(0.3),
      1,
    ]);
    const same = new Float32Array([0.5]);
    expect(downsample(same, 16000)).toBe(same);
    expect(Array.from(toInt16(new Float32Array([0, 1, -1, 2])))).toEqual([0, 32767, -32768, 32767]);
    expect(Array.from(concat([new Float32Array([1]), new Float32Array([2, 3])]))).toEqual([
      1, 2, 3,
    ]);
    expect(base64(new Uint8Array([104, 105]))).toBe('aGk=');
  });
});

describe('распознавание Google', () => {
  it('ответ Google → варианты; пусто → null', () => {
    expect(
      parseReply({
        results: [
          { alternatives: [{ transcript: ' we are ready ' }, { transcript: 'we were ready' }] },
        ],
      }),
    ).toEqual({ text: 'we are ready', alternatives: ['we are ready', 'we were ready'] });
    expect(parseReply({})).toBeNull();
    expect(parseReply(null)).toBeNull();
  });

  it('запрос: 16-битный звук, язык, 5 вариантов', () => {
    const b = requestBody(utt, 'en-US');
    expect(b.config).toMatchObject({
      encoding: 'LINEAR16',
      sampleRateHertz: 16000,
      languageCode: 'en-US',
      maxAlternatives: 5,
    });
    expect(b.audio.content).toBe(base64(new Uint8Array(utt.pcm.buffer)));
    expect(b.config).not.toHaveProperty('speechContexts');
    expect(requestBody(utt, 'en-US', ['We are ready.']).config.speechContexts).toEqual([
      { phrases: ['We are ready.'], boost: 15 },
    ]);
  });

  it('без ключа — понятная ошибка; тишина — null без запроса', async () => {
    let calls = 0;
    const post = async () => (calls++, { ok: true, status: 200, json: {} });
    await expect(
      createGoogleAsr({ getKey: async () => ' ', recorder: recorder(utt), post }).listen({
        lang: 'en-US',
      }),
    ).rejects.toThrow('Нет ключа');
    const silent = createGoogleAsr({ getKey: async () => 'k', recorder: recorder(null), post });
    expect(await silent.listen({ lang: 'en-US' })).toBeNull();
    expect(calls).toBe(0);
    silent.cancel();
  });

  it('ключ в адресе, ответ — варианты; 403 — подсказка, что включить', async () => {
    let url = '';
    const ok = createGoogleAsr({
      getKey: async () => 'K 1',
      recorder: recorder(utt),
      post: async (u) => {
        url = u;
        return {
          ok: true,
          status: 200,
          json: { results: [{ alternatives: [{ transcript: 'hi' }] }] },
        };
      },
    });
    expect(await ok.listen({ lang: 'en-US' })).toMatchObject({
      text: 'hi',
      alternatives: ['hi'],
      timing: { onsetMs: 420, speechMs: 1500 },
    });
    expect(url.endsWith('key=K%201')).toBe(true);
    expect(ok.lastOnsetMs()).toBe(420);
    expect(ok.level?.()).toBe(0.1);
    const denied = createGoogleAsr({
      getKey: async () => 'k',
      recorder: recorder(utt),
      post: async () => ({ ok: false, status: 403, json: { error: { message: 'blocked' } } }),
    });
    await expect(denied.listen({ lang: 'en-US' })).rejects.toThrow('включите Speech-to-Text');
    const other = createGoogleAsr({
      getKey: async () => 'k',
      recorder: recorder(utt),
      post: async () => ({ ok: false, status: 500, json: null }),
    });
    await expect(other.listen({ lang: 'en-US' })).rejects.toThrow('Google ответил 500');
  });
});
