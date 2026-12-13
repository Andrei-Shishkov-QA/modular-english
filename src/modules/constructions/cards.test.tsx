import { fireEvent, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bundledPacks } from '@core/content/bundled';
import { openCore } from '@core/core';
import { startModule } from '@core/modules/host';
import { createFakeServices, type FakeServices } from '@services/fake';
import { createFakeSpeech, type FakeSpeech } from '@services/fake/speech';
import { manifest } from './manifest';
import { FLY_MS } from './ui/FlashCard.tsx';

/** Карточки как в DuoCards (ADR-0023) на настоящем пакете: be-adj — 40 карточек. */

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

const attempts = async (core: Awaited<ReturnType<typeof openCore>>) =>
  core.forUser('u1').journal.history({ moduleId: 'constructions' });

/** Карточка уехала: часы двигаем на время полёта — дальше следующая. */
const flyAway = () => svc.clock.advance(FLY_MS + 100);

async function reveal(ms = 1500) {
  await screen.findByTestId('reveal');
  svc.clock.advance(ms);
  fireEvent.click(screen.getByTestId('reveal'));
}

describe('карточки: занятие', () => {
  it('этап 1 на слух: фраза звучит без текста → «Показать фразу» → EN + RU → «Знаю» → журнал', async () => {
    const core = await mount({ view: 'lesson', mode: 'normal' });
    const card = await screen.findByTestId('flashcard');
    expect(card.dataset['direction']).toBe('listen');
    expect(screen.getByTestId('stage-pill').textContent).toContain('этап 1: на слух');
    expect(screen.queryByTestId('card-en')).toBeNull();
    await waitFor(() => expect(speech.spoken).toHaveLength(1));
    fireEvent.click(screen.getByTestId('listen-again'));
    expect(speech.spoken).toHaveLength(2);
    expect(screen.getByTestId('reveal').textContent).toBe('Показать фразу');

    await reveal(1800);
    const en = screen.getByTestId('card-en').textContent as string;
    expect(screen.getByTestId('card-ru').textContent).not.toBe('');
    fireEvent.click(screen.getByTestId('know'));
    expect(screen.getByTestId('card-face').dataset['leaving']).toBe('know');

    await waitFor(async () => expect(await attempts(core)).toHaveLength(1));
    const [a] = await attempts(core);
    expect(a).toMatchObject({
      mechanicId: 'cards-listen',
      result: 'correct',
      checkedBy: 'self',
      responseMs: 1800,
      expected: en,
      level: 1,
    });
    expect(a?.itemRef).toMatch(/^constructions:card:be-adj\.\d\d:listen$/);
    flyAway();
    await waitFor(() => expect(screen.getByTestId('cards-count').textContent).toBe('1'));
    await screen.findByTestId('reveal');
  });

  it('смахивание: вправо — знаю, влево — не знаю; от края экрана — не считается', async () => {
    const core = await mount({ view: 'lesson', mode: 'normal' });
    await reveal();
    const face = () => screen.getByTestId('card-face');
    const swipe = (x0: number, dx: number) => {
      fireEvent.pointerDown(face(), { pointerId: 1, clientX: x0, clientY: 300, timeStamp: 0 });
      fireEvent.pointerMove(face(), { pointerId: 1, clientX: x0 + dx, clientY: 302 });
      fireEvent.pointerUp(face(), { pointerId: 1, clientX: x0 + dx, clientY: 302, timeStamp: 600 });
    };
    swipe(5, 200); // от левого края — жест iPhone «назад»
    swipe(300, 30); // чуть-чуть — карточка вернулась
    expect(face().dataset['leaving']).toBeUndefined();
    swipe(150, 160);
    expect(face().dataset['leaving']).toBe('know');
    flyAway();
    await reveal();
    swipe(400, -160);
    expect(face().dataset['leaving']).toBe('dunno');
    await waitFor(async () =>
      expect((await attempts(core)).map((a) => a.result)).toEqual(['correct', 'wrong']),
    );
  });

  it('до «Показать» ответить нельзя: кнопок нет, смахивание не работает', async () => {
    await mount({ view: 'lesson', mode: 'short' });
    await screen.findByTestId('reveal');
    expect(screen.queryByTestId('know')).toBeNull();
    const face = screen.getByTestId('card-face');
    fireEvent.pointerDown(face, { pointerId: 1, clientX: 150, clientY: 300 });
    fireEvent.pointerUp(face, { pointerId: 1, clientX: 400, clientY: 300 });
    expect(face.dataset['leaving']).toBeUndefined();
  });

  it('ⓘ объясняет этап; ✕ — сразу выход без итога, вернулся — та же карточка', async () => {
    const core = await mount();
    const items = await screen.findAllByTestId('construction');
    fireEvent.click(items.find((i) => i.textContent?.includes('to be + adjective')) as HTMLElement);
    fireEvent.click(await screen.findByTestId('study'));
    await screen.findByTestId('flashcard');
    fireEvent.click(screen.getByTestId('stage-pill'));
    expect(screen.getByTestId('stage-explain').textContent).toContain('Звучит английская фраза');
    await reveal();
    fireEvent.click(screen.getByTestId('dunno'));
    flyAway();
    await screen.findByTestId('reveal');
    fireEvent.click(screen.getByTestId('listen-again'));
    const said = speech.spoken.at(-1)?.text;
    fireEvent.click(screen.getByTestId('stop'));
    await screen.findByTestId('construction-card');
    expect(screen.queryByTestId('summary')).toBeNull();
    expect(await attempts(core)).toHaveLength(1);
    fireEvent.click(screen.getByTestId('study'));
    await screen.findByTestId('flashcard');
    await waitFor(() => expect(speech.spoken.at(-1)?.text).toBe(said));
    expect(screen.getByTestId('cards-count').textContent).toBe('1');
  });

  it('порция: после N карточек — итог; «Ещё порцию» продолжает; порцию меняют чипом', async () => {
    await mount({ view: 'lesson', mode: 'short' });
    await screen.findByTestId('flashcard');
    fireEvent.click(screen.getByTestId('portion-chip'));
    fireEvent.click(screen.getByTestId('portion-custom'));
    fireEvent.change(screen.getByTestId('portion-input'), { target: { value: '5' } });
    for (let i = 0; i < 5; i++) {
      await reveal();
      fireEvent.click(screen.getByTestId('know'));
      flyAway();
    }
    expect((await screen.findByTestId('summary-counts')).textContent).toBe(
      'Карточек: 5 · знаю: 5 · не знаю: 0',
    );
    fireEvent.click(screen.getByTestId('more'));
    expect(await screen.findByTestId('flashcard')).toBeTruthy();
    expect(screen.getByTestId('cards-count').textContent).toBe('0');
  });
});

