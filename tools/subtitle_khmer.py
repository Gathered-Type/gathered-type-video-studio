"""Read timed Khmer speech with a local whisper.cpp backend.

Model: iAny / E-KHMER, trained with data from DDD-Cambodia (CC BY-SA 4.0).
https://huggingface.co/sengtha/whisper-base-khmer
"""

import hashlib
import http.client
import json
import re
import shutil
import sys
import urllib.request
import wave
from array import array

MODEL = "sengtha/whisper-base-khmer"
REVISION = "d7da9b014bec98f34074c627ee4a75421460148c"
FILENAME = "ggml-base-khmer-q5_1.bin"
BYTES = 59_707_642
SHA256 = "a4189b0c408af44dbc8726b0eae830882cdf0430f3af145fc8ba4a3fd43068c8"
MODEL_URL = f"https://huggingface.co/{MODEL}/resolve/{REVISION}/{FILENAME}?download=true"
ATTRIBUTION = f"""iAny / E-KHMER Khmer speech recognition model
Model card: https://huggingface.co/{MODEL}/blob/{REVISION}/README.md
Contributors include DDD-Cambodia and iAny community voice contributors.
License: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)
Original quantized weights are used unmodified.
SHA-256: {SHA256}
"""
SPECIAL = re.compile(r"^\[_[A-Z0-9_]+\]$")


def download_model(model):
    part = model.with_suffix(".part")
    if part.exists() and part.stat().st_size > BYTES:
        part.unlink()
    failure = None
    # Keep partial bytes on temporary failures so the current job or next run can resume.
    for _ in range(3):
        offset = part.stat().st_size if part.exists() else 0
        if offset == BYTES:
            break
        headers = {"Range": f"bytes={offset}-"} if offset else {}
        try:
            request = urllib.request.Request(MODEL_URL, headers=headers)
            with urllib.request.urlopen(request, timeout=30) as response:
                if response.status == 206:
                    content_range = response.headers.get("Content-Range", "")
                    if not content_range.startswith(f"bytes {offset}-") or not content_range.endswith(f"/{BYTES}"):
                        raise OSError(f"Unexpected model download range: {content_range}")
                mode = "ab" if response.status == 206 else "wb"
                with part.open(mode) as out:
                    shutil.copyfileobj(response, out, length=128 * 1024)
        except (OSError, http.client.HTTPException) as error:
            failure = error
        if part.exists() and part.stat().st_size == BYTES:
            break
    else:
        reason = f" ({failure})" if failure else ""
        raise ValueError(f"The Khmer model download was interrupted{reason}. Retry to resume it.")

    checksum = hashlib.sha256()
    with part.open("rb") as contents:
        while chunk := contents.read(1024 * 1024):
            checksum.update(chunk)
    if checksum.hexdigest() != SHA256:
        part.unlink()
        raise ValueError("The Khmer model failed its integrity check. Retry to download a clean copy.")
    part.replace(model)


def timed_piece(text, start, end):
    start = max(0, start)
    return {"text": text, "startMs": start, "endMs": max(start, end)}


def split_audio(wav, speech_ranges=None):
    with wave.open(str(wav), "rb") as audio:
        rate = audio.getframerate()
        block = rate // 10
        length = audio.getnframes()
        energy = []
        while raw := audio.readframes(block):
            samples = array("h", raw)
            if sys.byteorder == "big":
                samples.byteswap()
            energy.append(sum(abs(sample) for sample in samples) / len(samples))

        spans = [(0, length)] if speech_ranges is None else [
            (round(begin * rate / 1000), min(length, round(end * rate / 1000))) for begin, end in speech_ranges
        ]
        for first, limit in spans:
            while first < limit:
                start = first // block
                end = (limit + block - 1) // block
                last = limit
                if end - start > 78:
                    # Prefer a quiet boundary within the next 4–7.8 seconds.
                    latest = min(start + 78, end - 25)
                    end = min(range(start + 40, latest + 1),
                              key=lambda i: (sum(energy[i - 1:i + 2]), abs(i - start - 60)))
                    last = end * block
                if speech_ranges is not None or max(energy[start:end]) > 32:
                    audio.setpos(first)
                    path = wav.with_name(f"khmer-{first}.wav")
                    with wave.open(str(path), "wb") as chunk:
                        chunk.setparams(audio.getparams())
                        chunk.writeframes(audio.readframes(last - first))
                    yield path, round(first * 1000 / rate), round(last * 1000 / rate)
                first = last


