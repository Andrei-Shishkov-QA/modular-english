"""Пробная озвучка Google Cloud TTS: одни и те же фразы несколькими голосами.
Ключ — из переменной окружения GOOGLE_TTS_KEY (секрет GitHub), в файлы не попадает."""
import base64, json, os, subprocess, sys, urllib.request, urllib.error

KEY = os.environ["GOOGLE_TTS_KEY"]
PHRASES = ["We are not ready.", "She needs to call her mom.", "Does he need a new plan?",
           "I'd like a coffee, please.", "They were busy yesterday."]
VOICES = ["en-US-Chirp3-HD-Aoede", "en-US-Chirp3-HD-Charon", "en-US-Neural2-F", "en-US-Neural2-J",
          "en-US-Studio-O", "en-US-Wavenet-H", "en-GB-Neural2-A", "en-GB-Chirp3-HD-Charon"]
OUT = "out"
os.makedirs(OUT, exist_ok=True)

def synth(text, voice, path):
    body = {"input": {"text": text}, "voice": {"languageCode": voice[:5], "name": voice},
            "audioConfig": {"audioEncoding": "MP3", "sampleRateHertz": 24000}}
    req = urllib.request.Request("https://texttospeech.googleapis.com/v1/text:synthesize?key=" + KEY,
                                 data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = json.load(r)
    open(path, "wb").write(base64.b64decode(data["audioContent"]))

ok = 0
subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
                "-t", "0.6", "-c:a", "libmp3lame", "-b:a", "64k", "gap.mp3"], check=True)
for v in VOICES:
    parts = []
    try:
        for i, p in enumerate(PHRASES):
            f = f"{v}-{i}.mp3"; synth(p, v, f); parts += [f, "gap.mp3"]
    except urllib.error.HTTPError as e:
        print(f"{v}: ошибка {e.code} {e.read().decode()[:300]}"); continue
    open("list.txt", "w").write("".join(f"file '{x}'\n" for x in parts))
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", "list.txt",
                    "-c:a", "libmp3lame", "-b:a", "64k", f"{OUT}/Google-{v}.mp3"], check=True)
    print(f"{v}: готово"); ok += 1
sys.exit(0 if ok else 1)
