import { fireEvent, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bundledPacks } from '@core/content/bundled';
import { openCore } from '@core/core';
import { startModule } from '@core/modules/host';
import { createFakeServices, type FakeServices } from '@services/fake';
import { createFakeSpeech, type FakeSpeech } from '@services/fake/speech';
import { manifest } from './manifest';
import { LONG_PRESS_MS } from './ui/press.ts';

/** «Понять» (ADR-0024) на настоящем контенте «Какой ты» и медленная озвучка. */

let svc: FakeServices;
let speech: FakeSpeech;
let target: HTMLElement;
let unmount: (() => void) | undefined;

beforeEach(() => {
  svc = createFakeServices();
  speech = createFakeSpeech([]);
  target = document.createElement('div');
  document.body.append(target);
});
afterEach(() => {
  unmount?.();
  target.remove();
});

async function mount(params: Record<string, unknown> = {}) {
  const core = await openCore(svc, { appVersion: '0.1.0' });
  const state = await startModule(manifest, {
    user: core.forUser('u1'),
    clock: svc.clock,
    random: svc.random,
    speech,
    recognition: undefined,
    packs: bundledPacks(),
    log: { warn: vi.fn(), error: vi.fn() },
    online: () => svc.network.online(),
  });
  if (state.status !== 'ready') throw new Error(state.reasons.join('; '));
  unmount = state.module.mount(target, state.ctx, params);
  return core;
}

const history = (core: Awaited<ReturnType<typeof openCore>>) =>
  core.forUser('u1').journal.history({ moduleId: 'constructions' });

async function openBeAdj() {
  const items = await screen.findAllByTestId('construction');
  fireEvent.click(items.find((i) => i.textContent?.includes('to be + adjective')) as HTMLElement);
  return screen.findByTestId('understand-block');
}

/** Ответить на текущее задание верно; вернуть его тип. */
async function solve(ok = true) {
  // ждём следующее задание: у прошлого уже был ответ
  await waitFor(() => expect(screen.queryByTestId('u-verdict')).toBeNull());
  const task = await screen.findByTestId('u-task');
  const type = task.dataset['type'];
  svc.clock.advance(1200);
  if (type === 'choice') {
    const opts = screen.getAllByTestId('u-option');
    fireEvent.click(opts.find((o) => (o.dataset['right'] === 'true') === ok) as HTMLElement);
  } else if (type === 'build') {
    // верный порядок плашек — из таблицы ниже (как в контенте)
    const chips = screen.getAllByTestId('u-chip').map((c) => c.textContent as string);
    const order = ok ? answerFor(chips) : chips.slice(0, 3);
    for (const c of order) fireEvent.click(screen.getByText(c, { selector: 'button' }));
  } else {
    const items = screen.getAllByTestId('u-item');
    const fit = ['Я устал', 'Он был готов', 'Магазин открыт', 'Они дома'];
    for (const i of items) if (fit.some((f) => i.textContent?.startsWith(f))) fireEvent.click(i);
    fireEvent.click(screen.getByTestId('u-check'));
  }
  return type;
}

const answers: Record<string, string[]> = {
  She: ['She', 'is', 'busy'],
  We: ['We', 'are', 'tired'],
  I: ['I', 'am', 'at home'],
};
const answerFor = (chips: string[]) =>
  answers[chips.find((c) => c in answers) as string] as string[];

