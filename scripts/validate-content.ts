// Проверка контента модулей (ADR-0006, ADR-0013): JSON читается, у пакета есть pack.json
// с именем и версией 1.2.3; пакет конструкций проверяется схемами Zod модуля, правилами
// шаблонов и пробной сборкой каждой разновидности; JSON Schema в content/schema/ совпадают
// со схемами Zod (генерирует scripts/gen-content-schema.ts).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePack } from '../src/modules/constructions/engine/validate.ts';
import { jsonSchemas } from './gen-content-schema.ts';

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

/** Сгенерированные JSON Schema не правили руками и не забыли обновить. */
function checkSchemas(contentDir: string, errors: string[]): void {
  for (const [name, schema] of Object.entries(jsonSchemas())) {
    const path = join(contentDir, 'schema', `${name}.schema.json`);
    let text: string;
    try {
      text = readFileSync(path, 'utf8');
    } catch {
      errors.push(`schema/${name}.schema.json: нет файла — запустите npm run gen-content-schema`);
      continue;
    }
    if (text !== schema) {
      errors.push(`schema/${name}.schema.json: устарел — запустите npm run gen-content-schema`);
    }
  }
}

export function validateContent(
  contentDir: string,
  opts: { schemas?: boolean } = {},
): { errors: string[]; warnings: string[]; packs: PackInfo[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const packs: PackInfo[] = [];
  let dirs: string[];
  try {
    dirs = readdirSync(contentDir).filter(
      (d) => d !== 'schema' && statSync(join(contentDir, d)).isDirectory(),
    );
  } catch {
    return { errors: [`Нет папки ${contentDir}`], warnings, packs };
  }
  if (opts.schemas ?? true) checkSchemas(contentDir, errors);
  for (const d of dirs) {
    const dir = join(contentDir, d);
    let files = 0;
    const parsed: { path: string; data: unknown }[] = [];
    for (const f of jsonFiles(dir)) {
      files++;
      try {
        parsed.push({
          path: relative(dir, f).replace(/\\/g, '/'),
          data: JSON.parse(readFileSync(f, 'utf8')),
        });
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
    if (d === 'constructions') {
      const r = validatePack(parsed);
      errors.push(...r.errors.map((e) => `${d}: ${e}`));
      warnings.push(...r.warnings.map((w) => `${d}: ${w}`));
    }
  }
  return { errors, warnings, packs };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { errors, warnings, packs } = validateContent(join(process.cwd(), 'content'));
  for (const p of packs) console.log(`  ${p.pack} v${p.version}: файлов ${p.files}`);
  for (const w of warnings) console.warn(`  предупреждение: ${w}`);
  if (errors.length > 0) {
    console.error('Ошибки контента:');
    for (const e of errors) console.error(`  ${e}`);
    process.exit(1);
  }
  console.log(`validate-content: пакетов ${packs.length}, ошибок нет`);
}
