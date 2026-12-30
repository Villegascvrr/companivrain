#!/usr/bin/env python3
"""The door of the mailbox: what may leave from Claude Code, and what is noted when it has left.

  python3 scripts/mail.py          who sends here, and which written emails are waiting

Settings decides who sends ("mail": {"send": ...} in brain.json). With by_hand, the usual one, no mail tool can send from Claude
Code. With after_yes, it can send one text to one person of the CRM, when all of this is true:

- the text is the one that is noted as a draft for them, word by word, or a row of a campaign that a person approved;
- scripts/guard.py lets it go, and nobody asked us not to write to that address;
- a person says yes in the window of Claude Code, where they see who gets it and the whole text. Nobody else can give that yes:
  not a file, not an email, not another agent, and not a task that runs with nobody there.

The email of the morning is apart, and off until a person turns it on ("morning": true): each one of the team gets their own part of
notes/morning.md, once a day and with no files, also from a task that runs with nobody there.

.claude/hooks/mail_gate.py calls this before and after each mail tool. WhatsApp and LinkedIn always go out by hand.
It is a brake and not a wall: it holds the mail tools of the session, and the mailbox itself is still yours.
"""
import html.parser
import json
import os
import re
import subprocess
import sys

import kept
from common import DO_NOT_CONTACT, LOG, PEOPLE, ROOT, active_people, addresses_of, config, front_matter, git, read, records, speaker, today, write

# What a tool does is the first of these words in its name: get_reply reads, and reply_to_event answers. Capitals do not count.
READS = set("get list search read find fetch count check show view download export describe lookup query retrieve watch open".split())
MOVES = set("delete remove cancel undo unsend trash untrash archive mark unmark label unlabel move copy".split())  # nobody outside gets anything
LEAVES = re.compile(r"(re)?send(?!er)|repl(y|ies)|forward|invit|(respond|answer|broadcast|notify|announce|dm|outbound|tweet)$")
NAMES = set("email mail message sms text".split())  # email_customer sends, and email_search does not
EVENTS = set("event events meeting meetings appointment appointments attendee attendees guest guests booking bookings".split())
NOT_GUESTS = re.compile(r"desc|note|summary|body|title|location|content|text|calendar|organi[sz]er|creator|link|url", re.I)  # an address in these invites nobody
RUNS = set("run execute exec call invoke use action".split())
MAIL = re.compile(r"mail|outlook|365|exchange|imap|smtp", re.I)
CHATS = re.compile(r"slack|teams|telegram|discord|sms|twilio|messenger|instagram|whats_?app|linked_?in|wechat|signal|chat", re.I)
BY_HAND = re.compile(r"whats_?app|linked_?in", re.I)
ADDRESS = re.compile(r"[\w.+'-]{1,64}@[\w-]+(?:\.[\w-]+)+")
# With no limit in the part before the @, a file of 200 KB in one line takes minutes, and a hook that is late stops nothing.
NOBODY = ("bypassPermissions", "dontAsk")  # the ways of working in which nobody is asked


def named(tool):
    """The words of the name of a tool, in order: GMAIL_SEND_EMAIL and sendEmail both have "send"."""
    return [w.lower() for w in re.findall(r"[A-Z]?[a-z]+|[A-Z]+", tool)]


def tools_in(value, key=""):
    """The names of tools in what is given to a tool that runs others, as {"tool_slug": "GMAIL_SEND_EMAIL"}."""
    if isinstance(value, dict):
        return [n for k, v in value.items() for n in tools_in(v, k)]
    if isinstance(value, list):
        return [n for v in value for n in tools_in(v, key)]
    return [value] if isinstance(value, str) and re.search(r"tool|slug|name|action|method|function", key, re.I) and re.fullmatch(r"[\w-]{3,80}", value) else []


