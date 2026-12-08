import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { seededRandom } from '@ports/random';
import { createFakeAsr } from '@services/fake/asr';
import { AsrSpike, sameWords, words } from './AsrSpike';

describe('проверка распознавания', () => {
  it('сравнение без регистра, знаков и апострофов', () => {
    expect(words("We aren't READY!")).toEqual(['we', 'arent', 'ready']);
    expect(sameWords('we are not ready', 'We are not ready.')).toBe(true);
    expect(sameWords('we are ready', 'We are not ready.')).toBe(false);
  });

  it('попытки: совпало (по любому варианту), не совпало, тишина, ошибка', async () => {
    const asr = createFakeAsr([
      { text: 'x', alternatives: ['x'] },
      null,
      new Error('Сервис распознавания недоступен в этом режиме'),
    ]);
    render(<AsrSpike asr={asr} random={seededRandom(1)} />);
    expect(screen.getByTestId('asr-mode').textContent).toContain('тестовый');
    for (let i = 1; i <= 3; i++) {
      fireEvent.click(screen.getByTestId('asr-try'));
      await waitFor(() =>
        expect(screen.getByTestId('asr-results').textContent).toContain(`Попыток: ${i}`),
      );
    }
    expect(screen.getByText(/не услышал/)).toBeTruthy();
    expect(screen.getByText(/недоступен в этом режиме/)).toBeTruthy();
  });

  it('без распознавания — понятно, что делать', () => {
    render(<AsrSpike asr={undefined} random={seededRandom(1)} />);
    expect(screen.getByTestId('asr-unsupported')).toBeTruthy();
  });
});
