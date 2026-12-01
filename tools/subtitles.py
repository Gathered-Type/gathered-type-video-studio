#!/usr/bin/env python3
"""Use Subtle word timings and presets to produce Gladframe subtitle exports."""

import argparse
import hashlib
import importlib
import io
import json
import math
import os
import platform
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
import wave
from fractions import Fraction
from pathlib import Path
from types import SimpleNamespace

import subtitle_khmer
import subtitle_scribe
import subtitle_vad

if os.name != "nt":
    import fcntl

TOOLS = Path(__file__).resolve().parent
REVISION = "49a5c05558f2fd8e25a4acaa1783dba11536d0ec"
CACHE = Path(os.environ.get("GLADFRAME_SUBTITLE_CACHE", Path.home() / ".cache" / "gladframe" / "subtitles")).expanduser().resolve()
INSTALL = CACHE / (REVISION + "-native-1")
PRESETS = {"bottom", "karaoke", "cinema"}
CAPTION_MODES = ("standard", "pauses", "clean")
PAUSE_MS = 600
UPSTREAM_SCRIPTS = {"cuts.py", "emphasis.py", "group.py", "spoken_numbers.py", "transcribe.py"}
FONT_REVISION = "3be84ecb1cb6f259e6766badc72d86fcb28f5232"
FONT_BASE = f"https://raw.githubusercontent.com/google/fonts/{FONT_REVISION}/ofl/notosanskhmer"
UNSPACED = re.compile(
    r"[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u19e0-\u19ff"
    r"\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\U00020000-\U000323af]"
)
LOCAL_INPUT = ["-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,webm,avi"]
OUTPUTS = ("output.mp4", "output.srt", "output.words.json")


def run(args, **kwargs):
    return subprocess.run([str(arg) for arg in args], check=True, **kwargs)


def download(url, sha):
    with urllib.request.urlopen(url, timeout=60) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != sha:
        raise ValueError(f"Downloaded file failed its integrity check: {url}")
    return data


def python_for(directory):
    return directory / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def use_mlx():
    return sys.platform == "darwin" and platform.machine() == "arm64"


def setup(backend=None):
    CACHE.mkdir(parents=True, exist_ok=True)
    with (CACHE / ".setup.lock").open("a") as lock:
        if os.name != "nt":
            fcntl.flock(lock, fcntl.LOCK_EX)
        if not INSTALL.is_dir():
            install()
        if backend:
            install_backend(backend)
    print(f"Subtitle tools are ready in {INSTALL}", flush=True)


def install():
    for command in ("node", "ffmpeg", "ffprobe"):
        if not shutil.which(command):
            raise ValueError(f"Install {command} and add it to PATH before setting up subtitles.")
    with tempfile.TemporaryDirectory(dir=CACHE) as temporary:
        root = Path(temporary) / INSTALL.name
        source = download(
            f"https://codeload.github.com/0xpratzyy/subtle/tar.gz/{REVISION}",
            "2b73faa574cd24211ba5e28c7930a85e4fc83aada394b1d757d9f1446751935f",
        )
        with tarfile.open(fileobj=io.BytesIO(source), mode="r:gz") as archive:
            for member in archive.getmembers():
                relative = Path(member.name).parts[1:]
                if not relative or member.isdir():
                    continue
                if relative[0] not in {"scripts", "styles", "fonts", "LICENSE", "THIRD_PARTY.md"}:
                    continue
                if relative[0] == "scripts" and (len(relative) != 2 or relative[1] not in UPSTREAM_SCRIPTS):
                    continue
                if relative[0] == "styles" and (len(relative) != 2 or Path(relative[1]).stem not in PRESETS):
                    continue
                if not member.isfile() or ".." in relative:
                    raise ValueError("Unexpected entry in the Subtle source archive.")
                path = root.joinpath(*relative)
                path.parent.mkdir(parents=True, exist_ok=True)
                with archive.extractfile(member) as contents, path.open("wb") as destination:
                    shutil.copyfileobj(contents, destination)
        (root / "fonts" / "NotoSansKhmer-wght.ttf").write_bytes(download(
            f"{FONT_BASE}/NotoSansKhmer%5Bwdth%2Cwght%5D.ttf", "f37a8431a0c5d5ed2f81a767417546aca576a81fb7eff9c924d46aecf828f2ca",
        ))
        (root / "fonts" / "OFL-NotoSansKhmer.txt").write_bytes(download(f"{FONT_BASE}/OFL.txt", "be0407f060aea48787ff9e75d8d3aedef70aef113b3ce9aca26fdaacd10b1870"))
        publish_install(root, INSTALL)


