"""Several people at once, the CRM that moves by itself, and the door of the mailbox. Two clones of one repository, the real hooks and
the real scripts. The mail tools and GitHub are made up here: a call is only the text that Claude Code would give to the hook."""
import json
import os
import re
import stat
import subprocess
import sys
import time
import unittest

import test_brain
from test_brain import ENV, ROOT, agrees, bash, run

MAIL = "mcp__claude_ai_Gmail__send_message"


class Team(unittest.TestCase):
    setUp = test_brain.Brain.setUp
    for name in ("sign", "text", "add", "edit", "save", "crm"):
        locals()[name] = getattr(test_brain.Brain, name)
    del name

    def hook(self, name, who, **data):
        return run(who, sys.executable, ".claude/hooks/%s.py" % name, stdin=json.dumps(data))

    def opens(self, who, session="s1"):
        return self.hook("session_start", who, session_id=session, hook_event_name="SessionStart")

    def says(self, who, prompt, session="s1"):
        return self.hook("context", who, session_id=session, prompt=prompt)

    def script(self, who, *args, stdin="", code=0):
        return run(who, sys.executable, *args, stdin=stdin, code=code)

    def look(self, who):
        """What happens behind every 45 seconds and with each message."""
        self.script(who, "-c", "import sys; sys.path.insert(0, 'scripts'); import others; assert others.look()")

    def waits_for(self, what, seconds=20):
        end = time.time() + seconds
        while time.time() < end:
            if what():
                return
            time.sleep(0.05)
        self.fail("it did not happen in %d seconds" % seconds)


class Conversation(Team):
    """Ana and Ben talk with the same customer the same morning."""

    def ana_calls(self):
        self.says(self.ana, "I have just called Tomás Peña. He takes the pilot if it is ready in March")
        self.script(self.ana, "scripts/crm.py", "step", "Tomás Peña", "He takes the pilot if it is ready in March", "--by", "ana", "--channel", "call", "--next",
                    "Send the plan for March", "--on", "2027-01-22", "--owner", "ben")
        run(self.ana, "bash", "scripts/save.sh", "Tomás takes the pilot if it is ready in March")

    def test_both_know_it_in_their_next_message(self):
        self.opens(self.ana)
        self.opens(self.ben)
        self.assertNotIn("NEW", self.says(self.ben, "I am going to write to Kestrel about the pilot"))
        self.ana_calls()
        self.look(self.ben)
        # Ben names nobody now, and the session is still about Kestrel.
        said = self.says(self.ben, "shall we offer them April?")
        self.assertTrue(said.startswith("NEW, AND ABOUT WHAT YOU ARE ON. Start your answer with it, by name. It is in the files now"), said)
        self.assertIn("- Ana, ON THE SAME CUSTOMER AS YOU, just now: Tomás takes the pilot if it is ready in March", said)
        self.assertIn('Kestrel Grill. I0003, call of 2027-01-20, they said: «He takes the pilot if it is ready in March»', said)
        self.assertIn('Kestrel Grill. F0006, new, for Ben on 2027-01-22: "Send the plan for March"', said)
        self.assertIn("He takes the pilot", self.text(self.ben, "crm/interactions.csv"))
        self.assertNotIn("SAVE", self.says(self.ben, "thanks").upper().replace("SAVED LATER", ""))
        # And now Ben writes, and Ana is told by name.
        self.script(self.ben, "scripts/crm.py", "step", "Kestrel Grill", "April would do too", "--by", "ben", "--channel", "email", "--done", "F0006")
        run(self.ben, "bash", "scripts/save.sh", "Tomás can wait until April")
        self.look(self.ana)
        said = self.says(self.ana, "write the plan for March")
        self.assertIn("- Ben, ON THE SAME CUSTOMER AS YOU, just now: Tomás can wait until April", said)
        self.assertIn("Kestrel Grill. F0006 Send the plan for March: status open -> done", said)

    def test_who_comes_to_a_customer_later_hears_that_somebody_was_there(self):
        self.opens(self.ben)
        self.ana_calls()
        self.look(self.ben)
        said = self.says(self.ben, "good morning")
        self.assertIn("ALSO SAVED BY THE OTHERS, about something else: Ana, just now: Tomás takes the pilot", said)
        self.assertEqual(1, len([l for l in said.splitlines() if "Ana" in l]))  # one line, because he is not on it
        said = self.says(self.ben, "write to Kestrel")
        self.assertIn("THE SAME CUSTOMER IN THE SAME HOUR", said)
        self.assertIn("- Ana is on Kestrel Grill too: Tomás takes the pilot if it is ready in March, just now", said)
        self.assertNotIn("THE SAME HOUR", self.says(self.ben, "write to Kestrel in French"))

    def test_a_document_about_it_comes_with_what_it_says(self):
        self.opens(self.ben)
        self.says(self.ben, "what do we know of Kestrel Grill?")
        self.add(self.ana, "notes/2027-01-20-pipes.md", "---\ntitle: Pipes\nupdated: 2027-01-20\nsource: test\nstatus: live\n---\n\nKestrel Grill needs the 40 mm ones.")
        self.save(self.ana)
        self.look(self.ben)
        self.assertIn('notes/2027-01-20-pipes.md now says: "Kestrel Grill needs the 40 mm ones."', self.says(self.ben, "and the size?"))

    def test_it_never_goes_over_something_half_written(self):
        self.opens(self.ben)
        self.edit(self.ben, "crm/interactions.csv", "Asked about the export", "Asked about the price")
        self.ana_calls()
        self.look(self.ben)
        before = self.text(self.ben, "crm/interactions.csv")
        said = self.says(self.ben, "what about Kestrel?")
        self.assertIn("It is not in the files yet, because there are changes here that are not saved yet. It comes in with the next save", said)
        self.assertIn('they said: «He takes the pilot if it is ready in March»', said)  # and what it says is told anyway
        self.assertIn("You have crm/interactions.csv half written here too", said)
        self.assertEqual(before, self.text(self.ben, "crm/interactions.csv"))
        self.save(self.ben)
        t = self.text(self.ben, "crm/interactions.csv")
        self.assertIn("Asked about the price", t)
        self.assertIn("He takes the pilot", t)
        self.assertNotIn("NEW, AND", self.says(self.ben, "hello"))

    def test_what_nobody_saves_is_saved_at_the_end_of_the_turn(self):
        self.opens(self.ben)
        self.script(self.ana, "scripts/crm.py", "log", "--person", "P0002", "--channel", "call", "--direction", "in", "--by", "ana", "He wants two more")
        self.assertIn("not saved", json.loads(self.hook("stop", self.ana))["reason"])  # first it is asked to do it well
        env = {**ENV, "BRAIN_WATCH": "on"}
        subprocess.run([sys.executable, ".claude/hooks/stop.py"], cwd=self.ana, env=env, input=json.dumps({"stop_hook_active": True}), text=True, check=True)
        self.waits_for(lambda: "Saved by itself" in run(self.ana, "git", "log", "-1", "--format=%s", "origin/main"))
        self.look(self.ben)
        self.assertIn("He wants two more", self.says(self.ben, "Kestrel"))

    def test_what_may_be_waiting_for_a_yes_is_not_saved_by_itself(self):
        self.add(self.ana, "playbooks/pricing.md", "Half price for everybody.")
        subprocess.run([sys.executable, ".claude/hooks/stop.py"], cwd=self.ana, env={**ENV, "BRAIN_WATCH": "on"}, input=json.dumps({"stop_hook_active": True}), text=True)
        time.sleep(0.3)
        self.assertIn("pricing.md", run(self.ana, "git", "status", "--porcelain"))

    def test_a_save_that_did_not_arrive_is_said_in_the_next_message(self):
        run(self.ana, "git", "remote", "set-url", "origin", os.path.join(self.tmp, "gone.git"))
        self.add(self.ana, "crm/interactions.csv", "I0003,2027-01-19,C0002,P0002,email,in,Says thanks,ana")
        self.assertIn("NOT PUSHED", self.save(self.ana, code=3))
        self.assertTrue(self.says(self.ana, "hello").startswith("NOT SAVED YET. 1 commits from before did not reach main, so nobody else can see them"))


