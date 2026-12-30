"""One file that is odd does not stop the rest: what a save cannot take, tables from Excel, settings with a comma too many, and commands with the wrong words."""
import json
import os
import re
import subprocess
import sys
import unittest

import test_brain
import test_safe
from test_brain import ENV, ROOT, agrees, run

sys.path.insert(0, os.path.join(ROOT, "scripts"))
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 40
HEAD = "---\ntitle: N\nupdated: 2027-01-19\nsource: t\nstatus: live\n---\n"


class Odd(test_safe.Two):
    def put(self, path, data, who=None):
        full = os.path.join(who or self.ana, path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "wb") as f:
            f.write(data if isinstance(data, bytes) else data.encode("utf-8"))

    def bytes(self, path):
        with open(os.path.join(self.ana, path), "rb") as f:
            return f.read()

    def script(self, name, *args, stdin="", code=0):
        out = run(self.ana, sys.executable, "scripts/%s.py" % name, *args, stdin=stdin, code=code)
        self.assertNotIn("Traceback", out)
        return out


class OneFile(Odd):
    """scripts/save.sh saves what can be saved, and says what stayed and why."""

    def note(self, text="A line"):
        self.add(self.ana, "crm/interactions.csv", "I0003,2027-01-19,C0001,P0001,email,in,%s,ana" % text)

    def test_a_picture_in_a_folder_that_a_gitignore_opens_waits_and_the_rest_goes(self):
        with open(os.path.join(self.ana, ".gitignore"), "a", encoding="utf-8") as f:
            f.write("!web/public/**\n")  # what the brains of before have
        run(self.ana, "git", "commit", "-qam", "Mine")
        run(self.ana, "git", "push", "-q", "origin", "HEAD:main")
        self.put("web/public/ours.png", PNG)
        self.note()
        said = self.save(self.ana)
        self.assertIn("NOT SHARED YET", said)
        self.assertIn("Saved to main.", said)
        self.assertIn("A line", self.main("crm/interactions.csv"))
        self.assertNotIn("PNG", self.main("web/public/ours.png"))
        self.assertNotIn("not saved", self.hook("stop", self.ana))  # there is nothing to save again
        agrees(self.ana, said)
        said = self.save(self.ana)
        self.assertNotIn("somebody else", said)
        self.assertIn("Saved to main.", said)
        self.assertIn("web/public/ours.png", self.git(self.ana, "ls-tree", "-r", "--name-only", "origin/main"))
        self.clean(self.ana)

    def test_keys_and_rubbish_in_the_folder_of_the_app_are_ignored(self):
        with open(os.path.join(ROOT, ".gitignore"), encoding="utf-8") as f:
            self.put(".gitignore", f.read())
        for path, ignored in (("web/public/.env", True), ("web/public/.DS_Store", True), ("web/public/a/film.mp4", False), ("web/public/logo.png", False), ("calls/a.mp4", True)):
            r = subprocess.run(["git", "check-ignore", "-q", path], cwd=self.ana, env=ENV)
            self.assertEqual(0 if ignored else 1, r.returncode, path)

    def test_a_page_that_is_wrong_stays_and_the_one_that_links_to_it_too(self):
        self.note()
        self.put("notes/bad.md", "no header")
        self.put("notes/other.md", HEAD + "\nSee [it](bad.md).\n")
        self.put("notes/good.md", HEAD + "\nFine.\n")
        said = self.save(self.ana, code=1)
        self.assertIn("Saved to main.", said)
        self.assertRegex(said, r"(?s)STAYED HERE.*notes/bad\.md: the header lacks title.*notes/other\.md links to bad\.md")
        self.assertIn("A line", self.main("crm/interactions.csv"))
        self.assertIn("Fine.", self.main("notes/good.md"))
        self.assertNotIn("no header", self.main("notes/bad.md"))
        self.assertIn("not saved", self.hook("stop", self.ana))  # it is still to do
        self.put("notes/bad.md", HEAD + "\nNow it is right.\n")
        self.assertNotIn("STAYED", self.save(self.ana))
        self.assertIn("See [it]", self.main("notes/other.md"))
        self.clean(self.ana)

    def test_a_page_of_before_that_is_wrong_now_stays_as_it_was_for_the_others(self):
        self.put("notes/a.md", HEAD + "\nBefore.\n")
        self.save(self.ana)
        self.put("notes/a.md", HEAD + "\nAfter. [x](gone.md)\n")
        self.git(self.ana, "add", "-A")  # an agent that did half of it by hand
        self.note()
        self.assertIn("STAYED HERE", self.save(self.ana, code=1))
        self.assertIn("Before.", self.main("notes/a.md"))
        self.assertIn("A line", self.main("crm/interactions.csv"))
        self.assertIn("After.", self.text(self.ana, "notes/a.md"))

    def test_what_git_or_github_would_not_take_stays(self):
        self.put("plans/x/readme.txt", "x")
        run(os.path.join(self.ana, "plans/x"), "git", "init", "-q")
        big = os.path.join(self.ana, "notes/film.bin")
        os.makedirs(os.path.dirname(big), exist_ok=True)
        with open(big, "wb") as f:
            f.truncate(101 * 1000 * 1000)
        self.note()
        said = self.save(self.ana, code=1)
        self.assertIn("plans/x is another git repository", said)
        self.assertIn("notes/film.bin has 101 MB", said)
        self.assertIn("Saved to main.", said)
        self.assertIn("A line", self.main("crm/interactions.csv"))
        self.assertEqual("", self.git(self.ana, "ls-tree", "-r", "origin/main", "plans", "notes"))

    def test_a_key_stays_and_never_travels(self):
        self.note()
        self.put("notes/k.md", HEAD + "ghp_" + "a1" * 20)
        said = self.save(self.ana, code=1)
        self.assertIn("looks like a key of GitHub", said)
        self.assertIn("A line", self.main("crm/interactions.csv"))
        self.assertEqual("", self.git(self.ana, "log", "--all", "--format=%h", "-S", "ghp_a1a1"))

    def test_a_table_that_is_wrong_still_stops_it_whole_and_says_everything(self):
        self.add(self.ana, "crm/interactions.csv", "I0003,no day,C0001,P0001,email,in,Hi,ana")
        self.put("notes/bad.md", "no header")
        said = self.save(self.ana, code=1)
        self.assertIn("NOT SAVED. Fix the list above", said)
        self.assertIn("bad date", said)
        self.assertIn("header lacks title", said)
        self.assertNotIn("STAYED", said)

    def test_it_never_ends_without_a_word(self):
        self.note()
        with open(os.path.join(self.ana, ".git/hooks/pre-commit"), "w", encoding="utf-8", newline="\n") as f:
            f.write("#!/bin/sh\nexit 1\n")
        os.chmod(os.path.join(self.ana, ".git/hooks/pre-commit"), 0o755)
        self.assertIn("NOT SAVED. Git did not take the commit. It did not say why", self.save(self.ana, code=1))
        os.remove(os.path.join(self.ana, ".git/hooks/pre-commit"))
        open(os.path.join(self.ana, ".git/index.lock"), "w").close()  # git add stops
        self.assertIn("NOT SAVED. Something went wrong at line", self.save(self.ana, code=None))

    def test_when_theirs_cannot_come_in_it_does_not_say_that_two_people_changed_a_line(self):
        self.by_force("notes/theirs.md", HEAD + "\nTheirs.\n")
        self.note()
        with open(os.path.join(self.ana, ".git/hooks/pre-merge-commit"), "w", encoding="utf-8", newline="\n") as f:
            f.write("#!/bin/sh\necho no room on the disk\nexit 1\n")
        os.chmod(os.path.join(self.ana, ".git/hooks/pre-merge-commit"), 0o755)
        said = self.save(self.ana, code=None)
        self.assertNotIn("Two people changed the same line", said)


