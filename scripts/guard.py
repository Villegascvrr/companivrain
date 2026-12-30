#!/usr/bin/env python3
"""Check a message before it goes out. The rules live in playbooks/guard.json, so anybody can add one.

  guard.py --person P0002 --channel email < message.txt     for somebody of the CRM. With everything we know about them
  guard.py --channel email < message.txt                    only the words
  guard.py rules [text]                                     the rules, or the ones that say that
  guard.py learn "their words" --by ana --words "quick win; low-hanging fruit" --do "Say what they get, and when"
  guard.py learn "shorter" --by ana --at-most 90 --of words --channel email
  guard.py learn "that one is fine, we say it" --by ana --allow "world class"
  guard.py off em-dash --by ana "I like them"               and on, to bring it back
  guard.py try                                              every rule on its own examples, and on tests/messages.json

It ends with 0 if the message can go, also with warnings, and with 1 if something stops it. Whatever sends or copies a message
asks here first: crm.py draft, campaign.py, the door of the mailbox, and the app, which has the same checks in web/src/lib/gtm/guard.ts.

An email can start with a line "Subject: ...", or take it from --subject.
"""
import argparse
import datetime
import json
import os
import re
import sys

from common import COMPANIES, DEALS, FOLLOW_UPS, LOG, PEOPLE, ROOT, bought, config, in_order, plain, read, read_json, records, today, tokens

RULES = "playbooks/guard.json"
SETS = "tests/messages.json"
LIMITS = {"words": "max_words", "questions": "max_questions", "requests": "max_requests", "letters": "max_letters"}
TITLES = {"mr", "mrs", "ms", "miss", "dr", "don", "dona", "senor", "senora", "sr", "sra", "m", "mme", "madame", "monsieur", "herr", "frau", "signor", "signora"}
ANYBODY = {"all", "both", "everyone", "everybody", "team", "there", "again", "todos", "todas", "equipo", "chef", "a", "tous", "toutes", "both"}
SMALL = {"de", "del", "la", "las", "los", "y", "and", "e", "et", "i", "van", "von", "der", "den", "le", "da", "do", "dos"}


def rules():
    text = read(RULES)
    if not text.strip():  # with no rules every message would look fine
        raise ValueError("%s is not here or is empty, so no message can be checked. Bring it back from the last save" % RULES)
    return read_json(RULES, [])


# ---- the parts of a message ----

def greetings(all_rules):
    said = next((r["greetings"] for r in all_rules if r.get("greetings")), "hi|hello|dear")
    return re.compile(r"\s*(?:%s)(?!\w)" % said, re.I)


def parts(message, channel, hello):
    """(subject or None, text, text without its greeting, who it greets)."""
    text, subject = message.strip(), None
    if channel == "email":
        m = re.match(r"(?:subject|asunto|objet|assunto|betreff|oggetto|onderwerp)[ \t]*:[ \t]*([^\n]*)\n?", text, re.I)
        first, _, rest = text.partition("\n\n")
        if m:
            subject, text = m[1].strip(), text[m.end():].strip()
        elif rest and "\n" not in first and not hello.match(first) and hello.match(rest):
            subject, text = first.strip(), rest.strip()
    m, who, opening = hello.match(text), [], text
    if m:
        after = re.sub(r"\A[,!\s]+", "", text[m.end():]) if "\n" not in text[m.end():][:1] else ""
        chunk = re.split(r"[,:!\n]|\.\s", after, maxsplit=1)[0].split()
        named = 0 < len(chunk) <= 6 and all(w[0] != w[0].lower() or w.lower() in SMALL or w.lower() in ANYBODY for w in chunk)
        if named:
            who = chunk
            opening = re.sub(r"\A[,:!.\s]+", "", after[re.match(r"[^,:!\n]*?(?=[,:!\n]|\.\s|\.?\Z)", after).end():])
        else:
            opening = re.sub(r"\A[,:!.\s]+", "", text[m.end():])
    return subject, text, opening, who


