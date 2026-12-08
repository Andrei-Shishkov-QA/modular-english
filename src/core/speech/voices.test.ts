import { describe, expect, it } from 'vitest';
import type { SpeakOptions, Speech, Voice } from '@ports/speech';
import { createFakeSpeech } from '@services/fake/speech';
import {
  clampRate,
  goodVoices,
  isToyVoice,
  NoVoiceError,
  pickOfflineVoice,
  pickVoice,
  usableVoices,
  voicedSpeech,
} from './voices';

const v = (id: string, name: string, lang = 'en-US', offline = true): Voice => ({
  id,
  name,
  lang,
  offline,
  isDefault: true,
});

/** iPhone, Safari, iOS 18.7 (спайк TTS): имена по-русски, «по умолчанию» у всех. */
const IPHONE: Voice[] = [
  v('com.apple.speech.synthesis.voice.Albert', 'Альберт'),
  v('com.apple.speech.synthesis.voice.Bubbles', 'Пузырьки'),
  v('com.apple.eloquence.en-US.Flo', 'Flo'),
  v('com.apple.speech.synthesis.voice.Fred', 'Fred'),
  v('com.apple.voice.compact.en-US.Samantha', 'Samantha'),
  v('com.apple.voice.compact.en-GB.Daniel', 'Daniel', 'en-GB'),
  v('com.apple.voice.compact.en-GB.Daniel', 'Daniel', 'en-GB'),
  v('com.apple.voice.compact.ru-RU.Milena', 'Milena', 'ru-RU'),
];

/** Ноутбук, Edge: только «Online (Natural)», им нужен интернет. */
const EDGE: Voice[] = [
  v(
    'Microsoft Steffan Online (Natural) - English (United States)',
    'Microsoft Steffan Online (Natural) - English (United States)',
    'en-US',
    false,
  ),
  v(
    'Microsoft Aria Online (Natural) - English (United States)',
    'Microsoft Aria Online (Natural) - English (United States)',
    'en-US',
    false,
  ),
];

describe('выбор голоса (ADR-0009)', () => {
  it('игрушечные голоса Apple отсеиваются по идентификатору, а не по имени', () => {
    expect(IPHONE.filter(isToyVoice).map((x) => x.name)).toEqual([
      'Альберт',
      'Пузырьки',
      'Flo',
      'Fred',
    ]);
  });

  it('iPhone: только Samantha и Daniel, без дублей и не английских', () => {
    expect(usableVoices(IPHONE).map((x) => x.name)).toEqual(['Samantha', 'Daniel']);
    expect(pickVoice(IPHONE)?.name).toBe('Samantha');
  });

  it('выбор пользователя — первым, если голос есть на устройстве', () => {
    expect(pickVoice(IPHONE, 'com.apple.voice.compact.en-GB.Daniel')?.name).toBe('Daniel');
    expect(pickVoice(IPHONE, 'нет-такого')?.name).toBe('Samantha');
  });

  it('порядок хороших: Online (Natural) → Daniel/Samantha → David/Zira/Mark → Google; прочие — после', () => {
    const mixed = [
      v('g', 'Google US English', 'en-US', false),
      v('other', 'Some Voice'),
      v('z', 'Microsoft Zira - English'),
      v('d', 'Daniel', 'en-GB'),
      ...EDGE,
    ];
    expect(usableVoices(mixed).map((x) => x.id)).toEqual([
      EDGE[0]?.id,
      EDGE[1]?.id,
      'd',
      'z',
      'g',
      'other',
    ]);
    expect(goodVoices(mixed).map((x) => x.id)).not.toContain('other');
  });

  it('улучшенные голоса Apple видны и идут первыми; дубли по имени убраны', () => {
    const list = [
      v('com.apple.voice.compact.en-GB.Daniel', 'Daniel', 'en-GB'),
      v('com.apple.voice.compact.en-US.Samantha', 'Samantha'),
      v('com.apple.voice.compact.en-GB.Daniel.2', 'Daniel', 'en-GB'),
      v('com.apple.voice.enhanced.en-US.Evan', 'Evan (Enhanced)'),
      v('com.apple.voice.premium.en-US.Zoe', 'Zoe'),
    ];
    expect(goodVoices(list).map((x) => x.name)).toEqual([
      'Evan (Enhanced)',
      'Zoe',
      'Daniel',
      'Samantha',
    ]);
    expect(pickVoice(list)?.name).toBe('Evan (Enhanced)');
  });

  it('офлайн-голос для отката; на Edge его нет', () => {
    expect(pickOfflineVoice(IPHONE)?.name).toBe('Samantha');
    expect(pickOfflineVoice(EDGE)).toBeNull();
    expect(pickVoice([])).toBeNull();
  });

  it('скорость только 0.8–1.2', () => {
    expect([clampRate(0.5), clampRate(), clampRate(1.1), clampRate(2)]).toEqual([0.8, 1, 1.1, 1.2]);
  });
});

