"""The answer first and the saving behind, and what is kept so that nobody waits: it must say the same as without keeping it."""
import json
import os
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

import test_brain
from test_brain import ENV, ROOT, run

sys.path.insert(0, os.path.join(ROOT, "scripts"))
import common  # noqa: E402

PROMPTS = ("Marta says that Kestrel wants the export", "Tomás Peña called about the price", "I spoke to Marta Ruiz", "what do we know of NW?",
           "write to C0002", "discounts for the export", "tom pena and marta lind", "nothing here", "ñandú")


class Two(unittest.TestCase):
    """Ana and Ben, as in test_brain, without repeating its tests."""
    setUp = test_brain.Brain.setUp
    for name in ("sign", "text", "add", "edit", "save", "hook", "crm"):
        locals()[name] = getattr(test_brain.Brain, name)
    del name


class Kept(Two):
    def ask(self, prompt):
        return self.hook("context", {"prompt": prompt})

    def test_the_same_with_and_without(self):
        self.add(self.ana, "crm/people.csv", "P0004,Marta Free,,,Advisor,olga@example.org,,,No company")
        git = os.path.join(self.ana, ".git")
        for prompt in PROMPTS:
            self.ask(prompt)  # everything is kept now
            kept = self.ask(prompt)
            for name in os.listdir(git):
                if name.startswith("brain-"):
                    os.remove(os.path.join(git, name))
            self.assertEqual(kept, self.ask(prompt), prompt)
        self.assertIn("P0003", self.ask("Marta said yes"))

    def test_names_of_other_alphabets(self):
        """Without spaces around them, as in Chinese, or with another end, as in Russian."""
        for row in ("C0011,北京凯宏贸易有限公司,凯宏;Kaihong,customer,China,,,A,,", "C0012,Haas 自动化,,customer,China,,,A,,", "C0013,Северсталь,,customer,Russia,,,A,,", "C0014,株式会社ヤマト,,customer,Japan,,,A,,"):
            self.add(self.ana, "crm/companies.csv", row)
        for row in ("P0011,王伟,王总,C0011,Buyer,,,,", "P0012,李 娜,,C0011,Buyer,,,,", "P0013,Иван Петров,,C0013,Buyer,,,,", "P0014,Максим Орлов,,C0013,Buyer,,,,", "P0015,Андрей Белый,,C0014,Buyer,,,,"):
            self.add(self.ana, "crm/people.csv", row)
        for prompt, yes, no in (
                ("明天和北京凯宏贸易有限公司开会", "C0011", "C0012"), ("凯宏说价格太高了", "C0011", "C0014"), ("王总今天打电话了", "P0011", "P0012"), ("联系王伟，发报价", "P0011", "P0012"),
                ("联系Haas自动化公司", "C0012", "C0014"), ("和李娜见面", "P0012", "P0011"), ("ヤマトではなく株式会社ヤマトの件", "C0014", "C0012"),
                ("позвонил Ивану Петрову", "P0013", "P0014"), ("договорились с Иваном", "P0013", "P0015"), ("цена для Северстали", "C0013", "C0011"), ("Северсталь ответила", "C0013", "C0011"),
                ("письмо Максиму Орлову", "P0014", "P0013"), ("жду Андрея", "P0015", "P0013"), ("тому, кто спросит", "", "P001"), ("明天开会", "", "C001")):
            said = run(self.ana, sys.executable, "-c", "import sys; sys.path.insert(0, 'scripts'); from common import named; c, p, d = named(sys.argv[1]); print([r['company_id'] for r in c], [r['person_id'] + ' ' for r in p], d)", prompt)
            self.assertIn(yes, said, prompt)
            self.assertNotIn(no, said, prompt)

    @unittest.skipIf(os.name == "nt", "Windows does not say that a file changed when its old date is put back")
    def test_a_change_is_seen_at_once(self):
        time.sleep(0.15)
        self.assertNotIn("Zephyr", self.ask("Zephyr called"))
        self.assertIn("C0001 Northwind", self.ask("Northwind called"))
        path = os.path.join(self.ana, "crm/companies.csv")
        before = os.stat(path)
        self.edit(self.ana, "crm/companies.csv", "Northwind", "Zephyrine")
        os.utime(path, ns=(before.st_atime_ns, before.st_mtime_ns))  # the same size and the same date
        self.assertIn("C0001 Zephyrine", self.ask("Zephyrine called"))
        self.assertNotIn("C0001", self.ask("Northwind called"))
        os.remove(os.path.join(self.ana, "context/lessons.md"))
        self.assertNotIn("lessons.md", self.ask("Kestrel export"))

    def test_what_is_kept_can_be_broken(self):
        self.ask("Northwind")
        for name in ("brain-documents.json", "brain-names.json"):
            with open(os.path.join(self.ana, ".git", name), "w") as f:
                f.write('{"code": 1')
        self.assertIn("C0001 Northwind", self.ask("Northwind called"))
        self.assertEqual("", run(self.ana, "git", "status", "--porcelain"))

    def test_in_a_worktree(self):
        other = os.path.join(self.tmp, "other")
        run(self.ana, "git", "worktree", "add", "-q", other, "-b", "other")
        self.assertIn("C0001 Northwind", run(other, sys.executable, ".claude/hooks/context.py", stdin=json.dumps({"prompt": "Northwind called"})))
        self.assertIn("brain-names.json", os.listdir(os.path.join(self.ana, ".git", "worktrees", "other")))


