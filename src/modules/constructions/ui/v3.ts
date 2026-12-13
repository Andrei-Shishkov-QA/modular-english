import a from './v3.module.css';
import b from './v3card.module.css';

/**
 * Стили экранов v0.3 (ADR-0025) из двух файлов (правило 300 строк) — одним объектом.
 * Через Proxy, а не {...a, ...b}: в тестах модули CSS — Proxy без собственных ключей.
 */
const styles = new Proxy({} as Record<string, string>, {
  get: (_, k: string) => (b as Record<string, string>)[k] ?? (a as Record<string, string>)[k],
});
export default styles;
