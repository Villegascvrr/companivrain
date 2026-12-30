#!/usr/bin/env python3
"""Make web/src/site/together.json, what the page "Use it together" shows.

What somebody hands over and what the agent answers is written by hand, in STORY and in TWO, below. Everything that moves is what
the real scripts left in the files of a copy of the example company, and every second is measured in that run. If the example
changes, change those two and run it again.

  python3 web/tools/together.py
"""
import csv
import json
import os
import re
import shlex
import subprocess
import sys
import tempfile
import time

from sessions import ROOT, Session, sh

NOUNS = {"crm/companies.csv": "company", "crm/people.csv": "person", "crm/deals.csv": "deal", "crm/interactions.csv": "contact", "crm/follow-ups.csv": "todo", "money/expenses.csv": "expense"}

# ---- What a person hands over. `do` is what the agent runs: a command of crm.py, or a row of a table ----
STORY = [
    {"id": "sentence", "name": "Two lines", "from": "Manolo, from the car park",
     "given": {"kind": "text", "text": "Maeve says yes, eight"},
     "do": [["step", "Maeve Tierney", "She says yes to eight a week", "--by", "manolo", "--channel", "call", "--stage", "Negotiation", "--value", "14560", "--set", "name=Eight a week",
             "--done", "F0015", "--done", "F0032", "--next", "Send Maeve the invoice for eight a week", "--on", "2027-03-18"]],
     "answer": "Carrow Grill is in **Negotiation**, 14,560 EUR. The call of today is done, the old quote no longer counts, and the invoice is yours for Thursday."},
    {"id": "screenshot", "name": "A screenshot", "from": "Manolo, between two calls",
     "given": {"kind": "chat", "who": "Uxia", "lines": [["in", "Manolo, the page says 35 days for number 3 and Noa counts 31", "09:04"], ["in", "Can somebody come before Friday?", "09:05"]], "text": "What do I answer?"},
     "do": [["step", "Uxia Rande", "The page says 35 days for number 3 and Noa counts 31. She asks if somebody can come before Friday", "--by", "manolo", "--channel", "whatsapp"],
            ["task", "tom", "The page still says 35 days for Uxia's number 3, and it has 31. She wants somebody there before Friday", "--from", "manolo", "--on", "2027-03-17", "--company", "C0005"]],
     "draft": {"who": "Uxia Rande", "channel": "whatsapp", "by": "manolo",
               "text": "Hi Uxia. Thanks for telling me. Noa counts well, so go by her and not by the page. Nothing leaves here for you from number 3. Tom has it on his list for tomorrow and he will tell you which day he comes."},
     "answer": "Here is your answer to Uxia. Tom has it for tomorrow, and it comes out first when he opens."},
    {"id": "voice", "name": "A voice note", "from": "Manolo, driving, 24 seconds",
     "given": {"kind": "voice", "seconds": 24, "text": "Rang Antia, she wants us to see the grill on the twenty-fourth, after four. And Eoin asks how long the box stays cold if nobody opens it, tell Tom. Ah, and I paid the toll, eighteen fifty."},
     "do": [["step", "Antia Fontaina", "She wants us to see the grill on 24 March, after four", "--by", "manolo", "--channel", "call", "--done", "F0018", "--next", "See Antia's grill, after four", "--on", "2027-03-24", "--what-kind", "meeting"],
            ["step", "Eoin Glasheen", "He asks how long the box stays cold if nobody opens it", "--by", "manolo", "--channel", "call"],
            ["task", "tom", "How long does the box stay cold if nobody opens it? Eoin asks", "--from", "manolo", "--on", "2027-03-18", "--company", "C0023"],
            ("money/expenses.csv", {"date": "2027-03-16", "what": "Toll", "category": "travel", "amount": "18.50", "currency": "EUR", "amount_eur": "18.50", "paid_by": "manolo", "refund": "pending", "receipt": "missing",
                                    "supplier": "unknown", "notes": "Said in a voice note. The receipt is missing"})],
     "answer": "Three things, and all three are down. Antia is a visit on the 24th. Eoin's question is Tom's. The toll is waiting to be paid back to you, and the receipt is missing."},
    {"id": "email", "name": "An email", "from": "Manolo, forwarded",
     "given": {"kind": "email", "who": "Siobhan Gallen", "subject": "Re: Your quote", "text": "Hi Manolo, four a week is a lot for me before the summer. Could it be two now, and the other two from September? Siobhan"},
     "do": [["step", "Siobhan Gallen", "Four a week is a lot before the summer. She asks for two now and two more from September", "--by", "manolo", "--channel", "email", "--done", "F0013", "--done", "F0026",
             "--next", "Agree two now and two more from September", "--on", "2027-03-18"]],
     "draft": {"who": "Siobhan Gallen", "channel": "email", "by": "manolo", "subject": "Your quote",
               "text": "Hi Siobhan. Two now and two more from September works for us, at the same price for each one. Shall I send you the new quote for the first two?"},
     "answer": "She is not saying no. Your answer is ready. The two reminders of the old quote are closed."},
    {"id": "receipt", "name": "A photo of a receipt", "from": "Tom, at the counter",
     "given": {"kind": "receipt", "lines": [["Butcher's twine, 30 m", "21.00"], ["Steel hooks, 8", "26.40"]], "total": "47.40", "shop": "Ferretería Bouzas", "date": "16/03/2027"},
     "do": [("money/expenses.csv", {"date": "2027-03-16", "what": "Twine and eight steel hooks", "supplier": "Ferretería Bouzas", "category": "meat", "amount": "47.40", "currency": "EUR", "amount_eur": "47.40",
                                    "paid_by": "tom", "refund": "pending", "receipt": "yes", "notes": "Photo of the receipt"})],
     "answer": "47.40 EUR, twine and hooks, paid by you. It is waiting to be paid back."},
    {"id": "card", "name": "A business card", "from": "Manolo, at a fair",
     "given": {"kind": "card", "who": "Nuno Figueira", "role": "Kitchen manager", "company": "Grelhados do Sul", "lines": ["Olhão, Portugal", "nuno@example.com"], "text": "A grill and 60 covers. Wants prices by Friday"},
     "do": [("crm/companies.csv", {"name": "Grelhados do Sul", "type": "restaurant", "country": "Portugal", "region": "Olhão", "size": "60 covers", "source": "Card, met on 2027-03-16", "notes": "A grill and 60 covers"}),
            ("crm/people.csv", {"name": "Nuno Figueira", "company_id": "{crm/companies.csv}", "role": "Kitchen manager", "email": "nuno@example.com", "prefers": "email", "notes": "Met at a fair"}),
            ("crm/deals.csv", {"company_id": "{crm/companies.csv}", "name": "First contact", "stage": "contacted", "pipeline": "new_business", "owner": "manolo", "their_move": "us", "next_step": "Send Nuno the prices", "next_date": "2027-03-19",
                               "opened": "2027-03-16"}),
            ["step", "Nuno Figueira", "Met at a fair. A grill and 60 covers. He wants the prices by Friday", "--by", "manolo", "--channel", "event", "--next", "Send Nuno the prices", "--on", "2027-03-19"]],
     "answer": "Nuno and his company are in. He was not here before. The prices are for Friday."},
]