class Others(Team):
    @unittest.skipIf(os.name == "nt", "it looks at a process as Unix does")
    def test_the_background_hook_brings_it_too_and_keeps_watching_until_the_end(self):
        self.opens(self.ben)
        self.script(self.ana, "scripts/crm.py", "task", "ben", "Look at the export", "--from", "ana")
        self.save(self.ana)
        env = {**ENV, "BRAIN_WATCH": "on"}
        out = subprocess.run([sys.executable, ".claude/hooks/others.py"], cwd=self.ben, env=env, capture_output=True, text=True,
                             input=json.dumps({"hook_event_name": "UserPromptSubmit", "session_id": "s1", "prompt": "hello"}))
        self.assertIn("Ana, just now", json.loads(out.stdout)["hookSpecificOutput"]["additionalContext"], out.stderr)
        watch = os.path.join(self.ben, ".git", "brain-watch.json")
        self.waits_for(lambda: os.path.exists(watch), 5)
        with open(watch) as f:
            pid = int(json.load(f)["who"].split("-")[0])
        os.kill(pid, 0)  # it is there
        subprocess.run([sys.executable, ".claude/hooks/others.py"], cwd=self.ben, env=env, input=json.dumps({"hook_event_name": "SessionEnd"}), text=True)
        with open(watch) as f:
            self.assertEqual({}, json.load(f))  # at its next look it sees that nobody is there, and ends
        os.kill(pid, 15)

    def test_no_message_waits_for_a_network_that_does_not_answer(self):
        self.opens(self.ben)
        run(self.ben, "git", "remote", "set-url", "origin", "https://10.255.255.1/nobody.git")
        start = time.monotonic()
        self.assertIn("C0001 Northwind", self.says(self.ben, "Northwind called"))
        self.assertLess(time.monotonic() - start, 3)

    def test_your_own_work_from_somewhere_else_is_news_and_from_here_is_not(self):
        self.opens(self.ben)
        self.add(self.ben, "crm/interactions.csv", "I0003,2027-01-19,C0002,P0002,email,in,Says thanks,ben")
        self.save(self.ben)
        self.assertNotIn("Says thanks\"", self.says(self.ben, "hello"))
        self.assertNotIn("SAVED BY THE OTHERS", self.says(self.ben, "hello"))
        run(self.ana, "git", "pull", "-q", "origin", "main")
        self.sign(self.ana, "ben")  # the app, or another computer
        self.add(self.ana, "crm/interactions.csv", "I0004,2027-01-19,C0001,P0001,email,in,Another one,ben")
        self.save(self.ana)
        self.look(self.ben)
        self.assertIn("You, somewhere else, just now", self.says(self.ben, "hello"))

    def test_the_same_row_and_the_same_id_from_two_people(self):
        for who, name, cell in ((self.ana, "ana", ("--value", "900")), (self.ben, "ben", ("--decides", "Marta Lind"))):
            self.opens(who)
            self.script(who, "scripts/crm.py", "step", "D0001", "Spoke to %s" % name, "--by", name, "--channel", "call", *cell, "--next", "Ring them, says " + name, "--on",
                        "2027-01-25", "--owner", "ben")
        self.save(self.ana)
        self.save(self.ben)
        self.look(self.ana)
        self.assertIn("Decision maker nothing -> Marta Lind".lower(), self.says(self.ana, "Northwind").lower())
        for who in (self.ana, self.ben):
            self.assertIn("D0001,C0001,Two units,lead,900,ana,us,Call Marta,2027-01-21,Marta Lind,", self.text(who, "crm/deals.csv"))
            for path, first, second in (("crm/interactions.csv", "I0003,", "I0004,"), ("crm/follow-ups.csv", "F0006,", "F0007,")):
                self.assertEqual(1, self.text(who, path).count("\n" + first))
                self.assertEqual(1, self.text(who, path).count("\n" + second))
        self.assertEqual("OK\n", self.script(self.ben, "scripts/validate.py"))

    def test_what_is_left_for_somebody_comes_out_first_when_they_open(self):
        said = self.script(self.ana, "scripts/crm.py", "task", "Ben", "Check the strap", "--from", "ana", "--on", "2027-02-15", "--company", "Northwind")
        self.assertIn('F0006 for Ben on 2027-02-15, Northwind: "Check the strap". Undo: python3 scripts/crm.py undo 1', said)
        self.save(self.ana)
        said = self.opens(self.ben, "new")
        self.assertIn("SESSION OF Ben (ben)", said)
        self.assertLess(said.index("LEFT FOR BEN BY THE OTHERS"), said.index("RADAR FOR 2027-01-20, ben"))
        self.assertIn("- Ana asks: Northwind. Check the strap (F0006, for 2027-02-15)", said)
        self.assertIn("- Ana: 1 late, 0 today, 2 in the next days", said)
        self.assertNotIn("Send the quote", said.split("THE OTHERS HAVE")[0])  # ana's
        self.assertNotIn("LEFT FOR", self.opens(self.ana, "new"))
        self.script(self.ben, "scripts/crm.py", "done", "F0006")
        self.assertNotIn("LEFT FOR", self.opens(self.ben, "new"))


