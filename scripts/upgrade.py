#!/usr/bin/env python3
"""Bring a new version of compani vrain into this brain. The engine changes. What you wrote does not.

  python3 scripts/upgrade.py                      gets the last version and says, in words, what would change. It changes nothing
  python3 scripts/upgrade.py --apply              does it, in this folder. Nothing is saved until you run scripts/save.sh
  python3 scripts/upgrade.py --back               puts the engine from before back, and leaves the data as it is
  python3 scripts/upgrade.py --version 1.2.0      that version and not the last one
  python3 scripts/upgrade.py --from FOLDER        a version that you already have, in a folder or in the zip of GitHub

A brain from before there was an upgrade.py does it from the new version:

  git clone https://github.com/Villegascvrr/companivrain new-version
  python3 new-version/scripts/upgrade.py --brain .

How it knows what you changed: release/history.json has the fingerprint of every text that each file of the engine ever had. A file
that has one of them is as it came, and the new one takes its place. Any other is yours: your change and the new version are
joined if git can do it. If it cannot, nothing is lost, one of the two goes to .claude/kept/ and this says which.
Everything is done and checked in a copy first. If the new version does not accept your data, your folder is not touched.
"""
import argparse
import collections
import datetime
import hashlib
import html
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import zipfile

import engine
from common import parse
from start import is_public

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC = "https://github.com/Villegascvrr/companivrain.git"
RECORD = ".claude/upgrade.json"  # what the last upgrade did, for --back
SETTINGS, PAGE, CHECKS = ".claude/settings.json", "web/index.html", ".github/workflows/test.yml"
TITLE = "<title>compani vrain</title>"
# If both changed the same line, the new one goes in here, because half of an engine from before does not work with the rest.
# In the other files, that are instructions in words, yours stays.
CODE = ("scripts/", ".claude/hooks/", "tests/", "web/", ".github/", ".gitattributes")
CAN_GO = (".claude/skills/", ".claude/agents/", ".claude/output-styles/", ".github/", "prompts/", "docs/")  # a brain works without one of these


# ---- small things ----

def git(where, *args):
    r = subprocess.run(["git", *args], cwd=where, capture_output=True)
    return r.stdout if r.returncode == 0 else b""


def names(raw):
    return [p for p in raw.decode("utf-8", "surrogateescape").split("\0") if p]


def files_of(where):
    """What git keeps or would keep in a folder. A folder without git gives everything that is not a build or a cache."""
    if os.path.exists(os.path.join(where, ".git")):
        found = names(git(where, "ls-files", "-z", "--cached", "--others", "--exclude-standard"))
        return sorted({p for p in found if os.path.isfile(os.path.join(where, p))})
    out = []
    for folder, dirs, files in os.walk(where):
        dirs[:] = [d for d in dirs if d not in (".git", "node_modules", "dist", "__pycache__")]
        out += [os.path.relpath(os.path.join(folder, f), where).replace(os.sep, "/") for f in files if not f.endswith(".pyc")]
    return sorted(out)


def load(where, path):
    """The bytes of a file, or None. A computer with Windows may have changed the line ends."""
    try:
        with open(os.path.join(where, path), "rb") as f:
            data = f.read()
    except OSError:
        return None
    return data if b"\0" in data[:8000] else data.replace(b"\r\n", b"\n")


