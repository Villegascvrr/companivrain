#!/usr/bin/env python3
"""What the person who publishes a version runs. A brain never has this folder.

  python3 release/record.py                adds to release/history.json the texts that the engine has had since the last time
  python3 release/record.py --check        exit 1 if a file of the engine, as it is now, is not in it
  python3 release/record.py 1.1.0          the same, and gets that version ready: VERSION, the changelog, docs/schema.md and the tests

history.json is what lets upgrade.py know a file that came with compani vrain from one that a company changed. It has the first
12 letters of the fingerprint that git gives to each text of each file of the engine, in every commit of this repository. It is only
added to: if the history of the repository is ever written again, the brains made before go on being recognised.
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import engine  # noqa: E402
import upgrade  # noqa: E402
from start import is_public  # noqa: E402

HISTORY = "release/history.json"


def counts(path):
    return engine.is_engine(path) and not is_public(path)


def load():
    with open(os.path.join(ROOT, HISTORY), encoding="utf-8") as f:
        return json.load(f)


def dump(h):
    """One file in each line, so that two versions join well."""
    lines = ",\n".join("    %s: %s" % (json.dumps(p, ensure_ascii=False), json.dumps(m)) for p, m in sorted(h["files"].items()))
    return '{\n  "about": %s,\n  "files": {\n%s\n  }\n}\n' % (json.dumps(h["about"]), lines)


def texts():
    """{(path, fingerprint)} of everything that git has seen here, and of what is on the disk."""
    raw = upgrade.git(ROOT, "log", "-m", "--format=", "--raw", "--no-abbrev", "--no-renames", "-z")
    out, parts = set(), raw.decode("utf-8", "surrogateescape").split("\0")
    for head, path in zip(parts, parts[1:]):
        if head.lstrip("\n").startswith(":") and counts(path):
            blob = head.split()[3]
            if blob.strip("0"):
                if path in (upgrade.PAGE, upgrade.CHECKS):  # these two are written again for each company
                    out.add((path, upgrade.mark(path, upgrade.git(ROOT, "cat-file", "blob", blob))))
                else:
                    out.add((path, blob[:12]))
    return out | {(p, upgrade.mark(p, upgrade.load(ROOT, p))) for p in upgrade.files_of(ROOT) if counts(p)}


def main():
    try:
        h = load()
    except FileNotFoundError:
        h = {"files": {}}
    h["about"] = "Every text that each file of the engine has had. Made by release/record.py, read by scripts/upgrade.py"
    if "--check" in sys.argv:
        old = sorted(p for p in upgrade.files_of(ROOT) if counts(p) and upgrade.mark(p, upgrade.load(ROOT, p)) not in h["files"].get(p, ()))
        if old:
            sys.exit("%s does not have the text of now of %s. Run python3 release/record.py" % (HISTORY, upgrade.few(old)))
        return print("%s has %d texts of %d files" % (HISTORY, sum(map(len, h["files"].values())), len(h["files"])))
    version = next((a for a in sys.argv[1:] if not a.startswith("-")), None)
    if version:
        with open(os.path.join(ROOT, "CHANGELOG.md"), encoding="utf-8") as f:
            if not re.search(r"(?m)^## %s\b" % re.escape(version), f.read()):
                sys.exit("CHANGELOG.md has no part that starts with ## %s. Write it first: people read it before they upgrade." % version)
        if not re.fullmatch(r"\d+\.\d+\.\d+", version) or upgrade.number(version) < upgrade.number(upgrade.load(ROOT, "VERSION").decode()):
            sys.exit("%s is not a version that comes after the one of now" % version)
        upgrade.store(ROOT, "VERSION", (version + "\n").encode())
        subprocess.run([sys.executable, "scripts/schema.py", "--write"], cwd=ROOT, check=True)
    was = sum(map(len, h["files"].values()))
    for path, mark in sorted(texts()):
        marks = h["files"].setdefault(path, [])
        if mark not in marks:
            marks.append(mark)
    upgrade.store(ROOT, HISTORY, dump(h).encode())
    print("%s has %d texts of %d files, %d of them new" % (HISTORY, sum(map(len, h["files"].values())), len(h["files"]), sum(map(len, h["files"].values())) - was))
    if version:
        subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-p", "test_upgrade.py"], cwd=ROOT, check=True)
        print("Commit it, and when it is in main:\n  git tag v%s && git push origin v%s\nThe workflow test upgrades brains from every tag." % (version, version))


if __name__ == "__main__":
    main()