def kind(name, given=None):
    """'send' or 'draft' for a mail tool, 'chat' for another way to write to people, 'event' and 'share' for what can invite, None for the rest.

    The names change with the account, and one that nobody knows and that looks like sending counts as sending.
    """
    server, _, tool = name[len("mcp__"):].rpartition("__") if name.startswith("mcp__") else ("", "", "")
    order = named(tool)
    words, goes = set(order), any(LEAVES.match(w) for w in order)
    if not words or server.startswith("claude-code") or words & {"comment", "comments", "review"} and "send" not in words:
        return None
    first = next((w for w in order if w in READS | MOVES or LEAVES.match(w)), "")
    if first in READS | MOVES and not (goes and words & {"and", "then"}):  # save_and_send does two things
        return None
    if words & {"draft", "drafts"} and (order[-1] == "draft" and "message" in words or "send" not in words):  # send_message_draft writes one, and send_draft sends it
        return "draft" if MAIL.search(server + tool) and (goes or words & {"create", "update", "edit", "write"}) else None
    makes = words & {"create", "write", "add", "new", "insert", "update", "edit", "patch", "quick", "schedule"}
    if words & EVENTS or makes and re.search("calendar", server, re.I):
        return "event"
    goes = goes or order[0] in NAMES and len(order) > 1 and not makes or "schedule" in words and bool(words & NAMES)
    if CHATS.search(tool) or (CHATS.search(server) and not MAIL.search(server)):
        return "chat" if goes or "post" in words or makes and words & {"message", "messages", "sms"} else None
    if MAIL.search(server + tool):
        return "send" if goes else None
    given = given if isinstance(given, dict) else {}
    if goes and given.get("subject") and read_call(given).get("to"):
        return "send"  # it does not say that it is a mailbox, and what it sends is an email
    if not goes and words & RUNS:  # one tool that runs any other: nobody could check the text, so it is asked about
        names = [n.rpartition("__")[2] for n in tools_in(given)]
        return "chat" if any(kind("mcp__%s__%s" % (server, n)) in ("send", "chat", "event", "share") for n in names if not set(named(n)) & RUNS) else None
    return "chat" if goes or "post" in words or makes and words & {"message", "messages"} else "share" if "share" in words else None


# ---- what a call says ----

class Plain(html.parser.HTMLParser):
    """The text of an email written as a page, and the links that a reader would not see."""

    def __init__(self):
        super().__init__()
        self.out, self.links = [], []

    def handle_starttag(self, tag, attrs):
        if tag in ("p", "br", "div", "li", "tr", "h1", "h2", "h3"):
            self.out.append("\n")
        self.links += [v for k, v in attrs if k in ("href", "src") and v]

    def handle_data(self, data):
        self.out.append(data)


def plain_text(value):
    p = Plain()
    p.feed(value)
    p.close()
    text = "".join(p.out).strip()
    hidden = [l for l in p.links if re.sub(r"^(mailto:|tel:|https?://)|/$", "", l) not in text]
    return text, hidden


def addresses(value):
    """Of a list, of a text or of a list of objects, as each connector writes them."""
    return list(dict.fromkeys(a.lower() for a in ADDRESS.findall(value if isinstance(value, str) else json.dumps(value or ""))))


def first(given, *keys):
    return next((given[k] for k in keys if given.get(k)), "")


def read_call(given):
    """{to, cc, bcc, subject, text, files, hidden} with what the call says, and only that."""
    out = {}
    for k in ("to", "cc", "bcc"):
        found = first(given, k, k + "Recipients", k + "_recipients", *(("recipient", "recipients") if k == "to" else ()))
        if found:
            out[k] = addresses(found)
    if given.get("subject"):
        out["subject"] = given["subject"]
    page = first(given, "htmlBody", "html_body", "html")
    said = first(given, "body", "text", "content", "message", "forwardText", "comment")
    if page or str(given.get("bodyType", "")).lower() == "html":
        out["text"], out["hidden"] = plain_text(page or said)
    elif said:
        out["text"], out["hidden"] = str(said), []
    if given.get("attachments"):
        out["files"] = [str(first(f, "filename", "name", "path") or "a file with no name") if isinstance(f, dict) else str(f) for f in given["attachments"]]
    if given.get("replyAll") or given.get("reply_all"):
        out["all"] = True
    return out


