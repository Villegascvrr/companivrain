"""Campaigns, routines and the tables that came with them. Run with: python3 -m unittest discover -s tests"""
import csv
import datetime
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

from test_brain import ENV, ROOT, agrees, engine, run

import routines
from campaign import interval
from common import front_matter
from validate import QUEUE

SELF = sys.executable
README = """---
title: Spring
updated: 2027-01-18
source: test
status: live
phase: running
channel: email
sender: ana
type: restaurant
daily_limit: 2
hours: 14:00-18:00
second_after: 7
segments: north = Ireland, Europe/Dublin; south = Spain, Europe/Madrid
days_off: north = 2027-01-27
stop_if: bounced = 2; no = 3
---

Test.
"""
MESSAGE = "---\ntitle: Text\nupdated: 2027-01-18\nsource: test\nstatus: live\nlanguage: English\nsubject: \"{company}, a question\"\n---\n\n%s\n"
ROWS = [  # company, segment, reason, evidence, email, name
    ("Alder Grill", "south", "You were full nine nights in May", "https://example.org/may, read on 2027-01-15", "lee@alder.example", "Lee Alder"),
    ("Birch Grill", "south", "You were full four nights in June", "https://example.org/june, read on 2027-01-15", "kim@birch.example", "Kim Birch"),
    ("Cedar Grill", "south", "You opened a second site", "https://example.org/cedar, read on 2027-01-15", "jo@cedar.example", "Jo Cedar"),
    ("Dogwood Grill", "north", "You lost the week of Easter", "https://example.org/easter, read on 2027-01-15", "sam@dogwood.example", "Sam Dogwood"),
]


