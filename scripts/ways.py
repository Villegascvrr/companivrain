#!/usr/bin/env python3
"""The ways of doing things: who changed what, and what it reaches. The table is playbooks/ways.csv.

  ways.py                                  the ways that hold now
  ways.py for "send Yann a quote"          what comes out when somebody is about to do that
  ways.py why quote                        how it was done before, who changed it and why
  ways.py places "21 days" --when "quote; offer"          every place where the old way is written
  ways.py add --by ana --rule "A quote is valid for 15 days" --words "from now on quotes last 15 days, not 21" \\
              --when "quote; offer" --page playbooks/pricing.md --old "21 days" --replaces W0003 --why "..."
              [--for sales | C0001 | ana]   for everybody, unless it says a team, a customer or a person
  ways.py change W0012 --to "15 days" [--old "21 days"] [--not F0031] [--also notes/x.md:12]     writes the new way in all those places
  ways.py settle W0012 --by ana --yes | --no [--why "..."]                     whoever decides it answers
  ways.py drop W0012 --by ana --why "..."  it does not hold any more, and nothing takes its place
  ways.py check                            old ways still written, ways that disagree, ways nobody needs

A way is said once. The hooks bring it out when somebody is about to do that thing, and the first time they say whose it is.
"""
import argparse
import datetime
import hashlib
import json
import os
import re
import shlex
import sys

import outside
import phrases
from common import (COMPANIES, DEALS, FOLLOW_UPS, LOG, PEOPLE, ROOT, SEEN, WAYS, with_words, add_row, closed, config, documents, edit_row, front_matter,
                    git, line, named, parse, plain, read, records, speaker, stage_name, today, tokens, write)
import yes

COLUMNS = "way_id,date,by,rule,words,why,when,for,page,replaces,old,changed,status,decided_by"
SEEN_COLUMNS = "seen_id,way_id,who,first,last"
STATUS = {"live", "waiting", "replaced", "dropped"}
QUIET = 30 * 60  # seconds until a way comes out again in the same session
NEWS = 30  # days that a change is still news for somebody who has not met it
UNUSED = 180  # days without anybody needing it
LINES = 6
NOT_YET = "not yet"  # in "changed": somebody changed it in the app, and nobody has looked for the other places
SMALL = set("the and for with this that from have has was are our you your what when who how a an of to in on at is it be we do "
            "not only also goes does into anything".split())


def split(cell):
    return [x.strip() for x in (cell or "").split(";") if x.strip()]


def stem(word):
    word = word[:-1] if len(word) > 4 and word.endswith("s") else word
    return word[:-1] if len(word) > 4 and word[-1] in "ey" else word


def is_word(asked, word):
    """'quote' also finds quotes, quoted and quoting. A short word has to be the same one."""
    s = stem(asked)
    return word == asked or word == asked + "s" or (len(s) > 3 and word.startswith(s) and len(word) - len(s) < 4)


def about(way, words):
    """Whether these words are about the thing that a way is for. In "promise a date", both have to be there."""
    return any(all(any(is_word(t, w) for w in words) for t in tokens(item) if t not in SMALL) and tokens(item) for item in split(way["when"]))


# ---- who it is for ----

def teams(person):
    return {plain(t) for t in split(person.get("team") or "")}


def reaches(way, who, companies=(), people=()):
    """Which part of "for" fits: 3 for this customer, 2 for this person, 1 for their team, 0 for everybody. None if it is not for them.

    When nobody knows who is talking, the ways of a team come out too: too much is better than a promise broken.
    """
    fits = []
    for f in split(way["for"]) or ["all"]:
        if re.fullmatch(r"[CP]\d+", f):
            fits += [3] if f in companies or f in people else []
        elif f == "all":
            fits.append(0)
        elif who and f == who["id"]:
            fits.append(2)
        elif plain(f) in {t for p in config()["people"] for t in teams(p)} and (not who or plain(f) in teams(who)):
            fits.append(1)
    return max(fits) if fits else None


def is_customer(way):
    return any(re.fullmatch(r"[CP]\d+", f) for f in split(way["for"]))


def for_words(way, names=None):
    """"for Hotel Mar", "for sales". Nothing when it is for everybody."""
    out = [f for f in split(way["for"]) if f != "all"]
    if not out:
        return ""
    if names is None:
        names = {**{r["company_id"]: r["name"] for r in records(COMPANIES)}, **{r["person_id"]: r["name"] for r in records(PEOPLE)},
                 **{p["id"]: p["name"] for p in config()["people"]}}
    return "for " + " and ".join(names.get(f, f) for f in out)


def name_of(who):
    return next((p["name"] for p in config()["people"] if p["id"] == who), who)


def ago(day):
    n = (today() - datetime.date.fromisoformat(day)).days
    return "today" if n <= 0 else "yesterday" if n == 1 else "%d days ago" % n if n < 14 else "on %s" % day


# ---- what this copy has already said. It stays in .git until the next save ----

def place():
    git_dir = os.path.join(ROOT, ".git")
    if os.path.isfile(git_dir):  # a worktree
        with open(git_dir, encoding="utf-8") as f:
            git_dir = os.path.join(ROOT, f.read().partition("gitdir:")[2].strip())
    return os.path.join(git_dir, "brain-ways.json") if os.path.isdir(git_dir) else ""


def load():
    try:
        with open(place(), encoding="utf-8") as f:
            d = json.load(f)
        return {"given": dict(d["given"]), "used": dict(d["used"])}
    except (OSError, ValueError, KeyError, TypeError):
        return {"given": {}, "used": {}}


def store(d):
    try:
        with open("%s.%d" % (place(), os.getpid()), "w", encoding="utf-8", newline="\n") as f:
            json.dump(d, f)
        os.replace("%s.%d" % (place(), os.getpid()), place())
    except OSError:
        pass


def tidy(text):
    """decisions.md after a merge that kept both sides: no key twice in its header, and a blank line before each decision."""
    m = re.match(r"---\n(.*?\n)---\n", text, re.S)
    if m:
        lines, head = m[1].splitlines(), {}
        for l in lines:
            key = l.split(":")[0]
            head[key] = max(head[key], l) if key == "updated" and key in head else head.get(key, l)
        text = "---\n%s\n---\n%s" % ("\n".join(head.values()), text[m.end():])
    return re.sub(r"(?<!\n)\n(## \d{4}-)", r"\n\n\1", text)


