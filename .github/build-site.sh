#!/usr/bin/env bash
# Сборка сайта из двух веток (ADR-0022): main → /, beta → /beta/.
# Озвучка фраз (ADR-0018) — общая: одни и те же записи кладутся в обе версии.
set -euo pipefail
rm -rf _site _work && mkdir -p _site _work
voice=en-US-Neural2-F
lists=()

build() { # ветка, папка на сайте, канал
  local ref=$1 out=$2 channel=$3 dir="_work/$1"
  git worktree add --detach "$dir" "origin/$ref" >/dev/null
  (
    cd "$dir"
    npm ci --no-audit --no-fund
    # Озвучка (ADR-0025): то, что звучит в приложении — карточки и примеры, целиком.
    # У старой ветки main нет нового режима: там --first даёт карточки + первые фразы.
    node scripts/tts/list-phrases.ts --first > "../$ref-phrases.json"
    VITE_CHANNEL=$channel npm run build
  )
  mkdir -p "$out" && cp -a "$dir/dist/." "$out/"
  lists+=("_work/$ref-phrases.json")
}

build main _site main
if git rev-parse --verify -q origin/beta >/dev/null; then build beta _site/beta beta; fi

# Общий список фраз обеих версий (без повторов) — одна озвучка, один manifest.
python3 - "${lists[@]}" > _work/phrases.json <<'PY'
import json, sys
seen, out = set(), []
for f in sys.argv[1:]:
    for p in json.load(open(f)):
        if p['key'] not in seen: seen.add(p['key']); out.append(p)
json.dump(out, sys.stdout)
PY
python3 scripts/tts/google_tts.py _work/phrases.json ".tts-cache/$voice" "$voice"

python3 - "$voice" <<'PY'
import json, os, shutil, sys
voice = sys.argv[1]
src = f'.tts-cache/{voice}/'
keys = json.load(open(src + 'manifest.json')) if os.path.exists(src + 'manifest.json') else []
for site in ['_site/', '_site/beta/']:
    if not os.path.isdir(site): continue
    dst = f'{site}audio/{voice}/'
    os.makedirs(dst, exist_ok=True)
    for k in keys: shutil.copy(src + k + '.mp3', dst + k + '.mp3')
    json.dump(keys, open(dst + 'manifest.json', 'w'))
    print(site, 'записей:', len(keys))
PY
touch _site/.nojekyll