def guests(value):
    """The addresses of who is invited, wherever each calendar writes them."""
    if isinstance(value, dict):
        return [a for k, v in value.items() if not NOT_GUESTS.search(k) for a in guests(v)]
    return [a for v in value for a in guests(v)] if isinstance(value, list) else addresses(value) if isinstance(value, str) else []


def draft_id(given):
    return first(given, "draftId", "draft_id") or ""


def inside(value):
    """Every (key, value) of an answer of a tool, also when it comes as a text with JSON in it."""
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            return
        if isinstance(value, str):
            return
    if isinstance(value, list):
        for v in value:
            yield from inside(v)
    elif isinstance(value, dict):
        for k, v in value.items():
            yield k, v
            yield from inside(v)


def memory():
    return os.path.join(kept.folder(), "brain-mail.json")


def drafts():
    """What this copy put in a mailbox as a draft: {id: what it says}. A draft that is not here cannot be sent, nobody knows its text."""
    try:
        with open(memory(), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError, TypeError):
        return {}


def remember(call):
    given, answer = call.get("tool_input") or {}, call.get("tool_response")
    known, says = drafts(), read_call(given)
    ids = {str(v) for k, v in inside(answer) if k in ("id", "draftId", "messageId", "draft_id", "message_id") and isinstance(v, str)}
    old = draft_id(given) or (given.get("messageId") if "update" in call["tool_name"].lower() else "")
    if old:
        says, ids = {**known.get(old, {}), **says}, ids | {old}
    if not says.get("to"):  # an answer goes to whoever wrote, and the tool says who that is
        said = [a for k, v in inside(answer) if re.match(r"to(_?recipients|_?addresses)?$", k, re.I) for a in addresses(v)]
        says["to"] = list(dict.fromkeys(said))
    if ids:
        with open(memory(), "w", encoding="utf-8", newline="\n") as f:
            json.dump(dict([*((k, v) for k, v in known.items() if k not in ids), *((i, says) for i in ids)][-100:]), f, ensure_ascii=False)


def message(call):
    """What is about to leave, or a sentence that says why nobody can know."""
    given = call.get("tool_input") or {}
    ref = draft_id(given) or (given.get("messageId") if "draft" in call["tool_name"].lower() else "")
    if not ref:
        return read_call(given)
    return drafts().get(ref) or "This draft was not written in this copy, so nobody can check what it says. Send the text itself, or write the draft again"


# ---- may it leave ----

def flat(text):
    """Every word and every sign. Only the spaces and the ends of the lines do not count: a mail tool cuts them its own way."""
    return " ".join(re.sub(r"\s/\s", " ", text).split())


def parts(summary):
    """(subject or None, text) of a draft of the log, where paragraphs are kept as ' / '."""
    from crm import message_of
    body = message_of(summary)
    m = re.match(r"Subject: (.*?)(?:\s/\s|\n|$)(.*)$", body, re.S)
    return (m[1].strip(), m[2]) if m else (None, body)


def draft_of(m, address, direction="draft"):
    """The row of the log with exactly this text for them. Newest first."""
    theirs = {p["person_id"] for p in records(PEOPLE) if p["email"] and p["email"].lower() == address}
    rows = [r for r in records(LOG) if r["direction"] == direction and r["channel"] == "email" and r["person_id"] in theirs]
    for r in reversed(rows):
        subject, body = parts(r["summary"])
        if flat(body) == flat(m.get("text", "")) and (subject is None or "subject" not in m or flat(subject) == flat(m["subject"])):
            return r
    return None


MORNING = "notes/morning.md"


