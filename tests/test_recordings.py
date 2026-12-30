"""Recorded calls: their text, their translation and their notes. Nothing is installed and nobody is called."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tests"))
from test_brain import ENV, FILES, engine, run  # noqa: E402

HEAD = "---\ntitle: %s\nupdated: 2027-01-20\nsource: test\nstatus: %s\n%s---\n\n"
CALL = "archive/2027-01-18-transcript-northwind.md"
SPANISH = HEAD % ("Transcript, Northwind", "archived", "company: C0001\nlanguage: es\n") + "## Turn by turn\n\n**[00:02] Ana Ruiz:** Buenos días.\n\n**[00:09] Marta Lind:** Hola.\n"


class Recordings(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, True)
        engine(self.dir)
        run(self.dir, "git", "init", "-q", "-b", "main")
        self.write(CALL, SPANISH)

    def write(self, path, text):
        full = os.path.join(self.dir, path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8") as f:
            f.write(text)

    def py(self, *args, code=0, stdin=""):
        return run(self.dir, sys.executable, *args, code=code, stdin=stdin)

    def test_a_call_waits_for_its_notes_until_a_meeting_names_it(self):
        said = self.py("scripts/recordings.py", "pending")
        self.assertIn("NO NOTES YET", said)
        self.assertIn("It would be archive/2027-01-18-transcript-northwind.en.md", said)
        self.write(CALL.replace(".md", ".en.md"), SPANISH.replace("Buenos días", "Good morning").replace("language: es", "language: en"))
        self.write("meetings/2027-01-18-northwind-prices.md", HEAD % ("Northwind", "live", "spoken_in: es\n") + "## What was said\n\nPrices. [The transcript](../archive/2027-01-18-transcript-northwind.md).\n")
        self.assertIn("Every recorded call has its notes.", self.py("scripts/recordings.py", "pending"))
        self.assertIn("Notes in meetings/2027-01-18-northwind-prices.md", self.py("scripts/recordings.py"))
        self.assertIn("OK", self.py("scripts/validate.py"))

    def test_a_translation_that_lost_a_turn_is_refused(self):
        self.write(CALL.replace(".md", ".en.md"), SPANISH.split("**[00:09]")[0])
        self.assertIn("does not have the same turns", self.py("scripts/validate.py", code=1))

    def test_a_recording_does_not_enter(self):
        self.write("notes/call.webm", "x")
        self.assertNotIn("call.webm", run(self.dir, "git", "status", "--short", "-uall"))  # .gitignore
        run(self.dir, "git", "add", "-f", "notes/call.webm")
        self.assertIn("is a recording. Only its text is saved here", self.py("scripts/validate.py", code=1))

    def test_the_language_and_the_way_of_the_company(self):
        for change, said in (({"language": "french"}, "language"), ({"transcribe": "somewhere"}, "recordings become text with"), ({"language": "fr", "transcribe": "computer"}, None)):
            self.write("brain.json", json.dumps({**json.loads(FILES["brain.json"]), **change}))
            out = self.py("scripts/validate.py", code=1 if said else 0)
            self.assertIn(said or "OK", out)

    def test_the_translation_of_a_message_has_its_own_column(self):
        self.py("scripts/crm.py", "draft", "--person", "P0001", "--channel", "email", "--by", "ana", "--translation", "Good morning Marta.\n\nHere are the prices.", stdin="Buenos días Marta.\n\nAquí van los precios.")
        with open(os.path.join(self.dir, "crm/interactions.csv"), encoding="utf-8") as f:
            rows = f.read().strip().splitlines()
        self.assertTrue(rows[0].endswith(",translation"))
        self.assertIn("Good morning Marta. / Here are the prices.", rows[-1])
        self.assertIn("Translated: «Good morning Marta.", self.py("scripts/crm.py", "show", "Marta Lind"))
        self.assertIn("OK", self.py("scripts/validate.py"))

    def test_the_round_of_a_call(self):
        self.write("meetings/2027-01-02-lind-first-call.md", "---\ntitle: First call\nupdated: 2027-01-02\nsource: ana\nstatus: live\n---\n\n# First call\n\nMarta Lind (P0001, C0001).\n\n## Questions\n\n- [x] Who decides? (00:12)\n- [ ] When do you need them?\n\n## What was said\n\n- \"The freezer is too small.\"\n\n## Not answered\n\n- The size of the door.\n")
        out = self.py("scripts/recordings.py", "before", "C0001")
        self.assertIn("meetings/2027-01-02-lind-first-call.md\n  - When do you need them?\n  - The size of the door.", out)
        self.assertIn("2027-01-02", self.py("scripts/recordings.py", "said", "freezer small"))
        self.assertIn("freezer", self.py("scripts/recordings.py", "asked"))
        self.assertIn("Nobody said it", self.py("scripts/recordings.py", "said", "helicopter"))
        self.py("scripts/recordings.py", "spell", "Marta Lint", "Marta Lind", "--by", "ana")
        self.assertIn("already written", self.py("scripts/recordings.py", "spell", "marta lint", "Other", code=1))
        self.assertIn("OK", self.py("scripts/validate.py"))

    def test_the_tool_says_what_is_missing_and_sends_nothing(self):
        env = {**ENV, "BRAIN_CACHE": os.path.join(self.dir, "none")}
        ask = lambda *a: subprocess.run([sys.executable, "scripts/tools/transcribe.py", *a], cwd=self.dir, env=env, capture_output=True, text=True)
        self.write("sound/memo.wav", "x")
        self.assertIn("There is no file", ask("nothing.wav").stderr)
        self.assertIn("Add --date", ask("sound/memo.wav", "--company", "C0001").stderr)
        r = ask("sound/memo.wav")
        self.assertNotEqual(0, r.returncode)
        self.assertIn("install.py transcription", r.stdout + r.stderr)

    def test_who_was_speaking_in_each_word(self):
        code = ("import sys; sys.path[:0]=['scripts','scripts/tools']; import transcribe as t; f=[(0,2,0),(2.4,5,1)]; "
                "print([t.speaker_at(*w,f,0) for w in ((0.5,1),(1.9,2.9),(2.2,2.35),(9,9.5))], t.speaker_at(1,2,[],3))")
        self.assertEqual("[0, 1, 1, 0] 3", self.py("-c", code).strip())


if __name__ == "__main__":
    unittest.main()
