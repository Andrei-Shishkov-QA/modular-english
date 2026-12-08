import { useSignal } from '@preact/signals';
import type { Asr } from '@ports/asr';
import type { Random } from '@ports/random';
import { Page } from '@ui/Page';
import styles from './spike.module.css';

const PHRASES = [
  'We are not ready.',
  'She needs to call her mom.',
  'Does he need a new plan?',
  'I would like a coffee.',
  'They were busy yesterday.',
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
  expected: string;
  heard: string | null;
  ok: boolean;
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

/**
 * Скрытая страница проверки распознавания (#/dev/asr, ADR-0019): понимает ли телефон
 * сказанную фразу — и в Safari, и в приложении с экрана «Домой».
 */
export function AsrSpike({ asr, random }: { asr: Asr | undefined; random: Random }) {
  const phrase = useSignal('');
  const busy = useSignal(false);
  const tries = useSignal<Try[]>([]);

  async function go() {
    if (!asr || busy.value) return;
    const expected = random.pick(PHRASES);
    phrase.value = expected;
    busy.value = true;
    let t: Try;
    try {
      const r = await asr.listen({ lang: 'en-US' });
      const heard = r?.text ?? null;
      t = { expected, heard, ok: !!r && r.alternatives.some((a) => sameWords(a, expected)) };
    } catch (e) {
      t = { expected, heard: null, ok: false, error: e instanceof Error ? e.message : String(e) };
    }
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
        Открыто: {standalone() ? 'приложение с экрана «Домой»' : 'вкладка браузера'} · движок:{' '}
        {asr ? asr.engine : 'нет'}
      </p>
      {!asr && (
        <p data-testid="asr-unsupported">
          Здесь распознавания нет: браузер его не даёт. Проверьте эту же страницу в Safari.
        </p>
      )}
      {asr && (
        <>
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
                {t.ok ? '✓' : '✗'} {t.expected} → {t.error ?? t.heard ?? 'не услышал'}
              </li>
            ))}
          </ol>
        </>
      )}
    </Page>
  );
}