def keep():
    """save.sh calls it: who has met which way, and when, goes into the table. A day is only moved when a month has passed."""
    text = read("decisions.md")
    if tidy(text) != text:
        write("decisions.md", tidy(text))
    d = load()
    if not d["used"] or not read(SEEN).strip():
        return
    have = {r["seen_id"]: r for r in records(SEEN)}
    live = {w["way_id"] for w in records(WAYS)}
    new = []
    for key, days in sorted(d["used"].items()):
        way, _, who = key.partition("@")
        if way not in live:
            continue
        if key not in have:
            new.append(line([key, way, who, days[0], days[1]]))
        elif days[1] > have[key]["last"] and (datetime.date.fromisoformat(days[1]) - datetime.date.fromisoformat(have[key]["last"])).days > 30:
            edit_row(SEEN, key, {"last": days[1]})
    if new:
        text = read(SEEN)
        write(SEEN, text + ("" if text.endswith("\n") else "\n") + "".join(new))
    store({**d, "used": {}})


# ---- when somebody is about to do that thing ----

def known(way, me, seen):
    return not me or way["by"] == me["id"] or me["id"] in split(way["decided_by"]) or "%s@%s" % (way["way_id"], me["id"]) in seen


def told(way, new, names=None):
    where = ", ".join(filter(None, [way["way_id"], way["page"]]))
    scope = for_words(way, names)
    if not new:
        return "- %s%s (%s)" % (way["rule"].rstrip("."), ", " + scope if scope else "", where)
    before = " Before: %s." % old_way(way) if old_way(way) else ""
    why = " Why: %s." % way["why"].rstrip(".") if way["why"] else ""
    return "- NEW FOR THEM. %s %s this %s%s: %s.%s%s (%s)" % (
        name_of(way["by"]), "changed" if before else "asked for", ago(way["date"]), ", " + scope if scope else "", way["rule"].rstrip("."), before, why, where)


def old_way(way):
    """How it was, in words. "@tom" only says who had said the opposite."""
    rows = {w["way_id"]: w["rule"].rstrip(".") for w in records(WAYS)}
    return "; ".join(filter(None, (rows.get(r, re.sub(r"\s*@\w+", "", r)).strip() for r in split(way["replaces"]))))


def matching(words, companies=(), people=(), who=None, rows=None):
    """[(fit, way)] of what holds, or waits for an answer, for whoever is about to do something with these words."""
    out = []
    if companies:  # "never call the hotels before eleven" has to come out with the name of a hotel
        words = [*words, *(t for r in records(COMPANIES) if r["company_id"] in companies for t in tokens(r["type"]))]
    for w in records(WAYS) if rows is None else rows:
        if w["status"] in ("live", "waiting"):
            fit = reaches(w, who, companies, people)
            # What is said about one customer comes out as soon as the customer does.
            if fit is not None and (about(w, words) or (fit == 3 and not split(w["when"]))):
                out.append((fit, w))
    return out


def block(words, companies=(), people=(), session="", me=False):
    """What the hook says. It remembers what it said, so that nothing comes out twice in half an hour."""
    rows = records(WAYS)
    if not rows:
        return ""
    me = speaker() if me is False else me
    found = matching(words, companies, people, me, rows)
    if not found:
        return ""
    now, day = datetime.datetime.now().timestamp(), today().isoformat()
    d, seen = load(), {r["seen_id"] for r in records(SEEN)}
    given = {k: v for k, v in d["given"].get(session, {}).items() if now - v < QUIET} if session else {}
    fresh = lambda w: not known(w, me, seen | set(d["used"])) and (today() - datetime.date.fromisoformat(w["date"])).days <= NEWS
    found = [(fresh(w), fit, w) for fit, w in found if w["way_id"] not in given]
    if not found:
        return ""
    found.sort(key=lambda x: (not x[0], -x[1], x[2]["status"] != "live", x[2]["way_id"]))
    out = []
    for new, _, w in found[:LINES]:
        if w["status"] == "live":
            out.append(told(w, new))
        else:
            holds = " Until then: %s." % old_way(w) if old_way(w) else ""
            out.append('- NOT SETTLED (%s). %s said "%s" and %s has not answered.%s Use what holds, and say that it is open' % (
                w["way_id"], name_of(w["by"]), w["rule"].rstrip("."), " and ".join(name_of(p) for p in waits_for(w)) or "nobody", holds))
    if len(found) > LINES:
        out.append("- and %d more: python3 scripts/ways.py" % (len(found) - LINES))
    for _, _, w in found[:LINES]:
        given[w["way_id"]] = now
        if me and w["status"] == "live":
            key = "%s@%s" % (w["way_id"], me["id"])
            before = d["used"].get(key, [day, day])
            d["used"][key] = [before[0], max(before[1], day)]
    if session:
        d["given"] = {**dict([(k, v) for k, v in d["given"].items() if k != session][-20:]), session: given}
    store(d)
    levels = {fit for _, fit, w in found if w["status"] == "live"}
    return "HOW THIS IS DONE HERE. It holds for what you are about to do%s%s\n%s" % (
        ". Say what is new for them in one line, by name" if any(n for n, _, _ in found) else "",
        ". If two do not fit, the narrower one wins" if len(levels) > 1 else "", "\n".join(out))


# How people say that something will be done in another way. It only points at the skill, and the agent decides what it was.
SOUNDS = re.compile(r"\b(from now on|from today on|from here on|going forward|starting (today|tomorrow|now|monday|next week)|as of (today|now)|no longer (do|send|give|offer|use|call|write|accept)|"
                    r"we now (do|send|give|offer|use|call|write|ask)|in (another|a different) (order|way) now|(change|changed|changing) (how|the way) we|every time (you|we|somebody)|"
                    r"a partir de ahora|de ahora en adelante|desde ahora|a partir d'aujourd'hui|à partir de maintenant|desormais|désormais|ab jetzt|a partir de agora|d'ora in poi)\b"
                    r"|(^|[.!?:;,\n]\s*|\b(and|so|but|please|que|y|con est[ea]|with this one|with them|with him|with her),?\s+)(always|never|don't ever|siempre|nunca|toujours|jamais)\s+\w+"
                    r"|(^|[.!?\n]\s*)(before|when(ever)?|every time) [^.!?\n]{3,80}?,?\s(always|never|ask|check|make sure|first)\b", re.I)


MAYBE = "THIS MAY BE A WAY OF DOING THINGS"


def sounds(message):
    """The words that make a message sound like a way of doing things, or nothing. The skill `correct` of scripts/data/phrases.json has more languages."""
    m = SOUNDS.search(message) if not message.rstrip().endswith("?") else None
    return " ".join(m.group(0).split()).strip(" ,.:;") if m else phrases.heard("correct", message)


def nudge(message):
    heard = sounds(message)
    return "" if not heard else (
        '%s ("%s"), and not a comment. If it will be as true next time, use the skill correct: say in one '
        "line what you understood and what it reaches, and change it everywhere. If it is only about this case, go on." % (MAYBE, heard))


