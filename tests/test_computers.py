"""The same on every computer: the letters, the time zones, the line ends and the oldest Python. What Windows does is imitated here, and
.github/workflows/test.yml runs every test on Linux, macOS and Windows."""
import ast
import datetime
import glob
import json
import os
import re
import subprocess
import sys
import unittest
import zoneinfo
from unittest import mock

import test_brain
from test_brain import ENV, ROOT, run

sys.path.insert(0, os.path.join(ROOT, "scripts"))
import common  # noqa: E402
import zones  # noqa: E402

CODE = sorted(glob.glob(os.path.join(ROOT, "scripts/**/*.py"), recursive=True) + glob.glob(os.path.join(ROOT, ".claude/hooks/*.py")))
UTC, HOUR = datetime.timezone.utc, datetime.timedelta(hours=1)


class Letters(unittest.TestCase):
    """Python in Windows reads and writes in the letters of the country unless somebody says something else."""
    setUp = test_brain.Brain.setUp
    for name in ("sign", "save", "text", "add"):
        locals()[name] = getattr(test_brain.Brain, name)
    del name

    def poor(self, *cmd, stdin="", letters="cp1252"):
        """Run it as in a Windows of western Europe, and with no help from the settings of Claude Code."""
        env = {k: v for k, v in ENV.items() if k not in ("PYTHONUTF8", "LANG")}
        env.update(LC_ALL="C", PYTHONUTF8="0", PYTHONCOERCECLOCALE="0", PYTHONIOENCODING=letters)
        r = subprocess.run([sys.executable, *cmd], cwd=self.ana, env=env, input=stdin.encode("utf-8"), capture_output=True)
        self.assertEqual(0, r.returncode, r.stderr.decode("utf-8", "replace"))
        return r.stdout.decode("utf-8")

    def test_names_with_other_letters(self):
        self.add(self.ana, "crm/people.csv", "P0004,Łukasz Żółty,,C0001,Buyer,,,,Prefers 日本 and “quotes”")
        for letters in ("cp1252", "ascii"):
            said = self.poor(".claude/hooks/context.py", stdin=json.dumps({"prompt": "Łukasz Żółty called"}, ensure_ascii=False), letters=letters)
            self.assertIn("Łukasz Żółty", said)
            self.assertIn("Łukasz Żółty", self.poor("scripts/crm.py", "show", "P0004", letters=letters))
            self.assertIn("OK", self.poor("scripts/validate.py", letters=letters))
            self.poor("scripts/crm.py", "log", "--person", "P0004", "--channel", "call", "--by", "ana", "--direction", "in", stdin="Mañana llega Żółty", letters=letters)
        self.assertEqual(2, self.text(self.ana, "crm/interactions.csv").count("Mañana llega Żółty"))
        self.assertIn("SESSION OF Ana", self.poor(".claude/hooks/session_start.py", stdin="{}"))

    @unittest.skipIf(sys.version_info < (3, 10), "this Python does not say it")
    def test_nothing_is_opened_without_saying_the_letters(self):
        env = {**ENV, "PYTHONWARNDEFAULTENCODING": "1", "PYTHONWARNINGS": "error::EncodingWarning"}
        for cmd, stdin in ((("scripts/validate.py",), ""), (("scripts/crm.py", "show", "Kestrel"), ""), (("scripts/crm.py", "check"), ""), (("scripts/radar.py",), ""),
                           (("scripts/routines.py", "check"), ""), (("scripts/environment.py", "check"), ""), ((".claude/hooks/session_start.py",), "{}"),
                           ((".claude/hooks/context.py",), '{"prompt": "Kestrel called"}'), ((".claude/hooks/stop.py",), "{}")):
            r = subprocess.run([sys.executable, *cmd], cwd=self.ana, env=env, input=stdin, capture_output=True, text=True, encoding="utf-8")
            self.assertNotIn("EncodingWarning", r.stdout + r.stderr, cmd)

    def test_the_letters_are_said_in_the_code(self):
        """The same without running it: every file that is opened as text, and every program whose answer is read as text."""
        for path in CODE:
            with open(path, encoding="utf-8") as f:
                calls = [n for n in ast.walk(ast.parse(f.read())) if isinstance(n, ast.Call)]
            for c in calls:
                said = {k.arg: getattr(k.value, "value", None) for k in c.keywords}
                mode = getattr(c.args[1], "value", "") if len(c.args) > 1 else said.get("mode") or ""
                opens = isinstance(c.func, ast.Name) and c.func.id == "open" and "b" not in str(mode)
                if opens or said.get("text") is True:
                    self.assertIn("encoding", said, "%s, line %d" % (os.path.relpath(path, ROOT), c.lineno))
                if opens and any(m in str(mode) for m in "wax+"):  # or Windows ends each line with one letter more, and Git and bash read it as part of a name
                    self.assertIn("newline", {k.arg for k in c.keywords}, "%s, line %d" % (os.path.relpath(path, ROOT), c.lineno))

    def test_a_document_with_the_line_ends_of_windows(self):
        with open(os.path.join(self.ana, "notes.tmp"), "wb") as f:
            f.write(b"---\r\ntitle: T\r\nupdated: 2027-01-20\r\nsource: test\r\nstatus: live\r\n---\r\nHello\r\n")
        os.makedirs(os.path.join(self.ana, "notes"), exist_ok=True)
        os.replace(os.path.join(self.ana, "notes.tmp"), os.path.join(self.ana, "notes/win.md"))
        with open(os.path.join(self.ana, "crm/companies.csv"), "rb") as f:
            table = f.read()
        with open(os.path.join(self.ana, "crm/companies.csv"), "wb") as f:  # a spreadsheet saves it like this
            f.write(table.replace(b"\n", b"\r\n") + b"C0003,Windows Farm,,farm,Spain,,,,,\r\n")
        self.save(self.ana)
        there = subprocess.run(["git", "show", "origin/main:notes/win.md"], cwd=self.ana, capture_output=True).stdout
        self.assertNotIn(b"\r", there)
        self.assertEqual("C0003", next(r for r in csv_of(self.ana) if "Windows Farm" in r)[0])


