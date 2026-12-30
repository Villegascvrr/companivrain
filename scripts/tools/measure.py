#!/usr/bin/env python3
"""How long the brain makes a person wait. It makes an invented brain of the size a company reaches, outside this one, and times it.

  python3 scripts/tools/measure.py make FOLDER                20,000 companies, 6,000 people, 8,000 interactions, 1,500 documents
  python3 scripts/tools/measure.py time FOLDER                what each message, session, search and saving takes, in seconds
  python3 scripts/tools/measure.py time FOLDER --engine DIR   the same data with the scripts of another copy, to compare before and after
  python3 scripts/tools/measure.py time FOLDER --keep DIR     and keep what each thing printed, to see that it says the same

Each thing runs three times and the middle one counts. Stop what is heavy on the machine first, and compare two versions one
right after the other. Everything in the folder is invented, and deleting it undoes it. How to read it is in context/tools.md.
"""
import argparse
import datetime
import json
import os
import random
import shutil
import subprocess
import sys
import time

from base import ROOT

from common import dump

A = "ka lo mi ven tor sal bre no ri du fen ha ger pol ste wi zan cor eli mar pu dro".split()
B = "berg nor lund vik dale mor sted field ria nel tos ham wick dor lin sen".split()
KINDS = ("Foods", "Tools", "Marble", "Works", "Forms", "Logistics", "Textiles", "Glass", "Systems", "Labs", "Paper", "Motors")
FIRST = "Ada Bram Cleo Dirk Elin Finn Greta Hugo Ines Jonas Kira Leon Mona Nils Olga Pia Quim Rosa Sven Tilda Ulf Vera Wim Yara Zeno".split()
WORDS = ("price order invoice delivery sample contract visit call report label trial team factory summer winter discount market plan week "
         "month answer question list table season quality part machine water stock route export permit customer partner meeting budget "
         "proposal result change version update problem reason example number document choice office warehouse engineer owner manager "
         "buyer seller fast slow small large early late open closed good better clear short long ready paid signed waiting asked sent "
         "agreed promised moved checked measured compared visited called wrote read found lost kept made took gave").split()
PEOPLE = [("ana", "Ana Ruiz"), ("ben", "Ben Cole"), ("kim", "Kim Osei")]
SIZE = {"companies": 20000, "people": 6000, "interactions": 8000, "deals": 400, "follow_ups": 900, "documents": 1500}
DAY = datetime.date(2027, 3, 16)


def run(where, *command, stdin="", ok=(0,)):
    """What a command prints. Python keeps what it compiled, as it does on the computer of a person."""
    r = subprocess.run(command, cwd=where, input=stdin, capture_output=True, text=True, encoding="utf-8")
    if ok and r.returncode not in ok:
        sys.exit("%s ended with %d\n%s%s" % (" ".join(command)[:200], r.returncode, r.stdout, r.stderr))
    return r.stdout + r.stderr