def for_message(message, companies=(), people=(), session=""):
    """What the hook that runs with each message prints."""
    return "\n\n".join(filter(None, [nudge(message), block(tokens(message), [c["company_id"] for c in companies], [p["person_id"] for p in people], session)]))


ACTS = re.compile(r"scripts/(crm|campaign|routines)\.py['\"]?\s+(.*)", re.S)


def for_tool(call):
    """The same for what the agent is doing: a skill it opens, a row it writes, a message it leaves in a mailbox."""
    name, given = call.get("tool_name") or "", call.get("tool_input") or {}
    if name == "Skill":
        skill = str(given.get("skill") or "").split(":")[-1]
        text = read(".claude/skills/%s/SKILL.md" % skill) if re.fullmatch(r"[\w-]+", skill) else ""
        said = front_matter(text)[0].get("description", "").split(". Use it")[0]
        text = " ".join([skill, said, str(given.get("args") or "")])
        looked = str(given.get("args") or "")
    elif name in ("Bash", "PowerShell"):
        did = ACTS.search(given.get("command") or "")
        if not did or not re.match(r"(draft|step|move|preview|schedule)\b", did[2]):
            return ""
        text = looked = did[2]
        if did[2].startswith(("step", "move")):  # what somebody said is not what we are doing. The stage is
            stage = re.search(r"--stage\s+(\"[^\"]*\"|'[^']*'|\S+)|^move\s+\S+\s+(\"[^\"]*\"|'[^']*'|\S+)", did[2])
            text = (stage[1] or stage[2]) if stage else ""
            text += " " + stage_name(text.strip("\"'"))
        elif did[2].startswith(("draft", "preview")):
            text = "message write " + " ".join(re.findall(r"--channel\s+(\S+)", did[2])) + (did[2].partition("<<")[2] or "")
    elif name.startswith("mcp__"):
        text = looked = json.dumps(given, ensure_ascii=False)[:4000]
        text += " " + re.sub(r"[_-]+", " ", name.split("__")[-1])
        if re.search(r"draft|send|reply|forward", name, re.I):
            text += " email message write"
        if re.search(r"event", name, re.I):
            text += " meeting visit call calendar"
    else:
        return ""
    ids = set(re.findall(r"\b[CPD]\d{4,}\b", looked))
    companies, people, _ = named(looked)
    everybody = records(PEOPLE)
    people = [p for p in everybody if p in people or p["person_id"] in ids or (p["email"] and p["email"].lower() in looked.lower())]
    of = {c["company_id"] for c in companies} | {p["company_id"] for p in people} | {d["company_id"] for d in records(DEALS) if d["deal_id"] in ids}
    session = "%s %s" % (call.get("session_id") or "", call.get("agent_id") or "")
    return block(tokens(text), of | ids, {p["person_id"] for p in people}, session.strip())


# ---- where the old way is written ----

UNITS = (("day", "day days jour jours día días dia dias tag tage tagen giorno giorni dag dagen"),
         ("week", "week weeks semaine semaines semana semanas woche wochen settimana settimane weken"),
         ("month", "month months mois mes meses mês monat monate monaten mese mesi maand maanden"),
         ("hour", "hour hours heure heures hora horas stunde stunden ora ore uur uren"))
NUMBERS = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen "
           "nineteen").split()
TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split()


