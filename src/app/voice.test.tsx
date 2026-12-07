import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { createFakeServices } from '@services/fake';
import { createFakeSpeech } from '@services/fake/speech';
import type { Voice } from '@ports/speech';
import { boot } from './boot';
import { VOICE_KEY } from './modules';
import { VoiceSettings } from './screens/VoiceSettings';

const v = (id: string, name: string, lang = 'en-US'): Voice => ({
  id,
  name,
  lang,
  offline: true,
  isDefault: true,
});

describe('экран «Голос озвучки» (ADR-0009)', () => {
  it('только хорошие голоса; выбор сохраняется в настройки устройства и звучит пробной фразой', async () => {
    const speech = createFakeSpeech([
      v('com.apple.speech.synthesis.voice.Bubbles', 'Пузырьки'),
      v('com.apple.voice.compact.en-US.Samantha', 'Samantha'),
      v('com.apple.voice.compact.en-GB.Daniel', 'Daniel', 'en-GB'),
    ]);
    const app = await boot({ ...createFakeServices(), speech }, '0.1.0');
    render(<VoiceSettings app={app} />);
    const radios = await screen.findAllByRole('radio');
    expect(screen.getByTestId('voices').textContent).not.toContain('Пузырьки');
    expect((radios[0] as HTMLInputElement).checked).toBe(true);
    fireEvent.click(radios[1] as HTMLElement);
    await waitFor(async () =>
      expect(await app.core.deviceSettings.get(VOICE_KEY)).toBe(
        'com.apple.voice.compact.en-GB.Daniel',
      ),
    );
    await waitFor(() => expect(speech.spoken.at(-1)?.opts.voiceId).toContain('Daniel'));
  });

  it('без голосов — подсказка, как поставить', async () => {
    const app = await boot({ ...createFakeServices(), speech: undefined }, '0.1.0');
    render(<VoiceSettings app={app} />);
    expect((await screen.findByTestId('no-voices')).textContent).toContain('English');
  });
});
