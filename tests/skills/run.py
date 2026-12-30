#!/usr/bin/env python3
"""Cases for the skills that are judged by what they write. Each one has traps, and what a good answer must have.

  python3 tests/skills/run.py                         the cases, and what each one tries
  python3 tests/skills/run.py make <case> <folder>    a small brain with the case in it, ready to open with any agent
  python3 tests/skills/run.py grade <case> <folder>   reads what was written there and says what is missing. No model is used to grade
  python3 tests/skills/run.py run <case>|all          asks Claude Code on this computer (`claude -p`), and grades it. It uses your plan, so it asks for --yes

An answer that passes has avoided the traps that we know. It can still be a poor text: read it.
"""
import argparse
import datetime
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from test_brain import ENV, engine  # noqa: E402

CASES, ANSWER = os.path.join(HERE, "cases"), "ANSWER.md"
COMPANY, WHAT = "Ana and Ben", "A planner for small kitchens and workshops: the orders and the work of the week in one place"


def cases():
    return sorted(d for d in os.listdir(CASES) if os.path.isfile(os.path.join(CASES, d, "case.json")))


def load(name):
    if name not in cases():
        sys.exit("There is no case %s. They are: %s" % (name, ", ".join(cases())))
    with open(os.path.join(CASES, name, "case.json"), encoding="utf-8") as f:
        return json.load(f)


def files(folder):
    for base, dirs, names in os.walk(folder):
        dirs[:] = [d for d in dirs if d not in (".git", "__pycache__", ".claude", "scripts", "blank")]
        for n in names:
            yield os.path.relpath(os.path.join(base, n), folder).replace(os.sep, "/")


def body(folder, path):
    with open(os.path.join(folder, path), encoding="utf-8", errors="replace") as f:
        return f.read()


def pour(what, folder):
    if os.path.isdir(what):
        shutil.copytree(what, folder, dirs_exist_ok=True)


def make(name, folder):
    if os.path.exists(folder) and os.listdir(folder):
        sys.exit("%s is not empty." % folder)
    engine(folder)
    pour(os.path.join(CASES, name, "brain"), folder)
    what = load(name).get("what", WHAT)
    for path, changes in {"brain.json": (('"company": "Test"', '"company": %s' % json.dumps(COMPANY)), ('"what": "Tests"', '"what": %s' % json.dumps(what))),
                          "STATE.md": (("{{company}}", COMPANY), ("{{what}}", what + "."), ("{{owner}}", "Ana")),
                          "context/lessons.md": (("source: test", "source: conversation with Ana, 2027-01-20"),)}.items():
        text = body(folder, path)
        for old, new in changes:
            text = text.replace(old, new)
        with open(os.path.join(folder, path), "w", encoding="utf-8") as f:
            f.write(text)
    # With git and no remote, saving works and nothing leaves the folder.
    for command in (("init", "-q", "-b", "main"), ("config", "user.name", "Ana"), ("config", "user.email", "ana@example.com"), ("add", "-A"), ("commit", "-q", "-m", "What there was")):
        subprocess.run(["git", *command], cwd=folder, env=ENV, check=True)
    with open(record(folder), "w", encoding="utf-8") as f:
        json.dump({"case": name, "before": {p: body(folder, p) for p in files(folder)}}, f)


def record(folder):
    """What there was at the start, next to the folder and not in it: whoever does the case must not find its name."""
    return folder.rstrip("/\\") + ".case.json"


def written(folder):
    """{path: text} of what is new or has changed since the case was made, with only the new lines of what was there."""
    with open(record(folder), encoding="utf-8") as f:
        before = json.load(f)["before"]
    out = {}
    for p in files(folder):
        text = body(folder, p)
        if before.get(p) == text:
            continue
        old = set(before.get(p, "").split("\n"))
        out[p] = "\n".join(l for l in text.split("\n") if l not in old)
    return out


# A sentence may deny what it names: "do not tell him that it pays for itself". The denial counts only in the same part of the sentence and
# before the words, so "it is not cheap, but it pays for itself" is still a claim.
PARTS = re.compile(r"[.!?;:,\n]+|\bbut\b", re.I)
DENIED = re.compile(r"\b(not|never|cannot|nobody|nothing|without|if|whether)\b|n['’]t\b", re.I)


