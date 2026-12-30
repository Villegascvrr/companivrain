#!/usr/bin/env python3
"""Pages: make one from a template, rename it, move it, archive it, tick its boxes, put a picture in it. Nothing that pointed to it is left broken.

  python3 scripts/pages.py templates
  python3 scripts/pages.py new "The plan for Oak and Sons" --template account-plan --company C0004 --by ana
  python3 scripts/pages.py new "Prices of last year" --folder notes/prices --by ana
  python3 scripts/pages.py rename notes/2027-03-01-old-name.md "The new title"
  python3 scripts/pages.py move notes/2027-03-01-a-page.md playbooks          (a folder, or the whole new path)
  python3 scripts/pages.py archive notes/2027-03-01-a-page.md
  python3 scripts/pages.py restore archive/notes/2027-03-01-a-page.md
  python3 scripts/pages.py boxes [notes/2027-03-01-a-page.md]                 (what is not ticked, and who has it)
  python3 scripts/pages.py tick notes/2027-03-01-a-page.md "Call the lab"     (and its follow-up is done too)
  python3 scripts/pages.py follow notes/2027-03-01-a-page.md "Call the lab" --who ana --due 2027-04-02
  python3 scripts/pages.py put photo.jpg notes/2027-03-01-a-page.md           (a picture or a file, with the line to paste)
  python3 scripts/pages.py files                                              (pictures and files that no page shows)

Renaming and moving correct the links inside the page, the links of every page that goes to it, and the tables and views
that name it. The app does the same with the "..." of a page (web/src/lib/docs/pages.ts), and a test compares both. The pages
that the skills look for by name (scripts/data/pages.json) are written in, and stay where they are.
"""
import argparse
import json
import os
import posixpath
import re
import sys
import unicodedata
import urllib.parse
import zlib

from common import COMPANIES, FOLLOW_UPS, ROOT, NotText, add_row, config, documents, edit_row, front_matter, outside_code, quoted, read, records, today, write

with open(os.path.join(ROOT, "scripts/data/pages.json"), encoding="utf-8") as f:
    RULES = json.load(f)
DATED = re.compile(r"\d{4}-\d{2}-\d{2}-")


# ---- names and places ----

def slug(title):
    """The name of a file, from a title. The letters of any alphabet stay: only the accents of the Latin ones go."""
    t = re.sub("[\u0300-\u036f]", "", unicodedata.normalize("NFD", title.lower()))
    t = "".join(c if unicodedata.category(c)[0] in "LMN" else "-" for c in unicodedata.normalize("NFC", t))
    return re.sub("-+", "-", t).lstrip("-")[:70].rstrip("-") or "document"


def top(path):
    return path.split("/")[0] if "/" in path else ""


def why_fixed(path):
    if not path.endswith(".md"):
        return "This is not a page."
    if path in RULES["fixed"]:
        return "The skills and the scripts look for this page by its name, so it stays where it is. What it says can be changed."
    if top(path) in RULES["fixed_folders"]:
        return "This page is part of a campaign or of a table, and it stays with them."
    return None if top(path) in RULES["folders"] + ["archive"] else "This page stays where it is."


def wrong_place(path):
    folder, name = posixpath.split(path)
    if top(path) == "meetings" and (not DATED.match(name) or folder != "meetings"):
        return "A page in Meetings needs its day at the start of its name, like 2027-03-01-company-visit.md."
    if top(path) not in RULES["folders"] + ["archive"]:
        return "A page can go to %s." % ", ".join(RULES["folders"])
    ok = path.endswith(".md") and all(c in "_./-" or unicodedata.category(c)[0] in "LMN" for c in path) and "//" not in path and ".." not in path
    return None if ok else "The name of a folder has letters, numbers and dashes."


def named(title):
    """A title with something in it. Without one the page could not be saved."""
    title = " ".join(title.split())
    return title if re.search(r"\w", title) else sys.exit("NOTHING WRITTEN. A page needs a title, with letters or numbers")


def renamed(path, title):
    folder, name = posixpath.split(path)
    day = DATED.match(name)
    return posixpath.join(folder, (day.group(0) if day else "") + slug(title) + ".md")


def restored(path):
    was = re.sub(r"^archive/", "", path)
    return was if top(was) in RULES["folders"] else "notes/" + posixpath.basename(was)


# ---- links ----

