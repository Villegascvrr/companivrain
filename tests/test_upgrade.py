"""A new version arrives and the data stays: brains that companies have filled and changed, of today and of every version there has been."""
import csv
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import unittest

from test_brain import ENV, ROOT, agrees, run

sys.path.insert(0, os.path.join(ROOT, "scripts"))
import migrate  # noqa: E402
import upgrade  # noqa: E402

# A commit from before versions had a number, only in the copy where this was made: it was published without that history, so the public
# repository only has the tags.
BEFORE = ("81f2516",)
SOURCE = os.path.exists(os.path.join(ROOT, "release/history.json"))  # only in the public repository. A brain has no other version inside
PEOPLE = ("ana:Ana Ruiz:ana@example.com:Sales", "tom:Tom:tom@example.com:Product", "bea:Bea:bea@example.com:All")


def old_versions():
    tags = upgrade.git(ROOT, "tag", "--list", "v*", "--merged").decode().split()
    now = "v" + read(ROOT, "VERSION").strip() if SOURCE else ""
    return [v for v in (*BEFORE, *tags) if v != now and upgrade.git(ROOT, "cat-file", "-t", v).strip() in (b"commit", b"tag")]


def read(where, path, errors="strict"):
    with open(os.path.join(where, path), encoding="utf-8", errors=errors, newline="") as f:
        return f.read()


def write(where, path, text):
    os.makedirs(os.path.dirname(os.path.join(where, path)), exist_ok=True)
    with open(os.path.join(where, path), "w", encoding="utf-8", newline="") as f:
        f.write(text)


def replaced(text, old, new):
    assert old in text, "%r is not there" % old
    return text.replace(old, new, 1)


def replace(where, path, old, new):
    write(where, path, replaced(read(where, path), old, new))


def data_of(where):
    """What people wrote and put here: {path: text} of everything that is not engine. A picture keeps its bytes too."""
    return {p: read(where, p, "surrogateescape") for p in upgrade.files_of(where) if not upgrade.engine.is_engine(p)}


def cells(text):
    rows = [r for r in csv.reader(io.StringIO(text)) if r]
    return [dict(zip(rows[0], r)) for r in rows[1:]]


