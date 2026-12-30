#!/usr/bin/env python3
"""Put the mail and the calendar in the CRM without anybody matching addresses by hand.

  python3 scripts/capture.py found.json --by ana            what each one is, and what would be noted. It changes nothing
  python3 scripts/capture.py found.json --by ana --write    it notes them

found.json is a list, made by whoever can read the mailbox. --by is whose mailbox it is.
  {"id": "18c9f", "date": "2027-03-15", "from": "Marta Lind <marta@example.com>", "to": ["ana@example.com"], "subject": "Your quote",
   "said": "She accepts the price and asks for the 20th"}
  {"id": "ev77", "kind": "event", "date": "2027-03-15", "to": ["marta@example.com", "ana@example.com"], "subject": "Visit"}

- An address that is in people.csv is that person. If not, an address of a company that only one company of the CRM uses is that company.
- `id` is the one of the mailbox. It is kept in `source`, so the same message is never noted twice.
- Only the subject and one sentence, `said`, are kept. The body never comes in. What arrived and has no sentence yet is given back.
- Automatic messages, the ones between us, and appointments with nobody of the CRM are left out and only counted.
- Somebody new is proposed and never added. Nobody gets an answer from here.
"""
import argparse
import email.utils
import json
import re
import sys

import crm
import undo
from outside import NOTE, flat, quoted, warning
from common import DEALS, FOLLOW_UPS, LOG, PEOPLE, add_row, addresses_of, closed, config, edit_row, my_turn, need_columns, plain, records, today

PUBLIC = re.compile(r"(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|gmx|web|proton|protonmail|qq|163|126|foxmail|orange|wanadoo|free|laposte|"
                    r"libero|virgilio|tiscali|telefonica|terra|sapo|t-online|btinternet|mail|zoho|yandex|naver)\.[a-z.]{2,6}$")
MACHINE = re.compile(r"(^|[._+-])(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounces?|notifications?|newsletters?|alerts?)([._+-]|$)")
LONGEST = 300


def addresses(value):
    values = value if isinstance(value, list) else [value or ""]
    return [a.strip().lower() for _, a in email.utils.getaddresses([str(v) for v in values]) if "@" in a]


def domain(address):
    return address.rsplit("@", 1)[-1]


class Book:
    """Whose is each address."""

    def __init__(self):
        self.ours = {a for p in config()["people"] for a in addresses_of(p)}
        self.our_domains = {domain(a) for a in self.ours if not PUBLIC.match(domain(a))}
        self.people, self.companies = {}, {}
        for p in records(PEOPLE):
            for a in addresses(p["email"]):
                self.people[a] = p
                if p["company_id"] and not PUBLIC.match(domain(a)):
                    self.companies.setdefault(domain(a), set()).add(p["company_id"])

    def is_ours(self, address):
        return address in self.ours or domain(address) in self.our_domains

    def of(self, address):
        """(company id, person id, how it is known). Two companies behind one address is nobody: it is said, and a person chooses."""
        p = self.people.get(address)
        if p:
            return p["company_id"], p["person_id"], ""
        there = self.companies.get(domain(address), set())
        return (next(iter(there)), "", "by the address of the company, and %s is not in people.csv" % address) if len(there) == 1 else ("", "", "")


def read_found(path):
    try:
        with (sys.stdin if path == "-" else open(path, encoding="utf-8-sig")) as f:
            found = json.load(f)
    except OSError as e:
        sys.exit("NOTHING NOTED. %s cannot be opened: %s" % (path, e.strerror.lower()))
    except ValueError as e:  # what is not text, too
        sys.exit("NOTHING NOTED. %s is not a list in JSON. %s" % ("What came in" if path == "-" else path, e))
    if not isinstance(found, list) or not all(isinstance(x, dict) and x.get("id") and crm.is_date(str(x.get("date", ""))) for x in found):
        sys.exit('It has to be a list, and each one needs an "id" and a "date" like %s' % today().isoformat())
    return found


