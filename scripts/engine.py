"""What runs and what is memory. The list is engine.json, and this only reads it.

  is_engine(path)   it comes with compani vrain: a new version replaces it (scripts/upgrade.py)
  python3 scripts/engine.py codeowners      the same list for GitHub, for .github/CODEOWNERS. SECURITY.md says how it is turned on
  runs(path)        it runs, or it tells an agent what to do: a person looks at it before it reaches another computer (scripts/apart.py)

Everything else is data. A file that is a link to another place is never data, whatever its name.
"""
import functools
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


@functools.lru_cache(maxsize=None)
def rules():
    with open(os.path.join(ROOT, "engine.json"), encoding="utf-8") as f:
        c = json.load(f)
    return {"engine": pattern(c["engine"]["paths"]), "yours": pattern(c["yours"]["paths"]),
            "anywhere": pattern(c["anywhere"]["paths"] + ["**/*." + e for e in c["anywhere"]["endings"]]),
            "settings": {k.lower(): v for k, v in c["settings"].items() if isinstance(v, list)}}


def pattern(paths):
    """One expression for a list of paths with ** and *. macOS and Windows read claude.md as CLAUDE.md, so capitals do not count."""
    def one(path):
        out = ""
        for part in re.split(r"(\*\*/|\*\*|\*)", path):
            out += {"**/": "(?:.*/)?", "**": ".*", "*": "[^/]*"}.get(part, re.escape(part))
        return out
    return re.compile("(?:%s)" % "|".join(map(one, paths)), re.I | re.S)


def clean(path):
    return path.replace("\\", "/").rstrip(". ")  # Windows opens "x.py." and "x.py " as x.py


def is_engine(path):
    return bool(rules()["engine"].fullmatch(clean(path)))


def runs(path):
    path = clean(path)
    return any(rules()[k].fullmatch(path) for k in ("engine", "yours", "anywhere"))


def name_here(path):
    """The name of a file from the folder of the brain. The links are followed on both sides, because /var on a Mac is one, and on Windows a file can be in another drive."""
    full = os.path.realpath(path)
    try:
        return os.path.relpath(full, os.path.realpath(ROOT)).replace(os.sep, "/")
    except ValueError:
        return "../" + full.replace(os.sep, "/")


def for_text(path):
    """Where a script may leave what it read. It runs without asking, so it does not write over what runs, here or in the home of the person, nor over any file outside this folder."""
    full, inside = os.path.realpath(path), name_here(path)
    if not full.lower().endswith((".md", ".txt", ".csv", ".json")) or runs(inside if not inside.startswith("..") else os.path.basename(full)) or "/." in full.replace(os.sep, "/").replace(os.path.realpath(ROOT).replace(os.sep, "/"), "", 1):
        raise SystemExit("NOTHING WRITTEN. %s is not a place for text. Choose a .md, .txt, .csv or .json file that nothing runs, for example in notes/." % path)
    if inside.startswith("..") and os.path.lexists(path):
        raise SystemExit("NOTHING WRITTEN. %s exists already and it is outside this folder, where git keeps no copy of it. Choose a name that is not there yet, or a place in notes/." % path)
    return path


def settings_of(path):
    """The parts of a file of data that a person has to look at when they change."""
    return rules()["settings"].get(clean(path).lower(), [])


def codeowners():
    """Who has to look at what runs, in the words of GitHub: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features"""
    from common import active_people
    who = ["@" + p["github"].lstrip("@") for p in active_people() if p.get("github")]
    if len(who) < 2:
        raise SystemExit("It needs two people with their account of GitHub in brain.json (github), because nobody can approve their own pull request. Write them in Settings, People.")
    with open(os.path.join(ROOT, "engine.json"), encoding="utf-8") as f:
        c = json.load(f)
    paths = ["/" + p for p in c["engine"]["paths"] + c["yours"]["paths"] + list(rules()["settings"])]
    paths += [re.sub(r"^\*\*/", "", p) for p in c["anywhere"]["paths"]] + ["*." + e for e in c["anywhere"]["endings"]]
    return "\n".join(["# Made by python3 scripts/engine.py codeowners, from engine.json. What runs waits for one of them. The rest does not."] + [
        "%s %s" % (re.sub(r"/\*\*$", "/", p).replace(" ", "\\ "), " ".join(who)) for p in dict.fromkeys(paths)])


if __name__ == "__main__":
    import sys
    if sys.argv[1:] != ["codeowners"]:
        sys.exit(__doc__)
    print(codeowners())
