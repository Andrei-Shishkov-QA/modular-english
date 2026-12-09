import { fireEvent, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentFile, ModuleContext } from '@core/api';
import { bundledPacks } from '@core/content/bundled';
import { openCore } from '@core/core';
import { startModule } from '@core/modules/host';
import { createFakeServices, type FakeServices } from '@services/fake';
import { createFakeSpeech } from '@services/fake/speech';
import { createFakeAsr } from '@services/fake/asr';
import type { Asr } from '@ports/asr';
import { COLLOCATIONS, cx, V } from './engine/test-kit.ts';
import { manifest } from './manifest';
import { constructionsModule, packSchema } from './module';

const example = {
  en: 'I want to go.',
  ru: 'Я хочу уйти.',
  source: { type: 'tatoeba' as const, enId: 1, ruId: 2, author: 'a / b', license: 'CC BY 2.0 FR' },
};

/** Справочники грамматики — настоящие (из бандла), конструкции и словосочетания — учебные. */
let grammar: ContentFile[] = [];
beforeAll(async () => {
  const real = (await bundledPacks()['constructions']?.()) ?? [];
  grammar = real.filter((f) => f.path.startsWith('grammar/'));
});

function files(withConstructions = true): ContentFile[] {
  const list: ContentFile[] = [
    { path: 'pack.json', data: { pack: 'constructions', version: '0.9.0' } },
    ...grammar,
    { path: 'lexicon/collocations.json', data: COLLOCATIONS },
  ];
  if (withConstructions) {
    const want = { ...V.wantTo, examples: [example] };
    list.push({ path: 'a1/want-to.json', data: cx('cx.want-to', [want], { title: 'want to' }) });
    const need = { ...V.need, examples: [example], listen: { youglish: 'I need a' } };
    const evolves = [{ id: 'cx.want-to', cefr: 'A2' as const, note: 'вежливее' }];
    list.push({
      path: 'a1/need.json',
      data: cx('cx.need', [need], {
        title: 'need',
        priority: 20,
        frequency: 'common',
        evolvesTo: evolves,
      }),
    });
  }
  return list;
}

let svc: FakeServices;
let target: HTMLElement;
let unmount: (() => void) | undefined;

async function mount(withConstructions = true, recognition?: Asr) {
  const core = await openCore(svc, { appVersion: '0.1.0' });
  const state = await startModule(manifest, {
    user: core.forUser('u1'),
    clock: svc.clock,
    random: svc.random,
    speech: createFakeSpeech([]),
    recognition,
    packs: { constructions: async () => files(withConstructions) },
    log: { warn: vi.fn(), error: vi.fn() },
    online: () => svc.network.online(),
  });
  if (state.status !== 'ready') throw new Error(state.reasons.join('; '));
  unmount = state.module.mount(target, state.ctx, {});
  return { core, ctx: state.ctx as ModuleContext };
}

/** Дождаться следующей карточки задания с этой механикой. */
async function nextTask(mechanic: string) {
  await waitFor(() => expect(screen.getByTestId('task').dataset['mechanic']).toBe(mechanic));
}

/** Собрать плитки в верном порядке (порядок — в data-order). */
async function solveTiles() {
  const tiles = await screen.findAllByTestId('tile');
  const sorted = [...tiles].sort((a, b) => Number(a.dataset['order']) - Number(b.dataset['order']));
  svc.clock.advance(1200);
  for (const t of sorted) fireEvent.click(t);
  fireEvent.click(screen.getByText('Готово'));
}

beforeEach(() => {
  svc = createFakeServices();
  target = document.createElement('div');
  document.body.replaceChildren(target);
});
afterEach(() => unmount?.());

