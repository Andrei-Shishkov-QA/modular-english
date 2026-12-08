import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { seededRandom } from '@ports/random';
import { createFakeAsr } from '@services/fake/asr';
import { createFakeClock } from '@services/fake/clock';
import { AsrSpike, sameWords, words } from './AsrSpike';

function store() {
  let v: string | undefined = 'old';
  return { get: async () => v, set: async (k: string) => void (v = k), peek: () => v };
}

describe('проверка распознавания', () => {
  it('сравнение без регистра, знаков и апострофов', () => {
    expect(words("We aren't READY!")).toEqual(['we', 'arent', 'ready']);
    expect(sameWords('we are not ready', 'We are not ready.')).toBe(true);
    expect(sameWords('we are ready', 'We are not ready.')).toBe(false);
  });

  it('попытки: не совпало, тишина, ошибка; ключ сохраняется; движки переключаются', async () => {
    const google = {
      ...createFakeAsr([{ text: 'x', alternatives: ['x'] }, null]),
      engine: 'Google тест',
    };
    const apple = createFakeAsr([new Error('Сервис распознавания недоступен')]);
    const keys = store();
    render(
      <AsrSpike
        engines={[google, apple]}
        keyStore={keys}
        random={seededRandom(1)}
        clock={createFakeClock()}
      />,
    );
    await screen.findByText(/сохранён/);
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
    expect(screen.queryByTestId('asr-key')).toBeNull();
    fireEvent.click(screen.getByTestId('asr-try'));
    await screen.findByText(/недоступен/);
    expect(screen.getByText(/не услышал/)).toBeTruthy();
    expect(screen.getByTestId('asr-mode').textContent).toContain('вкладка');
  });
});
