#!/usr/bin/env python3
"""Keys and passwords do not enter this repository, because what git has saved once stays in its history for everybody.

  python3 scripts/keys.py            look at every file that a save would take
  python3 scripts/keys.py added      look at what is about to be committed, also with gitleaks if this computer has it

It knows the shape of the keys of the services that companies use, addresses with a password inside, and "password: something". It
looks inside Word, Excel, PowerPoint and zip files too, and says which part it could not look at: one that is damaged, has a
password or is bigger than 40 MB. It does not see a key in a picture or in a PDF that keeps its text compressed, nor one that has no
shape of its own and nothing next to it that says what it is.
"""
import io
import json
import lzma
import math
import os
import re
import shutil
import subprocess
import sys
import zipfile
import zlib

from common import ROOT, git

# Each one is the shape that the service itself gives to its keys. The app reads the same list.
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data/keys.json"), encoding="utf-8") as f:
    SHAPES = [(k["what"], k["shape"], k.get("has")) for k in json.load(f)]
SHAPED = [(what, re.compile(p), has) for what, p, has in SHAPES]  # `has`: a text without any of these, in small letters, has no such key. Looking for them first takes a sixth of the time
ANY = re.compile("|".join("(?:%s)" % p for _, p, _ in SHAPES))  # the same in one, for who only wants to know if there is one

# How "something" follows the word, in NAMED and in AFTER.
VALUE = (r"[\"'`]?(?:\*\*)?(?: (?:of|for|to|de|del|do|da|für) [^\n:=|.]{1,40}?)?\s*(?:[:=]|=>|\bis\b|\bes\b)\s*(?:\*\*)?\s*([\"'`]?)([^\s\"'`,;|<>]{8,200})")
# "password: something", in the languages that people here write. What comes after has to look like a password and not like a sentence.
NAMED = re.compile(r"(?i)(?<![a-z])(?:[a-z0-9_-]{0,30}(?:password|passwd|passphrase|passwort|secret|api[_ -]?key|access[_ -]?key|auth[_ -]?token|access[_ -]?token|private[_ -]?key|credential)s?|"
                   r"pwd|pass|token|contraseña|contrasena|clave|senha|mot de passe|kennwort)" + VALUE)
# Every match of NAMED has one of these words, at most FAR letters after it begins, and then the same.
ANCHORS, FAR = ("pass", "pwd", "secret", "key", "token", "credential", "contrase", "clave", "senha", "kennwort"), 38
AFTER = re.compile(r"(?i)(?:pass(?:word|wd|phrase|wort|e)?|pwd|secret|key|token|credential|contraseña|contrasena|clave|senha|kennwort)s?" + VALUE)
NOT_ONE = re.compile(r"(?i)^(?:\$|%|\{|\(|https?:|/|\.|~|process\.|os\.|env|your|example|change|placeholder|redacted|hidden|none|null|true|false|unknown|pending|manager|password|secret)|x{4,}|\*{3,}|\.{3,}|…|[(){}\[\]]|\.(?:md|csv|json|py|com|org|example)$")
CODE = (".py", ".ts", ".tsx", ".js", ".mjs", ".cjs", ".css", ".sh", ".yml", ".yaml", ".html", ".lock", "package-lock.json")

NEVER = re.compile(r"(?i)(?:^|/)(?:\.env(?!\.(?:example|sample|template)$)(?:\..+)?|[^/]*\.env|id_(?:rsa|dsa|ecdsa|ed25519)(?:_sk)?|\.netrc|_netrc|\.pgpass|\.htpasswd|\.git-credentials|credentials\.json|"
                   r"client_secret[^/]*\.json|service[_-]?account[^/]*\.json|[^/]+\.(?:pem|key|p12|pfx|jks|keystore|kdbx|kdb|ppk|ovpn|asc|mobileprovision))$")
PACKED = (".docx", ".xlsx", ".pptx", ".odt", ".ods", ".odp", ".zip", ".docm", ".xlsm", ".pptm", ".epub", ".jar")
MOST = 40 * 1024 * 1024  # characters looked at in one file
BROKEN = (zipfile.BadZipFile, zlib.error, lzma.LZMAError, EOFError, OSError, RuntimeError, NotImplementedError, ValueError, KeyError)  # what a damaged or closed file gives


def looks_random(v):
    """A password has letters and numbers or signs, and does not repeat. "in-the-manager" does not."""
    kinds = sum(bool(re.search(p, v)) for p in (r"[a-z]", r"[A-Z]", r"[0-9]", r"[^\w-]"))
    bits = -sum(n / len(v) * math.log2(n / len(v)) for n in (v.count(c) for c in set(v)))
    return kinds >= 2 and bool(re.search(r"[0-9]|[^\w.@/-]", v)) and bits > 2.6 and not re.fullmatch(r"[\d.,:/-]+|[CPDIFQWE]\d{4}\W*", v)


def named(text, low):
    """What NAMED.finditer(text) gives, trying only near the words that it needs. In a table of 2 MB that is 10 ms and not 300."""
    if len(low) != len(text):  # a letter that is two in small letters, and the places would not be the same
        yield from NAMED.finditer(text)
        return
    low, starts = low.replace("ſ", "s").replace("ı", "i"), set()  # an expression that does not look at capitals takes them for the same
    for word in ANCHORS:
        at = low.find(word)
        while at >= 0:
            if AFTER.match(text, at):
                starts.update(range(max(0, at - FAR), at + 1))
            at = low.find(word, at + 1)
    end = 0
    for at in sorted(starts):
        m = NAMED.match(text, at) if at >= end else None
        if m:
            end = m.end()
            yield m


