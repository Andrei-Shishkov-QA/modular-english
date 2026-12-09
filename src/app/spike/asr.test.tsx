import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { seededRandom } from '@ports/random';
import { createFakeAsr } from '@services/fake/asr';
import { createFakeClock } from '@services/fake/clock';
import { AsrSpike, timingText } from './AsrSpike';
import { bestGrade, editDistance, grade, sameWords, words } from './match';

function store<T>(init: T | undefined) {
  let v = init;
  return { get: async () => v, set: async (k: T) => void (v = k), peek: () => v };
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
    const t = { engine: 'e', expected: 'a', heard: 'a', grade: 'exact' as const, sec: 4.2 };
    expect(timingText(t)).toBe('4.2 с всего');
    expect(timingText({ ...t, timing: { onsetMs: 1200, recognizeMs: 800 } })).toBe(
      '4.2 с всего (начал через 1.2, говорил —, распознал за 0.8)',
    );
  });
});

describe('страница проверки распознавания', () => {
  it('ключ, чувствительность, попытки, движки и загрузка модели', async () => {
    const google = {
      ...createFakeAsr([{ text: 'x', alternatives: ['x'] }, null]),
      engine: 'Google тест',
    };
    let loaded = false;
    const whisper = {
      ...createFakeAsr([new Error('Сервис распознавания недоступен')]),
      engine: 'Whisper тест',
      prepare: async (p: (x: number) => void) => {
        p(0.5);
        loaded = true;
      },
    };
    const broken = {
      ...createFakeAsr(),
      engine: 'Сломанный',
      prepare: async () => {
        throw new Error('offline');
      },
    };
    const keys = store<string>('old');
    const sens = store<number>(3);
    render(
      <AsrSpike
        engines={[google, whisper, broken]}
        keyStore={keys}
        sensStore={sens}
        random={seededRandom(1)}
        clock={createFakeClock()}
      />,
    );
    await screen.findByText(/сохранён/);
    await screen.findByText(/Чувствительность: 3 из 10/);
    fireEvent.input(screen.getByTestId('asr-sens'), { target: { value: '8' } });
    expect(sens.peek()).toBe(8);
    fireEvent.input(screen.getByTestId('asr-key'), { target: { value: ' NEW ' } });
    fireEvent.click(screen.getByTestId('asr-key-save'));
    await waitFor(() => expect(keys.peek()).toBe('NEW'));
    for (let i = 1; i <= 2; i++) {
      fireEvent.click(screen.getByTestId('asr-try'));
      await waitFor(() =>
        expect(screen.getByTestId('asr-results').textContent).toContain(`Попыток: ${i}`),
      );
    }
    fireEvent.click(screen.getByTestId('asr-engine-1'));
    await waitFor(() => expect(loaded).toBe(true));
    expect(screen.queryByTestId('asr-key')).toBeNull();
    fireEvent.click(screen.getByTestId('asr-try'));
    await screen.findByText(/недоступен/);
    expect(screen.getByText(/не услышал/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('asr-engine-2'));
    await screen.findByText(/Не загрузилась: offline/);
    expect(screen.getByTestId('asr-mode').textContent).toContain('вкладка');
  });
});
