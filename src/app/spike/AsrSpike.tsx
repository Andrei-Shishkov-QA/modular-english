import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Asr } from '@ports/asr';
import type { Clock } from '@ports/clock';
import type { Random } from '@ports/random';
import { Page } from '@ui/Page';
import styles from './spike.module.css';

/** Ключ Google в настройках устройства: в бэкап не попадает. */
export const GOOGLE_KEY = 'asr.googleKey';

const PHRASES = [
  'We are not ready.',
  'She needs to call her mom.',
  'Does he need a new plan?',
  'I would like a coffee.',
  'They were busy yesterday.',
  'Can you open the ticket?',
  'I want to check the logs.',
];

/** Слова без регистра и знаков: «Don't» = «dont». Для пробы достаточно. */
export function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function sameWords(said: string, expected: string): boolean {
  return words(said).join(' ') === words(expected).join(' ');
}

interface Try {
  engine: string;
  expected: string;
  heard: string | null;
  ok: boolean;
  sec: number;
  error?: string;
}

/** Открыто ли как приложение с экрана «Домой» (а не во вкладке Safari). */
function standalone(): boolean {
  const w = globalThis as unknown as {
    matchMedia?: (q: string) => { matches: boolean };
    navigator?: { standalone?: boolean };
  };
  return !!(w.matchMedia?.('(display-mode: standalone)').matches || w.navigator?.standalone);
}

interface KeyStore {
  get(): Promise<string | undefined>;
  set(k: string): Promise<void>;
}

/**
 * Скрытая страница проверки распознавания (#/dev/asr, ADR-0019): что понял движок
 * и совпало ли с фразой. Движки сравниваются на одних и тех же фразах.
 */
export function AsrSpike(props: {
  engines: Asr[];
  keyStore: KeyStore;
  random: Random;
  clock: Clock;
}) {
  const { engines, keyStore, random, clock } = props;
  const engineIx = useSignal(0);
  const key = useSignal('');
  const saved = useSignal(false);
  const phrase = useSignal('');
  const busy = useSignal(false);
  const tries = useSignal<Try[]>([]);
  const asr = engines[engineIx.value];

  useEffect(() => {
    void keyStore.get().then((k) => {
      key.value = k ?? '';
      saved.value = !!k;
    });
  }, []);

  async function saveKey() {
    await keyStore.set(key.value.trim());
    saved.value = !!key.value.trim();
  }

  async function go() {
    if (!asr || busy.value) return;
    const expected = random.pick(PHRASES);
    phrase.value = expected;
    busy.value = true;
    const started = clock.monotonic();
    let t: Try;
    try {
      const r = await asr.listen({ lang: 'en-US' });
      const heard = r?.text ?? null;
      const ok = !!r && r.alternatives.some((a) => sameWords(a, expected));
      t = { engine: asr.engine, expected, heard, ok, sec: 0 };
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      t = { engine: asr.engine, expected, heard: null, ok: false, sec: 0, error };
    }
    t.sec = (clock.monotonic() - started) / 1000;
    tries.value = [t, ...tries.value];
    busy.value = false;
  }

  const ok = tries.value.filter((t) => t.ok).length;
  return (
    <Page title="Проверка распознавания">
      <p>
        <a href="#/">← На главную</a>
      </p>
      <p data-testid="asr-mode">
        Открыто: {standalone() ? 'приложение с экрана «Домой»' : 'вкладка браузера'}
      </p>
      <p>
        {engines.map((e, i) => (
          <button
            key={e.engine}
            type="button"
            class={i === engineIx.value ? styles['primary'] : undefined}
            data-testid={`asr-engine-${i}`}
            onClick={() => (engineIx.value = i)}
          >
            {e.engine}
          </button>
        ))}
      </p>
      {asr?.engine.startsWith('Google') && (
        <label class={styles['sens']}>
          Ключ Google (хранится только на этом телефоне){saved.value ? ' — сохранён' : ''}
          <input
            type="password"
            autocomplete="off"
            data-testid="asr-key"
            value={key.value}
            onInput={(e) => {
              key.value = (e.target as HTMLInputElement).value;
              saved.value = false;
            }}
          />
          <button type="button" data-testid="asr-key-save" onClick={saveKey}>
            Сохранить ключ
          </button>
        </label>
      )}
      <button
        type="button"
        class={styles['primary']}
        data-testid="asr-try"
        disabled={busy.value}
        onClick={go}
      >
        {busy.value ? 'Говорите…' : 'Новая фраза'}
      </button>
      <p class={styles['phrase']} data-testid="asr-phrase">
        {busy.value ? phrase.value : ''}
      </p>
      <p data-testid="asr-results">
        Попыток: {tries.value.length} · совпало: {ok}
      </p>
      <ol>
        {tries.value.map((t, i) => (
          <li key={i}>
            {t.ok ? '✓' : '✗'} {t.expected} → {t.error ?? t.heard ?? 'не услышал'} ·{' '}
            {t.sec.toFixed(1)} с · {t.engine}
          </li>
        ))}
      </ol>
    </Page>
  );
}
