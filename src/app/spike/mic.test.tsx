import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { seededRandom } from '@ports/random';
import { createFakeMic } from '@services/fake/mic';
import {
  limitForSensitivity,
  meterPos,
  noiseFloorOf,
  onsetDetector,
  rms,
  sensitivityForLimit,
  threshold,
} from '@shared/onset';
import { attemptText, medianSec, MicSpike } from './MicSpike';

describe('детектор начала речи', () => {
  it('громкость кадра', () => {
    expect(rms([])).toBe(0);
    expect(rms([0.5, -0.5])).toBe(0.5);
  });

  it('порог: не ниже минимума, в 2,5 раза выше фона, но не выше потолка', () => {
    expect(threshold(0)).toBe(0.012);
    expect(threshold(0.01)).toBeCloseTo(0.025);
    // Случай с iPhone: фон 0.055 раньше давал порог 0.165 и голос терялся.
    expect(threshold(0.055)).toBe(0.06);
  });

  it('ползунок чувствительности ↔ порог; ручной порог важнее авто', () => {
    expect(limitForSensitivity(1)).toBeCloseTo(0.15);
    expect(limitForSensitivity(10)).toBeCloseTo(0.005);
    expect(limitForSensitivity(0)).toBeCloseTo(0.15);
    for (let s = 1; s <= 10; s++) expect(sensitivityForLimit(limitForSensitivity(s))).toBe(s);
    expect(sensitivityForLimit(1)).toBe(1);
    expect(onsetDetector(0.05, undefined, 0.01).limit).toBe(0.01);
  });

  it('полоска громкости — логарифм, в пределах 0…1', () => {
    expect(meterPos(0)).toBe(0);
    expect(meterPos(1)).toBe(1);
    expect(meterPos(0.03)).toBeCloseTo(0.5);
  });

  it('фон — медиана: щелчок не задирает', () => {
    expect(noiseFloorOf([])).toBe(0);
    expect(noiseFloorOf([0.01, 0.2, 0.012, 0.011, 0.009])).toBe(0.011);
  });

  it('строка результата показывает пик и порог', () => {
    expect(attemptText({ ms: null, peak: 0.04, limit: 0.06 })).toBe(
      'не услышал · пик 0.040 / порог 0.060',
    );
    expect(attemptText({ ms: 1520, peak: 0.2, limit: 0.03 })).toBe(
      '1.52 с · пик 0.200 / порог 0.030',
    );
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
    // Авто-порог 0.025 → ползунок 6.
    expect((screen.getByTestId('mic-sens') as HTMLInputElement).value).toBe('6');
    fireEvent.input(screen.getByTestId('mic-sens'), { target: { value: '2' } });
    expect(screen.getByText(/Чувствительность: 2 из 10/)).toBeTruthy();
    for (let i = 1; i <= 3; i++) {
      fireEvent.click(screen.getByTestId('mic-try'));
      await waitFor(() =>
        expect(screen.getByTestId('mic-results').textContent).toContain(`Попыток: ${i}`),
      );
    }
    expect(screen.getByTestId('mic-results').textContent).toContain(
      'пойман голос: 2 · медиана: 1.1 с',
    );
    expect(screen.getByText(/^не услышал/)).toBeTruthy();
    expect(screen.getByText(/^1\.23 с · пик/)).toBeTruthy();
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