with open(os.path.join(ROOT, "tests/spreadsheets.json"), encoding="utf-8") as f:
    SHEETS = json.load(f)  # web/tests/spreadsheets.test.ts reads the same ones


class Spreadsheets(Odd):
    """A table that somebody opened in Excel and saved. Nothing loses its id, whatever the country of the computer."""

    def test_each_way_of_saving_says_the_same(self):
        import common
        for sheet in SHEETS["saved_by"]:
            header, rows = common.parse(sheet["text"])
            self.assertEqual(SHEETS["rows"], [[c.replace("\r\n", "\n") for c in r] for r in [header, *rows]], sheet["name"])

    def test_a_row_is_added_and_changed_and_keeps_its_id(self):
        path = "crm/interactions.csv"
        for sheet in SHEETS["saved_by"]:
            text = sheet["text"]
            self.put(path, text)
            code = ("import sys; sys.path.insert(0, 'scripts'); import common; print(common.add_row(%r, {'summary': 'New', 'by': 'ana'})); "
                    "common.edit_row(%r, 'I0002', {'summary': 'Changed'}); common.need_columns(%r, ['translation'])" % (path, path, path))
            self.assertEqual("I0006\n", run(self.ana, sys.executable, "-c", code), sheet["name"])
            self.assertFalse(self.bytes(path).startswith(b"\xef\xbb\xbf"))
            import common
            header, rows = common.parse(self.text(self.ana, path))
            self.assertEqual("interaction_id,date,company_id,summary,by,translation", ",".join(header), sheet["name"])
            self.assertEqual(["I0001", "I0002", "I0003", "I0004", "I0005", "I0006"], [r[0] for r in rows], sheet["name"])
            self.assertEqual(["Changed", "Señora Peña, año nuevo", "New"], [rows[n][3] for n in (1, 2, 5)], sheet["name"])

    def test_what_nobody_can_read_is_refused_before_anything_is_written(self):
        path = "crm/interactions.csv"
        for sheet in SHEETS["broken"]:
            self.put(path, sheet["text"])
            for call in ("common.add_row(%r, {})", "common.edit_row(%r, 'I0002', {'by': 'ben'})"):
                said = run(self.ana, sys.executable, "-c", "import sys; sys.path.insert(0, 'scripts'); import common; " + call % path, code=1)
                self.assertIn(path, said)
                self.assertNotIn("Traceback", said)
                self.assertEqual(sheet["text"].encode(), self.bytes(path), sheet["name"])
        self.put(path, self.text(self.ben, path).replace("Price is fine", "Está bien").encode("cp1252"))
        said = self.crm("log", "--company", "C0001", "--channel", "call", "--by", "ana", "--direction", "in", "Hi", code=1)
        self.assertIn("crm/interactions.csv", said)
        self.assertNotIn("Traceback", said)

    def test_a_save_writes_it_again_as_the_others_are_and_joins_it(self):
        path = "crm/interactions.csv"
        self.edit(self.ben, path, "Price is fine", "Price is very fine")
        self.save(self.ben)
        self.put(path, "\ufeff" + self.text(self.ana, path).replace(",", ";").replace("\n", "\r\n"))
        said = self.save(self.ana)
        self.assertIn("saved by a spreadsheet", said)
        self.assertTrue(self.main(path).startswith("interaction_id,date,"))
        self.assertIn("Price is very fine", self.main(path))
        self.assertIn("the export", self.main(path))

    def test_dates_that_a_spreadsheet_changed_are_one_line(self):
        path = "crm/follow-ups.csv"
        self.put(path, re.sub(r"2027-(\d\d)-(\d\d)", r"\2/\1/2027", self.text(self.ana, path)))
        said = self.script("validate", code=1)
        self.assertIn("crm/follow-ups.csv: 5 dates in due are written like 15/01/2027, and a spreadsheet did that", said)
        self.assertNotIn("F0002", said)

    def test_a_list_from_excel_comes_in(self):
        for text in ("\ufeffname;country;website\r\nAlder Grill;Spain;alder.example\r\n", "name,country,website\nAlder Grill,Spain,alder.example\n"):
            self.put("list.csv", text)
            self.assertIn("Alder Grill", self.script("facts", "import", "list.csv", "--source", "a list", "--sure", "reported", "--by", "ana"))
        self.put("list.csv", "name;country\r\nPeñón;España\r\n".encode("cp1252"))
        self.assertIn("CSV UTF-8", self.script("facts", "import", "list.csv", "--source", "a list", "--sure", "reported", "--by", "ana", code=1))