def sort_out(found, by):
    """[{what, row, note}] with what each message is. `what` is note, sent, twice, ask, new, unread, soon, or left."""
    book, log = Book(), records(LOG)
    known = {i["source"]: i["interaction_id"] for i in log if i.get("source")}
    # A row that somebody noted by hand the same day, with the same person and in the same direction, is the same message.
    by_hand = {(i["date"], i["company_id"], i["person_id"], i["channel"], i["direction"]): i for i in log if not i.get("source") and i["direction"] != "draft"}
    drafts = [i for i in log if i["direction"] == "draft" and i["channel"] == "email"]
    subjects = {plain(" ".join(str(x.get("subject") or "").split())) for x in found}
    # A draft whose subject is in the list is that message, so no other one is taken for it.
    named = [d["interaction_id"] for d in drafts if any(s and plain(d["summary"]).startswith("subject: " + s + " /") for s in subjects)]
    out = []
    for x in found:
        event, subject = x.get("kind") == "event", flat(str(x.get("subject") or ""))
        source, senders, to = ("event:" if event else "mail:") + str(x["id"]), addresses(x.get("from")), addresses(x.get("to"))
        said = flat(str(x.get("said") or ""))
        add = lambda what, note="", row=None: out.append({"what": what, "note": note, "row": row, "subject": subject})
        if source in known:
            add("twice", "%s is already %s" % (quoted(subject) or source, known[source]))
            continue
        if x.get("auto") or any(MACHINE.search(a.split("@")[0]) for a in senders):
            add("left", "automatic")
            continue
        going = event or bool(senders) and book.is_ours(senders[0])
        others = [a for a in dict.fromkeys((senders if event else []) + to if going else senders) if not book.is_ours(a)]
        if not others:
            add("left", "between us")
            continue
        who = next((w for w in map(book.of, others) if w[1]), None) or next((w for w in map(book.of, others) if w[0]), None)
        if not who:
            shared = next((sorted(book.companies[domain(a)]) for a in others if len(book.companies.get(domain(a), ())) > 1), None)
            if shared:
                add("ask", "%s: %s could be of %s" % (quoted(subject), others[0], " or ".join(shared)))
            elif event or going:
                add("left", "with nobody of the CRM")
            else:
                add("new", "%s wrote: %s%s" % (others[0], quoted(subject), warning(subject)))
            continue
        if str(x["date"]) > today().isoformat():
            add("soon", "%s on %s, with %s" % (quoted(subject), x["date"], who[1] or who[0]))
            continue
        if len(said) > LONGEST:
            sys.exit("NOTHING NOTED. What %s says has %d characters. One sentence is enough: the body of a message does not come in." % (x["id"], len(said)))
        row = {"date": x["date"], "company_id": who[0], "person_id": who[1], "channel": "meeting" if event else "email", "direction": "both" if event else "out" if going else "in",
               "summary": ". ".join(filter(None, (subject.rstrip("."), said))), "by": by, "source": source}
        same = by_hand.pop((row["date"], row["company_id"], row["person_id"], row["channel"], row["direction"]), None)
        waits = [d for d in drafts if going and not event and d["date"] <= row["date"] and d["company_id"] == row["company_id"] and d["person_id"] in ("", row["person_id"])]
        titled = [d for d in waits if subject and plain(d["summary"]).startswith("subject: " + plain(subject) + " /")]
        if same:
            add("twice", "%s is already %s, noted by hand" % (quoted(subject) or source, same["interaction_id"]), {"interaction_id": same["interaction_id"], "source": source})
        elif len(titled) == 1:
            drafts.remove(titled[0])
            add("sent", "%s went out on %s: %s" % (titled[0]["interaction_id"], row["date"], quoted(subject)), {**titled[0], "date": row["date"], "source": source})
        elif [d for d in waits if d["interaction_id"] not in named]:
            add("ask", "%s went out to them on %s. Is it %s, which waits as a draft?" % (quoted(subject) or "A message", row["date"], ", ".join(d["interaction_id"] for d in waits if d["interaction_id"] not in named)))
        elif row["direction"] == "in" and not said:
            add("unread", "%s, from %s: say in one sentence what they answer, in `said`" % (quoted(subject) or source, who[1] or who[0]))
        else:
            add("note", who[2], row)
    return out


def hangs(ids):
    """What waited for the companies that have written, to settle it next."""
    shut = closed()
    out = ["%s waited for them: %s" % (f["followup_id"], quoted(f["what"])) for f in records(FOLLOW_UPS) if f["company_id"] in ids and f["status"] == "waiting"]
    return out + ["%s says that it is their move" % d["deal_id"] for d in records(DEALS) if d["company_id"] in ids and d["their_move"] == "them" and d["stage"] not in shut]


def write_down(items):
    need_columns(LOG, ["source"])
    for x in items:
        row = x["row"]
        if x["what"] == "note":
            row["interaction_id"] = add_row(LOG, row)
        elif x["what"] == "sent":
            crm.gone_out(row["interaction_id"])
            edit_row(LOG, row["interaction_id"], {"date": row["date"], "source": row["source"]})
        elif x["what"] == "twice" and row:
            edit_row(LOG, row["interaction_id"], {"source": row["source"]})


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("found")
    p.add_argument("--by", required=True)
    p.add_argument("--write", action="store_true")
    a = p.parse_args()
    found, by = read_found(a.found), crm.one_of_us(a.by, "--by")
    if a.write:
        my_turn()
    items = sort_out(found, by)
    if items:
        print(NOTE)
    of = lambda what: [x for x in items if x["what"] == what]
    noted, number = of("note") + of("sent"), None
    if a.write and any(x["row"] for x in items):
        before = undo.texts()
        write_down(items)
        number = undo.noted(before, "%d messages of the mailbox" % len(noted))
    for x in of("note"):
        r = x["row"]
        print("- %s%s %s %s %s: %s%s" % (r.get("interaction_id", "") + " " if a.write else "", r["date"], r["channel"], r["direction"], r["person_id"] or r["company_id"], quoted(r["summary"]) + (warning(r["summary"]) if r["direction"] != "out" else ""), " (%s)" % x["note"] if x["note"] else ""))
    for what, title in (("sent", "Drafts that went out"), ("twice", "Already noted"), ("ask", "ASK"), ("unread", "NOT NOTED, they need one sentence"),
                        ("new", "SOMEBODY NEW wrote. Propose them, do not add them"), ("soon", "Still to come, prepare them")):
        if of(what):
            print("%s\n%s" % (title, "\n".join("- " + x["note"] for x in of(what))))
    waiting = hangs({x["row"]["company_id"] for x in of("note") if x["row"]["direction"] in ("in", "both")})
    if waiting:
        print("THEY HAVE WRITTEN, SO LOOK AT\n%s" % "\n".join("- " + w for w in waiting))
    if of("left"):
        print("Left out: %d" % len(of("left")))
    if not a.write:
        print("Nothing is written yet." if noted else "Nothing to note.")
    elif number:
        print("Noted. Undo: python3 scripts/crm.py undo %d" % number)


if __name__ == "__main__":
    main()