# ---- Two people and one customer. Each one with a clone, its own hooks and one repository between them ----
TWO = {
    "customer": "C0001",
    "asks": "I'm ordering the ribs for Maeve's six a week. Anything else for her?",
    "says": "Maeve wants eight, not six, and she needs them before the summer. Her brother has to agree",
    "do": ["step", "Maeve Tierney", "She wants eight, not six, and before the summer. Her brother Declan has to agree", "--by", "manolo", "--channel", "call", "--value", "14560", "--set", "name=Eight a week",
           "--done", "F0015", "--next", "New quote for eight a week", "--on", "2027-03-18"],
    "save": "Maeve wants eight a week, not six, and before the summer",
    "saved": "Noted and saved. Carrow Grill is eight a week now, and the new quote is yours for Thursday.",
    "next": "OK, I'm placing the order now",
    "tells": "Wait. Manolo spoke to Maeve a moment ago, and **she wants eight, not six**. Twelve ribs come on 30 March and you would need fourteen. Order at least two more.",
    "back": ["step", "Maeve Tierney", "Eight fit in the order if we ask for three more ribs today", "--by", "tom", "--channel", "event", "--direction", "both", "--what-kind", "product", "--next",
             "Order three more ribs for Carrow Grill", "--on", "2027-03-16", "--owner", "tom"],
    "back_save": "Three more ribs for the eight a week of Maeve",
    "then": "Write to Maeve about the date",
}