describe('модуль конструкций: занятие', () => {
  it('схема пакета: та же проверка, что в CI; пустой пакет — понятное сообщение', async () => {
    expect(packSchema.parse(files()).ok).toBe(true);
    const broken = [{ path: 'grammar/subjects.json', data: [{ id: 'x' }] }];
    expect(packSchema.parse(broken).ok).toBe(false);
    await mount(false);
    expect(await screen.findByTestId('no-content')).toBeTruthy();
    expect(await manifest.load?.()).toBe(constructionsModule);
  });

  it('от начала до итога: знакомство → плитки → подстановка вслух → итог; всё в журнале', async () => {
    const { core } = await mount();
    fireEvent.click(await screen.findByTestId('start-normal'));
    expect((await screen.findByTestId('intro')).textContent).toContain('I want to go.');
    fireEvent.click(screen.getByText('Попробовать'));
    await solveTiles();
    expect((await screen.findByTestId('verdict')).textContent).toContain('Верно');
    fireEvent.click(screen.getByTestId('next'));

    await nextTask('slot');
    svc.clock.advance(2500);
    fireEvent.click(screen.getByTestId('said'));
    fireEvent.click(await screen.findByTestId('self-ok'));
    await waitFor(() => expect(screen.getByText(/Заданий: 2/)).toBeTruthy());

    fireEvent.click(screen.getByTestId('stop'));
    expect((await screen.findByTestId('summary-counts')).textContent).toContain(
      'Заданий: 2 · верно: 2',
    );
    expect(screen.getByTestId('summary-new').textContent).toContain('2');
    fireEvent.click(screen.getByTestId('finish'));
    await screen.findByTestId('start');

    const journal = await core.forUser('u1').journal.history();
    expect(journal.map((a) => [a.mechanicId, a.checkedBy, a.responseMs])).toEqual([
      ['tiles', 'auto', 1200],
      ['slot', 'self', 2500],
    ]);
    expect(journal[0]?.contentVersion).toBe('0.9.0');
    expect((await core.forUser('u1').sessions.list())[0]?.status).toBe('finished');
  });

  it('распознавание: неверно → «я сказал верно»; дальше слушает само; в журнале услышанное', async () => {
    const asr = createFakeAsr([
      {
        text: 'blah blah',
        alternatives: ['blah blah'],
        timing: { onsetMs: 700, recognizeMs: 900 },
      },
      null,
    ]);
    const { core } = await mount(true, asr);
    fireEvent.click(await screen.findByTestId('start-normal'));
    fireEvent.click(await screen.findByText('Попробовать'));
    await solveTiles();
    fireEvent.click(await screen.findByTestId('next'));
    await nextTask('slot');
    const speak = await screen.findByTestId('speak');
    svc.clock.advance(1500);
    fireEvent.click(speak);
    expect((await screen.findByTestId('verdict')).textContent).toContain('Услышал');
    fireEvent.click(screen.getByTestId('override'));
    await waitFor(() => expect(screen.getByText(/Заданий: 2/)).toBeTruthy());
    expect(await screen.findByTestId('missed')).toBeTruthy();
    const journal = await core.forUser('u1').journal.history();
    expect(journal[1]).toMatchObject({
      result: 'correct',
      checkedBy: 'self',
      responseMs: 2200,
      answer: 'blah blah',
    });
  });

  it('время вышло → итог после текущего задания; «Ещё 3 минуты» продолжает', async () => {
    await mount();
    fireEvent.click(await screen.findByTestId('start-short'));
    fireEvent.click(await screen.findByText('Попробовать'));
    svc.clock.advance(5 * 60_000);
    await solveTiles();
    fireEvent.click(await screen.findByTestId('next'));
    fireEvent.click(await screen.findByTestId('extend'));
    await nextTask('slot');
  });

  it('печать необязательна, но проверяется автоматически; «не могу говорить» — плитки', async () => {
    const { core, ctx } = await mount();
    fireEvent.click(await screen.findByTestId('tiles-mode'));
    await waitFor(async () => expect(await ctx.core.settings.get('tilesMode')).toBe(true));
    fireEvent.click(screen.getByTestId('start-review'));
    // «только повторение» без начатых конструкций — сразу итог
    expect((await screen.findByTestId('summary-counts')).textContent).toContain('Заданий: 0');
    fireEvent.click(screen.getByTestId('finish'));
    fireEvent.click(await screen.findByTestId('tiles-mode'));
    fireEvent.click(screen.getByTestId('start-normal'));
    fireEvent.click(await screen.findByText('Попробовать'));
    await solveTiles();
    fireEvent.click(await screen.findByTestId('next'));
    await nextTask('slot');
    const input = target.querySelector('input:not([type])') as HTMLInputElement;
    svc.clock.advance(800);
    fireEvent.input(input, { target: { value: 'no idea' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    expect((await screen.findByTestId('verdict')).textContent).toContain('no idea');
    fireEvent.click(screen.getByTestId('next'));
    await waitFor(() => expect(screen.getByText(/Заданий: 2/)).toBeTruthy());
    const last = (await core.forUser('u1').journal.history()).at(-1);
    expect(last).toMatchObject({
      result: 'wrong',
      checkedBy: 'auto',
      answer: 'no idea',
      responseMs: 800,
    });
  });
});

describe('«Не подходит» (C-82)', () => {
  it('выбор части речи; «не подставлять» = other; отмена закрывает', async () => {
    const { render } = await import('@testing-library/preact');
    const { NotFit } = await import('./ui/NotFit.tsx');
    const onPick = vi.fn();
    const empty = render(<NotFit words={[]} onPick={onPick} />);
    expect(empty.container.childElementCount).toBe(0);
    render(<NotFit words={[{ id: 'w1', en: 'deadline' }]} onPick={onPick} />);
    fireEvent.click(screen.getByTestId('not-fit'));
    fireEvent.click(screen.getByText('Не подставлять это слово'));
    expect(onPick).toHaveBeenCalledWith('w1', 'other');
    fireEvent.click(screen.getByText('Отмена'));
    expect(screen.queryByTestId('not-fit-panel')).toBeNull();
  });
});

describe('режим «не могу говорить»', () => {
  it('подстановка тоже отвечается плитками', async () => {
    await mount();
    fireEvent.click(await screen.findByTestId('tiles-mode'));
    fireEvent.click(screen.getByTestId('start-normal'));
    fireEvent.click(await screen.findByText('Попробовать'));
    await solveTiles();
    fireEvent.click(await screen.findByTestId('next'));
    await nextTask('slot');
    expect(screen.queryByTestId('said')).toBeNull();
    expect(screen.getAllByTestId('tile').length).toBeGreaterThan(2);
  });
});

describe('экран «Конструкции»', () => {
  it('метки частоты, этап, замок по порядку, «На A2 говорят иначе»; YouGlish нет', async () => {
    await mount();
    const items = await screen.findAllByTestId('construction');
    expect(items.map((i) => [i.dataset['stage'], i.dataset['locked']])).toEqual([
      ['0', 'false'],
      ['0', 'true'],
    ]);
    expect(items[0]?.textContent).toContain('Ядро — учить первым');
    expect(items[1]?.textContent).toContain('Часто');
    expect(items[1]?.textContent).toContain('Откроется, когда «want to» дойдёт до этапа 2');
    expect(items[1]?.textContent).toContain('На A2 говорят иначе: want to — вежливее');
    expect(screen.queryByText(/YouGlish|носителей/)).toBeNull();
  });

  it('авторы примеров — только на странице «Источники примеров»', async () => {
    await mount();
    await screen.findAllByTestId('construction');
    expect(screen.queryByText(/CC BY/)).toBeNull();
    fireEvent.click(screen.getByTestId('sources-link'));
    const page = await screen.findByTestId('sources');
    expect(page.textContent).toContain('CC BY 2.0 FR');
    fireEvent.click(screen.getByText('← Назад'));
    await screen.findAllByTestId('construction');
  });

  it('«Я это знаю»: 5 верных быстрых ответов → закрытая конструкция сразу на этапе 3', async () => {
    const { core } = await mount();
    const items = await screen.findAllByTestId('construction');
    fireEvent.click(items[1] as HTMLElement);
    fireEvent.click(await screen.findByTestId('know-it'));
    for (let i = 0; i < 5; i++) {
      await waitFor(() =>
        expect(screen.getByText(new RegExp(`задание ${i + 1} из 5`))).toBeTruthy(),
      );
      svc.clock.advance(1500);
      fireEvent.click(screen.getByTestId('said'));
      fireEvent.click(await screen.findByTestId('self-ok'));
    }
    expect((await screen.findByTestId('know-result')).textContent).toContain('Засчитано');
    fireEvent.click(screen.getByTestId('know-back'));
    fireEvent.click(await screen.findByTestId('card-back'));
    const stageOf = (i: number) => screen.getAllByTestId('construction')[i]?.dataset['stage'];
    await waitFor(() => expect(stageOf(1)).toBe('3'));
    const journal = await core.forUser('u1').journal.history();
    expect(journal.every((a) => a.mechanicId === 'know-test' && a.level === 3)).toBe(true);
  });

  it('«Я это знаю» с ошибками — не засчитано', async () => {
    await mount();
    fireEvent.click((await screen.findAllByTestId('construction'))[0] as HTMLElement);
    fireEvent.click(await screen.findByTestId('know-it'));
    for (let i = 0; i < 5; i++) {
      await waitFor(() =>
        expect(screen.getByText(new RegExp(`задание ${i + 1} из 5`))).toBeTruthy(),
      );
      fireEvent.click(screen.getByTestId('said'));
      fireEvent.click(await screen.findByTestId('self-bad'));
    }
    expect((await screen.findByTestId('know-result')).textContent).toContain('Пока не засчитано');
  });
});
