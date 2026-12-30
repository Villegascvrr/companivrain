"""Real git repositories in a temporary folder: two people, one remote. Run with: python3 -m unittest discover -s tests"""
import csv
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from common import LIMIT, bash, compose  # noqa: E402

ENV = {**os.environ, "BRAIN_WATCH": "off", "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1", "PYTHONDONTWRITEBYTECODE": "1"}
ENV.pop("BRAIN_TODAY", None)
ENV.pop("CLAUDE_CODE_SESSION_ID", None)
ENV.pop("CLAUDE_CODE_USER_EMAIL", None)  # a session of the cloud says who is in front, and here it is git
COMPANIES = "company_id,name,aliases,type,country,region,size,fit,source,notes\n"
STAGES = [{"id": "lead", "name": "Lead", "needs": []},
          {"id": "quote", "name": "Quote", "needs": ["value_eur", "decision_maker", "next_date"]},
          {"id": "won", "name": "Won", "needs": ["value_eur"], "closed": True},
          {"id": "lost", "name": "Lost", "needs": ["lost_reason"], "closed": True}]
FILES = {
    "brain.json": json.dumps({"company": "Test", "what": "Tests", "today": "2027-01-20", "currency": "EUR", "quiet_days": 14,
                              "stages": STAGES, "people": [
                                  {"id": "ana", "name": "Ana", "email": "ana@example.com", "role": ""},
                                  {"id": "ben", "name": "Ben", "email": "ben@example.com", "role": ""}]}),
    "crm/companies.csv": COMPANIES + 'C0001,Northwind,NW,restaurant,Spain,Vigo,2,A,,"Pays late, but pays."\n'
                                     "C0002,Kestrel Grill,Kestrel,restaurant,Spain,Lugo,5,B,,Pilot.\n",
    "crm/people.csv": "person_id,name,aliases,company_id,role,email,phone,prefers,notes\n"
                      "P0001,Marta Lind,,C0001,Owner,,,call,\nP0002,Tomás Peña,Tom Pena,C0002,Buyer,,,email,Slow.\n"
                      "P0003,Marta Ruiz,,C0002,Owner,,,,\n",
    "crm/deals.csv": "deal_id,company_id,name,stage,value_eur,owner,their_move,next_step,next_date,decision_maker,lost_reason,opened\n"
                     "D0001,C0001,Two units,lead,,ana,us,Call Marta,2027-01-21,,,2027-01-02\n",
    "crm/interactions.csv": "interaction_id,date,company_id,person_id,channel,direction,summary,by\n"
                            "I0001,2027-01-10,C0001,P0001,call,in,Price is fine,ana\n"
                            "I0002,2027-01-12,C0002,P0002,email,draft,Asked about the export,ben\n",
    "crm/follow-ups.csv": "followup_id,due,owner,company_id,what,kind,status,source\n"
                      "F0001,2027-01-15,ana,C0001,Send the quote,email,open,\nF0002,2027-01-20,ben,C0002,Call Tomás,call,open,\n"
                      "F0003,2027-01-22,ana,,Renew the domain,admin,open,\nF0004,2027-02-20,ana,,Far away,admin,open,\n"
                      "F0005,2027-01-18,ben,C0002,The signed copy,email,waiting,\n",
    "context/lessons.md": "---\ntitle: Lessons\nupdated: 2027-01-20\nsource: test\nstatus: live\n---\n\nThe export of Kestrel lost a column. **Open the export before you send it.**\n",
}


def run(cwd, *cmd, stdin="", code=0):
    cmd = ({"bash": bash(), "python3": sys.executable}.get(cmd[0], cmd[0]), *cmd[1:])  # in Windows, neither is always what it says
    r = subprocess.run(cmd, cwd=cwd, env=ENV, input=stdin, capture_output=True, text=True, encoding="utf-8")
    if code is not None and r.returncode != code:
        raise AssertionError("%s -> %d\n%s\n%s" % (cmd, r.returncode, r.stdout, r.stderr))
    return r.stdout + r.stderr