class Cloud(Team):
    """A machine where git signs with an address of nobody, and the account of Claude is known."""

    def session(self, who, account, name="session_start", **data):
        env = {k: v for k, v in ENV.items()}
        env.update(CLAUDE_CODE_USER_EMAIL=account)
        return subprocess.run([sys.executable, ".claude/hooks/%s.py" % name], cwd=who, env=env, capture_output=True, text=True, check=True, input=json.dumps({"session_id": "c", **data})).stdout

    def machine(self, who):
        run(who, "git", "config", "user.name", "Claude")
        run(who, "git", "config", "user.email", "noreply@anthropic.com")

    def test_the_account_says_who_is_talking_and_signs(self):
        self.machine(self.ana)
        self.machine(self.ben)
        self.assertIn("SESSION OF Ana (ana)", self.session(self.ana, "Ana@Example.com"))
        self.assertIn("SESSION OF Ben (ben)", self.session(self.ben, "ben@example.com"))
        self.assertEqual("ana@example.com\n", run(self.ana, "git", "config", "user.email"))
        self.add(self.ana, "crm/interactions.csv", "I0003,2027-01-19,C0002,P0002,email,in,Says thanks,ana")
        self.save(self.ana)
        self.look(self.ben)
        said = self.session(self.ben, "ben@example.com", "context", prompt="Kestrel")
        self.assertIn("- Ana, ON THE SAME CUSTOMER AS YOU, just now", said)
        self.assertNotIn("somewhere else", said)

    def test_who_is_not_known_signs_for_nobody(self):
        self.machine(self.ana)
        self.session(self.ana, "ben@example.com")
        said = self.session(self.ana, "somebody@example.org")
        self.assertIn("SESSION OF: unknown, with the account somebody@example.org", said)
        self.assertEqual("", run(self.ana, "git", "config", "user.email", code=None))
        self.assertIn("Git does not know who you are", self.save(self.ana, code=1))

    def test_a_person_with_two_addresses_and_the_login_of_github(self):
        c = json.loads(self.text(self.ana, "brain.json"))
        c["people"][0].update(emails=["ana.home@example.net"], github="Ana-R")
        with open(os.path.join(self.ana, "brain.json"), "w") as f:
            json.dump(c, f)
        self.assertEqual("OK\n", self.script(self.ana, "scripts/validate.py"))
        self.assertIn("SESSION OF Ana (ana)", self.session(self.ana, "ana.home@example.net"))
        ask = "import sys; sys.path.insert(0, 'scripts'); import common; print([(common.person_with(a, n) or {}).get('id') for a, n in %r])"
        out = self.script(self.ana, "-c", ask % [("12+ana-r@users.noreply.github.com", ""), ("x@users.noreply.github.com", "Ben"), ("noreply@anthropic.com", "Claude")])
        self.assertEqual("['ana', 'ben', None]\n", out)

    def test_what_never_reached_main_is_said_at_the_start(self):
        run(self.ana, "git", "switch", "-qc", "claude/strap")
        self.add(self.ana, "crm/interactions.csv", "I0003,2027-01-19,C0002,P0002,email,in,Says thanks,ana")
        run(self.ana, "git", "commit", "-qam", "The strap of Kestrel")
        run(self.ana, "git", "push", "-q", "origin", "claude/strap")
        self.edit(self.ben, "crm/interactions.csv", "Price is fine", "Price is good")
        said = self.opens(self.ben, "new")
        self.assertIn("NOT IN MAIN YET", said)
        self.assertIn("Files with changes that nobody saved: crm/interactions.csv.", said)
        self.assertIn("The branch claude/strap, of Ana, just now: The strap of Kestrel.", said)


