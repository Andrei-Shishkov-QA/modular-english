import { useEffect, useRef, useState } from 'preact/hooks';
import type { Asr } from '@ports/asr';
import { checkAnswer } from '../engine/normalize.ts';
import s from './lesson.module.css';

/**
 * Ответ голосом с распознаванием (ADR-0020): «Сказать» → движок слушает до паузы →
 * сравнение с эталоном. Время ответа — до начала речи (ADR-0004). После первого удачного
 * ответа в занятии следующие задания слушают сами, без нажатия.
 * Не услышал / ошибка / выключено — понятное сообщение и самопроверка, занятие не стоит.
 */

/** Служебные слова не подсказываем движку: иначе «she need» он может «исправить» на «needs». */
const GRAMMAR = new Set(
  (
    'i you he she it we they me him her us them my your his its our their ' +
    'am is are was were be been being do does did have has had will would can could ' +
    'should may might must need needs to the a an not no and or but of in on at for with ' +
    'yesterday today now tomorrow please'
  ).split(' '),
);

export function contentWords(en: string): string[] {
  return en
    .toLowerCase()
    .replace(/[’']/g, "'")
    .split(/[^a-z']+/)
    .filter((w) => w.length > 2 && !w.includes("'") && !GRAMMAR.has(w));
}

export interface Spoken {
  correct: boolean;
  heard: string;
  responseMs: number;
}

export function SpeakAnswer(props: {
  en: string;
  asr: Asr;
  auto: boolean;
  /** Сколько мс прошло с показа задания — для времени ответа. */
  since: () => number;
  onHeard: (r: Spoken) => void;
  /** Распознать не вышло — перейти к самопроверке; why — что сказать человеку (или пусто). */
  onFallback: (why: string) => void;
}) {
  const [state, setState] = useState<'idle' | 'listening' | 'missed'>('idle');
  const alive = useRef(true);
  useEffect(() => {
    if (props.auto) void listen();
    return () => {
      alive.current = false;
      props.asr.cancel();
    };
  }, []);

  async function listen() {
    if (state === 'listening') return;
    const startedAt = props.since();
    setState('listening');
    try {
      const r = await props.asr.listen({ lang: 'en-US', hints: contentWords(props.en) });
      if (!alive.current) return;
      if (!r) return setState('missed');
      const best = r.alternatives.find((a) => checkAnswer(a, props.en).correct);
      props.onHeard({
        correct: !!best,
        heard: best ?? r.text,
        responseMs: startedAt + (r.timing?.onsetMs ?? 0),
      });
    } catch (e) {
      if (!alive.current) return;
      const off = e instanceof Error && e.name === 'RecognitionOff';
      props.onFallback(off ? '' : e instanceof Error ? e.message : String(e));
    }
  }

  if (state === 'listening') {
    return (
      <div>
        <p class={s['listening']} data-testid="listening">
          🎤 Слушаю — говорите
        </p>
        <button
          type="button"
          class={s['btn']}
          data-testid="self-check"
          onClick={() => {
            props.asr.cancel();
            props.onFallback('');
          }}
        >
          Проверю себя сам
        </button>
      </div>
    );
  }
  return (
    <div>
      {state === 'missed' && (
        <p class={s['meta']} data-testid="missed">
          Не услышал. Скажите ещё раз — погромче или ближе к телефону.
        </p>
      )}
      <button
        type="button"
        class={`${s['primary']} ${s['big']}`}
        data-testid="speak"
        onClick={() => void listen()}
      >
        🎤 {state === 'missed' ? 'Ещё раз' : 'Сказать'}
      </button>
      <button
        type="button"
        class={s['btn']}
        data-testid="self-check"
        onClick={() => props.onFallback('')}
      >
        Проверю себя сам
      </button>
    </div>
  );
}