def in_letters(n):
    return NUMBERS[n] if n < 20 else TENS[n // 10 - 2] + ("-" + NUMBERS[n % 10] if n % 10 else "") if n < 100 else ""


def forms(text):
    """{how it can be written: a name for that form}. "21 days" is also 21-day, twenty-one days, 21 jours and three weeks."""
    m = re.fullmatch(r"(\d+)[ -](\w+)", text.strip())
    unit = next((u for u in UNITS if m and m[2].lower() in u[1].split()), None)
    if not unit:
        return {text.strip(): "same"}
    n, out = int(m[1]), {}
    for w in unit[1].split():
        out["%d %s" % (n, w)] = "%%s %s" % w
    out["%d-%s" % (n, unit[0])] = "%%s-%s" % unit[0]
    if in_letters(n):
        out["%s %s" % (in_letters(n), unit[0] + ("" if n == 1 else "s"))] = "%%s %s" % (unit[0] + "s")
        out["%s-%s" % (in_letters(n), unit[0])] = "%%s-%s" % unit[0]
    if unit[0] == "day" and n % 7 == 0:
        weeks = n // 7
        for w in (str(weeks), in_letters(weeks)):
            if w:
                out["%s week%s" % (w, "" if weeks == 1 else "s")] = "%s days"
    return out


def finder(old):
    every = [f for o in split(old) for f in forms(o)]
    return re.compile(r"(?<![\w.,/])(%s)(?![\w-])" % "|".join(re.escape(f).replace(r"\ ", r"\s+") for f in sorted(every, key=len, reverse=True)), re.I) if every else None


STAY = ("sent", "outside")  # kinds that no program changes
HISTORY = ("archive/", "meetings/", ".claude/skills/correct/")  # what was true then, and the skill that explains all this with examples
RULES = {"playbooks/guard.json": "a check", "brain.json": "a setting", "settings/tools.json": "a tool", "scripts/data/defaults.json": "a setting"}


def finished(path):
    m = re.match(r"campaigns/([^/]+)/", path)
    return bool(m) and front_matter(read("campaigns/%s/README.md" % m[1]))[0].get("phase") == "finished"


def lines_of(path, text):
    """(number, heading above, line) of a text, without its header."""
    head, skip = "", False
    for i, l in enumerate(text.split("\n"), 1):
        if i == 1 and l == "---":
            skip = True
        elif skip:
            skip = l != "---"
        else:
            if l.startswith("#"):
                head = l
            yield i, head, l


def places(old, when, way=""):
    """Every place with the old way: [{ref, path, kind, text, theirs}]. `theirs` is a cell or a document with words from outside.

    kind is "change" (it is used, and it is about this), "perhaps" (the words are there and nothing says that it is about this),
    "outside" (somebody else wrote it, so no program touches it),
    "hand" (a check or a setting, which no program can rewrite) and "sent" (it went out, so it stays).
    """
    find, out = finder(old), []
    if not find:
        return out
    long = [f for f in split(old) if len([t for t in tokens(f) if t not in SMALL]) > 3]  # such a text can only be about this

    def look(ref, path, text, around="", kind="change", theirs=False):
        hit = find.search(text)
        if hit and not (way and way in text):  # a line that names the way tells the story on purpose
            sure = about({"when": when}, tokens(text + " " + around)) or any(plain(f) in plain(text) for f in long) or not split(when)
            if not sure and "week" in hit.group(0).lower() and "week" not in old.lower():
                return  # three weeks are 21 days, but nothing says that they are these ones
            out.append({"ref": ref, "path": path, "kind": kind if sure or kind in STAY else "perhaps", "text": " ".join(text.split()), "at": hit.group(0), "sure": sure, "theirs": theirs})

    pages = [(p, m, read(p)) for p, m, _ in documents()] + [("CLAUDE.md", {}, read("CLAUDE.md"))]
    for folder in (".claude/skills", ".claude/agents"):
        for at, _, names in os.walk(os.path.join(ROOT, folder)):
            for n in sorted(names):
                p = os.path.relpath(os.path.join(at, n), ROOT).replace(os.sep, "/")
                if n.endswith(".md"):
                    pages.append((p, front_matter(read(p))[0], read(p)))
    for path, meta, text in pages:
        if not find.search(text) or finished(path):
            continue
        # What somebody else wrote is named and never changed, also when it is in the archive. Our own old pages say what was true then.
        alien = outside.is_outside(meta, path) and not path.startswith((".claude/", "meetings/", "decisions.md"))
        if not alien and (path.startswith(HISTORY) or path == "decisions.md" or meta.get("status") == "archived"):
            continue
        for n, head, l in lines_of(path, text):
            # The name of a page is not what each of its lines is about: a price page also says when an invoice is due.
            look("%s:%d" % (path, n), path, l, head, "outside" if alien else "perhaps" if path.startswith("notes/") else "change", alien)
    for path, what in RULES.items():
        for n, l in enumerate(read(path).split("\n"), 1):
            look("%s:%d" % (path, n), path, l, kind="hand")
    try:
        for r in json.loads(read("routines/routines.json") or "[]"):
            look("routines/routines.json:%s" % r["id"], "routines/routines.json", r.get("prompt", ""))
    except (ValueError, KeyError, AttributeError, TypeError):
        pass
    over = closed()
    for path, cols, of in ((LOG, ("summary",), lambda r: "change" if r["direction"] == "draft" else "sent" if r["direction"] in ("out", "both") else None),
                           (FOLLOW_UPS, ("what",), lambda r: "change" if r["status"] in ("open", "waiting") else None),
                           (DEALS, ("next_step",), lambda r: "change" if r["stage"] not in over else None),
                           (COMPANIES, ("notes",), lambda r: "change"), (PEOPLE, ("prefers", "notes"), lambda r: "change")):
        for r in records(path):
            kind = of(r)
            for c in cols if kind else ():
                look(next(iter(r.values())), path, r[c], kind=kind, theirs=True)
    folder = os.path.join(ROOT, "campaigns")
    for c in sorted(os.listdir(folder)) if os.path.isdir(folder) else []:
        for r in records("campaigns/%s/sent.csv" % c):
            look(r["sent_id"], "campaigns/%s/sent.csv" % c, r["text"], kind="sent")
    return [p for p in out if p["kind"] not in STAY or p["sure"]]


def shown(p, piece, dots=""):
    """A piece of a place as it is printed. What a stranger may have written comes between the marks, and says if it looks like an order."""
    return outside.quoted(dots + piece) + outside.warning(p["text"]) if p["theirs"] else dots + piece


def noted(found):
    return [outside.NOTE] if any(p["theirs"] for p in found) else []


def show(found, verbose=True):
    names = (("change", "WRITTEN IN THE OLD WAY. Change them all"), ("hand", "A CHECK OR A SETTING. Change it by hand, and try it"),
             ("perhaps", "THE SAME WORDS, perhaps about something else. Read them"), ("sent", "ALREADY SENT. It stays. Tell the person"),
             ("outside", "FROM OUTSIDE, not changed. If one is a page of ours, change it by hand"))
    out = []
    for kind, title in names:
        rows = [p for p in found if p["kind"] == kind]
        if rows:
            out.append("%s (%d)" % (title, len(rows)))
            for p in rows:
                at = max(0, p["text"].lower().find(p["at"].lower().split()[0]) - 90)
                ref = p["ref"] if p["ref"].startswith(p["path"]) else "%s in %s" % (p["ref"], p["path"])
                out.append("- %s  %s" % (ref, shown(p, p["text"][at:at + 200], "..." if at else "")))
    return "\n".join(out + noted(found)) or "The old way is not written anywhere."


# ---- who decides ----

def subjects():
    """The table "Who decides what" of context/how-we-work.md: [(what, [ids], do they all have to say yes, the limit)]."""
    out, inside = [], False
    team = [p for p in config()["people"] if not p.get("left")]
    for l in read("context/how-we-work.md").split("\n"):
        cells = [c.strip() for c in l.strip().strip("|").split("|")] if l.strip().startswith("|") else []
        if len(cells) < 2:
            inside = False
        elif [c.lower() for c in cells[:2]] == ["what", "who"]:
            inside = True
        elif inside and not re.fullmatch(r":?-+:?", cells[0]):
            words = tokens(cells[1])
            who = [p["id"] for p in team if plain(p["id"]) in words or tokens(p["name"])[0] in words]
            if who:
                out.append((cells[0], who, bool({"and", "both", "together", "all"} & set(words)), cells[2] if len(cells) > 2 else ""))
    return out


def decides(way):
    """Who has the last word on what a way is about: (what, [ids], all of them, the limit), or None."""
    page = os.path.basename(way["page"]).split(".")[0]
    near, far = tokens(way["when"] + " " + page), tokens(way["rule"])
    for s in subjects():
        words = [t for t in tokens(s[0]) if len(t) > 3 and t not in SMALL]
        in_near = [t for t in words if any(is_word(t, w) for w in near)]
        if in_near or len([t for t in words if any(is_word(t, w) for w in far)]) > 1:
            return s
    return None


def waits_for(way):
    """Whose yes is still missing. When nobody else has to say it and it waits, it is for whoever said it to confirm."""
    return missing_yes(way) or ([way["by"]] if way.get("status") == "waiting" and not way["decided_by"] else [])


def missing_yes(way):
    given = {way["by"], *split(way["decided_by"])}
    s = decides(way)
    if s:
        if s[2]:
            return [p for p in s[1] if p not in given]
        return [] if given & set(s[1]) else s[1]
    against = {w["by"] for w in records(WAYS) if w["way_id"] in split(way["replaces"])} | set(re.findall(r"@(\w+)", way["replaces"]))
    return [p for p in sorted(against - given) if any(x["id"] == p and not x.get("left") for x in config()["people"])]


# ---- writing ----

def stop(text):
    sys.exit("NOTHING WRITTEN. " + text)


def one(ref):
    return next((w for w in records(WAYS) if w["way_id"] == ref), None) or stop("There is no way %s. python3 scripts/ways.py gives them" % ref)


def someone(ref):
    return next((p["id"] for p in config()["people"] if not p.get("left") and (p["id"] == ref or plain(p["name"]) == plain(ref) or tokens(p["name"])[0] == plain(ref))), None) \
        or stop("Nobody who works here is called %r" % ref)


def flat(text):
    return " ".join((text or "").split())


def wrong(way, ids=None):
    """What a row says that cannot be, in sentences. validate.py asks, and web/src/lib/brain/ways.ts says the same."""
    ids = ids or {**{r["company_id"]: 1 for r in records(COMPANIES)}, **{r["person_id"]: 1 for r in records(PEOPLE)}}
    people = {p["id"] for p in config()["people"]}
    groups = {t for p in config()["people"] for t in teams(p)}
    out = []
    if not way["rule"].strip():
        out.append("has no rule. One sentence that says what to do")
    if way["by"] not in people:
        out.append("was said by %r, who is not in brain.json" % way["by"])
    for f in split(way["for"]) or ["all"]:
        if f != "all" and f not in people and plain(f) not in groups and f not in ids:
            out.append("is for %r. It can be all, a team, a person of the team, a company or a contact" % f)
    if not split(way["when"]) and not is_customer(way):
        out.append("does not say when it is needed. Without it nobody would ever see it")
    if way["page"] and not os.path.exists(os.path.join(ROOT, way["page"].split("#")[0])):
        out.append("is in %s, which does not exist" % way["page"])
    return out


def stamp(text):
    return re.sub(r"\A(---\n(?:.*\n)*?updated: )\d{4}-\d{2}-\d{2}", lambda m: m[1] + today().isoformat(), text, count=1)


def heading_of(rule, day):
    return "%s. %s" % (day, flat(rule).rstrip("."))


def decide(way, sent=()):
    """Write it on top of decisions.md, in the way that the document already has. web/src/lib/docs/decide.ts does the same."""
    text = read("decisions.md")
    if not text:
        return
    title = heading_of(way["rule"], way["date"])
    if "## %s\n" % title in text:
        return
    who = [way["by"], *[p for p in split(way["decided_by"]) if p != way["by"]]]
    replaces = old_way(way)
    scope = for_words(way)
    said = ['In the words of %s: "%s"' % (name_of(way["by"]), flat(way["words"]).rstrip(".")) if way["words"] else "", flat(way["why"]).rstrip("."),
            "Only %s" % scope if scope else "", "Kept as %s, and written in %s" % (way["way_id"], way["page"]) if way["page"] else "Kept as %s" % way["way_id"],
            "Went out before with the old way, and stays as it was: %s" % ", ".join(sent) if sent else ""]
    said = " ".join(s + "." for s in said if s)
    bullets = re.search(r"^- \*\*Who:\*\*", text, re.M) and not re.search(r"^\*\*Who:\*\*", text, re.M)
    entry = ("## %s\n\n- **Who:** %s.\n- **Why:** %s\n- **Replaces:** %s.\n\n" if bullets else "## %s\n\n**Who:** %s.%s%s\n%s\n\n")
    entry = entry % ((title, ", ".join(who), said, replaces or "nothing") if bullets else
                     (title, ", ".join(who), " **Replaces:** " if replaces else "", replaces + "." if replaces else "", said))
    old = next((h for h in re.findall(r"^## (.+)$", text, re.M) for r in split(replaces) if plain(r) in (plain(h), plain(h.partition(". ")[2]))), None)
    if old:
        text = text.replace("## %s\n" % old, '## %s\n\n%s**Replaced on %s** by "%s".\n' % (old, "- " if bullets else "", way["date"], flat(way["rule"]).rstrip(".")), 1)
    first = re.search(r"^## \d{4}-\d{2}-\d{2}", text, re.M)
    text = text[:first.start()] + entry + text[first.start():] if first else text.rstrip() + "\n\n" + entry.rstrip() + "\n"
    write("decisions.md", stamp(text))


def promised(way):
    """The open deals that are in this very thing: for a way about quotes, the ones in the stage whose name or line says quote."""
    in_it = {s["id"] for s in config()["stages"] if not s["closed"] and about(way, tokens("%s %s" % (s["name"], s.get("about", ""))))}
    return [d for d in records(DEALS) if d["stage"] in in_it]


def hold(way):
    """It holds from now on: what it replaces stops, and decisions.md says why."""
    for r in split(way["replaces"]):
        if re.fullmatch(r"W\d+", r):
            edit_row(WAYS, r, {"status": "replaced"})
    found = places(way["old"], way["when"], way["way_id"]) if way["old"] else []
    out_there = promised(way) if way["replaces"] and not is_customer(way) else []
    if not (is_customer(way) or split(way["for"]) == [way["by"]]):
        decide(way, [p["ref"] for p in found if p["kind"] == "sent"] + [d["deal_id"] for d in out_there])
    if out_there:
        names = {r["company_id"]: r["name"] for r in records(COMPANIES)}
        print("ALREADY PROMISED IN THE OLD WAY (%d). They stay as they are. Tell the person\n%s" % (len(out_there), "\n".join(
            "- %s %s, %s: %s" % (d["deal_id"], outside.flat(names.get(d["company_id"], "")), outside.flat(d["name"]), stage_name(d["stage"])) for d in out_there)))
    print(show(found) if way["old"] else "Say how the old way was written, with --old, to find where it still is.")


def add(a):
    by = someone(a.by)
    old = next((w for w in records(WAYS) if w["status"] in ("live", "waiting") and plain(w["rule"]).rstrip(".") == plain(flat(a.rule)).rstrip(".")
                and (split(w["for"]) or ["all"]) == (split(a.who) or ["all"])), None)
    if old:
        stop("It is already there, %s, from %s, %s" % (old["way_id"], name_of(old["by"]), old["status"]))
    for r in split(a.replaces):
        if re.fullmatch(r"W\d+", r) and one(r)["status"] != "live":
            stop("%s does not hold any more, so it cannot be replaced" % r)
    replaces = a.replaces or ""
    if a.against:
        replaces += " @" + someone(a.against)
    way = {"date": today().isoformat(), "by": by, "rule": flat(a.rule), "words": flat(a.words), "why": flat(a.why), "when": "; ".join(split(a.when)),
           "for": "; ".join(split(a.who)) or "all", "page": a.page or "", "replaces": flat(replaces), "old": "; ".join(split(a.old)), "changed": "",
           "status": "live", "decided_by": ""}
    if not way["words"]:
        stop("Give the words of the person, with --words. In three months they are what explains it")
    bad = wrong(way)
    if bad:
        stop("This way " + ". It ".join(bad))
    if not read(WAYS).strip():
        write(WAYS, COLUMNS + "\n")
    if not read(SEEN).strip():
        write(SEEN, SEEN_COLUMNS + "\n")
    wait = still_waits(way)
    way["status"] = "waiting" if wait else "live"
    near = [w for f, w in matching(tokens(way["when"]), rows=records(WAYS)) if w["way_id"] not in split(way["replaces"]) and w["for"] == way["for"]]
    way["way_id"] = add_row(WAYS, way)
    if wait:
        subject = decides(way)
        what = '%s wants this from now on: "%s".%s Yes or no? (%s)' % (
            name_of(by), way["rule"].rstrip("."), ' Today it is "%s".' % old_way(way) if old_way(way) else "", way["way_id"])
        refs = [add_row(FOLLOW_UPS, {"due": today().isoformat(), "owner": p, "what": what, "kind": "admin", "status": "open", "source": "from " + by}) for p in wait]
        print("%s WAITS FOR %s%s. What was true still holds, and nothing is changed until they say yes. They see it first when they open (%s)." % (
            way["way_id"], " AND ".join(name_of(p) for p in wait).upper(), ", who decides %s" % subject[0].lower() if subject else ", who said the opposite", ", ".join(refs)))
        return
    print("%s holds from now on%s.%s" % (way["way_id"], ", " + for_words(way) if for_words(way) else ", for everybody",
                                         " Write it in %s in full, with (%s) at the end of the line." % (way["page"], way["way_id"]) if way["page"] else ""))
    if near:
        print("ALSO ABOUT THIS. Do they fit together? If not, ask, and give the one that goes in --replaces\n" + "\n".join("- %s %s (%s)" % (w["way_id"], w["rule"], name_of(w["by"])) for w in near[:5]))
    hold(way)


def adapted(old, new, found):
    """The new way written like the place it goes to: 21 jours becomes 15 jours, and not 15 days.

    --to takes the place of the first text of "old". A second one that is not a number has to be changed by hand.
    """
    m = re.fullmatch(r"(\d+)[ -](\w+)", new.strip())
    if not m:
        return new if plain(" ".join(found.split())) in map(plain, forms(split(old)[0])) else found
    for o in split(old):
        for form, shape in forms(o).items():
            if plain(" ".join(found.split())) == plain(form) and shape != "same":
                text = shape % (in_letters(int(m[1])) if found[0].isalpha() and "week" not in form and in_letters(int(m[1])) else m[1])
                same_unit = any(m[2].lower() in u[1].split() and any(w in u[1].split() for w in re.split(r"[ -]", shape)) for u in UNITS)
                return (text[0].upper() + text[1:] if found[0].isupper() else text) if same_unit else new
    return new if plain(" ".join(found.split())) == plain(split(old)[0]) else found


def went(way):
    return [p for p in split(way["changed"]) if p != NOT_YET]


def change(a):
    way = one(a.way)
    if way["status"] != "live":
        stop("%s is %s. Only a way that holds is written in the other places" % (a.way, way["status"]))
    if a.old:
        way["old"] = "; ".join(split(a.old))
        edit_row(WAYS, a.way, {"old": way["old"]})
    if not way["old"]:
        stop("%s does not say how the old way was written. Give it with --old" % a.way)
    left, also = set(a.leave or []), set(a.also or [])
    found = [p for p in places(way["old"], way["when"], way["way_id"]) if p["ref"] not in left and (p["kind"] == "change" or (p["kind"] == "perhaps" and p["ref"] in also))]
    find, done = finder(way["old"]), []
    fix = lambda text: find.sub(lambda m: adapted(way["old"], a.to, m.group(0)), text)
    for path in dict.fromkeys(p["path"] for p in found):
        mine = [p for p in found if p["path"] == path]
        if path.endswith(".csv"):
            for p in mine:
                row = next(r for r in records(path) if next(iter(r.values())) == p["ref"])
                new = {c: fix(v) for c, v in row.items() if c in ("summary", "what", "next_step", "prefers", "notes") and find.search(v)}
                edit_row(path, p["ref"], new)
                done.append((p, p["text"], next(iter(new.values()))))
        elif path == "routines/routines.json":
            text = read(path)
            for p in mine:
                prompt = next(r["prompt"] for r in json.loads(read(path)) if "routines/routines.json:" + r["id"] == p["ref"])
                for was in {json.dumps(prompt, ensure_ascii=False), json.dumps(prompt)}:
                    text = text.replace(was, json.dumps(fix(prompt), ensure_ascii=was.isascii()))
                done.append((p, p["text"], " ".join(fix(prompt).split())))
            write(path, text)
        else:
            lines = read(path).split("\n")
            for p in mine:
                n = int(p["ref"].rsplit(":", 1)[1]) - 1
                lines[n] = fix(lines[n])
                for r in split(way["replaces"]):
                    lines[n] = lines[n].replace("(%s)" % r, "(%s)" % way["way_id"])
                if path == way["page"] and way["way_id"] not in lines[n] and re.search(r"[.\w]$", lines[n]):
                    lines[n] += " (%s)" % way["way_id"]  # whoever reads the rule can ask why
                done.append((p, p["text"], " ".join(lines[n].split())))
            write(path, stamp("\n".join(lines)))
    done = [d for d in done if d[1] != d[2]]
    if not done:
        print("Nothing to change.")
    for p, was, now in done:
        at = next((i for i, (x, y) in enumerate(zip(was, now)) if x != y), 0)
        print("%s\n  - %s\n  + %s" % (p["ref"], *(shown(p, text[max(0, at - 70):at + 70]) for text in (was, now))))
    for sentence in noted([p for p, _, _ in done]):
        print(sentence)
    where = [re.sub(r":\d+$", "", p["ref"]) for p, _, _ in done]
    edit_row(WAYS, a.way, {"changed": "; ".join(dict.fromkeys(went(way) + where))})
    if any(r.startswith("routines/routines.json:") for r in where):
        print("A task that is already scheduled goes on with its old text until its owner schedules it again. Tell them: python3 scripts/routines.py")
    rest = [p for p in places(way["old"], way["when"], way["way_id"]) if p["ref"] not in left]
    print("\n%d places changed.\n%s" % (len(done), show(rest)) if rest else "\n%d places changed. The old way is not written anywhere else." % len(done))


def note(a):
    """A place that was changed by hand is noted, so that the page can say where the change went."""
    way = one(a.way)
    edit_row(WAYS, a.way, {"changed": "; ".join(dict.fromkeys(went(way) + a.where))})
    print("%s is also in %s" % (a.way, ", ".join(a.where)))


def stamp_of(way):
    """What a yes is for: this rule, for these people, in the place of that one."""
    return hashlib.sha256("|".join(way[k] for k in ("rule", "for", "when", "replaces")).encode()).hexdigest()[:12]


def still_waits(way):
    """Whose yes a new way needs. Somebody who decides, and whose words come from the computer of another, has to say it too."""
    s = decides(way)
    return missing_yes(way) or ([way["by"]] if s and way["by"] in s[1] and way["by"] not in split(way["decided_by"]) and (speaker() or {}).get("id") != way["by"] else [])


def forged():
    """Ways that hold here because somebody said yes, when that person did not say it here and it is not in main."""
    ref = "refs/remotes/origin/main" if git("remote").strip() else "HEAD"
    header, rows = parse(git("show", "%s:%s" % (ref, WAYS)))
    main = {r["way_id"]: r for r in (dict(zip(header, x)) for x in rows)}
    out = []
    for w in records(WAYS):
        was = main.get(w["way_id"], {})
        new = [p for p in split(w["decided_by"]) if p not in split(was.get("decided_by", ""))]
        lost = [p for p in new if w["status"] in ("live", "waiting") and yes.standing("way", w["way_id"], "yes %s %s" % (p, stamp_of(w))) != p]
        if not lost and w["status"] == "live" and (was.get("status") != "live" or stamp_of(was) != stamp_of(w)):
            lost = still_waits(w)
        if lost:
            out.append("%s holds as if %s had agreed, and nobody typed that here. Put its status back to waiting, take the name out of decided_by, and run: python3 scripts/ways.py settle %s --by %s --yes" % (
                w["way_id"], " and ".join(name_of(p) for p in lost), w["way_id"], lost[0]))
    return out


def settle(a):
    way, by = one(a.way), someone(a.by)
    if way["status"] != "waiting":
        stop("%s is %s, so there is nothing to settle" % (a.way, way["status"]))
    wait = waits_for(way)
    if by not in wait:
        stop("%s does not decide this. It waits for %s" % (name_of(by), " and ".join(name_of(p) for p in wait)))
    # Whoever runs this may be an agent, so the one who decides types it (scripts/yes.py). In the app it is one press.
    mark, command = "%s %s %s" % ("yes" if a.yes else "no", by, stamp_of(way)), ["python3", "scripts/ways.py", "settle", a.way, "--by", by, "--yes" if a.yes else "--no"]
    who = yes.standing("way", a.way, mark)
    if who and who != by:
        stop("%s typed that yes, and it is %s who decides" % (name_of(who), name_of(by)))
    if not who:
        print("NOT SETTLED YET. " + yes.request("way", 'say %s to "%s" (%s)' % ("yes" if a.yes else "no", way["rule"].rstrip("."), a.way), {a.way: mark},
                                                shlex.join(command + (["--why", a.why] if a.why else []))))
        return
    if a.yes:
        way = {**way, "decided_by": "; ".join([*split(way["decided_by"]), by])}
        way["status"] = "waiting" if waits_for(way) else "live"
        if way["status"] == "live":
            way["date"] = today().isoformat()
        edit_row(WAYS, a.way, {k: way[k] for k in ("decided_by", "status", "date")})
    else:
        edit_row(WAYS, a.way, {"status": "dropped", "decided_by": "; ".join([*split(way["decided_by"]), by]),
                               "why": flat("%s No, %s: %s" % (way["why"], name_of(by), a.why or "no reason given"))})
    for f in records(FOLLOW_UPS):
        if f["status"] == "open" and "(%s)" % a.way in f["what"] and (f["owner"] == by or not a.yes):
            edit_row(FOLLOW_UPS, f["followup_id"], {"status": "done"})
    if a.yes and way["status"] == "live":
        print("%s holds from now on." % a.way)
        hold(way)
    elif a.yes:
        print("%s still waits for %s." % (a.way, " and ".join(name_of(p) for p in waits_for(way))))
    else:
        print("%s does not go on. What was true still holds. Tell %s why." % (a.way, name_of(way["by"])))


def drop(a):
    way, by, a.why = one(a.way), someone(a.by), with_words(a.why, "why it does not hold any more, in --why")
    if way["status"] not in ("live", "waiting"):
        stop("%s is already %s" % (a.way, way["status"]))
    s = decides(way)
    if s and by not in s[1]:
        stop("%s is decided by %s" % (s[0], " and ".join(name_of(p) for p in s[1])))
    edit_row(WAYS, a.way, {"status": "dropped", "why": flat("%s Dropped by %s on %s: %s" % (way["why"], name_of(by), today().isoformat(), a.why))})
    print("%s does not hold any more. Take it out of %s too." % (a.way, way["page"] or "the page where it is written"))


# ---- reading ----

def listing(rows):
    return "\n".join("%s %s%s\n    %s, %s. When: %s. %s" % (
        w["way_id"], w["rule"], "" if w["status"] == "live" else " [%s]" % w["status"], name_of(w["by"]), w["date"], w["when"] or "always, with them",
        " ".join(filter(None, ["F" + for_words(w)[1:] + "." if for_words(w) else "", "Written in %s." % w["page"] if w["page"] else ""]))) for w in rows)


def why(text):
    words, rows = tokens(text), records(WAYS)
    found = [w for w in rows if w["way_id"] == text or about(w, words) or all(any(is_word(t, x) for x in tokens(w["rule"])) for t in words if t not in SMALL)]
    chain = {r for w in found for r in split(w["replaces"])}
    found += [w for w in rows if w["way_id"] in chain and w not in found]
    out = []
    for w in sorted(found, key=lambda w: (w["date"], w["way_id"]), reverse=True):
        out.append("%s, %s. %s [%s]\n%s" % (w["date"], w["way_id"], w["rule"], w["status"], "\n".join("  " + l for l in filter(None, [
            '%s said: "%s"' % (name_of(w["by"]), w["words"]) if w["words"] else "", "Why: %s" % w["why"] if w["why"] else "",
            "Yes of %s" % " and ".join(name_of(p) for p in split(w["decided_by"])) if w["decided_by"] else "",
            "Before: %s" % old_way(w) if old_way(w) else "", "Changed in: %s" % w["changed"] if w["changed"] else "", "Written in %s" % w["page"] if w["page"] else ""]))))
    heads = [h for h in re.findall(r"^## (.+)$", read("decisions.md"), re.M) if all(any(is_word(t, x) for x in tokens(h)) for t in words if t not in SMALL)]
    if heads:
        out.append("In decisions.md:\n" + "\n".join("  " + h for h in heads))
    return "\n".join(out) or "Nobody has said anything about this. Look also in the playbooks."


NUMBER = re.compile(r"(\d+(?:[.,]\d+)?)\s*(%|\w+)?")


def disagree(a, b):
    """Two ways about the same thing, for the same people, with two numbers of the same kind, or one always and the other never."""
    if set(split(a["for"]) or ["all"]) != set(split(b["for"]) or ["all"]):
        return False
    if not (about(a, tokens(b["when"])) or about(b, tokens(a["when"]))):
        return False
    first, second = ({stem(u.lower()): n for n, u in NUMBER.findall(w["rule"]) if u} for w in (a, b))
    if any(first[u] != second[u] for u in first if u in second):
        return True
    no = lambda w: bool({"never", "no", "not", "without"} & set(tokens(w["rule"])))
    mine, other = ({t for t in tokens(w["rule"]) if t not in SMALL and t not in ("never", "always", "no", "without")} for w in (a, b))
    return no(a) != no(b) and len(mine & other) * 2 > min(len(mine), len(other))


def to_look_at():
    """What does not add up, in sentences. validate.py says it, and the sweep puts it right or asks."""
    rows, out = records(WAYS), []
    live = [w for w in rows if w["status"] == "live"]
    for w in live:
        if NOT_YET in split(w["changed"]):
            out.append('%s was changed in the app, and nobody has looked for the old way in the skills, the checks and the drafts. Skill correct, from step 3: "%s"' % (w["way_id"], w["rule"].rstrip(".")))
        if w["old"]:
            for p in places(w["old"], w["when"], w["way_id"]):
                if p["kind"] in ("change", "hand") or p["kind"] == "outside" and p["path"].startswith(("playbooks/", "context/")):  # these are read as ours
                    out.append('%s says "%s", and %s still has "%s"' % (w["way_id"], w["rule"].rstrip("."), p["ref"], p["at"]))
        if w["page"] and w["way_id"] not in read(w["page"].split("#")[0]):
            out.append('%s should be written in %s, and that page does not name it. Write "%s (%s)" where it belongs' % (w["way_id"], w["page"], w["rule"].rstrip("."), w["way_id"]))
        for r in split(w["replaces"]):
            if any(x["way_id"] == r and x["status"] == "live" for x in rows):
                out.append("%s takes the place of %s, and both hold" % (w["way_id"], r))
    for i, a in enumerate(live):
        for b in live[i + 1:]:
            if disagree(a, b):
                out.append('%s of %s and %s of %s may not fit together: "%s" and "%s". Ask who decides it, do not choose' % (
                    a["way_id"], name_of(a["by"]), b["way_id"], name_of(b["by"]), a["rule"].rstrip("."), b["rule"].rstrip(".")))
    last = {}
    for s in records(SEEN):
        last[s["way_id"]] = max(last.get(s["way_id"], ""), s["last"])
    limit = (today() - datetime.timedelta(days=UNUSED)).isoformat()
    for w in live:
        if max(w["date"], last.get(w["way_id"], "")) < limit:
            out.append("%s has not been needed since %s. Ask %s if it still holds: \"%s\"" % (w["way_id"], max(w["date"], last.get(w["way_id"], "")), name_of(w["by"]), w["rule"].rstrip(".")))
    early = (today() - datetime.timedelta(days=3)).isoformat()
    for w in rows:
        if w["status"] == "waiting" and w["date"] <= early:
            out.append('%s has been waiting for %s since %s: "%s"' % (w["way_id"], " and ".join(name_of(p) for p in waits_for(w)) or "nobody", w["date"], w["rule"].rstrip(".")))
    return out


def problems():
    """What is wrong in playbooks/ways.csv, for validate.py. The columns, the ids and the dates it has already looked at."""
    live = [w for w in records(WAYS) if w["status"] in ("live", "waiting")]
    ids = {**{r["company_id"]: 1 for r in records(COMPANIES)}, **{r["person_id"]: 1 for r in records(PEOPLE)}} if live else {}
    out = ["%s: %s %s" % (WAYS, w["way_id"], p) for w in live for p in wrong(w, ids)]
    known_ids = {w["way_id"] for w in records(WAYS)}
    return out + ["%s: %s points to %s, which does not exist" % (WAYS, w["way_id"], r) for w in records(WAYS) for r in split(w["replaces"]) if re.fullmatch(r"W\d+", r) and r not in known_ids]


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = a.add_subparsers(dest="do")
    for n in ("for", "why"):
        s.add_parser(n).add_argument("text")
    p = s.add_parser("places")
    p.add_argument("old")
    p.add_argument("--when", default="")
    p = s.add_parser("add")
    for f in ("by", "rule", "words", "when"):
        p.add_argument("--" + f, required=True)
    p.add_argument("--for", dest="who", default="all")
    p.add_argument("--against", help="who said the opposite, when it is written in a page and not in playbooks/ways.csv")
    for f in ("why", "page", "replaces", "old"):
        p.add_argument("--" + f, default="")
    p = s.add_parser("change")
    p.add_argument("way")
    p.add_argument("--to", required=True)
    p.add_argument("--old", help="how the old way was written, when the row does not say it")
    p.add_argument("--not", dest="leave", nargs="+")
    p.add_argument("--also", nargs="+")
    p = s.add_parser("note")
    p.add_argument("way")
    p.add_argument("where", nargs="+")
    p = s.add_parser("settle")
    p.add_argument("way")
    p.add_argument("--by", required=True)
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--yes", action="store_true")
    g.add_argument("--no", action="store_true")
    p.add_argument("--why", default="")
    p = s.add_parser("drop")
    p.add_argument("way")
    p.add_argument("--by", required=True)
    p.add_argument("--why", required=True)
    s.add_parser("check")
    s.add_parser("keep")
    a = a.parse_args()
    if a.do == "for":
        companies, people, _ = named(a.text)
        found = sorted(matching(tokens(a.text), [c["company_id"] for c in companies], [p["person_id"] for p in people], speaker()), key=lambda x: -x[0])
        print("\n".join(told(w, False) for _, w in found) or "Nothing special is written for that.")
    elif a.do == "why":
        print(why(a.text))
    elif a.do == "places":
        print(show(places(a.old, a.when)))
    elif a.do == "check":
        found = to_look_at()
        print("\n".join("- " + x for x in found) or "Every way is written once, and nothing contradicts it.")
        sys.exit(bool(found))
    elif a.do == "keep":
        keep()
    elif a.do:
        {"add": add, "change": change, "note": note, "settle": settle, "drop": drop}[a.do](a)
    else:
        print(listing([w for w in records(WAYS) if w["status"] in ("live", "waiting")]) or "Nobody has changed anything yet. The rules are in playbooks/ and context/how-we-work.md.")


if __name__ == "__main__":
    main()
