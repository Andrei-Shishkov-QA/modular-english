import type { Environment } from './report';

/**
 * Сведения об окружении для отчёта спайка. Это одноразовая диагностика,
 * поэтому здесь (и только в папке spike/) разрешено трогать navigator и matchMedia
 * напрямую — см. исключение в eslint.config.js.
 */
export function readEnvironment(): Environment {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return {
    userAgent: navigator.userAgent,
    online: navigator.onLine,
    standalone: iosStandalone || window.matchMedia('(display-mode: standalone)').matches,
  };
}

export function onOnlineChange(cb: () => void): () => void {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

/** Скопировать текст; на iPhone без разрешения может не сработать — тогда отчёт выделяют вручную. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function stopwatch(): () => number {
  const start = performance.now();
  return () => performance.now() - start;
}
