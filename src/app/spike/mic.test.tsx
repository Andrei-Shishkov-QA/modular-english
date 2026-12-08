import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { seededRandom } from '@ports/random';
import { createFakeMic } from '@services/fake/mic';
import { onsetDetector, rms, threshold } from '@shared/onset';
import { medianSec, MicSpike } from './MicSpike';

describe('детектор начала речи', () => {
  it('громкость кадра', () => {
    expect(rms([])).toBe(0);
    expect(rms([0.5, -0.5])).toBe(0.5);
  });

  it('порог: не ниже минимума и в 3 раза выше фона', () => {
    expect(threshold(0)).toBe(0.02);
    expect(threshold(0.05)).toBeCloseTo(0.15);
  });

  it('одиночный щелчок — не речь; три кадра подряд — речь с момента первого', () => {
    const d = onsetDetector(0.01);
    expect(d.push(0.5, 100)).toBeNull(); // щелчок
    expect(d.push(0.001, 120)).toBeNull();
    expect(d.push(0.1, 140)).toBeNull();
    expect(d.push(0.1, 160)).toBeNull();
    expect(d.push(0.1, 180)).toBe(140);
  });
});

describe('страница проверки микрофона', () => {
  it('включить → фраза → время до начала речи и медиана; молчание — «не услышал»', async () => {
    render(<MicSpike mic={createFakeMic([1234, null, 900])} random={seededRandom(1)} />);
    fireEvent.click(screen.getByTestId('mic-open'));
    await screen.findByText(/Готово\. Фон/);
    for (let i = 1; i <= 3; i++) {
      fireEvent.click(screen.getByTestId('mic-try'));
      await waitFor(() =>
        expect(screen.getByTestId('mic-results').textContent).toContain(`Попыток: ${i}`),
      );
    }
    expect(screen.getByTestId('mic-results').textContent).toContain(
      'пойман голос: 2 · медиана: 1.1 с',
    );
    expect(screen.getByText('не услышал')).toBeTruthy();
    expect(screen.getByText('1.23 с')).toBeTruthy();
  });

  it('запрет доступа — подсказка, где разрешить; без микрофона — понятно', async () => {
    const mic = createFakeMic();
    mic.deny = true;
    const { unmount } = render(<MicSpike mic={mic} random={seededRandom(1)} />);
    fireEvent.click(screen.getByTestId('mic-open'));
    await screen.findByText(/Настройки → Safari → Микрофон/);
    unmount();
    render(<MicSpike mic={undefined} random={seededRandom(1)} />);
    expect(screen.getByTestId('mic-unsupported')).toBeTruthy();
  });

  it('медиана', () => {
    expect(medianSec([])).toBe('—');
    expect(medianSec([3000, 1000])).toBe('2.0');
  });
});