def rows(text):
    table = list(csv.reader(text.splitlines()))
    return {r[0]: dict(zip(table[0], r)) for r in table[1:]} if table else {}


def moved(before, after):
    """[{kind, id, before, after}] of every row that a table gained or changed, in the order in which the page tells it."""
    out = []
    for path, kind in NOUNS.items():
        old, new = rows(before.get(path, "")), rows(after.get(path, ""))
        out += [{"kind": kind, "id": i, **({"before": old[i]} if i in old else {}), "after": r} for i, r in new.items() if old.get(i) != r]
    return [{**m, **({"before": {k: v for k, v in m["before"].items() if m["after"].get(k) != v}} if "before" in m else {}), "after": {k: v for k, v in m["after"].items() if v}} for m in out]


def crm(folder, args, stdin=""):
    return sh(folder, "python3 scripts/crm.py " + " ".join(map(shlex.quote, args)), stdin, ok=(0,))


def handed(item, remote):
    s = Session(item["id"], "", "", who="tom" if item["from"].startswith("Tom") else "manolo", remote=remote)
    before, ran, new = s.files(), [], {}
    for do in item["do"]:
        if isinstance(do, list):
            ran.append({"cmd": "python3 scripts/crm.py " + " ".join(map(shlex.quote, do)), "out": crm(s.dir, do)})
        else:
            path, values = do
            values = {k: new.get(v[1:-1], v) if v.startswith("{") else v for k, v in values.items()}
            new[path] = s.add(path, **values)
    draft = item.get("draft")
    if draft:
        args = ["draft", "--person", person(before, draft["who"]), "--channel", draft["channel"], "--by", draft["by"], *(["--subject", draft["subject"]] if draft.get("subject") else [])]
        ran.append({"cmd": "python3 scripts/crm.py " + " ".join(map(shlex.quote, args)), "out": crm(s.dir, args, draft["text"])})
    wrong = sh(s.dir, "python3 scripts/validate.py")
    if wrong != "OK":
        sys.exit("%s: %s" % (item["id"], wrong))
    changed = moved(before, s.files())
    companies = rows(s.files()["crm/companies.csv"])
    names = {c: companies[c]["name"] for c in {m["after"].get("company_id") for m in changed} if c in companies}
    undo = re.findall(r"undo (\d+)", "\n".join(r["out"] for r in ran))
    return {**{k: item[k] for k in ("id", "name", "from", "given", "answer")}, **({"reply": {k: draft[k] for k in ("who", "channel", "text")}} if draft else {}),
            "ran": ran, "moved": changed, "names": names, "undo": len(undo)}


def person(files, name):
    return next(i for i, r in rows(files["crm/people.csv"]).items() if r["name"] == name)


def timed(call):
    at = time.monotonic()
    out = call()
    return out, round(time.monotonic() - at, 2)


def hook(folder, name, **data):
    return sh(folder, "python3 .claude/hooks/%s.py" % name, json.dumps(data), ok=(0,))


