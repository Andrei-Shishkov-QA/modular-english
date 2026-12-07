import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSpeech } from '@services/fake/speech';
import { createFakeServices, type FakeServices } from '@services/fake';
import type { LearningModule, ModuleContext, ModuleManifest } from '../api';
import { openCore, type Core } from '../core';
import { attemptInput } from '../journal/attempt-fixture';
import type { PackSource } from '../content/content';
import { checkManifest, startModule, type HostDeps } from './host';

const BASE: ModuleManifest = {
  id: 'demo',
  version: '0.1.0',
  title: 'Демо',
  levels: [1, 2],
  mechanics: [{ id: 'a', title: 'А', levels: [1] }],
  services: { required: ['storage', 'clock', 'random'], optional: ['speech'] },
};

const PACKS: PackSource = {
  demo: async () => [{ path: 'pack.json', data: { pack: 'demo', version: '1.0.0' } }],
};

let svc: FakeServices;
let core: Core;
let captured: ModuleContext | null;
const log = { warn: vi.fn(), error: vi.fn() };

function module(over: Partial<LearningModule> = {}): LearningModule {
  return {
    init: async (ctx) => void (captured = ctx),
    mount: () => () => {},
    ...over,
  };
}

function deps(over: Partial<HostDeps> = {}): HostDeps {
  return {
    user: core.forUser('u1'),
    clock: svc.clock,
    random: svc.random,
    speech: undefined,
    packs: PACKS,
    log,
    ...over,
  };
}

beforeEach(async () => {
  svc = createFakeServices();
  core = await openCore(svc, { appVersion: '0.1.0' });
  captured = null;
});

describe('манифест', () => {
  const all = new Set(['storage', 'clock', 'random'] as const);

  it('правильный — без замечаний', () => {
    expect(checkManifest(BASE, all)).toEqual([]);
  });

  it('ловит: id, занятый id, версию, уровень механики, обязательный сервис', () => {
    const bad: ModuleManifest = {
      ...BASE,
      id: 'Bad Id',
      version: '1',
      mechanics: [{ id: 'x', title: 'X', levels: [3] }],
      services: { required: ['recognition'], optional: [] },
    };
    expect(checkManifest(bad, all, new Set(['Bad Id']))).toHaveLength(5);
  });
});

describe('запуск модуля', () => {
  it('нет обязательного сервиса или load → неактивен с причиной', async () => {
    const needsSpeech = { ...BASE, services: { required: ['speech' as const], optional: [] } };
    expect(await startModule(needsSpeech, deps())).toMatchObject({ status: 'inactive' });
    expect(await startModule(BASE, deps())).toEqual({
      status: 'inactive',
      reasons: ['модуль ещё не готов'],
    });
  });

  it('не загрузился, пакет с ошибкой, ошибка init → неактивен', async () => {
    const fail = await startModule({ ...BASE, load: () => Promise.reject(new Error('x')) }, deps());
    expect(fail.status).toBe('inactive');
    const badPack = await startModule(
      {
        ...BASE,
        content: { pack: 'demo' },
        load: async () =>
          module({
            contentSchema: { parse: () => ({ ok: false, errors: ['нет конструкций'] }) },
          }),
      },
      deps(),
    );
    expect(badPack).toEqual({ status: 'inactive', reasons: ['нет конструкций'] });
    const badInit = await startModule(
      { ...BASE, load: async () => module({ init: () => Promise.reject(new Error('бум')) }) },
      deps(),
    );
    expect(badInit).toMatchObject({ status: 'inactive' });
    expect(log.error).toHaveBeenCalled();
  });

  it('готов: контекст ведёт в ядро пользователя, пакет и версия контента — в попытки', async () => {
    const m = { ...BASE, content: { pack: 'demo' }, load: async () => module() };
    const state = await startModule(m, deps({ speech: createFakeSpeech([]) }));
    expect(state.status).toBe('ready');
    const ctx = captured as ModuleContext;
    expect(ctx.userId).toBe('u1');
    expect(ctx.services.speech).toBeDefined();
    expect(ctx.core.content.get('demo').version).toBe('1.0.0');
    expect(() => ctx.core.content.get('other')).toThrow('не подключён');

    expect(ctx.core.sessions.current()).toBeNull();
    const r0 = ctx.core.sessions.random('x').next();
    const s = await ctx.core.sessions.start({ mode: 'short' });
    expect(s.moduleId).toBe('demo');
    expect(ctx.core.sessions.random('gen').next()).toBe(ctx.core.sessions.random('gen').next());
    expect(typeof r0).toBe('number');
    expect(ctx.core.sessions.timeLeftMs()).toBe(5 * 60_000);
    expect((await ctx.core.sessions.extend()).extendedMs).toBe(3 * 60_000);

    const { attempt } = await ctx.core.journal.record(attemptInput({ moduleId: 'demo' }));
    expect(attempt.contentVersion).toBe('1.0.0');
    expect(await ctx.core.journal.seen(attempt.promptKey)).toBe(true);
    expect(await ctx.core.journal.history({ moduleId: 'demo' })).toHaveLength(1);
    expect(await ctx.core.scheduler.due({ now: svc.clock.now() + 864e5 })).toHaveLength(1);
    expect((await ctx.core.scheduler.introduce('demo:new')).status).toBe('new');
    expect((await ctx.core.sessions.finish())?.status).toBe('finished');

    await ctx.core.settings.set('mode', 'short');
    expect(await ctx.core.settings.get('mode')).toBe('short');
    expect(await core.forUser('u1').settings.get('demo.mode')).toBe('short');
    expect(await ctx.core.lexicon.find({ slotTag: 'noun_phrase' })).toEqual([]);
    expect(await ctx.core.lexicon.setPos('нет', 'other')).toBe(0);
  });
});

describe('история журнала', () => {
  it('по времени, с фильтром по модулю и началу itemRef', async () => {
    const u = core.forUser('u1');
    await u.sessions.start('constructions');
    await u.journal.record(attemptInput({ itemRef: 'constructions:cx.a' }));
    svc.clock.advance(1000);
    await u.journal.record(attemptInput({ itemRef: 'constructions:cx.b' }));
    svc.clock.advance(1000);
    await u.journal.record(attemptInput({ moduleId: 'other', itemRef: 'other:z' }));
    const all = await u.journal.history();
    expect(all.map((a) => a.itemRef)).toEqual([
      'constructions:cx.a',
      'constructions:cx.b',
      'other:z',
    ]);
    expect(await u.journal.history({ moduleId: 'constructions' })).toHaveLength(2);
    expect(await u.journal.history({ itemPrefix: 'constructions:cx.b' })).toHaveLength(1);
  });
});
