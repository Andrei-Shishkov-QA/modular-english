import { fireEvent, screen, waitFor } from '@testing-library/preact';
import { expect } from 'vitest';

/** Помощники UI-тестов модуля (только для тестов). */

/** Дождаться следующей карточки задания с этой механикой; экран «Новый этап» — пропустить. */
export async function nextTask(mechanic: string) {
  await waitFor(() => {
    const go = screen.queryByTestId('stage-go');
    if (go) fireEvent.click(go);
    expect(screen.getByTestId('task').dataset['mechanic']).toBe(mechanic);
  });
}

/** Собрать плитки в верном порядке (порядок — в data-order). */
export async function solveTiles(clock: { advance(ms: number): void }) {
  const tiles = await screen.findAllByTestId('tile');
  const sorted = [...tiles].sort((a, b) => Number(a.dataset['order']) - Number(b.dataset['order']));
  clock.advance(1200);
  for (const t of sorted) fireEvent.click(t);
  fireEvent.click(screen.getByText('Готово'));
}
