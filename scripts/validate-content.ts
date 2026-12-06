// Проверка контента модулей (ADR-0006). Шаг 2: пакет пустой, проверяется только
// то, что уже можно проверить: JSON читается, у каждого пакета есть pack.json
// с именем и версией 1.2.3. Схемы Zod и остальные проверки ADR-0006 — шаги 5–6.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SEMVER = /^\d+\.\d+\.\d+$/;

function* jsonFiles(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'schema') yield* jsonFiles(p);
    } else if (e.name.endsWith('.json')) yield p;
  }
}

export interface PackInfo {
  pack: string;
  version: unknown;
  files: number;
}

export function validateContent(contentDir: string): { errors: string[]; packs: PackInfo[] } {
  const errors: string[] = [];
  const packs: PackInfo[] = [];
  let dirs: string[];
  try {
    dirs = readdirSync(contentDir).filter(
      (d) => d !== 'schema' && statSync(join(contentDir, d)).isDirectory(),
    );
  } catch {
    return { errors: [`Нет папки ${contentDir}`], packs };
  }
  for (const d of dirs) {
    const dir = join(contentDir, d);
    let files = 0;
    for (const f of jsonFiles(dir)) {
      files++;
      try {
        JSON.parse(readFileSync(f, 'utf8'));
      } catch (e) {
        errors.push(
          `${relative(contentDir, f)}: не читается как JSON (${e instanceof Error ? e.message : e})`,
        );
      }
    }
    let pack: { pack?: unknown; version?: unknown };
    try {
      pack = JSON.parse(readFileSync(join(dir, 'pack.json'), 'utf8'));
    } catch {
      errors.push(`${d}: нет pack.json или он не читается`);
      continue;
    }
    if (pack.pack !== d) errors.push(`${d}/pack.json: поле pack должно быть "${d}"`);
    if (typeof pack.version !== 'string' || !SEMVER.test(pack.version))
      errors.push(`${d}/pack.json: version должна быть вида 1.2.3`);
    packs.push({ pack: d, version: pack.version, files });
  }
  return { errors, packs };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { errors, packs } = validateContent(join(process.cwd(), 'content'));
  for (const p of packs) console.log(`  ${p.pack} v${p.version}: файлов ${p.files}`);
  if (errors.length > 0) {
    console.error('Ошибки контента:');
    for (const e of errors) console.error(`  ${e}`);
    process.exit(1);
  }
  console.log(`validate-content: пакетов ${packs.length}, ошибок нет`);
}