def publish_install(source, destination):
    try:
        source.rename(destination)
    except OSError:
        if not destination.is_dir():
            raise


def backend_venv(backend):
    return INSTALL / ("venv" if backend == "multilingual" else "whispercpp-venv")


def install_backend(backend):
    destination = backend_venv(backend)
    if destination.is_dir():
        return
    if backend == "khmer":
        package = "pywhispercpp==1.5.1"
    else:
        package = "mlx-whisper==0.4.3" if use_mlx() else "faster-whisper==1.2.1"
    interpreter = os.environ.get("GLADFRAME_SUBTITLE_SETUP_PYTHON") or shutil.which("python3.12") or sys.executable
    with tempfile.TemporaryDirectory(dir=INSTALL) as temporary:
        venv = Path(temporary) / destination.name
        run([interpreter, "-m", "venv", venv])
        run([python_for(venv), "-m", "pip", "install", package])
        publish_install(venv, destination)
    run([python_for(destination), "-m", "pip", "--version"], capture_output=True, text=True)


def install_khmer_model():
    models = CACHE / "models" / subtitle_khmer.REVISION
    models.mkdir(parents=True, exist_ok=True)
    model = models / subtitle_khmer.FILENAME
    with (models / ".download.lock").open("a") as lock:
        if os.name != "nt":
            fcntl.flock(lock, fcntl.LOCK_EX)
        if not model.is_file():
            subtitle_khmer.download_model(model)
        attribution = model.with_suffix(".txt")
        if not attribution.is_file():
            attribution.write_text(subtitle_khmer.ATTRIBUTION, encoding="utf-8")
    return model


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def metadata(video):
    result = run([
        "ffprobe", "-v", "error", *LOCAL_INPUT, "-select_streams", "V:0", "-show_entries",
        "stream=width,height,avg_frame_rate,r_frame_rate:stream_side_data=rotation:format=duration",
        "-of", "json", video,
    ], capture_output=True, text=True)
    probe = json.loads(result.stdout)
    streams = probe.get("streams", [])
    if not streams:
        raise ValueError("The input does not contain a video stream.")
    stream = streams[0]
    width, height = stream["width"], stream["height"]
    rotation = next((side["rotation"] for side in stream.get("side_data_list", []) if "rotation" in side), 0)
    if abs(rotation) % 180 == 90:
        width, height = height, width
    fps = 30
    for candidate in (stream.get("avg_frame_rate"), stream.get("r_frame_rate")):
        try:
            rate = float(Fraction(candidate))
        except (TypeError, ValueError, ZeroDivisionError):
            continue
        if 0 < rate <= 240:
            fps = rate
            break
    duration = float(probe.get("format", {}).get("duration", 0))
    if not math.isfinite(duration) or duration <= 0 or width < 2 or height < 2:
        raise ValueError("The video must have a readable duration and frame size.")
    return {"width": width, "height": height, "fps": fps, "durationMs": round(duration * 1000)}


def upstream(name):
    sys.path.insert(0, str(INSTALL / "scripts"))
    return importlib.import_module(name)


def transcribe(wav, language):
    engine = upstream("transcribe")
    backend = "mlx" if use_mlx() else "faster"
    default_model = engine.DEFAULT_MODEL if backend == "mlx" else engine.FASTER_MODEL
    model = os.environ.get("SUBTLE_MODEL") or default_model
    if backend == "mlx":
        model = engine.MLX_MODELS.get(model, model)
    options = SimpleNamespace(model=model, whisper_lang=language, device="auto", compute_type="auto", vad=True)
    whisper = engine.run_mlx if backend == "mlx" else engine.run_faster
    segments, detected = whisper(wav, options, [])
    actual_language = language or detected or "und"
    runs = []
    for segment in segments:
        words = []
        unspaced = any(UNSPACED.search(token["word"]) for token in segment)
        for item in segment:
            raw = item["word"]
            if not raw.strip() and not (unspaced and raw):
                continue
            start = max(0, round(item["start"] * 1000))
            end = max(start, round(item["end"] * 1000))
            text = raw if unspaced else raw.strip()
            if words and not unspaced and not raw[0].isspace() and re.match(r"^[\w,.'’%-]", text):
                words[-1]["text"] += text
                words[-1]["endMs"] = end
            else:
                words.append({"text": text, "startMs": start, "endMs": end, "prob": round(item["probability"], 3)})
        runs.append(words)
    return word_data(runs, actual_language, model, backend)


