import { describe, expect, it } from 'vitest';
import type { Voice } from '@ports/speech';
import { buildReport, pickSpikeVoices, summarize } from './report';

const v = (name: string, lang: string, offline: boolean): Voice => ({
  id: name,
  name,
  lang,
  offline,
  isDefault: false,
});

const voices = [
  v('Zira', 'en-US', true),
  v('Aria Online (Natural)', 'en-US', false),
  v('Libby Online (Natural)', 'en-GB', false),
  v('Karen', 'en-AU', true),
];

describe('спайк TTS: отбор голосов и отчёт', () => {
  it('оставляет только en-US и en-GB, US первыми', () => {
    expect(pickSpikeVoices(voices).map((x) => x.name)).toEqual([
      'Aria Online (Natural)',
      'Zira',
      'Libby Online (Natural)',
    ]);
  });

  it('считает голоса', () => {
    expect(summarize(voices)).toEqual({ allEnglish: 4, us: 2, gb: 1, offline: 1 });
  });

  it('собирает отчёт с голосами и попытками', () => {
    const text = buildReport({ userAgent: 'UA', online: false, standalone: true }, voices, [
      { voiceName: 'Zira', rate: 0.8, online: false, ok: true, ms: 1234.4 },
      { voiceName: 'Aria', rate: 1, online: false, ok: false, ms: 10, error: 'network' },
    ]);
    expect(text).toContain('Сеть: офлайн; запуск: с экрана «Домой»');
    expect(text).toContain('- Zira (en-US) — офлайн');
    expect(text).toContain('- Aria Online (Natural) (en-US) — нужен интернет');
    expect(text).toContain('- Zira, скорость 0.8, офлайн: ок, 1234 мс');
    expect(text).toContain('ошибка (network)');
    expect(text).not.toContain('Karen');
  });

  it('пишет «нет», если попыток не было', () => {
    expect(buildReport({ userAgent: 'UA', online: true, standalone: false }, [], [])).toContain(
      'Попытки:\n- нет',
    );
  });
});