describe('«Понять»', () => {
  it('карточка: теория свёрнута, внутри справка и три шага с числом заданий', async () => {
    await mount();
    const block = await openBeAdj();
    expect(screen.getByTestId('theory').hasAttribute('open')).toBe(false);
    expect(screen.getByTestId('u-info').textContent).not.toBe('');
    expect(block.textContent).toContain('Выбери шаблон');
    expect(screen.getByTestId('u-step-quiz').textContent).toContain('40 заданий');
  });

  it('«Выбери шаблон»: что сделать сверху, ⓘ — зачем, после ответа пометка и почему', async () => {
    const core = await mount();
    await openBeAdj();
    fireEvent.click(screen.getByTestId('u-step-pick'));
    await screen.findByTestId('u-task');
    expect(screen.queryByTestId('u-why-text')).toBeNull();
    fireEvent.click(screen.getByTestId('u-why'));
    expect(screen.getByTestId('u-why-text').textContent).toContain('выбираешь шаблон');
    // варианты — названия конструкций, а не id
    expect(screen.getAllByTestId('u-option').some((o) => o.textContent?.includes('cx.'))).toBe(
      false,
    );
    await solve(false);
    const verdict = screen.getByTestId('u-verdict');
    expect(verdict.dataset['ok']).toBe('false');
    expect(verdict.textContent).toContain('Правило');
    fireEvent.click(screen.getByTestId('u-next'));
    for (let i = 0; i < 5; i++) {
      await solve(true);
      fireEvent.click(screen.getByTestId('u-next'));
    }
    expect((await screen.findByTestId('u-score')).textContent).toBe('Верно 5 из 6');
    const h = await history(core);
    expect(h).toHaveLength(6);
    expect(h[0]).toMatchObject({
      mechanicId: 'understand-pick',
      result: 'wrong',
      responseMs: 1200,
    });
    expect(h[0]?.itemRef).toBe('constructions:understand:be-adj:pick.1');
    fireEvent.click(screen.getByTestId('u-back'));
    await waitFor(() =>
      expect(screen.getByTestId('u-step-pick').textContent).toContain('верно 5 из 6'),
    );
  });

  it('«Устройство»: собери, выбери форму, прошлое, отметь — всё тапами', async () => {
    const core = await mount();
    await openBeAdj();
    fireEvent.click(screen.getByTestId('u-step-parts'));
    const types = new Set<string | undefined>();
    for (let i = 0; i < 14; i++) {
      types.add(await solve(true));
      expect(screen.getByTestId('u-verdict').dataset['ok']).toBe('true');
      fireEvent.click(screen.getByTestId('u-next'));
    }
    expect(types).toEqual(new Set(['build', 'choice', 'multi']));
    expect((await screen.findByTestId('u-score')).textContent).toBe('Верно 14 из 14');
    expect((await history(core)).every((a) => a.mechanicId === 'understand-parts')).toBe(true);
  });

  it('вопросник: 10 за заход; «Ещё 10» — следующие; «Подробнее» свёрнуто', async () => {
    await mount();
    await openBeAdj();
    fireEvent.click(screen.getByTestId('u-step-quiz'));
    expect((await screen.findByTestId('u-count')).textContent).toBe('1 / 10');
    const asked: string[] = [];
    for (let i = 0; i < 10; i++) {
      await waitFor(() => expect(screen.queryByTestId('u-verdict')).toBeNull());
      asked.push(screen.getByTestId('u-task').querySelector('p:nth-of-type(2)')?.textContent ?? '');
      await solve(true);
      fireEvent.click(screen.getByTestId('u-next'));
    }
    fireEvent.click(await screen.findByTestId('u-more'));
    await waitFor(() => expect(screen.getByTestId('u-count').textContent).toBe('1 / 10'));
    const next = screen.getByTestId('u-task').querySelector('p:nth-of-type(2)')?.textContent;
    expect(asked).not.toContain(next);
  });
});

describe('озвучка: долгое нажатие на ▶ — медленно', () => {
  it('тап — обычная скорость, держишь — 0,7', async () => {
    await mount({ view: 'lesson', mode: 'normal' });
    const again = await screen.findByTestId('listen-again');
    await waitFor(() => expect(speech.spoken).toHaveLength(1));
    fireEvent.click(again);
    expect(speech.spoken[1]?.opts.rate).toBeUndefined();
    fireEvent.pointerDown(again);
    svc.clock.advance(LONG_PRESS_MS + 10);
    fireEvent.pointerUp(again);
    fireEvent.click(again);
    expect(speech.spoken).toHaveLength(3);
    expect(speech.spoken[2]?.opts.rate).toBe(0.7);
  });
});
