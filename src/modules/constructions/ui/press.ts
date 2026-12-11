import { useRef } from 'preact/hooks';
import type { Clock } from '@ports/clock';

/** Долгое нажатие, мс: дольше — «медленно». */
export const LONG_PRESS_MS = 450;

/**
 * Кнопка ▶: тап — обычная скорость, долгое нажатие — медленно (как в DuoCards).
 * Таймер — через часы сервиса (ADR-0005).
 */
export function usePress(clock: Clock, tap: () => void, long: () => void) {
  const cancel = useRef<(() => void) | null>(null);
  const fired = useRef(false);
  const stop = () => {
    cancel.current?.();
    cancel.current = null;
  };
  return {
    onPointerDown: () => {
      fired.current = false;
      stop();
      cancel.current = clock.after(LONG_PRESS_MS, () => {
        fired.current = true;
        cancel.current = null;
        long();
      });
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onClick: () => {
      if (fired.current) {
        fired.current = false;
        return;
      }
      stop();
      tap();
    },
    onContextMenu: (e: Event) => e.preventDefault(),
  };
}