describe('карточки: список и карточка конструкции', () => {
  it('список: be-adj «Новая», следующая закрыта; практика — 4 этапа с прогрессом', async () => {
    await mount();
    const items = await screen.findAllByTestId('construction');
    const be = items.find((i) => i.textContent?.includes('to be + adjective'));
    expect(be?.getAttribute('aria-label')).toContain('Новая');
    expect(items[1]?.dataset['locked']).toBe('true'); // откроется после этапа 1 первой
    fireEvent.click(be as HTMLElement);
    const stages = await screen.findByTestId('card-stages');
    expect(stages.textContent).toContain('На слух');
    expect(stages.textContent).toContain('Вперемешку');
    expect(stages.textContent).toContain('0 / 32');
    fireEvent.click(screen.getByTestId('study'));
    expect((await screen.findByTestId('stage-pill')).textContent).toContain('to be + adjective');
  });

  it('«Я это знаю»: 10 карточек по-английски, 8+ «знаю» быстро → сразу этап 4', async () => {
    const core = await mount();
    const items = await screen.findAllByTestId('construction');
    fireEvent.click(items.find((i) => i.textContent?.includes('to be + adjective')) as HTMLElement);
    fireEvent.click(await screen.findByTestId('know-it'));
    for (let i = 0; i < 10; i++) {
      await reveal(1500);
      expect(screen.getByTestId('flashcard').dataset['direction']).toBe('ru-en');
      fireEvent.click(screen.getByTestId(i < 8 ? 'know' : 'dunno'));
      flyAway();
    }
    expect((await screen.findByTestId('know-result')).textContent).toContain('Засчитано');
    expect((await attempts(core)).every((a) => a.mechanicId === 'cards-know')).toBe(true);
    fireEvent.click(screen.getByTestId('know-back'));
    await waitFor(() =>
      expect(
        screen.getByTestId('card-stages').querySelector('[class*="here"]')?.textContent,
      ).toContain('Вперемешку'),
    );
  });

  it('«Учу A1 ▾»: уровень меняется сразу и сохраняется; выше A1 невыученные A1 — долг', async () => {
    await mount();
    await screen.findAllByTestId('construction');
    expect(screen.queryByTestId('debt')).toBeNull();
    fireEvent.click(screen.getByTestId('level-chip'));
    fireEvent.click(screen.getByTestId('level-B1'));
    expect((await screen.findByTestId('debt')).textContent).toContain('Долг A1: 10');
    expect(screen.getByTestId('level-chip').textContent).toContain('B1');
    unmount?.();
    await mount();
    expect((await screen.findByTestId('level-chip')).textContent).toContain('B1');
  });

  it('«Повторение»: нечего повторять — подсказка; после занятия — «Начать» ведёт в порцию', async () => {
    await mount();
    fireEvent.click(await screen.findByTestId('review-open'));
    expect(await screen.findByTestId('review-empty')).toBeTruthy();
    fireEvent.click(screen.getByTestId('review-back'));
    const items = await screen.findAllByTestId('construction');
    fireEvent.click(items[0] as HTMLElement);
    fireEvent.click(await screen.findByTestId('study'));
    await reveal();
    fireEvent.click(screen.getByTestId('know'));
    flyAway();
    await screen.findByTestId('reveal');
    fireEvent.click(screen.getByTestId('stop'));
    fireEvent.click(await screen.findByTestId('card-back'));
    fireEvent.click(await screen.findByTestId('review-open'));
    fireEvent.click(await screen.findByTestId('review-start'));
    expect(await screen.findByTestId('flashcard')).toBeTruthy();
  });
});
