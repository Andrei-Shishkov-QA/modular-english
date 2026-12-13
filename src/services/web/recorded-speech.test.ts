import { describe, expect, it, vi } from 'vitest';
import { audioKey } from '@shared/audio-key';
import { createRecordedSpeech, SilentError } from './recorded-speech';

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

  it('есть запись — играет её; скорость = rate × настройка', async () => {
    const a = audio();
    const s = createRecordedSpeech({
      baseUrl: './',
      makeAudio: a.make,
      loadManifest: async () => [audioKey('We are ready.')],
    });
    expect(await s.ready).toBe(1);
    s.setRate(0.8);
    await s.speak('We are ready.', { lang: 'en-US', rate: 0.5 });
    expect(a.made[0]?.src).toBe(`./audio/en-US-Neural2-F/${audioKey('We are ready.')}.mp3`);
    expect(a.made[0]?.playbackRate).toBeCloseTo(0.4);
    s.setRate(9);
    await s.speak('We are ready.', { lang: 'en-US' });
    expect(a.made[1]?.playbackRate).toBe(1.2);
  });

  it('голоса телефона нет: фразы нет в курсе или не английский — ошибка «missing»', async () => {
    const a = audio();
    const s = createRecordedSpeech({
      baseUrl: './',
      makeAudio: a.make,
      loadManifest: async () => [audioKey('We are ready.')],
    });
    await s.ready;
    await expect(s.speak('My own word.', { lang: 'en-US' })).rejects.toMatchObject({
      reason: 'missing',
    });
    await expect(s.speak('We are ready.', { lang: 'ru-RU' })).rejects.toBeInstanceOf(SilentError);
    expect(a.made).toHaveLength(0);
    expect(await s.voices('en')).toEqual([]);
  });

  it('список не скачался — всё равно пробует запись (она может быть в кэше)', async () => {
    const a = audio();
    const s = createRecordedSpeech({
      baseUrl: './',
      makeAudio: a.make,
      loadManifest: async () => {
        throw new Error('offline');
      },
    });
    expect(await s.ready).toBe(0);
    await s.speak('We are ready.', { lang: 'en-US' });
    expect(a.made).toHaveLength(1);
  });

  it('запись не загрузилась без сети — причина «offline»', async () => {
    const s = createRecordedSpeech({
      baseUrl: './',
      online: () => false,
      makeAudio: () => {
        const x = {
          src: '',
          playbackRate: 1,
          onended: null as (() => void) | null,
          onerror: null as (() => void) | null,
          play: () => {
            queueMicrotask(() => x.onerror?.());
            return Promise.resolve();
          },
          pause: () => {},
        };
        return x;
      },
      loadManifest: async () => [audioKey('Hi.')],
    });
    await s.ready;
    await expect(s.speak('Hi.', { lang: 'en' })).rejects.toMatchObject({ reason: 'offline' });
  });
});
