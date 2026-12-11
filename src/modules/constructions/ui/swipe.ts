import { useRef, useState } from 'preact/hooks';

/**
 * Смахивание карточки (ADR-0023): вправо — знаю, влево — не знаю.
 * Касание у самого края экрана не берём: там жест iPhone «назад» (и «вперёд» справа).
 */

/** От края экрана, px: начатое ближе — жест системы, не наш. */
export const EDGE_PX = 28;
/** Смахнул, если увёл дальше, px… */
export const SWIPE_PX = 90;
/** …или резко: не меньше FLICK_PX со скоростью от FLICK_SPEED px/мс. */
export const FLICK_PX = 40;
export const FLICK_SPEED = 0.5;

export type Swipe = 'know' | 'dunno';

/** Итог жеста по смещению и длительности; null — карточка возвращается на место. */
export function swipeOf(dx: number, ms: number): Swipe | null {
  const far = Math.abs(dx) >= SWIPE_PX;
  const flick = Math.abs(dx) >= FLICK_PX && Math.abs(dx) / Math.max(1, ms) >= FLICK_SPEED;
  if (!far && !flick) return null;
  return dx > 0 ? 'know' : 'dunno';
}

/** Касание у края экрана шириной width. */
export const atEdge = (x: number, width: number) => x < EDGE_PX || x > width - EDGE_PX;

interface Drag {
  id: number;
  x0: number;
  y0: number;
  t0: number;
  /** Решили, что жест горизонтальный (иначе — прокрутка страницы). */
  horizontal: boolean | null;
}

export function useSwipe(enabled: boolean, onSwipe: (s: Swipe) => void) {
  const drag = useRef<Drag | null>(null);
  const [dx, setDx] = useState(0);

  const end = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const shift = e.clientX - d.x0;
    const s = d.horizontal ? swipeOf(shift, e.timeStamp - d.t0) : null;
    setDx(0);
    if (s) onSwipe(s);
  };

  const handlers = {
    onPointerDown: (e: PointerEvent) => {
      if (!enabled || drag.current) return;
      // кнопки на карточке (▶) — свои нажатия, не смахивание
      if ((e.target as HTMLElement).closest?.('button')) return;
      const doc = (e.currentTarget as HTMLElement).ownerDocument;
      const width = doc.documentElement.clientWidth || (doc.defaultView?.innerWidth ?? 0);
      if (atEdge(e.clientX, width)) return;
      drag.current = {
        id: e.pointerId,
        x0: e.clientX,
        y0: e.clientY,
        t0: e.timeStamp,
        horizontal: null,
      };
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    },
    onPointerMove: (e: PointerEvent) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const x = e.clientX - d.x0;
      const y = e.clientY - d.y0;
      if (d.horizontal === null && Math.max(Math.abs(x), Math.abs(y)) > 8) {
        d.horizontal = Math.abs(x) > Math.abs(y);
      }
      if (d.horizontal) setDx(x);
    },
    onPointerUp: end,
    onPointerCancel: (e: PointerEvent) => {
      if (drag.current?.id !== e.pointerId) return;
      drag.current = null;
      setDx(0);
    },
  };
  return { dx, handlers };
}
