#!/usr/bin/env python3
"""The path of one contact: who they are, whether we know them, and what comes next with them, with the reason of each step.

  contact.py read profile.pdf                 a LinkedIn profile that a person saved as PDF: who they are, what we have
                                              already, what is useful to write and what stays out. It writes nothing
  contact.py read < text.txt                  the same with the text of a profile, copied by hand
  contact.py add profile.pdf --by ana [--company "The Low Door"] [--type restaurant] [--same P0009] [--prefers "email, in English"]
                                              the company and the person in the CRM, without creating anybody twice
  contact.py goals                            what we can want from a message, and what each one changes in it
  contact.py steps P0009                      the sequence with this person: what is done, what comes now and why

It never opens LinkedIn. A person brings the PDF, with "Save to PDF" in the profile, and the PDF is not kept here.
"""
import argparse
import datetime
import os
import re
import shutil
import subprocess
import sys

import guard
from common import COMPANIES, LOG, PEOPLE, add_row, config, edit_row, in_order, records, today, tokens

# The headings of the PDF, in the languages that we have seen.
HEADS = {
    "contact": "contact|contactar", "skills": "top skills|aptitudes principales", "languages": "languages|idiomas|languages spoken",
    "certifications": "certifications|certificaciones|licenses & certifications", "publications": "publications|publicaciones", "honors": "honors-awards|honors & awards|reconocimientos",
    "patents": "patents|patentes", "summary": "summary|extracto", "experience": "experience|experiencia", "education": "education|educación|formación",
}
MONTHS = {m: n % 12 + 1 for n, m in enumerate("january february march april may june july august september october november december "
                                              "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split())}
NOW = r"present|actualidad|presente"
SPAN = re.compile(r"^(?:(%s) (?:de )?)?(\d{4})\s*[-–]\s*(?:(?:(%s) (?:de )?)?(\d{4})|(%s))\b.*$" % ("|".join(MONTHS), "|".join(MONTHS), NOW), re.I)
LONG_AS = re.compile(r"^\d+ (?:years?|months?|años?|mes(?:es)?)(?: \d+ (?:months?|mes(?:es)?))?$", re.I)
COLUMN = 215  # points
NEW_IN_JOB = 6  # months in which "you have just started" is still true

GOALS = [
    ("call", "a call", "They have shown interest, or somebody introduced us. Not to a stranger.", "Offer two moments, and say what they take with them from those ten minutes."),
    ("answer", "an answer to one question", "The usual one with a stranger.", "One question that is answered with yes, no or one fact. Nothing else is asked, and nothing is attached."),
    ("introduction", "a name, or an introduction", "This person does not decide, and knows who does.", "Say who we look for and why. Three lines apart, ready to forward. Make it easy to say no."),
    ("visit", "a visit, or a sample", "We have something to see or to try, and we are near.", "A day, how long it takes, and what they have to prepare, which is best if it is nothing."),
    ("nothing", "nothing, for now", "We want them to know us and there is no reason to ask yet.", "Give something useful and ask for nothing. It is the best first message when there is time."),
]


# ---- reading a profile ----

def by_columns():
    """If this computer has the pdftotext of Poppler. The one that comes with Git in Windows has the same name and does not read a part of a page."""
    program = shutil.which("pdftotext")
    if not program:
        return False
    r = subprocess.run([program, "-h"], capture_output=True, text=True, encoding="utf-8", errors="replace")
    return "-W <int>" in r.stdout + r.stderr


def text_of(path):
    if not path or path == "-":
        return sys.stdin.read()
    if not os.path.exists(path):
        sys.exit("There is no file %s" % path)
    if not path.lower().endswith(".pdf"):
        with open(path, encoding="utf-8", errors="replace") as f:
            return f.read()
    if not by_columns():
        sys.exit("This computer has no pdftotext that reads a page by columns. Open the PDF, copy all of its text and give it like this: contact.py read < text.txt")
    def take(*area):
        r = subprocess.run(["pdftotext", "-enc", "UTF-8", *area, path, "-"], capture_output=True, text=True, encoding="utf-8", errors="replace")
        return r.stdout if r.returncode == 0 else sys.exit("The PDF cannot be read. %s" % r.stderr.strip()[:200])
    # LinkedIn writes a narrow column on the left, of a bit more than a third of the page. Each one is read apart, or their lines mix.
    # And the left one with -layout, because without it a link that is cut in two lines loses its hyphen.
    left = take("-layout", "-r", "72", "-x", "0", "-y", "0", "-W", str(COLUMN), "-H", "2000")
    if "linkedin.com/in" in left:
        return left + "\n\n" + take("-r", "72", "-x", str(COLUMN), "-y", "0", "-W", "2000", "-H", "2000")
    return take()


def profile(text):
    """What a LinkedIn profile says, as a dictionary. What is not there is empty, and nothing is supposed."""
    raw = re.sub(r"\f", "\n", text)
    lines = [re.sub(r"\s+", " ", x).strip() for x in raw.split("\n")]
    lines = [x for x in lines if not re.fullmatch(r"(Page|Página) \d+ (of|de) \d+", x, re.I)]
    parts, at = {"top": []}, "top"
    for x in lines:
        head = next((k for k, how in HEADS.items() if re.fullmatch(how, x, re.I)), None)
        if head and head not in parts:
            at = head
            parts[at] = []
        else:
            parts[at].append(x)
    link = re.search(r"linkedin\.com/in/\s*([^\s()]+)", re.sub(r"(linkedin\.com/in/\S*-)\n", r"\1", raw), re.I)
    slug = link[1].rstrip("/") if link else ""

    # The name goes right before the summary or the experience, at the end of whatever the left column had.
    before, last = [], None
    for k in parts:
        if k in ("summary", "experience"):
            break
        last = k
    if last:
        before = parts[last]
        blocks = [[]]
        for x in before:
            blocks.append([]) if not x and blocks[-1] else blocks[-1].append(x) if x else None
        flat = [x for b in blocks for x in b]
        ours = set(tokens(re.sub(r"[-_\d]+", " ", slug)))
        start = next((n for n, x in enumerate(flat) if ours and len(ours & set(tokens(x))) >= min(2, len(ours)) and "linkedin" not in x.lower() and "@" not in x), None)
        if start is None:
            tail = [b for b in blocks if b]
            start = len(flat) - len(tail[-1]) if tail else 0
        parts[last], who = flat[:start], flat[start:]
    else:
        who = [x for x in parts["top"] if x]
    out = {"name": who[0] if who else "", "headline": " ".join(who[1:-1]) if len(who) > 2 else (who[1] if len(who) > 1 else ""), "place": who[-1] if len(who) > 2 else "",
           "link": "https://www.linkedin.com/in/" + slug if slug else "", "summary": " ".join(filter(None, parts.get("summary", []))), "jobs": []}
    own = [x for k in ("top", "contact") for x in parts.get(k, [])]
    out["email"] = next((m[0] for x in own if (m := re.search(r"[\w.+-]+@[\w-]+\.[\w.-]+", x))), "")
    out["phone"] = next((re.sub(r"\s*\(.*\)$", "", x) for x in own if re.fullmatch(r"\+?[\d ().-]{8,}(\s*\(\w+\))?", x)), "")
    for k in ("skills", "languages", "certifications", "publications", "honors", "patents"):
        out[k] = [x for x in parts.get(k, []) if x]
    out["left_out"] = [k for k in ("education",) if any(parts.get(k, []))]

    # Company, title, dates. With several jobs in one company, its name comes once and then how long in all.
    jobs, company = [x for x in parts.get("experience", []) if x], ""
    for n, x in enumerate(jobs):
        if n + 1 < len(jobs) and LONG_AS.match(jobs[n + 1]):
            company = x
        m = SPAN.match(x)
        if not m or not n:
            continue
        title = jobs[n - 1]
        if n >= 2 and not LONG_AS.match(jobs[n - 2]) and not (out["jobs"] and jobs[n - 2] in out["jobs"][-1]["after"] and company):
            company = jobs[n - 2]
        since = "%s-%02d" % (m[2], MONTHS[m[1].lower()]) if m[1] else m[2]
        until = "" if m[5] else ("%s-%02d" % (m[4], MONTHS[m[3].lower()]) if m[3] else m[4])
        out["jobs"].append({"company": company, "title": title, "since": since, "until": until, "after": jobs[n + 1:n + 2]})
    return out


def months_since(when):
    y, m = int(when[:4]), int(when[5:7] or 1)
    return (today().year - y) * 12 + today().month - m


def how_long(when):
    n = months_since(when)
    if len(when) == 4:
        return "since %s" % when
    return "since %s, %s" % (when, "%d month%s" % (n, "" if n == 1 else "s") if n < 24 else "%d years" % (n // 12))


# ---- who we have ----

LEGAL = {"sl", "sa", "slu", "sau", "ltd", "limited", "plc", "llc", "inc", "gmbh", "ag", "bv", "nv", "sas", "sarl", "srl", "spa", "lda", "co", "company", "the"}


def core(name):
    return " ".join(t for t in tokens(re.sub(r"\b(\w)\.(?=\w\.|\s|$)", r"\1", name)) if t not in LEGAL)


def company_like(name, email=""):
    """(company, sure). The same name without its legal form, or an address at the same domain."""
    rows = records(COMPANIES)
    for c in rows:
        if core(name) and any(core(n) == core(name) for n in (c["name"], *c["aliases"].split(";")) if n):
            return c, True
    domain = email.lower().split("@")[-1]
    if domain and domain not in ("gmail.com", "outlook.com", "hotmail.com", "yahoo.com", "icloud.com"):
        hit = next((p for p in records(PEOPLE) if p["email"].lower().endswith("@" + domain) and p["company_id"]), None)
        if hit:
            return next((c for c in rows if c["company_id"] == hit["company_id"]), None), True
    mine = set(core(name).split())
    near = next((c for c in rows for n in (c["name"], *c["aliases"].split(";")) if len(mine) > 1 and len(core(n).split()) > 1 and (mine <= set(core(n).split()) or set(core(n).split()) <= mine)), None)
    return near, False


def person_like(p, company_id):
    """(person, sure). By their link or their address, then by the whole name, then by a name that could be the same."""
    rows = records(PEOPLE)
    for r in rows:
        if (p["link"] and p["link"].split("//")[-1].lower() in r["notes"].lower()) or (p["email"] and r["email"].lower() == p["email"].lower()):
            return r, True
    name = tokens(p["name"])
    same = [r for r in rows if any(tokens(n) == name for n in (r["name"], *r["aliases"].split(";")) if n)]
    for r in same:
        if company_id and r["company_id"] == company_id:
            return r, True
    if same:
        return same[0], False
    near = [r for r in rows if company_id and r["company_id"] == company_id and name and tokens(r["name"])[:1] and (tokens(r["name"])[-1] == name[-1] or tokens(r["name"]) == name[:1])]
    return (near[0], False) if near else (None, False)


def read(a, say=True):
    p = profile(text_of(a.file))
    if a.file not in (None, "", "-") and not (p["link"] or p["jobs"]):  # it runs without asking, so it does not show a line of any other file
        sys.exit("%s does not look like the profile of a person: it has no link to LinkedIn and no jobs with their dates. If it is one, copy its text and give it like this: contact.py read < text.txt" % a.file)
    if not p["name"]:
        sys.exit("No name was found. If it is a picture, read it with your own eyes and add the person with the skill prospect.")
    now = next((j for j in p["jobs"] if not j["until"]), None)
    company = getattr(a, "company", None) or (now["company"] if now else "")
    ours, sure = company_like(company, p["email"]) if company else (None, False)
    who, same = person_like(p, ours["company_id"] if ours and sure else "")
    if say:
        tell(p, now, company, ours, sure, who, same, a.file)
    return p, now, company, ours, sure, who, same


def tell(p, now, company, ours, sure, who, same, file):
    print("WHO\n%s. %s\n%s" % (p["name"], p["headline"] or "No headline", p["place"] or "No place"))
    if p["link"]:
        print(p["link"])
    print("\nUSEFUL TO WRITE")
    if now:
        print("- What they do: %s at %s, %s" % (now["title"], now["company"], how_long(now["since"])))
        if len(now["since"]) > 4 and 0 <= months_since(now["since"]) <= NEW_IN_JOB:
            print("- New in the job. In the first months people look again at how things are done. A good reason, if you say what you bring to it")
    for j in [j for j in p["jobs"] if j["until"]][:3]:
        known, certain = company_like(j["company"])
        print("- Before: %s at %s, until %s%s" % (j["title"], j["company"], j["until"], ". WE KNOW THEM, %s. Ask who they worked with" % known["company_id"] if known and certain else ""))
    if p["summary"]:
        print("- In their words: %s" % guard.short(p["summary"], 220))
    for k, what in (("publications", "Published"), ("patents", "Patents"), ("certifications", "Certificates"), ("languages", "Speaks")):
        if p[k]:
            print("- %s: %s" % (what, "; ".join(p[k][:4])))
    print("\nSTAYS OUT OF THE MESSAGE")
    print("- Where and when they studied, their age, their photograph, their family, what they liked or commented on")
    print("- That you read their profile. Say what you know, not how long you looked")
    if p["email"] or p["phone"]:
        print("- The address or the phone of their profile, if it is a personal one. Use the one of the company")
    print("\nWE HAVE")
    if ours:
        print("- %s %s%s" % (ours["company_id"], ours["name"], "" if sure else ". It looks like %s and is not the same name. Ask before you decide" % company))
        people = [x for x in records(PEOPLE) if x["company_id"] == ours["company_id"] and x is not who]
        if sure and people:
            print("- Of that company, also %s. One person at a time" % ", ".join("%s (%s)" % (x["name"], x["person_id"]) for x in people[:5]))
    else:
        print("- %s is not in the CRM" % (company or "Their company"))
    if who:
        print("- %s %s%s" % (who["person_id"], who["name"], "" if same else ". It may be the same person. Ask, and then add with --same %s, or with --new" % who["person_id"]))
    else:
        print("- %s is not in the CRM" % p["name"])
    source = file if file and file != "-" else "profile.pdf"
    print("\nNEXT\n- Is there a reason of theirs to write? If there is none, stop here and say so")
    print("- What do we want? contact.py goals")
    print("- contact.py add %s --by <who>%s" % (source, "" if company else ' --company "..."'))


def add(a):
    p, now, company, ours, sure, who, same = read(a, say=False)
    team = [x["id"] for x in config()["people"]]
    if a.by not in team:
        sys.exit("Who brought it? --by is one of: %s" % ", ".join(team))
    if not company:
        sys.exit("The profile does not say where they work today. Say it with --company")
    if ours and not sure and not a.new:
        sys.exit("NOT ADDED. %s looks like %s (%s). If it is the same, --company \"%s\". If it is another one, --new" % (company, ours["name"], ours["company_id"], ours["name"]))
    if who and not same and not a.same and not a.new:
        sys.exit("NOT ADDED. It may be %s (%s). If it is, --same %s. If it is somebody else, --new" % (who["name"], who["person_id"], who["person_id"]))
    if a.same:
        who = next((x for x in records(PEOPLE) if x["person_id"] == a.same), None) or sys.exit("No person %s in the CRM" % a.same)
    elif not same:
        who = None
    where = "LinkedIn profile saved as PDF by %s, %s" % (a.by, today().isoformat())
    if ours and sure:
        cid = ours["company_id"]
        print("%s %s was there" % (cid, ours["name"]))
    else:
        cid = add_row(COMPANIES, {"name": company, "type": a.type or "", "country": p["place"].split(",")[-1].strip() if "," in p["place"] else "", "source": where, "notes": "Nobody has looked at the fit yet."})
        print("%s %s added. Its fit is still to be seen, with the skill prospect" % (cid, company))
    # The address of the profile may be a private one, so a person decides if it goes in.
    note = "%s. %s" % (p["link"] or "No link", where) + (". Before, %s" % ", ".join("%s at %s" % (j["title"], j["company"]) for j in p["jobs"] if j["until"][:4] and j["until"])[:200] if any(j["until"] for j in p["jobs"]) else "")
    cells = {"name": p["name"], "company_id": cid, "role": now["title"] if now else p["headline"], "prefers": a.prefers or ""}
    if who:
        fresh = {k: v for k, v in cells.items() if v and not who[k] and k != "name"}
        if p["link"] and p["link"].split("//")[-1] not in who["notes"]:
            fresh["notes"] = " ".join(filter(None, (who["notes"], note)))
        edit_row(PEOPLE, who["person_id"], fresh) if fresh else None
        changed = [k for k in ("role", "company_id") if cells[k] and who[k] and who[k] != cells[k]]
        print("%s %s was there. %s" % (who["person_id"], who["name"], "Completed: " + ", ".join(fresh) if fresh else "Nothing new"))
        for k in changed:
            print("LOOK. The CRM says %s %r and the profile says %r. Nothing was changed" % (k.replace("_id", ""), who[k], cells[k]))
        pid = who["person_id"]
    else:
        pid = add_row(PEOPLE, {**cells, "notes": note})
        print("%s %s added" % (pid, p["name"]))
    print("The PDF is not kept in the brain. Next: contact.py steps %s" % pid)


# ---- the sequence ----

def working(day, off):
    while day.weekday() > 4 or day.strftime("%m-%d") in off:
        day += datetime.timedelta(days=1)
    return day


def steps(a):
    p = next((x for x in records(PEOPLE) if x["person_id"] == a.person), None) or sys.exit("No person %s in the CRM" % a.person)
    about = guard.about_person(a.person)
    log = sorted((i for i in records(LOG) if i["person_id"] == a.person and i["direction"] != "draft"), key=in_order)
    say = lambda n, what, when, why: print("%-6s %-34s %s\n       %s" % (n, what, when, why))
    print("%s, %s" % (p["name"], about.get("company") or "no company"))
    never = [x["text"] for x in about.get("never", []) if x["level"] == "block"]
    if never:
        sys.exit("STOP. %s" % never[0])
    if log and log[-1]["direction"] != "out":
        if log[-1]["direction"] == "in":
            print("STOP THE SEQUENCE. They answered on %s: %s\n" % (log[-1]["date"], guard.short(log[-1]["summary"], 160)))
        else:
            print("NO SEQUENCE. You spoke on %s, so this is a conversation.\n" % log[-1]["date"])
        return answers()
    if not about["cold"]:
        print("This is not a stranger. One reminder after your last message, and then a call.\n")
    ours = []
    for i in reversed(log):
        if i["direction"] != "out":
            break
        ours.insert(0, i)
    written = [i for i in ours if i["channel"] == "email"]
    others = [i for i in ours if i["channel"] != "email"]
    days = next((r["days_off"] for r in guard.rules() if r.get("days_off")), {})
    off = {*days.get("*", []), *days.get(about.get("country", ""), [])}
    wait = config()["campaigns"]["second_after"]
    first = datetime.date.fromisoformat(written[0]["date"]) if written else working(today(), off)
    second = datetime.date.fromisoformat(written[1]["date"]) if len(written) > 1 else working(first + datetime.timedelta(days=wait), off)
    now = second if len(written) > 1 else max(second, today())  # what is late moves what comes after it
    other = datetime.date.fromisoformat(others[0]["date"]) if others else working(now + datetime.timedelta(days=3), off)
    end = working(max(other, today()) + datetime.timedelta(days=7), off)
    done = len(written[:2]) + (1 if others and len(written) > 1 else 0)
    plan = [
        ("The first email", first, "Their reason, what we do, one question. The time goes here, because the next one does not save it."),
        ("The second one, with something new", second, "%d days after. Easier to answer than the first, in the same thread, three sentences. Never \"just following up\"." % wait),
        ("Another way, a call" if p["phone"] else "Another way, LinkedIn without a note", other, "Three days after. The same person in another place, and they may have never seen the emails. " + ("playbooks/calling.md has the first twenty seconds." if p["phone"] else "If they accept, one short message.")),
        ("The end", end, "Two emails and a try by another way are an answer. Leave them until something really changes, or write to somebody else there."),
    ]
    print()
    for n, (what, when, why) in enumerate(plan):
        say("done" if n < done else "NOW" if n == done and when <= today() else "next" if n == done else "later", what, "%s %s%s" % (when.strftime("%A"), when.isoformat(), ", %d day%s ago" % ((today() - when).days, "" if (today() - when).days == 1 else "s") if n == done and when < today() else ""), why)
    team = [x for x in records(PEOPLE) if about.get("company") and x["company_id"] == p["company_id"] and x is not p and x["person_id"] != p["person_id"]]
    print("\nThe others of the company: %s" % ("%s. Not at the same time, and never the same text. After %s, by their own reason." % (", ".join(x["name"] for x in team[:4]), end.isoformat()) if team else "we know nobody else there."))
    waiting = about.get("waiting", [])
    if waiting:
        print("There is a text written and not sent, %s. Send it or take it away before you write another." % waiting[0]["id"])
    print("Any answer stops all of this, for everybody in the company.\n")
    answers()


def answers():
    print("WHAT EACH ANSWER DOES")
    for what, then in (("Yes, or a question", "Answer the same day what they asked, and only that. Then the deal, and contact.py stops here."),
                       ("Not now", "A date, theirs or one that you propose. One row in follow-ups, and silence until then."),
                       ("No", "Thank them in one line. If they say not to write, campaign.py never add <address> --why \"...\""),
                       ("I am not the one", "Thank them, ask nothing more if they gave no name. The new person starts from the first step."),
                       ("Away until a day", "Nobody has answered. The count waits until that day."),
                       ("It bounced", "The address is wrong. Look for the good one on their page. Never guess it.")):
        print("- %-20s %s" % (what, then))


def goals(_):
    print("WHAT DO WE WANT FROM THIS MESSAGE? One of these, before the first word.\n")
    for key, what, when, change in GOALS:
        print("%-13s %s\n              When: %s\n              Then: %s" % (key, what, when, change))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("read").add_argument("file", nargs="?")
    s = sub.add_parser("add")
    s.add_argument("file", nargs="?")
    s.add_argument("--by", required=True)
    s.add_argument("--company")
    s.add_argument("--type")
    s.add_argument("--same", metavar="P0000")
    s.add_argument("--new", action="store_true", help="it is another person or company, although the name is alike")
    s.add_argument("--prefers")
    sub.add_parser("goals")
    sub.add_parser("steps").add_argument("person")
    a = p.parse_args()
    {"read": read, "add": add, "goals": goals, "steps": steps}[a.cmd](a)


if __name__ == "__main__":
    main()
