// Лимит 300 строк на файл кода (правило 1, C-06, C-39).
// Контент (content/), документы и *.json не считаются.
import { readdirSync, readFileSync, type Dirent } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LIMIT = 300;
export const CODE_DIRS = ['src', 'scripts', 'tests'];
export const CODE_EXT = new Set<string>(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.css']);
const SKIP_DIRS = new Set(['node_modules', 'fixtures']);

/** Число строк: последний перенос строки новую строку не начинает. */
export function countLines(text: string): number {
  if (text === '') return 0;
  const n = text.split('\n').length;
  return text.endsWith('\n') ? n - 1 : n;
}

function* walk(dir: string): Generator<string> {
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) yield* walk(p);
    } else if (CODE_EXT.has(extname(e.name))) {
      yield p;
    }
  }
}

/** Файлы кода длиннее лимита: [{ file, lines }]. */
export interface LongFile {
  file: string;
  lines: number;
}

export function findLongFiles(root: string, dirs = CODE_DIRS, limit = LIMIT): LongFile[] {
  const long: LongFile[] = [];
  for (const d of dirs) {
    for (const file of walk(join(root, d))) {
      const lines = countLines(readFileSync(file, 'utf8'));
      if (lines > limit) long.push({ file: relative(root, file), lines });
    }
  }
  return long;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const long = findLongFiles(process.cwd());
  if (long.length > 0) {
    console.error(`Файлы кода длиннее ${LIMIT} строк (правило 1):`);
    for (const { file, lines } of long) console.error(`  ${file}: ${lines}`);
    process.exit(1);
  }
  console.log(`check-lines: все файлы кода ≤ ${LIMIT} строк`);
}