ADDRESS = re.compile(r'(\]\()(<[^>\n]+>|[^)\s]+)|(^ {0,3}\[[^\]\n]+\]:[ \t]*)(<[^>\n]+>|\S+)|(\b(?:src|href)=")([^"\n]+)', re.M)


def rel_link(source, target):
    return posixpath.relpath(target, posixpath.dirname(source) or ".")


def resolve(source, p):
    out = [s for s in posixpath.dirname(source).split("/") if s]
    for seg in p.split("/"):
        if seg == "..":
            out = out[:-1]
        elif seg and seg != ".":
            out.append(seg)
    return "/".join(out)


def readdress(text, source, to):
    """Change each address of a text that goes to a file of the brain. `to` gets the file and gives its new address, or None."""
    def one(m):
        lead, raw = next((m.group(i), m.group(i + 1)) for i in (1, 3, 5) if m.group(i) is not None)
        href = raw[1:-1] if raw.startswith("<") else raw
        p, *more = href.split("#")
        if not p or p.startswith("/") or re.match(r"[a-z][a-z0-9+.-]*:", p, re.I):
            return m.group(0)
        now = to(resolve(source, urllib.parse.unquote(p)))
        if now is None:
            return m.group(0)
        full = "#".join([now, *more])
        return lead + ("<%s>" % full if (re.search(r"[\s()<>]", full) or raw != href) and not m.group(5) else full)
    return outside_code(text, lambda t: ADDRESS.sub(one, t))


def rename_in(text, was, now):
    """A path written as it is, in a sentence, in a cell or in the address of a view."""
    return re.sub(r"(?<![A-Za-z0-9_./-])(?<!\]\()((?:#/app/(?:doc|edit|raw|meeting)/)?)%s(?![A-Za-z0-9_/-])" % re.escape(was), lambda m: m.group(1) + now, text)


def words(title):
    """A title as the words of a link, where a bracket would close them."""
    return re.sub(r"[\[\]]", "", title)


def pointing(text, path, was, now, titles):
    """A document or a table that names the page."""
    if not path.endswith(".md"):
        return rename_in(text, was, now)
    href = rel_link(path, now)
    out = readdress(text, path, lambda p: href if p == was else None)
    if out != text:
        for a, b in (titles, (posixpath.basename(was), posixpath.basename(now))):
            if a != b:
                for said in dict.fromkeys([a, words(a)]):
                    for bracket in ("", "<"):
                        out = out.replace("[%s](%s%s" % (said, bracket, href), "[%s](%s%s" % (words(b), bracket, href))
    return rename_in(out, was, now)


def as_heading(title):
    return re.sub(r"^#|#$", r"\\#", re.sub(r"([\[\]<`\\])", r"\\\1", " ".join(title.split())))


def from_heading(text):
    return re.sub(r"\\([\[\]<`\\#])", r"\1", text)


def header(text, key, value):
    """A line of the header, or a new one at its end. The rest of the text is not looked at."""
    m = re.match(r"---\n(.*?)\n---(?=\n|$)", text, re.S)
    if not m:
        return text
    lines = m.group(1).split("\n")
    at = next((i for i, l in enumerate(lines) if l.startswith(key + ":")), None)
    if at is None:
        lines.append("%s: %s" % (key, value))
    else:
        lines[at] = "%s: %s" % (key, value)
    return "---\n%s\n---%s" % ("\n".join(lines), text[m.end():])


HEADING = re.compile(r"^#[ \t]+(.+)$", re.M)


def title_of(text):
    meta, _ = front_matter(text)
    head = HEADING.search(text)
    return meta.get("title") or (from_heading(head.group(1).strip()) if head else "")


def itself(text, was, now, titles, status):
    out = readdress(text, was, lambda p: posixpath.basename(now) if p == was else rel_link(now, p))
    if titles[0] != titles[1]:
        out = header(out, "title", quoted(titles[1]))
        head = HEADING.search(out)
        if head and from_heading(head.group(1).strip()) == titles[0]:
            out = out[:head.start()] + "# " + as_heading(titles[1]) + out[head.end():]
    if status:
        out = header(out, "status", status)
    return rename_in(out, was, now)


MAY_NAME = re.compile(RULES["may_name"])