class Look(Two):
    def test_one_look_is_enough(self):
        self.edit(self.ana, "crm/people.csv", "Tom Pena,C0002,Buyer,,", "Tom Pena,C0002,Buyer,tomas@example.com,")
        self.add(self.ana, "crm/people.csv", "P0004,Olga Free,,,Advisor,olga@example.org,,,No company")
        self.add(self.ana, "crm/interactions.csv", "I0003,2027-01-19,,P0004,call,in,Knows a buyer,ana")
        with open(os.path.join(self.ana, "crm/do-not-contact.csv"), "w") as f:
            f.write("address,date,reason,source\nexample.org,2027-01-02,She asked us not to,I0003\n")
        said = self.crm("show", "Olga Free")
        self.assertIn("DO NOT WRITE TO THEM. 2027-01-02, «She asked us not to»", said)
        self.assertIn("I0003 2027-01-19 call in: «Knows a buyer»", said)
        said = self.crm("show", "tomas@example.com")
        for part in ("C0002 Kestrel", "P0002 Tomás", "FOLLOW-UP F0002", "I0002 2027-01-12 email draft"):
            self.assertIn(part, said)
        self.assertIn("P0002", self.crm("find", "tomas@"))


class Behind(Two):
    """The Stop hook while the filer works, and after."""

    def setUp(self):
        super().setUp()
        self.log = os.path.join(self.tmp, "log.jsonl")
        self.lines = []

    def at(self, minute):  # all of it after the commit of setUp
        return time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(time.time() + 600 + 60 * minute))

    def says(self, text, minute):
        self.lines.append({"type": "user", "timestamp": self.at(minute), "message": {"content": text}})

    def launches(self, minute):
        self.lines.append({"type": "assistant", "timestamp": self.at(minute), "message": {"content": [
            {"type": "tool_use", "id": "toolu_1", "name": "Agent", "input": {"subagent_type": "filer", "prompt": "..."}}]}})
        self.lines.append({"type": "user", "timestamp": self.at(minute), "message": {"content": [
            {"type": "tool_result", "tool_use_id": "toolu_1", "content": "Async agent launched successfully.\nagentId: abc123 (internal)"}]}})

    def ends(self, minute, text="Saved: I0003", status="completed"):
        self.lines.append({"type": "user", "timestamp": self.at(minute), "origin": {"kind": "task-notification"}, "message": {
            "content": "<task-notification>\n<task-id>abc123</task-id>\n<tool-use-id>toolu_1</tool-use-id>\n<status>%s</status>\n%s" % (status, text)}})

    def stop(self, working=False, known=True):
        with open(self.log, "w", encoding="utf-8") as f:
            f.write("\n".join(json.dumps(l) for l in self.lines))
        tasks = [{"id": "abc123", "type": "subagent", "status": "running", "agent_type": "filer"}] if working else []
        said = self.hook("stop", {"transcript_path": self.log, **({"background_tasks": tasks} if known else {})})
        return json.loads(said)["reason"] if said else ""

    def row(self):
        self.add(self.ana, "crm/interactions.csv", "I0003,2027-01-19,C0002,P0002,email,in,Says thanks,ana")

    def commit(self, minute):
        self.row()
        run(self.ana, "git", "add", "-A")
        subprocess.run(["git", "commit", "-qm", "saved"], cwd=self.ana, check=True,
                       env={**ENV, "GIT_COMMITTER_DATE": "%d +0000" % (time.time() + 600 + 60 * minute)})
        run(self.ana, "git", "push", "-q", "origin", "HEAD:main")

    def test_silent_while_it_works(self):
        self.says("Tomás just called, write to him", -9)
        self.launches(-8)
        self.row()
        self.assertEqual("", self.stop(working=True))
        self.assertIn("not saved", self.stop())
        self.assertEqual("", self.stop(known=False))  # an older Claude Code does not say what is running

    def test_silent_when_it_saved(self):
        self.says("Tomás just called, write to him", -9)
        self.launches(-8)
        self.commit(-7)
        self.ends(-6)
        self.assertEqual("", self.stop())
        self.says("What is next?", -5)
        self.assertEqual("", self.stop())
        self.says("Marta called, she says yes", -4)
        self.assertIn("nothing was written down", self.stop())

    def test_speaks_when_it_failed_or_was_lost(self):
        self.says("Tomás just called, write to him", -9)
        self.launches(-8)
        self.assertIn("was lost and nothing was saved", self.stop())
        self.ends(-6, "API Error", "failed")
        reason = self.stop()
        self.assertIn("ended and nothing was saved", reason)
        self.lines.append({"type": "user", "isMeta": True, "message": {"content": "Stop hook feedback:\n" + reason}})
        self.assertEqual("", self.stop())  # once

    def test_nothing_new_is_an_answer(self):
        self.says("Tomás just called, write to him", -9)
        self.launches(-8)
        self.ends(-6, "NOTHING NEW")
        self.assertEqual("", self.stop())

    def test_speaks_of_what_it_did_not_receive(self):
        self.says("Tomás just called, write to him", -9)
        self.launches(-8)
        self.lines.append({"type": "attachment", "timestamp": self.at(-7.5), "attachment": {
            "type": "queued_command", "commandMode": "prompt", "prompt": "And Marta said that she wants two"}})
        self.commit(-7)
        self.ends(-6)
        self.assertIn("did not receive", self.stop())
        # sent to it before it ended, so it had it
        self.lines.insert(4, {"type": "assistant", "timestamp": self.at(-7.2), "message": {"content": [
            {"type": "tool_use", "id": "toolu_2", "name": "SendMessage", "input": {"to": "abc123", "message": "..."}}]}})
        self.assertEqual("", self.stop())