def word_data(runs, language, model, backend):
    words = json.loads(run(["node", TOOLS / "subtitle-segments.mjs"],
                          input=json.dumps({"runs": runs, "language": language}), capture_output=True, text=True).stdout)
    return {"version": 1, "language": language, "model": model, "backend": backend, "words": words}


def render_transcript(wav, work, language, setup_if_needed, speech_ranges=None):
    is_khmer = language == "km" and not os.environ.get("SUBTLE_MODEL")
    has_cli = is_khmer and shutil.which("whisper-cli")
    backend = "khmer" if is_khmer else "multilingual"
    interpreter = Path(sys.executable) if has_cli else python_for(backend_venv(backend))
    if not interpreter.is_file():
        if not setup_if_needed:
            raise ValueError("Set up the speech backend first with python3 tools/subtitles.py --setup "
                             f"--language {language or 'auto'}.")
        report_phase("setup")
        setup(backend)
    report_phase("transcribe")
    model = ["--khmer-model", install_khmer_model()] if is_khmer else []
    if is_khmer and speech_ranges is not None:
        ranges_path = work / "speech.json"
        write_json(ranges_path, speech_ranges)
        model.extend(["--speech-ranges", ranges_path])
    run([interpreter, __file__, "--transcribe-wav", wav, "--output-dir", work,
         "--language", language or "auto", *model], capture_output=True, text=True)


def validate_words(data, duration):
    if not isinstance(data, dict) or not isinstance(data.get("words"), list):
        raise ValueError("The transcript must contain a words array.")
    if data.get("language") is not None and not isinstance(data["language"], str):
        raise ValueError("Transcript language must be a language code.")
    previous = -1
    for word in data["words"]:
        if not isinstance(word, dict) or not isinstance(word.get("text"), str) or not word["text"].strip():
            raise ValueError("Each transcript word needs nonempty text.")
        if "\n" in word["text"] or "\r" in word["text"]:
            raise ValueError("Keep each transcript word on one line.")
        if "spaceBefore" in word and type(word["spaceBefore"]) is not bool:
            raise ValueError("spaceBefore must be true or false.")
        if "fillerOverride" in word and word["fillerOverride"] not in ("hide", "keep"):
            raise ValueError("A filler override must be hide or keep.")
        if any(type(word.get(key)) not in (float, int) or not math.isfinite(word[key]) for key in ("startMs", "endMs")):
            raise ValueError("Word timing must be numeric milliseconds.")
        start, end = word["startMs"], word["endMs"]
        if start < 0 or start < previous or end < start or end > duration + 1000:
            raise ValueError("Word timing must be ordered and within the video.")
        previous = start


def caption_speech_ranges(wav, duration, setup_if_needed):
    spans = []
    for begin, end in subtitle_vad.detect_speech(wav, CACHE, setup_if_needed=setup_if_needed):
        begin, end = max(0, round(begin * 1000)), min(duration, round(end * 1000))
        if begin >= end:
            continue
        if spans and begin - spans[-1][1] < PAUSE_MS:
            spans[-1][1] = end
        else:
            spans.append([begin, end])
    return spans


def speech_word_groups(words, ranges):
    """Keep words within one voiced interval and split on gaps between retained words."""
    groups = []
    index = 0
    previous_span = None
    for word in words:
        start = round(word["startMs"])
        end = max(start + 1, round(word["endMs"]))
        while index < len(ranges) and ranges[index][1] <= start:
            index += 1
        # A recognizer can stretch a word across a pause. Place it on the side
        # with more speech, keeping the original text exactly once.
        best = None
        overlap = 0
        i = index
        while i < len(ranges) and ranges[i][0] < end:
            left, right = max(start, ranges[i][0]), min(end, ranges[i][1])
            if right - left > overlap:
                overlap = right - left
                best = (i, left, right)
            i += 1
        if best is None:
            continue
        span, left, right = best
        if groups and left < groups[-1][-1]["startMs"]:
            # Overlapping recognizer timings can put a shorter word behind a
            # preceding stretched word. Keep transcript order on the timeline.
            left = groups[-1][-1]["startMs"]
            if left >= right:
                continue
        if previous_span != span or left - groups[-1][-1]["endMs"] >= PAUSE_MS:
            groups.append([])
        groups[-1].append({**word, "startMs": left, "endMs": right})
        previous_span = span
    return groups