def store(where, path, data):
    full = os.path.join(where, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    fresh = not os.path.exists(full)
    with open(full, "wb") as f:
        f.write(data)
    if fresh and path.endswith((".sh", ".py")):
        os.chmod(full, os.stat(full).st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)


def as_it_came(path, data):
    """The file without what start.py or the page put in it, which is not a change of anybody."""
    if path == PAGE:
        return re.sub(rb"<title>.*?</title>", TITLE.encode(), data, count=1)
    if path == CHECKS:  # a brain without the app does not check it
        return re.split(rb"(?m)^  web:$", data)[0]
    return data


def mark(path, data):
    """The fingerprint of a file: the one that git gives it, cut to 12 letters."""
    data = as_it_came(path, data)
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()[:12]


def number(version):
    return tuple(int(n) for n in re.findall(r"\d+", version or "")[:3]) or (0,)


def python(where, *args):
    env = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1", "PYTHONUTF8": "1"}
    return subprocess.run([sys.executable, *args], cwd=where, capture_output=True, text=True, encoding="utf-8", errors="replace", env=env)


# ---- joining your change and the new version ----

def join_json(base, yours, new):
    """Three versions of a settings file. What you added and what you took away stays so, and the rest is the new one."""
    if isinstance(base, dict) and isinstance(yours, dict) and isinstance(new, dict):
        out = {}
        for k in dict.fromkeys([*new, *yours]):
            b, y, n = base.get(k), yours.get(k), new.get(k)
            v = n if y == b else y if n == b else join_json(b, y, n)
            if v is not None:
                out[k] = v
        return out
    if isinstance(yours, list) and isinstance(new, list):
        base = base if isinstance(base, list) else []
        return [x for x in new if x in yours or x not in base] + [x for x in yours if x not in base and x not in new]
    return yours


def join_text(base, yours, new):
    """git merge-file, or None if both changed the same lines."""
    with tempfile.TemporaryDirectory() as folder:
        for name, data in (("yours", yours), ("base", base), ("new", new)):
            store(folder, name, data)
        r = subprocess.run(["git", "merge-file", "-p", "yours", "base", "new"], cwd=folder, capture_output=True)
    return r.stdout if r.returncode == 0 else None


def joined(path, base, yours, new):
    if path == SETTINGS:
        try:
            from settings import write_json
            texts = [json.loads(x) for x in (base, yours, new)]
            return write_json(new.decode("utf-8"), join_json(*texts)).encode("utf-8")
        except ValueError:
            return None
    out = join_text(base, yours, new)
    if out is not None and path.endswith(".py"):
        try:
            compile(out, path, "exec")
        except (SyntaxError, ValueError):
            return None
    return out


# ---- the plan ----

class Plan:
    """What a new version does to a brain, worked out in a copy. Nothing here writes in the brain."""

    def __init__(self, brain, source, copy):
        self.brain, self.source, self.copy = brain, source, copy
        self.history = json.loads(load(source, "release/history.json") or b'{"files": {}}')["files"]
        self.old, self.new_version = (load(brain, "VERSION") or b"").decode().strip(), (load(source, "VERSION") or b"").decode().strip()
        self.had = set(files_of(brain))
        self.web = "web/package.json" in self.had
        self.new = {p for p in files_of(source) if self.belongs(p)}
        self.did = collections.defaultdict(list)
        self.config = json.loads(load(brain, "brain.json") or b"{}")

    def belongs(self, path):
        """Is it a file of the engine that a brain like this one has?"""
        return engine.is_engine(path) and not is_public(path) and (self.web or not path.startswith("web/"))

    def known(self, path, data):
        now = load(self.source, path)
        return data is not None and (mark(path, data) in self.history.get(path, ()) or (now is not None and mark(path, now) == mark(path, data)))

    def text(self, path):
        """A file of the new version, as this brain has it."""
        data = load(self.source, path)
        if path == PAGE:
            return data.replace(TITLE.encode(), ("<title>%s</title>" % html.escape(self.config.get("company") or "Brain")).encode())
        return as_it_came(path, data) if path == CHECKS and not self.web else data

    def before(self, path):
        """The text that the company started from: the last one in the history of the brain that was published as it is."""
        seen = git(self.brain, "log", "--format=", "--raw", "--no-abbrev", "--no-renames", "--", path).decode("utf-8", "replace")
        for blob in dict.fromkeys(b for l in seen.splitlines() if l.startswith(":") for b in reversed(l.split()[2:4]) if b.strip("0")):
            data = git(self.brain, "cat-file", "blob", blob)
            if data and self.known(path, data):
                return data
        return None

    def put(self, path, data, what):
        store(self.copy, path, data)
        self.did[what].append(path)

    def keep(self, path, data):
        store(self.copy, ".claude/kept/%s/%s" % (self.new_version, path), data)

    def engine(self):
        for path in sorted(self.new):
            data, mine = self.text(path), load(self.brain, path)
            if mine is None:
                if path.startswith(CAN_GO) and self.before(path):
                    self.did["you took it out"].append(path)
                else:
                    self.put(path, data, "new")
            elif mark(path, mine) == mark(path, data):
                pass
            elif self.known(path, mine):
                self.put(path, data, "changed")
            else:
                self.yours(path, mine, data)
        for path in sorted(self.had):
            if self.belongs(path) and path not in self.new and path not in (RECORD,) and not path.startswith(".claude/kept/"):
                if self.known(path, load(self.brain, path)):
                    os.remove(os.path.join(self.copy, path))
                    self.did["gone"].append(path)
                else:
                    self.did["not in the new version, yours stays" if path in self.history else "your own"].append(path)

    def yours(self, path, mine, data):
        base = self.before(path)
        if base is not None and mark(path, base) == mark(path, data):
            self.did["yours, and nothing new in it"].append(path)
            return
        both = joined(path, base, mine, data) if base is not None else None
        if both is not None:
            self.put(path, both, "joined")
        elif path.startswith(CODE):
            self.keep(path, mine)
            self.put(path, data, "the new one goes in")
        else:
            self.keep(path, data)
            self.did["yours stays"].append(path)

    def documents(self):
        """What a new brain starts with. Only what this one never had, and what is still word for word as it came."""
        people = [p for p in self.config.get("people") or [] if not p.get("left")] or [{"id": "me", "name": "Me", "role": ""}]
        ask = "import json,sys; sys.path.insert(0, 'scripts'); import start; print(json.dumps(start.blank(*json.load(sys.stdin))))"
        r = subprocess.run([sys.executable, "-c", ask], cwd=self.source, capture_output=True, text=True, encoding="utf-8",
                           env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1", "PYTHONUTF8": "1"}, input=json.dumps([
                               self.config.get("company") or "", self.config.get("what") or "",
                               [{"id": p["id"], "name": p.get("name") or p["id"], "role": p.get("role") or ""} for p in people],
                               datetime.date.today().isoformat()]))
        if r.returncode:
            sys.exit("NOT UPGRADED, nothing was touched. The new version cannot make its documents: %s" % r.stderr.strip()[-300:])
        for path, text in sorted(json.loads(r.stdout).items()):
            mine, came = load(self.brain, path), load(self.brain, "blank/" + path)
            if path == "brain.json":
                continue
            if mine is None:
                if came is None:
                    self.put(path, text.encode("utf-8"), "documents that are new")
            elif came is not None and came != load(self.source, "blank/" + path):
                values = self.untouched(came, mine)
                if values is not None:
                    new = load(self.source, "blank/" + path).decode("utf-8")
                    self.put(path, re.sub(r"\{\{(\w+)\}\}", lambda m: values.get(m[1], m[0]), new).encode("utf-8"), "documents nobody had filled in")

    def untouched(self, came, mine):
        """What the blanks of a template were filled with, or None if somebody has written in it."""
        seen, parts = [], re.split(r"\{\{(\w+)\}\}", came.decode("utf-8"))
        pattern = "".join(re.escape(p) if i % 2 == 0 else "(?P=%s)" % p if p in seen or seen.append(p) else "(?P<%s>[\\s\\S]*?)" % p for i, p in enumerate(parts))
        m = re.fullmatch(pattern, mine.decode("utf-8", "replace"))
        people = [p for p in self.config.get("people") or [] if p.get("id")]
        return {"company": self.config.get("company", ""), "what": self.config.get("what", ""), "today": datetime.date.today().isoformat(),
                "owner": people[0].get("name", "") if people else "", "people": "", **m.groupdict()} if m else None

    def data(self):
        """Every file that is not of the engine, before and after. Returns what is lost, and it has to be nothing."""
        lost, self.rows, self.papers = [], 0, 0
        for path in self.had:
            if engine.is_engine(path):
                continue
            was, now = load(self.brain, path), load(self.copy, path)
            self.papers += path.endswith(".md")
            if path.endswith(".csv"):
                (head, rows), (head2, rows2) = (parse((x or b"").decode("utf-8")) for x in (was, now))
                self.rows += len(rows)
                after = collections.Counter(tuple(dict(zip(head2, r)).get(c) for c in head) for r in rows2)
                lost += ["%s, row %s" % (path, r[0]) for r in rows if not after[tuple(r)]]
            elif now is None:
                lost.append(path)
            elif was != now and path != "brain.json" and path not in self.did["documents nobody had filled in"]:
                lost.append(path)
        config = json.loads(load(self.copy, "brain.json"))
        return lost + ["brain.json, " + k for k, v in self.config.items() if k != "schema_version" and config.get(k) != v]

    def permissions(self):
        """What Claude Code may do without asking, and what runs by itself, that it could not before."""
        def of(where):
            try:
                c = json.loads(load(where, SETTINGS) or b"{}")
            except ValueError:
                return set(), set()
            runs = {h.get("command", "") for groups in (c.get("hooks") or {}).values() for g in groups for h in g.get("hooks", [])}
            return set((c.get("permissions") or {}).get("allow") or []), runs
        (a1, h1), (a2, h2) = of(self.brain), of(self.copy)
        return sorted(a2 - a1), sorted(re.sub(r'.*?/hooks/(\w+\.\w+)".*', r"\1", h) for h in h2 - h1)

    def work(self):
        for path in self.had:
            os.makedirs(os.path.dirname(os.path.join(self.copy, path)), exist_ok=True)
            shutil.copy2(os.path.join(self.brain, path), os.path.join(self.copy, path))
        old = python(self.copy, "scripts/validate.py")
        if old.returncode:
            sys.exit("NOT UPGRADED, nothing was touched. This brain has something to correct before it changes version:\n" + old.stdout.strip())
        self.documents()
        self.engine()
        r = python(self.copy, "scripts/migrate.py", "--apply")
        self.migrated = r.stdout.strip().splitlines() if "- " in r.stdout else []
        new = python(self.copy, "scripts/validate.py")
        self.refused = r.stderr.strip()[-600:] if r.returncode else (new.stdout + new.stderr).strip() if new.returncode else ""
        lost = [] if self.refused else self.data()
        if lost:
            self.refused = "This version would lose something of yours, and it never should. Tell us:\n" + "\n".join("- " + x for x in lost[:20])

    def apply(self):
        for path in files_of(self.copy):
            data = load(self.copy, path)
            if data != load(self.brain, path):
                store(self.brain, path, data)
        for path in self.did["gone"]:
            os.remove(os.path.join(self.brain, path))
        store(self.brain, RECORD, (json.dumps({
            "from": self.old, "to": self.new_version, "day": datetime.date.today().isoformat(), "schema_from": self.config.get("schema_version", 1),
            "yours_in_kept": self.did["the new one goes in"], "new_in_kept": self.did["yours stays"], "joined": self.did["joined"]}, indent=2) + "\n").encode())


