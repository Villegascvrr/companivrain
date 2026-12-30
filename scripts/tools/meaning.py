#!/usr/bin/env python3
"""Search the brain by meaning, on this machine: "how much do we charge" finds the paragraph that says "price", in several languages.

  python3 scripts/tools/meaning.py find "how much do we charge"
  python3 scripts/tools/meaning.py index                          prepare what is new. The hook does it by itself

Nothing leaves this machine. It is an extra on top of the search by words of context.py, and it costs something: 430 MB on
the disk and about two seconds for each message. In a small brain the search by words is usually enough.

Most of those seconds go to load the model. With "meaning_minutes": 60 in settings/environment.json it stays loaded in the background, in
some 650 MB of memory, until nobody has asked for that long. It is off unless somebody writes that. Not on Windows.
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import time

from base import ROOT, cache, in_background, python_of, ready, with_tool

import outside
from common import documents

MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"  # small, for some fifty languages
WORDS = 110  # it reads about this much at a time, and forgets the rest
CLOSE = 0.42  # below this, two texts have little to do with each other
SKIP = ("/messages/", "notes/morning.md")  # texts that we wrote to others, and not things that we know


def passages():
    """[(path, title, section, text)], in pieces that end where a sentence or a line does."""
    out = []
    for path, meta, body in documents():
        if any(s in path for s in SKIP):
            continue
        for part in re.split(r"^(?=#{1,4} )", body, flags=re.M):
            head, _, rest = part.partition("\n") if part.startswith("#") else ("", "", part)
            piece = []
            for bit in re.split(r"\n+|(?<=[.!?]) (?=[A-Z])", rest):
                bit = re.sub(r"\]\([^)]*\)|[*`\[|]|-{3,}", " ", bit).strip()
                if piece and len(" ".join([*piece, bit]).split()) > WORDS:
                    out.append((path, meta.get("title", ""), head.strip("# "), " ".join(" ".join(piece).split())))
                    piece = []
                piece.append(bit)
            out.append((path, meta.get("title", ""), head.strip("# "), " ".join(" ".join(piece).split())))
    # what is still to be written says nothing, and it comes close to every question
    return [p for p in out if len(p[3].split()) > 4 and not p[3].startswith("Unknown")]


def key(p):
    return hashlib.sha1("\n".join(dict.fromkeys(p[1:])).encode()).hexdigest()[:20]


def place():
    """Each copy of a brain has its own index."""
    return cache("meaning", "index", hashlib.sha1(os.path.realpath(ROOT).encode()).hexdigest()[:12])


def model(download=False):
    if not download:
        os.environ["HF_HUB_OFFLINE"] = "1"
    from fastembed import TextEmbedding
    return TextEmbedding(MODEL, cache_dir=cache("meaning", "model"), threads=2, local_files_only=not download)


# ---- the model, already loaded ----

def minutes():
    try:
        with open(os.path.join(ROOT, "settings/environment.json"), encoding="utf-8") as f:
            return min(24 * 60, max(0, float(json.load(f).get("meaning_minutes") or 0)))
    except (OSError, ValueError, TypeError, AttributeError):
        return 0


def door():
    return cache("meaning", "model.sock")


def serve():
    """Turn a text into numbers for whoever asks on this machine, and stop when nobody has asked for a while. It keeps no text."""
    import fcntl
    with open(door() + ".lock", "w", encoding="utf-8", newline="\n") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return  # there is one already
        answer()


def answer():
    import socket
    loaded, rest = model(), 60 * minutes()
    if os.path.exists(door()):
        os.remove(door())
    os.umask(0o077)  # only this user can call
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
        s.bind(door())
        s.listen(4)
        mine, used = os.stat(door()).st_ino, time.monotonic()
        s.settimeout(min(30, max(1, rest)))
        try:
            while time.monotonic() - used < rest:
                try:
                    c, _ = s.accept()
                except socket.timeout:
                    if os.stat(door()).st_ino != mine:
                        return
                    continue
                used = time.monotonic()
                with c:
                    try:
                        c.settimeout(5)
                        with c.makefile("rb") as f:
                            c.sendall(numbers(loaded.embed([f.read().decode()]))[0].tobytes())
                    except (OSError, ValueError):  # a broken question does not stop it
                        pass
            os.remove(door())
        except FileNotFoundError:  # the tool was deleted from this machine, and it goes with it
            pass


def asked(text):
    """The numbers of one text, from the model that is loaded. If it is not there, load it here as always, and leave one for the next time."""
    import numpy
    import socket
    if not minutes() or not hasattr(socket, "AF_UNIX"):
        return numbers(model().embed([text]))[0]
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as c:
            c.settimeout(3)
            c.connect(door())
            c.sendall(text.encode())
            c.shutdown(socket.SHUT_WR)
            with c.makefile("rb") as f:
                found = numpy.frombuffer(f.read(), dtype="float32")
        if found.size:
            return found
    except OSError:
        pass
    in_background(os.path.abspath(__file__), "serve")
    return numbers(model().embed([text]))[0]


def numbers(found):
    import numpy
    a = numpy.asarray(list(found), dtype="float32")
    return a / numpy.linalg.norm(a, axis=1, keepdims=True)


def load():
    """{key: numbers} of what is prepared."""
    import numpy
    try:
        with numpy.load(place() + ".npz") as f:
            return dict(zip(f["keys"].tolist(), f["vectors"]))
    except (OSError, ValueError, KeyError):
        return {}


def index():
    import numpy
    all_, have = {key(p): p for p in passages()}, load()
    new = [k for k in all_ if k not in have]
    if new:
        have.update(zip(new, numbers(model().embed([". ".join(dict.fromkeys(filter(None, all_[k][1:]))) for k in new], batch_size=16))))
    keep = [k for k in all_ if k in have]
    os.makedirs(os.path.dirname(place()), exist_ok=True)
    numpy.savez(place() + ".new.npz", keys=numpy.array(keep), vectors=numpy.array([have[k] for k in keep], dtype="float32"))
    os.replace(place() + ".new.npz", place() + ".npz")
    print("%d passages, %d of them new." % (len(keep), len(new)))


def find(text, most=5):
    """The best passage of each document that says something close, best first."""
    have, all_ = load(), {key(p): p for p in passages()}
    known = [k for k in all_ if k in have]
    if len(known) < len(all_):  # something changed. It will be ready for the next message
        in_background(os.path.abspath(__file__), "index")
    if not known:
        return []
    import numpy
    close = numpy.array([have[k] for k in known]) @ asked(text)
    out = {}
    for i in numpy.argsort(-close)[:60]:
        path, title, section, said = all_[known[i]]
        if close[i] >= CLOSE and path not in out:
            out[path] = {"path": path, "title": title, "section": section, "text": said, "close": round(float(close[i]), 2)}
    return list(out.values())[:most]


def block(message, seen=(), most=4):
    """For the hook: a few lines, or nothing. It never waits long and never fails."""
    if not ready("meaning") or len(message.split()) < 3:
        return ""
    try:
        r = subprocess.run([python_of("meaning"), os.path.abspath(__file__), "json", message[:1500]], capture_output=True, text=True, encoding="utf-8", timeout=8)
        found = [f for f in json.loads(r.stdout.strip().splitlines()[-1]) if f["path"] not in seen][:most]
    except (OSError, ValueError, IndexError, subprocess.SubprocessError):
        return ""
    return "\n".join("- %s%s: %s" % (f["path"], ", " + f["section"] if f["section"] else "", outside.quoted(f["text"], 220)) for f in found)


def main():
    what, text = (sys.argv[1:2] or [""])[0], " ".join(sys.argv[2:])
    if what == "model":
        model(download=True)
        return
    if what not in ("find", "index", "json", "serve") or (what in ("find", "json") and not text):
        sys.exit(__doc__.strip())
    with_tool("meaning")
    if what in ("index", "serve"):
        index() if what == "index" else serve()
        return
    found = find(text)
    if what == "json":
        print(json.dumps(found))
    elif found:
        print("\n".join("%s  %s%s\n  %s" % (f["close"], f["path"], ", " + f["section"] if f["section"] else "", f["text"][:300]) for f in found))
    else:
        print("Nothing close." if load() else "The index is being prepared for the first time. Try again in a minute.")


if __name__ == "__main__":
    main()