def may_name():
    """Every document, table and settings file that can name a page."""
    out = []
    for folder, dirs, files in os.walk(ROOT):
        rel = os.path.relpath(folder, ROOT).replace(os.sep, "/")
        dirs[:] = sorted(d for d in dirs if d != ".git" and not (rel == "." and d in ("web", "dist", "node_modules")))
        out += [p for p in (n if rel == "." else rel + "/" + n for n in sorted(files)) if MAY_NAME.search(p)]
    return out


def move(was, now, title=None, status=None):
    fixed, wrong = why_fixed(was), wrong_place(now) if now != was else None
    if fixed or wrong:
        sys.exit(fixed or wrong)
    text = read(was)
    if not text:
        sys.exit("There is no %s" % was)
    if now != was and os.path.exists(os.path.join(ROOT, now)):
        sys.exit("There is already a page there: %s" % now)
    old = title_of(text)
    titles = (old, " ".join(title.split()) if title else old)
    changed = []
    for path in may_name():
        if path == was:
            continue
        try:
            a = read(path)
        except NotText:
            continue
        b = pointing(a, path, was, now, titles) if posixpath.basename(was) in a or urllib.parse.quote(posixpath.basename(was)) in a else a
        if a != b:
            write(path, b)
            changed.append(path)
    write(now, itself(text, was, now, titles, status))
    if now != was:
        os.remove(os.path.join(ROOT, was))
    print("%s -> %s" % (was, now) if now != was else "%s is called %r" % (now, titles[1]))
    if changed:
        print("Corrected where it was named: %s" % ", ".join(changed))


# ---- new pages ----

def templates():
    folder = os.path.join(ROOT, "templates")
    out = []
    for name in sorted(os.listdir(folder)) if os.path.isdir(folder) else []:
        if name.endswith(".md"):
            meta, body = front_matter(read("templates/" + name))
            out.append((name[:-3], meta, body))
    return out


def fill(text, values):
    """{{title}}, {{date}}, {{author}}, {{company}} and {{company_id}}. What nobody has said is "pending"."""
    return re.sub(r"\{\{\s*(\w+)\s*\}\}", lambda m: (values[m.group(1)] or "pending") if m.group(1) in values else m.group(0), text)


def new(a):
    who = next((p for p in config()["people"] if p["id"] == a.by), None) or sys.exit("There is nobody called %r in brain.json" % a.by)
    company = next((r for r in records(COMPANIES) if r["company_id"] == a.company), None) if a.company else None
    if a.company and not company:
        sys.exit("There is no company %s" % a.company)
    day, title = today().isoformat(), named(a.title)
    meta, body = {}, "\n# {{title}}\n\n"
    if a.template:
        found = {n: (m, b) for n, m, b in templates()}
        if a.template not in found:
            sys.exit("There is no template %r. There are: %s" % (a.template, ", ".join(found) or "none yet"))
        meta, body = found[a.template]
    folder = (a.folder or meta.get("folder") or "notes").strip("/")
    path = "%s/%s%s.md" % (folder, day + "-" if top(folder + "/") in ("notes", "meetings") else "", slug(title))
    wrong = wrong_place(path)
    if wrong:
        sys.exit(wrong)
    if os.path.exists(os.path.join(ROOT, path)):
        sys.exit("There is already a page called that: %s" % path)
    if a.template:
        body = readdress(body, "templates/%s.md" % a.template, lambda p: rel_link(path, p))
    values = {"title": as_heading(title), "date": day, "author": who["name"], "company": as_heading(company["name"]) if company else "", "company_id": company["company_id"] if company else ""}
    source = a.source or "%swritten by %s, %s" % ("template %s, " % a.template if a.template else "", who["name"], day)
    write(path, "---\ntitle: %s\nupdated: %s\nsource: %s\nstatus: live\n---\n%s" % (quoted(title), day, quoted(source), fill(body, values)))
    print(path)


# ---- boxes to tick. The same as web/src/lib/docs/tasks.ts ----

TASK = re.compile(r"^((?:\s|>)*(?:[-*+]|\d+[.)])[ \t]+\[)([ xX])(\][ \t]+)(.*)$")


def words_of(t):
    t = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", t)
    t = re.sub(r"^\s*(#{1,6}|>|[-*+]|\d+\.)\s+", "", t)
    return " ".join(re.sub(r"\*\*|__|`", "", t).split())[:300].strip()


