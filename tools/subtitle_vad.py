"""Detect speech with the Silero VAD model (MIT, copyright Silero Team)."""

import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import wave
from pathlib import Path

if os.name != "nt":
    import fcntl

REVISION = "7e30209a3e901f9842f81b225f3e93d8199902b1"
BASE_URL = f"https://raw.githubusercontent.com/snakers4/silero-vad/{REVISION}"
MODEL_NAME = "silero_vad.onnx"
MODEL_HASH = "1a153a22f4509e292a94e67d6f9b85e8deb25b4988682b7e174c65279d8788e3"
LICENSE_HASH = "2e63e9a38b6e8fc0c7bc37ce174caca1862870856c6daf5697cfb785e925520b"
RATE = 16000
FRAME = 512
CONTEXT = 64
START_THRESHOLD = 0.5
END_THRESHOLD = 0.35
MIN_SPEECH = RATE * 150 // 1000
MIN_SILENCE = RATE * 250 // 1000
PADDING = RATE * 60 // 1000


def runtime_root(cache):
    return cache / "vad" / (REVISION + "-2")


def runtime_python(root):
    return root / "venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def runtime_ready(root):
    return runtime_python(root).is_file() and (root / MODEL_NAME).is_file()


def download(url, destination, checksum):
    with urllib.request.urlopen(url, timeout=30) as response:
        data = response.read(4 * 1024 * 1024)
    if hashlib.sha256(data).hexdigest() != checksum:
        raise ValueError(f"Silero VAD download failed its integrity check: {destination.name}.")
    destination.write_bytes(data)


def setup(cache):
    """Install the optional VAD during subtitle setup or the first clean-cut job."""
    root = runtime_root(cache)
    root.parent.mkdir(parents=True, exist_ok=True)
    with (root.parent / ".setup.lock").open("a") as lock:
        if os.name != "nt":
            fcntl.flock(lock, fcntl.LOCK_EX)
        if runtime_ready(root):
            return root
        interpreter = (os.environ.get("GLADFRAME_SUBTITLE_SETUP_PYTHON") or shutil.which("python3.12")
                       or shutil.which("python3.13") or sys.executable)
        try:
            with tempfile.TemporaryDirectory(dir=root.parent) as temporary:
                install = Path(temporary)
                download(f"{BASE_URL}/src/silero_vad/data/{MODEL_NAME}", install / MODEL_NAME, MODEL_HASH)
                download(f"{BASE_URL}/LICENSE", install / "LICENSE", LICENSE_HASH)
                subprocess.run([interpreter, "-m", "venv", install / "venv"],
                               check=True, capture_output=True, text=True)
                subprocess.run([
                    runtime_python(install), "-m", "pip", "install",
                    'onnxruntime==1.19.2; python_version < "3.13"',
                    'onnxruntime==1.23.2; python_version == "3.13"',
                    'onnxruntime==1.32.0; python_version >= "3.14"',
                ], check=True, capture_output=True, text=True)
                subprocess.run([runtime_python(install), "-c", "import onnxruntime"],
                               check=True, capture_output=True, text=True)
                try:
                    install.rename(root)
                except OSError:
                    # Another process can publish its complete install first on Windows.
                    if not runtime_ready(root):
                        raise
        except subprocess.CalledProcessError as error:
            detail = (error.stderr or error.stdout or str(error)).strip()
            raise ValueError(f"Could not install the Silero VAD runtime. Use Python 3.12 if pip "
                             f"has no runtime wheel for your platform. {detail}") from error
        except OSError as error:
            raise ValueError(f"Could not set up Silero VAD: {error}") from error
    return root


def detect_speech(wav, cache, *, setup_if_needed=False):
    """Return ordered speech intervals in seconds in a 16 kHz mono PCM WAV."""
    root = runtime_root(cache)
    if not runtime_ready(root):
        if not setup_if_needed:
            raise ValueError("Set up pause detection with python3 tools/subtitles.py --setup --caption-mode pauses.")
        root = setup(cache)
    result = subprocess.run([runtime_python(root), __file__, wav, root / MODEL_NAME],
                            capture_output=True, text=True)
    if result.returncode:
        detail = result.stderr.strip() or f"Worker exited with status {result.returncode}."
        raise ValueError(f"Speech detection failed. {detail}")
    return [tuple(span) for span in json.loads(result.stdout)]


def frame_scores(audio, model):
    import numpy as np
    import onnxruntime as ort

    options = ort.SessionOptions()
    options.inter_op_num_threads = options.intra_op_num_threads = 1
    session = ort.InferenceSession(str(model), sess_options=options, providers=["CPUExecutionProvider"])
    state = np.zeros((2, 1, 128), dtype=np.float32)
    samples = np.zeros((1, FRAME + CONTEXT), dtype=np.float32)
    rate = np.array(RATE, dtype=np.int64)
    while raw := audio.readframes(FRAME):
        pcm = np.frombuffer(raw, dtype="<i2")
        samples[0, :CONTEXT] = samples[0, -CONTEXT:]
        samples[0, CONTEXT:CONTEXT + len(pcm)] = pcm / 32768.0
        samples[0, CONTEXT + len(pcm):] = 0
        probability, state = session.run(None, {"input": samples, "state": state, "sr": rate})
        yield probability.item()


def speech_ranges(scores, length):
    ranges = []
    start = quiet_since = None
    for frame, probability in enumerate(scores):
        offset = frame * FRAME
        if probability >= START_THRESHOLD:
            quiet_since = None
            if start is None:
                start = offset
        elif start is not None and probability < END_THRESHOLD:
            if quiet_since is None:
                quiet_since = offset
            if offset + FRAME - quiet_since >= MIN_SILENCE:
                if quiet_since - start >= MIN_SPEECH:
                    ranges.append((start, quiet_since))
                start = quiet_since = None
    if start is not None and length - start >= MIN_SPEECH:
        ranges.append((start, length))
    return [
        (max(0, start - PADDING) / RATE, min(length, end + PADDING) / RATE)
        for start, end in ranges
    ]


def analyze(wav, model):
    with wave.open(str(wav), "rb") as audio:
        if (audio.getframerate(), audio.getnchannels(), audio.getsampwidth()) != (RATE, 1, 2):
            raise ValueError("Silero VAD expects 16 kHz mono, 16-bit PCM audio.")
        return speech_ranges(frame_scores(audio, model), audio.getnframes())


if __name__ == "__main__":
    try:
        print(json.dumps(analyze(*sys.argv[1:])))
    except (ImportError, OSError, ValueError, wave.Error) as error:
        sys.exit(str(error))