@unittest.skipIf(os.name == "nt", "there is no such lock on Windows")
class Alone(Two):
    def note(self):
        start = time.monotonic()
        self.crm("log", "--company", "C0001", "--channel", "call", "--direction", "in", "--by", "ana", "Two at once")
        return time.monotonic() - start

    def holder(self, seconds):
        p = subprocess.Popen([sys.executable, "scripts/alone.py", sys.executable, "-c", "print(1, flush=True); import time; time.sleep(%s)" % seconds],
                             cwd=self.ana, env=ENV, start_new_session=True, stdout=subprocess.PIPE)
        p.stdout.readline()  # it has the turn
        self.addCleanup(p.stdout.close)
        return p

    def test_one_at_a_time(self):
        slow = self.holder(1.5)
        self.assertGreater(self.note(), 1)
        self.assertEqual(0, slow.wait())
        self.assertIn("Saved to main", self.save(self.ana))

    def test_the_turn_is_free_when_somebody_dies(self):
        slow = self.holder(60)
        os.killpg(slow.pid, 9)
        slow.wait()
        self.assertLess(self.note(), 20)


class Shared(unittest.TestCase):
    def test_a_table_is_written_whole_and_read_again(self):
        with tempfile.TemporaryDirectory() as folder:
            was, common.ROOT = common.ROOT, folder
            try:
                for n in "12":
                    common.write("a/b.csv", "x\n%s\n" % n)
                    self.assertEqual([{"x": n}], common.records("a/b.csv"))
                self.assertEqual(["b.csv"], os.listdir(os.path.join(folder, "a")))
            finally:
                common.ROOT = was


