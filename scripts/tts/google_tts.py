"""Озвучка фраз курса голосом Google при сборке (ADR-0018).

python3 scripts/tts/google_tts.py phrases.json <папка> <голос> [--limit N]
Озвучивает только фразы, которых ещё нет в папке (кэш сборки), — платим один раз.
Пишет manifest.json: ключи фраз, у которых есть запись. Ключ — GOOGLE_TTS_KEY;
без ключа ничего не озвучивает, но manifest собирает из того, что уже есть.
"""
import base64, json, os, sys, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor

phrases_path, out_dir, voice = sys.argv[1], sys.argv[2], sys.argv[3]
key = os.environ.get("GOOGLE_TTS_KEY", "")
phrases = json.load(open(phrases_path))
os.makedirs(out_dir, exist_ok=True)
path = lambda k: os.path.join(out_dir, k + ".mp3")
todo = [p for p in phrases if not os.path.exists(path(p["key"]))]
missing = len(todo)
# Проба: не больше N новых фраз за сборку (Андрей: сначала несколько десятков).
if "--limit" in sys.argv:
    todo = todo[: int(sys.argv[sys.argv.index("--limit") + 1])]
print(f"фраз: {len(phrases)}, уже озвучено: {len(phrases) - missing}, озвучить сейчас: {len(todo)}, "
      f"символов: {sum(len(p['en']) for p in todo)}")


def synth(p):
    body = {"input": {"text": p["en"]}, "voice": {"languageCode": voice[:5], "name": voice},
            "audioConfig": {"audioEncoding": "MP3", "sampleRateHertz": 24000}}
    req = urllib.request.Request(
        "https://texttospeech.googleapis.com/v1/text:synthesize?key=" + key,
        data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    for attempt in range(6):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                audio = base64.b64decode(json.load(r)["audioContent"])
            tmp = path(p["key"]) + ".tmp"
            open(tmp, "wb").write(audio)
            os.replace(tmp, path(p["key"]))
            return None
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 503) and attempt < 5:
                time.sleep(2 ** attempt)
                continue
            return f"{p['en']}: {e.code} {e.read().decode()[:200]}"
        except Exception as e:  # сеть: повторить
            if attempt < 5:
                time.sleep(2 ** attempt)
                continue
            return f"{p['en']}: {e}"


errors = []
if todo and not key:
    print("GOOGLE_TTS_KEY нет — новые фразы не озвучены, их прочитает голос телефона")
elif todo:
    with ThreadPoolExecutor(8) as pool:
        errors = [e for e in pool.map(synth, todo) if e]
for e in errors[:10]:
    print("ошибка:", e)
have = [p["key"] for p in phrases if os.path.exists(path(p["key"]))]
json.dump(have, open(os.path.join(out_dir, "manifest.json"), "w"))
print(f"с записью: {len(have)} из {len(phrases)}, ошибок: {len(errors)}")
# Сборку не роняем: без записи фразу прочитает голос телефона.