def types(cwd, text, session="s1", **more):
    """A person types this in Claude Code: it is in the record of the session, and the hook gets it."""
    record = os.path.join(os.path.dirname(cwd), "record-%s-%s.jsonl" % (os.path.basename(cwd), session))
    with open(record, "a", encoding="utf-8") as f:
        f.write(json.dumps({"type": "user", "origin": {"kind": "human"}, "message": {"role": "user", "content": text}, **more}) + "\n")
    return run(cwd, sys.executable, ".claude/hooks/context.py", stdin=json.dumps({"session_id": session, "transcript_path": record, "prompt": text}))


def agrees(cwd, output, session="s1"):
    """The person reads what is asked, and types the word and the number."""
    asked = re.findall(r"they type:  (\w+ \d{4})", output)
    if not asked:
        raise AssertionError("nothing asks for a yes in: " + output)
    said = types(cwd, asked[-1], session)
    if "SAID YES" not in said:
        raise AssertionError(said)
    return said


def engine(target):
    """The engine without the example company, then a tiny company for the tests."""
    for part in (".claude", "scripts", "blank", ".gitattributes", ".gitignore", "CLAUDE.md", "AGENTS.md", ".agents", ".codex", ".cursor", "engine.json"):
        src, dst = os.path.join(ROOT, part), os.path.join(target, part)
        if os.path.isdir(src):
            shutil.copytree(src, dst, ignore=shutil.ignore_patterns("__pycache__"))
        else:
            os.makedirs(target, exist_ok=True)
            shutil.copy(src, dst)
    shutil.copytree(os.path.join(ROOT, "blank", "playbooks"), os.path.join(target, "playbooks"))
    shutil.copy(os.path.join(ROOT, "blank", "STATE.md"), target)
    for path in ("STATE.md", *("playbooks/" + n for n in os.listdir(os.path.join(target, "playbooks")))):
        p = os.path.join(target, path)
        with open(p, encoding="utf-8") as f:
            text = f.read().replace("{{today}}", "2027-01-20").replace("[goals.md](goals.md)", "goals")
        with open(p, "w", encoding="utf-8") as f:
            f.write(text)
    for path, text in FILES.items():
        os.makedirs(os.path.dirname(os.path.join(target, path)) or target, exist_ok=True)
        with open(os.path.join(target, path), "w", encoding="utf-8") as f:
            f.write(text)


