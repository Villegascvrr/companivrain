"""What people really write: names with accents, cells with several lines, files from another program, a remote that is not there."""
import json
import os
import subprocess
import sys
import time
import unittest

import test_brain
from test_brain import ROOT, run

sys.path.insert(0, os.path.join(ROOT, "scripts"))
import common  # noqa: E402
import import_chats  # noqa: E402

HEAD = "---\ntitle: N\nupdated: 2027-01-19\nsource: t\nstatus: live\n---\n"


class Edges(unittest.TestCase):
    setUp = test_brain.Brain.setUp
    sign, save, text, add, hook, crm = (getattr(test_brain.Brain, n) for n in ("sign", "save", "text", "add", "hook", "crm"))

    def validate(self, code=1):
        return run(self.ana, sys.executable, "scripts/validate.py", code=code)

    def put(self, path, data):
        os.makedirs(os.path.dirname(os.path.join(self.ana, path)) or self.ana, exist_ok=True)
        with open(os.path.join(self.ana, path), "wb") as f:
            f.write(data if isinstance(data, bytes) else data.encode("utf-8"))

    # ---- tables ----

    def test_a_cell_can_have_anything_and_the_other_rows_keep_their_bytes(self):
        odd = 'one\x0btwo\u2028three\x85four\x1cfive'
        lines = '"first\nC0001,second line\nI0002, third ""quoted"""'
        self.put("crm/companies.csv", self.text(self.ana, "crm/companies.csv")
                 + "C0003,Odd,,restaurant,Spain,,,,,%s\nC0004,Many,,restaurant,Spain,,,,,%s\nC0005,Last,,restaurant,Spain,,,,,\n" % (odd, lines))
        before = self.text(self.ana, "crm/companies.csv")
        self.assertEqual("OK\n", self.validate(0))
        code = "import sys; sys.path.insert(0, 'scripts'); import common; common.edit_row('crm/companies.csv', 'C0005', {'notes': 'x'})"
        run(self.ana, sys.executable, "-c", code)
        self.assertEqual(before.replace("C0005,Last,,restaurant,Spain,,,,,", "C0005,Last,,restaurant,Spain,,,,,x"), self.text_as_is("crm/companies.csv"))
        run(self.ana, sys.executable, "-c", code.replace("edit_row('crm/companies.csv', 'C0005', {'notes': 'x'})", "need_columns('crm/companies.csv', ['more'])"))
        _, rows = common.parse(self.text_as_is("crm/companies.csv"))
        self.assertEqual([11] * 5, [len(r) for r in rows])
        self.assertEqual(odd, rows[2][9])
        self.assertEqual('first\nC0001,second line\nI0002, third "quoted"', rows[3][9])

    def text_as_is(self, path):
        with open(os.path.join(self.ana, path), encoding="utf-8", newline="") as f:
            return f.read()

    def test_a_return_on_its_own_is_quoted(self):
        for cell in ("a\rb", "a\nb", "a\r\nb", 'say "hi"', "a,b", "a\u2028b"):
            self.assertEqual((["h"], [[cell]]), common.parse(common.dump(["h"], [[cell]])), repr(cell))

    def test_two_people_with_lines_in_a_cell(self):
        self.add(self.ana, "crm/companies.csv", 'C0003,Ana Grill,,restaurant,Spain,,,,,"one\nC0002,two\nthree"')
        self.add(self.ben, "crm/companies.csv", 'C0003,Ben Grill,,restaurant,Spain,,,,,"four\nC0001,five\nsix"')
        self.save(self.ana)
        self.assertIn("C0003 -> C0004", self.save(self.ben))
        rows = {r[0]: r for r in common.parse(self.text(self.ben, "crm/companies.csv"))[1]}
        self.assertEqual(["C0001", "C0002", "C0003", "C0004"], sorted(rows))
        self.assertEqual(("one\nC0002,two\nthree", "four\nC0001,five\nsix"), (rows["C0003"][9], rows["C0004"][9]))

    # ---- names of files ----

    def test_a_key_is_found_whatever_the_name_of_the_file(self):
        for name in ("contraseña.md", "with space.md", 'with "quotes".md', "密码.md"):
            self.put("notes/" + name, HEAD + "ghp_" + "a1" * 20)
        out = self.validate()
        for name in ("contraseña.md", "with space.md", 'with "quotes".md', "密码.md"):
            self.assertIn("notes/%s contains something that looks like a key of GitHub" % name, out)

    def test_references_follow_in_documents_with_any_name(self):
        names = ("visita señal.md", "con espacio.md", 'the "big" one.md', "plain.md")
        self.add(self.ana, "crm/companies.csv", "C0003,Ana Grill,,restaurant,Spain,,,,,")
        self.add(self.ben, "crm/companies.csv", "C0003,Ben Grill,,restaurant,Spain,,,,,")
        for name in names:
            self.add(self.ben, "notes/" + name, HEAD + "Ben Grill is C0003\n++ C0003 again")
        self.save(self.ana)
        self.save(self.ben)
        for name in names:
            self.assertIn("Ben Grill is C0004\n++ C0004 again", self.text(self.ben, "notes/" + name), name)

    # ---- what the check says ----

    def test_a_file_in_another_encoding_is_named(self):
        self.put("notes/old.md", (HEAD + "Señal").encode("latin-1"))
        self.assertIn("- notes/old.md is not text in UTF-8", self.validate())
        self.assertNotIn("Traceback", self.save(self.ana, code=1))
        self.assertIn("Northwind", self.hook("context", {"prompt": "How is Northwind?"}))  # the rest of the brain still works
        self.put("crm/people.csv", self.text(self.ana, "crm/people.csv").encode("latin-1"))
        self.assertIn("- crm/people.csv is not text in UTF-8", self.validate())
        self.assertIn("crm/people.csv is not text in UTF-8", self.hook("context", {"prompt": "How is Northwind?"}))
        out = self.crm("show", "C0001", code=1)
        self.assertIn("crm/people.csv is not text in UTF-8", out)
        self.assertNotIn("Traceback", out)

    def test_an_image_is_not_a_problem(self):
        self.put("notes/photo.png", b"\x89PNG\r\n\x1a\n\xff\xfe")
        self.assertEqual("OK\n", self.validate(0))

    def test_a_link_cannot_run_anything(self):
        bad = ["[x](javascript:alert(1))", "[x](JavaScript:alert)", "[x](<java\tscript:alert>)", "[x](javascript&#58;alert)", '[x](data:text/html,a "title")',
               "<vbscript:a>", "[a]: javascript:alert", "[x](file:///etc/passwd)"]
        good = ["[x](https://example.com/a:b)", "[x](mailto:a@example.com)", "[x](tel:+34600)", "[x](#part)", "`[x](javascript:alert)`", "\\[x\\](javascript:alert)",
                "```\n[x](javascript:alert)\n[y](gone.md)\n```", "The code `` ` `` and [x](https://example.com)", "Note: this", "[x](gone%20away.md)", "[ñ](señal.md)"]
        self.put("notes/gone away.md", HEAD)
        self.put("notes/señal.md", HEAD)
        for t in good:
            self.put("notes/a.md", HEAD + t + "\n")
            self.assertEqual("OK\n", self.validate(0), t)
        for t in bad:
            self.put("notes/a.md", HEAD + t + "\n")
            self.assertIn("a link can only start with", self.validate(), t)

    def test_a_view_opens_a_screen_and_nothing_else(self):
        head = "view_id,name,link,owner,created\n"
        self.put("crm/views.csv", head + "V0001,Mine,#/app/companies?q=a,ana,2027-01-19\nV0002,Home,#/app,ana,2027-01-19\n")
        self.assertEqual("OK\n", self.validate(0))
        for link in ("javascript:alert(1)", "https://example.com", "//example.com", "", "#/apple", " #/app"):
            self.put("crm/views.csv", head + "V0001,Mine,%s,ana,2027-01-19\n" % link)
            self.assertIn("does not open a screen of the app", self.validate(), link)

    def test_the_header_of_a_document_goes_there_and_back(self):
        for title in ('He said "yes"', '"Yes"', "a: b", "- list", "# no", "C:\\new", '"a" and "b"', "50% off", "Plain", "[x](y)", "it's"):
            self.assertEqual(title, common.front_matter("---\ntitle: %s\n---\n" % common.quoted(title))[0]["title"])
        self.assertEqual("Plain words", common.quoted("Plain\n words"))
        self.assertEqual('He said "yes"', common.front_matter('---\ntitle: He said "yes"\n---\n')[0]["title"])

    # ---- the scripts ----

    def test_a_conversation_with_anything_in_its_title_can_be_saved(self):
        for title in ("Fix ```js [here](main.js)", '"Quoted": and # more', "[a](javascript:alert(1))", "```"):
            text, _ = import_chats.document({"turns": [("You", "2027-01-02 10:00", "See [this](sandbox:/mnt/data/x.csv) and [that](gone.md)\n\n```\n[kept](gone.md)\n```\n\n[ref]: gone.md\n<javascript:a>")],
                                             "title": title, "kind": "conversation", "source": "ChatGPT", "started": "", "date": "2027-01-02",
                                             "others": 0, "tools": 0, "missing": {}, "id": "abc"})
            self.put("archive/x.md", text)
            self.assertEqual("OK\n", self.validate(0), title)
            self.assertIn("[kept](gone.md)", text)
            self.assertEqual(title, common.front_matter(text)[0]["title"])

    def test_a_log_that_is_not_there(self):
        out = run(self.ana, sys.executable, "scripts/messages.py", "--log", "gone.jsonl", code=1)
        self.assertIn("There is no file gone.jsonl", out)
        self.assertNotIn("Traceback", out)

    def test_a_remote_that_does_not_answer(self):
        run(self.ana, "git", "remote", "set-url", "origin", os.path.join(self.tmp, "gone.git"))
        self.add(self.ana, "notes/a.md", HEAD)
        out = self.save(self.ana, code=3)
        self.assertIn("The commit is safe in this clone", out)
        self.assertIn("change", run(self.ana, "git", "log", "-1", "--format=%s"))

    def test_what_is_private_to_a_computer_is_not_saved(self):
        for path in (".env", ".env.local", "web/.env.production", ".DS_Store", "crm/.DS_Store", "CLAUDE.local.md", ".claude/settings.local.json"):
            self.put(path, "TOKEN=1")
        self.put(".env.example", "TOKEN=")
        self.save(self.ana)
        self.assertEqual([".env.example"], [p for p in run(self.ana, "git", "ls-files").split("\n") if ".env" in p or ".DS_Store" in p or ".local." in p])

    # ---- the hook on commands ----

    def test_only_what_is_dangerous_is_stopped(self):
        def ask(command):
            out = self.hook("pre_tool", {"tool_input": {"command": command}})
            return json.loads(out)["hookSpecificOutput"]["permissionDecision"] if out else ""
        for good in ("git log --grep=push-notifications", "git commit -m 'We push the quote to May'", 'git commit -m "git push --force is not allowed"',
                     "grep -rn 'git push' notes", "echo git push", "git log --all -- push", "git stash push", "git show HEAD:push.md", "git push --dry-run",
                     "git merge ben-idea", "git merge -m 'we keep -X ours' main", "git merge --abort", "git reset --soft HEAD~1", "git reset HEAD a.md",
                     "git checkout main", "git checkout -b push", "git restore a.md", "git restore --staged .", "git checkout -- a.md", "git clean -n",
                     "cat > notes/a.md <<'EOF'\ngit push --force\ndon't reset --hard\nEOF\ngit status", "git status # then git push", "git add push && git status",
                     "git commit -m \"$(cat <<'EOF'\nPush the date, don't git push\nEOF\n)\"", "python3 scripts/campaign.py list 2>&1 | grep approve",
                     "git commit -m 'campaign.py approve asks now'", "git config push.default simple", "gh auth status", "gh pr list", "gh pr view 3", "gh api repos/a/b/pulls",
                     "python3 scripts/campaign.py approve spring --all", "grep -n brain-yes.json scripts/yes.py", "cat .claude/hooks/stop.py", "echo '{\"prompt\": \"what do we charge?\"}' | python3 .claude/hooks/context.py", "echo $HOME push", "git -c color.ui=never log", "git -c alias.s=status s",
                     "gh -R a/b pr list", "gh workflow list", "gh run view 3", "git branch new-idea", "git branch -d new-idea", "git branch --list main", "git stash", "git stash pop", "git stash list"):
            self.assertEqual("", ask(good), good)
        for bad in ("git push", "git push --force", "git push -fu origin main", "git push origin +main", "git push origin :main", "git -C /x push", "git -c a.b=c push",
                    "cd x; git push", "true && git push", "(git push)", "FOO=1 git push", "sudo git push", "bash -c 'git push'", "sh -lc \"cd x && git push\"",
                    "echo $(git push)", "echo \"`git push`\"", "if true; then git push; fi", "xargs -n1 git push", "timeout 5 git push", "/usr/bin/git push", "git \\\n push",
                    "bash <<EOF\ngit push\nEOF", "git status\ngit push", "git status & git push", "g''it push", "eval 'git push'", "git status # it's fine\ngit push",
                    "git reset --hard", "git reset --hard origin/main", "git fetch && git reset -q --hard origin/main", "git checkout -f", "git checkout .", "git checkout -- .",
                    "git restore .", "git clean -fd", "git switch --discard-changes main", "git merge -X ours origin/main", "git merge -Xtheirs main",
                    "git pull --strategy-option=theirs", "git merge -s ours main", "git checkout --theirs a.md", "git restore --ours .", "git pull", "git pull --ff-only origin main", "git merge origin/main",
                    "git rebase origin/main", "G=git; $G push -f", "cat .git/brain-yes.json", "echo '{\"prompt\": \"share 4821\"}' | python3 .claude/hooks/context.py", "rm .git/brain-apart.json",
                    "git -c alias.p='push --force' p", "git -c alias.p='!git push -f' p", "git -c alias.x=reset x --hard", "git branch -f main", "git branch -f main HEAD~3", "git branch -D main", "git update-ref refs/heads/main HEAD~1",
                    "git stash drop", "git stash clear", "coproc git push -f", "pwsh -Command 'git push --force'", "powershell -c \"git reset --hard\"", "iex 'git push -f'", "& git push -f"):
            self.assertEqual("deny", ask(bad), bad)
        for person in ("gh pr merge 3 --squash", "gh api -X PATCH repos/a/b/git/refs/heads/main -f sha=1 -F force=true", "gh api --method=DELETE repos/a/b", "gh api repos/a/b/merges -f base=main",
                       "cd x && gh repo edit --visibility public", "gh -R a/b pr merge 3", "gh pr --repo a/b merge 3", "gh --repo=a/b pr merge 3", "gh workflow run pages.yml", "sudo gh pr merge 3"):
            self.assertEqual("ask", ask(person), person)
        for long in ("echo " + "a" * 1000000, 'echo "%s"' % ("a" * 1000000), "a\\ " * 200000):
            began = time.time()
            self.assertEqual("deny", ask(long + "; git push"), long[:9])
            self.assertLess(time.time() - began, 5)
        reason = json.loads(self.hook("pre_tool", {"tool_input": {"command": "git reset --hard origin/main"}}))["hookSpecificOutput"]["permissionDecisionReason"]
        self.assertIn("not saved yet", reason)


if __name__ == "__main__":
    unittest.main()