def in_text(text, plain=True):
    """What kind of key there is in a text, or "". `plain` also looks for "password: something", which in code finds too much."""
    low = text.lower()
    for what, p, has in SHAPED:
        if (not has or any(h in low for h in has)) and p.search(text):
            return what
    for m in named(text, low) if plain else ():
        value = m[2].rstrip(".!?)")
        if len(value) >= 8 and not NOT_ONE.search(value) and looks_random(value):
            return "a password or a key"
    return ""


def in_bytes(data, path, deep=1, unseen=None):
    """What kind of key there is in a file, or "". `data` is what it has, or where it is. `unseen` gets a sentence for each part that nobody could look at."""
    unseen = [] if unseen is None else unseen
    if path.lower().endswith(PACKED):
        if not deep:
            unseen.append("%s, a compressed file inside another" % path)
    if deep and path.lower().endswith(PACKED):
        try:
            with zipfile.ZipFile(io.BytesIO(data) if isinstance(data, bytes) else data) as z:
                room = MOST
                for i in sorted(z.infolist(), key=lambda i: i.file_size):  # the small ones first: the text is seldom the big one
                    name = i.filename
                    if NEVER.search(name):
                        return "a file of keys (%s)" % name
                    if i.file_size > room:
                        unseen.append("%s, which is too big" % name)
                        continue
                    room -= i.file_size
                    try:
                        found = in_bytes(z.read(i), name, deep - 1, unseen)
                    except BROKEN:
                        unseen.append("%s, which %s" % (name, "has a password" if i.flag_bits & 1 else "is damaged"))
                        continue
                    if found:
                        return found
        except BROKEN:
            unseen.append("all of it, because it is damaged or is not what its name says")
        return ""
    try:
        text, whole = data[:MOST].decode("utf-8"), True
    except UnicodeDecodeError:  # not text. A key in it is still made of plain letters, sometimes with a zero after each one
        text, whole = re.sub(rb"[^\t\n\r -~]", b" ", data[:MOST].replace(b"\0", b"")).decode("ascii"), False
    if path.lower().endswith(".xml"):  # Word cuts a word in pieces wherever somebody corrected it
        return in_text(text, False) or in_text(re.sub(r"<[^>]+>", "", re.sub(r"</(?:w:p|a:p|si|text:p)>", "\n", text)))
    return in_text(text, whole and not path.lower().endswith(CODE))


def wrong(path, notes=None):
    """Why this file cannot be saved, or "". `notes` gets what a person should know of one that can."""
    if NEVER.search(path):
        return "%s is a file for keys, and those never go in here. Take it out of this folder, or add it to .gitignore" % path
    full = os.path.join(ROOT, path)
    if os.path.islink(full):
        return ""
    unseen = []
    try:
        if path.lower().endswith(PACKED):
            found = in_bytes(full, path, unseen=unseen)
        else:
            with open(full, "rb") as f:
                found = in_bytes(f.read(MOST), path)
                if f.read(1):
                    unseen.append("what comes after its first 40 MB")
    except PermissionError:
        return "%s cannot be read, so nobody knows if it has a key: its permissions do not let you" % path
    except OSError:  # it went away
        return ""
    if unseen and not found and notes is not None:
        notes.append("%s could not be looked into, so nobody knows if it has a key: %s%s. It is saved anyway" % (path, "; ".join(unseen[:3]), " and %d more" % (len(unseen) - 3) if len(unseen) > 3 else ""))
    return "%s contains something that looks like %s. If it is real, change it at the service: it may have been seen already" % (path, found) if found else ""


def files():
    return sorted(set(filter(None, git("ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0"))))


def gitleaks():
    """The same with gitleaks, which knows many more, if somebody installed it. It only gets what is added, and prints no key."""
    if not shutil.which("gitleaks"):
        return ""
    new = subprocess.run(["git", "diff", "--cached", "--unified=0", "--no-color"], cwd=ROOT, capture_output=True).stdout
    added = b"\n".join(l[1:] for l in new.splitlines() if l.startswith(b"+") and not l.startswith(b"+++"))
    try:
        r = subprocess.run(["gitleaks", "stdin", "--no-banner", "--redact", "--verbose"], input=added, capture_output=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired):
        return ""
    said = (r.stdout + r.stderr).decode("utf-8", "replace")
    if r.returncode != 1 or not re.search(r"leaks found|RuleID", said):
        return ""
    return "gitleaks found %s in what is about to be saved" % (", ".join(sorted(set(re.findall(r"RuleID:\s*(\S+)", said)))) or "a key")


if __name__ == "__main__":
    notes = []
    look = lambda path: wrong(path, notes)
    if sys.argv[1:] == ["added"]:
        bad = [w for w in map(look, filter(None, git("diff", "--cached", "--name-only", "-z", "--diff-filter=d").split("\0"))) if w] + [w for w in [gitleaks()] if w]
    else:
        bad = [w for w in map(look, files()) if w]
    if notes:
        print("LOOK AT THIS\n" + "\n".join("- " + n for n in notes))
    if bad:
        sys.exit("\n".join("- " + w for w in bad))
