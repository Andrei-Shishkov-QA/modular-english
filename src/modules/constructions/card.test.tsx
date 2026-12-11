import { fireEvent, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bundledPacks } from '@core/content/bundled';
import { openCore } from '@core/core';
import { startModule } from '@core/modules/host';
import { createFakeServices, type FakeServices } from '@services/fake';
import { createFakeSpeech } from '@services/fake/speech';
import { manifest } from './manifest';
import { solveTiles } from './ui/test-ui.ts';

// Карточка конструкции и занятие на одну конструкцию (v0.2) — на настоящем пакете.

let svc: FakeServices;
let target: HTMLElement;
let unmount: (() => void) | undefined;

beforeEach(() => {
  svc = createFakeServices();
  target = document.createElement('div');
  document.body.append(target);
});
afterEach(() => {
  unmount?.();
  target.remove();
});

async function mount() {
  const core = await openCore(svc, { appVersion: '0.1.0' });
  const state = await startModule(manifest, {
    user: core.forUser('u1'),
    clock: svc.clock,
    random: svc.random,
    speech: createFakeSpeech([]),
    recognition: undefined,
    packs: bundledPacks(),
    log: { warn: vi.fn(), error: vi.fn() },
    online: () => svc.network.online(),
  });
  if (state.status !== 'ready') throw new Error(state.reasons.join('; '));
  // замороженный генератор заданий (ADR-0023)
  unmount = state.module.mount(target, state.ctx, { legacy: true });
  return core;
}

describe('карточка конструкции', () => {
  it('открывается тапом: формула, формы, примеры, путь по этапам, «ты здесь»', async () => {
    await mount();
    fireEvent.click((await screen.findAllByTestId('construction'))[0] as HTMLElement);
    const card = await screen.findByTestId('construction-card');
    expect(card.textContent).toContain('Какой ты: готов, занят');
    expect(screen.getByTestId('card-forms').textContent).toContain('кто + am / is / are + какой');
    expect(screen.getByTestId('card-forms').textContent).toContain('He is ready.');
    expect(screen.getByTestId('card-stages').textContent).toContain('Знакомство · ты здесь');
    expect(screen.getByTestId('study')).toBeTruthy();
  });

  it('закрытая: читать можно, заниматься — нет, «Я это знаю» — есть', async () => {
    await mount();
    fireEvent.click((await screen.findAllByTestId('construction'))[1] as HTMLElement);
    await screen.findByTestId('card-locked');
    expect(screen.queryByTestId('study')).toBeNull();
    expect(screen.getByTestId('know-it')).toBeTruthy();
  });

  it('«Заниматься · 5 минут» — занятие только на эту конструкцию; выход — в карточку', async () => {
    await mount();
    fireEvent.click((await screen.findAllByTestId('construction'))[0] as HTMLElement);
    fireEvent.click(await screen.findByTestId('study'));
    const intro = await screen.findByTestId('intro');
    expect(intro.textContent).toContain('Какой ты: готов, занят');
    fireEvent.click(screen.getByTestId('stop'));
    fireEvent.click(await screen.findByTestId('finish'));
    await screen.findByTestId('construction-card');
  });

  it('задание: экран «Новый этап» — один раз; плашка этапа ⓘ открывает шторку', async () => {
    await mount();
    fireEvent.click((await screen.findAllByTestId('construction'))[0] as HTMLElement);
    fireEvent.click(await screen.findByTestId('study'));
    fireEvent.click(await screen.findByText('Попробовать'));
    await solveTiles(svc.clock);
    fireEvent.click(await screen.findByTestId('next'));
    const intro = await screen.findByTestId('stage-intro');
    expect(intro.textContent).toContain('Этап 1: форма');
    fireEvent.click(screen.getByTestId('stage-go'));
    expect((await screen.findByTestId('prompt')).textContent).not.toContain('[');
    expect(screen.getByTestId('hint').textContent).toContain('кто + am / is / are + какой');
    fireEvent.click(screen.getByTestId('stage-chip'));
    expect((await screen.findByTestId('stage-sheet')).textContent).toContain('Что ты делаешь');
    fireEvent.click(screen.getByTestId('sheet-close'));
    expect(screen.queryByTestId('stage-sheet')).toBeNull();
    fireEvent.click(screen.getByTestId('stop'));
    fireEvent.click(await screen.findByTestId('finish'));
    fireEvent.click(await screen.findByTestId('study'));
    await screen.findByTestId('task');
    expect(screen.queryByTestId('stage-intro')).toBeNull();
  });
});