def classify_fillers(data, library_path):
    # The exported snapshot lets a corrected timing file reproduce the same
    # result from the CLI. Editor jobs always provide the current library.
    library = read_json(library_path) if library_path else None
    if library_path and not isinstance(library, dict):
        raise ValueError("The filler library must map language codes to lists of phrases.")
    saved = data.get("fillerPhrases", [])
    if library or (library is None and saved) or any("fillerOverride" in w for w in data["words"]):
        payload = {"words": data["words"], "language": data["language"], "library": library, "savedPhrases": saved}
        result = json.loads(run(["node", TOOLS / "subtitle-fillers.mjs"], input=json.dumps(payload, ensure_ascii=False),
                                capture_output=True, text=True).stdout)
        data["fillerPhrases"] = result["phrases"]
        for word, hidden in zip(data["words"], result["hidden"]):
            word["hiddenAsFiller"] = hidden
    else:
        data["fillerPhrases"] = []
        for word in data["words"]:
            word["hiddenAsFiller"] = False


def visible_filler_groups(groups):
    """Split at each hidden occurrence without removing it from the editable transcript."""
    visible = []
    for group in groups:
        start = 0
        resume = 0
        for i in range(len(group) + 1):
            following = group[i] if i < len(group) else None
            if following is not None and not following["hiddenAsFiller"]:
                continue
            phrase = []
            for word in group[start:i]:
                begin = max(resume, round(word["startMs"]))
                end = max(round(word["endMs"]), round(word["startMs"]) + 1)
                if following is not None:
                    end = min(end, round(following["startMs"]))
                if begin < end:
                    phrase.append({**word, "startMs": begin, "endMs": end})
            if phrase:
                visible.append(phrase)
            if following is not None:
                resume = max(resume, round(following["endMs"]))
            start = i + 1
    return visible


def caption_project(data, style, speech_groups=None):
    group = upstream("group")
    source = data["source"]
    language = data.get("language")
    pages = []
    limits = []
    for phrase in [data["words"]] if speech_groups is None else speech_groups:
        words = group.clean_words(phrase, numbers="off", language=language)
        batch = group.group_pages(words, style.get("page", {}), source["fps"], source["width"] > source["height"], language=language)
        pages.extend(batch)
        if batch and speech_groups is not None:
            limits.append((batch, phrase[0]["startMs"], max(w["endMs"] for w in phrase)))
    spacing = {round(word["startMs"]): word["spaceBefore"] for word in data["words"] if "spaceBefore" in word}
    for page in pages:
        page["endMs"] = min(page["endMs"], source["durationMs"])
        for word in page["words"]:
            if word["startMs"] in spacing:
                word["spaceBefore"] = spacing[word["startMs"]]
    pages = [page for page in pages if page["startMs"] < page["endMs"]]
    group.rule_picks(pages, "auto", [], language)
    captions = {"version": 1, "video": source, "style": style["name"], "language": language, "pages": pages}
    group.finalise(captions, style)
    # Presets snap and extend pages for readability. Constrain them after all
    # styling so that neither the overlay nor the SRT bridges a removed pause.
    for batch, begin, end in limits:
        for page in batch:
            page["startMs"] = max(page["startMs"], begin)
            page["endMs"] = min(page["endMs"], end)
    for page in pages:
        page["endMs"] = min(page["endMs"], source["durationMs"])
    captions["pages"] = [page for page in pages if page["startMs"] < page["endMs"]]
    return captions


def contains_audio(wav):
    with wave.open(str(wav), "rb") as audio:
        while chunk := audio.readframes(audio.getframerate()):
            if chunk.strip(b"\0"):
                return True
    return False