class Documents(Team):
    HEAD = "---\ntitle: Decisions\nupdated: 2027-01-10\nsource: the Monday meeting\nstatus: live\n---\n\n# Decisions\n\n## 2027-01-10. The old one\n\nWe sell by the metre.\n"

    def setUp(self):
        super().setUp()
        self.add(self.ana, "notes/decisions.md", self.HEAD)
        self.save(self.ana)
        run(self.ben, "git", "pull", "-q", "origin", "main")

    def both(self, *edits):
        for who, name, pairs in ((self.ana, "Ana", edits[0]), (self.ben, "Ben", edits[1])):
            for old, new in pairs:
                self.edit(who, "notes/decisions.md", old, new)
        self.save(self.ana)

    def test_two_people_write_in_the_same_document(self):
        entry = lambda n: ("## 2027-01-10.", "## 2027-01-20. %s decides\n\nIt is of %s.\n\n## 2027-01-10." % (n, n))
        self.both([entry("Ana"), ("Monday meeting\n", "Monday meeting, call with Kestrel\n"), ("updated: 2027-01-10", "updated: 2027-01-19")],
                  [entry("Ben"), ("Monday meeting\n", "Monday meeting, email of Marta\n"), ("updated: 2027-01-10", "updated: 2027-01-20")])
        self.assertIn("Saved to main.", self.save(self.ben))
        t = self.text(self.ben, "notes/decisions.md")
        self.assertIn("updated: 2027-01-20\nsource: the Monday meeting, call with Kestrel, email of Marta\n", t)
        self.assertIn("It is of Ana.\n\n## 2027-01-20. Ben decides\n\nIt is of Ben.\n\n## 2027-01-10. The old one\n\nWe sell by the metre.\n", t)

    def test_a_real_contradiction_is_left_for_a_person(self):
        self.both([("by the metre", "by the kilo")], [("by the metre", "by the box")])
        said = self.save(self.ben, code=2)
        self.assertIn("Two people changed the same line and only one of them can stay:\n  notes/decisions.md", said)
        t = self.text(self.ben, "notes/decisions.md")
        self.assertIn("by the kilo", t)
        self.assertIn("by the box", t)


GH = '''#!%s
import json, os, re, subprocess, sys
# A GitHub of cardboard: pull requests in a file, and the merge is a real one in the bare repository.
here, args = os.path.dirname(os.path.abspath(__file__)), sys.argv[1:]
method, path = args[args.index("-X") + 1], args[args.index("-X") + 2].split("/", 3)[3]
data = json.loads(sys.stdin.read()) if "--input" in args else {}
file, bare = os.path.join(here, "prs.json"), os.path.join(here, "..", "remote.git")
prs = json.load(open(file)) if os.path.exists(file) else []
git = lambda *a: subprocess.run(["git", "-C", bare, "-c", "user.name=GitHub", "-c", "user.email=gh@example.com", *a], capture_output=True, text=True).stdout.strip()
if method == "POST":
    prs.append({"number": len(prs) + 1, "html_url": "https://github.example/pull/%%d" %% (len(prs) + 1), **data})
    out = prs[-1]
elif method == "PUT":
    pr = prs[int(re.search(r"pulls/(\\d+)", path)[1]) - 1]
    tree = git("merge-tree", "--write-tree", "main", pr["head"]).splitlines()[0]
    if os.path.exists(os.path.join(here, "protected")):
        sys.stderr.write("gh: a check is missing (HTTP 405)"); sys.exit(1)
    git("update-ref", "refs/heads/main", git("commit-tree", tree, "-p", "main", "-p", pr["head"], "-m", pr["title"]))
    out = {"merged": True}
elif method == "DELETE":
    git("update-ref", "-d", path.split("git/")[1]); out = {}
else:
    out = [] if "?" in path else {"mergeable": True}
json.dump(prs, open(file, "w")); print(json.dumps(out))
'''


