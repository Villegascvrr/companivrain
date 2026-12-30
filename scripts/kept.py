"""What is worked out from the files and kept, so that no message works it out again.

It lives in the .git folder, which is never saved or shared. One entry for each file, with its date and its size: when the file
changes, its entry is made again. Deleting it costs one slower message and nothing else.
"""
import functools
import hashlib
import json
import os

import common
from common import stamp


def folder():
    """The .git folder of this copy, or None."""
    return common.git_folder()


def by_file(name, paths, make, *also):
    """{path: make(path)}, making again only what changed since the last time. `also` are other files that decide how it is read."""
    where, code = folder(), "".join(map(stamp, ("scripts/kept.py", "scripts/common.py", *also)))  # another way of reading makes all of it old
    file = where and os.path.join(where, "brain-%s.json" % name)
    try:
        with open(file, encoding="utf-8") as f:
            had = json.load(f)
        had = had["files"] if had["code"] == code else {}
    except (OSError, ValueError, KeyError, TypeError):
        had = {}
    now, new = {}, False
    for path in paths:
        mark = stamp(path)
        if not mark or had.get(path, [None])[0] != mark:
            had[path], new = [mark, make(path)], True
        now[path] = had[path]
    if file and (new or len(now) != len(had)):
        try:  # whole or not at all: two messages at once do not leave half of one
            with open("%s.%d" % (file, os.getpid()), "w", encoding="utf-8", newline="\n") as f:
                f.write(json.dumps({"code": code, "files": now}, ensure_ascii=False))
            os.replace("%s.%d" % (file, os.getpid()), file)
        except OSError:
            pass
    return {path: value for path, (_, value) in now.items()}


# ---- what validate.py has looked at ----

def everything_as_it_is(since):
    """One short text for all that validate.py looks at: each file with its date and size, where main is, and the day. "" if it cannot be trusted yet."""
    names = set(filter(None, common.git("ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0")))
    names |= {*common.document_paths(templates=True), *common.all_tables(), "brain.json"}
    for folder in ("files", "tables"):
        for at, _, some in os.walk(os.path.join(common.ROOT, folder)):
            names |= {os.path.relpath(os.path.join(at, n), common.ROOT).replace(os.sep, "/") for n in some}
    marks = [(n, stamp(n)) for n in sorted(names)]
    if any(not mark and os.path.lexists(os.path.join(common.ROOT, n)) for n, mark in marks):
        return ""
    try:
        main, day = common.git("rev-parse", "-q", "--verify", since + "^{commit}"), common.today().isoformat()
    except (Exception, SystemExit):  # brain.json cannot be read, and validate.py says why
        return ""
    return hashlib.sha256(json.dumps([main, day, sorted((k, v) for k, v in os.environ.items() if k.startswith("BRAIN_")), marks]).encode("utf-8", "surrogateescape")).hexdigest() if main else ""


def looked_at(mark=None):
    """The mark of the last time that everything was right. With `mark`, that is it from now on."""
    file = folder() and os.path.join(folder(), "brain-checked")
    try:
        if mark is not None:
            with open(file, "w", encoding="utf-8", newline="\n") as f:
                f.write(mark)
        with open(file, encoding="utf-8") as f:
            return f.read()
    except (OSError, TypeError):
        return ""


# ---- documents ----

@functools.lru_cache(maxsize=None)
def small_words():
    """The little words, that say nothing about what a message is about. Most scripts that come here never ask for them."""
    import phrases
    return phrases.stop_words()



def words_of(path):
    try:
        meta, body = common.front_matter(common.read(path))
    except common.NotText:  # validate.py names it
        return None
    small = small_words()
    # Two spaces, so that a word next to itself is still counted twice.
    spaced = lambda text: "  %s  " % "  ".join(common.tokens(text))
    title = meta.get("title", "") * 3
    size = sum(len(w) > 2 and w not in small for w in common.tokens(title + " " + body))
    return {"meta": meta, "title": spaced(title), "body": spaced(body), "size": size}


def documents():
    """{path: {meta, title, body}} of every document, its words in plain form."""
    import phrases
    return {path: d for path, d in by_file("documents", list(common.document_paths()), words_of, *phrases.FILES).items() if d}


# ---- names ----

def names_of(path):
    """For each row, the names it answers to and, for a person, the ones that could be somebody else's."""
    out = []
    for r in common.records(path):
        others = [a for a in r["aliases"].split(";") if a]
        if path == common.COMPANIES:
            sure, loose = [r["name"], *others, r["company_id"]], []
        else:
            sure, loose = [r["name"], r["person_id"], r["email"]], sorted({*map(common.plain, others), *common.tokens(r["name"])[:1]})
        out.append([[n for name in sure for n in common.to_look_for(name)], [[k, n] for k in loose for n in common.to_look_for(k)]])
    return out


def names():
    kept = by_file("names", [common.COMPANIES, common.PEOPLE], names_of)
    return kept[common.COMPANIES], kept[common.PEOPLE]


CALLED = {}


def called():
    """{id: name} of every company, for who only wants to say how some of them are called. Reading the whole table for that takes ten times as long."""
    mark = (common.ROOT, stamp(common.COMPANIES))
    if not mark[1] or CALLED.get("mark") != mark:
        CALLED.update(names=by_file("called", [common.COMPANIES], lambda path: {r["company_id"]: r["name"] for r in common.records(path)})[common.COMPANIES], mark=mark)
    return CALLED["names"]


if __name__ == "__main__":  # the start of a session prepares it, so that the first message does not wait either
    documents()
    names()
    called()