@unittest.skipUnless(SOURCE, "a brain has no other version inside")
class Upgrade(unittest.TestCase):
    maxDiff = None

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)

    # ---- brains and versions to try with ----

    def version(self, commit=None):
        """The files of a version of compani vrain, without git."""
        out = tempfile.mkdtemp(dir=self.tmp)
        if commit:
            with tarfile.open(fileobj=io.BytesIO(upgrade.git(ROOT, "archive", commit))) as t:
                t.extractall(out)
        else:
            for path in upgrade.files_of(ROOT):
                os.makedirs(os.path.dirname(os.path.join(out, path)), exist_ok=True)
                shutil.copy2(os.path.join(ROOT, path), os.path.join(out, path))
        return out

    def filled(self, source, app=False):
        """A brain made from that version, with a company inside it: the tables, the meetings and the campaigns of its example."""
        brain = self.version(source)
        example = self.version(source)
        run(brain, sys.executable, "scripts/start.py", "--company", "Olive & Oak", "--what", "Oil, and {{wood}}", *(x for p in PEOPLE for x in ("--person", p)))
        for path in upgrade.files_of(example):
            if path.endswith(".csv") or path.startswith(("meetings/", "notes/", "campaigns/", "context/", "archive/", "playbooks/")) or path in ("STATE.md", "goals.md", "decisions.md"):
                write(brain, path, read(example, path))
            elif path.startswith(("files/", "templates/")):  # a picture is not text
                os.makedirs(os.path.dirname(os.path.join(brain, path)), exist_ok=True)
                shutil.copy2(os.path.join(example, path), os.path.join(brain, path))
        theirs, ours = json.loads(read(example, "brain.json")), json.loads(read(brain, "brain.json"))
        ours["people"] = [{**p, **{k: v for q in theirs["people"] if q["id"] == p["id"] for k, v in q.items() if k == "team"}} for p in ours["people"]]
        ours["people"] += [p for p in theirs["people"] if p["id"] not in {q["id"] for q in ours["people"]}]
        for k in ("stages", "pipelines"):  # the versions of before have one, and the ones of now the other
            ours.pop(k, None)
            if theirs.get(k):
                ours[k] = theirs[k]
        ours.update(today=theirs["today"], timezone="Europe/Madrid")
        for k in ("tables", "fields"):  # what the columns of its tables are
            ours.pop(k, None)
            if theirs.get(k):
                ours[k] = theirs[k]
        write(brain, "brain.json", json.dumps(ours, indent=2) + "\n")
        if not app:  # as it comes in the zip of the page
            shutil.rmtree(os.path.join(brain, "web"))
            write(brain, ".github/workflows/test.yml", re.split(r"(?m)^  web:$", read(brain, ".github/workflows/test.yml"))[0])
        run(brain, "git", "init", "-q", "-b", "main")
        run(brain, "git", "config", "user.name", "Ana Ruiz")
        run(brain, "git", "config", "user.email", "ana@example.com")
        run(brain, sys.executable, "scripts/validate.py")
        self.commit(brain)
        return brain

    def commit(self, brain):
        run(brain, "git", "add", "-A")
        run(brain, "git", "commit", "-q", "-m", "Work")

    def next_version(self, changes, number="9.0.0"):
        """This version with some changes in its files, and its history. `None` takes a file out."""
        new = self.version()
        history = json.loads(read(new, "release/history.json"))
        for path in upgrade.files_of(new):
            if upgrade.engine.is_engine(path):
                history["files"].setdefault(path, []).append(upgrade.mark(path, upgrade.load(new, path)))
        for path, text in {"VERSION": number + "\n", "release/history.json": json.dumps(history), **changes}.items():
            if text is None:
                os.remove(os.path.join(new, path))
            else:
                write(new, path, text if isinstance(text, str) else text(read(new, path)))
        return new

    def up(self, brain, source=ROOT, *args, code=0):
        return run(brain, sys.executable, os.path.join(source, "scripts/upgrade.py"), "--brain", brain, *args, code=code)

    def nothing_lost(self, before, brain):
        """Every row with every cell it had, and every document letter by letter."""
        after = data_of(brain)
        for path, text in before.items():
            self.assertIn(path, after)
            if path.endswith(".csv"):
                now = cells(after[path])
                for old, new in zip(cells(text), now):
                    self.assertEqual(old, {k: new.get(k) for k in old}, path)
                self.assertGreaterEqual(len(now), len(cells(text)), path)
            elif path == "brain.json":
                self.assertEqual({**json.loads(text), "schema_version": migrate.SCHEMA}, json.loads(after[path]))
            elif path not in ("routines/routines.json", "settings/tools.json", "settings/environment.json", "README.md", "context/tools.md"):  # as they came, and there is a new one
                self.assertEqual(text, after[path], path)

    # ---- every version there has been ----

    def test_every_old_version_arrives_here_and_can_go_back(self):
        versions = old_versions()
        if not versions:
            self.skipTest("the history of the old versions is not in this copy")
        example = {p: upgrade.mark(p, upgrade.load(ROOT, p)) for p in upgrade.files_of(ROOT) if p.startswith("web/src/site/") or p == "context/environment/manolo-computer.json"}
        for v in versions:
            with self.subTest(version=v):
                brain = self.filled(v, app=v == versions[-1])
                before, head = data_of(brain), run(brain, "git", "rev-parse", "HEAD")
                said = self.up(brain)
                self.assertIn("Nothing was changed", said)
                self.assertEqual("", run(brain, "git", "status", "--porcelain"))
                self.up(brain, ROOT, "--apply")
                self.assertIn("OK", run(brain, sys.executable, "scripts/validate.py"))
                self.nothing_lost(before, brain)
                self.assertFalse([p for p in example if os.path.exists(os.path.join(brain, p)) and p not in before and "src/site" not in p], "example files came")
                self.assertEqual(read(ROOT, "scripts/common.py"), read(brain, "scripts/common.py"))
                self.assertEqual(read(ROOT, "VERSION"), read(brain, "VERSION"))
                self.commit(brain)
                self.assertIn("Everything" if v is None else "", run(brain, sys.executable, "scripts/crm.py", "check"))
                self.assertIn("0 files change, 0 are new and 0 go away", self.up(brain))  # twice is the same as once
                # And back: the engine of before, reading the data of now.
                run(brain, sys.executable, "scripts/upgrade.py", "--back")
                self.assertEqual("", run(brain, "git", "diff", "--name-only", head.strip(), "--", ".claude", "scripts", "tests", "prompts", "blank", "CLAUDE.md"))
                self.assertIn("OK", run(brain, sys.executable, "scripts/validate.py"))
                self.nothing_lost({p: t for p, t in before.items() if p != "brain.json"}, brain)

    # ---- what a company does to its engine ----

    def test_what_the_company_changed(self):
        skill, code, words = ".claude/skills/outreach/SKILL.md", "scripts/radar.py", "CLAUDE.md"
        new = self.next_version({
            skill: lambda t: t.replace("\n---\n", "\n---\nTHE NEW RULE\n", 1),
            code: lambda t: t.replace('"""', '"""New words. ', 1),
            words: lambda t: t + "\nA NEW LAST LINE\n",
            "scripts/money.py": lambda t: t + "# new\n",
            ".claude/skills/brand-new/SKILL.md": "---\nname: brand-new\ndescription: New\n---\nHello\n",
            ".claude/skills/week/SKILL.md": lambda t: t + "\nMore.\n",
            "prompts/02-website.md": None,
            "prompts/03-inventory.md": None,
            "blank/playbooks/returns.md": "---\ntitle: Returns of {{company}}\nupdated: {{today}}\nsource: template\nstatus: live\n---\n\nHow we take things back.\n",
            "blank/playbooks/brand.md": lambda t: t + "\nOne more line.\n",
            "blank/playbooks/pricing.md": lambda t: t + "\nOne more line.\n",
            "blank/STATE.md": lambda t: t + "\nOne more line.\n",
            ".claude/settings.json": lambda t: t.replace('"Bash(python3 scripts/money.py:*)"', '"Bash(python3 scripts/money.py:*)",\n      "Bash(python3 scripts/returns.py:*)"'),
            "CHANGELOG.md": "# Changelog\n\n## 9.0.0 (2030-01-01)\n\n- **Returns.** A playbook for them.\n  More words.\n\n## 0.0.1\n\n- Old.\n",
        })
        brain = self.filled(None)
        write(brain, "playbooks/pricing.md", read(brain, "blank/playbooks/pricing.md").replace("{{today}}", "2027-01-02"))  # nobody has written in it
        replace(brain, skill, "\n---\n", "\n---\nOUR OWN RULE\n")
        replace(brain, code, '"""', '"""Our words. ')
        replace(brain, words, "# How to work in this repository\n", "# How to work in this repository\n\nWe call everybody by their first name.\n")
        replace(brain, "scripts/crm.py", '"""', '"""Ours. ')
        replace(brain, "prompts/03-inventory.md", "\n", " OURS\n")
        write(brain, ".claude/skills/our-own/SKILL.md", "---\nname: our-own\ndescription: Ours\n---\nHello\n")
        write(brain, "web/public/logo.svg", "<svg/>")
        shutil.rmtree(os.path.join(brain, ".claude/skills/week"))
        settings = json.loads(read(brain, ".claude/settings.json"))
        allow = settings["permissions"]["allow"]
        allow.remove("Bash(python3 scripts/radar.py:*)")  # they do not want it to run by itself
        allow.append("Bash(make:*)")
        write(brain, ".claude/settings.json", json.dumps(settings, indent=2))
        self.commit(brain)
        before = data_of(brain)

        said = self.up(brain, new)
        for words_ in ("9.0.0 (2030-01-01)", "- Returns. A playbook for them.", "Claude Code: Bash(python3 scripts/returns.py:*)", "1 file of your own", "Nothing was changed"):
            self.assertIn(words_, said)
        self.assertNotIn("- Old.", said)
        self.up(brain, new, "--apply")

        self.assertIn("We call everybody by their first name.", read(brain, words))  # both
        self.assertIn("A NEW LAST LINE", read(brain, words))
        self.assertIn("OUR OWN RULE", read(brain, skill))  # words: yours stays, the new one is beside
        self.assertNotIn("THE NEW RULE", read(brain, skill))
        self.assertIn("THE NEW RULE", read(brain, ".claude/kept/9.0.0/" + skill))
        self.assertIn("New words.", read(brain, code))  # code: the new one goes in, yours is beside
        self.assertIn("Our words.", read(brain, ".claude/kept/9.0.0/" + code))
        self.assertIn("Ours. ", read(brain, "scripts/crm.py"))  # nothing new in it
        self.assertIn("# new", read(brain, "scripts/money.py"))
        self.assertIn("Hello", read(brain, ".claude/skills/our-own/SKILL.md"))
        self.assertIn("Hello", read(brain, ".claude/skills/brand-new/SKILL.md"))
        self.assertFalse(os.path.exists(os.path.join(brain, ".claude/skills/week")))  # they took it out
        self.assertFalse(os.path.exists(os.path.join(brain, "prompts/02-website.md")))
        self.assertIn("OURS", read(brain, "prompts/03-inventory.md"))
        self.assertFalse(os.path.exists(os.path.join(brain, "web/package.json")))  # it had no app, and it does not get one
        self.assertIn("title: Returns of Olive & Oak", read(brain, "playbooks/returns.md"))
        self.assertIn("One more line.", read(brain, "playbooks/pricing.md"))
        allow = json.loads(read(brain, ".claude/settings.json"))["permissions"]["allow"]
        self.assertIn("Bash(make:*)", allow)
        self.assertIn("Bash(python3 scripts/returns.py:*)", allow)
        self.assertNotIn("Bash(python3 scripts/radar.py:*)", allow)
        self.nothing_lost({p: t for p, t in before.items() if p != "playbooks/pricing.md"}, brain)
        self.assertEqual("9.0.0", json.loads(read(brain, ".claude/upgrade.json"))["to"])

    def test_back_leaves_what_came_after(self):
        new = self.next_version({"scripts/money.py": lambda t: t + "# new\n", "scripts/guard.py": lambda t: t + "# new\n", "scripts/extra.py": "print(1)\n"})
        brain = self.filled(None)
        run(brain, sys.executable, "scripts/upgrade.py", "--back", code=1)  # there has been none
        self.up(brain, new, "--apply")
        run(brain, sys.executable, "scripts/upgrade.py", "--back")  # before saving it
        self.assertEqual("", run(brain, "git", "status", "--porcelain"))
        self.up(brain, new, "--apply")
        self.commit(brain)
        write(brain, "scripts/guard.py", read(brain, "scripts/guard.py") + "# ours, later\n")
        write(brain, "notes/later.md", "---\ntitle: Later\nupdated: 2027-03-16\nsource: test\nstatus: live\n---\nWritten after.\n")
        self.commit(brain)
        said = run(brain, sys.executable, "scripts/upgrade.py", "--back")
        self.assertIn("scripts/guard.py", said)
        self.assertNotIn("# new", read(brain, "scripts/money.py"))
        self.assertIn("# ours, later", read(brain, "scripts/guard.py"))
        self.assertFalse(os.path.exists(os.path.join(brain, "scripts/extra.py")))
        self.assertIn("Written after.", read(brain, "notes/later.md"))
        self.assertIn("OK", run(brain, sys.executable, "scripts/validate.py"))

    def test_back_says_when_the_engine_from_before_would_not_understand(self):
        new = self.next_version({"scripts/validate.py": lambda t: replaced(t, '(FOLLOW_UPS, "status"): {"open",', '(FOLLOW_UPS, "status"): {"later", "open",')})
        brain = self.filled(None)
        self.up(brain, new, "--apply")
        self.commit(brain)
        replace(brain, "crm/follow-ups.csv", ",open,", ",later,")  # a word that only the new version knows
        self.assertIn("OK", run(brain, sys.executable, "scripts/validate.py"))
        self.commit(brain)
        said = run(brain, sys.executable, "scripts/upgrade.py", "--back", code=1)
        self.assertIn("NOT GONE BACK, nothing was touched", said)
        self.assertEqual("", run(brain, "git", "status", "--porcelain"))
        run(brain, "git", "revert", "--no-edit", "HEAD")
        self.assertIn("The engine is the one of", run(brain, sys.executable, "scripts/upgrade.py", "--back"))
        self.assertIn("OK", run(brain, sys.executable, "scripts/validate.py"))

    def test_it_reaches_the_others_with_a_yes_and_they_say_theirs(self):
        new = self.next_version({"scripts/money.py": lambda t: t + "# new\n", "scripts/extra.py": "print(1)\n"})
        ana, ben, remote = self.filled(None), os.path.join(self.tmp, "ben"), os.path.join(self.tmp, "remote.git")
        main = lambda path: run(remote, "git", "show", "main:" + path, code=None)
        run(self.tmp, "git", "init", "-q", "--bare", "-b", "main", remote)
        run(ana, "git", "remote", "add", "origin", remote)
        run(ana, "git", "push", "-q", "origin", "main")
        run(self.tmp, "git", "clone", "-q", remote, ben)
        run(ben, "git", "config", "user.name", "Tom")
        run(ben, "git", "config", "user.email", "tom@example.com")
        self.up(ana, new, "--apply")
        said = run(ana, "bash", "scripts/save.sh", "Upgrade")
        self.assertIn("NOT SHARED YET", said)
        self.assertNotIn("# new", main("scripts/money.py"))
        self.assertIn("still wait for a yes", self.up(ana, new, code=1))
        run(ana, sys.executable, "scripts/upgrade.py", "--back")  # before the yes
        self.assertEqual(["", ""], [run(ana, "git", *c).strip() for c in (("status", "--porcelain"), ("diff", "HEAD", "--stat"))])
        self.assertNotIn("# new", read(ana, "scripts/money.py"))
        self.assertFalse(os.path.exists(os.path.join(ana, "scripts/extra.py")))
        self.up(ana, new, "--apply")
        agrees(ana, run(ana, "bash", "scripts/save.sh", "Upgrade"))
        self.assertIn("Saved to main", run(ana, "bash", "scripts/save.sh", "Upgrade"))
        self.assertIn("# new", main("scripts/money.py"))
        self.assertIn("CHANGED IN MAIN", run(ben, sys.executable, ".claude/hooks/session_start.py", stdin="{}"))
        self.assertNotIn("# new", read(ben, "scripts/money.py"))
        self.assertIn("Something that somebody else changed", self.up(ben, new, code=1))
        agrees(ben, run(ben, sys.executable, "scripts/apart.py", "accept"))
        run(ben, sys.executable, "scripts/apart.py", "accept")
        self.assertEqual("9.0.0\n", read(ben, "VERSION"))
        self.assertIn("OK", run(ben, sys.executable, "scripts/validate.py"))
        run(ana, sys.executable, "scripts/upgrade.py", "--back")  # and in a month
        self.assertNotIn("# new", read(ana, "scripts/money.py"))

    def test_it_gets_to_main_from_every_kind_of_version_with_its_app(self):
        """The ones of before have no icons in web/public, which the .gitignore brings back: they were new files that git did not see waiting."""
        there = [v for v in ("56e4a7a", "c5625e1", "ab7beb4") if upgrade.git(ROOT, "cat-file", "-t", v).strip() == b"commit"]
        if not there:
            self.skipTest("the history of the old versions is not in this copy")
        for v in there:
            with self.subTest(version=v):
                brain, remote = self.filled(v, app=True), os.path.join(self.tmp, v + ".git")
                run(self.tmp, "git", "init", "-q", "--bare", "-b", "main", remote)
                run(brain, "git", "remote", "add", "origin", remote)
                run(brain, "git", "push", "-q", "origin", "main")
                self.up(brain, ROOT, "--apply")
                write(brain, "notes/today.md", "---\ntitle: Today\nupdated: 2027-01-20\nsource: x\nstatus: live\n---\n\nWhat is written goes on.\n")
                said = run(brain, "bash", "scripts/save.sh", "Upgrade")
                self.assertIn("NOT SHARED YET", said)
                self.assertIn("What is written goes on", run(remote, "git", "show", "main:notes/today.md"))  # what waits does not stop the rest
                agrees(brain, said)
                self.assertIn("Saved to main", run(brain, "bash", "scripts/save.sh", "Upgrade"))
                self.assertEqual(read(ROOT, "VERSION"), run(remote, "git", "show", "main:VERSION"))
                self.assertIn("web/public/icons/", run(remote, "git", "ls-tree", "-r", "--name-only", "main"))
                self.assertEqual("", run(brain, "git", "status", "--porcelain"))

    # ---- when it must not ----

    def test_it_does_not_touch_anything(self):
        brain = self.filled(None)
        cruel = self.next_version({"scripts/validate.py": lambda t: replaced(t, '    found = problems(sys.argv[2] if sys.argv[1:] else "")', "    found = ['crm/companies.csv: C0001 is not allowed now']")})
        said = self.up(brain, cruel, "--apply", code=1)
        self.assertIn("C0001 is not allowed now", said)
        self.assertIn("nothing was touched", said)
        thief = self.next_version({"scripts/migrate.py": lambda t: t.replace("    found = migrate(", "    from common import edit_row, DEALS\n    edit_row(DEALS, records_of(DEALS), {'name': ''})\n    found = migrate(")
                                   .replace("def version():", "def records_of(p):\n    return parse(read(p))[1][0][0]\n\n\ndef version():")})
        self.assertIn("would lose something of yours", self.up(brain, thief, "--apply", code=1))
        self.assertEqual("", run(brain, "git", "status", "--porcelain"))
        write(brain, "notes/x.txt", "not saved")
        self.assertIn("Save what is not saved first", self.up(brain, ROOT, code=1))
        os.remove(os.path.join(brain, "notes/x.txt"))
        write(brain, "VERSION", "10.0.0\n")
        self.commit(brain)
        self.assertIn("newer than", self.up(brain, ROOT, code=1))
        os.rename(os.path.join(brain, ".git"), os.path.join(self.tmp, "its git"))
        self.assertIn("never been saved", self.up(brain, ROOT, code=1))

    def test_what_the_paid_services_may_spend_gets_its_own_file(self):
        for had in ([{"id": "hunter", "month": 50}, {"id": "apollo", "month": 0}], []):
            with self.subTest(had=had):
                brain = self.filled(None)
                for path in ("playbooks/limits.json", "blank/playbooks/limits.json"):  # a brain of before
                    os.remove(os.path.join(brain, path))
                replace(brain, "brain.json", '"schema_version": %d' % migrate.SCHEMA, '"schema_version": 2')
                write(brain, "playbooks/market.json", json.dumps({**json.loads(read(brain, "playbooks/market.json")), "providers": had}, indent=2) + "\n")
                self.commit(brain)
                said = self.up(brain, self.next_version({}), "--apply")
                self.assertIn("as market.json did: hunter 50. It counts when a person says yes" if had else "playbooks/limits.json", said)
                now = json.loads(read(brain, "playbooks/limits.json"))
                self.assertEqual([p for p in had if p["month"]], now["providers"])
                self.assertEqual(had, json.loads(read(brain, "playbooks/market.json"))["providers"])  # for the engine from before, if somebody goes back
                self.assertIn("Nothing to do", run(brain, sys.executable, "scripts/migrate.py"))
                asked = run(brain, "env", "HUNTER_API_KEY=k", sys.executable, "scripts/tools/providers.py", "hunter", next(p["person_id"] for p in cells(read(brain, "crm/people.csv")) if not p["email"]), code=1)
                self.assertIn("NOTHING WAS SPENT" if had else "has not switched it on", asked)

    def test_an_engine_does_not_write_in_a_brain_of_a_newer_one(self):
        brain = self.filled(None)
        replace(brain, "brain.json", '"schema_version": %d' % migrate.SCHEMA, '"schema_version": 99')
        self.assertIn("Somebody upgraded it", run(brain, sys.executable, "scripts/validate.py", code=1))

    def test_this_brain_gets_the_new_version_by_itself(self):
        """The upgrade.py of the brain hands over to the one of the new version, from a folder and from the zip of GitHub."""
        brain, new = self.filled(None), self.next_version({"scripts/money.py": lambda t: t + "# new\n"})
        self.assertIn("-> 9.0.0", run(brain, sys.executable, "scripts/upgrade.py", "--from", new))
        self.assertIn("no release/history.json", run(brain, sys.executable, "scripts/upgrade.py", "--from", self.tmp, code=1))
        packed = shutil.make_archive(os.path.join(self.tmp, "companivrain-9"), "zip", os.path.dirname(new), os.path.basename(new))
        run(brain, sys.executable, "scripts/upgrade.py", "--from", packed, "--apply")
        self.assertIn("# new", read(brain, "scripts/money.py"))

    def test_the_history_knows_every_version(self):
        """Every text of the engine of every version is in release/history.json, or its brains would look changed by hand."""
        history = json.loads(read(ROOT, "release/history.json"))["files"]
        for v in old_versions():
            old = self.version(v)
            lost = [p for p in upgrade.files_of(old) if upgrade.engine.is_engine(p) and not upgrade.is_public(p) and upgrade.mark(p, upgrade.load(old, p)) not in history.get(p, ())]
            self.assertEqual([], lost, "%s: run python3 release/record.py" % v)


class Join(unittest.TestCase):
    def test_settings(self):
        base = {"a": [1, 2, 3], "b": {"x": 1}, "c": 1}
        self.assertEqual({"a": [1, 3, 4, 9], "b": {"x": 1, "y": 2, "z": 3}, "c": 5, "mine": True},
                         upgrade.join_json(base, {"a": [1, 3, 9], "b": {"x": 1, "z": 3}, "c": 5, "mine": True}, {"a": [1, 2, 3, 4], "b": {"x": 1, "y": 2}, "c": 1}))
        self.assertEqual({"b": 2}, upgrade.join_json({"a": 1, "b": 1}, {"b": 1}, {"a": 1, "b": 2}))

    def test_code_that_does_not_run_is_not_a_join(self):
        base = b"def a():\n    return 1\n\n\ndef b():\n    return 2\n"
        self.assertIsNone(upgrade.joined("scripts/x.py", base, base.replace(b"def a():", b"def a("), base + b"# new\n"))
        self.assertIsNotNone(upgrade.joined("scripts/x.py", base, base.replace(b"return 1", b"return 3"), base + b"\n\n# new\n"))


if __name__ == "__main__":
    unittest.main()