/** Озвучка, которая падает на голосах, требующих сеть (как без интернета). */
function offlineSpeech(voices: Voice[]): Speech & { spoken: SpeakOptions[] } {
  const spoken: SpeakOptions[] = [];
  const base = createFakeSpeech(voices);
  return {
    ...base,
    spoken,
    async speak(_text, opts) {
      const voice = voices.find((x) => x.id === opts.voiceId);
      if (!voice?.offline) throw new Error('Ошибка озвучки: network');
      spoken.push(opts);
    },
  };
}

describe('озвучка с выбором голоса', () => {
  it('после загрузки голосов фраза запускается сразу, без ожидания (iPhone)', async () => {
    const fake = createFakeSpeech(IPHONE);
    const s = voicedSpeech(fake, async () => undefined);
    await s.speak('warm up', { lang: 'en' });
    void s.speak('now', { lang: 'en' });
    expect(fake.spoken.at(-1)?.text).toBe('now');
  });

  it('говорит выбранным голосом и ограничивает скорость', async () => {
    const fake = createFakeSpeech(IPHONE);
    const s = voicedSpeech(fake, async () => 'com.apple.voice.compact.en-GB.Daniel');
    await s.speak('Hello', { lang: 'en', rate: 3 });
    expect(fake.spoken[0]?.opts).toEqual({
      lang: 'en-GB',
      rate: 1.2,
      voiceId: 'com.apple.voice.compact.en-GB.Daniel',
    });
    expect(s.isAvailable()).toBe(true);
    expect(await s.voices('en-GB')).toHaveLength(2);
    s.cancel();
  });

  it('без сети: онлайн-голос не сработал → лучший офлайн', async () => {
    const voices = [...EDGE, v('local', 'Microsoft David - English')];
    const fake = offlineSpeech(voices);
    await voicedSpeech(fake, async () => undefined).speak('Hi', { lang: 'en' });
    expect(fake.spoken.map((o) => o.voiceId)).toEqual(['local']);
  });

  it('без сети и без офлайн-голосов — понятная ошибка (модуль работает без звука)', async () => {
    const s = voicedSpeech(offlineSpeech(EDGE), async () => undefined);
    await expect(s.speak('Hi', { lang: 'en' })).rejects.toMatchObject({ reason: 'no-offline' });
    const none = voicedSpeech(createFakeSpeech([]), async () => undefined);
    await expect(none.speak('Hi', { lang: 'en' })).rejects.toBeInstanceOf(NoVoiceError);
  });

  it('офлайн-голос сам дал ошибку — повторять тем же нечего', async () => {
    const fake = createFakeSpeech(IPHONE);
    const broken: Speech = { ...fake, speak: () => Promise.reject(new Error('сломано')) };
    await expect(
      voicedSpeech(broken, async () => undefined).speak('x', { lang: 'en' }),
    ).rejects.toThrow('сломано');
  });
});
