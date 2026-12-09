import type { Clock } from '@ports/clock';
import { seededRandom, type Random } from '@ports/random';
import type { Asr } from '@ports/asr';
import type { Speech } from '@ports/speech';
import type {
  ContentPack,
  LearningModule,
  Logger,
  ModuleContext,
  ModuleManifest,
  ServiceName,
} from '../api';
import { loadPack, type PackSource } from '../content/content';
import type { UserCore } from '../core';

/**
 * Встраивание модулей (ADR-0004, ADR-0015): проверка манифеста → ленивая загрузка →
 * пакет контента по схеме модуля → контекст → init. Модуль, которому чего-то не хватает,
 * не падает, а показывается неактивным с причиной.
 */

const SEMVER = /^\d+\.\d+\.\d+$/;

/** Проблемы манифеста; пустой список — всё хорошо. */
export function checkManifest(
  m: ModuleManifest,
  available: ReadonlySet<ServiceName>,
  takenIds: ReadonlySet<string> = new Set(),
): string[] {
  const out: string[] = [];
  if (!/^[a-z][a-z0-9-]*$/.test(m.id)) out.push(`id «${m.id}»: латиница в нижнем регистре`);
  if (takenIds.has(m.id)) out.push(`id «${m.id}» уже занят другим модулем`);
  if (!SEMVER.test(m.version)) out.push(`версия «${m.version}» не 1.2.3`);
  const levels = new Set(m.levels ?? []);
  for (const mech of m.mechanics ?? []) {
    for (const l of mech.levels) {
      if (!levels.has(l)) out.push(`механика ${mech.id}: уровня ${l} нет в levels модуля`);
    }
  }
  for (const s of m.services?.required ?? []) {
    if (!available.has(s)) out.push(`нет обязательного сервиса «${s}»`);
  }
  return out;
}

export interface HostDeps {
  user: UserCore;
  clock: Clock;
  random: Random;
  /** Озвучка с уже выбранным голосом (voicedSpeech) или ничего. */
  speech: Speech | undefined;
  /** Распознавание речи с выбранным движком (ADR-0020) или ничего. */
  recognition?: Asr | undefined;
  packs: PackSource;
  log: Logger;
  /** Есть ли сеть (по умолчанию — считаем, что есть). */
  online?: () => boolean;
}

export type ModuleState =
  | { status: 'inactive'; reasons: string[] }
  | { status: 'ready'; module: LearningModule; ctx: ModuleContext };

function buildContext(
  m: ModuleManifest,
  deps: HostDeps,
  pack: ContentPack<unknown> | null,
): ModuleContext {
  const { user } = deps;
  return {
    userId: user.userId,
    moduleId: m.id,
    core: {
      lexicon: {
        find: (q) => user.lexicon.find(q),
        setPos: (id, pos) => user.lexicon.setPos(id, pos),
      },
      content: {
        get<T>(name: string): ContentPack<T> {
          if (!pack || pack.pack !== name) throw new Error(`Пакет «${name}» не подключён к модулю`);
          return pack as ContentPack<T>;
        },
      },
      scheduler: {
        due: (q) => user.knowledge.due(q),
        introduce: (r) => user.knowledge.introduce(r),
      },
      journal: {
        record: (a) => user.journal.record({ contentVersion: pack?.version ?? '', ...a }),
        seen: (k) => user.journal.seen(k),
        history: (q) => user.journal.history(q),
      },
      sessions: {
        current: () => user.sessions.current(),
        start: (opts) => user.sessions.start(m.id, opts),
        extend: () => user.sessions.extend(),
        finish: () => user.sessions.finish(),
        timeLeftMs: () => user.sessions.timeLeftMs(),
        random(label) {
          const s = user.sessions.current();
          return s ? seededRandom(s.seed).fork(label) : deps.random.fork(label);
        },
      },
      settings: {
        get: (k) => user.settings.get(`${m.id}.${k}`),
        set: (k, v) => user.settings.set(`${m.id}.${k}`, v),
      },
    },
    services: {
      clock: deps.clock,
      random: deps.random.fork(m.id),
      ...(deps.speech ? { speech: deps.speech } : {}),
      ...(deps.recognition ? { recognition: deps.recognition } : {}),
    },
    log: deps.log,
    online: () => deps.online?.() ?? true,
  };
}

export async function startModule(m: ModuleManifest, deps: HostDeps): Promise<ModuleState> {
  const available = new Set<ServiceName>(['storage', 'clock', 'random']);
  if (deps.speech) available.add('speech');
  if (deps.recognition) available.add('recognition');
  const problems = checkManifest(m, available);
  if (problems.length > 0) return { status: 'inactive', reasons: problems };
  if (!m.load) return { status: 'inactive', reasons: ['модуль ещё не готов'] };
  let module: LearningModule;
  try {
    module = await m.load();
  } catch (e) {
    deps.log.error(`${m.id}: не загрузился`, e);
    return { status: 'inactive', reasons: ['модуль не загрузился — обновите страницу'] };
  }
  let pack: ContentPack<unknown> | null = null;
  if (m.content) {
    const r = await loadPack(m.content.pack, deps.packs, module.contentSchema);
    if (!r.ok) return { status: 'inactive', reasons: r.errors };
    pack = r.pack;
  }
  const ctx = buildContext(m, deps, pack);
  try {
    await module.init(ctx);
  } catch (e) {
    deps.log.error(`${m.id}: ошибка init`, e);
    return { status: 'inactive', reasons: [`ошибка при подготовке: ${String(e)}`] };
  }
  return { status: 'ready', module, ctx };
}