def extract_audio(video, wav):
    audio_stream = run(["ffprobe", "-v", "error", *LOCAL_INPUT, "-select_streams", "a:0", "-show_entries",
                        "stream=index", "-of", "csv=p=0", video], capture_output=True, text=True)
    if not audio_stream.stdout.strip():
        raise ValueError("The video has no audio track to transcribe.")
    run(["ffmpeg", "-v", "error", "-nostdin", *LOCAL_INPUT, "-i", video, "-map", "0:a:0",
         "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav])


def subtitle_text(pages):
    def timestamp(milliseconds):
        hours, remainder = divmod(milliseconds, 3600000)
        minutes, remainder = divmod(remainder, 60000)
        seconds, ms = divmod(remainder, 1000)
        return f"{hours:02d}:{minutes:02d}:{seconds:02d},{ms:03d}"

    cues = []
    for i, page in enumerate(pages, 1):
        lines = {}
        for word in page["words"]:
            line = lines.setdefault(word["line"], [])
            if line:
                previous = line[-1]
                gap = word.get("spaceBefore", not (UNSPACED.search(previous) and UNSPACED.search(word["text"])))
                if gap:
                    line.append(" ")
            line.append(word["text"])
        body = "\n".join("".join(line) for _, line in sorted(lines.items()))
        cues.append(f"{i}\n{timestamp(page['startMs'])} --> {timestamp(page['endMs'])}\n{body}\n")
    return "\n".join(cues)


def report_phase(phase):
    print(f"GLADFRAME_SUBTITLE_PHASE {phase}", flush=True)


def render(video, args):
    if args.style not in PRESETS:
        raise ValueError(f"Unknown subtitle style: {args.style}")
    language = None if args.language in {"auto", "other"} else args.language
    if language and not re.fullmatch(r"[a-z]{2,3}", language):
        raise ValueError("Use auto or a Whisper language code such as en or km.")
    source = metadata(video)
    if not INSTALL.is_dir():
        if not args.setup_if_needed:
            raise ValueError("Set up subtitles first with python3 tools/subtitles.py --setup.")
        report_phase("setup")
        setup()
    style_path = INSTALL / "styles" / f"{args.style}.json"
    destination = args.output_dir.resolve()
    destination.mkdir(parents=True, exist_ok=True)
    style = read_json(style_path)
    with tempfile.TemporaryDirectory(prefix=".subtitle-render-", dir=destination) as temporary:
        work = Path(temporary)
        word_path = work / "output.words.json"
        data = read_json(args.words) if args.words else None
        if args.words:
            validate_words(data, source["durationMs"])
        mode = args.caption_mode or (data or {}).get("captionMode", "standard")
        if mode not in CAPTION_MODES:
            raise ValueError("Unknown caption mode in the timing file.")
        if mode == "clean" and not args.words:
            subtitle_scribe.validate_language(language)
        wav = work / "audio.wav"
        if not args.words or mode != "standard":
            extract_audio(video, wav)
        ranges = None
        if mode != "standard":
            report_phase("detect")
            ranges = caption_speech_ranges(wav, source["durationMs"], args.setup_if_needed)
        if not args.words:
            if ranges == []:
                data = {"language": language or "und", "backend": "silero-vad", "words": []}
            elif mode == "clean":
                report_phase("transcribe")
                data = subtitle_scribe.recognize(wav, language)
            elif mode == "standard" and not contains_audio(wav):
                raise ValueError("The audio track is silent.")
            else:
                render_transcript(wav, work, language, args.setup_if_needed, ranges)
                data = read_json(word_path)
            if not data["words"] and mode == "standard":
                raise ValueError("No speech was detected in the video.")
        report_phase("render")
        validate_words(data, source["durationMs"])
        data["version"] = 1
        data["captionMode"] = mode
        data["source"] = source
        data["language"] = language or data.get("language") or "und"
        speech_groups = None
        if ranges is not None:
            speech_groups = speech_word_groups(data["words"], ranges)
            data["words"] = [word for phrase in speech_groups for word in phrase]
        classify_fillers(data, args.filler_library)
        if any(word["hiddenAsFiller"] for word in data["words"]):
            speech_groups = visible_filler_groups(speech_groups if speech_groups is not None else [data["words"]])
        write_json(word_path, data)
        captions = caption_project(data, style, speech_groups)
        (work / "output.srt").write_text(subtitle_text(captions["pages"]), encoding="utf-8")

        inputs = ["-nostdin", *LOCAL_INPUT, "-i", video]
        output = ["-map", "0:a:0?", "-c:a", "aac", "-c:v", "libx264",
                  "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", work / "output.mp4"]
        pad = "pad=ceil(iw/2)*2:ceil(ih/2)*2"
        if captions["pages"]:
            caption_path = work / "captions.json"
            write_json(caption_path, captions)
            renderer = ["node", TOOLS / "subtitle-overlay.mjs", caption_path, style_path, INSTALL / "fonts"]
            with (work / "renderer.log").open("w+") as diagnostics:
                with subprocess.Popen([str(arg) for arg in renderer], stdout=subprocess.PIPE, stderr=diagnostics) as frames:
                    encode_error = None
                    try:
                        run(["ffmpeg", "-v", "error", *inputs,
                             "-f", "image2pipe", "-framerate", str(source["fps"]), "-c:v", "png", "-i", "pipe:0",
                             "-filter_complex", f"[0:V:0]setpts=PTS-STARTPTS[v];[v][1:v]overlay=eof_action=pass:format=auto,{pad}[out]",
                             "-map", "[out]", *output], stdin=frames.stdout, capture_output=True, text=True)
                    except subprocess.CalledProcessError as error:
                        encode_error = error
                    finally:
                        frames.stdout.close()
                    if frames.wait():
                        diagnostics.seek(0)
                        message = diagnostics.read().strip()
                        if "EPIPE" not in message or not encode_error:
                            raise ValueError(message or "Chrome could not render the subtitle overlay.")
                    if encode_error:
                        raise encode_error
        else:
            run(["ffmpeg", "-v", "error", *inputs, "-map", "0:V:0", "-vf", pad, *output])
        for filename in OUTPUTS:
            (work / filename).replace(destination / filename)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", nargs="?", type=Path)
    parser.add_argument("--setup", action="store_true", help="Install the local subtitle engine.")
    parser.add_argument("--setup-if-needed", action="store_true", help="Install the engine if missing before rendering.")
    parser.add_argument("--output-dir", type=Path)
    parser.add_argument("--language", default="auto")
    parser.add_argument("--style", default="bottom")
    parser.add_argument("--caption-mode", choices=CAPTION_MODES,
                        help="Use local transcription (standard), local pause detection (pauses), or ElevenLabs clean transcription (clean).")
    parser.add_argument("--words", type=Path, help="Use these word timings in place of transcription.")
    parser.add_argument("--filler-library", type=Path, help="JSON mapping language codes to filler phrases for this render.")
    parser.add_argument("--transcribe-wav", type=Path, help=argparse.SUPPRESS)
    parser.add_argument("--khmer-model", type=Path, help=argparse.SUPPRESS)
    parser.add_argument("--speech-ranges", type=Path, help=argparse.SUPPRESS)
    args = parser.parse_args()
    try:
        if args.setup:
            if args.caption_mode in ("pauses", "clean"):
                subtitle_vad.setup(CACHE)
            if args.caption_mode == "clean":
                setup()
            elif args.language == "km" and not os.environ.get("SUBTLE_MODEL"):
                setup(None if shutil.which("whisper-cli") else "khmer")
                install_khmer_model()
            else:
                setup("multilingual")
        elif args.transcribe_wav and args.output_dir:
            if args.khmer_model:
                spans = read_json(args.speech_ranges) if args.speech_ranges else None
                segments, backend = subtitle_khmer.recognize(args.transcribe_wav, args.khmer_model, run, spans)
                data = word_data(segments, "km", subtitle_khmer.MODEL, backend)
                data["timingPrecision"] = "estimated"
            else:
                data = transcribe(args.transcribe_wav, None if args.language == "auto" else args.language)
            write_json(args.output_dir / "output.words.json", data)
        elif args.video and args.output_dir:
            render(args.video.resolve(strict=True), args)
        else:
            parser.error("provide a video and --output-dir, or use --setup")
    except subprocess.CalledProcessError as error:
        diagnostic = error.stderr.strip() if error.stderr else ""
        program = Path(error.cmd[0]).name
        print(diagnostic or f"Subtitles: {program} exited with status {error.returncode}.", file=sys.stderr)
        return 1
    except (OSError, ValueError) as error:
        print(f"Subtitles: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