# ---- what it says ----

def few(paths, n=8):
    return ", ".join(paths[:n]) + (" and %d more" % (len(paths) - n) if len(paths) > n else "")


def count(n, one, many):
    return "%d %s" % (n, one if n == 1 else many)


def changelog(source, old, new):
    """The first line of each point of the versions in between."""
    out = []
    for part in re.split(r"(?m)^## ", (load(source, "CHANGELOG.md") or b"").decode("utf-8"))[1:]:
        title, _, body = part.partition("\n")
        if number(old) < number(title) <= number(new):
            out += ["  " + title.strip()] + ["    " + re.sub(r"\*\*|`", "", l) for l in re.findall(r"(?m)^- .+$", body)]
    return out[:40]


def told(p):
    d, say = p.did, []
    say.append("compani vrain %s -> %s, for the brain of %s" % (p.old or "(from before versions had a number)", p.new_version, p.config.get("company")))
    news = changelog(p.source, p.old, p.new_version)
    if news:
        say += ["", "WHAT IS NEW", *news]
    say += ["", "THE ENGINE", "  %s, %s and %s." % (count(len(d["changed"]) + len(d["joined"]) + len(d["the new one goes in"]), "file changes", "files change"),
                                                   count(len(d["new"]), "is new", "are new"), count(len(d["gone"]), "goes away", "go away"))]
    if d["gone"]:
        say.append("  Away: " + few(d["gone"]))
    changed = [(x, d[x]) for x in ("joined", "the new one goes in", "yours stays", "yours, and nothing new in it", "not in the new version, yours stays", "you took it out") if d[x]]
    if changed:
        say += ["", "WHAT YOU CHANGED IN IT"]
        words = {"joined": "Your change and the new version, together. Read them once",
                 "the new one goes in": "You both changed the same lines, and it is code, so the new one goes in. Yours is kept in .claude/kept/%s/, to do it again on top" % p.new_version,
                 "yours stays": "You both changed the same lines. Yours stays, and the new one is in .claude/kept/%s/, to take what you want" % p.new_version,
                 "yours, and nothing new in it": "Yours stays, and there was nothing new",
                 "not in the new version, yours stays": "It is not in the new version. Yours stays",
                 "you took it out": "You took it out, so it does not come back"}
        for x, paths in changed:
            say.append("  %s: %s." % (words[x], few(paths)))
    if d["your own"]:
        say.append("  %s of your own in the folders of the engine, as they are: %s." % (count(len(d["your own"]), "file", "files"), few(d["your own"], 5)))
    allowed, runs = p.permissions()
    if allowed or runs:
        say += ["", "WHAT IT MAY DO NOW WITHOUT ASKING"]
        say += ["  Claude Code: " + a for a in allowed] + ["  By itself: " + r for r in runs]
    say += ["", "WHAT IS YOURS"]
    if p.refused:
        say += ["  THE NEW VERSION DOES NOT ACCEPT IT YET:"] + ["  " + l for l in p.refused.splitlines()[:40]]
        return say
    say.append("  %s in tables and %s: every one is as it was." % (count(p.rows, "row", "rows"), count(p.papers, "document", "documents")))
    say += ["  " + m[2:] + "." for m in p.migrated]
    if d["documents nobody had filled in"]:
        say.append("  Except these, that nobody had written in, and come in their new version: %s." % few(d["documents nobody had filled in"]))
    if d["documents that are new"]:
        say.append("  New ones, that a brain starts with now: %s." % few(d["documents that are new"], 12))
    return say