def csv_of(where):
    with open(os.path.join(where, "crm/companies.csv"), encoding="utf-8", newline="") as f:
        return common.parse(f.read())[1]


class Zones(unittest.TestCase):
    def setUp(self):
        with open(os.path.join(ROOT, "scripts/data/zones.json"), encoding="utf-8") as f:
            self.rules = json.load(f)
        try:
            zoneinfo.ZoneInfo("Europe/Madrid")
        except zoneinfo.ZoneInfoNotFoundError:
            self.skipTest("this computer has no list to compare with")

    def test_ours_says_the_same_as_the_list_of_the_computer(self):
        """Every place, every half hour around each change of the clock in the next years, and one day of each month.

        A few may differ: countries change their rule, and the list of this computer can be older or newer than ours.
        """
        def same(name):
            theirs, mine = zoneinfo.ZoneInfo(name), zones.ours(name)
            hours = {datetime.datetime(y, m, 15, 11, 30, tzinfo=UTC) for y in (2027, 2031) for m in range(1, 13)}
            for change in (c for y in (2027, 2028, 2030) for c in mine.changes(y)) if mine.rules else ():
                hours |= {change.replace(tzinfo=UTC) - mine.winter + n * HOUR / 2 for n in range(-8, 9)}
            for h in hours:
                a, b = h.astimezone(theirs), h.astimezone(mine)
                if (a.replace(tzinfo=None), a.fold, a.utcoffset(), a.tzname()) != (b.replace(tzinfo=None), b.fold, b.utcoffset(), b.tzname()):
                    return False
                for fold in (0, 1):  # also the hour that does not exist and the one that comes twice
                    wall = [h.replace(tzinfo=z, fold=fold).utcoffset() for z in (theirs, mine)]
                    if wall[0] != wall[1]:
                        return False
            return True
        there = [n for n in self.rules if n in zoneinfo.available_timezones()]
        self.assertGreater(len(there), 400)
        different = [n for n in there if not same(n)]
        self.assertLess(len(different), 10, "the rules have changed. Run python3 release/zones.py: %s" % different)
        self.assertFalse({"Europe/Madrid", "Europe/London", "America/New_York", "Australia/Sydney", "Asia/Kolkata", "America/Santiago"} & set(different))

    def test_a_computer_without_a_list(self):
        def nothing(name):
            raise zoneinfo.ZoneInfoNotFoundError(name)
        with mock.patch.object(zones.zoneinfo, "ZoneInfo", nothing), mock.patch.dict(zones.KEPT, clear=True):
            import validate
            self.assertTrue(validate.is_zone("Europe/Madrid"))
            self.assertFalse(validate.is_zone("Europe/Atlantis"))
            at = datetime.datetime(2027, 7, 1, 9, tzinfo=common.zone("Europe/Madrid"))
            self.assertEqual("08:00", at.astimezone(common.zone("Europe/London")).strftime("%H:%M"))
            with self.assertRaises(SystemExit):
                common.zone("Europe/Atlantis")


class Old(unittest.TestCase):
    """Python 3.9 is the oldest one that we say. The workflow runs it. This finds what is easy to find before that."""
    LATER = re.compile(r"\bdatetime\.UTC\b|\bpairwise\(|zip\([^\n]*strict=|\bimport tomllib|\bexcept\*|hashlib\.file_digest|\.walk\(top_down|itertools\.batched")

    def test_nothing_newer_than_python_39(self):
        for path in CODE + glob.glob(os.path.join(ROOT, "tests/*.py")):
            with open(path, encoding="utf-8") as f:
                text = f.read()
            tree = ast.parse(text, path, feature_version=(3, 9))
            self.assertFalse([n for n in ast.walk(tree) if type(n).__name__ in ("Match", "TryStar")], path)
            if not path.endswith("test_computers.py"):
                self.assertNotRegex(text, self.LATER, path)

    def test_bash_is_the_one_of_git(self):
        if os.name != "nt":
            self.assertEqual("bash", common.bash())
        else:
            self.assertRegex(common.bash().lower(), r"git.*bin.bash\.exe$")
        self.assertIn("version", run(ROOT, common.bash(), "--version"))


if __name__ == "__main__":
    unittest.main()