def two():
    """Manolo tells what a customer said, and Tom, who has his session open on the same customer, hears it in his next message."""
    manolo = Session("manolo", "", "", who="manolo")
    tom = Session("tom", "", "", who="tom", remote=manolo.remote)
    for s in (manolo, tom):
        hook(s.dir, "session_start", session_id="s", hook_event_name="SessionStart")
    hook(tom.dir, "context", session_id="s", prompt=TWO["asks"])
    hook(manolo.dir, "context", session_id="s", prompt=TWO["says"])
    before = manolo.files()
    did = crm(manolo.dir, TWO["do"])
    _, save = timed(lambda: manolo.save(TWO["save"]))
    look = "import sys; sys.path.insert(0, 'scripts'); import others; assert others.look()"  # what happens behind every 45 seconds
    _, looked = timed(lambda: sh(tom.dir, ["python3", "-c", look], ok=(0,)))
    heard, message = timed(lambda: hook(tom.dir, "context", session_id="s", prompt=TWO["next"]))
    crm(tom.dir, TWO["back"])
    tom.save(TWO["back_save"])
    sh(manolo.dir, ["python3", "-c", look], ok=(0,))
    answered = hook(manolo.dir, "context", session_id="s", prompt=TWO["then"])
    news = lambda text: text.split("\n\n")[0] if text.startswith("NEW") else sys.exit("The other one did not hear it:\n" + text[:600])
    sys.path.insert(0, os.path.join(ROOT, "scripts"))
    import others
    return {**{k: TWO[k] for k in ("customer", "asks", "says", "saved", "next", "tells", "then")}, "save": TWO["save"], "did": did.split(" Undo:")[0], "heard": news(heard), "answered": news(answered),
            "moved": moved(before, manolo.files()), "seconds": {"save": save, "look": looked, "message": message, "every": others.EVERY}}


def mail():
    """What the door of the mailbox says: closed as usual, then the question with the whole text, then one word that is different."""
    s = Session("mail", "", "", who="manolo")
    item = next(i for i in STORY if i["id"] == "email")
    draft, address = item["draft"], rows(s.files()["crm/people.csv"])[person(s.files(), item["draft"]["who"])]["email"]
    crm(s.dir, ["draft", "--person", person(s.files(), draft["who"]), "--channel", "email", "--by", "manolo", "--subject", draft["subject"]], draft["text"])
    ask = lambda **changes: json.loads(hook(s.dir, "mail_gate", hook_event_name="PreToolUse", tool_name="mcp__mail__send_message", permission_mode="default",
                                            tool_input={"to": [address], "subject": draft["subject"], "body": draft["text"], **changes}))["hookSpecificOutput"]
    closed = ask()
    path = os.path.join(s.dir, "brain.json")
    with open(path, encoding="utf-8") as f:
        config = json.load(f)
    with open(path, "w", encoding="utf-8") as f:
        json.dump({**config, "mail": {"send": "after_yes"}}, f)
    sh(s.dir, "git commit -qam 'Claude Code sends, after our yes' && git push -q origin HEAD:main", ok=(0,))  # a person shared that change
    asked, other = ask(), ask(body=draft["text"].replace("at the same price", "with 10% off"))
    if (closed["permissionDecision"], asked["permissionDecision"], other["permissionDecision"]) != ("deny", "ask", "deny"):
        sys.exit("The door did not do what the page says: %s" % [closed, asked, other])
    after = json.loads(hook(s.dir, "mail_gate", hook_event_name="PostToolUse", tool_name="mcp__mail__send_message", tool_response={"id": "m1"},
                            tool_input={"to": [address], "subject": draft["subject"], "body": draft["text"]}))["hookSpecificOutput"]["additionalContext"]
    return {"to": "%s <%s>" % (draft["who"], address), "subject": draft["subject"], "text": draft["text"], "question": asked["permissionDecisionReason"].split("\n")[0], "noted": after.split(". Say so")[0]}


if __name__ == "__main__":
    remote = Session("start", "", "", who="manolo").remote
    result = {"handed": [handed(i, remote) for i in STORY], "two": two(), "mail": mail()}
    with open(os.path.join(ROOT, "web/src/site/together.json"), "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
        f.write("\n")
    for h in result["handed"]:
        print(h["id"], [(m["kind"], m["id"], "new" if "before" not in m else ", ".join(m["before"])) for m in h["moved"]])
    print(json.dumps({k: result["two"][k] for k in ("did", "heard", "answered", "seconds")}, indent=1, ensure_ascii=False))
    print(json.dumps(result["mail"], indent=1, ensure_ascii=False))