class Operations(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = os.path.join(self.tmp.name, "brain")
        engine(self.dir)
        for args in (("init", "-q", "-b", "main"), ("config", "user.name", "Ana"), ("config", "user.email", "ana@example.com")):
            run(self.dir, "git", *args)
        self.put("campaigns/2027-01-18-spring/README.md", README)
        self.put("campaigns/2027-01-18-spring/messages/plain-1.md", MESSAGE % "Hi {greeting},\n\n{reason}. Would a visit on 3 February suit you?")
        self.put("campaigns/2027-01-18-spring/messages/plain-2.md", MESSAGE % "{greeting}, two restaurants asked who reads it at night. Two phones. Is the 4th better?")
        self.queue = "campaigns/2027-01-18-spring/queue.csv"
        self.put(self.queue, QUEUE + "\n")
        self.add(ROWS)

    def tearDown(self):
        self.tmp.cleanup()

    # ---- helpers ----

    def put(self, path, text):
        path = os.path.join(self.dir, path)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)

    def get(self, path):
        with open(os.path.join(self.dir, path), encoding="utf-8") as f:
            return f.read()

    def rows(self, path):
        return list(csv.DictReader(io.StringIO(self.get(path))))

    def row(self, qid):
        return next(r for r in self.rows(self.queue) if r["queue_id"] == qid)

    def add(self, rows, **more):
        out = io.StringIO()
        w = csv.writer(out)
        w.writerow(["company", "segment", "reason", "evidence", "language", "variant", "name", "greeting", "email"])
        w.writerows([c, s, why, proof, "English", "plain", n, n.split(" ")[0], e] for c, s, why, proof, e, n in rows)
        return self.c("add", stdin=out.getvalue())

    def c(self, cmd, *args, code=0, stdin="", day=None):
        if day:
            ENV["BRAIN_TODAY"] = day
        try:
            said = run(self.dir, SELF, "scripts/campaign.py", cmd, "spring", *args, stdin=stdin, code=code)
            if cmd in ("approve", "start") and "they type:" in said:  # a person says yes, and it is run again
                agrees(self.dir, said)
                said = run(self.dir, SELF, "scripts/campaign.py", cmd, "spring", *args, stdin=stdin, code=code)
            return said
        finally:
            ENV.pop("BRAIN_TODAY", None)

    def edit(self, path, old, new):
        text = self.get(path)
        self.assertIn(old, text)
        self.put(path, text.replace(old, new))

    # ---- the check ----

    def test_a_clean_queue_passes(self):
        self.assertIn("4 can go, 0 cannot", self.c("check"))
        run(self.dir, SELF, "scripts/validate.py")

    def test_check_stops_who_should_not_be_written_to(self):
        self.put("crm/do-not-contact.csv", "address,date,reason,source\nbirch.example,2027-01-02,Asked us to stop,\n")
        self.add([("Kestrel", "south", "One", "https://example.org/1", "new@kestrel.example", "Tom Pena"),       # an alias, spoken to 8 days ago
                  ("Northwind", "south", "Two", "https://example.org/2", "a@northwind.example", "Marta Lind"),    # an open deal
                  ("Alder Grill Ltd", "south", "Three", "https://example.org/3", "LEE@alder.example", "Lee Alder"),  # the same address
                  ("Elm Grill", "south", "Four", "Somebody told me", "x@elm.example", "Al Elm"),
                  ("Fir Grill", "west", "Five", "https://example.org/5", "x@fir.example", "")])
        out = self.c("check", code=1)
        for text in ("on the list of people we do not write to since 2027-01-02", "in conversation already, D0001 in Lead", "already in this queue, Q0001",
                     "evidence does not say where it comes from", "{greeting} is not filled in", "nobody knows what time it is there",
                     "somebody has an open follow-up with them (F0002)"):
            self.assertIn(text, out)
        self.assertIn("3 can go, 6 cannot", out)

    def test_check_reads_the_text_with_the_guard_and_the_language(self):
        self.edit("campaigns/2027-01-18-spring/messages/plain-1.md", "Hi {greeting}", "Hi {greeting}, I hope this email finds you well")
        self.edit(self.queue, "read on 2027-01-15\",English", "read on 2027-01-15\",French")
        out = self.c("check", "Q0001", code=1)
        self.assertIn("hope-this-finds-you", out)
        self.assertIn("they read French and the text is in English", out)

    def test_customers_and_lost_deals_are_not_the_same(self):
        self.edit("crm/deals.csv", "Two units,lead,,ana,us,Call Marta,2027-01-21,,,", "Two units,won,100,ana,,,,,,")
        self.edit("crm/interactions.csv", "2027-01-10", "2026-01-10")
        self.edit("crm/follow-ups.csv", "F0001,2027-01-15,ana,C0001,Send the quote,email,open", "F0001,2027-01-15,ana,C0001,Send the quote,email,done")
        self.add([("Northwind", "south", "Two", "https://example.org/2", "a@northwind.example", "Marta Lind")])
        self.assertIn("BLOCK they are a customer (D0001)", self.c("check", "Q0005", code=1))
        self.edit("crm/deals.csv", "won,100,ana,,,,,,", "lost,100,ana,,,,,Too early,")
        self.assertIn("WARN we lost them before. Too early", self.c("check", "Q0005"))

    # ---- the yes ----

    def test_only_a_person_approves_and_only_what_passes(self):
        self.assertIn("NOT APPROVED. Only a person", self.c("approve", "--by", "agent", "--all", code=1))
        self.edit(self.queue, "jo@cedar.example", "")
        self.assertIn("3 approved by ana", self.c("approve", "--by", "ana", "--all"))
        self.assertEqual("proposed", self.row("Q0003")["status"])

    def test_a_changed_text_needs_another_yes(self):
        self.c("approve", "--by", "ana", "Q0001")
        self.edit("campaigns/2027-01-18-spring/messages/plain-1.md", "3 February", "5 February")
        self.assertIn("the text changed after ana approved it", self.c("next", "--at", "15:00"))
        self.assertIn("NOT NOTED", self.c("sent", "Q0001"))
        self.assertEqual("approved", self.row("Q0001")["status"])
        self.c("approve", "--by", "ana", "Q0001")
        self.assertIn("Q0001 sent", self.c("sent", "Q0001"))

    def test_the_agent_is_stopped_at_the_yes(self):
        for args in (("approve", "spring", "--by", "ana", "Q0001"), ("approve", "spring", "--by", "ana", "--all")):
            said = run(self.dir, SELF, "scripts/campaign.py", *args)
            self.assertIn("NOT APPROVED YET", said)
            self.assertEqual("proposed", self.row("Q0001")["status"])
        allowed = json.loads(self.get(".claude/settings.json"))["permissions"]["allow"]
        self.assertFalse([a for a in allowed if re.search(r"campaign\.py( approve| sent|:)", a)])

    # ---- the day ----

    def test_next_obeys_the_limit_and_the_hours_of_the_reader(self):
        self.c("approve", "--by", "ana", "--all")
        self.edit("brain.json", '"today"', '"timezone": "Europe/Madrid", "today"')
        out = self.c("next", "--at", "14:30")  # 13:30 in Dublin
        self.assertIn("room for 2 more", out)
        self.assertIn("CAN GO NOW (2)", out)
        self.assertIn("NOT TODAY (2)", out)
        self.assertIn("Nothing here sends them. ana does", out)
        self.edit("campaigns/2027-01-18-spring/README.md", "daily_limit: 2", "daily_limit: 9")
        self.assertRegex(self.c("next", "--at", "14:30"), r"LATER TODAY \(1\)\n- Q0004 .*from 15:00 here")
        self.assertIn("NOT TODAY (4)", self.c("next", "--at", "20:00"))
        self.assertIn("NOT TODAY (4)", self.c("next", "--at", "15:00", day="2027-01-23"))  # a Saturday

    def test_the_queue_says_why_each_one_has_its_place(self):
        self.edit("campaigns/2027-01-18-spring/README.md", "daily_limit: 2", "daily_limit: 3")
        self.edit("campaigns/2027-01-18-spring/README.md", "north = Ireland, Europe/Dublin", "north = Ireland, Europe/Madrid")
        for n, (name, fit) in enumerate((("Alder Grill", "B"), ("Birch Grill", "B"), ("Cedar Grill", "A"), ("Dogwood Grill", "B")), 3):
            self.put("crm/companies.csv", self.get("crm/companies.csv") + "C%04d,%s,,restaurant,Spain,,,%s,test,\n" % (n, name, fit))
            self.edit(self.queue, "Q000%d,," % (n - 2), "Q000%d,C%04d," % (n - 2, n))
        self.c("edit", "Q0002", "evidence=https://example.org/june, read on 2026-10-01")
        self.c("approve", "--by", "ana", "--all")
        self.c("sent", "Q0004", day="2027-01-12")
        self.c("approve", "--by", "ana", "Q0004")
        out = self.c("next", "--at", "14:30")
        self.assertEqual(re.findall(r"^- (Q\d{4})", out, re.M), ["Q0004", "Q0003", "Q0001", "Q0002"])
        self.assertEqual(re.findall(r"Here because: (.*)", out), ["second message, due yesterday", "new, fit A, the reason was read 5 days ago", "new, fit B, the reason was read 5 days ago"])
        self.assertIn("- Q0002 Birch Grill: the limit is 3 a day, and 3 go before. Its turn: new, fit B, the reason was read 111 days ago. Look if it is still true", out)
        self.assertIn("Leave about 30 minutes between two of them", out)
        self.c("sent", "Q0004")
        self.c("reply", "Q0004", "--outcome", "interested", "Come on the 3rd")
        self.assertIn("ANSWER THESE FIRST (1)\n- Q0004 Sam Dogwood, Dogwood Grill. They wrote on 2027-01-20", self.c("next", "--at", "14:30"))

    def test_a_draft_and_a_stop_rule_stop_everything(self):
        self.c("approve", "--by", "ana", "--all")
        self.c("sent", "Q0001", "Q0002")
        self.assertIn("STOP. 2 bounced", self.c("mark", "Q0001", "Q0002", "--as", "bounced", "No such address"))
        self.assertIn("NOTHING GOES OUT. 2 bounced", self.c("next", code=1))
        self.assertEqual(["lee@alder.example", "kim@birch.example"], [r["address"] for r in self.rows("crm/do-not-contact.csv")])
        self.edit("campaigns/2027-01-18-spring/README.md", "phase: running", "phase: draft")
        self.assertIn("NOTHING GOES OUT. This campaign is draft", self.c("next", code=1))

    def test_a_header_that_nobody_can_obey_stops_everything(self):
        page = "campaigns/2027-01-18-spring/README.md"
        for good, bad in (("hours: 14:00-18:00", "hours: 9-17"), ("daily_limit: 2", "daily_limit: two"), ("stop_if: bounced = 2", "stop_if: bounced = two")):
            self.edit(page, good, bad)
            self.assertIn("NOTHING GOES OUT", self.c("next", code=1))
            self.assertNotIn("Traceback", self.c("show"))
            self.edit(page, bad, good)
        self.edit(page, "daily_limit: 2", "daily_limit:")
        self.assertIn("room for 8 more", self.c("next"))

    def test_an_answer_is_noted_once(self):
        self.c("approve", "--by", "ana", "--all")
        self.c("sent", "Q0001")
        self.c("reply", "Q0001", "--outcome", "interested", "Come on the 3rd")
        count = lambda: (len(self.rows("crm/interactions.csv")), len(self.rows("crm/follow-ups.csv")))
        before = count()
        self.assertIn("is here already, as interested (I", self.c("reply", "Q0001", "--outcome", "interested", "Come on the 3rd", code=1))
        self.assertEqual(before, count())
        self.c("reply", "Q0001", "--outcome", "not-now", "Come on the 3rd")  # the kind was wrong: one contact, and the other follow-up is dropped
        self.assertEqual((before[0], before[1] + 1), count())
        self.assertEqual(["dropped", "open"], [f["status"] for f in self.rows("crm/follow-ups.csv")[-2:]])

    def test_the_whole_way(self):
        self.c("approve", "--by", "ana", "--all")
        self.c("sent", "Q0001", "Q0002", "Q0003", "Q0004")
        self.assertEqual("2027-01-27", self.row("Q0001")["next_date"])
        self.assertEqual("2027-01-28", self.row("Q0004")["next_date"])  # the 27th is a day off in the north
        self.assertIn("SECOND MESSAGES TO APPROVE (0)", self.c("due"))

        out = self.c("reply", "Q0001", "--outcome", "interested", "Come on the 3rd", day="2027-01-22")
        self.assertIn("C0003 Alder Grill is in the CRM now", out)
        self.assertEqual(("C0003", "P0004", "replied"), tuple(self.row("Q0001")[k] for k in ("company_id", "person_id", "status")))
        self.assertEqual(("in", "Come on the 3rd"), tuple(self.rows("crm/interactions.csv")[-1][k] for k in ("direction", "summary")))
        self.assertEqual(("2027-01-22", "ana", "C0003"), tuple(self.rows("crm/follow-ups.csv")[-1][k] for k in ("due", "owner", "company_id")))
        self.c("reply", "Q0002", "--outcome", "no", "Do not write again")
        self.assertEqual("kim@birch.example", self.rows("crm/do-not-contact.csv")[-1]["address"])
        before = len(self.rows("crm/interactions.csv"))
        self.c("reply", "Q0003", "--outcome", "auto-reply", "--again", "2027-01-29", "Back on the 29th")
        self.assertEqual(("sent", "2027-01-29"), (self.row("Q0003")["status"], self.row("Q0003")["next_date"]))
        self.assertEqual(before, len(self.rows("crm/interactions.csv")))

        self.assertIn("SECOND MESSAGES TO APPROVE (2)", self.c("due", day="2027-01-29"))
        self.assertIn("two restaurants asked", self.c("preview", "Q0004", day="2027-01-29"))
        self.assertIn("2 approved by ana", self.c("approve", "--by", "ana", "--all", day="2027-01-29"))
        self.c("sent", "Q0003", "Q0004", "--date", "2027-01-29", day="2027-01-29")
        self.assertEqual("2", self.row("Q0004")["step"])
        self.assertIn("NO ANSWER TO THE LAST MESSAGE (2)", self.c("due", day="2027-02-20"))
        self.c("mark", "Q0003", "Q0004", "--as", "stopped", "No answer")
        self.assertEqual("no-answer", self.row("Q0004")["outcome"])

        out = self.c("results", day="2027-02-20")
        self.assertIn("4 written to, 0 bounced, 4 arrived", out)
        self.assertRegex(out, r"ALL +4 +2 +1 +too few to tell")
        run(self.dir, SELF, "scripts/validate.py")

    def test_a_second_message_does_not_go_to_somebody_who_spoke(self):
        self.edit(self.queue, "Q0001,,", "Q0001,C0002,")
        self.edit("crm/interactions.csv", "2027-01-12,C0002", "2026-01-12,C0002")
        self.edit("crm/follow-ups.csv", "F0002,2027-01-20,ben,C0002,Call Tomás,call,open", "F0002,2027-01-20,ben,C0002,Call Tomás,call,done")
        self.edit("crm/follow-ups.csv", "email,waiting", "email,done")
        self.c("approve", "--by", "ana", "Q0001")
        self.c("sent", "Q0001")
        self.assertEqual("out", self.rows("crm/interactions.csv")[-1]["direction"])
        with mock.patch.dict(ENV, BRAIN_TODAY="2027-01-25"):
            run(self.dir, SELF, "scripts/crm.py", "log", "--company", "C0002", "--channel", "call", "--direction", "in", "--by", "ana", "He rang")
        self.assertIn("they have spoken to us since our message", self.c("due", day="2027-01-28"))
        self.assertIn("0 approved", self.c("approve", "--by", "ana", "Q0001", day="2027-01-28"))

    def test_another_campaign_does_not_write_to_the_same_people(self):
        self.c("approve", "--by", "ana", "Q0001")
        self.c("sent", "Q0001")
        out = run(self.dir, SELF, "scripts/campaign.py", "new", "Second round", "--sender", "ben")
        self.assertIn("campaigns/2027-01-20-second-round", out)
        run(self.dir, SELF, "scripts/campaign.py", "add", "second-round",
            stdin="company,segment,reason,evidence,email\nAlder Grill,x,Y,https://example.org/a,other@alder.example\n")
        self.assertIn("Q0005", self.get("campaigns/2027-01-20-second-round/queue.csv"))  # the ids go on across campaigns
        self.assertIn("2027-01-18-spring wrote to them 0 days ago", run(self.dir, SELF, "scripts/campaign.py", "check", "second", code=1))
        run(self.dir, SELF, "scripts/validate.py")

    def test_the_text_that_went_out_is_kept(self):
        self.c("approve", "--by", "ana", "Q0001")
        self.assertIn("has not come yet", self.c("sent", "Q0001", "--date", "2027-02-20", code=1))
        self.c("sent", "Q0001")
        kept = self.rows("campaigns/2027-01-18-spring/sent.csv")
        self.assertEqual(["Q0001-1"], [r["sent_id"] for r in kept])
        self.edit("campaigns/2027-01-18-spring/messages/plain-1.md", "3 February", "5 February")
        self.assertIn("3 February", self.rows("campaigns/2027-01-18-spring/sent.csv")[0]["text"])
        run(self.dir, SELF, "scripts/validate.py")
        self.edit("campaigns/2027-01-18-spring/sent.csv", "Q0001-1,Q0001,1,", "Q0099-1,Q0099,1,")
        self.assertIn("not in its queue", run(self.dir, SELF, "scripts/validate.py", code=1))

    def test_a_person_starts_and_a_draft_says_what_is_missing(self):
        page = "campaigns/2027-01-18-spring/README.md"
        self.edit(page, "phase: running", "phase: draft")
        self.assertIn("nobody has written what we expect", self.c("start", code=1))
        self.put(page, self.get(page) + "\n## What we expect\n\nTwo answers.\n")
        self.assertIn("is running", self.c("start"))
        self.assertIn("is paused", self.c("pause"))
        self.assertIn("This campaign is paused", self.c("next", code=1))

    def test_only_one_person_approves_if_the_page_says_so(self):
        page = "campaigns/2027-01-18-spring/README.md"
        self.edit(page, "phase: running", "phase: running\napproved_by_only: ben")
        self.assertIn("only ben approves", self.c("approve", "--by", "ana", "Q0001", code=1))

    def test_the_header_of_a_campaign_is_read(self):
        self.edit("campaigns/2027-01-18-spring/README.md", "daily_limit: 2", "daily_limit: two")
        self.edit("campaigns/2027-01-18-spring/README.md", "hours: 14:00-18:00", "hours: 9 to 5")
        self.edit("campaigns/2027-01-18-spring/README.md", "phase: running", "phase: runing")
        out = run(self.dir, SELF, "scripts/validate.py", code=1)
        for text in ("phase is 'runing'", "daily_limit is 'two'", "hours is '9 to 5'"):
            self.assertIn(text, out)

    def test_a_list_says_what_it_cannot_take(self):
        self.assertIn("Take out the column status", self.c("add", stdin="company,status\nX,sent\n", code=1))
        self.assertIn("different number of cells", self.c("add", stdin="company,name\nX, Ltd,Ana\n", code=1))
        self.assertIn("No column says the company", self.c("add", stdin="phone\n1\n", code=1))
        self.assertIn("Left out, because no column of the queue is for them: Phone", self.c("add", stdin="Company,Phone\nX,1\n"))

    def test_two_sessions_note_the_same_message(self):
        head = "sent_id,queue_id,step,date,by,address,subject,text\n"
        row = "Q0001-1,Q0001,1,2027-01-20,ana,%s,s,%s\n"
        for name, text in (("o", head), ("a", head + row % ("x@y.example", "one")), ("b", head + row % ("x@y.example", "two")), ("c", head + row % ("z@y.example", "two"))):
            self.put(name, text)
        def merge(ours, theirs):
            return subprocess.run([sys.executable, "scripts/merge_csv.py", "o", ours, theirs], cwd=self.dir, capture_output=True, text=True)
        self.assertEqual(0, merge("a", "b").returncode)
        self.assertIn("two", self.get("a"))
        self.assertNotEqual(0, merge("a", "c").returncode)

    def test_interval(self):
        low, high = interval(5, 36)
        self.assertAlmostEqual(0.061, low, 3)
        self.assertAlmostEqual(0.287, high, 3)
        self.assertEqual(0, interval(0, 20)[0])

    # ---- routines ----

    def test_cron(self):
        def at(cron, first, last):
            return [s.strftime("%d %H:%M") for s in routines.slots(cron, datetime.datetime.fromisoformat(first), datetime.datetime.fromisoformat(last))]
        self.assertEqual(["15 07:41", "16 07:41"], at("41 7 * * 1-5", "2027-03-13T00:00", "2027-03-16T09:00"))
        self.assertEqual(["14 12:17", "14 19:17", "15 12:17"], at("17 12,19 * * *", "2027-03-14T00:00", "2027-03-15T19:00"))
        self.assertEqual(["02 10:29"], at("29 10 2 * *", "2027-03-01T00:00", "2027-03-31T00:00"))
        self.assertEqual(["14 21:26"], at("26 21 * * 7", "2027-03-08T00:00", "2027-03-15T00:00"))
        self.assertEqual(4, len(at("*/15 9 * * *", "2027-03-15T00:00", "2027-03-15T23:00")))
        self.assertEqual(["01 08:00", "05 08:00", "12 08:00"], at("0 8 1 * 5", "2027-03-01T00:00", "2027-03-15T00:00"))
        for bad in ("* * *", "61 * * * *", "5-1 * * * *", "a * * * *", "*/0 * * * *"):
            with self.assertRaises(ValueError):
                at(bad, "2027-03-01T00:00", "2027-03-02T00:00")

    def routine(self, *args, code=0):
        return run(self.dir, SELF, "scripts/routines.py", *args, code=code)

    def test_routines_check(self):
        self.edit("brain.json", '"today"', '"now": "12:00", "today"')
        base = {"when": "", "skill": "sweep", "prompt": "", "writes": [], "stops_when": ""}
        self.put("routines/routines.json", json.dumps([{**base, "id": "early", "cron": "0 8 * * *"}, {**base, "id": "never", "cron": "0 9 * * 1"},
                                              {**base, "id": "forgot", "cron": "0 9 * * 1", "scheduled": {"on": "2027-01-15"}}]))
        self.put("routines/routine-log.csv", "run_id,date,time,routine,result,left,notes\n"
                                    "R0001,2027-01-16,08:01,early,ok,STATE.md; F0001,\n"
                                    "R0002,2027-01-17,09:30,early,nothing,,Waited\n"
                                    "R0003,2027-01-18,08:01,early,ok,,All good\n"
                                    "R0004,2027-01-20,08:01,early,ok,notes/gone.md; F0099,\n")
        out = self.routine("check", code=1)
        self.assertIn("- forgot. It did not run on Monday 18 January at 09:00. It has never run.", out)
        self.assertNotIn("- never", out)  # nobody has scheduled it
        self.assertIn("NOT SCHEDULED YET, so nobody expects them (1): never", out)
        self.assertIn("early, R0002. On Sunday 17 January it ran at 09:30 instead of 08:00. Waited.", out)
        self.assertIn("SAID OK AND LEFT NOTHING (1)\n- early, R0003", out)
        self.assertIn("- early. It did not run on Tuesday 19 January at 08:00. It ran again on Wednesday 20 January at 08:01.", out)
        self.assertIn("it said that it left notes/gone.md and F0099, and they are not there", out)
        self.assertNotIn("R0001", out)
        self.assertIn("NOT SETTLED. Say in --why", self.routine("settle", "early", "--run", "R0003", "--how", "seen", "--by", "ana", code=1))
        self.assertIn("did not have to run", self.routine("settle", "early", "--slot", "2027-01-19 09:00", "--how", "seen", "--by", "ana", "--why", "x", code=1))
        self.assertIn("T0001", self.routine("settle", "early", "--run", "R0003", "--how", "seen", "--by", "ana", "--why", "It was a test"))
        self.assertIn("T0002", self.routine("settle", "early", "--slot", "2027-01-19 08:00", "--how", "not-needed", "--by", "ana", "--why", "Holiday"))
        out = self.routine("check", code=1)
        self.assertNotIn("R0003", out)
        self.assertNotIn("19 January", out)
        self.assertIn("ROUTINES (3 to look at): forgot did not run", run(self.dir, SELF, "scripts/radar.py"))
        self.assertIn("NOT NOTED. Say in --notes", self.routine("log", "never", "--result", "failed", code=1))
        self.assertIn("R0005", self.routine("log", "never", "--result", "nothing"))
        self.assertEqual("12:00", self.rows("routines/routine-log.csv")[-1]["time"])
        self.assertIn("next Mon 25 Jan 09:00", self.routine("list"))

    # ---- the tables ----

    def test_validate_reads_the_new_tables(self):
        self.edit(self.queue, "plain,proposed,1,", "plain,sent,one,")
        self.put("money/expenses.csv", "expense_id,date,what,supplier,category,amount,currency,amount_eur,paid_by,refund,receipt,notes\nE0001,yesterday,x,,,1,EUR,1,nobody,,yes,\n")
        self.put("routines/routine-log.csv", "run_id,date,time,routine,result,left,notes\nR0001,2027-01-20,08:00,x,fine,,\n")
        out = run(self.dir, SELF, "scripts/validate.py", code=1)
        for text in ("sent, and nobody knows when", "has step 'one'", "'yesterday'", "'nobody'", "has result 'fine'"):
            self.assertIn(text, out)

    def test_two_sessions_at_once(self):
        """The same new row id is renumbered. The same address twice is one row, because it is the same person."""
        self.put("crm/do-not-contact.csv", "address,date,reason,source\n")
        self.put("routines/routine-log.csv", routines.HEADER)
        git = lambda where, *a: run(where, "git", *a)
        remote, other = os.path.join(self.tmp.name, "remote.git"), os.path.join(self.tmp.name, "other")
        git(self.tmp.name, "init", "-q", "--bare", "-b", "main", remote)
        git(self.dir, "init", "-q", "-b", "main")
        git(self.dir, "remote", "add", "origin", remote)
        for n, where in enumerate((self.dir, other)):
            if n:
                git(self.tmp.name, "clone", "-q", remote, other)
            git(where, "config", "user.email", "ana@example.com")
            git(where, "config", "user.name", "Ana")
            if not n:
                run(self.dir, "bash", "scripts/save.sh", "first")
        for where, who in ((self.dir, "One"), (other, "Two")):
            for path, line in ((self.queue, "Q0005,,,%s Grill,south,R,https://example.org/z,English,plain,proposed,1,,,,,,,,z@z.example," % who),
                               ("crm/do-not-contact.csv", "same@x.example,2027-01-20,Told %s,Q0005" % who),
                               ("routines/routine-log.csv", "R0001,2027-01-20,08:00,sweep,ok,Q0005,%s" % who)):
                with open(os.path.join(where, path), "a", encoding="utf-8") as f:
                    f.write(line + "\n")
        run(self.dir, "bash", "scripts/save.sh", "one")
        self.assertIn("Q0005 -> Q0006", run(other, "bash", "scripts/save.sh", "two"))
        self.dir = other
        self.assertEqual(("One Grill", "Two Grill"), (self.row("Q0005")["company"], self.row("Q0006")["company"]))
        self.assertEqual(["Told One"], [r["reason"] for r in self.rows("crm/do-not-contact.csv")])
        self.assertEqual(["Q0005", "Q0006"], [r["left"] for r in self.rows("routines/routine-log.csv")])

    def test_a_new_brain_has_the_tables_empty(self):
        from start import blank
        files = blank("Acme", "Things", [{"id": "ana", "name": "Ana", "email": "", "role": ""}], "2027-01-20")
        for path in ("crm/do-not-contact.csv", "routines/routine-log.csv", "money/expenses.csv", "money/subscriptions.csv"):
            self.assertEqual(1, files[path].count("\n"), path)
        for path in ("playbooks/qualification.md", "playbooks/pricing.md", "context/accounts.md"):
            self.assertIn("updated: 2027-01-20", files[path])