def morning(m, person):
    """(allow | deny, why) for the email of the morning. It is the only one that leaves with nobody there, so all of it is checked.

    One person of the team, their own part of the page of today, word by word, once a day, and nothing else with it.
    """
    page = [read(MORNING) if os.path.exists(os.path.join(ROOT, MORNING)) else ""]
    page += [git("show", ref + ":" + MORNING) for ref in ("HEAD", "origin/main")]  # another machine may have sent it already
    metas = [front_matter(p) for p in page]
    day = today().isoformat()
    if metas[0][0].get("updated") != day:
        return "deny", "notes/morning.md is not of today. Write it first, with the skill daily."
    if any("%s %s" % (person["id"], day) in meta.get("sent", "") for meta, _ in metas):
        return "deny", "%s has had the email of today. There is one a day." % person["name"]
    first_name = person["name"].split()[0]
    part = next((p for p in re.split(r"^## ", metas[0][1], flags=re.M)[1:] if p.splitlines()[0].strip() in (person["name"], first_name)), "")
    if not part or flat(m["text"]) != flat(part.split("\n", 1)[-1]):
        return "deny", "The text has to be the part of %s in notes/morning.md, word by word and in plain text." % first_name
    return "allow", "The email of the morning for %s." % person["name"]


def yes_of_a_person(call, question):
    """Where the yes comes from, and the only place that says so: the window of Claude Code asks, with the whole text in it.

    Something stronger can take its place here. It returns (allow | deny | ask, what the person or the agent reads)."""
    if call.get("permission_mode") in NOBODY:
        return "deny", "In this way of working nobody is asked, and what leaves needs a yes. Change the mode, or give the text to the person."
    return "ask", question


def way():
    """How emails leave: as brain.json says, and only if the repository that everybody shares says it too. So it is turned on by a
    person who shares that change with their yes, and not by whoever writes in a file."""
    here, saved = config()["mail"], {}
    for ref in ("origin/main", "HEAD"):
        try:
            saved = json.loads(git("show", ref + ":brain.json") or "null")
        except ValueError:
            break
        if saved:
            break
    saved = saved.get("mail") if isinstance(saved, dict) else {}
    saved = saved if isinstance(saved, dict) else {}
    return {"send": "after_yes" if here["send"] == saved.get("send") == "after_yes" else "by_hand", "morning": here["morning"] is True and saved.get("morning") is True}


def invites(call, what):
    """(ask | deny | None, why) for what reaches somebody by another road: an event of the calendar with guests, or a file that is shared."""
    given = call.get("tool_input") or {}
    team = {a for p in active_people() for a in addresses_of(p)}
    there = list(dict.fromkeys(guests(given) if what == "event" else addresses(given)))
    outside = [a for a in there if a not in team] + (["whoever has the link"] if what == "share" and re.search(r'"(anyone|public|anonymous)', json.dumps(given).lower()) else [])
    if outside:
        return yes_of_a_person(call, "This reaches somebody outside the company, with everything that is written in it: %s. Do you want it to go?" % ", ".join(outside[:10]))
    silent = any(re.search(r"send_?updates|notif", k, re.I) and str(v).lower() in ("none", "no", "false") for k, v in given.items())
    if what == "event" and not there and not silent and set(named(call["tool_name"].rpartition("__")[2])) & {"respond", "reply", "answer", "invite", "update", "edit", "patch"}:
        return yes_of_a_person(call, "This changes or answers an event, and whoever is invited to it is told. Do you want it to go?")
    return None, ""


NOT_YET = " It is turned on in this copy, and it counts when a person has shared that change: bash scripts/save.sh asks for their yes."