def sentences(text):
    return [s.strip() for s in re.split(r"(?<=[.!?…])\s+|\n+", text) if s.strip()]


def shingles(text):
    t = tokens(text)
    return {" ".join(t[i:i + 3]) for i in range(len(t) - 2)}


def alike(new, old):
    """How much of the new one is in the old one, from 0 to 1. A note of five words is not a message."""
    a, b = shingles(new), shingles(old)
    return len(a & b) / len(a) if len(a) >= 5 and len(b) >= 5 else 0


def language(text, known):
    """Which of these languages it is in, or nothing if it is not clear."""
    said = [w for w in re.split(r"[^\w]+", text.lower()) if w]
    score = sorted(((sum(w in words.split() for w in said), name) for name, words in known.items()), key=lambda x: (-x[0], x[1]))
    return score[0][1] if score and score[0][0] >= 3 and score[0][0] >= 1.25 * (score[1][0] if len(score) > 1 else 0) else ""


def number(text):
    """1,900.00 and 1.900 are the same figure."""
    n = re.search(r"\d[\d.,]*", text)
    return re.sub(r"\D", "", re.sub(r"[.,]0?0$", "", n[0].rstrip(".,"))) if n else plain(text)


def short(text, n=80):
    text = " ".join(text.split())
    return text if len(text) <= n else text[:n].rstrip() + "..."


def day_name(day):
    return ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")[day.weekday()]