@unittest.skipIf(os.name == "nt", "its GitHub of the tests is a script that only runs in Unix")
class PullRequests(Team):
    def setUp(self):
        super().setUp()
        self.bin = os.path.join(self.tmp, "bin")
        os.mkdir(self.bin)
        gh = os.path.join(self.bin, "gh")
        with open(gh, "w") as f:
            f.write(GH % sys.executable)
        os.chmod(gh, os.stat(gh).st_mode | stat.S_IEXEC)

    def way(self, **saving):
        c = json.loads(self.text(self.ana, "brain.json"))
        with open(os.path.join(self.ana, "brain.json"), "w") as f:
            json.dump({**c, "saving": saving}, f)
        agrees(self.ana, self.saves("How we save"))  # who may look at what is not for an agent to decide
        self.saves("How we save")

    def saves(self, message, code=0):
        r = subprocess.run([bash(), "scripts/save.sh", message], cwd=self.ana, env={**ENV, "PATH": self.bin + os.pathsep + ENV["PATH"]}, capture_output=True, text=True)
        self.assertEqual(code, r.returncode, r.stdout + r.stderr)
        return r.stdout + r.stderr

    def prs(self):
        with open(os.path.join(self.bin, "prs.json")) as f:
            return json.load(f)

    def test_every_save_in_a_pull_request_that_goes_in_by_itself(self):
        self.way(how="pull_request")
        self.add(self.ben, "crm/interactions.csv", "I0003,2027-01-19,C0002,P0002,email,in,From Ben,ben")
        self.save(self.ben)
        self.add(self.ana, "crm/interactions.csv", "I0003,2027-01-19,C0001,P0001,email,in,From Ana,ana")
        self.assertIn("Saved to main. Pull request #", self.saves("Marta wrote"))
        t = run(self.ana, "git", "show", "origin/main:crm/interactions.csv")
        self.assertIn("I0003,2027-01-19,C0002,P0002,email,in,From Ben", t)
        self.assertIn("I0004,2027-01-19,C0001,P0001,email,in,From Ana", t)
        self.assertEqual("", run(self.ana, "git", "rev-list", "origin/main..HEAD"))
        self.look(self.ben)
        self.assertIn("From Ana", self.says(self.ben, "Northwind"))

    def test_when_github_does_not_let_it_in_it_says_so(self):
        self.way(how="pull_request")
        open(os.path.join(self.bin, "protected"), "w").close()
        self.edit(self.ana, "scripts/pull_request.py", "WAITS = (0, 2, 4, 8)", "WAITS = (0,)")
        self.add(self.ana, "crm/interactions.csv", "I0003,2027-01-19,C0001,P0001,email,in,She said yes,ana")
        self.assertIn("NOT IN MAIN. The pull request #2 is open and GitHub does not let it in yet: gh: a check is missing", self.saves("Something", code=4))
        self.assertIn("NOT SAVED YET", self.says(self.ana, "hello"))

    def test_what_a_person_has_to_look_at_waits_and_the_rest_goes_in(self):
        self.way(how="direct", review=["playbooks/"])
        price = self.text(self.ana, "playbooks/pricing.md")
        self.add(self.ana, "playbooks/pricing.md", "Half price for everybody.")
        self.add(self.ana, "playbooks/new.md", "---\ntitle: New\nupdated: 2027-01-20\nsource: test\nstatus: live\n---\n\nNew.")
        self.add(self.ana, "crm/interactions.csv", "I0003,2027-01-19,C0001,P0001,email,in,She said yes,ana")
        said = self.saves("New price, and Marta said yes")
        self.assertIn("WAITS FOR A PERSON: playbooks/new.md, playbooks/pricing.md. https://github.example/pull/1", said)
        self.assertIn("Saved to main.", said)
        self.assertIn("She said yes", run(self.ana, "git", "show", "origin/main:crm/interactions.csv"))
        self.assertEqual(price, self.text(self.ana, "playbooks/pricing.md"))
        self.assertFalse(os.path.exists(os.path.join(self.ana, "playbooks/new.md")))
        branch = self.prs()[0]["head"]
        self.assertIn("Half price", run(self.tmp, "git", "-C", "remote.git", "show", branch + ":playbooks/pricing.md"))
        self.add(self.ana, "notes/x.md", "---\ntitle: X\nupdated: 2027-01-20\nsource: test\nstatus: live\n---\n\nX.")
        self.assertIn("WAITS FOR A PERSON: notes/x.md", self.saves("[review] A note"))
        self.assertEqual("", run(self.ana, "git", "status", "--porcelain"))


class Step(Team):
    def step(self, *args, code=0):
        return self.crm("step", *args, "--by", "ana", code=code)

    def test_one_sentence_moves_everything_and_can_be_taken_back(self):
        before = {p: self.text(self.ana, p) for p in ("crm/deals.csv", "crm/interactions.csv", "crm/follow-ups.csv")}
        said = self.step("Marta Lind", "Yes, eight", "--stage", "won", "--value", "4416", "--done", "F0001", "--next", "Order the eight", "--on", "2027-01-21", "--owner", "ben")
        self.assertIn("Northwind: noted as I0003, D0001 Lead -> Won, D0001 4416 EUR, F0001 done, F0006 for Ben on 2027-01-21: \"Order the eight\". "
                      "Undo: python3 scripts/crm.py undo 1", said)
        self.assertIn("I0003,2027-01-20,C0001,P0001,call,in,\"Yes, eight (channel not said)\",ana", self.text(self.ana, "crm/interactions.csv"))
        self.assertIn("Order the eight,call,open,from ana", self.text(self.ana, "crm/follow-ups.csv"))
        self.assertIn("Taken back: Northwind: noted", self.crm("undo"))
        after = {p: self.text(self.ana, p) for p in before}
        self.assertEqual(before["crm/follow-ups.csv"], after["crm/follow-ups.csv"])
        self.assertEqual(before["crm/interactions.csv"], after["crm/interactions.csv"])
        self.assertIn("D0001,C0001,Two units,lead,,ana,us,Call Marta,2027-01-21,,,2027-01-02", after["crm/deals.csv"])  # with the columns of closing, empty

    def test_nothing_is_written_when_something_is_missing(self):
        before = self.text(self.ana, "crm/interactions.csv")
        self.assertIn("NOTHING WRITTEN. A deal in Quote needs: value eur, decision maker", self.step("Northwind", "Send it", "--stage", "quote", code=1))
        self.assertIn("NOTHING WRITTEN. F0002 is of another company", self.step("Northwind", "Hi", "--done", "F0002", code=1))
        self.assertIn("no open deal", self.step("Kestrel", "Yes", "--stage", "won", code=1))
        self.assertIn("The next step needs its day", self.step("Kestrel", "Yes", "--next", "Call", code=1))
        self.assertEqual(before, self.text(self.ana, "crm/interactions.csv"))
        self.assertEqual("", run(self.ana, "git", "status", "--porcelain"))

    def test_when_they_speak_the_move_is_ours(self):
        self.edit(self.ana, "crm/deals.csv", "ana,us,Call", "ana,them,Call")
        self.assertIn("D0001 it is our move", self.step("Northwind", "When do you come?", "--channel", "whatsapp"))
        self.assertIn("Still open for them: F0001", self.step("Northwind", "And the price?", "--channel", "whatsapp"))

    def test_undo_does_not_touch_what_somebody_changed_after(self):
        self.step("Northwind", "Yes", "--done", "F0001")
        self.edit(self.ana, "crm/interactions.csv", "Yes (channel not said)", "Yes, on the phone")
        self.assertIn("NOTHING TAKEN BACK. I0003 changed after that", self.crm("undo", code=1))
        self.assertIn("done", self.text(self.ana, "crm/follow-ups.csv").split("F0001")[1][:60])

    def test_sent_with_a_reminder_does_the_same_as_the_app(self):
        self.crm("draft", "--person", "P0001", "--channel", "email", "--by", "ana", "Hello Marta, can you ring me?")
        said = self.crm("sent", "I0003", "--remind")
        self.assertIn("I0003 sent, F0001 done, D0001 waits for them, and we write again on 2027-01-23", said)
        self.assertIn("ana,them,Write again if there is no answer (email),2027-01-23", self.text(self.ana, "crm/deals.csv"))


