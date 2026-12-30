#!/usr/bin/env python3
"""Turn a recording into text on this machine, with who said what. The audio is not sent to anybody.

  python3 scripts/tools/transcribe.py call.webm                       leaves call.transcript.json next to the recording
  python3 scripts/tools/transcribe.py call.webm --language fr         when you know the language, it makes fewer mistakes
  python3 scripts/tools/transcribe.py call.webm --speakers 2          when you know how many people speak
  python3 scripts/tools/transcribe.py call.webm --company C0004       also the document in archive/, for the skill meeting
  python3 scripts/tools/transcribe.py models                          download the models now and not the first time

The app reads the .transcript.json under Record a call, and asks there who each voice is. It already knows the names
of the team, of that company, and the words in context/spellings.csv. --terms "Name, Name" gives it more. --model says how careful it is: tiny, base, small (the usual one), medium, large-v3 or turbo.
"""
import argparse
import json
import os
import sys

from base import SCRIPTS, cache, with_tool

sys.path.insert(0, SCRIPTS)
import recordings  # noqa: E402

os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
os.environ.setdefault("HF_HUB_VERBOSITY", "error")
SOUND = 16000
MODELS = ("tiny", "base", "small", "medium", "large-v3", "turbo")
# Which voice is speaking is another job, done by two small models.
VOICES = (("csukuangfj/sherpa-onnx-pyannote-segmentation-3-0", "model.onnx"),
          ("csukuangfj/speaker-embedding-models", "3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx"))


def fetch(repo, name):
    from huggingface_hub import hf_hub_download
    return hf_hub_download(repo, name, cache_dir=cache("transcription", "models"))


def whisper(size):
    from faster_whisper import WhisperModel
    return WhisperModel(size, device="auto", compute_type="auto", download_root=cache("transcription", "models"))


def sound(path):
    """(the recording as one channel, its two channels or None). A call recorded in the app has us more to the left."""
    import numpy as np
    from faster_whisper.audio import decode_audio
    try:
        left, right = decode_audio(path, sampling_rate=SOUND, split_stereo=True)
    except Exception as e:  # a file with no sound in it, or that is not a recording
        sys.exit("%s could not be read as a recording: %s" % (os.path.basename(path), e))
    both = (left + right) / 2
    return both, ((left, right) if np.abs(left - right).max() > 0.01 else None)


def voices(samples, speakers):
    """[(start, end, voice number)], or [] when there is nobody to tell apart."""
    import sherpa_onnx as s
    if speakers == 1:
        return []
    parts, voice = (fetch(*v) for v in VOICES)
    config = s.OfflineSpeakerDiarizationConfig(
        segmentation=s.OfflineSpeakerSegmentationModelConfig(pyannote=s.OfflineSpeakerSegmentationPyannoteModelConfig(model=parts), num_threads=os.cpu_count() or 2),
        embedding=s.SpeakerEmbeddingExtractorConfig(model=voice, num_threads=os.cpu_count() or 2),
        clustering=s.FastClusteringConfig(num_clusters=speakers or -1, threshold=0.6), min_duration_on=0.3, min_duration_off=0.5)
    return [(r.start, r.end, r.speaker) for r in s.OfflineSpeakerDiarization(config).process(samples).sort_by_start_time()]


def speaker_at(start, end, found, last):
    """The voice that covers most of a word. Between two, the nearest one, and with none, the one that was speaking."""
    best, room = last, 0.0
    for a, b, who in found:
        shared = min(end, b) - max(start, a)
        if shared > room:
            best, room = who, shared
    if not room and found:
        a, b, who = min(found, key=lambda f: max(f[0] - end, start - f[1]))
        best = who if max(a - end, start - b) < 0.5 else last
    return best


def listen(path, language, speakers, size, terms):
    """What the app reads: the words with their time and their voice, in the shape of recordings.turns_of()."""
    samples, sides = sound(path)
    length = len(samples) / SOUND
    print("%s of sound. The usual model needs from a third of that time to all of it, depending on the machine." % recordings.clock(length), flush=True)
    found, words, voice = voices(samples, speakers), [], 0
    segments, info = whisper(size).transcribe(samples, language=language, word_timestamps=True, vad_filter=True, hotwords=terms or None, condition_on_previous_text=False)
    for seg in segments:
        for w in seg.words or []:
            voice = speaker_at(w.start, w.end, found, voice)
            words.append({"text": w.word, "start": round(float(w.start), 2), "end": round(float(w.end), 2), "type": "word", "speaker_id": "speaker_%d" % voice})
        print("  %s of %s" % (recordings.clock(seg.end), recordings.clock(length)), end="\r", flush=True)
    print()
    return {"format": "companivrain transcript", "file": os.path.basename(path), "made_by": "faster-whisper %s, on this computer" % size,
            "language": info.language, "seconds": round(length, 1), "words": words, **({"levels": levels(*sides)} if sides else {})}


def levels(left, right, step=0.25):
    """How loud each side is, every quarter of a second. The app compares them to know who was at our microphone."""
    import numpy as np
    n = int(SOUND * step)
    loud = lambda x: [round(float(v), 4) for v in np.sqrt(np.mean(x[:len(x) // n * n].reshape(-1, n) ** 2, axis=1))]
    return {"step": step, "mic": loud(left), "call": loud(right)}


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("recording")
    a.add_argument("--language", help="two letters, like fr. Without it, it is worked out")
    a.add_argument("--speakers", type=int, help="how many people speak")
    a.add_argument("--terms", default="", help="names and words of your trade that come up, with commas")
    a.add_argument("--model", choices=MODELS, default="small")
    a.add_argument("--company", help="the id of the company. Also writes the document in archive/")
    a.add_argument("--title", help="what the call was, for that document")
    a.add_argument("--date", help="the day of the call. Without it, the one in the name of the file")
    a = a.parse_args()
    path = os.path.abspath(os.path.expanduser(a.recording))
    if a.recording != "models" and not os.path.isfile(path):
        sys.exit("There is no file %s" % a.recording)
    day = a.date or recordings.day_of(path)
    if a.company and not day:
        sys.exit("The name of the file does not say the day. Add --date YYYY-MM-DD")
    with_tool("transcription")
    if a.recording == "models":
        whisper("small")
        for v in VOICES:
            fetch(*v)
        return
    said = listen(path, a.language, a.speakers, a.model, ", ".join(filter(None, [a.terms, *recordings.terms(a.company or "")])))
    if not said["words"]:
        sys.exit("Nobody was heard in it. Listen to it before you try again.")
    out = os.path.splitext(path)[0] + ".transcript.json"
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(said, f, ensure_ascii=False)
    turns = recordings.turns_of(said["words"])
    n = len({t["voice"] for t in turns})
    print("%s\n  %d turns, %d %s, in %s. Open it in the app, under Record a call, to say who is who." % (out, len(turns), n, "voice" if n == 1 else "voices", said["language"]))
    if a.company:
        where = recordings.write_new(turns, said, a.company, a.title, day)
        print("%s\n  The names are still Voice 1, Voice 2. Ask who is who before you make the notes." % where)
    print("A machine wrote this text. It gets names and numbers wrong, so check the ones that matter.")


if __name__ == "__main__":
    main()
