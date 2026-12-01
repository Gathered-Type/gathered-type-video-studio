import json
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

import subtitle_scribe
import subtitles


def word(text, start, end):
    return {"text": text, "startMs": start, "endMs": end}


class CleanCaptionsTest(unittest.TestCase):
    def test_hesitation_and_acoustic_pause(self):
        words = [word("we", 0, 180), word("can", 190, 410), word("start", 1500, 1700),
                 word("phantom", 2200, 2400), word("now", 2900, 3200)]
        # Scribe omitted a voiced hesitation from 410 to 1500 ms. The detector
        # identifies a separate silent interval from 1800 to 2800 ms.
        groups = subtitles.speech_word_groups(words, [(0, 1800), (2800, 3300)])
        self.assertEqual(groups, [words[:2], words[2:3], words[4:]])
        if subtitles.INSTALL.is_dir():
            data = {"words": words, "language": "en", "source": {"fps": 24, "durationMs": 4000,
                    "width": 640, "height": 360}}
            for preset in subtitles.PRESETS:
                style = subtitles.read_json(subtitles.INSTALL / "styles" / f"{preset}.json")
                pages = subtitles.caption_project(data, style, groups)["pages"]
                self.assertEqual(len(pages), 3)
                self.assertLessEqual(pages[0]["endMs"], 410)
                self.assertGreaterEqual(pages[1]["startMs"], 1500)
                self.assertLessEqual(pages[1]["endMs"], 1700)
                self.assertGreaterEqual(pages[2]["startMs"], 2900)

    def test_subthreshold_breath_and_silence_only(self):
        with patch.object(subtitles.subtitle_vad, "detect_speech", return_value=[(0.1, 0.5), (0.95, 2), (2.6, 4)]):
            ranges = subtitles.caption_speech_ranges(None, 3900, False)
        self.assertEqual(ranges, [[100, 2000], [2600, 3900]])
        self.assertEqual(subtitles.speech_word_groups([word("ghost", 500, 600)], []), [])
        self.assertEqual(subtitles.subtitle_text([]), "")

    def test_clean_khmer_upload_and_spacing(self):
        document = {"language_code": "khm", "words": [
            {"type": "word", "text": "សួស្តី", "start": 0.1, "end": 0.65},
            {"type": "spacing", "text": "\u200b"},
            {"type": "word", "text": "កម្ពុជា", "start": 1.8, "end": 2.1},
        ]}
        with tempfile.TemporaryDirectory() as directory:
            wav = Path(directory) / "source.wav"
            with wave.open(str(wav), "wb") as audio:
                audio.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
                audio.writeframes(bytes(3200))
            with patch.object(subtitle_scribe, "get", return_value="test-only"), \
                    patch.object(subtitle_scribe.http.client, "HTTPSConnection") as connect:
                connection = connect.return_value
                sent = []
                connection.request.side_effect = lambda *a, body, **kw: sent.append(b"".join(body))
                response = connection.getresponse.return_value.__enter__.return_value
                response.status = 200
                response.read.return_value = json.dumps(document).encode()
                data = subtitle_scribe.recognize(wav, "km")
        self.assertIn(b'name="no_verbatim"\r\n\r\ntrue', sent[0])
        self.assertIn(b'name="language_code"\r\n\r\nkhm', sent[0])
        self.assertEqual(data["language"], "km")
        self.assertEqual(data["words"][1], {**word("កម្ពុជា", 1800, 2100), "spaceBefore": False})


if __name__ == "__main__":
    unittest.main()
