import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import type { ModuleState } from '@core/modules/host';
import { Page } from '@ui/Page';
import type { App } from '../boot';
import { moduleFor } from '../modules';

/** Экран модуля: ядро запускает модуль, модуль рисует себя сам (ADR-0004). */
export function ModuleScreen({ app, id, title }: { app: App; id: string; title: string }) {
  const host = useRef<HTMLDivElement>(null);
  const state = useSignal<ModuleState | null>(null);
  const userId = app.user.value.id;

  useEffect(() => {
    let unmount: (() => void) | undefined;
    let alive = true;
    void moduleFor(app, id).then((s) => {
      if (!alive) return;
      state.value = s;
      if (s.status === 'ready' && host.current) {
        unmount = s.module.mount(host.current, s.ctx, {});
      }
    });
    return () => {
      alive = false;
      unmount?.();
    };
  }, [id, userId]);

  const s = state.value;
  return (
    <Page title={title}>
      <p>
        <a href="#/">← На главную</a>
      </p>
      {s === null && <p>Загрузка…</p>}
      {s?.status === 'inactive' && (
        <div data-testid="module-inactive">
          <p>Модуль сейчас недоступен:</p>
          <ul>
            {s.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
      <div ref={host} data-testid="module-host" />
    </Page>
  );
}
