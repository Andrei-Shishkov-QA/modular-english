import type { ModuleContext } from '@core/api';
import type { Direction } from './engine/cards-progress.ts';
import { LEVELS, type Level } from './engine/status.ts';

/**
 * Настройки модуля пользователя (ADR-0025): уровень «Учу», порция и место, где вышли из
 * занятия. Хранятся в настройках пользователя ядра (попадают в бэкап), без миграций.
 */
const KEY = {
  level: 'constructions.level',
  portion: 'constructions.portion',
  resume: 'constructions.resume',
} as const;

export const PORTIONS = [10, 15, 20] as const;
export const PORTION_DEFAULT = 15;
export const PORTION_MIN = 5;
export const PORTION_MAX = 100;
/** Продолжить занятие можно, если вышли не раньше чем столько назад. */
const RESUME_TTL_MS = 12 * 3600_000;

export async function loadLevel(ctx: ModuleContext): Promise<Level> {
  const v = await ctx.core.settings.get<string>(KEY.level);
  return (LEVELS as readonly string[]).includes(v ?? '') ? (v as Level) : 'A1';
}
export const saveLevel = (ctx: ModuleContext, l: Level) => ctx.core.settings.set(KEY.level, l);

export const clampPortion = (n: number) =>
  Math.min(PORTION_MAX, Math.max(PORTION_MIN, Math.round(n)));

export async function loadPortion(ctx: ModuleContext): Promise<number> {
  const v = await ctx.core.settings.get<number>(KEY.portion);
  return typeof v === 'number' ? clampPortion(v) : PORTION_DEFAULT;
}
export const savePortion = (ctx: ModuleContext, n: number) =>
  ctx.core.settings.set(KEY.portion, clampPortion(n));

/** Где вышли: занятие (конструкция или «Повторение»), карточка, сколько уже сделано. */
export interface Resume {
  key: string;
  cardId: string;
  dir: Direction;
  done: number;
  at: number;
}

export async function loadResume(ctx: ModuleContext, key: string): Promise<Resume | null> {
  const r = await ctx.core.settings.get<Resume | null>(KEY.resume);
  if (!r || r.key !== key || ctx.services.clock.now() - r.at > RESUME_TTL_MS) return null;
  return r;
}
export const saveResume = (ctx: ModuleContext, r: Resume | null) =>
  ctx.core.settings.set(KEY.resume, r);
