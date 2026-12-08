import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Mic, MicSession } from '@ports/mic';
import type { Random } from '@ports/random';
import { limitForSensitivity, meterPos, sensitivityForLimit } from '@shared/onset';
import { Page } from '@ui/Page';
import styles from './spike.module.css';

const PHRASES = [
  'We are not ready.',
  'I want to check the logs.',
  'Does she need a report?',
  'They are going to call the team.',
  'Can you open the ticket?',
];

/** Медиана в секундах, одна цифра после запятой. */
export function medianSec(ms: readonly number[]): string {
  if (ms.length === 0) return '—';
  const s = [...ms].sort((a, b) => a - b);
  const mid = s.length / 2;
  const m =
    s.length % 2
      ? (s[Math.floor(mid)] as number)
      : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
  return (m / 1000).toFixed(1);
}

interface Attempt {
  ms: number | null;
  peak: number;
  limit: number;
}

/** Строка результата: время или «не услышал», и громкость против порога — для настройки. */
export function attemptText(a: Attempt): string {
  const head = a.ms === null ? 'не услышал' : `${(a.ms / 1000).toFixed(2)} с`;
  return `${head} · пик ${a.peak.toFixed(3)} / порог ${a.limit.toFixed(3)}`;
}

/**
 * Скрытая страница проверки микрофона (#/dev/mic, C-91): ловит ли приложение начало
 * речи без кнопки «Сказал» — на iPhone, в приложении с экрана «Домой».
 */
export function MicSpike({ mic, random }: { mic: Mic | undefined; random: Random }) {
  const session = useSignal<MicSession | null>(null);
  const status = useSignal('');
  const level = useSignal(0);
  const phrase = useSignal('');
  const listening = useSignal(false);
  const results = useSignal<Attempt[]>([]);
  const sens = useSignal(5);

  useEffect(() => {
    const id = setInterval(() => (level.value = session.value?.level() ?? 0), 100);
    return () => {
      clearInterval(id);
      session.value?.close();
    };
  }, []);

  async function open() {
    if (!mic) return;
    status.value = 'Включаю микрофон и слушаю фон…';
    const r = await mic.open();
    if (!r.ok) {
      status.value =
        r.reason === 'denied'
          ? 'Доступ к микрофону запрещён. iPhone: Настройки → Safari → Микрофон → «Разрешить».'
          : `Микрофон недоступен: ${r.message}`;
      return;
    }
    session.value = r.session;
    sens.value = sensitivityForLimit(r.session.autoLimit());
    status.value = `Готово. Фон: ${r.session.noiseFloor().toFixed(3)}`;
  }

  async function attempt() {
    const s = session.value;
    if (!s || listening.value) return;
    listening.value = true;
    phrase.value = random.pick(PHRASES);
    const ms = await s.waitForSpeech({ timeoutMs: 8000, limit: limitForSensitivity(sens.value) });
    results.value = [...results.value, { ms, ...s.lastAttempt() }];
    status.value = `Фон: ${s.noiseFloor().toFixed(3)}`;
    listening.value = false;
  }

  const limit = limitForSensitivity(sens.value);
  const heard = level.value >= limit;
  const times = results.value.map((r) => r.ms).filter((x): x is number => x !== null);
  return (
    <Page title="Проверка микрофона">
      <p>
        <a href="#/">← На главную</a>
      </p>
      <p class={styles['note']}>
        Приложение слушает только громкость — ловит момент, когда вы начали говорить. Слова не
        распознаются, ничего не записывается и никуда не отправляется.
      </p>
      {!mic && <p data-testid="mic-unsupported">Этот браузер не даёт микрофон.</p>}
      {mic && !session.value && (
        <button type="button" class={styles['primary']} data-testid="mic-open" onClick={open}>
          Включить микрофон
        </button>
      )}
      <p role="status" data-testid="mic-status">
        {status.value}
      </p>
      {session.value && (
        <>
          <label class={styles['sens']}>
            Чувствительность: {sens.value} из 10
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={sens.value}
              data-testid="mic-sens"
              onInput={(e) => (sens.value = Number((e.target as HTMLInputElement).value))}
            />
          </label>
          <div class={`${styles['meter']} ${heard ? styles['heard'] : ''}`} aria-label="Громкость">
            <div style={{ width: `${meterPos(level.value) * 100}%` }} />
            <span class={styles['mark']} style={{ left: `${meterPos(limit) * 100}%` }} />
          </div>
          <p class={styles['note']} data-testid="mic-heard">
            {heard
              ? 'Слышу голос'
              : 'Скажите что-нибудь: полоска должна заходить за черту. В тишине — не доходить.'}
          </p>
          <button
            type="button"
            class={styles['primary']}
            data-testid="mic-try"
            disabled={listening.value}
            onClick={attempt}
          >
            {listening.value ? 'Говорите…' : 'Новая фраза'}
          </button>
          {phrase.value && (
            <p class={styles['phrase']} data-testid="mic-phrase">
              {listening.value ? phrase.value : ''}
            </p>
          )}
          <p data-testid="mic-results">
            Попыток: {results.value.length} · пойман голос: {times.length} · медиана:{' '}
            {medianSec(times)} с
          </p>
          <ol>
            {results.value.map((r, i) => (
              <li key={i}>{attemptText(r)}</li>
            ))}
          </ol>
        </>
      )}
    </Page>
  );
}
