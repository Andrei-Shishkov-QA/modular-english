import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeAsr } from '@services/fake/asr';
import { contentWords, SpeakAnswer } from './SpeakAnswer.tsx';

afterEach(cleanup);

const off = Object.assign(new Error('выключено'), { name: 'RecognitionOff' });

function setup(answers: Parameters<typeof createFakeAsr>[0], auto = false) {
  const asr = createFakeAsr(answers);
  const listen = vi.spyOn(asr, 'listen');
  const onHeard = vi.fn();
  const onFallback = vi.fn();
  const view = render(
    <SpeakAnswer
      en="She needs to check the logs."
      asr={asr}
      auto={auto}
      since={() => 1000}
      onHeard={onHeard}
      onFallback={onFallback}
    />,
  );
  return { listen, onHeard, onFallback, view };
}

describe('ответ голосом (ADR-0020)', () => {
  it('подсказки — только слова-«начинка», без грамматики', () => {
    expect(contentWords("She needs to check the logs. Don't stop!")).toEqual([
      'check',
      'logs',
      'stop',
    ]);
  });

  it('верно по любому варианту; время = до нажатия + до начала речи', async () => {
    const { listen, onHeard } = setup([
      {
        text: 'she need to check the logs',
        alternatives: ['she need to check the logs', 'She needs to check the logs'],
        timing: { onsetMs: 800, recognizeMs: 900 },
      },
    ]);
    fireEvent.click(screen.getByTestId('speak'));
    await waitFor(() =>
      expect(onHeard).toHaveBeenCalledWith({
        correct: true,
        heard: 'She needs to check the logs',
        responseMs: 1800,
      }),
    );
    expect(listen.mock.calls[0]?.[0]).toMatchObject({ hints: ['check', 'logs'] });
  });

  it('ошибка грамматики — неверно, показываем услышанное', async () => {
    const { onHeard } = setup([
      { text: 'she need to check the logs', alternatives: ['she need to check the logs'] },
    ]);
    fireEvent.click(screen.getByTestId('speak'));
    await waitFor(() =>
      expect(onHeard).toHaveBeenCalledWith({
        correct: false,
        heard: 'she need to check the logs',
        responseMs: 1000,
      }),
    );
  });

  it('не услышал → «Ещё раз»; ошибка движка → самопроверка с причиной; выключено — без причины', async () => {
    const { onFallback, view } = setup([null, new Error('Нет ключа Google')]);
    fireEvent.click(screen.getByTestId('speak'));
    await screen.findByTestId('missed');
    expect(screen.getByTestId('speak').textContent).toContain('Ещё раз');
    fireEvent.click(screen.getByTestId('speak'));
    await waitFor(() => expect(onFallback).toHaveBeenCalledWith('Нет ключа Google'));
    view.unmount();
    const second = setup([off]);
    fireEvent.click(screen.getByTestId('speak'));
    await waitFor(() => expect(second.onFallback).toHaveBeenCalledWith(''));
  });

  it('слушает сам, если в занятии уже сработало; «Проверю себя сам» — сразу самопроверка', async () => {
    const { listen, onFallback } = setup([null], true);
    expect(listen).toHaveBeenCalledTimes(1);
    await screen.findByTestId('missed');
    fireEvent.click(screen.getByTestId('self-check'));
    expect(onFallback).toHaveBeenCalledWith('');
  });

  it('пока слушает — можно уйти в самопроверку', async () => {
    const asr = createFakeAsr();
    asr.listen = () => new Promise(() => {});
    const onFallback = vi.fn();
    render(
      <SpeakAnswer
        en="Hi."
        asr={asr}
        auto
        since={() => 0}
        onHeard={vi.fn()}
        onFallback={onFallback}
      />,
    );
    await screen.findByTestId('listening');
    fireEvent.click(screen.getByTestId('self-check'));
    expect(onFallback).toHaveBeenCalledWith('');
  });
});