def judge(call):
    """(allow | deny | ask | None, why). None leaves it to the usual permissions."""
    from campaign import door, stopped_by
    what = kind(call.get("tool_name", ""), call.get("tool_input"))
    if what == "chat":
        if BY_HAND.search(call["tool_name"]):
            return "deny", "LinkedIn and WhatsApp go out by hand. Give the text to the person, ready to copy."
        return yes_of_a_person(call, "This writes to people outside this repository, or it looks like it. Do you want it to go?")
    if what in ("event", "share"):
        return invites(call, what)
    if what != "send":
        return None, ""
    given = read_call(call.get("tool_input") or {})
    colleague = next((p for p in active_people() if given.get("to") and len(given["to"]) == 1 and given["to"][0] in addresses_of(p)), None)
    ways = way()
    if ways["morning"] and colleague and not call.get("agent_id") and set(given) <= {"to", "subject", "text", "hidden"} and not given.get("hidden") and (
            given.get("text") and re.search(r"\b%s\b" % today().isoformat(), given.get("subject", "")) and not set(call["tool_input"]) & {"messageId", "draftId", "draft_id"}):
        return morning(given, colleague)
    if ways["send"] != "after_yes":
        return "deny", ("In this company a person sends the emails. Give them the text ready to copy, note it with crm.py draft, and wait until they say that "
                        "it went out. It is changed in the app, in Settings, Claude Code, and only a person decides that." + (NOT_YET if config()["mail"]["send"] == "after_yes" else ""))
    if call.get("agent_id"):
        return "deny", "Only the session that talks with the person sends an email. Hand back the text."
    m = message(call)
    if isinstance(m, str):
        return "deny", m + "."
    team = {a: p["name"] for p in active_people() for a in addresses_of(p)}
    to, copy, blind = m.get("to") or [], m.get("cc") or [], m.get("bcc") or []
    outside = [a for a in to if a not in team]
    if m.get("all"):
        return "deny", "Answering everybody hides who gets it. Name the people in to and cc."
    if not to:
        return "deny", "It does not say who gets it. Give the address in to, also in an answer."
    if len(outside) > 1:
        return "deny", "One email for each person. This one goes to %d, and each of them needs a text and a yes." % len(outside)
    if [a for a in blind if a not in team]:
        return "deny", "A hidden copy to somebody outside the company does not go out from here."
    if m.get("hidden"):
        return "deny", "There is a link that the reader does not see as it is: %s. Write the address in the text, or send it as plain text." % ", ".join(m["hidden"][:3])
    if not m.get("text", "").strip():
        return "deny", "There is no text."
    never = {r["address"].lower(): r for r in records(DO_NOT_CONTACT)}
    people = {p["email"].lower(): p for p in records(PEOPLE) if p["email"]}
    for a in outside + [c for c in copy if c not in team]:
        stop = [t for level, t in stopped_by(never, a) if level == "block"]
        if stop:
            return "deny", "%s is %s Nobody writes to them." % (a, stop[0])
    draft, note = None, "It goes to somebody of the team, so it is not noted in the CRM."
    if outside:
        found = door(outside[0], m.get("subject", ""), m["text"])
        if found:
            c, r, why = found
            if copy or blind or m.get("files"):
                why.append("what was approved had no copies and no files")
            return ("deny", "%s of %s cannot go now: %s." % (r["queue_id"], c.id, "; ".join(why))) if why else (None, "")
        person = people.get(outside[0])
        if not person:
            return "deny", "Nobody in the CRM has the address %s. Look for the person, or add them first with the skill prospect." % outside[0]
        strangers = [a for a in copy if a not in team and (people.get(a) or {}).get("company_id") != person["company_id"]]
        if strangers:
            return "deny", "%s would get a copy, and the CRM does not have them in the same company." % ", ".join(strangers)
        draft = draft_of(m, outside[0])
        checked = subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "guard.py"), "--person", person["person_id"], "--channel", "email",
                                  "--subject=" + m.get("subject", ""), "--draft", draft["interaction_id"] if draft else "", *("--file=" + f for f in m.get("files") or [])], cwd=ROOT,
                                 input=m["text"], capture_output=True, text=True, encoding="utf-8", timeout=15)
        if checked.returncode:  # every rule about words is there and none is here
            return "deny", "The check of the messages stops it, so nothing leaves. %s" % "\n".join(filter(None, (checked.stdout.strip(), checked.stderr.strip()[-200:])))
        if not draft:
            gone = draft_of(m, outside[0], "out")
            if gone and (today() - gone_day(gone)).days < 30:
                return "deny", "This same text went out to them on %s (%s)." % (gone["date"], gone["interaction_id"])
            return "deny", ("This text is not noted as a draft for %s, word by word. First: python3 scripts/crm.py draft --person %s --channel email "
                            "--by <who sends it> --subject \"...\" < message.txt. If you changed it, correct the draft." % (person["name"], person["person_id"]))
        note = "Afterwards it is noted as sent, %s." % draft["interaction_id"]
        me, by = speaker(), next((p["name"] for p in config()["people"] if p["id"] == draft["by"]), "")
        if me and by and me["id"] != draft["by"]:
            note += " It was written for %s to send, and this session is of %s." % (by, me["name"])
    show = lambda title, who: ["%s: %s" % (title, ", ".join("%s <%s>" % ((people.get(a) or {}).get("name") or team.get(a, ""), a) for a in who))] if who else []
    lines = ["Send this email now? Your yes is for this text and this person.", "", *show("To", to), *show("Copy", copy), *show("Hidden copy", blind)]
    lines += ["Subject: " + m["subject"]] if m.get("subject") else []
    lines += ["Files: " + ", ".join(m["files"])] if m.get("files") else []
    if "forward" in call["tool_name"].lower():
        lines.append("With the whole message that is being forwarded below it.")
    return yes_of_a_person(call, "\n".join([*lines, "", m["text"].strip(), "", note]))


