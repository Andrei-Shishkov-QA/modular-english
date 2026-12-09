import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { seededRandom } from '@ports/random';
import { createFakeAsr } from '@services/fake/asr';
import { createFakeClock } from '@services/fake/clock';
import { ENGINE_KEY, GOOGLE_KEY, RecognitionOff, selectedAsr, SENS_KEY } from '../recognition';
import { bestGrade, editDistance, grade, sameWords, words } from './match';
import { RecognitionSettings, timingText } from './RecognitionSettings';

function settings(init: Record<string, unknown> = {}) {
  const m = new Map(Object.entries(init));
  return {
    get: async <T,>(k: string) => m.get(k) as T | undefined,
    set: async <T,>(k: string, v: T) => void m.set(k, v),
    peek: (k: string) => m.get(k),
  };
}

describe('оценка сказанного', () => {
  it('слова без регистра, знаков и апострофов', () => {
    expect(words("We aren't READY!")).toEqual(['we', 'arent', 'ready']);
    expect(sameWords('we are not ready', 'We are not ready.')).toBe(true);
  });

  it('✓ точно, ≈ похоже на тех же местах, ✗ другое', () => {
    expect(editDistance('logs', 'locks')).toBe(2);
    expect(editDistance('', 'ab')).toBe(2);
    expect(grade('i want to check the logs', 'I want to check the logs.')).toBe('exact');
    expect(grade('I want to check the locks', 'I want to check the logs.')).toBe('close');
    expect(grade('I want to change the locks', 'I want to check the logs.')).toBe('wrong');
    expect(grade('she need to call', 'She needs to call')).toBe('wrong');
    expect(grade('they work today', 'They worked today')).toBe('wrong');
    expect(bestGrade(['x', 'I want to check the locks'], 'I want to check the logs.')).toBe(
      'close',
    );
    expect(bestGrade([], 'a')).toBe('wrong');
  });

  it('время: с разбивкой и без', () => {
    expect(timingText({ sec: 4.2 })).toBe('4.2 с всего');
    expect(timingText({ sec: 4.2, timing: { onsetMs: 1200, recognizeMs: 800 } })).toBe(
      '4.2 с всего (начал через 1.2, говорил —, распознал за 0.8)',
    );
  });
});

describe('выбранный движок (ADR-0020)', () => {
  it('Google по умолчанию, Apple по выбору, выключено — ошибка; чувствительность → порог', async () => {
    const seen: (number | undefined)[] = [];
    const g = { ...createFakeAsr([{ text: 'g', alternatives: ['g'] }]), engine: 'G' };
    const gl = {
      ...g,
      listen: async (o: { lang: string; limit?: number | undefined }) => (
        seen.push(o.limit),
        g.listen(o)
      ),
    };
    const a = { ...createFakeAsr([{ text: 'a', alternatives: ['a'] }]), engine: 'A' };
    const st = settings({ [SENS_KEY]: 10 });
    const asr = selectedAsr({ google: gl, apple: a }, st);
    expect(await asr.ready?.()).toBe(false);
    await st.set(GOOGLE_KEY, 'k');
    expect(await asr.ready?.()).toBe(true);
    expect((await asr.listen({ lang: 'en-US' }))?.text).toBe('g');
    expect(seen[0]).toBeCloseTo(0.005);
    await st.set(ENGINE_KEY, 'apple');
    expect((await asr.listen({ lang: 'en-US' }))?.text).toBe('a');
    expect(await asr.ready?.()).toBe(true);
    expect(asr.level?.()).toBe(0);
    asr.cancel();
    await st.set(ENGINE_KEY, 'off');
    await expect(asr.listen({ lang: 'en-US' })).rejects.toBeInstanceOf(RecognitionOff);
    expect(await asr.ready?.()).toBe(false);
    const noApple = selectedAsr({ google: gl }, settings({ [ENGINE_KEY]: 'apple' }));
    await expect(noApple.listen({ lang: 'en-US' })).rejects.toBeInstanceOf(RecognitionOff);
  });
});

describe('экран «Распознавание речи»', () => {
  it('выбор движка, ключ, чувствительность, проверка на фразах', async () => {
    const google = { ...createFakeAsr([{ text: 'x', alternatives: ['x'] }, null]), engine: 'G' };
    const apple = createFakeAsr([new Error('Сервис распознавания недоступен')]);
    const st = settings({ [GOOGLE_KEY]: 'old', [SENS_KEY]: 3 });
    render(
      <RecognitionSettings
        engines={{ google, apple }}
        settings={st}
        random={seededRandom(1)}
        clock={createFakeClock()}
      />,
    );
    await screen.findByText(/сохранён/);
    await screen.findByText(/Чувствительность: 3 из 10/);
    fireEvent.input(screen.getByTestId('asr-sens'), { target: { value: '8' } });
    expect(st.peek(SENS_KEY)).toBe(8);
    fireEvent.input(screen.getByTestId('asr-key'), { target: { value: ' NEW ' } });
    fireEvent.click(screen.getByTestId('asr-key-save'));
    await waitFor(() => expect(st.peek(GOOGLE_KEY)).toBe('NEW'));
    for (let i = 1; i <= 2; i++) {
      fireEvent.click(screen.getByTestId('asr-try'));
      await waitFor(() =>
        expect(screen.getByTestId('asr-results').textContent).toContain(`Попыток: ${i}`),
      );
    }
    fireEvent.click(screen.getByTestId('asr-engine-apple'));
    expect(st.peek(ENGINE_KEY)).toBe('apple');
    expect(screen.queryByTestId('asr-key')).toBeNull();
    fireEvent.click(screen.getByTestId('asr-try'));
    await screen.findByText(/недоступен/);
    expect(screen.getByText(/не услышал/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('asr-engine-off'));
    expect(screen.queryByTestId('asr-try')).toBeNull();
  });
});