DAMAGE = {
    "no column": ("crm/companies.csv", lambda t: re.sub(r"(?m)^(company_id|C\d+),", "", t), "crm/companies.csv"),
    "a short row": ("crm/interactions.csv", lambda t: t + "I0009\n", "I0009"),
    "no stage": ("crm/deals.csv", lambda t: t.replace("name,stage,", "name,step,"), "crm/deals.csv: missing column stage"),
    "a comma": ("brain.json", lambda t: t.replace(",", ",,", 1), "brain.json cannot be read"),
    "a list": ("brain.json", lambda t: "[]", "brain.json has to be an object"),
    "no settings": ("brain.json", lambda t: None, "brain.json is not there"),
    "no routines": ("routines/routines.json", lambda t: "null", ""),
    "the market": ("playbooks/market.json", lambda t: "{,", "playbooks/market.json cannot be read"),
    "the rules": ("playbooks/guard.json", lambda t: "[,", ""),
}


class Damaged(Odd):
    """A table or a settings file with a mistake gives a sentence, and a hook never stops the work of a person."""

    def test_every_command_and_hook_says_it_in_a_sentence(self):
        commands = (("validate",), ("crm", "show", "C0001"), ("crm", "check"), ("radar",), ("routines", "check"), ("market", "next"), ("deals", "D0001"), ("ways",), ("money",))
        hooks = {"session_start": {}, "context": {"prompt": "How is Northwind, and the price?"}, "stop": {}, "others": {"prompt": "x"}, "pre_tool": {"tool_input": {"command": "ls"}},
                 "ways_for": {"tool_name": "Bash", "tool_input": {"command": "python3 scripts/crm.py show C0001"}}, "paid_tool": {"tool_name": "x"}}
        for name, (path, change, sentence) in DAMAGE.items():
            was = self.text(self.ana, path) if os.path.exists(os.path.join(self.ana, path)) else ""
            now = change(was)
            if now is None:
                os.remove(os.path.join(self.ana, path))
            else:
                self.put(path, now)
            with self.subTest(name):
                self.assertIn(sentence, self.script("validate", code=None))
                for c in commands:
                    out = self.script(*c, code=None)
                    self.assertNotIn("It fell in", out, (name, c))
                for h, data in hooks.items():
                    out = self.hook(h, self.ana, session_id="s", **data)  # it ends well, or run() says so
                    self.assertNotIn("Traceback", out, (name, h))
                    self.assertTrue(h == "others" or "hook failed" not in out, (name, h, out))  # that one runs behind, and says it in one line
                    if h == "session_start" and path.endswith(".csv"):
                        self.assertIn("SESSION OF Ana", out)  # the rest of it is there
            self.put(path, was) if was else os.remove(os.path.join(self.ana, path))

    def test_the_gate_of_a_paid_tool_does_not_open_with_a_comma(self):
        self.put("settings/tools.json", json.dumps([{"id": "fire", "name": "Fire", "gate": {"on": True, "tools": ["mcp__fire__"]}}]))
        self.git(self.ana, "add", "-A")
        self.git(self.ana, "commit", "-qm", "x")
        self.assertIn("deny", self.hook("paid_tool", self.ana, tool_name="mcp__fire__go", session_id="s"))
        self.put("settings/tools.json", "[{,")
        self.assertIn("deny", self.hook("paid_tool", self.ana, tool_name="mcp__fire__go", session_id="s"))