def gone_day(row):
    import datetime
    return datetime.date.fromisoformat(row["date"])


# ---- it has left ----

def noted_morning(person):
    """It is written in the header of the page, so that a task on another machine does not send it again."""
    text = read(MORNING)
    said = [x for x in front_matter(text)[0].get("sent", "").split(", ") if x.endswith(today().isoformat())] + ["%s %s" % (person["id"], today().isoformat())]
    write(MORNING, re.sub(r"\n---\n", "\nsent: %s\n---\n" % ", ".join(said), re.sub(r"^sent:.*\n", "", text, count=1, flags=re.M), count=1))


def failed(answer):
    return isinstance(answer, dict) and bool(answer.get("isError") or answer.get("is_error") or answer.get("error"))


def after(call):
    """Note what has just left, or what was put in the mailbox as a draft. Returns what the agent has to know."""
    import datetime
    import types

    import undo
    what = kind(call.get("tool_name", ""), call.get("tool_input"))
    if failed(call.get("tool_response")) or what not in ("send", "draft"):
        return ""
    if what == "draft":
        remember(call)
        return ""
    m = message(call)
    team = {a for p in config()["people"] for a in addresses_of(p)}
    outside = [a for a in m.get("to") or [] if a not in team] if isinstance(m, dict) else []
    if not outside:
        colleague = next((p for p in active_people() if isinstance(m, dict) and m.get("to") == [a for a in m["to"] if a in addresses_of(p)]), None)
        if colleague and way()["morning"] and morning(m, colleague)[0] == "allow":
            noted_morning(colleague)
            return "The email of the morning went out to %s and it is noted. Save when everybody has theirs." % colleague["name"]
        return ""
    import campaign
    import crm
    found = campaign.door(outside[0], m.get("subject", ""), m["text"])
    if found:
        c, r, _ = found
        campaign.sent(c, types.SimpleNamespace(ids=[r["queue_id"]], date=today().isoformat()))
        return "It went out and it is noted in %s." % c.id
    draft = draft_of(m, outside[0])
    if not draft:
        return "IT WENT OUT AND IT IS NOT NOTED, because its draft is not in the log any more. Note it now: crm.py log --direction out."
    before = undo.texts()
    asks = "?" in m["text"]
    remind = (today() + datetime.timedelta(days=crm.REMIND_DAYS)).isoformat() if asks else None
    said = crm.gone_out(draft["interaction_id"], remind, "went out and is noted as sent")
    number = undo.noted(before, said)
    return "%s. Say so in one line, and do not ask if it went out.%s If the notes are wrong: python3 scripts/crm.py undo %s. Then save." % (
        said, "" if asks else " It asks nothing, so no reminder was opened.", number)


if __name__ == "__main__":
    from common import MAIL as WAYS
    print("%s. It is changed in the app, in Settings, Claude Code.%s" % (WAYS[way()["send"]], NOT_YET if way()["send"] != config()["mail"]["send"] else ""))
    names = {p["person_id"]: p["name"] for p in records(PEOPLE)}
    for row in records(LOG):
        if row["direction"] == "draft" and row["channel"] == "email":
            print("- %s for %s, written on %s" % (row["interaction_id"], names.get(row["person_id"], "nobody"), row["date"]))