def boxes_of(path):
    """Every box: the number of its line, whether it is ticked, its words, and where a follow-up made from it says it comes from."""
    lines, out, seen = read(path).split("\n"), [], {}
    for i, l in enumerate(lines):
        m = TASK.match(l.rstrip("\r"))
        if m:
            said = words_of(m.group(4))
            seen[said] = seen.get(said, 0) + 1
            out.append((i, m.group(2) != " ", said, "%s: %s%s" % (path, said, " #%d" % seen[said] if seen[said] > 1 else "")))
    return out


def tied(source):
    return next((f for f in records(FOLLOW_UPS) if f.get("source") == source and f["status"] != "dropped"), None)


def boxes(page):
    pages = [page] if page else [p for p, _, _ in documents() if not p.startswith("archive/")]
    n = 0
    for p in pages:
        left = [b for b in boxes_of(p) if not b[1]]
        if left:
            print(p)
        for _, _, said, source in left:
            f = tied(source)
            print("  [ ] %s%s" % (said, " (%s, %s by %s)" % (f["followup_id"], f["due"], f["owner"]) if f else ""))
            n += 1
    print("%d %s without a tick" % (n, "box" if n == 1 else "boxes"))


def one_box(page, said):
    """The box that somebody names, by its words or a part of them."""
    every = boxes_of(page)
    low = " ".join(said.lower().split())
    found = [b for b in every if b[3].split(": ", 1)[1].lower() == low] or [b for b in every if low in b[2].lower()]
    if len(found) != 1:
        sys.exit(("No box says that. " if not found else "Several boxes say that. ") + "This page has: " + "; ".join(b[3].split(": ", 1)[1] for b in found or every))
    return found[0]


def tick(page, said, done=True):
    i, was, said, source = one_box(page, said)
    if was != done:
        lines = read(page).split("\n")
        lines[i] = TASK.sub(lambda m: m.group(1) + ("x" if done else " ") + m.group(3) + m.group(4), lines[i])
        write(page, header("\n".join(lines), "updated", today().isoformat()))
    f = tied(source)
    if f and (f["status"] == "done") != done:
        edit_row(FOLLOW_UPS, f["followup_id"], {"status": "done" if done else "open"})
    print("%s: %s%s" % ("ticked" if done else "not ticked", said, ", and %s is %s" % (f["followup_id"], "done" if done else "open") if f else ""))


def follow(a):
    _, was, said, source = one_box(a.page, a.words)
    f = tied(source)
    if was or f:
        sys.exit("NOT ADDED. " + ("That box is ticked already." if was else "It is a follow-up already: %s, %s, %s." % (f["followup_id"], f["owner"], f["due"])))
    if a.who not in [p["id"] for p in config()["people"]]:
        sys.exit("NOT ADDED. --who is the id of somebody in brain.json, and not %r." % a.who)
    if not re.fullmatch(r"\d{4}-\d\d-\d\d", a.due):
        sys.exit("NOT ADDED. --due is a day, like 2027-03-02.")
    kinds = [k["id"] for k in config()["kinds"]]
    if a.kind not in kinds:
        sys.exit("NOT ADDED. --kind can be %s." % ", ".join(kinds))
    if a.company and a.company not in [c["company_id"] for c in records(COMPANIES)]:
        sys.exit("NOT ADDED. No company has the id %s. Look for it with crm.py find." % a.company)
    print(add_row(FOLLOW_UPS, {"due": a.due, "owner": a.who, "company_id": a.company or "", "what": said, "kind": a.kind, "status": "open", "source": source}))


# ---- pictures and files ----