# ---- where the new version comes from ----

def fetch(folder, wanted):
    """The version asked for, or the last one with a number, from the public repository. If there is none, what is in main."""
    r = subprocess.run(["git", "ls-remote", "--tags", "--refs", PUBLIC, "v*"], capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode:
        sys.exit("NOT UPGRADED. Git cannot open %s. If you have the new version in a folder: python3 scripts/upgrade.py --from FOLDER" % PUBLIC)
    tags = sorted(re.findall(r"refs/tags/(v\d+\.\d+\.\d+)$", r.stdout, re.M), key=number)
    if wanted and "v" + wanted.lstrip("v") not in tags:
        sys.exit("There is no version %s. There are: %s" % (wanted, ", ".join(t[1:] for t in tags) or "none with a number yet"))
    tag = "v" + wanted.lstrip("v") if wanted else tags[-1] if tags else "main"
    into = os.path.join(folder, "new")
    r = subprocess.run(["git", "-c", "advice.detachedHead=false", "clone", "-q", "--depth", "1", "--branch", tag, PUBLIC, into], capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode:
        sys.exit("NOT UPGRADED. %s" % r.stderr.strip()[-300:])
    return into


def unpacked(path, folder):
    into = os.path.join(folder, "new")
    with zipfile.ZipFile(path) as z:
        z.extractall(into)  # it takes out .. and absolute paths by itself
    inside = os.listdir(into)
    return into if "scripts" in inside else os.path.join(into, inside[0]) if len(inside) == 1 else into


def dirty(brain):
    waits = [":(exclude,top,literal)" + p for p in apart(brain)["mine"]]  # git may still see them, if a .gitignore says so
    return [l[3:] for l in git(brain, "status", "--porcelain", *(["--untracked-files=all"] if waits else []), "--", ".", *waits).decode("utf-8", "replace").splitlines()]


def apart(brain):
    """What waits there for the yes of a person (scripts/apart.py): {"mine": {path: the version from before}, "theirs": {...}}."""
    try:
        folder = git(brain, "rev-parse", "--absolute-git-dir").decode().strip()
        with open(os.path.join(folder, "brain-apart.json"), encoding="utf-8") as f:
            v = json.load(f)
        return {"mine": dict(v["mine"]), "theirs": dict(v["theirs"])}
    except (OSError, ValueError, KeyError, TypeError):
        return {"mine": {}, "theirs": {}}


def ready(brain):
    if not os.path.isfile(os.path.join(brain, "brain.json")):
        sys.exit("There is no brain in %s" % brain)
    if not os.path.exists(os.path.join(brain, ".git")) or not git(brain, "rev-parse", "HEAD"):
        sys.exit("NOT UPGRADED. This brain has never been saved, so there would be no way back. Save it first: bash scripts/save.sh \"First version\"")
    files = dirty(brain)
    if files:
        sys.exit("NOT UPGRADED. Save what is not saved first, so that you can see what the upgrade did and go back: %s" % few(files))
    waits = apart(brain)
    if waits["theirs"]:
        sys.exit("NOT UPGRADED. Something that somebody else changed, perhaps with this same upgrade, waits for the yes of the person of this computer. "
                 "See it with: python3 scripts/apart.py")
    if waits["mine"]:
        sys.exit("NOT UPGRADED. Changes of the engine made here still wait for a yes to reach the others. Share them or undo them first. See: python3 scripts/apart.py")
    if json.loads(load(brain, "brain.json")).get("example"):
        sys.exit("This is the example and not a brain of your own. git pull brings its new version.")


# ---- going back ----

def unhide(brain):
    """The upgrade was saved, and it still waits for the yes that lets it reach the others: git does not show those files. Put them back."""
    waits, folder = apart(brain)["mine"], git(brain, "rev-parse", "--absolute-git-dir").decode().strip()
    if not waits:
        return 0
    for path, sha in waits.items():
        if sha:
            store(brain, path, git(brain, "cat-file", "blob", sha))
        elif load(brain, path) is not None:
            os.remove(os.path.join(brain, path))
    subprocess.run(["git", "update-index", "-z", "--no-skip-worktree", "--stdin"], cwd=brain, input="\0".join(p for p, sha in waits.items() if sha).encode("utf-8", "surrogateescape"))
    with open(os.path.join(folder, "brain-apart.json"), encoding="utf-8") as f:
        state = json.load(f)
    with open(os.path.join(folder, "brain-apart.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump({**state, "mine": {}}, f, ensure_ascii=False)
    hidden = os.path.join(folder, "info", "exclude")
    if os.path.isfile(hidden):
        with open(hidden, encoding="utf-8", errors="surrogateescape") as f:
            text = f.read()
        with open(hidden, "w", encoding="utf-8", newline="\n", errors="surrogateescape") as f:
            f.write(text.split("# compani vrain: these wait for a yes")[0])
    return len(waits)


def accepts(brain, did, was, paths, config):
    """What the engine of `was` says is wrong with the data of now, tried in a copy."""
    if python(brain, "scripts/validate.py").returncode:
        return []  # it is wrong already, and going back may be what puts it right
    with tempfile.TemporaryDirectory() as copy:
        for path in files_of(brain):
            store(copy, path, load(brain, path))
        for path in filter(engine.is_engine, paths):
            if did and load(brain, path) is not None and load(brain, path) != git(brain, "show", "%s:%s" % (did, path)):
                continue  # somebody has worked on it since, and it stays
            if subprocess.run(["git", "cat-file", "-e", "%s:%s" % (was, path)], cwd=brain, capture_output=True).returncode == 0:
                store(copy, path, git(brain, "show", "%s:%s" % (was, path)))
            elif load(copy, path) is not None:
                os.remove(os.path.join(copy, path))
        store(copy, "brain.json", config.encode("utf-8"))
        r = python(copy, "scripts/validate.py")
        return ((r.stdout + r.stderr).strip().splitlines() or ["It stops without saying why"]) if r.returncode else []


def back(brain):
    """The engine as it was before the last upgrade. What was written since then is not touched."""
    now = load(brain, RECORD)
    if now is None:
        sys.exit("This brain has had no upgrade, so there is nothing to go back from.")
    record = json.loads(now)
    saved = git(brain, "cat-file", "-e", "HEAD:" + RECORD) == b"" and load(brain, RECORD) == git(brain, "show", "HEAD:" + RECORD)
    did = git(brain, "log", "-1", "--format=%H", "--", RECORD).decode().strip() if saved else ""
    was = did + "^" if did else "HEAD"
    # What the upgrade left: in its own commit, or in this folder if nobody has saved it yet.
    new = names(git(brain, "diff", "--name-only", "-z", "--no-renames", was, *([did] if did else [])))
    new += [] if did else names(git(brain, "ls-files", "-z", "--others", "--exclude-standard"))
    text = load(brain, "brain.json").decode("utf-8")
    c = json.loads(text)
    if c.get("schema_version") and c["schema_version"] != record["schema_from"]:
        # Only that line: the engine from before may have no script that keeps the format of this file.
        text = re.sub(r'("schema_version":\s*)\d+', r"\g<1>%d" % record["schema_from"], text, count=1)
    wrong = accepts(brain, did, was, {*new, *([] if did else apart(brain)["mine"])}, text)
    if wrong:
        sys.exit("NOT GONE BACK, nothing was touched. The engine from before does not accept what this brain has now:\n" + "\n".join(wrong[:8]) +
                 "\nThat was written after the upgrade, in a way that did not exist then. Take it out first, or stay in this version")
    left, n = [], 0
    if not did:
        n += unhide(brain)
    for path in sorted(set(new)):
        if not engine.is_engine(path):
            continue
        mine = load(brain, path)
        there = subprocess.run(["git", "cat-file", "-e", "%s:%s" % (was, path)], cwd=brain, capture_output=True).returncode == 0
        if did and mine is not None and mine != git(brain, "show", "%s:%s" % (did, path)):
            left.append(path)  # somebody has worked on it since
        elif there:
            git(brain, "restore", "--worktree", "--source", was, "--", ":(literal)" + path)
            n += 1
        elif mine is not None:
            os.remove(os.path.join(brain, path))
            n += 1
    store(brain, "brain.json", text.encode("utf-8"))
    print("The engine is the one of %s again, %d files. The data is as it is now: what the upgrade added to it, the engine from before does not mind." %
          (record["from"] or "before the versions had a number", n))
    if left:
        print("These have changes from after the upgrade, so they stay: %s." % few(left))
    print('Look at it with "git diff HEAD", and save it: bash scripts/save.sh "Back to the engine from before"')


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--from", dest="source", metavar="FOLDER", help="the new version, in a folder or in a zip")
    a.add_argument("--version", help="like 1.2.0. Without it, the last one")
    a.add_argument("--brain", default="", help="the brain to upgrade. Without it, this one")
    a.add_argument("--dry-run", action="store_true", help="only say what would change. It is what it does without --apply")
    a.add_argument("--apply", action="store_true", help="do it")
    a.add_argument("--back", action="store_true", help="put the engine from before back")
    a = a.parse_args()
    if a.apply and a.dry_run:
        sys.exit("--apply or --dry-run, one of the two")
    brain = os.path.abspath(a.brain or HERE)
    if a.back:
        return back(brain)
    ready(brain)
    with tempfile.TemporaryDirectory() as folder:
        source = HERE if brain != HERE and not a.source else a.source
        if not source:
            print("Getting the new version from %s" % PUBLIC, flush=True)
            source = fetch(folder, a.version)
        elif os.path.isfile(source):
            source = unpacked(source, folder)
        source = os.path.abspath(source)
        if not os.path.isfile(os.path.join(source, "release/history.json")):
            sys.exit("NOT UPGRADED. %s is not a version of compani vrain: it has no release/history.json" % source)
        if source != HERE:  # each version knows how to arrive, so the new one does the work
            return sys.exit(subprocess.call([sys.executable, os.path.join(source, "scripts/upgrade.py"), "--brain", brain, "--from", source,
                                             *(["--apply"] if a.apply else [])]))
        copy = os.path.join(folder, "copy")
        os.makedirs(copy)
        p = Plan(brain, source, copy)
        if number(p.new_version) < number(p.old):
            sys.exit("This brain has version %s, which is newer than %s. To go back: python3 scripts/upgrade.py --back" % (p.old, p.new_version))
        p.work()
        print("\n".join(told(p)) + "\n")
        if p.refused:
            sys.exit("NOT UPGRADED, nothing was touched. Correct the list above in your brain, save it, and run this again.")
        if not a.apply:
            print("Nothing was changed. To do it, the same command with --apply.")
            return None
        p.apply()
    print('DONE in this folder, and not saved yet. Look at it with "git status". Then:\n'
          '  to keep it      bash scripts/save.sh "Upgrade compani vrain to %s"\n'
          '                  The engine runs on the computers of the others, so it asks for the yes of a person, and each of them gives theirs once\n'
          '  to go back      python3 scripts/upgrade.py --back      (today or in a month)' % p.new_version)
    if p.web and "web/package-lock.json" in p.did["changed"]:
        print("  in the app      cd web && npm install")
    print("A session that is open now keeps the rules it started with, so close it when this is saved.")
    return None


if __name__ == "__main__":
    main()
