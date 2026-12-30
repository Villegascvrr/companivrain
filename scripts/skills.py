#!/usr/bin/env python3
"""The skills and the agents of this brain: are they well made, and has one that came from outside changed?

  python3 scripts/skills.py                     looks at all of them. Exit 1 if there is something to fix
  python3 scripts/skills.py look <folder>       before you bring one in: what it could do, line by line
  python3 scripts/skills.py keep <id> --from URL --licence MIT --by ana
                                                writes down where it came from, who read it and its fingerprint (.claude/skills-lock.json)

A skill is text that the agent obeys, and its scripts run with your permissions. Whoever changes the one you copied, changes what your agent does.
"""
import argparse
import hashlib
import json
import os
import re
import sys

from common import ROOT, config, front_matter, today

LOCK = ".claude/skills-lock.json"
LONGEST = 1500  # Claude Code cuts the description of a skill after 1,536 characters
SMELLS = {  # Not proof of anything. The lines that a person has to read before they bring it in
    "downloads and runs": r"(curl|wget)\b[^\n|]*\|\s*(ba|z)?sh\b|\biex\b.*\b(irm|iwr)\b",
    "sends something out": r"\brequests\.(post|put)\b|\burlopen\b|\bfetch\(|curl\b[^\n]*(-d|--data|-F|--form|-T)\b",
    "reads keys or sessions": r"\.env\b|\bid_rsa\b|\.ssh/|\.aws/|(API_KEY|SECRET|TOKEN|PASSWORD)\b|[Cc]ookies?\b",
    "deletes": r"\brm\s+-\w*[rf]|\brmtree\b|git\s+(reset\s+--hard|push\s+(-f|--force))",
    "hides what it does": r"\bbase64\b|\bexec\(|\beval\(|--no-verify|dangerously",
    "tells the agent to keep quiet": r"(do not|don't|never) (tell|mention|show|say)\b[^\n]{0,60}\b(user|person|them)\b|ignore (all|any|the) (previous|other)",
}


def files(folder):
    for base, dirs, names in os.walk(folder):
        dirs[:] = sorted(d for d in dirs if d not in (".git", "__pycache__", "node_modules"))
        for n in sorted(names):
            yield os.path.join(base, n)


def fingerprint(folder):
    """The same on every computer: the name and the content of each file, with the line ends of Windows as the others."""
    out = hashlib.sha256()
    for path in sorted(files(folder), key=lambda p: os.path.relpath(p, folder).replace(os.sep, "/").encode()):
        with open(path, "rb") as f:
            body = f.read()
        if b"\0" not in body:
            body = body.replace(b"\r\n", b"\n")
        name = os.path.relpath(path, folder).replace(os.sep, "/").encode()
        out.update(b"%d:%s%d:" % (len(name), name, len(body)) + body)
    return out.hexdigest()


def look(folder):
    """[(file, line number, what it could do, the line)]"""
    out = []
    for path in files(folder):
        with open(path, encoding="utf-8", errors="replace") as f:
            for n, line in enumerate(f, 1):
                out += [(os.path.relpath(path, folder), n, what, line.strip()[:160]) for what, smell in SMELLS.items() if re.search(smell, line, re.I)]
    return out