def put(folder, path, text):
    full = os.path.join(folder, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def engine(source, target):
    """The scripts and hooks of a copy of the brain, and what they need to work."""
    for part in ("scripts", ".claude"):
        shutil.rmtree(os.path.join(target, part), ignore_errors=True)
        shutil.copytree(os.path.join(source, part), os.path.join(target, part), ignore=shutil.ignore_patterns("__pycache__", "settings.local.json"))
    for name in ("CLAUDE.md", ".gitattributes", ".gitignore", "engine.json"):
        if os.path.exists(os.path.join(source, name)):  # one from before may not have it
            shutil.copy(os.path.join(source, name), target)


def invent(folder, size):
    r = random.Random(7)
    some = lambda n: " ".join(r.choice(WORDS) for _ in range(n))
    said = lambda n: some(n).capitalize() + "."
    back = lambda days: (DAY - datetime.timedelta(days=r.randrange(days))).isoformat()
    companies, names, used = [], [], set()
    while len(companies) < size["companies"]:
        root = (r.choice(A) + r.choice(A) + r.choice(B)).capitalize()
        name = "%s %s" % (root, r.choice(KINDS))
        if name in used:
            name = "%s %s %d" % (root, r.choice(KINDS), len(companies))
        used.add(name)
        names.append(name)
        n = len(companies) + 1
        companies.append(["C%04d" % n, name, "", r.choice(("maker", "shop", "partner")), r.choice(("Spain", "France", "Ireland", "Italy", "Norway")),
                          some(1).capitalize(), "%d people" % r.randrange(2, 900), r.choice("ABC"), "List of a fair, " + back(400), said(r.randrange(8, 40))])
    companies[0][1:3] = ["Northwind Tools", "Northwind"]
    names[0] = "Northwind Tools"
    people = []
    for n in range(1, size["people"] + 1):
        c = r.randrange(size["companies"]) if n > 3 else 0
        name = "%s %s" % (r.choice(FIRST), (r.choice(A) + r.choice(B)).capitalize())
        people.append(["P%04d" % n, name, "", "C%04d" % (c + 1), r.choice(("Owner", "Buyer", "Manager")), "p%d@example.com" % n, "", r.choice(("phone", "email", "")), said(8)])
    people[0][1] = "Marta Lindqvist"
    known = [int(p[3][1:]) for p in people[:1200]]
    stages = [{"id": "lead", "name": "Lead", "needs": []}, {"id": "talking", "name": "Talking", "needs": ["next_step"]},
              {"id": "quote", "name": "Quote sent", "needs": ["value_eur", "decision_maker", "next_date"]},
              {"id": "won", "name": "Won", "needs": ["value_eur"], "closed": True}, {"id": "lost", "name": "Lost", "needs": ["lost_reason"], "closed": True}]
    deals = []
    for n in range(1, size["deals"] + 1):
        stage = r.choice([s["id"] for s in stages])
        shut = stage in ("won", "lost")
        deals.append(["D%04d" % n, "C%04d" % (known[n - 1] if n > 1 else 1), said(3), stage, str(r.randrange(1, 90) * 100), r.choice(PEOPLE)[0], "" if shut else r.choice(("us", "them")),
                      "" if shut else said(6), "" if shut else (DAY + datetime.timedelta(days=r.randrange(-12, 40))).isoformat(), "The owner", said(4) if stage == "lost" else "", back(200)])
    log = []
    for n in range(1, size["interactions"] + 1):
        c = 1 if n % 200 == 0 else r.choice(known)
        log.append(["I%04d" % n, back(365), "C%04d" % c, "", r.choice(("call", "email", "whatsapp", "meeting")), r.choice(("in", "out", "both")), said(r.randrange(10, 45)), r.choice(PEOPLE)[0]])
    todo = [["F%04d" % n, (DAY + datetime.timedelta(days=r.randrange(-300, 60))).isoformat(), r.choice(PEOPLE)[0], "C%04d" % r.choice(known), said(8), "call", "", ""] for n in range(1, size["follow_ups"] + 1)]
    for f in todo:
        f[6] = "done" if f[1] < (DAY - datetime.timedelta(days=9)).isoformat() else r.choice(("open", "open", "waiting"))
    todo[0][1:4] = [DAY.isoformat(), "ana", "C0001"]
    todo[0][6] = "open"
    put(folder, "crm/companies.csv", dump("company_id,name,aliases,type,country,region,size,fit,source,notes".split(","), companies))
    put(folder, "crm/people.csv", dump("person_id,name,aliases,company_id,role,email,phone,prefers,notes".split(","), people))
    put(folder, "crm/deals.csv", dump("deal_id,company_id,name,stage,value_eur,owner,their_move,next_step,next_date,decision_maker,lost_reason,opened".split(","), deals))
    put(folder, "crm/interactions.csv", dump("interaction_id,date,company_id,person_id,channel,direction,summary,by".split(","), log))
    put(folder, "crm/follow-ups.csv", dump("followup_id,due,owner,company_id,what,kind,status,source".split(","), todo))
    put(folder, "brain.json", json.dumps({"company": "Invented", "what": "A company that does not exist, to measure with", "today": DAY.isoformat(), "currency": "EUR", "quiet_days": 14,
                                          "people": [{"id": i, "name": n, "email": i + "@example.com", "role": ""} for i, n in PEOPLE], "stages": stages}, indent=2) + "\n")
    head = "---\ntitle: %s\nupdated: %s\nsource: invented\nstatus: live\n---\n\n# %s\n\n"
    for n in range(size["documents"]):
        who, day = names[known[n % len(known)] - 1] if n % 75 else names[0], back(365)
        title = "%s, %s" % (who, some(3))
        text = head % (title, day, title) + "\n\n".join("## %s\n\n%s" % (some(2).capitalize(), " ".join(said(r.randrange(8, 20)) for _ in range(12))) for _ in range(r.randrange(2, 6))) + "\n"
        put(folder, "%s/%s-%04d.md" % (("meetings", "notes")[n % 3 == 0], day, n), text)
    put(folder, "STATE.md", head % ("State", DAY.isoformat(), "State") + "\n".join("- " + said(14) for _ in range(30)) + "\n")
    put(folder, "decisions.md", head % ("Decisions", DAY.isoformat(), "Decisions") + "\n\n".join("## %s\n\n%s" % (said(4), said(60)) for _ in range(40)) + "\n")
    put(folder, "context/lessons.md", head % ("Lessons", DAY.isoformat(), "Lessons") + "\n\n".join("%s **%s**" % (said(20), said(9)) for _ in range(30)) + "\n")


def make(target, scale):
    if os.path.exists(target) and os.listdir(target):
        sys.exit("%s is not empty. Give the name of a new folder." % target)
    brain, remote = os.path.join(target, "brain"), os.path.join(target, "remote.git")
    os.makedirs(brain)
    invent(brain, {k: max(3, int(v * scale)) for k, v in SIZE.items()})
    os.makedirs(os.path.join(brain, "playbooks"))
    shutil.copy(os.path.join(ROOT, "blank", "playbooks", "guard.json"), os.path.join(brain, "playbooks"))
    engine(ROOT, brain)
    run(target, "git", "init", "-q", "--bare", "-b", "main", remote)
    run(brain, "git", "init", "-q", "-b", "main")
    run(brain, "git", "config", "user.name", "Ana Ruiz")
    run(brain, "git", "config", "user.email", "ana@example.com")
    run(brain, "git", "remote", "add", "origin", remote)
    run(brain, "git", "add", "-A")
    run(brain, "git", "commit", "-q", "-m", "An invented brain to measure with")
    run(brain, "git", "tag", "measure-start")
    run(brain, "git", "push", "-q", "origin", "main")
    print("%s\n%s" % (brain, run(brain, "python3", "scripts/validate.py").strip()))


def transcript(folder, last):
    """What a long conversation leaves on the disk. The hook of the end reads it."""
    path, stamp = os.path.join(folder, "transcript.jsonl"), "2027-03-16T09:%02d:00.000Z"
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        for n in range(1500):
            f.write(json.dumps({"type": "assistant", "timestamp": stamp % (n % 60), "message": {"content": [{"type": "text", "text": "word " * 400}]}}) + "\n")
        f.write(json.dumps({"type": "user", "timestamp": "2027-03-16T10:00:00.000Z", "message": {"content": last}}) + "\n")
    return path


def measure(target, source, runs, keep):
    brain = os.path.join(target, "brain")
    if "measure-start" not in run(brain, "git", "tag"):
        sys.exit("%s was not made by this script. Make one with: measure.py make FOLDER" % target)  # what follows deletes changes
    run(brain, "git", "reset", "-q", "--hard", "measure-start")
    engine(source, brain)
    run(brain, "git", "add", "-A")
    run(brain, "git", "commit", "-q", "--allow-empty", "-m", "The engine that is measured")
    run(brain, "git", "push", "-q", "-f", "origin", "main")
    hook = lambda name, **data: ("python3 .claude/hooks/%s.py" % name, json.dumps(data))
    ends = transcript(target, "What do we charge for the export permit?")
    grow = lambda n: add(brain, "crm/companies.csv", "C%d,Added %d,,maker,Spain,,,A,,A new one\n" % (90000 + n, n))
    write = lambda n: add(brain, "crm/interactions.csv", "I%d,2027-03-16,C0001,P0001,call,in,Said number %d,ana\n" % (90000 + n, n))
    nothing = lambda n: None
    things = [
        ("Each message, naming a company", *hook("context", prompt="Marta of Northwind says the price of the export is too high, what do we answer?"), nothing),
        ("Each message, naming nobody", *hook("context", prompt="What did we decide about the discount for the winter season?"), nothing),
        ("The first message after a change", *hook("context", prompt="Marta of Northwind says the price of the export is too high, what do we answer?"), grow),
        ("Opening a session", *hook("session_start", source="startup"), nothing),
        ("Ending a turn", *hook("stop", transcript_path=ends), nothing),
        ("crm.py show, one company", "python3 scripts/crm.py show Northwind", "", nothing),
        ("crm.py show, one person", "python3 scripts/crm.py show 'Marta Lindqvist'", "", nothing),
        ("crm.py find", "python3 scripts/crm.py find northwind", "", nothing),
        ("crm.py draft", "python3 scripts/crm.py draft --person P0001 --channel email --by ana", "Hello Marta,\n\nShall we talk on Friday about the export?\n\nAna", nothing),
        ("guard.py", "python3 scripts/guard.py --channel email", "Hello Marta,\n\nShall we talk on Friday about the export?\n\nAna", nothing),
        ("radar.py", "python3 scripts/radar.py", "", nothing),
        ("crm.py check", "python3 scripts/crm.py check", "", nothing),
        ("validate.py", "python3 scripts/validate.py", "", nothing),
        ("save.sh, one new row", "bash scripts/save.sh 'A row to measure'", "", write),
    ]
    out = {}
    for name, command, stdin, before in things:
        took = []
        for n in range(runs + 1):  # the first one prepares what is kept from one time to the next, and it is told apart
            if name != "save.sh, one new row":
                run(brain, "git", "reset", "-q", "--hard", "origin/main")
            before(n)
            start = time.perf_counter()
            said = run(brain, "bash", "-c", command, stdin=stdin, ok=(0, 1))
            took.append(time.perf_counter() - start)
            if before is write and "A row to measure" not in run(brain, "git", "log", "-1", "--no-merges", "--format=%s", "origin/main"):
                sys.exit("The row did not reach main, so there is nothing to time.\n" + said)
        rest = sorted(took[1:])
        out[name] = round(rest[len(rest) // 2], 2)
        print("%-36s %6.2f s   (the first time %.2f)" % (name, out[name], took[0]), flush=True)
        if keep:
            put(keep, name.replace(" ", "-").replace(",", "").replace(".", "-") + ".txt", said)
    return out


def add(brain, path, line):
    with open(os.path.join(brain, path), "a", encoding="utf-8", newline="\n") as f:
        f.write(line)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("what", choices=("make", "time"))
    a.add_argument("folder")
    a.add_argument("--scale", type=float, default=1, help="0.1 makes a brain ten times smaller")
    a.add_argument("--engine", default=ROOT)
    a.add_argument("--runs", type=int, default=3)
    a.add_argument("--keep")
    a = a.parse_args()
    target = os.path.abspath(a.folder)
    if a.what == "make":
        make(target, a.scale)
    else:
        measure(target, os.path.abspath(a.engine), a.runs, a.keep and os.path.abspath(a.keep))


if __name__ == "__main__":
    main()
