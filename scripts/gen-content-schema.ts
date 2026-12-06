// Генерирует JSON Schema для редактора из схем Zod модуля конструкций (ADR-0006):
// npm run gen-content-schema. Править content/schema/ руками нельзя — CI сверяет.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { FILE_SCHEMAS } from '../src/modules/constructions/content-schema.ts';

/** Текст каждой схемы — ровно то, что лежит в файле. */
export function jsonSchemas(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, schema] of Object.entries(FILE_SCHEMAS)) {
    const json = z.toJSONSchema(schema, { io: 'input' });
    out[name] = `${JSON.stringify(json, null, 2)}\n`;
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = join(process.cwd(), 'content', 'schema');
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(jsonSchemas())) {
    writeFileSync(join(dir, `${name}.schema.json`), text);
    console.log(`  content/schema/${name}.schema.json`);
  }
}
