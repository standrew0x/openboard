"""Openboard speech to text with Whisper. Runs on this computer only and never downloads anything.

Reads one JSON request per line on stdin ({"id", "audio", "done"}, audio being
base64 16-bit 16 kHz mono sound) and answers with one JSON line on stdout.
A small model writes the live words; a larger one, when the graphics card can run
it, writes the finished sentences.
Usage: speech_worker.py SETUP_JSON
"""
import base64
import json
import os
import sys
import threading

os.environ["HF_HUB_OFFLINE"] = "1"
setup = json.loads(sys.argv[1])
if setup.get("packages"):
    sys.path.insert(0, setup["packages"])
if setup.get("cuda"):
    os.environ["PATH"] = setup["cuda"] + os.pathsep + os.environ.get("PATH", "")
sys.stdin.reconfigure(encoding="utf-8")
sys.stdout.reconfigure(encoding="utf-8")
RATE = 16000
# Whisper reads at most 30 seconds at a time, so speech without pauses is still split before that.
SETTLE_AFTER, SETTLE_BY = 7 * RATE, 24 * RATE


def reply(**message):
    print(json.dumps(message, ensure_ascii=False), flush=True)


def load(path, device):
    loaded = WhisperModel(
        path,
        device=device,
        compute_type="int8_float16" if device == "cuda" else "int8",
        cpu_threads=max(2, min(8, (os.cpu_count() or 4) // 2)),
        local_files_only=True,
    )
    # A short trial run proves the graphics card really works, and makes the first words faster.
    list(loaded.transcribe(np.zeros(RATE, np.float32), beam_size=1, language="en", temperature=0)[0])
    return loaded


try:
    import numpy as np
    from faster_whisper import WhisperModel
    from faster_whisper.vad import VadOptions, get_speech_timestamps

    device = "cpu"
    if setup.get("cuda"):
        try:
            quick, device = load(setup["small"], "cuda"), "cuda"
        except Exception:
            pass
    if device == "cpu":
        quick = load(setup["small"], "cpu")
    accurate = quick
except Exception as error:
    reply(ready=False, error=str(error))
    sys.exit(1)


def load_accurate():
    """The larger model joins once it is ready, so the first words do not wait for it."""
    global accurate
    try:
        larger = load(setup["large"], "cuda")
        if device == "cuda":
            accurate = larger
    except Exception:
        pass


def words(sound, careful):
    if len(sound) < RATE // 4:
        return ""
    # The token limit and short retry list stop a garbled sound from holding up the live words.
    segments, _ = (accurate if careful else quick).transcribe(
        sound,
        beam_size=5 if careful else 1,
        temperature=[0, 0.4] if careful else 0,
        max_new_tokens=220,
        vad_filter=True,
        condition_on_previous_text=False,
        language="en",
    )
    lines, last_end = [[]], None
    for segment in segments:
        if last_end is not None and segment.start - last_end > 2:
            lines.append([])
        lines[-1].append(segment.text.strip())
        last_end = segment.end
    return "\n".join(" ".join(line) for line in lines if line)


def split_point(sound):
    """Where the sound so far can be finished for good: the middle of the latest real pause."""
    speech = get_speech_timestamps(sound, VadOptions(min_silence_duration_ms=350, speech_pad_ms=60))
    if not speech:
        # Nothing but silence: keep the last second in case a word is just starting.
        return max(0, len(sound) - RATE), False
    if len(sound) < SETTLE_AFTER:
        return 0, True
    pauses = [(a["end"], b["start"]) for a, b in zip(speech, speech[1:])]
    if len(sound) - speech[-1]["end"] > RATE * 0.7:
        pauses.append((speech[-1]["end"], len(sound)))
    pauses = [p for p in pauses if RATE * 3 < p[0] <= SETTLE_BY]
    if pauses:
        start, end = pauses[-1]
        return (start + end) // 2, True
    if len(sound) < SETTLE_BY:
        return 0, True
    # No pause at all: cut at the quietest moment of the later part.
    block = RATE // 20
    part = np.abs(sound[SETTLE_AFTER:SETTLE_BY])
    levels = part[: len(part) // block * block].reshape(-1, block).mean(axis=1)
    return SETTLE_AFTER + int(np.argmin(levels)) * block + block // 2, True


def answer(sound, done):
    settled, used = [], 0
    while True:
        rest = sound[used:]
        cut, spoken = split_point(rest)
        # When finishing, everything left is written carefully; short remains need no further splitting.
        if done and (not cut or not spoken or len(rest) <= SETTLE_BY):
            cut, spoken = len(rest), True
        if not cut:
            break
        if spoken:
            settled.append(words(rest[:cut], True))
        used += cut
        if used >= len(sound) or not done:
            break
    return {
        "settled": " ".join(text for text in settled if text),
        "used": used,
        "open": "" if done else words(sound[used:], False),
    }


reply(ready=True, device=device)
if device == "cuda" and setup.get("large"):
    threading.Thread(target=load_accurate, daemon=True).start()
for line in sys.stdin:
    request = {}
    try:
        request = json.loads(line)
        sound = np.frombuffer(base64.b64decode(request["audio"]), np.int16).astype(np.float32) / 32768
        try:
            result = answer(sound, request["done"])
        except RuntimeError:
            if device != "cuda":
                raise
            # The graphics card can run out of memory when other apps need it.
            device = "cpu"
            quick = accurate = load(setup["small"], "cpu")
            result = answer(sound, request["done"])
        reply(id=request["id"], **result)
    except Exception as error:
        reply(id=request.get("id"), error=str(error))