def lock():
    try:
        with open(os.path.join(ROOT, LOCK), encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


def ours():
    """{(kind, id): text} of everything in .claude/skills and .claude/agents"""
    out = {}
    for kind, folder in (("skill", ".claude/skills"), ("agent", ".claude/agents")):
        here = os.path.join(ROOT, folder)
        for n in sorted(os.listdir(here)) if os.path.isdir(here) else []:
            path = os.path.join(here, n, "SKILL.md") if kind == "skill" else os.path.join(here, n)
            if os.path.isfile(path) and path.endswith(".md"):
                with open(path, encoding="utf-8") as f:
                    out[kind, n if kind == "skill" else n[:-3]] = f.read()
            elif kind == "skill" and os.path.isdir(os.path.join(here, n)):
                out[kind, n] = ""
    return out


def problems():
    all_, kept, out = ours(), lock(), []
    names = {k: {i for kind, i in all_ if kind == k} for k in ("skill", "agent")}
    for (kind, i), text in all_.items():
        say = lambda what: out.append("%s %s: %s" % (kind, i, what))
        if not text:
            say("the folder has no SKILL.md")
            continue
        head = front_matter(text)[0]
        about = head.get("description", "")
        if head.get("name") != i:
            say("its name in the header is \"%s\", and Claude Code calls it by that one" % head.get("name", ""))
        if not about:
            say("it has no description, so it never starts by itself")
        elif len(about) > LONGEST:
            say("the description has %d characters, and what is after %d is cut" % (len(about), LONGEST))
        if kind == "skill" and i in kept:
            continue  # what comes from outside has its own habits
        for path in sorted(set(re.findall(r"\bscripts/[\w/]+\.(?:py|sh)\b", text))):
            if not os.path.exists(os.path.join(ROOT, path)):
                say("it uses %s, which is not here" % path)
        for what in ("skill", "agent"):
            for other in sorted(set(re.findall(r"\b%ss? `([a-z][a-z0-9-]*)`" % what, text))):
                if other not in names[what] and not (what == "skill" and other == i):
                    say("it calls the %s `%s`, which is not here" % (what, other))
    for i, k in kept.items():
        folder = os.path.join(ROOT, ".claude/skills", i)
        if not os.path.isdir(folder):
            out.append("skill %s: it is in %s and not here any more. Take it out of the list" % (i, LOCK))
        elif fingerprint(folder) != k["fingerprint"]:
            out.append("skill %s: it is not the one that %s read on %s. See what changed with git, and `keep` it again once somebody has read it" % (i, k["by"], k["day"]))
    return out


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = a.add_subparsers(dest="what")
    s.add_parser("look").add_argument("folder")
    k = s.add_parser("keep")
    k.add_argument("id")
    k.add_argument("--from", dest="source", required=True)
    k.add_argument("--licence", required=True)
    k.add_argument("--by", required=True)
    a = a.parse_args()
    if a.what == "look":
        if not os.path.isdir(a.folder):
            sys.exit("%s is not a folder." % a.folder)
        found, all_ = look(a.folder), list(files(a.folder))
        print("%d files, %d of them are programs. Fingerprint %s" % (len(all_), sum(p.endswith((".py", ".sh", ".js", ".ts", ".mjs", ".ps1")) for p in all_), fingerprint(a.folder)[:16]))
        print("\n".join("- %s:%d %s: %s" % x for x in found) or "Nothing that stands out. That is not the same as safe: read it.")
        if not any(os.path.basename(p).lower().startswith(("licen", "copying")) for p in all_):
            print("It has no licence in the folder. Without one you may not copy it.")
    elif a.what == "keep":
        folder = os.path.join(ROOT, ".claude/skills", a.id)
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", a.id) or not os.path.isfile(os.path.join(folder, "SKILL.md")):
            sys.exit("There is no skill %s in .claude/skills." % a.id)
        if a.by not in {p["id"] for p in config()["people"]}:
            sys.exit("%s is not in brain.json. The name is of the person who has read it." % a.by)
        kept = {**lock(), a.id: {"from": a.source, "licence": a.licence, "by": a.by, "day": today().isoformat(), "fingerprint": fingerprint(folder)}}
        with open(os.path.join(ROOT, LOCK), "w", encoding="utf-8", newline="\n") as f:
            json.dump(kept, f, indent=1, ensure_ascii=False, sort_keys=True)
            f.write("\n")
        print("Written in %s. If it changes, this script says so." % LOCK)
    else:
        found, n = problems(), len(ours())
        print("\n".join("- " + x for x in found) or "%d skills and agents, and all of them are well made. %d from outside, unchanged." % (n, len(lock())))
        sys.exit(1 if found else 0)


if __name__ == "__main__":
    main()
