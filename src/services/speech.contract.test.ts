import { describe, expect, it } from 'vitest';
import type { Speech, Voice } from '@ports/speech';
import { createFakeSpeech } from '@services/fake/speech';
import { createWebSpeech, type SynthLike } from '@services/web/speech';

// Один набор тестов на интерфейс Speech, для каждой реализации (ADR-0005).

const voices: Voice[] = [
  { id: 'us', name: 'Samantha', lang: 'en-US', offline: true, isDefault: true },
  { id: 'gb', name: 'Daniel', lang: 'en-GB', offline: true, isDefault: false },
  { id: 'ru', name: 'Milena', lang: 'ru-RU', offline: true, isDefault: false },
];

function fakeSynth(): SynthLike & { said: SpeechSynthesisUtterance[] } {
  const said: SpeechSynthesisUtterance[] = [];
  const native = voices.map(
    (v) =>
      ({
        voiceURI: v.id,
        name: v.name,
        lang: v.lang.replace('-', '_'), // как на Android: en_US
        localService: v.offline,
        default: v.isDefault,
      }) as SpeechSynthesisVoice,
  );
  return {
    said,
    getVoices: () => native,
    speak(u) {
      said.push(u);
      queueMicrotask(() => u.onend?.call(u, {} as SpeechSynthesisEvent));
    },
    cancel() {},
    addEventListener() {},
    removeEventListener() {},
  };
}

const makeUtterance = (text: string) => ({ text }) as SpeechSynthesisUtterance;

const implementations: [string, () => Speech][] = [
  ['fake', () => createFakeSpeech(voices)],
  ['web', () => createWebSpeech({ synth: fakeSynth(), makeUtterance })],
];

describe.each(implementations)('Speech contract: %s', (_name, make) => {
  it('доступна', () => {
    expect(make().isAvailable()).toBe(true);
  });

  it('фильтрует голоса по языку и понимает en_US', async () => {
    const s = make();
    expect((await s.voices('en')).map((v) => v.id)).toEqual(['us', 'gb']);
    expect((await s.voices('en-GB')).map((v) => v.lang)).toEqual(['en-GB']);
  });

  it('произносит фразу и завершается', async () => {
    await expect(make().speak('I want to go', { lang: 'en-US', rate: 0.8 })).resolves.toBe(
      undefined,
    );
  });
});

describe('web speech: особенности браузера', () => {
  it('без speechSynthesis — недоступна, голосов нет, speak падает с понятной ошибкой', async () => {
    const s = createWebSpeech({ synth: undefined, makeUtterance });
    expect(s.isAvailable()).toBe(false);
    expect(await s.voices('en')).toEqual([]);
    await expect(s.speak('hi', { lang: 'en-US' })).rejects.toThrow('недоступна');
  });

  it('передаёт голос, язык и скорость', async () => {
    const synth = fakeSynth();
    await createWebSpeech({ synth, makeUtterance }).speak('hi', {
      lang: 'en-GB',
      voiceId: 'gb',
      rate: 0.7,
    });
    const u = synth.said[0];
    expect(u?.voice?.name).toBe('Daniel');
    expect(u?.lang).toBe('en-GB');
    expect(u?.rate).toBe(0.7);
  });

  it('ждёт voiceschanged, если голоса ещё не загружены', async () => {
    let ready = false;
    let listener: (() => void) | undefined;
    const base = fakeSynth();
    const synth: SynthLike = {
      ...base,
      getVoices: () => (ready ? base.getVoices() : []),
      addEventListener: (_t, cb) => (listener = cb),
    };
    const pending = createWebSpeech({ synth, makeUtterance }).voices('en');
    ready = true;
    listener?.();
    expect(await pending).toHaveLength(2);
  });

  it('по таймауту возвращает пустой список, если голоса так и не пришли', async () => {
    const synth: SynthLike = { ...fakeSynth(), getVoices: () => [] };
    const s = createWebSpeech({ synth, makeUtterance, voicesTimeoutMs: 5 });
    expect(await s.voices('en')).toEqual([]);
  });

  it('ошибка синтеза — отказ, прерывание — не ошибка', async () => {
    const failWith = (error: string): SynthLike => ({
      ...fakeSynth(),
      speak: (u) =>
        queueMicrotask(() => u.onerror?.call(u, { error } as SpeechSynthesisErrorEvent)),
    });
    const opts = { lang: 'en-US' };
    await expect(
      createWebSpeech({ synth: failWith('synthesis-failed'), makeUtterance }).speak('a', opts),
    ).rejects.toThrow('synthesis-failed');
    await expect(
      createWebSpeech({ synth: failWith('interrupted'), makeUtterance }).speak('a', opts),
    ).resolves.toBe(undefined);
  });
});

describe('web speech: iPhone', () => {
  it('speak() зовёт synth.speak сразу, без ожидания — иначе iOS молчит', () => {
    const synth = fakeSynth();
    void createWebSpeech({ synth, makeUtterance, doc: undefined }).speak('now', {
      lang: 'en-GB',
      voiceId: 'gb',
    });
    expect(synth.said.map((u) => u.text)).toEqual(['now']);
    expect(synth.said[0]?.voice?.name).toBe('Daniel');
  });

  it('cancel() — только если что-то звучит', () => {
    let cancels = 0;
    const synth = { ...fakeSynth(), cancel: () => void cancels++, speaking: false, pending: false };
    const s = createWebSpeech({ synth, makeUtterance, doc: undefined });
    void s.speak('a', { lang: 'en-US' });
    expect(cancels).toBe(0);
    void createWebSpeech({
      synth: { ...synth, speaking: true },
      makeUtterance,
      doc: undefined,
    }).speak('b', { lang: 'en-US' });
    expect(cancels).toBe(1);
  });

  it('первое касание экрана разблокирует озвучку беззвучной фразой, один раз', () => {
    const synth = fakeSynth();
    const listeners = new Map<string, () => void>();
    const doc = {
      addEventListener: (t: string, cb: () => void) => void listeners.set(t, cb),
      removeEventListener: (t: string) => void listeners.delete(t),
    };
    createWebSpeech({ synth, makeUtterance, doc: doc as never });
    listeners.get('touchend')?.();
    expect(synth.said).toHaveLength(1);
    expect(synth.said[0]?.volume).toBe(0);
    expect(listeners.size).toBe(0);
  });
});
