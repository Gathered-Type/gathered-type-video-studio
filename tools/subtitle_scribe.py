"""Get clean, word-timed subtitles from ElevenLabs Scribe."""

import http.client
import json
import os
import re
import uuid
import wave
from pathlib import Path

from keys import get

MODEL = "scribe_v3"
BACKEND = "scribe"
HOST = "api.elevenlabs.io"
TIMEOUT = 180
MAX_DURATION_SECONDS = 15 * 60 * 60
LANGUAGE_DATA = json.loads(
    (Path(__file__).resolve().parents[1] / "editor" / "app" / "js" / "scribe-languages.json")
    .read_text(encoding="utf-8")
)
SHORT_CODES = LANGUAGE_DATA["codes"]
SCRIBE_CODES = {short: code for code, short in SHORT_CODES.items()}
SCRIBE_CODES.update({code: code for code in SHORT_CODES})
SCRIBE_CODES.update(LANGUAGE_DATA["aliases"])


def validate_language(language):
    if language and language not in SCRIBE_CODES:
        raise ValueError("ElevenLabs Scribe does not support the requested language. "
                         "Choose a supported language or use local transcription.")


def request_transcript(audio, api_key, language):
    fields = {"model_id": MODEL, "timestamps_granularity": "word",
              "no_verbatim": "true", "tag_audio_events": "false"}
    if language:
        fields["language_code"] = SCRIBE_CODES[language]
    boundary = uuid.uuid4().hex
    prefix = "".join(
        f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'
        for name, value in fields.items()
    )
    prefix += (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="audio.wav"\r\n'
               'Content-Type: audio/wav\r\n\r\n')
    prefix = prefix.encode("ascii")
    suffix = f"\r\n--{boundary}--\r\n".encode("ascii")
    length = len(prefix) + os.fstat(audio.fileno()).st_size + len(suffix)

    def body():
        yield prefix
        while chunk := audio.read(128 * 1024):
            yield chunk
        yield suffix

    connection = http.client.HTTPSConnection(HOST, timeout=TIMEOUT)
    try:
        connection.request("POST", "/v1/speech-to-text", body=body(), headers={
            "xi-api-key": api_key,
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            "Content-Length": str(length),
            "Accept": "application/json",
        })
        with connection.getresponse() as response:
            if response.status != 200:
                hint = {
                    400: "Check that Scribe supports the requested language and WAV format.",
                    401: "Check ELEVENLABS_API_KEY and the account's Speech to Text access and credits.",
                    403: "Check the key's Speech to Text permissions.",
                    413: "Try a shorter audio file.",
                    422: "Check that Scribe supports the requested language and WAV format.",
                    429: "Wait before trying again.",
                }.get(response.status, "Check ElevenLabs availability before trying again.")
                raise ValueError(f"ElevenLabs Scribe returned HTTP {response.status}. {hint}")
            return json.load(response)
    except TimeoutError:
        raise ValueError("The ElevenLabs Scribe request timed out.") from None
    except (OSError, http.client.HTTPException):
        raise ValueError("Could not connect to ElevenLabs Scribe.") from None
    except (json.JSONDecodeError, UnicodeDecodeError):
        raise ValueError("ElevenLabs Scribe returned invalid JSON.") from None
    finally:
        connection.close()


def timed_words(document):
    if not isinstance(document, dict) or not isinstance(document.get("words"), list):
        raise ValueError("ElevenLabs Scribe did not return a word timeline.")
    result = []
    space_before = False
    previous_start = -1
    for token in document["words"]:
        if not isinstance(token, dict):
            raise ValueError("ElevenLabs Scribe returned an invalid word.")
        kind = token.get("type")
        if kind == "spacing":
            spacing = token.get("text", " ")
            space_before |= isinstance(spacing, str) and any(char.isspace() for char in spacing)
            continue
        if kind == "audio_event":
            continue
        raw = token.get("text")
        if kind != "word" or not isinstance(raw, str):
            raise ValueError("ElevenLabs Scribe returned an invalid word.")
        text = " ".join(raw.split())
        if not text:
            space_before = True
            continue
        start, end = token.get("start"), token.get("end")
        if any(type(value) not in (int, float) or not 0 <= value <= MAX_DURATION_SECONDS
               for value in (start, end)) or not 0 <= start <= end or start < previous_start:
            raise ValueError("ElevenLabs Scribe returned invalid word timings.")
        result.append({
            "text": text,
            "startMs": round(start * 1000),
            "endMs": round(end * 1000),
            "spaceBefore": bool(result) and (space_before or raw[0].isspace()),
        })
        previous_start = start
        space_before = raw[-1].isspace()
    return result


def recognize(wav, language=None):
    """Transcribe the extracted WAV and return Gladframe's timed words."""
    validate_language(language)
    api_key = get("ELEVENLABS_API_KEY", required=False)
    if not api_key:
        raise ValueError("Set ELEVENLABS_API_KEY in your environment or .env to use ElevenLabs Scribe.")
    if not re.fullmatch(r"[\x21-\x7e]+", api_key):
        raise ValueError("ELEVENLABS_API_KEY contains invalid characters.")
    with Path(wav).open("rb") as audio:
        try:
            with wave.open(audio, "rb"):
                pass
        except (wave.Error, EOFError):
            raise ValueError("ElevenLabs Scribe needs a PCM WAV audio file.") from None
        audio.seek(0)
        document = request_transcript(audio, api_key, language)
    words = timed_words(document)
    detected = document.get("language_code")
    if not isinstance(detected, str) or not re.fullmatch(r"[a-z]{2,3}", detected):
        detected = "und"
    actual_language = language or detected
    return {"version": 1, "language": SHORT_CODES.get(SCRIBE_CODES.get(actual_language), actual_language),
            "model": MODEL, "backend": BACKEND, "words": words}
