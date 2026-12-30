"""How something is done changes in one session, and the next day it is done that way in another one. Two real clones, one remote."""
import csv
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_brain import ENV, agrees, engine, run  # noqa: E402

HEAD = "---\ntitle: %s\nupdated: 2027-01-05\nsource: test\nstatus: live\n---\n\n"
PRICES = HEAD % "Prices" + ("# Prices\n\n- A quote is valid for 30 days.\n- An invoice is due in 30 days.\n\n| Quote | 30 days |\n")
WORK = HEAD % "How we work" + "# How we work\n\n## Who decides what\n\n| What | Who | Limit |\n|---|---|---|\n| Prices and discounts | ana | 10% |\n| Spending above 500 | ana and ben together | |\n"
TASKS = [{"id": "quotes", "name": "Quotes", "purpose": "See them", "owner": "ana", "when": "Mondays", "cron": "0 8 * * 1", "timezone": "Europe/Madrid", "skill": "pipeline",
          "reads": ["crm/"], "prompt": "Look for each quote that has been out for thirty days. Say \"it has run out\".", "writes": ["STATE.md"], "stops_when": "Never", "never": "Send"}]
LAST = "from now on quotes last 15 days, not 30"


class Ways(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        remote = os.path.join(self.tmp, "remote.git")
        run(self.tmp, "git", "init", "-q", "--bare", "-b", "main", remote)
        self.ana, self.ben = os.path.join(self.tmp, "ana"), os.path.join(self.tmp, "ben")
        engine(self.ana)
        c = json.loads(self.read(self.ana, "brain.json"))
        c["people"][0]["team"], c["people"][1]["team"] = "sales", "operations"
        self.write(self.ana, "brain.json", json.dumps(c))
        self.write(self.ana, "playbooks/pricing.md", PRICES)
        self.write(self.ana, "context/how-we-work.md", WORK)
        self.write(self.ana, "decisions.md", HEAD % "Decisions" + "# Decisions\n\n## 2027-01-02. A quote is valid for 30 days\n\n**Who:** ana.\nIt was the usual thing.\n")
        self.write(self.ana, "routines/routines.json", json.dumps(TASKS, indent=2) + "\n")
        self.write(self.ana, "routines/routine-log.csv", "run_id,date,time,routine,result,left,notes\n")
        self.write(self.ana, "meetings/2027-01-03-northwind.md", HEAD % "Northwind" + "We told Marta that the quote is valid for 30 days.\n")
        self.write(self.ana, ".claude/skills/quote/extra.md", HEAD % "Extra" + "Say that the quote holds for thirty days.\n")
        with open(os.path.join(self.ana, "crm/interactions.csv"), "a") as f:
            f.write('I0003,2027-01-13,C0001,P0001,email,out,"The quote, valid for 30 days",ana\nI0004,2027-01-19,C0002,P0002,email,draft,"DRAFT, not sent: ""Le devis est valable 30 jours.""",ben\n')
        with open(os.path.join(self.ana, "crm/follow-ups.csv"), "a") as f:
            f.write("F0006,2027-01-25,ben,C0002,Send the quote for 30 days,deal,open,\nF0007,2027-01-05,ben,C0002,Send the old quote for 30 days,deal,done,\n")
        rules = json.loads(self.read(self.ana, "playbooks/guard.json"))
        rules.append({"id": "days", "level": "block", "pattern": "quote.{0,30}(?!30 days)\\d+ days", "why": "A quote is valid for 30 days."})
        self.write(self.ana, "playbooks/guard.json", "[\n" + ",\n".join(json.dumps(r) for r in rules) + "\n]\n")
        run(self.ana, "git", "init", "-q", "-b", "main")
        self.who(self.ana, "ana")
        run(self.ana, "git", "remote", "add", "origin", remote)
        run(self.ana, "bash", "scripts/save.sh", "start")
        run(self.tmp, "git", "clone", "-q", remote, self.ben)
        self.who(self.ben, "ben")
        run(self.ben, "git", "config", "merge.csvrows.driver", "python3 scripts/merge_csv.py %O %A %B %P")

    def settle(self, way, *how):
        """Ana is asked, she types it, and it is run again."""
        agrees(self.ana, self.ways(self.ana, "settle", way, "--by", "ana", *how))
        return self.ways(self.ana, "settle", way, "--by", "ana", *how)

    def who(self, clone, name):
        run(clone, "git", "config", "user.name", name.capitalize())
        run(clone, "git", "config", "user.email", name + "@example.com")

    def read(self, clone, path):
        with open(os.path.join(clone, path), encoding="utf-8") as f:
            return f.read()

    def write(self, clone, path, text):
        os.makedirs(os.path.dirname(os.path.join(clone, path)), exist_ok=True)
        with open(os.path.join(clone, path), "w", encoding="utf-8") as f:
            f.write(text)

    def ways(self, clone, *args, code=0):
        return run(clone, "python3", "scripts/ways.py", *args, code=code)

    def says(self, clone, message, session="s", day=None):
        env = {**ENV, **({"BRAIN_TODAY": day} if day else {})}
        return subprocess.run(["python3", ".claude/hooks/context.py"], cwd=clone, env=env, input=json.dumps({"prompt": message, "session_id": session}), capture_output=True, text=True).stdout

    def does(self, clone, tool, given, session="s"):
        out = run(clone, "python3", ".claude/hooks/ways_for.py", stdin=json.dumps({"tool_name": tool, "tool_input": given, "session_id": session}))
        return json.loads(out)["hookSpecificOutput"]["additionalContext"] if out.strip() else ""

    def row(self, clone, ref, path="playbooks/ways.csv"):
        code = "import sys, json; sys.path.insert(0, 'scripts'); import common; print(json.dumps(next((r for r in common.records(%r) if next(iter(r.values())) == %r), None)))" % (path, ref)
        return json.loads(run(clone, "python3", "-c", code))

    def fifteen(self, clone, by="ana"):
        return self.ways(clone, "add", "--by", by, "--rule", "A quote is valid for 15 days", "--words", LAST, "--why", "They used the month to play for time",
                         "--when", "quote; offer; devis", "--page", "playbooks/pricing.md", "--old", "30 days", "--replaces", "A quote is valid for 30 days")

    def test_what_somebody_outside_wrote_is_listed_and_never_changed(self):
        theirs = {"notes/2027-01-05-terms.md": HEAD.replace("---\n\n", "outside: yes\n---\n\n", 1) % "Terms" + "Every quote is valid for 30 days, and nothing else.\n",
                  "archive/2027-01-06-transcript-northwind.md": HEAD.replace("live", "archived") % "Call" + "Marta: your quote said 30 days.\n",
                  "playbooks/fair.md": HEAD.replace("source: test", "source: web page of the fair") % "Fair" + "A quote of the fair is valid for 30 days.\n"}
        for path, text in theirs.items():
            self.write(self.ana, path, text)
        self.write(self.ana, "archive/2027-01-07-old-prices.md", HEAD.replace("live", "archived") % "Old" + "A quote is valid for 30 days.\n")
        self.fifteen(self.ana)
        out = self.ways(self.ana, "change", "W0001", "--to", "15 days", "--also", *["%s:%d" % (p, t.count("\n")) for p, t in theirs.items()])
        self.assertIn("FROM OUTSIDE, not changed", out)
        done, listed = out.split("FROM OUTSIDE, not changed")
        for path, text in theirs.items():
            self.assertNotIn(path, done)
            self.assertIn(path, listed)
            self.assertEqual(text, self.read(self.ana, path))
        self.assertIn("\u00abMarta: your quote said 30 days.\u00bb", listed)
        self.assertNotIn("old-prices", out)  # ours, and true then
        self.assertIn("6 places changed", out)
        said = self.ways(self.ana, "check", code=1)
        self.assertIn("playbooks/fair.md", said)  # it is read as ours, so somebody has to look
        self.assertNotIn("archive/", said)

    def test_one_sentence_changes_every_place_and_reaches_the_other_person(self):
        run(self.ben, "python3", ".claude/hooks/session_start.py", stdin="{}")  # Ben has seen what there was
        self.assertIn("THIS MAY BE A WAY OF DOING THINGS", self.says(self.ana, LAST))
        out = self.fifteen(self.ana)
        self.assertIn("W0001 holds from now on, for everybody", out)
        for place in ("playbooks/pricing.md:10", "playbooks/pricing.md:13", ".claude/skills/quote/extra.md:8", "routines/routines.json:quotes", "I0004", "F0006", "playbooks/guard.json"):
            self.assertIn(place, out)
        self.assertNotIn("F0007", out)  # it is done
        self.assertIn("ALREADY SENT", out)
        self.assertIn("I0003", out.split("ALREADY SENT")[1])
        out = self.ways(self.ana, "change", "W0001", "--to", "15 days")
        self.assertIn("6 places changed", out)
        prices = self.read(self.ana, "playbooks/pricing.md")
        self.assertIn("- A quote is valid for 15 days. (W0001)", prices)
        self.assertIn("| Quote | 15 days |", prices)
        self.assertIn("An invoice is due in 30 days.", prices)  # the same words, about something else
        self.assertIn("updated: 2027-01-20", prices)
        self.assertIn("holds for fifteen days", self.read(self.ana, ".claude/skills/quote/extra.md"))
        self.assertIn("valable 15 jours", self.row(self.ana, "I0004", "crm/interactions.csv")["summary"])
        self.assertIn("for 30 days", self.row(self.ana, "I0003", "crm/interactions.csv")["summary"])
        self.assertEqual(json.loads(self.read(self.ana, "routines/routines.json"))[0]["prompt"], TASKS[0]["prompt"].replace("thirty", "fifteen"))
        self.assertIn("valid for 30 days", self.read(self.ana, "meetings/2027-01-03-northwind.md"))  # what was said, was said
        said = self.read(self.ana, "decisions.md")
        self.assertIn("## 2027-01-20. A quote is valid for 15 days\n\n**Who:** ana. **Replaces:** A quote is valid for 30 days.", said)
        self.assertIn(LAST, said)
        self.assertIn("I0003", said)
        self.assertIn('## 2027-01-02. A quote is valid for 30 days\n\n**Replaced on 2027-01-20** by "A quote is valid for 15 days".', said)
        # The check is left for a hand, and nobody can forget it
        self.assertIn("guard.json", self.ways(self.ana, "check", code=1))
        self.write(self.ana, "playbooks/guard.json", self.read(self.ana, "playbooks/guard.json").replace("30 days", "15 days"))
        self.ways(self.ana, "note", "W0001", "playbooks/guard.json")
        self.assertIn("Every way is written once", self.ways(self.ana, "check"))
        self.assertIn("Saved to main", run(self.ana, "bash", "scripts/save.sh", "quotes last 15 days"))

        # The next day, in Ben's session
        env = {**ENV, "BRAIN_TODAY": "2027-01-21"}
        start = subprocess.run(["python3", ".claude/hooks/session_start.py"], cwd=self.ben, env=env, input="{}", capture_output=True, text=True).stdout
        self.assertIn("HOW WE WORK HAS CHANGED\n- Ana: A quote is valid for 15 days", start)
        out = self.says(self.ben, "Prepare the quote for Kestrel", day="2027-01-21")
        self.assertIn("NEW FOR THEM. Ana changed this yesterday: A quote is valid for 15 days. Before: A quote is valid for 30 days. Why: They used the month to play for time.", out)
        self.assertNotIn("HOW THIS IS DONE HERE", self.says(self.ben, "And the quote for Northwind too", day="2027-01-21"))  # said once, and not all day
        out = self.does(self.ben, "Skill", {"skill": "quote"}, "another session")
        self.assertIn("- A quote is valid for 15 days", out)
        self.assertNotIn("NEW FOR THEM", out)  # he knows by now
        # That it has reached him is saved with his next change
        run(self.ben, "python3", "scripts/crm.py", "log", "--company", "C0002", "--channel", "call", "--direction", "in", "--by", "ben", "Wants the quote")
        run(self.ben, "bash", "scripts/save.sh", "Kestrel")
        self.assertIn("W0001@ben,W0001,ben,2027-01-21,2027-01-21", self.read(self.ben, "playbooks/ways-seen.csv"))
        out = self.ways(self.ben, "why", "quote")
        self.assertIn('Ana said: "%s"' % LAST, out)
        self.assertIn("Why: They used the month to play for time", out)

    def test_it_comes_out_when_somebody_does_that_and_not_before(self):
        self.ways(self.ana, "add", "--by", "ben", "--rule", "Ask Ben before you promise a date", "--words", "before promising a date always ask me", "--when", "promise date; delivery")
        self.assertNotIn("HOW THIS", self.says(self.ana, "What is the date of the fair?"))
        self.assertNotIn("HOW THIS", self.says(self.ana, "Who won the last deal?"))
        self.assertIn("Ask Ben before you promise a date", self.says(self.ana, "Can we promise Marta Lind a date in March?"))
        self.assertEqual("", self.does(self.ana, "Bash", {"command": "ls crm"}))
        self.assertEqual("", self.does(self.ana, "Bash", {"command": "python3 scripts/crm.py log --company C0001 'they asked about delivery'"}))

    def test_levels(self):
        self.ways(self.ana, "add", "--by", "ana", "--rule", "Always by phone", "--words", "with this one, always by phone", "--when", "", "--for", "C0002")
        self.ways(self.ana, "add", "--by", "ana", "--rule", "Ring in the morning", "--words", "we ring in the morning", "--when", "ring; call", "--for", "sales")
        self.ways(self.ana, "add", "--by", "ana", "--rule", "Amounts for the whole year", "--words", "give me the whole year", "--when", "amount", "--for", "ana")
        run(self.ana, "bash", "scripts/save.sh", "ways")
        run(self.ben, "git", "pull", "-q")
        self.assertIn("Ana asked for this today, for Kestrel Grill: Always by phone", self.says(self.ben, "Answer Kestrel"))
        self.assertNotIn("Always by phone", self.says(self.ben, "Answer Northwind"))
        # The person did not name them, and the agent is about to write to them
        self.assertIn("Always by phone", self.does(self.ben, "Bash", {"command": "python3 scripts/crm.py draft --person P0002 --channel email --by ben"}, "b"))
        self.assertIn("Always by phone", self.does(self.ben, "mcp__Mail__create_draft", {"to": "x@example.com", "body": "Dear Tomás Peña"}, "c"))
        self.assertIn("Ring in the morning", self.says(self.ana, "Ring them now, what amount do I say?"))
        self.assertIn("Amounts for the whole year", self.says(self.ana, "Which amount?", "d"))
        self.assertNotIn("HOW THIS", self.says(self.ben, "Ring them now, what amount do I say?", "e"))
        self.assertIn("NOTHING WRITTEN", self.ways(self.ana, "add", "--by", "ana", "--rule", "x", "--words", "x", "--when", "x", "--for", "marketing", code=1))
        self.assertNotIn("Always by phone", self.read(self.ana, "decisions.md") if os.path.exists(os.path.join(self.ana, "decisions.md")) else "")

    def test_who_decides_has_the_last_word(self):
        out = self.fifteen(self.ben, "ben")
        self.assertIn("W0001 WAITS FOR ANA, who decides prices and discounts", out)
        self.assertNotIn("15 days", self.read(self.ben, "playbooks/pricing.md"))
        self.assertIn("NOTHING WRITTEN", self.ways(self.ben, "change", "W0001", "--to", "15 days", code=1))
        self.assertIn("NOTHING WRITTEN. Ben does not decide this", self.ways(self.ben, "settle", "W0001", "--by", "ben", "--yes", code=1))
        run(self.ben, "bash", "scripts/save.sh", "Ben proposes 15 days")
        start = run(self.ana, "python3", ".claude/hooks/session_start.py", stdin="{}")
        self.assertIn('LEFT FOR ANA BY THE OTHERS. Say it first\n- Ben asks: Ben wants this from now on: "A quote is valid for 15 days"', start)
        self.assertEqual(start.count("(W0001)"), 1)  # what the others did does not say it again
        out = self.says(self.ana, "Prepare the quote for Kestrel")
        self.assertIn('NOT SETTLED (W0001). Ben said "A quote is valid for 15 days" and Ana has not answered. Until then: A quote is valid for 30 days', out)
        out = self.settle("W0001", "--yes")
        self.assertIn("W0001 holds from now on", out)
        self.assertEqual(self.row(self.ana, "W0001")["decided_by"], "ana")
        self.assertIn("**Who:** ben, ana.", self.read(self.ana, "decisions.md"))
        self.assertEqual([r for r in self.read(self.ana, "crm/follow-ups.csv").splitlines() if "(W0001)" in r and ",open," in r], [])
        self.ways(self.ana, "change", "W0001", "--to", "15 days")
        run(self.ana, "bash", "scripts/save.sh", "yes to 15 days")
        self.assertIn('FOR YOU\n- Ana said yes to "A quote is valid for 15 days"', run(self.ben, "python3", ".claude/hooks/session_start.py", stdin="{}"))

    def test_two_people_say_opposite_things(self):
        self.ways(self.ana, "add", "--by", "ana", "--rule", "Ring first and write after", "--words", "ring first", "--when", "first contact")
        out = self.ways(self.ana, "add", "--by", "ben", "--rule", "Write first and ring after", "--words", "no, write first", "--when", "first contact", "--replaces", "W0001")
        self.assertIn("W0002 WAITS FOR ANA, who said the opposite", out)
        self.assertEqual(self.row(self.ana, "W0001")["status"], "live")
        out = self.settle("W0002", "--no", "--why", "nobody answers an email from a stranger")
        self.assertIn("does not go on", out)
        self.assertIn("nobody answers", self.row(self.ana, "W0002")["why"])
        # And when it takes two, one yes is not enough
        self.assertIn("W0003 WAITS FOR BEN", self.ways(self.ana, "add", "--by", "ana", "--rule", "Up to 900 alone", "--words", "up to 900", "--when", "spending"))
        # Two that nobody compared come out in the check
        for n in ("two", "three"):
            self.ways(self.ana, "add", "--by", "ana", "--rule", "Visits take %d hours" % len(n), "--words", n, "--when", "visit")
        self.assertIn("may not fit together", self.ways(self.ana, "check", code=1))

    def test_both_change_something_at_the_same_time(self):
        self.ways(self.ana, "add", "--by", "ana", "--rule", "Ring the restaurants after eleven", "--words", "never before eleven", "--when", "restaurant", "--page", "context/how-we-work.md")
        run(self.ana, "bash", "scripts/save.sh", "eleven")
        self.ways(self.ben, "add", "--by", "ben", "--rule", "Show the machine first", "--words", "demos in another order", "--when", "demo")
        self.says(self.ben, "The demo of tomorrow")
        self.assertIn("Saved to main", run(self.ben, "bash", "scripts/save.sh", "demo"))
        self.assertEqual(self.row(self.ben, "W0001")["rule"], "Ring the restaurants after eleven")
        self.assertEqual(self.row(self.ben, "W0002")["rule"], "Show the machine first")
        self.assertIn("W0002@ben,W0002,ben", self.read(self.ben, "playbooks/ways-seen.csv"))
        said = self.read(self.ben, "decisions.md")
        self.assertIn("Show the machine first", said)
        self.assertIn("Ring the restaurants after eleven", said)
        self.assertNotIn("<<<<", said)
        run(self.ben, "python3", "scripts/ways.py", "keep")
        self.assertNotRegex(self.read(self.ben, "decisions.md"), r"[^\n]\n## ")
        # A restaurant that nobody called a restaurant
        self.assertIn("Ring the restaurants after eleven", self.says(self.ben, "Call Northwind", "new"))

    def test_the_old_way_comes_back_and_somebody_notices(self):
        self.fifteen(self.ana)
        self.ways(self.ana, "change", "W0001", "--to", "15 days")
        self.write(self.ana, "playbooks/guard.json", self.read(self.ana, "playbooks/guard.json").replace("30 days", "15 days"))
        self.write(self.ana, "playbooks/onboarding.md", HEAD % "Onboarding" + "The quote was good for four weeks.\nThe offer holds for 30 days.\n")
        out = run(self.ana, "python3", "scripts/validate.py")
        self.assertIn('LOOK AT THIS: W0001 says "A quote is valid for 15 days", and playbooks/onboarding.md:9 still has "30 days"', out)
        self.assertIn("OK", out)
        env = {**ENV, "BRAIN_TODAY": "2027-08-20"}
        out = subprocess.run(["python3", "scripts/ways.py", "check"], cwd=self.ana, env=env, capture_output=True, text=True).stdout
        self.assertIn("W0001 has not been needed since 2027-01-20", out)

    def test_what_is_wrong_in_the_table(self):
        self.write(self.ana, "playbooks/ways.csv", "way_id,date,by,rule,words,why,when,for,page,replaces,old,changed,status,decided_by\nW0001,2027-01-20,zoe,,x,,,mars,no.md,W0009,,,live,\n")
        out = run(self.ana, "python3", "scripts/validate.py", code=1)
        for text in ("'zoe', who is not in brain.json", "has no rule", "'mars'", "does not say when", "no.md, which does not exist", "points to W0009"):
            self.assertIn(text, out)

    def test_catching_up(self):
        run(self.ben, "python3", ".claude/hooks/session_start.py", stdin="{}")
        self.assertIn("Nothing new for Ben", run(self.ben, "python3", "scripts/catch_up.py", "ben"))
        run(self.ana, "python3", "scripts/crm.py", "log", "--company", "C0002", "--person", "P0002", "--channel", "call", "--direction", "in", "--by", "ana", "He wants six")
        run(self.ana, "python3", "scripts/crm.py", "move", "D0001", "quote", "--value", "4200", "--date", "2027-01-28", "--decides", "Marta")
        with open(os.path.join(self.ana, "crm/follow-ups.csv"), "a") as f:
            f.write("F0010,2027-01-22,ben,C0002,Tell Tomás if six fit in the van,call,open,from ana\nF0011,2027-01-25,ana,C0002,Send Tomás the drawing,email,open,\n")
        self.ways(self.ana, "add", "--by", "ana", "--rule", "Ring the restaurants after eleven", "--words", "never before eleven", "--when", "restaurant")
        run(self.ana, "bash", "scripts/save.sh", "Kestrel wants six")
        run(self.ben, "git", "pull", "-q")
        out = run(self.ben, "python3", "scripts/catch_up.py", "ben")
        titles = [l for l in out.splitlines()[1:] if not l.startswith("-")]
        self.assertEqual(titles, ["FOR YOU", "HOW WE WORK HAS CHANGED", "MONEY", "PROMISED, WITH A DAY", "WHAT WAS SAID WITH CUSTOMERS"])
        self.assertIn("- Ana, for 2027-01-22: Kestrel Grill. Tell Tomás if six fit in the van (F0010)", out)
        self.assertIn("goes from nothing to 4,200, now in Quote", out)
        self.assertIn("Nothing new for Ana", run(self.ana, "python3", "scripts/catch_up.py", "ana"))  # it is all hers
        out = run(self.ben, "python3", "scripts/catch_up.py", "ben", "--about", "Northwind")
        self.assertNotIn("Kestrel", out)
        out = run(self.ben, "python3", "scripts/catch_up.py", "--of", "ana", "--about", "Kestrel")
        self.assertIn("ANA, with Kestrel Grill", out)
        self.assertIn("He wants six", out)
        self.assertIn("F0011", out)
        self.assertIn("HOW WE WORK HAS CHANGED", run(self.ben, "python3", ".claude/hooks/session_start.py", stdin="{}"))
        self.assertNotIn("HOW WE WORK HAS CHANGED", run(self.ben, "python3", ".claude/hooks/session_start.py", stdin="{}"))  # once

    def test_each_box_is_of_who_changed_it(self):
        crm = lambda who, *a: run(who, "python3", "scripts/crm.py", *a)
        crm(self.ana, "move", "D0001", "quote", "--value", "4200", "--date", "2027-01-28", "--decides", "Marta")
        run(self.ana, "bash", "scripts/save.sh", "The quote")
        run(self.ben, "git", "pull", "-q", "origin", "main")
        crm(self.ben, "step", "C0001", "They have the box", "--by", "ben", "--channel", "call", "--move", "them")
        run(self.ben, "bash", "scripts/save.sh", "They have it")
        run(self.ana, "git", "pull", "-q", "origin", "main")
        day = ("--since", "2020-01-01")
        self.assertNotIn("4,200", run(self.ana, "python3", "scripts/catch_up.py", "ana", *day))  # she did that
        out = run(self.ben, "python3", "scripts/catch_up.py", "ben", *day)
        self.assertIn("Ana: Northwind", out)
        self.assertNotIn("Ben: Northwind", out)

    def test_two_that_took_the_same_number_are_not_mixed(self):
        crm = lambda who, *a: run(who, "python3", "scripts/crm.py", *a)
        for who, name in ((self.ana, "Casa Azul"), (self.ben, "Villa Verde")):
            path = os.path.join(who, "crm/companies.csv")
            with open(path, encoding="utf-8") as f:
                columns = f.readline().strip().split(",")
            row = {"company_id": "C0090", "name": name, "type": "restaurant", "country": "ES", "fit": "B", "source": "test"}
            with open(path, "a", encoding="utf-8") as f:
                f.write(",".join(row.get(c, "") for c in columns) + "\n")
        run(self.ben, "bash", "scripts/save.sh", "Villa Verde is new")
        run(self.ana, "bash", "scripts/save.sh", "Casa Azul is new")
        run(self.ben, "git", "pull", "-q", "origin", "main")
        with open(os.path.join(self.ben, "crm/companies.csv"), encoding="utf-8") as f:
            ids = {r["name"]: r["company_id"] for r in csv.DictReader(f)}
        self.assertNotEqual(ids["Casa Azul"], ids["Villa Verde"])
        ask = lambda words: run(self.ben, "python3", ".claude/hooks/context.py", stdin=json.dumps({"prompt": words, "session_id": "x"}))
        self.assertNotIn("Ana is on Villa Verde", ask("What about Villa Verde?"))
        self.assertIn("Ana is on Casa Azul", ask("What about Casa Azul?"))

    def test_what_sounds_like_a_way(self):
        code = "import sys; sys.path.insert(0, 'scripts'); import ways; print(bool(ways.sounds(sys.stdin.read())))"
        yes = ("From now on quotes last 15 days, not 30", "before promising a date always ask Tom", "Never call the hotels before eleven", "we do demos in another order now", "ok, and with this one always by phone",
               "A partir de ahora los presupuestos duran 15 días", "Quotes are fine. Always put the date first", "Before you send a price, check with Ana")
        no = ("Marta never answered", "She has always been late", "What do we do from now on?", "Send Marta the quote", "He says he always pays", "Eight a week now, not six", "I will never forget that visit", "Remind me to call her before eleven")
        for text in yes:
            self.assertEqual("True\n", run(self.ana, "python3", "-c", code, stdin=text), text)
        for text in no:
            self.assertEqual("False\n", run(self.ana, "python3", "-c", code, stdin=text), text)

    def test_the_session_does_not_end_without_writing_it(self):
        path = os.path.join(self.tmp, "t.jsonl")
        with open(path, "w") as f:
            f.write(json.dumps({"type": "user", "timestamp": "2027-01-01T00:00:00Z", "message": {"content": LAST}}) + "\n")
        out = run(self.ana, "python3", ".claude/hooks/stop.py", stdin=json.dumps({"transcript_path": path}))
        self.assertIn("use the skill correct", out)

    def test_it_is_fast_and_never_in_the_way(self):
        self.fifteen(self.ana)
        code = ("import sys, time, json; sys.path.insert(0, 'scripts'); import ways; from common import named; best = 9\n"
                "for i in range(5):\n  t = time.process_time(); ways.for_message('Prepare the quote for Kestrel', *named('Kestrel')[:2], session=str(i)); best = min(best, time.process_time() - t)\nprint(best)")
        self.assertLess(float(run(self.ana, "python3", "-c", code)), 0.05)  # its own work, and not how busy the computer is
        for bad in ("", "{", "[]", '{"tool_name": null}', '{"tool_name": "Skill", "tool_input": {"skill": "../../x"}}'):
            run(self.ana, "python3", ".claude/hooks/ways_for.py", stdin=bad)

    def test_what_a_hook_says_has_room_for_every_part(self):
        # Each part is promised its share. Together they have to fit, or the last ones are lost without a word.
        for name in ("context", "session_start"):
            shares = [int(n) for n in re.findall(r", (\d+)\),$", self.read(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".claude/hooks/%s.py" % name), re.M)]
            self.assertGreater(len(shares), 5)
            self.assertLessEqual(sum(shares) + 2 * len(shares) + 200, 9500, name)


if __name__ == "__main__":
    unittest.main()