class WrongWords(Odd):
    """A command with words that say nothing refuses them, in a sentence, and writes nothing."""

    def refused(self, says, *command):
        before = self.git(self.ana, "status", "--porcelain")
        out = run(self.ana, sys.executable, "scripts/%s.py" % command[0], *command[1:], code=None)
        self.assertRegex(out, says, command)
        self.assertNotIn("Traceback", out, command)
        self.assertNotIn("It fell in", out, command)
        self.assertEqual(before, self.git(self.ana, "status", "--porcelain"), command)

    def test_files_that_are_not_there_or_are_something_else(self):
        self.refused("nofile.json cannot be opened", "capture", "nofile.json", "--by", "ana")
        self.refused("not a list in JSON", "capture", "STATE.md", "--by", "ana")
        self.refused("nofile.jpg cannot be opened", "pages", "put", "nofile.jpg", "STATE.md")
        self.refused("nofile.csv cannot be opened", "facts", "import", "nofile.csv", "--source", "x", "--sure", "told", "--by", "ana")
        self.refused("nofile is not there", "guard", "--file", "nofile")
        self.refused("no draft I9999", "guard", "--draft", "I9999")

    def test_days_and_numbers(self):
        self.assertNotIn("Traceback", self.script("radar", "--days", "99999999"))
        self.refused("2027-02-30' is not a day", "catch_up", "ana", "--since", "2027-02-30")
        self.refused("has not come yet", "crm", "log", "--company", "C0001", "--channel", "call", "--by", "ana", "--direction", "in", "--date", "2099-01-01", "Hi")
        self.refused("15 digits", "crm", "move", "D0001", "lead", "--value", "1" * 20)
        self.refused("15 digits", "crm", "deal", "C0001", "Big", "--by", "ana", "--value", "1" * 20)

    def test_what_says_nothing(self):
        self.refused("needs a name for the deal", "crm", "deal", "C0001", " ", "--by", "ana")
        self.refused("what there is to do", "crm", "task", "ana", "", "--from", "ana")
        self.refused("needs a title", "pages", "new", "", "--by", "ana")
        self.refused("word as it is heard", "recordings", "spell", "", "")
        self.refused("why they left|not one customer", "accounts", "left", "C0001", "--why", "")
        self.refused("not an email", "settings", "person", "add", "Eva Ruiz", "--email", "notanemail")
        self.put("notes/a.md", HEAD + "\nA.\n")
        self.refused("needs a title", "pages", "rename", "notes/a.md", "")

    def test_somebody_who_is_not_there(self):
        self.refused("no person 'nobody'", "radar", "--owner", "nobody")
        self.refused("There is no company C9999", "market", "alike", "C9999")
        self.refused("P0002 Tomás Peña is of C0002, and not of C0001", "crm", "log", "--company", "C0001", "--person", "P0002", "--channel", "call", "--by", "ana", "--direction", "in", "Hi")
        self.refused("--kind is one of", "crm", "move", "D0001", "lost", "--reason", "x", "--kind", "Nope")

    def test_a_very_long_name_gives_a_file_that_every_computer_can_have(self):
        long = "long " * 58
        self.script("tables", "new", long, "--column", "Name:text")
        self.script("campaign", "new", long, "--sender", "ana")
        self.save(self.ana)
        for path in self.git(self.ana, "ls-tree", "-r", "--name-only", "origin/main").split("\n"):
            self.assertLess(max(len(p.encode()) for p in path.split("/")), 120, path)

    def test_a_campaign_with_a_name_in_another_alphabet(self):
        for n, folder in enumerate(("2027-01-20-campaign", "2027-01-20-campaign-2")):
            self.assertIn("campaigns/" + folder, self.script("campaign", "new", "春季走访", "--sender", "ana"))
            self.assertIn("title: 春季走访", self.text(self.ana, "campaigns/%s/README.md" % folder))
        self.refused("It needs a name", "campaign", "new", "!!", "--sender", "ana")

    def test_a_row_with_a_cell_too_many_is_said(self):
        self.script("tables", "new", "Samples", "--column", "Name:text", "--column", "Place:text")
        self.assertIn("Row 2 has more cells", self.script("tables", "fill", "Samples", stdin="Name,Place\nOne,Vigo, near the sea\n", code=1))


if __name__ == "__main__":
    unittest.main()
