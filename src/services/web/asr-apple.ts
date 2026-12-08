import type { Asr, AsrResult } from '@ports/asr';

/**
 * Распознавание Apple/Chrome через Web Speech API (webkitSpeechRecognition).
 * На iPhone, по открытым данным, работает в Safari, но не в приложении с экрана «Домой» —
 * проверяем на странице #/dev/asr (ADR-0019).
 */

interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => RecognitionLike;

function ctor(): RecognitionCtor | undefined {
  const w = globalThis as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

const ERRORS: Record<string, string> = {
  'not-allowed': 'Распознавание запрещено (микрофон или сам сервис недоступен в этом режиме)',
  'service-not-allowed': 'Сервис распознавания недоступен в этом режиме',
  network: 'Нет связи с сервером распознавания',
  'audio-capture': 'Нет доступа к микрофону',
};

export function createAppleAsr(Ctor: RecognitionCtor | undefined = ctor()): Asr {
  let current: RecognitionLike | null = null;
  return {
    engine: 'Apple (Web Speech)',
    isAvailable: () => !!Ctor,
    listen({ lang, timeoutMs = 8000 }) {
      if (!Ctor) return Promise.reject(new Error('Этот браузер не умеет распознавать речь'));
      current?.abort();
      const r = new Ctor();
      current = r;
      r.lang = lang;
      r.interimResults = false;
      r.maxAlternatives = 5;
      r.continuous = false;
      return new Promise<AsrResult | null>((resolve, reject) => {
        let done = false;
        const finish = (v: AsrResult | null, e?: Error) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          if (e) reject(e);
          else resolve(v);
        };
        const timer = setTimeout(() => {
          r.abort();
          finish(null);
        }, timeoutMs);
        r.onresult = (e) => {
          const first = e.results[0];
          const alternatives = first ? Array.from(first, (a) => a.transcript.trim()) : [];
          finish(alternatives.length ? { text: alternatives[0] ?? '', alternatives } : null);
        };
        r.onerror = (e) =>
          e.error === 'no-speech' || e.error === 'aborted'
            ? finish(null)
            : finish(null, new Error(ERRORS[e.error] ?? `Ошибка распознавания: ${e.error}`));
        r.onend = () => finish(null);
        r.start();
      });
    },
    cancel() {
      current?.abort();
      current = null;
    },
  };
}
