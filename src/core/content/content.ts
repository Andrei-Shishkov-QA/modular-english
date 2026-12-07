import type { ContentFile, ContentPack, ContentSchema } from '../api';

/**
 * Загрузка пакетов контента (ADR-0006, ADR-0015). Пакет — папка content/<pack>/ с pack.json.
 * Откуда берутся файлы, решает источник: в приложении — файлы, собранные в бандл
 * (bundled.ts, кэшируются сервис-воркером — работают офлайн), в тестах — массив в памяти.
 * Ядро проверяет пакет схемой модуля до init: пакет с ошибкой не запускается.
 */

/** Источник: имя пакета → функция, отдающая его файлы. */
export type PackSource = Readonly<Record<string, () => Promise<ContentFile[]>>>;

export type LoadResult<T> = { ok: true; pack: ContentPack<T> } | { ok: false; errors: string[] };

const SEMVER = /^\d+\.\d+\.\d+$/;

export async function loadPack<T>(
  name: string,
  source: PackSource,
  schema?: ContentSchema<T>,
): Promise<LoadResult<T>> {
  const read = source[name];
  if (!read) return { ok: false, errors: [`Пакет контента «${name}» не найден`] };
  let files: ContentFile[];
  try {
    files = await read();
  } catch (e) {
    return { ok: false, errors: [`Пакет «${name}» не загрузился: ${String(e)}`] };
  }
  const meta = files.find((f) => f.path === 'pack.json')?.data as
    { pack?: unknown; version?: unknown } | undefined;
  if (!meta || meta.pack !== name || typeof meta.version !== 'string') {
    return { ok: false, errors: [`${name}/pack.json: нет имени пакета или версии`] };
  }
  if (!SEMVER.test(meta.version)) {
    return { ok: false, errors: [`${name}/pack.json: версия «${meta.version}» не 1.2.3`] };
  }
  if (!schema) return { ok: true, pack: { pack: name, version: meta.version, data: files as T } };
  const parsed = schema.parse(files);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  return { ok: true, pack: { pack: name, version: meta.version, data: parsed.data } };
}

/**
 * Разложить пути вида `<что угодно>/content/<pack>/<путь>` по пакетам.
 * Папка content/schema — подсказки для редактора, не пакет.
 */
export function groupByPack<L>(
  modules: Readonly<Record<string, L>>,
): Record<string, Map<string, L>> {
  const out: Record<string, Map<string, L>> = {};
  for (const [full, loader] of Object.entries(modules)) {
    const m = /(?:^|\/)content\/([^/]+)\/(.+\.json)$/.exec(full);
    if (!m || m[1] === 'schema') continue;
    const [, pack = '', path = ''] = m;
    (out[pack] ??= new Map()).set(path, loader);
  }
  return out;
}

/** Источник из ленивых загрузчиков JSON (как отдаёт import.meta.glob). */
export function sourceFromLoaders(
  modules: Readonly<Record<string, () => Promise<unknown>>>,
): PackSource {
  const packs = groupByPack(modules);
  const source: Record<string, () => Promise<ContentFile[]>> = {};
  for (const [pack, files] of Object.entries(packs)) {
    source[pack] = async () => {
      const entries = [...files.entries()].sort(([a], [b]) => a.localeCompare(b));
      return Promise.all(entries.map(async ([path, load]) => ({ path, data: await load() })));
    };
  }
  return source;
}
