import type { ModuleContext } from '@core/api';

/**
 * Озвучка (ADR-0009): голос выбрало ядро. Без голосов — работаем молча (правило 6)
 * и один раз говорим, почему.
 */
export function speaker(ctx: ModuleContext, onNoVoice: (why: string) => void) {
  let warned = false;
  return (text: string, slow = false) => {
    const speech = ctx.services.speech;
    if (!speech) return;
    speech.speak(text, { lang: 'en', ...(slow ? { rate: SLOW_RATE } : {}) }).catch((e: unknown) => {
      if (warned) return;
      warned = true;
      const reason = (e as { reason?: string }).reason;
      onNoVoice(
        reason === 'no-offline'
          ? 'Без интернета на этом устройстве нет английского голоса. На Windows: Параметры → Время и язык → Речь → Добавить голоса → English.'
          : 'Озвучка не сработала — занятие идёт без звука.',
      );
    });
  };
}

/** Медленно — долгим нажатием на ▶. */
export const SLOW_RATE = 0.7;

export type Say = (text: string, slow?: boolean) => void;