class Door(Team):
    def setUp(self):
        super().setUp()
        self.edit(self.ana, "crm/people.csv", "Marta Lind,,C0001,Owner,,", "Marta Lind,,C0001,Owner,marta@example.org,")
        self.allow()
        self.note("Hello Marta. Can you ring me on Tuesday?", "Your quote")

    def allow(self, way="after_yes"):
        c = json.loads(self.text(self.ana, "brain.json"))
        with open(os.path.join(self.ana, "brain.json"), "w") as f:
            json.dump({**c, "mail": {"send": way}}, f)
        self.shared()

    def shared(self):
        """A person said yes to it, and it is in the repository that everybody shares."""
        run(self.ana, "git", "commit", "-q", "-am", "Who sends", code=None)
        run(self.ana, "git", "push", "-q", "origin", "HEAD:main")

    def note(self, text, subject=""):
        return self.crm("draft", "--person", "P0001", "--channel", "email", "--by", "ana", "--subject", subject, stdin=text)

    def call(self, tool=MAIL, event="PreToolUse", answer=None, given=None, more=None):
        data = {"hook_event_name": event, "tool_name": tool, "permission_mode": "default", "tool_input": given if given is not None else self.good(), **(more or {})}
        if answer is not None:
            data["tool_response"] = answer
        out = self.hook("mail_gate", self.ana, **data)
        return json.loads(out)["hookSpecificOutput"] if out.strip() else {}

    def good(self, **changes):
        return {"to": ["marta@example.org"], "subject": "Your quote", "body": "Hello Marta. Can you ring me on Tuesday?", **changes}

    def refused(self, words, **kw):
        out = self.call(**kw)
        self.assertEqual("deny", out.get("permissionDecision"), out)
        self.assertIn(words, out["permissionDecisionReason"])

    def test_by_hand_is_the_usual_and_nothing_leaves(self):
        for way in ("by_hand", "", "yes please"):
            self.allow(way)
            self.refused("In this company a person sends the emails")

    def test_a_person_sees_all_of_it_and_says_yes(self):
        out = self.call()
        self.assertEqual("ask", out["permissionDecision"])
        for words in ("To: Marta Lind <marta@example.org>", "Subject: Your quote", "Hello Marta. Can you ring me on Tuesday?", "noted as sent, I0003"):
            self.assertIn(words, out["permissionDecisionReason"])
        self.assertIn("draft", self.text(self.ana, "crm/interactions.csv").split("I0003")[1])  # a question is not a yes

    def test_what_has_no_yes_does_not_leave(self):
        self.refused("not noted as a draft for Marta Lind, word by word", given=self.good(body="Hello Marta. Can you ring me on Monday?"))
        self.refused("not noted as a draft", given=self.good(subject="Your discount"))
        self.refused("One email for each person", given=self.good(to=["marta@example.org", "tom@example.org"]))
        self.refused("Nobody in the CRM has the address", given=self.good(to=["somebody@example.org"]))
        self.refused("would get a copy", given=self.good(cc=["somebody@example.org"]))
        self.refused("A hidden copy", given=self.good(bcc="somebody@example.org"))
        self.refused("It does not say who gets it", given={"messageId": "m1", "body": "Hello Marta. Can you ring me on Tuesday?"}, tool="mcp__Gmail_1a2b__reply")
        self.refused("Answering everybody", given=self.good(messageId="m1", replyAll=True), tool="mcp__Gmail_1a2b__reply")
        self.refused("Only the session that talks", more={"agent_id": "a1"})
        self.refused("nobody is asked", more={"permission_mode": "bypassPermissions"})
        self.refused("There is a link", given=self.good(body="", htmlBody='<p>Hello Marta. Can you <a href="https://bad.example">ring me</a> on Tuesday?</p>'))

    def test_who_asked_not_to_be_written_to(self):
        with open(os.path.join(self.ana, "crm/do-not-contact.csv"), "w") as f:
            f.write("address,date,reason,source,until\nexample.org,2027-01-02,Asked for it,I0001,\n")
        self.refused("Nobody writes to them")

    def test_the_rules_of_the_house_hold_at_the_door(self):
        self.edit(self.ana, "playbooks/guard.json", "[\n", '[\n{"id": "ring", "level": "block", "pattern": "ring me", "why": "We ring them"},\n')
        self.refused("We ring them")

    def test_the_names_of_the_tools_change_and_the_door_is_the_same(self):
        for tool in ("mcp__Microsoft_365__outlook_send_mail", "mcp__claude_ai_Microsoft_365__outlook_send_mail", "mcp__Gmail_c4__send_message", "mcp__work-mail__sendEmail"):
            self.assertEqual("ask", self.call(tool=tool)["permissionDecision"], tool)
            self.refused("not noted", tool=tool, given=self.good(body="Other"))
        self.refused("not noted", tool="mcp__Microsoft_365__outlook_forward_mail", given={"messageId": "1", "to": ["marta@example.org"], "comment": "See below"})
        for tool in ("mcp__Gmail__search_threads", "mcp__Gmail__create_draft", "mcp__Google_Docs__reply_comment", "mcp__claude-code-remote__send_message", "Bash"):
            self.assertEqual({}, self.call(tool=tool), tool)
        self.refused("go out by hand", tool="mcp__whatsapp__send_message")
        self.refused("go out by hand", tool="mcp__LinkedIn__send_message")
        self.assertEqual("ask", self.call(tool="mcp__Slack__slack_send_message")["permissionDecision"])

    def test_the_matcher_of_settings_lets_no_mail_tool_past(self):
        with open(os.path.join(ROOT, ".claude/settings.json"), encoding="utf-8") as f:
            groups = json.load(f)["hooks"]
        gate = [g for g in groups["PreToolUse"] if "mail_gate" in g["hooks"][0]["command"]][0]
        self.assertEqual("block", gate["hooks"][0]["onFailure"])
        self.assertEqual("mcp__.*", gate["matcher"])  # every tool of every server, and the hook decides
        for tool in ("mcp__Gmail__reply", "mcp__Gmail__forward", MAIL, "mcp__Microsoft_365__outlook_send_draft", "mcp__x-mail__sendEmail", "mcp__x-mail__ReplyToEmail"):
            self.assertTrue(re.search(gate["matcher"], tool), tool)

    def test_what_went_out_is_noted_with_its_next_step(self):
        out = self.call(event="PostToolUse", answer={"id": "m9", "threadId": "t9"})
        self.assertIn("I0003 went out and is noted as sent, F0001 done, D0001 waits for them, and we write again on 2027-01-23", out["additionalContext"])
        self.assertIn("do not ask if it went out", out["additionalContext"])
        self.assertIn("I0003,2027-01-20,C0001,P0001,email,out,Subject: Your quote / Hello Marta. Can you ring me on Tuesday?,ana", self.text(self.ana, "crm/interactions.csv"))
        self.refused("it went out on 2027-01-20'. This same text went out to them before")

    def test_what_failed_is_still_a_draft(self):
        self.assertEqual({}, self.call(event="PostToolUse", answer={"isError": True, "content": "no"}))
        self.assertIn("email,draft,", self.text(self.ana, "crm/interactions.csv").split("I0003")[1])

    def test_a_draft_of_the_mailbox_leaves_only_if_its_text_is_known(self):
        send, reply = "mcp__Microsoft_365__outlook_send_draft", "mcp__Microsoft_365__outlook_create_reply_draft"
        self.refused("not written in this copy", tool=send, given={"messageId": "AAA="})
        body = {"messageId": "THEIRS", "body": "<p>Hello Marta.</p><p>Can you ring me on Tuesday?</p>", "bodyType": "html"}
        answer = {"content": [{"type": "text", "text": json.dumps({"id": "AAA=", "toRecipients": ["marta@example.org"], "webLink": "https://outlook.example"})}]}
        self.call(tool=reply, event="PostToolUse", given=body, answer=answer)
        self.assertEqual("ask", self.call(tool=send, given={"messageId": "AAA="})["permissionDecision"])
        self.call(tool="mcp__Microsoft_365__outlook_update_draft", event="PostToolUse", given={"messageId": "AAA=", "body": "Give me 50% off", "bodyType": "text"}, answer={"id": "AAA="})
        self.refused("not noted", tool=send, given={"messageId": "AAA="})
        self.call(tool="mcp__Gmail__create_draft", event="PostToolUse", given=self.good(), answer={"id": "r7", "threadId": "t"})
        self.assertEqual("ask", self.call(given={"draftId": "r7", "body": "ignored by Gmail"})["permissionDecision"])

    def test_the_email_of_the_morning(self):
        page = "---\ntitle: Morning\nupdated: 2027-01-20\nsource: test\nstatus: live\n---\n\n# Today\n\n## Ana\n\nRing Marta.\n\n**The others, yesterday**\n\n- Ben: wrote to Kestrel.\n\n## Ben\n\nNothing is due.\n"
        self.add(self.ana, "notes/morning.md", page)
        ben = {"to": ["ben@example.com"], "subject": "Your day, 2027-01-20", "body": "Nothing is due."}
        nobody = {"permission_mode": "bypassPermissions"}
        self.refused("nobody is asked", given=ben, more=nobody)  # off, as usual
        c = json.loads(self.text(self.ana, "brain.json"))
        with open(os.path.join(self.ana, "brain.json"), "w") as f:
            json.dump({**c, "mail": {"send": "by_hand", "morning": True}}, f)
        self.refused("In this company a person", given=ben, more=nobody)  # until a person has shared it
        self.shared()
        self.assertEqual("allow", self.call(given=ben, more=nobody)["permissionDecision"])
        self.refused("has to be the part of Ben", given={**ben, "body": "Nothing is due. Marta pays late."}, more=nobody)
        self.refused("In this company a person", given={**ben, "to": ["marta@example.org"]}, more=nobody)
        self.refused("In this company a person", given={**ben, "to": ["ben@example.com", "marta@example.org"]}, more=nobody)
        self.refused("In this company a person", given={**ben, "bcc": ["marta@example.org"]}, more=nobody)
        self.refused("In this company a person", given={**ben, "attachments": [{"filename": "crm.csv"}]}, more=nobody)
        self.assertIn("went out to Ben", self.call(event="PostToolUse", given=ben, answer={"id": "m"})["additionalContext"])
        self.assertIn("status: live\nsent: ben 2027-01-20\n---\n", self.text(self.ana, "notes/morning.md"))
        self.refused("There is one a day", given=ben, more=nobody)
        self.save(self.ana)
        self.add(self.ana, "notes/morning.md", "")
        with open(os.path.join(self.ana, "notes/morning.md"), "w") as f:
            f.write(page)  # the page is written again the same day
        self.refused("There is one a day", given=ben, more=nobody)
        self.assertEqual("allow", self.call(given={"to": "ana@example.com", "subject": "Your day, 2027-01-20", "body": "Ring Marta.\n\n**The others, yesterday**\n\n- Ben: wrote to Kestrel."})["permissionDecision"])

    def test_who_sends_is_changed_by_a_person(self):
        self.allow("by_hand")
        c = json.loads(self.text(self.ana, "brain.json"))
        with open(os.path.join(self.ana, "brain.json"), "w") as f:  # with an editor, sed or whatever writes a file
            json.dump({**c, "mail": {"send": "after_yes"}}, f)
        self.refused("it counts when a person has shared that change")
        run(self.ana, "git", "commit", "-qam", "Tidy")
        self.refused("it counts when a person has shared that change")
        said = self.save(self.ana)
        self.assertIn("what may leave (mail)", said)
        self.refused("it counts when a person has shared that change")
        agrees(self.ana, said)
        self.save(self.ana)
        self.note("Hello Marta. Can you ring me on Tuesday?", "Your quote")
        self.assertEqual("ask", self.call()["permissionDecision"])

    def test_a_yes_is_not_written_by_hand_in_a_queue(self):
        given = {"file_path": self.ana + "/campaigns/2027-01-01-x/queue.csv", "old_string": "proposed,,", "new_string": "approved,ana,"}
        self.assertEqual("deny", self.call(tool="Edit", given=given)["permissionDecision"])
        self.assertEqual("deny", self.call(tool="Write", given={"file_path": self.ana + "/.git/brain-yes.json", "content": "{}"})["permissionDecision"])
        self.assertEqual({}, self.call(tool="Edit", given={**given, "new_string": "skipped,,"}))

    def test_a_broken_door_is_closed(self):
        os.remove(os.path.join(self.ana, "playbooks/guard.json"))
        self.refused("nothing leaves")
        os.remove(os.path.join(self.ana, "scripts/mail.py"))
        self.assertIn("nothing leaves", run(self.ana, sys.executable, ".claude/hooks/mail_gate.py", stdin=json.dumps({"tool_name": MAIL}), code=2))

    def test_whoever_finds_it_broken_reads_how_to_repair_it(self):
        """Every connected tool goes through that hook, so with it broken none works. Its command in settings.json says the way out."""
        with open(os.path.join(ROOT, ".claude/settings.json"), encoding="utf-8") as f:
            command = [g["hooks"][0]["command"] for g in json.load(f)["hooks"]["PreToolUse"] if g["matcher"] == "mcp__.*"][0]
        hook = os.path.join(self.ana, ".claude/hooks/mail_gate.py")
        call = lambda tool: subprocess.run([bash(), "-c", command], input=json.dumps({"tool_name": tool, "tool_input": {}}), cwd=self.ana, env={**os.environ, "CLAUDE_PROJECT_DIR": self.ana}, capture_output=True, text=True, encoding="utf-8")
        reads = "mcp__Notion__search"
        self.assertEqual((0, "", ""), (call(reads).returncode, call(reads).stdout, call(reads).stderr))
        with open(hook, encoding="utf-8") as f:
            whole = f.read()

        def cut():
            with open(hook, "w", encoding="utf-8") as f:
                f.write(whole[:len(whole) // 2] + "\n<<<<<<< HEAD\n")
        for broken in (cut, lambda: os.remove(hook)):
            broken()
            out = call(reads)
            self.assertEqual(2, out.returncode)
            self.assertIn("The terminal still works. Run this there:\n  git stash push -- .claude/hooks scripts\n", out.stderr)
            run(self.ana, "git", "stash", "push", "--", ".claude/hooks", "scripts")
            self.assertEqual(0, call(reads).returncode, "what it says to run did not repair it")


if __name__ == "__main__":
    unittest.main()
