import { describe, expect, it, vi } from 'vitest';
import type { Speech } from '@ports/speech';
import { audioKey } from '@shared/audio-key';
import { createRecordedSpeech } from './recorded-speech';

function base(): Speech & { said: string[] } {
  const said: string[] = [];
  return {
    said,
    isAvailable: () => true,
    voices: async () => [],
    speak: async (t) => void said.push(t),
    cancel: vi.fn(),
  };
}

function audio() {
  const made: { src: string; playbackRate: number; play: () => Promise<void> }[] = [];
  const make = () => {
    const a = {
      src: '',
      playbackRate: 1,
      onended: null as (() => void) | null,
      onerror: null as (() => void) | null,
      play: () => {
        queueMicrotask(() => a.onended?.());
        return Promise.resolve();
      },
      pause: vi.fn(),
    };
    made.push(a);
    return a;
  };
  return { made, make };
}

describe('озвучка записями (ADR-0018)', () => {
  it('ключ записи не зависит от лишних пробелов и различает фразы', () => {
    expect(audioKey(' We are  ready. ')).toBe(audioKey('We are ready.'));
    expect(audioKey('We are ready.')).not.toBe(audioKey('We are not ready.'));
    expect(audioKey('x')).toMatch(/^[0-9a-z]{14}$/);
  });

  it('есть запись — играет её с нужной скоростью; нет — голос телефона', async () => {
    const b = base();
    const a = audio();
    const s = createRecordedSpeech({
      base: b,
      baseUrl: './',
      makeAudio: a.make,
      loadManifest: async () => [audioKey('We are ready.')],
    });
    expect(await s.ready).toBe(1);
    await s.speak('We are ready.', { lang: 'en-US', rate: 0.9 });
    expect(a.made[0]?.src).toBe(`./audio/en-US-Neural2-F/${audioKey('We are ready.')}.mp3`);
    expect(a.made[0]?.playbackRate).toBe(0.9);
    await s.speak('I need my own word.', { lang: 'en-US' });
    await s.speak('We are ready.', { lang: 'ru-RU' });
    expect(b.said).toEqual(['I need my own word.', 'We are ready.']);
    s.cancel();
    expect(b.cancel).toHaveBeenCalled();
  });

  it('список записей не скачался — всё читает голос телефона', async () => {
    const b = base();
    const s = createRecordedSpeech({
      base: b,
      baseUrl: './',
      loadManifest: async () => {
        throw new Error('offline');
      },
    });
    expect(await s.ready).toBe(0);
    await s.speak('We are ready.', { lang: 'en-US' });
    expect(b.said).toEqual(['We are ready.']);
    expect(await s.voices('en')).toEqual([]);
  });

  it('запись не играет — ошибка (ядро переключится на голос телефона)', async () => {
    const b = base();
    const s = createRecordedSpeech({
      base: b,
      baseUrl: './',
      makeAudio: () => ({
        src: '',
        playbackRate: 1,
        onended: null,
        onerror: null,
        play: () => Promise.reject(new Error('NotAllowed')),
        pause: () => {},
      }),
      loadManifest: async () => [audioKey('Hi.')],
    });
    await s.ready;
    await expect(s.speak('Hi.', { lang: 'en' })).rejects.toThrow('NotAllowed');
  });
});
