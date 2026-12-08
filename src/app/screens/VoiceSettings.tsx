import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Voice } from '@ports/speech';
import { goodVoices, pickVoice } from '@core/speech/voices';
import { Page } from '@ui/Page';
import type { App } from '../boot';
import { VOICE_KEY } from '../modules';
import styles from './Home.module.css';

/**
 * Голос озвучки (ADR-0009): настройка этого устройства, в бэкап не попадает.
 * Показываются только хорошие голоса; без выбора — лучший автоматически.
 */
export function VoiceSettings({ app }: { app: App }) {
  const voices = useSignal<Voice[] | null>(null);
  const chosen = useSignal<string | undefined>(undefined);
  const speech = app.platform.speech;

  useEffect(() => {
    void (async () => {
      chosen.value = await app.core.deviceSettings.get<string>(VOICE_KEY);
      voices.value = speech ? goodVoices(await speech.voices('en')) : [];
    })();
  }, []);

  const choose = (id: string) => {
    chosen.value = id;
    // Пробная фраза — сразу, в том же нажатии: на iPhone ожидание перед озвучкой = тишина.
    const voice = voices.value?.find((v) => v.id === id);
    if (speech && voice) {
      void speech
        .speak('I want to check the logs.', { lang: voice.lang, voiceId: voice.id })
        .catch(() => {});
    }
    void app.core.deviceSettings.set(VOICE_KEY, id);
  };

  const list = voices.value;
  const current = list ? pickVoice(list, chosen.value) : null;
  return (
    <Page title="Голос озвучки">
      <p>
        <a href="#/">← На главную</a>
      </p>
      {list === null && <p>Ищу голоса…</p>}
      {list?.length === 0 && (
        <p class={styles['warn']} data-testid="no-voices">
          Хороших английских голосов на этом устройстве нет — занятия идут без звука. На Windows:
          Параметры → Время и язык → Речь → Добавить голоса → English.
        </p>
      )}
      {list && list.length > 0 && (
        <ul data-testid="voices">
          {list.map((v) => (
            <li key={v.id}>
              <label>
                <input
                  type="radio"
                  name="voice"
                  checked={current?.id === v.id}
                  onChange={() => void choose(v.id)}
                />{' '}
                {v.name} ({v.lang}) {v.offline ? '· работает без интернета' : '· нужен интернет'}
              </label>
            </li>
          ))}
        </ul>
      )}
      <p class={styles['note']}>Нажмите на голос — он скажет пробную фразу.</p>
      <p class={styles['note']} data-testid="recorded-note">
        Фразы курса звучат записанным голосом Google. Голос отсюда читает только фразы с вашими
        словами из DuoCards.
      </p>
    </Page>
  );
}