def readable(day):
    return "%d %s" % (day.day, ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")[day.month - 1])


# ---- what needs to know who it is for. Each one gives back what it found, or nothing ----

def name_of(r, m, about):
    if not about.get("names") or not m["who"]:
        return ""
    theirs = [t for n in about["names"] for t in tokens(n)]
    said = [t for w in m["who"] for t in tokens(w) if t not in TITLES and t not in ANYBODY and t not in SMALL]
    ok = not said or any(s == t or (len(s) >= 3 and len(t) >= 3 and s[:3] == t[:3]) for s in said for t in theirs)
    return "" if ok else "%s, and this is for %s" % (" ".join(m["who"]), about["names"][0])


def of_language(r, m, about):
    wants = [name for name in r["languages"] if re.search(r"(?<!\w)%s(?!\w)" % name.lower(), about.get("prefers", "").lower())]
    found = language(m["text"], r["languages"]) if wants else ""
    return "it is in %s, and they read %s" % (found, " or ".join(wants)) if found and found not in wants else ""


def of_channel(r, m, about):
    said = re.sub(r"\b(never|not|no|nunca)( by| on| por)? [\w-]+", "", about.get("prefers", "").lower())
    wants = [c for c, how in r["ways"].items() if re.search(how, said)]
    if not wants or about["channel"] in wants or (about.get("when") == "reply" and about.get("last_channel") == about["channel"]):
        return ""
    return "they prefer " + short(about["prefers"], 60)


def same_text(r, m, about):
    hit = next((s for s in about.get("sent", []) if alike(m["text"], s["text"]) >= r.get("share", 0.8)), None)
    return "it went out on %s" % hit["date"] if hit else ""


def said_before(r, m, about):
    sent = [s for s in about.get("sent", []) if alike(m["text"], s["text"]) < 0.8]
    for s in sentences(m["text"]):
        t = tokens(s)
        if len(t) < (5 if s.endswith("?") else r.get("at_least", 8)) or (r.get("unless") and re.search(r["unless"], s, re.I)):
            continue
        old = next((o for o in sent if " %s " % " ".join(t) in " %s " % " ".join(tokens(o["text"]))), None)
        if old:
            return "%s (%s)" % (short(s), old["date"])
    return ""


def is_waiting(r, m, about):
    return ", ".join(w["id"] for w in about.get("waiting", []) if alike(m["text"], w["text"]) < 0.95)


def so_soon(r, m, about):
    last = about.get("last_out")
    if not last:
        return ""
    day, now, n = datetime.date.fromisoformat(last["date"]), datetime.date.fromisoformat(about["day"]), 0
    while day < now and n <= r.get("days", 2):
        day += datetime.timedelta(days=1)
        n += day.weekday() < 5
    return "%s wrote to them on %s" % (last["by"] or "somebody of ours", last["date"]) if n < r.get("days", 2) else ""


def no_answer(r, m, about):
    n = about.get("silent", 0)
    return "%d messages without an answer" % n if n >= r.get("max", 2) else ""


def twin(r, m, about):
    hit = next((t for t in about.get("twins", []) if alike(m["text"], t["text"]) >= r.get("share", 0.6)), None)
    return "%s got it on %s" % (hit["name"], hit["date"]) if hit else ""


def names_another(r, m, about):
    whole = " ".join(filter(None, (m["subject"], m["text"])))
    known = plain(about.get("known", ""))
    found = [n for n in about.get("others", []) if n in whole and re.search(r"(?<!\w)%s(?!\w)" % re.escape(n), whole) and plain(n) not in known]
    return ", ".join(found[:3])


def figures(r, m, about):
    if "known" not in about:
        return ""
    have = {number(x) for x in re.findall(r"\d[\d.,]*", about["known"])} | {plain(x) for x in re.findall(r"\w+ \w+", about["known"])}
    out = [f[0].strip() for f in re.finditer(r["pattern"], m["text"], re.I | re.M) if number(f[0]) not in have]
    return ", ".join(dict.fromkeys(out[:3]))


def theirs(r, m, about):
    """Something that is only of this company: its name, its place, or a word of what we know about it."""
    mine = [t for t in tokens(about.get("company", "") + " " + about.get("place", "") + " " + " ".join(about.get("colleagues", []))) if len(t) > 3]
    notes = [t for t in tokens(about.get("notes", "")) if len(t) > 5]
    if len(notes) < 4:
        return ""
    said = set(tokens(" ".join(filter(None, (m["subject"], m["opening"])))))
    return "" if said & set(mine + notes) or re.search(r"\d", m["opening"]) else "nothing of what we know about them"


def on_day(r, m, about):
    if not about.get("day"):
        return ""
    day = datetime.date.fromisoformat(about["day"])
    if day.weekday() >= 5:
        return "today is " + day_name(day)
    off = r.get("days_off", {})
    if day.isoformat()[5:] in off.get("*", []) + off.get(about.get("country", ""), []):
        return "%s, a holiday%s" % (readable(day), " in " + about["country"] if about.get("country") else "")
    return ""


def with_files(r, m, about):
    return ", ".join(about.get("files", [])) or matched(r, m["whole"])


CHECKS = {"name": name_of, "language": of_language, "channel": of_channel, "same": same_text, "said": said_before, "waiting": is_waiting, "soon": so_soon,
          "silent": no_answer, "twins": twin, "others": names_another, "figures": figures, "theirs": theirs, "day": on_day, "files": with_files}


# ---- the check ----

def wrong(given):
    """What is wrong with a list of rules, for validate.py. One that cannot be read would let everything pass."""
    if not isinstance(given, list) or not all(isinstance(r, dict) for r in given):
        return ["it has to be a list of rules"]
    out, seen = [], set()
    for n, r in enumerate(given, 1):
        name = r.get("id") or "rule number %d" % n
        if not r.get("id") or name in seen:
            out.append("%s has %s" % (name, "the id of another rule" if name in seen else "no id"))
        seen.add(name)
        if r.get("level") not in ("block", "warn"):
            out.append('%s has the level %r, and it is "block" or "warn"' % (name, r.get("level")))
        if not str(r.get("why") or "").strip():
            out.append("%s does not say why, and whoever writes reads it" % name)
        if r.get("check") and r["check"] not in CHECKS and r["check"] != "never":
            out.append("%s asks for the check %r, and there is none with that name" % (name, r["check"]))
        for t in [*(r[k] for k in ("pattern", "greetings", "asks", "count", "against", "needs", "unless") if r.get(k)), *r.get("also", {}).values(), *r.get("both", []), *r.get("ways", {}).values()]:
            try:
                re.compile(t)
            except (re.error, TypeError) as e:
                out.append("%s has a pattern that cannot be read, %s. %s" % (name, short(str(t), 60), e))
    return out


def matched(r, text):
    """The first thing that the rule finds and that nobody has allowed."""
    allowed = [a.strip().lower() for a in r.get("allow", []) if a.strip()]
    for pattern in (r.get("pattern"), *(r.get("also") or {}).values()):
        for m in re.finditer(pattern, text, (0 if r.get("case") else re.I) | re.M) if pattern else ():
            if m[0].strip() and not any(a in m[0].lower() for a in allowed):
                return m[0].strip()
    return ""


def applies(r, channel, about):
    if r.get("off") or (r.get("channels") and channel not in r["channels"]):
        return False
    now = {about.get("when")} | ({"cold"} if about.get("cold") else set())
    return not r.get("when") or bool(set(r["when"]) & now)


def find(r, m, about, all_rules):
    text = {"subject": m["subject"] or "", "opening": m["opening"]}.get(r.get("part"), m["whole"])
    if "check" in r:
        return CHECKS[r["check"]](r, m, about) if r["check"] in CHECKS else ""
    if "always" in r:
        return r["always"]
    if "max_words" in r:
        n = len((text if r.get("part") else m["text"]).split())
        return "%d words" % n if n > r["max_words"] else ""
    if "max_letters" in r:
        return "%d letters" % len(m["text"]) if len(m["text"]) > r["max_letters"] else ""
    if "max_questions" in r:
        n = len(re.findall(r"\?(?=\s|$)", m["text"]))
        return "%d questions" % n if n > r["max_questions"] else ""
    if "max_requests" in r:
        n = sum(s.endswith("?") or bool(re.search(r["asks"], s, re.I)) for s in sentences(m["text"]))
        return "%d things asked" % n if n > r["max_requests"] else ""
    if "max_same_starts" in r:
        last, n = "", 0
        for s in sentences(m["opening"]):
            word = (tokens(s) or [""])[0]
            last, n = word, n + 1 if word == last else 1
            if word and n > r["max_same_starts"]:
                return "%d sentences in a row start with '%s'" % (n, s.split()[0])
        return ""
    if "count" in r:
        ours, yours = (len(re.findall(r[k], m["text"], re.I)) for k in ("count", "against"))
        return "%d times about us, %d about them" % (ours, yours) if ours >= r.get("at_least", 1) and ours > r.get("times", 1) * yours else ""
    if "both" in r:
        hits = [re.search(p, m["text"], re.I | re.M) for p in r["both"]]
        return ", ".join("'%s'" % h[0] for h in hits) if all(hits) else ""
    if "needs" in r:
        known = next((x["languages"] for x in all_rules if x.get("languages")), {})
        if known and language(m["text"], known) not in ("", "English", *(r.get("also") or {})):
            return ""  # nobody has said how it is said in that language
        return "" if matched({**r, "pattern": r["needs"]}, m["text"]) else r.get("says", "something is missing")
    return matched(r, text) if text else ""


def check(message, channel="email", about=None, given=None):
    """[{id, level, found, why, do}] of everything wrong. `about` is what about_person() knows of whoever gets it."""
    if not message.strip():  # a misspelled file name used to pass as a clean message
        return [{"id": "empty", "level": "block", "found": "", "why": "There is no message to check."}]
    given = given if given is not None else rules()
    about = {**(about or {}), "channel": channel}
    subject, text, opening, who = parts(message, channel, greetings(given))
    m = {"whole": message.strip(), "subject": subject, "text": text, "opening": opening, "who": who}
    out = []
    for r in given:
        if not applies(r, channel, about):
            continue
        if r.get("check") == "never":  # each entry of the list has its own level: one whose date has passed only warns
            found = [(n["level"], n["text"]) for n in about.get("never", [])]
            hits = [(level, "; ".join(t for l, t in found if l == level)) for level in ("block", "warn") if any(l == level for l, _ in found)]
        else:
            hits = [(r["level"], find(r, m, about, given))]
        for level, found in hits:
            if found:
                out.append({"id": r["id"], "level": level, "found": found, "why": r["why"], **({"do": r["do"]} if r.get("do") else {})})
    return out


def report(problems):
    if not problems:
        return "Guard: nothing to fix."
    return "\n".join("%s %s, found %r. %s%s" % (p["level"].upper(), p["id"], p["found"], p["why"], " " + p["do"] if p.get("do") else "") for p in problems)


def whole(subject, body):
    """An email as one text, the way check() reads it."""
    return "Subject: %s\n\n%s" % (subject, body) if subject else body


# ---- what we know about whoever gets it ----

def about_company(cid, given=None, tables=None):
    """The part that is of the company: how it is called, what we have on it, and the names of the others."""
    given = given if given is not None else rules()
    companies, people, log, deals, follow_ups = tables or [records(t) for t in (COMPANIES, PEOPLE, LOG, DEALS, FOLLOW_UPS)]
    c = next((x for x in companies if cid and x["company_id"] == cid), None)
    out = {"day": today().isoformat(), "company": c["name"] if c else "", "country": c["country"] if c else ""}
    skip = {t for r in given for t in r.get("except_types", [])}
    mine = [tokens(n) for n in ([c["name"], *c["aliases"].split(";")] if c else [])] + [tokens(config().get("company", ""))]
    out["others"] = [n for x in companies if x is not c and x["type"] not in skip for n in (x["name"], *x["aliases"].split(";"))
                     if len(n) >= 5 and not re.fullmatch(r"C\d{4}", n) and tokens(n) not in mine]
    if c:
        out["place"] = c["region"]
        out["notes"] = " ".join((c["size"], c["notes"]))
        cells = [*c.values(), *(v for p in people if p["company_id"] == cid for v in p.values())]
        cells += [i["summary"] for i in log if i["company_id"] == cid and i["direction"] != "draft"]
        cells += [v for d in deals if d["company_id"] == cid for v in d.values()]
        cells += [f["what"] for f in follow_ups if f["company_id"] == cid]
        out["known"] = "\n".join([*cells, *(read(f) for r in given for f in r.get("files", []))])
    return out


def about_person(person="", company="", draft="", given=None):
    """What the checks need of somebody of the CRM. web/src/lib/gtm/guardAbout.ts gives the same, and tests/guard.test.ts compares both."""
    from campaign import stopped_by  # campaign.py asks here too
    from common import DO_NOT_CONTACT
    p = next((x for x in records(PEOPLE) if person and x["person_id"] == person), None)
    if person and not p:
        sys.exit("No person %s in the CRM. Look with: crm.py find <name>" % person)
    cid = company or (p["company_id"] if p else "")
    out = about_company(cid, given)
    everybody = {x["person_id"]: x["name"] for x in records(PEOPLE)}
    team = {x["id"]: x["name"] for x in config()["people"]}
    log = sorted((i for i in records(LOG) if (cid and i["company_id"] == cid) or (p and i["person_id"] == person)), key=in_order)
    said = [i for i in log if i["direction"] != "draft"]
    mine = lambda i: not p or i["person_id"] in ("", person)
    text = lambda i: re.sub(r" / ", "\n", re.sub(r'^"(.*)"$', r"\1", re.sub(r'^draft[^:"]*:\s*', "", i["summary"], flags=re.I).strip(), flags=re.S))
    if p:
        out["names"] = [p["name"], *filter(None, p["aliases"].split(";"))]
        out["colleagues"] = [x["name"] for x in records(PEOPLE) if cid and x["company_id"] == cid and x is not p]
        out["prefers"] = p["prefers"]
        out["never"] = [{"level": l, "text": t} for l, t in stopped_by({r["address"].lower(): r for r in records(DO_NOT_CONTACT)}, p["email"].lower())]
    # A customer whose first messages nobody noted is not a stranger.
    customer = any(cid and d["company_id"] == cid and d["stage"] in bought() for d in records(DEALS))
    out["cold"] = not customer and not any(i["direction"] in ("in", "both") for i in said)
    out["when"] = ("known" if customer else "first") if not said else {"in": "reply", "out": "again"}.get(said[-1]["direction"], "known")
    out["last_channel"] = said[-1]["channel"] if said else ""
    out["silent"] = next((n for n, i in enumerate(reversed(said)) if i["direction"] != "out"), len(said))
    ours = [i for i in reversed(said) if i["direction"] == "out"]
    if out["when"] == "again":
        out["last_out"] = {"date": ours[0]["date"], "by": team.get(ours[0]["by"], "")}
    written = {c["id"] for c in config()["channels"] if c.get("written")}
    out["sent"] = [{"date": i["date"], "text": text(i)} for i in ours if mine(i) and i["channel"] in written]
    out["twins"] = [{"name": everybody.get(i["person_id"], "a colleague"), "date": i["date"], "text": text(i)} for i in ours
                    if not mine(i) and i["channel"] in written and (today() - datetime.date.fromisoformat(i["date"])).days <= 60]
    out["waiting"] = [{"id": i["interaction_id"], "text": text(i)} for i in log if i["direction"] == "draft" and mine(i) and i["interaction_id"] != draft]
    return out


# ---- it learns ----

def pattern_of(words):
    return r"(?<!\w)(%s)(?!\w)" % "|".join(re.sub(r"([.*+?^${}()|\[\]\\])", r"\\\1", w) for w in words)


def put(all_rules):
    from settings import write_json
    from common import write
    write(RULES, write_json(read(RULES), all_rules))


def measure(r):
    """What two rules cannot say at the same time: the same limit in the same part and the same moment."""
    key = next((k for k in LIMITS.values() if k in r), None)
    return (key, r.get("part"), tuple(sorted(r.get("when", [])))) if key else None


def learn(a):
    given, day = rules(), today().isoformat()
    team = {p["id"]: p["name"] for p in config()["people"]}
    if a.by not in team:
        sys.exit("Whose words are they? --by is one of: %s" % ", ".join(team))
    heard = {"said": a.said, "by": a.by, "date": day}
    if a.allow:
        hits = [r for r in given if not r.get("off") and ("pattern" in r or "also" in r) and "check" not in r and matched(r, a.allow)]
        if not hits:
            sys.exit("Nothing stops %r today." % a.allow)
        for r in hits:
            r["allow"] = [*r.get("allow", []), a.allow]
            r["allowed"] = heard
        put(given)
        return print("%r is fine from now on. It was in: %s" % (a.allow, ", ".join(r["id"] for r in hits)))
    words = [w.strip() for w in (a.words or "").split(";") if w.strip()]
    if sum(map(bool, (words, a.pattern, a.at_most))) != 1:
        sys.exit("Say what to look for with one of these: --words \"one; another\", --at-most 90 --of words, --pattern, or --allow")
    new = {"id": a.id or re.sub(r"[^a-z0-9]+", "-", plain(words[0] if words else a.of + "-at-most" if a.at_most else a.said)).strip("-")[:40], "level": "block" if a.stops else "warn"}
    if new["id"] in {r["id"] for r in given}:
        if not a.at_most:
            sys.exit("There is a rule called %s. Give another name in --id, or change that one." % new["id"])
        new["id"] = next(i for i in ("%s-%d" % (new["id"], n) for n in range(2, 99)) if i not in {r["id"] for r in given})
    new.update({k: v for k, v in (("channels", a.channel), ("when", a.when)) if v})
    if words:
        new.update(pattern=pattern_of(words), words=words)
    elif a.pattern:
        re.compile(a.pattern)
        new["pattern"] = a.pattern
    else:
        new[LIMITS[a.of]] = a.at_most
    new.update(why=a.why or "%s asked for it." % team[a.by], do=a.do or "Say it another way.", **heard)
    new.update({k: v for k, v in (("bad", a.bad), ("good", a.good)) if v})
    channel = (a.channel or ["email"])[0]
    trial = {k: v for k, v in new.items() if k != "when"}
    if a.bad and not check(a.bad, channel, given=[trial]):
        sys.exit("NOT LEARNED. The rule does not find anything in the message that caused it.")
    if a.good and check(a.good, channel, given=[trial]):
        sys.exit("NOT LEARNED. The rule also stops the good one: %s" % check(a.good, channel, given=[trial])[0]["found"])
    # The new one wins. An older one that says something else about the same is switched off, or keeps the channels that are left.
    written, gone = [c["id"] for c in config()["channels"] if c.get("written")], []
    for old in given:
        clash = old["id"] in (a.replaces or []) or (not old.get("off") and measure(new) and measure(old) == measure(new))
        if not clash:
            continue
        mine, theirs_ = set(new.get("channels") or written), old.get("channels") or written
        left = [c for c in theirs_ if c not in mine]
        if len(left) == len(theirs_) and old["id"] not in (a.replaces or []):
            continue
        limit = next((old[k] for k in LIMITS.values() if k in old), None)
        what = "%s%s, that said %s" % (old["id"], " in " + " and ".join(c for c in theirs_ if c in mine) if left else "", "%s %s" % (limit, a.of) if limit else old["why"].rstrip("."))
        if left:
            old["channels"] = left
        else:
            old["off"] = True
        old["replaced_by"] = new["id"]
        new.setdefault("replaces", []).append(old["id"])
        gone.append(what)
    put([*given, new])
    print("LEARNED %s. It %s from now on, for everybody%s." % (new["id"], "stops the message" if a.stops else "warns", " in " + " and ".join(new["channels"]) if new.get("channels") else ""))
    for g in gone:
        print("It replaces %s." % g)
    hits = [i for i in records(LOG) if i["direction"] == "draft" and check(i["summary"].replace(" / ", "\n"), i["channel"], given=[trial])]
    if hits:
        print("These are written, have not gone out, and break it: %s" % ", ".join(i["interaction_id"] for i in hits))
    good = [x for x in sets() if x["good"] and check(x["text"], x["channel"], given=[trial])]
    if good:
        print("CAREFUL. It also catches %d of the messages that were fine, like %r. Make it narrower if that one was fine." % (len(good), short(good[0]["text"], 90)))


def switch(a):
    given = rules()
    r = next((x for x in given if x["id"] == a.id), None) or sys.exit("No rule %s. See them with: guard.py rules" % a.id)
    if a.by not in {p["id"] for p in config()["people"]}:
        sys.exit("Whose words are they? --by is one of: %s" % ", ".join(p["id"] for p in config()["people"]))
    if a.cmd == "off":
        r.update(off=True, switched={"said": a.said or "", "by": a.by, "date": today().isoformat()})
    else:
        r.pop("off", None)
        r.pop("switched", None)
    put(given)
    print("%s is %s for everybody." % (r["id"], a.cmd))


def sets():
    return json.loads(read(SETS) or "[]")


def trying():
    """Every rule finds its own bad example and lets the good one pass, and what happens on the sets of messages."""
    given, wrong = rules(), []
    for r in given:
        channel, when = (r.get("channels") or ["email"])[0], (r.get("when") or ["known"])[0]
        about = {"when": "first" if when == "cold" else when, "cold": when in ("cold", "first")}
        for key, should in (("bad", True), ("good", False)):
            if r.get(key) and not r.get("off") and any(p["id"] == r["id"] for p in check(r[key], channel, about, given)) != should:
                wrong.append("%s: its %s example %s" % (r["id"], key, "passes" if should else "is caught"))
    both = {good: [x for x in sets() if x["good"] == good] for good in (True, False)}
    seen = {x["id"]: check(x["text"], x["channel"], x.get("about"), given) for x in sets()}
    clean = [x for x in both[True] if not seen[x["id"]]]
    caught = [x for x in both[False] if set(x["finds"]) <= {p["id"] for p in seen[x["id"]]}]
    for x in both[True]:
        for p in seen[x["id"]]:
            print("FALSE ALARM %s: %s" % (x["id"], report([p])))
    for x in both[False]:
        missed = set(x["finds"]) - {p["id"] for p in seen[x["id"]]}
        if missed:
            print("MISSED %s: %s" % (x["id"], ", ".join(sorted(missed))))
    print("\n".join(wrong + ["%d rules, %d switched off. %d stop, the others warn." % (len(given), sum(bool(r.get("off")) for r in given), sum(r["level"] == "block" and not r.get("off") for r in given)),
                             "%d of %d good messages pass with nothing to say." % (len(clean), len(both[True])),
                             "%d of %d bad ones are caught for what is wrong with them. %d are stopped." % (
                                 len(caught), len(both[False]), sum(any(p["level"] == "block" for p in seen[x["id"]]) for x in both[False]))]))
    return bool(wrong)


def commands(argv):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("rules").add_argument("text", nargs="?", default="")
    sub.add_parser("try")
    s = sub.add_parser("learn")
    s.add_argument("said", help="what the person said, word by word")
    s.add_argument("--by", required=True)
    s.add_argument("--words", help="never write these. With ; between them")
    s.add_argument("--pattern", help="a regular expression, when words are not enough")
    s.add_argument("--at-most", type=int)
    s.add_argument("--of", choices=LIMITS, default="words")
    s.add_argument("--allow", help="something that a rule stops and is fine here")
    s.add_argument("--channel", action="append")
    s.add_argument("--when", action="append", choices=("first", "again", "reply", "known", "cold"))
    s.add_argument("--stops", action="store_true", help="it is always wrong. Without this, it warns")
    s.add_argument("--replaces", action="append", metavar="ID")
    for o in ("id", "why", "do", "bad", "good"):
        s.add_argument("--" + o)
    for name in ("off", "on"):
        s = sub.add_parser(name)
        s.add_argument("id")
        s.add_argument("said", nargs="?")
        s.add_argument("--by", required=True)
    a = p.parse_args(argv)
    if a.cmd == "rules":
        for r in rules():
            if plain(a.text) in plain(json.dumps(r, ensure_ascii=False)):
                print("%-6s %-34s %s%s" % ("off" if r.get("off") else "stops" if r["level"] == "block" else "warns", r["id"], r["why"], " " + r["do"] if r.get("do") else ""))
    elif a.cmd == "try":
        sys.exit(trying())
    elif a.cmd == "learn":
        learn(a)
    else:
        switch(a)


def main():
    if len(sys.argv) > 1 and sys.argv[1] in ("rules", "try", "learn", "off", "on"):
        return commands(sys.argv[1:])
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--channel", default="email", choices=[c["id"] for c in config()["channels"] if c.get("written")])
    a.add_argument("--person", default="", help="who it is for, like P0002")
    a.add_argument("--company", default="", help="or only the company, like C0002")
    a.add_argument("--subject", default="")
    a.add_argument("--draft", default="", help="the draft that this is, like I0123, so that it is not compared with itself")
    a.add_argument("--file", action="append", default=[], help="a file that goes with it")
    a = a.parse_args()
    gone = [f for f in a.file if not os.path.exists(f) and not os.path.exists(os.path.join(ROOT, f))]
    if gone:
        sys.exit("NOT CHECKED. %s is not there" % ", ".join(gone))
    if a.draft and not any(r["interaction_id"] == a.draft for r in records(LOG)):
        sys.exit("NOT CHECKED. There is no draft %s" % a.draft)
    about = about_person(a.person, a.company, a.draft) if a.person or a.company else {}
    found = check(whole(a.subject, sys.stdin.read()), a.channel, {**about, "files": a.file})
    print(report(found))
    sys.exit(any(f["level"] == "block" for f in found))


if __name__ == "__main__":
    main()