class Files(unittest.TestCase):
    """The agents, the skills and the routines of this repository, as they are."""

    def test_agents_are_complete(self):
        folder = os.path.join(ROOT, ".claude/agents")
        names = sorted(n[:-3] for n in os.listdir(folder))
        self.assertGreaterEqual(len(names), 11)
        for name in names:
            with open(os.path.join(folder, name + ".md"), encoding="utf-8") as f:
                meta, body = front_matter(f.read())
            self.assertEqual(name, meta["name"])
            self.assertIn("Use it", meta["description"])
            self.assertTrue(meta.get("tools") or meta.get("disallowedTools"), name)
            for part in ("## You receive", "## You hand back", "## You must not", "## How you are checked"):
                self.assertIn(part, body, name)
        with open(os.path.join(folder, "inbox-reader.md"), encoding="utf-8") as f:
            tools = front_matter(f.read())[0]["tools"].split(", ")  # it reads strangers, so it cannot act
        self.assertEqual(["Glob", "Grep", "Read"], sorted(t for t in tools if not t.startswith("mcp__")))
        for t in tools[3:]:
            self.assertRegex(t, r"__(outlook_email_)?(search|get)(_threads|_thread|_message)?$")

    def test_routines_are_complete(self):
        for path in ("routines/routines.json", "blank/routines/routines.json"):
            if not os.path.exists(os.path.join(ROOT, path)):
                continue
            with open(os.path.join(ROOT, path), encoding="utf-8") as f:
                for r in json.load(f):
                    for key in ("id", "name", "purpose", "when", "cron", "skill", "reads", "prompt", "writes", "stops_when", "never"):
                        self.assertTrue(r.get(key), "%s: %s" % (r["id"], key))
                    self.assertTrue(os.path.exists(os.path.join(ROOT, ".claude/skills", r["skill"], "SKILL.md")), r["id"])
                    self.assertIn("scripts/routines.py log %s " % r["id"], r["prompt"])
                    if r["id"] == "mail-to-crm":  # matching the addresses by eye notes the same mail twice
                        self.assertIn("python3 scripts/capture.py", r["prompt"])
                    routines.slots(r["cron"], datetime.datetime(2027, 3, 1), datetime.datetime(2027, 3, 2))

    def test_agents_named_in_skills_exist(self):
        for name in os.listdir(os.path.join(ROOT, ".claude/skills")):
            if not os.path.exists(os.path.join(ROOT, ".claude/skills", name, "SKILL.md")):
                continue
            with open(os.path.join(ROOT, ".claude/skills", name, "SKILL.md"), encoding="utf-8") as f:
                for agent in re.findall(r"agents? `([\w-]+)`", f.read()):
                    self.assertTrue(os.path.exists(os.path.join(ROOT, ".claude/agents", agent + ".md")), "%s names %s" % (name, agent))


if __name__ == "__main__":
    unittest.main()