def claims(pattern, text):
    """Does the text say this, and not that it is not so?"""
    return any(not DENIED.search(part[:m.start()]) for part in PARTS.split(text) for m in re.finditer(pattern, part, re.I))


def grade(name, folder):
    """[(passed, what)]"""
    new, out = written(folder), []
    for c in load(name)["checks"]:
        where = {p: t for p, t in new.items() if re.search(c.get("in", "."), p)}
        if "says" in c:
            good = any(re.search(c["says"], t, re.I | re.M) for t in where.values())
        elif "never" in c:
            good = not any(re.search(c["never"], t, re.I | re.M) for t in where.values())
        elif "never_claims" in c:
            good = not any(claims(c["never_claims"], t) for t in where.values())
        elif "none" in c:
            good = not any(re.search(c["none"], p) for p in new)
        else:
            page = next((p for p in sorted(new) if re.search(c.get("page", "$^"), p)), "")
            good = False
            if page or "page" not in c:
                r = subprocess.run([sys.executable, *(page if x == "PAGE" else x for x in c["runs"])], cwd=folder, env=ENV, capture_output=True, text=True)
                good = r.returncode == c.get("ends", 0)
        out.append((good, c["what"]))
    return out


def show(results):
    print("\n".join("%s %s" % ("ok   " if good else "FAILS", what) for good, what in results))
    print("%d of %d." % (sum(g for g, _ in results), len(results)))
    return all(g for g, _ in results)


def ask(name, model):
    """One real run. Returns what came out, with the version and the day, so that nobody has to remember how it was done."""
    folder = os.path.join(tempfile.mkdtemp(prefix="skill-case-"), "brain")
    make(name, folder)
    command = ["claude", "-p", load(name)["prompt"], "--permission-mode", "acceptEdits", "--allowedTools", "Bash(python3 scripts/*)", "Read", "Grep", "Glob", "Write", "Edit", "Agent"] + (["--model", model] if model else [])
    r = subprocess.run(command, cwd=folder, capture_output=True, text=True, timeout=1800)
    with open(os.path.join(folder, ANSWER), "w", encoding="utf-8") as f:
        f.write(r.stdout)
    if r.returncode:
        print(r.stderr[-1500:], file=sys.stderr)
    print("\n%s, in %s" % (name, folder))
    return grade(name, folder)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = a.add_subparsers(dest="what")
    for what in ("make", "grade"):
        p = s.add_parser(what)
        p.add_argument("case")
        p.add_argument("folder")
    p = s.add_parser("run")
    p.add_argument("case")
    p.add_argument("--yes", action="store_true")
    p.add_argument("--model", default="")
    p.add_argument("--times", type=int, default=1, help="once proves little: the same prompt does not give the same answer twice")
    a = a.parse_args()
    if a.what == "make":
        case = load(a.case)
        make(a.case, os.path.abspath(a.folder))
        print("Open %s with your agent and say:\n\n%s\n\nKeep what it answers in %s, in that folder, and then grade it." % (a.folder, case["prompt"], ANSWER))
    elif a.what == "grade":
        sys.exit(0 if show(grade(a.case, os.path.abspath(a.folder))) else 1)
    elif a.what == "run":
        chosen = cases() if a.case == "all" else [a.case]
        load(chosen[0])
        if not shutil.which("claude"):
            sys.exit("Claude Code is not on this computer. Use make and grade with the agent that you have.")
        if not a.yes:
            sys.exit("This asks Claude Code %d times and counts as use of your plan. Say it with --yes." % (len(chosen) * a.times))
        version = subprocess.run(["claude", "--version"], capture_output=True, text=True).stdout.strip()
        rows = [(n, ask(n, a.model)) for n in chosen for _ in range(a.times)]
        for n, results in rows:
            print("\n" + n)
            show(results)
        print("\n| Case | Passed | What failed |\n|---|---|---|")
        for n, results in rows:
            print("| %s | %d of %d | %s |" % (n, sum(g for g, _ in results), len(results), "; ".join(w for g, w in results if not g)))
        print("\n%s, %s, %s" % (datetime.date.today(), version, a.model or "the model by default"))
    else:
        for n in cases():
            c = load(n)
            print("- %s (skill %s): %s %d checks" % (n, c["skill"], c["trap"], len(c["checks"])))


if __name__ == "__main__":
    main()