def cli_transcripts(chunks, model, run):
    for start in range(0, len(chunks), 50):
        batch = chunks[start:start + 50]
        command = ["whisper-cli", "-m", model, "-l", "km", "-bs", "3", "-bo", "3", "-nf", "-ojf"]
        for path, _, _ in batch:
            command += ["-f", path, "-of", path.with_suffix("")]
        run(command, capture_output=True, text=True, errors="replace")
        for path, _, _ in batch:
            yield cli_segments(path.with_suffix(".json"))


def cli_segments(path):
    # Full JSON can contain incomplete UTF-8 inside individual tokens. Preserve
    # the original bytes to reassemble glyphs before passing text to ICU.
    document = json.loads(path.read_bytes().decode("utf-8", "surrogateescape"))
    for segment in document["transcription"]:
        text, offsets = segment["text"], segment["offsets"]
        fallback_text = text.encode("utf-8", "surrogateescape").decode("utf-8", "ignore").replace("\ufffd", "")
        if not fallback_text.strip():
            continue
        fallback = [timed_piece(fallback_text, offsets["from"], offsets["to"])]
        pieces, pending, start = [], bytearray(), None
        previous = -1
        for token in segment.get("tokens", []):
            raw = token["text"]
            if SPECIAL.fullmatch(raw):
                continue
            timing = token["offsets"]
            if timing["from"] < previous or timing["to"] < timing["from"]:
                break
            previous = timing["from"]
            if start is None:
                start = timing["from"]
            pending.extend(raw.encode("utf-8", "surrogateescape"))
            try:
                complete = pending.decode("utf-8").replace("\ufffd", "")
            except UnicodeDecodeError:
                continue
            if complete:
                pieces.append(timed_piece(complete, start, timing["to"]))
            pending.clear()
            start = None
        else:
            if pieces and not pending and "".join(piece["text"] for piece in pieces).strip() == fallback_text.strip():
                yield pieces
                continue
        yield fallback


def binding_transcripts(chunks, model):
    from pywhispercpp.model import Model

    engine = Model(str(model), params_sampling_strategy=1, language="km", beam_search={"beam_size": 3, "patience": -1.0},
                   greedy={"best_of": 3}, temperature_inc=0.0, print_progress=False, print_realtime=False)
    for path, _, _ in chunks:
        yield [
            [timed_piece(segment.text.replace("\ufffd", ""), segment.t0 * 10, segment.t1 * 10)]
            for segment in engine.transcribe(str(path)) if segment.text.replace("\ufffd", "").strip()
        ]


def recognize(wav, model, run, speech_ranges=None):
    use_cli = bool(shutil.which("whisper-cli"))
    backend = "whisper.cpp" if use_cli else "pywhispercpp"
    chunks = list(split_audio(wav, speech_ranges))
    if not chunks:
        return [], backend
    transcripts = cli_transcripts(chunks, model, run) if use_cli else binding_transcripts(chunks, model)
    bounded = []
    for (_, offset, chunk_end), transcript in zip(chunks, transcripts):
        duration = chunk_end - offset
        for words in transcript:
            start, end = words[0]["startMs"], max(word["endMs"] for word in words)
            if start >= duration:
                continue
            # Fit padding-derived timings to the actual span of each audio chunk.
            scale = min(1, (duration - start) / max(1, end - start))
            for word in words:
                for field in ("startMs", "endMs"):
                    word[field] = offset + start + round((word[field] - start) * scale)
            bounded.append(words)
    return bounded, backend