def put(name, page):
    """Copies a file of the machine into files/, if it is one of those that can be there, and says the line that shows it."""
    with open(os.path.join(ROOT, "scripts/data/files.json"), encoding="utf-8") as f:
        rules = json.load(f)
    try:
        with open(name, "rb") as f:
            data = f.read()
    except OSError as e:
        sys.exit("NOT PUT. %s cannot be opened: %s" % (name, e.strerror.lower()))
    ext = os.path.splitext(name)[1][1:].lower()
    kind = rules["kinds"].get(ext)
    if not kind or not data.hex().startswith(kind["starts"]):
        sys.exit("NOT PUT. " + ("It says that it is %s and it does not start like one." % ext if kind else "It can be one of these: %s. A drawing in SVG goes in as a PNG." % ", ".join(rules["kinds"])))
    if b"vbaProject.bin" in data:
        sys.exit("NOT PUT. It has macros, which are programs. Save it without them.")
    if len(data) > rules["max"]:
        sys.exit("NOT PUT. It has %.1f MB, and a file can have %d MB at most. Make it smaller first." % (len(data) / 1e6, rules["max"] // 1000000))
    said = re.sub(r"[-_]+", " ", os.path.splitext(os.path.basename(name))[0]).strip()
    path = "files/%s/%s-%s.%s" % (today().isoformat()[:7], slug(said)[:50], ("%08x" % zlib.crc32(data))[-6:], ext)
    whole = os.path.join(ROOT, path)
    os.makedirs(os.path.dirname(whole), exist_ok=True)
    with open(whole, "wb") as f:
        f.write(data)
    picture = kind["type"].startswith("image/")
    print("%s\nWrite this in the page%s:\n%s[%s](%s)" % (path, ", with what it shows in a few words" if picture else "", "!" if picture else "", as_heading(said), rel_link(page, path)))
    if len(data) > 1000000 and picture:
        print("It has %.1f MB. The app makes pictures smaller before it saves them. If you can, do it too: 2000 pixels of width are enough." % (len(data) / 1e6))


def files():
    """What is in files/ and no page or table names."""
    everything = []
    for folder, _, names in os.walk(os.path.join(ROOT, "files")):
        everything += [os.path.relpath(os.path.join(folder, n), ROOT).replace(os.sep, "/") for n in names if not n.startswith(".")]
    text = urllib.parse.unquote("\n".join(read(p) for p in may_name()))
    alone = [p for p in sorted(everything) if posixpath.basename(p) not in text]
    for p in alone:
        print("%s  %d KB" % (p, os.path.getsize(os.path.join(ROOT, p)) // 1000))
    print("%d files, %d that no page shows%s" % (len(everything), len(alone), ". Remove one only when a person says so" if alone else ""))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(dest="what", required=True)
    s.add_parser("templates")
    s.add_parser("files")
    n = s.add_parser("new")
    n.add_argument("title")
    for name, text in (("--template", "one of `templates`"), ("--company", "the id of a company, like C0004"), ("--folder", "where it goes"), ("--source", "where what it says comes from")):
        n.add_argument(name, help=text)
    n.add_argument("--by", required=True, help="the id of who asks for it, from brain.json")
    r = s.add_parser("rename")
    r.add_argument("page")
    r.add_argument("title")
    m = s.add_parser("move")
    m.add_argument("page")
    m.add_argument("to")
    s.add_parser("boxes").add_argument("page", nargs="?")
    for name in ("tick", "untick"):
        t = s.add_parser(name)
        t.add_argument("page")
        t.add_argument("words")
    f = s.add_parser("follow")
    f.add_argument("page")
    f.add_argument("words")
    f.add_argument("--who", required=True, help="the id of who does it")
    f.add_argument("--due", required=True, help="the day, like 2027-03-02")
    f.add_argument("--company", help="the id of the company, if it is about one")
    f.add_argument("--kind", default="admin", help="one of the kinds of crm/follow-ups.csv")
    u = s.add_parser("put")
    u.add_argument("file")
    u.add_argument("page")
    for name in ("archive", "restore"):
        s.add_parser(name).add_argument("page")
    a = p.parse_args()
    if a.what == "templates":
        for name, meta, _ in templates():
            print("%s  %s%s" % (name, meta.get("title", ""), ". " + meta["about"] if meta.get("about") else ""))
    elif a.what == "files":
        files()
    elif a.what == "boxes":
        boxes(a.page)
    elif a.what in ("tick", "untick"):
        tick(a.page, a.words, a.what == "tick")
    elif a.what == "follow":
        follow(a)
    elif a.what == "put":
        put(a.file, a.page)
    elif a.what == "new":
        new(a)
    elif a.what == "rename":
        title = named(a.title)
        move(a.page, renamed(a.page, title), title)
    elif a.what == "move":
        to = a.to.strip("/")
        move(a.page, to if to.endswith(".md") else to + "/" + posixpath.basename(a.page))
    elif a.what == "archive":
        if top(a.page) == "archive":
            sys.exit("It is already in the archive.")
        move(a.page, "archive/" + a.page, status="archived")
    else:
        if top(a.page) != "archive":
            sys.exit("It is not in the archive.")
        move(a.page, restored(a.page), status="live")


if __name__ == "__main__":
    main()