class Again(Two):
    """save.sh validates twice, and the second time costs nothing if nothing has moved. It has to notice everything that moves."""

    def validate(self, *more, env=None):
        r = subprocess.run([sys.executable, "scripts/validate.py", "--since", "origin/main", *more], cwd=self.ana, capture_output=True, text=True, encoding="utf-8", env={**ENV, **(env or {})})
        self.assertIn(r.returncode, (0, 1), r.stderr)
        return r.stdout.strip()

    def skips(self, **env):
        """If --again would take the word of the last time."""
        said = "import sys; sys.path.insert(0, 'scripts'); import kept; print(bool(kept.looked_at()) and kept.looked_at() == kept.everything_as_it_is('origin/main'))"
        return subprocess.run([sys.executable, "-c", said], cwd=self.ana, capture_output=True, text=True, encoding="utf-8", env={**ENV, **env}).stdout.strip() == "True"

    def looked(self):
        time.sleep(0.15)  # a file of this very moment is never trusted
        self.assertEqual("OK", self.validate())
        self.assertTrue(self.skips())
        self.assertEqual("OK", self.validate("--again"))

    def test_nothing_moved(self):
        self.assertFalse(self.skips())  # nobody has looked yet
        self.looked()

    def test_whatever_moves_is_looked_at(self):
        self.looked()
        self.add(self.ana, "crm/interactions.csv", "I0900,2027-03-16,C0999,,email,in,Hello,ana")
        self.assertIn("C0999", self.validate("--again"))
        self.assertFalse(self.skips())  # it did not go well, so nothing is kept
        self.assertIn("C0999", self.validate("--again"))
        run(self.ana, "git", "checkout", "-q", "crm/interactions.csv")
        self.looked()
        for move in (lambda: self.add(self.ana, "context/new.md", "no title"), lambda: os.remove(os.path.join(self.ana, "context/lessons.md")),
                     lambda: self.edit(self.ana, "brain.json", '"ana"', '"eva"'), lambda: self.add(self.ana, "files/one.txt", "x")):
            move()
            time.sleep(0.15)
            self.assertFalse(self.skips())
            run(self.ana, "git", "checkout", "-q", ".")
            run(self.ana, "git", "clean", "-q", "-f", "-d")
            self.looked()
        self.assertFalse(self.skips(BRAIN_TODAY="2027-03-20"))
        run(self.ana, "git", "commit", "-q", "--allow-empty", "-m", "x")
        run(self.ana, "git", "update-ref", "refs/remotes/origin/main", "HEAD")
        self.assertFalse(self.skips())

    @unittest.skipIf(os.name == "nt", "Windows does not say that a file changed when its old date is put back")
    def test_the_same_size_and_date_is_not_the_same_file(self):
        self.looked()
        path = os.path.join(self.ana, "crm/interactions.csv")
        before, text = os.stat(path), self.text(self.ana, "crm/interactions.csv")
        with open(path, "w", encoding="utf-8") as f:
            f.write(text.replace("C0001", "C0991", 1))
        os.utime(path, ns=(before.st_atime_ns, before.st_mtime_ns))
        self.assertIn("C0991", self.validate("--again"))

    def test_what_only_the_two_together_get_wrong(self):
        """Each one is right alone. The second look is for this."""
        self.add(self.ben, "crm/companies.csv", "C0950,Old,,other,Spain,,,,,")
        self.save(self.ben)
        run(self.ana, "git", "pull", "-q", "origin", "main")
        self.add(self.ana, "crm/interactions.csv", "I0950,2027-03-16,C0950,,email,in,Hello,ana")
        self.edit(self.ben, "crm/companies.csv", "C0950,Old,,other,Spain,,,,,\n", "")
        self.save(self.ben)
        said = self.save(self.ana, code=1)
        self.assertIn("C0950", said)
        self.assertIn("NOT PUSHED. The merge left", said)


class Shortcuts(unittest.TestCase):
    """Looking for keys in a big table without trying every expression in every place: it has to find the same."""

    def made(self, tree, r):
        """A text that an expression accepts, or nearly: what is only looked at, and not taken, is left out."""
        out = ""
        for what, v in tree:
            what = str(what)
            if what == "LITERAL":
                out += chr(v)
            elif what == "ANY":
                out += r.choice("ab1 ")
            elif what == "IN":
                kind, w = r.choice([x for x in v if str(x[0]) != "NEGATE"])
                kind = str(kind)
                if str(v[0][0]) == "NEGATE":
                    out += r.choice("Zz9")
                else:
                    out += chr(w) if kind == "LITERAL" else chr(r.randint(*w)) if kind == "RANGE" else {"CATEGORY_DIGIT": "7", "CATEGORY_SPACE": " "}.get(str(w), "x")
            elif what in ("MAX_REPEAT", "MIN_REPEAT"):
                low, high, inside = v
                out += "".join(self.made(inside, r) for _ in range(r.randint(low, min(int(high), low + 3))))
            elif what == "SUBPATTERN":
                out += self.made(v[-1], r)
            elif what == "BRANCH":
                out += self.made(r.choice(v[1]), r)
        return out

    def test_every_shape_of_a_key_has_one_of_its_words(self):
        import random
        import re
        import keys
        r, parse = random.Random(3), getattr(re, "_parser", None) or __import__("sre_parse")
        for what, p, has in keys.SHAPED:
            good = [t for t in (self.made(parse.parse(p.pattern), r) for _ in range(600)) if p.search(t)]
            self.assertGreater(len(good), 100, what)
            for t in good:
                self.assertTrue(not has or any(h in t.lower() for h in has), "%s: %s" % (what, t))
                self.assertTrue(keys.in_text("so " + t + "\n", False), t)

    def test_the_words_near_a_password_find_the_same(self):
        import random
        import keys
        r = random.Random(5)
        some = ["password", "Passwd", "PASS", "pass", "paſſword", "secret", "secrets", "api key", "API_KEY", "access-key", "access_token", "auth token", "private key", "PRIVATE_KEY", "credentials",
                "pwd", "token", "tokens", "contraseña", "CONTRASEÑA", "contrasena", "clave", "senha", "mot de passe", "Kennwort", "\u212aennwort", "keyboard", "x" * 33, "my_long-prefix_", "a", "İ", "ı",
                ":", "=", "=>", "is", "es", "**", "`", '"', "'", " ", " ", " ", "\n", " of ", " for the door", "Hunter2Hunter2", "k9#Lm2pQ7x", "correct horse", "C0001", ".", ",", "_", "-", "é"]
        found = 0
        for _ in range(20000):
            t = "".join(r.choice(some) for _ in range(r.randrange(2, 14)))
            slow = [(m.span(), m[2]) for m in keys.NAMED.finditer(t)]
            self.assertEqual(slow, [(m.span(), m[2]) for m in keys.named(t, t.lower())], repr(t))
            found += bool(slow)
        self.assertGreater(found, 1000)