class Brain(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)  # Windows does not delete what git keeps as read only
        remote = os.path.join(self.tmp, "remote.git")
        run(self.tmp, "git", "init", "-q", "--bare", "-b", "main", remote)
        self.ana, self.ben = os.path.join(self.tmp, "ana"), os.path.join(self.tmp, "ben")
        engine(self.ana)
        run(self.ana, "git", "init", "-q", "-b", "main")
        run(self.ana, "git", "remote", "add", "origin", remote)
        self.sign(self.ana, "ana")
        self.save(self.ana)
        run(self.tmp, "git", "clone", "-q", remote, self.ben)
        self.sign(self.ben, "ben")

    def sign(self, where, name):
        run(where, "git", "config", "user.email", name + "@example.com")
        run(where, "git", "config", "user.name", name)

    def save(self, who, code=0):
        return run(who, "bash", "scripts/save.sh", "change", code=code)

    def text(self, who, path):
        with open(os.path.join(who, path), encoding="utf-8") as f:
            return f.read()

    def edit(self, who, path, old, new):
        t = self.text(who, path)
        self.assertIn(old, t)
        with open(os.path.join(who, path), "w", encoding="utf-8") as f:
            f.write(t.replace(old, new))

    def add(self, who, path, line):
        os.makedirs(os.path.dirname(os.path.join(who, path)) or who, exist_ok=True)
        with open(os.path.join(who, path), "a", encoding="utf-8") as f:
            f.write(line + "\n")

    def hook(self, name, data=None, who=None):
        return run(who or self.ana, sys.executable, ".claude/hooks/%s.py" % name, stdin=json.dumps(data or {}))

    def crm(self, *args, stdin="", code=0):
        return run(self.ana, sys.executable, "scripts/crm.py", *args, stdin=stdin, code=code)

    # ---- two people at once ----

    def test_edit_and_add_on_neighbouring_rows(self):
        self.edit(self.ana, "crm/interactions.csv", "Asked about the export", "Asked about the price")
        self.add(self.ben, "crm/interactions.csv", "I0003,2027-01-19,C0002,P0002,email,in,Says thanks,ben")
        self.save(self.ana)
        self.save(self.ben)
        t = self.text(self.ben, "crm/interactions.csv")
        self.assertIn("Asked about the price", t)
        self.assertIn("Says thanks", t)

    def test_same_row_different_columns(self):
        self.edit(self.ana, "crm/companies.csv", "restaurant,Spain,Lugo", "coop,Spain,Lugo")
        self.edit(self.ben, "crm/companies.csv", "Pilot.", "Paying.")
        self.save(self.ana)
        self.save(self.ben)
        self.assertIn("C0002,Kestrel Grill,Kestrel,coop,Spain,Lugo,5,B,,Paying.", self.text(self.ben, "crm/companies.csv"))

    def test_same_new_id_is_renumbered_and_references_follow(self):
        for who, name in ((self.ana, "Ana Grill"), (self.ben, "Ben Grill")):
            self.add(who, "crm/companies.csv", "C0003,%s,,restaurant,Spain,,,,," % name)
            self.add(who, "crm/interactions.csv", "I0003,2027-01-19,C0003,,call,in,First call with %s,ana" % name)
            self.add(who, "notes/%s.md" % name[:3].lower(), "---\ntitle: N\nupdated: 2027-01-19\nsource: t\nstatus: live\n---\n%s is C0003" % name)
        self.save(self.ana)
        self.assertIn("C0003 -> C0004", self.save(self.ben))
        c, i = self.text(self.ben, "crm/companies.csv"), self.text(self.ben, "crm/interactions.csv")
        self.assertIn("C0003,Ana Grill", c)
        self.assertIn("C0004,Ben Grill", c)
        self.assertIn("I0003,2027-01-19,C0003,,call,in,First call with Ana Grill", i)
        self.assertIn("I0004,2027-01-19,C0004,,call,in,First call with Ben Grill", i)
        self.assertIn("C0003", self.text(self.ben, "notes/ana.md"))
        self.assertIn("C0004", self.text(self.ben, "notes/ben.md"))
        self.assertEqual("", run(self.ben, "git", "diff", "HEAD", "origin/main"))

    def test_new_column_on_one_side(self):
        t = self.text(self.ana, "crm/people.csv").splitlines()
        with open(os.path.join(self.ana, "crm/people.csv"), "w", encoding="utf-8") as f:
            f.write("\n".join([t[0] + ",language"] + [l + ",English" for l in t[1:]]) + "\n")
        self.add(self.ben, "crm/people.csv", "P0004,Lena Vogt,,C0001,Finance,,,,")
        self.save(self.ana)
        self.save(self.ben)
        self.assertIn("P0004,Lena Vogt,,C0001,Finance,,,,,\n", self.text(self.ben, "crm/people.csv"))

    def test_same_cell_is_a_real_conflict(self):
        self.edit(self.ana, "crm/companies.csv", "Spain,Lugo", "Portugal,Lugo")
        self.edit(self.ben, "crm/companies.csv", "Spain,Lugo", "Italy,Lugo")
        self.save(self.ana)
        self.assertIn("NOT SAVED", self.save(self.ben, code=2))
        self.assertIn("Finish this merge", self.save(self.ben, code=2))
        self.assertNotIn("Italy", run(self.ben, "git", "show", "origin/main:crm/companies.csv"))

    # ---- what gets in ----

    def test_bad_data_is_not_saved(self):
        self.add(self.ana, "crm/interactions.csv", "I0003,tomorrow,C0099,,call,in,Who is this,ana")
        self.add(self.ana, "notes/a.md", "no header, and a [link](gone.md)")
        out = self.save(self.ana, code=1)
        for part in ("C0099, which does not exist", "bad date", "header lacks title", "links to gone.md"):
            self.assertIn(part, out)

    def test_a_key_is_not_saved(self):
        self.add(self.ana, "notes/a.md", "---\ntitle: a\nupdated: 2027-01-20\nsource: t\nstatus: live\n---\n" + "ghp_" + "a1" * 20)
        self.assertIn("looks like a key of GitHub", self.save(self.ana, code=1))

    # ---- hooks ----

    def test_save_says_what_is_missing_before_it_starts(self):
        git = lambda *a, where=self.ana: run(where, "git", *a)
        self.edit(self.ana, "crm/deals.csv", "Two units", "Three units")
        git("config", "--unset", "user.email")
        said = self.save(self.ana, code=1)
        self.assertIn("NOT SAVED. Git does not know who you are", said)
        self.assertIn("git config user.name Ana && git config user.email ana@example.com\n", said)
        self.assertIn("Three units", git("diff"), "nothing was committed")
        git("config", "user.email", "somebody@example.com")
        self.assertRegex(self.save(self.ana), "Nobody in brain.json has the email somebody@example.com.*\nSaved to main")
        self.sign(self.ana, "ana")

        git("checkout", "-q", "--detach")
        self.assertIn("git switch -c my-changes", self.save(self.ana, code=1))
        git("switch", "-q", "main")
        url = git("remote", "get-url", "origin").strip()
        git("remote", "set-url", "origin", "https://github.com/somebody/companivrain.git")
        self.assertIn("still the public repository", self.save(self.ana, code=1))
        git("remote", "set-url", "origin", os.path.join(self.tmp, "nowhere.git"))
        self.assertIn("NOT PUSHED. Git cannot open", self.save(self.ana, code=3))
        git("remote", "set-url", "origin", url)
        self.assertTrue(self.save(self.ana).endswith("Saved to main.\n"))

    def test_save_in_a_folder_that_is_not_a_repository(self):
        new = os.path.join(self.tmp, "a folder")
        engine(new)
        said = self.save(new, code=1)
        self.assertRegex(said, r'cd "[^"\n]*/a folder" && git init -b main')  # bash writes C:\\ as /c/
        run(self.tmp, "git", "init", "-q")  # and neither when it is inside another one
        self.assertIn("not a git repository yet", self.save(new, code=1))
        run(new, "git", "init", "-q", "-b", "main")
        self.sign(new, "ana")
        self.assertIn("Committed. There is no remote", self.save(new))

    def test_save_to_a_repository_that_was_not_empty(self):
        git = lambda *a, where=self.ana, code=0: run(where, "git", *a, code=code)
        used, empty = os.path.join(self.tmp, "used.git"), os.path.join(self.tmp, "empty.git")
        for remote in (used, empty):
            git("init", "-q", "--bare", "-b", "main", remote)
        other = os.path.join(self.tmp, "other")
        git("clone", "-q", used, other, code=None)
        self.sign(other, "ben")
        self.add(other, "README.md", "# Made on GitHub")
        git("add", "-A", where=other)
        git("commit", "-qm", "Initial commit", where=other)
        git("push", "-q", "origin", "HEAD:main", where=other)
        git("remote", "set-url", "origin", used)
        self.assertIn("already has something in it", self.save(self.ana, code=3))
        git("remote", "set-url", "origin", empty)
        self.assertIn("Saved to main", self.save(self.ana))

    def test_session_start(self):
        out = self.hook("session_start")
        self.assertIn("SESSION OF Ana (ana)", out)
        self.assertTrue(out.index("OVERDUE") < out.index("F0001") < out.index("NEXT 3 DAYS") < out.index("F0003"))
        self.assertNotIn("F0002", out)  # it is of Ben, and here he is one line
        self.assertIn("- Ben: 1 late, 1 today, 0 in the next days", out)
        everybody = run(self.ana, sys.executable, "scripts/radar.py")
        late, today, soon = (everybody.index(x) for x in ("F0001", "F0002", "F0003"))
        self.assertTrue(everybody.index("TODAY") < today < everybody.index("OVERDUE") < late < everybody.index("NEXT 3 DAYS") < soon)
        self.assertIn("Still waiting for them. The signed copy", everybody)
        self.assertIn("Open the export before you send it.", out)
        self.assertNotIn("F0004", out)

    def test_a_draft_that_goes_out_after_they_spoke_is_the_last_word(self):
        """The order that CLAUDE.md asks for: first the text, behind it what they had asked, and then that it went out."""
        self.crm("draft", "--person", "P0001", "--channel", "email", "--by", "ana", stdin="Hello Marta. Can you ring me on Tuesday?")
        self.crm("log", "--company", "C0001", "--person", "P0001", "--channel", "email", "--direction", "in", "--by", "ana", "She asks for the price")
        def rows():
            with open(os.path.join(self.ana, "crm/interactions.csv"), encoding="utf-8") as f:
                return [r for r in csv.DictReader(f) if r["company_id"] == "C0001"][-2:]

        draft, asked = (r["interaction_id"] for r in rows())
        self.crm("sent", draft)
        self.assertEqual(asked, rows()[0]["after"])
        shown = self.crm("show", "C0001")
        self.assertLess(shown.index("%s 2" % asked), shown.index("%s 2" % draft))

    def test_session_start_brings_in_the_others(self):
        self.edit(self.ben, "crm/companies.csv", "Pilot.", "Paying.")
        self.save(self.ben)
        self.hook("session_start")
        self.assertIn("Paying.", self.text(self.ana, "crm/companies.csv"))

    def test_unknown_person(self):
        self.sign(self.ana, "nobody")
        self.assertIn("Ask who is speaking", self.hook("session_start"))

    def test_output_never_passes_the_limit_and_says_what_was_cut(self):
        self.edit(self.ana, "STATE.md", "Nothing yet.", "Long line.\n" * 3000)
        out = self.hook("session_start")
        self.assertLess(len(out), 10000)
        self.assertIn("F0001", out)
        self.assertIn("Cut to fit: STATE.md", out)
        big = compose([(n, "x\n" * 9000, 2000) for n in "abc"])
        self.assertLessEqual(len(big), LIMIT)

    def test_context_finds_by_alias_and_by_words(self):
        out = self.hook("context", {"prompt": "what did tom pena say about the export?"})
        self.assertIn("P0002 Tomás Peña", out)
        self.assertIn("context/lessons.md", out)
        self.assertNotIn("Northwind", out)

    def test_context_asks_when_a_name_fits_two(self):
        self.assertIn("NOT CLEAR WHO THIS IS", self.hook("context", {"prompt": "Marta said yes"}))
        self.assertNotIn("NOT CLEAR", self.hook("context", {"prompt": "Marta from Kestrel said yes"}))
        self.assertEqual("", self.hook("context", {"prompt": "<task-notification>Marta</task-notification>"}).strip())

    def test_hooks_survive_bad_input(self):
        for name in ("context", "stop", "pre_tool"):
            self.assertIn("hook failed", run(self.ana, sys.executable, ".claude/hooks/%s.py" % name, stdin="not json"))

    def test_stop_asks_once(self):
        self.assertEqual("", self.hook("stop"))
        self.edit(self.ana, "crm/companies.csv", "Pilot.", "Paying.")
        self.assertEqual("block", json.loads(self.hook("stop"))["decision"])
        self.assertEqual("", self.hook("stop", {"stop_hook_active": True}))
        self.save(self.ana)
        self.assertEqual("", self.hook("stop"))

    def test_stop_notices_what_was_told_and_not_written(self):
        log = os.path.join(self.tmp, "log.jsonl")

        def said(text):
            with open(log, "w", encoding="utf-8") as f:
                f.write(json.dumps({"type": "user", "timestamp": "2099-01-01T00:00:00Z", "message": {"content": text}}) + "\n")
                f.write(json.dumps({"type": "user", "message": {"content": [{"type": "tool_result", "content": "we met"}]}}))
            return self.hook("stop", {"transcript_path": log})
        self.assertIn("nothing was written down", said("Just spoke to Marta, she wants two more"))
        self.assertEqual("", said("How many deals do we have?"))

    def test_dangerous_git_is_refused(self):
        def ask(command):
            return self.hook("pre_tool", {"tool_input": {"command": command}})
        for bad in ("git push --force", "git push -f origin main", "cd x && git merge -X ours origin/main", "git checkout --theirs .", "git push"):
            self.assertIn('"deny"', ask(bad), bad)
        for good in ('bash scripts/save.sh "push"', "git status", "git log --oneline -5"):
            self.assertEqual("", ask(good), good)

    # ---- the CRM ----

    def test_a_deal_needs_the_data_of_its_stage(self):
        self.assertIn("NOT MOVED", self.crm("move", "D0001", "quote", "--value", "2800", code=1))
        self.crm("move", "D0001", "quote", "--value", "2800", "--decides", "Marta", "--date", "2027-01-25")
        self.assertIn("D0001,C0001,Two units,quote,2800,ana,us,Call Marta,2027-01-25,Marta,", self.text(self.ana, "crm/deals.csv"))

    def test_one_row_changes_and_the_rest_keeps_its_bytes(self):
        self.crm("sent", "I0002")
        diff = run(self.ana, "git", "-c", "core.safecrlf=false", "diff", "--numstat").split()
        self.assertEqual(["1", "1", "crm/interactions.csv"], diff)
        self.assertIn("I0002,2027-01-20,C0002,P0002,email,out", self.text(self.ana, "crm/interactions.csv"))

    def test_log_and_draft(self):
        self.assertIn("I0003 noted", self.crm("log", "--person", "Tomás Peña", "--channel", "call", "--direction", "in", "--by", "ana", 'Said "yes", twice'))
        self.assertIn('I0003,2027-01-20,C0002,P0002,call,in,"Said ""yes"", twice",ana', self.text(self.ana, "crm/interactions.csv"))
        self.assertIn("Use the id", self.crm("show", "Marta", code=1))
        self.assertIn("NOT NOTED", self.crm("draft", "--person", "P0002", "--channel", "email", "--by", "ana", stdin="Hello [name]", code=1))
        self.assertIn("as a draft", self.crm("draft", "--person", "P0002", "--channel", "email", "--by", "ana", stdin="Hello Tomás.\n\nThe quote is on its way."))

    def test_check_finds_what_does_not_add_up(self):
        out = self.crm("check")
        self.assertIn("nobody said it went out", out)

    # ---- messages ----

    def test_guard(self):
        def guard(text, channel="email"):
            return run(self.ana, sys.executable, "scripts/guard.py", "--channel", channel, stdin=text, code=None)
        self.assertIn("nothing to fix", guard("Hello Marta. The two units left this morning. Do you want the invoice by email?"))
        self.assertIn("BLOCK empty", guard(" "))
        self.assertIn("BLOCK placeholder", guard("Hello [name], see you soon"))
        self.assertIn("one-question", guard("Is it Monday? Or Tuesday?"))
        self.assertIn("email-signoff", guard("Done.\n\nKind regards,\nAna", "whatsapp"))
        self.assertNotIn("email-signoff", guard("Done.\n\nKind regards,\nAna"))

    def test_messages_and_handover(self):
        with mock.patch.dict(ENV, CLAUDE_CONFIG_DIR=self.tmp):  # and not in the folder of whoever runs this
            self.handover()

    def handover(self):
        where = run(self.ana, sys.executable, "-c", "import sys; sys.path.insert(0, 'scripts'); import messages; print(messages.folder())").strip()
        os.makedirs(where)
        log = os.path.join(where, "log.jsonl")
        with open(log, "w", encoding="utf-8") as f:
            for t in ("We need the new price list", "ok", "Never mention the pilot to them"):
                f.write(json.dumps({"type": "user", "timestamp": "2027-01-20T10:00:00Z", "message": {"content": t}}) + "\n")
        self.add(self.ana, "notes/h.md", "The price list is done (#1).")
        out = run(self.ana, sys.executable, "scripts/messages.py", "--log", log, "--check", "notes/h.md", code=1)
        self.assertIn("1 not mentioned", out)
        self.assertIn("#3 Never mention the pilot", out)

    # ---- a new brain ----

    @unittest.skipUnless(json.load(open(os.path.join(ROOT, "brain.json"), encoding="utf-8")).get("example"), "only from the example")
    def test_start_makes_an_empty_brain_that_works(self):
        new = os.path.join(self.tmp, "new")
        shutil.copytree(ROOT, new, ignore=shutil.ignore_patterns(".git", "__pycache__", "dist", "node_modules"))
        run(new, "git", "init", "-q", "-b", "main")
        run(new, sys.executable, "scripts/start.py", "--company", "Acme", "--what", "We make things",
            "--person", "ana:Ana Ruiz:ana@example.com:Sales")
        self.assertIn("OK", run(new, sys.executable, "scripts/validate.py"))
        for folder, dirs, files in os.walk(new):
            dirs[:] = [d for d in dirs if d not in (".git", "tests")]
            if folder.endswith(os.path.join("public", "icons")):  # those of the app, for the home screen
                continue
            for name in files:
                self.assertFalse(name.endswith(".png"), "a picture of the example: " + name)
                with open(os.path.join(folder, name), encoding="utf-8") as f:
                    self.assertNotIn("Carnicerías Manolo", f.read(), name)
        self.sign(new, "ana")
        self.save(new)
        self.assertIn("SESSION OF Ana Ruiz", self.hook("session_start", who=new))


if __name__ == "__main__":
    unittest.main()