class Big(Two):
    def test_ids_of_five_digits(self):
        self.add(self.ana, "crm/companies.csv", "C10001,Hill Grill,C10002; Old Grill,,,,,,,")
        self.assertIn("C10003", self.crm("next-id", "companies"), "the id of a company that was merged into another one is not given again")


class Meaning(unittest.TestCase):
    """The loaded model of meaning.py, with an invented one: nothing is installed to run this."""

    def setUp(self):
        sys.path.insert(0, os.path.join(ROOT, "scripts", "tools"))
        import meaning
        self.m = meaning
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        for name, value in (("ROOT", folder.name), ("door", lambda: os.path.join(folder.name, "s")), ("in_background", lambda *a: self.started.append(a)),
                            ("model", lambda: self), ("numbers", lambda found: [Numbers(found[0])])):
            self.addCleanup(setattr, meaning, name, getattr(meaning, name))
            setattr(meaning, name, value)
        self.started, self.loads = [], 0

    def embed(self, texts):
        self.loads += 1
        return [float(len(texts[0]))]

    def stay(self, minutes):
        os.makedirs(os.path.join(self.m.ROOT, "settings"), exist_ok=True)
        with open(os.path.join(self.m.ROOT, "settings/environment.json"), "w", encoding="utf-8") as f:
            json.dump({"meaning_minutes": minutes}, f)

    def test_it_is_off_until_somebody_asks_for_it(self):
        self.assertEqual(0, self.m.minutes())
        for odd in ("soon", None, -3, [1]):
            self.stay(odd)
            self.assertEqual(0, self.m.minutes())
        with mock.patch.dict(sys.modules, {"numpy": mock.Mock()}):
            self.m.asked("hello")
        self.assertEqual([], self.started)

    @unittest.skipIf(sys.platform == "win32", "it needs a socket of Unix")
    def test_it_answers_the_same_and_goes_when_nobody_asks(self):
        self.stay(1 / 60)
        fake = mock.Mock(frombuffer=lambda b, dtype: Numbers(struct.unpack("f", b)[0]) if b else Numbers(None))
        with mock.patch.dict(sys.modules, {"numpy": fake}):
            alone = self.m.asked("hello")
            self.assertEqual("serve", self.started[0][-1])  # nobody was there, so one is left for the next time
            server = threading.Thread(target=self.m.serve)
            server.start()
            while not os.path.exists(self.m.door()):
                time.sleep(0.01)
            with socket.socket(socket.AF_UNIX) as rude:  # somebody who says something that is not text
                rude.connect(self.m.door())
                rude.sendall(b"\xff")
            self.assertEqual(alone.n, self.m.asked("hello").n)
            self.assertEqual(1, len(self.started))
            server.join(10)
        self.assertFalse(server.is_alive() or os.path.exists(self.m.door()))


class Numbers:
    def __init__(self, n):
        self.n, self.size = n, 0 if n is None else 1

    def tobytes(self):
        return struct.pack("f", self.n)


if __name__ == "__main__":
    unittest.main()
