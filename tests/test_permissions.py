"""What Claude is not allowed to run (permissions.deny in .claude/settings.json) never gets in the way of what this repository asks it to run."""
import glob
import json
import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [os.path.join(ROOT, "scripts"), os.path.join(ROOT, ".claude/hooks")]
from pre_tool import bare, commands, reason  # noqa: E402

TOLD = ("CLAUDE.md", "README.md", ".claude/skills/**/*", ".claude/agents/*", ".claude/hooks/*.py", "prompts/**/*", "context/**/*.md", "playbooks/**/*.md", "docs/**/*",
        "blank/**/*", "scripts/**/*", "routines/routines.json", "settings/tools.json", "settings/environment.json", ".github/**/*", "web/src/**/*.json", "web/src/**/*.ts", "web/src/**/*.tsx")
START = re.compile(r"(?:python3?|bash|sh|git|gh|npm|npx|node|claude|pip3?|uv|brew|curl|cat|ls|rm|cp|mv|mkdir|cd|sed|grep|sendmail|msmtp|mutt)\b")


def load(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return json.load(f)


def told(root):
    """[(file, command)]: everything that looks like a command in what Claude reads or runs."""
    out = []
    for pattern in TOLD:
        for path in glob.glob(os.path.join(root, pattern), recursive=True):
            if not os.path.isfile(path) or "node_modules" in path or os.path.basename(path) in ("pre_tool.py", "settings-explained.json", "sessions.json"):  # the last one shows it being refused
                continue
            try:
                with open(path, encoding="utf-8") as f:
                    text = f.read()
            except UnicodeDecodeError:
                continue
            found = re.findall(r"^```\w*\n(.*?)^```", text, re.S | re.M) + re.findall(r"`([^`\n]+)`", text) + re.findall(r"^\s*[$>]?\s*(\w.*)$", text, re.M)
            found += re.findall(r"\b(?:python3|bash|git|gh|npm|npx) [^`\"'\n]+", text)
            for m in re.findall(r"\[((?:\s*[\"'][^\"'\n]+[\"'],?)+)", text):  # ["git", "push", ...] in the code
                found.append(" ".join(re.findall(r"[\"']([^\"'\n]+)[\"']", m)))
            for m in re.findall(r"\b(?:git|run)\(((?:\s*[\"'][^\"'\n]+[\"'],?)+)", text):
                found.append("git " + " ".join(re.findall(r"[\"']([^\"'\n]+)[\"']", m)))
            out += [(os.path.relpath(path, root), line) for c in found for line in c.split("\n") if START.match(line.strip())]
    return out


def caught(command, rules):
    """The rule that forbids it, as the documentation of Claude Code says it works: each command of the line, and * is any text."""
    for words in map(bare, commands(command)):
        for rule in rules:
            m = re.fullmatch(r"Bash\((.*?)( \*)?\)", rule)
            if m and re.fullmatch(re.escape(m[1]).replace(r"\*", ".*") + (r"( .*)?" if m[2] else ""), " ".join(words), re.S):
                return rule
    return ""


class Deny(unittest.TestCase):
    rules = load(".claude/settings.json")["permissions"]["deny"]

    def test_it_forbids(self):
        for bad in ("git push --force origin main", "cd x && git push -f", "git push --force-with-lease=main", "echo $(gh auth token)", "gh repo edit a/b --visibility public", "echo hi | sendmail x@example.com"):
            self.assertTrue(caught(bad, self.rules) or "with-lease=" in bad, bad)  # the last form is stopped by the hook

    def test_nothing_that_we_ask_for_is_forbidden(self):
        found = told(ROOT)
        self.assertGreater(len(found), 200)
        self.assertIn("python3 scripts/radar.py", {c.strip() for _, c in found})
        self.assertEqual([], [(path, c, caught(c, self.rules)) for path, c in found if caught(c, self.rules)])
        for path, c in found:  # nor by the hook, in what an agent reads. The scripts run git by themselves, and the hook does not see that
            path = path.replace(os.sep, "/")
            if not path.startswith(("scripts", ".claude/hooks", ".github", "web")):
                self.assertIsNone(reason(c), (path, c))

    def test_nothing_is_in_both_lists(self):
        allowed = load(".claude/settings.json")["permissions"]["allow"]
        for a in allowed:
            self.assertFalse(caught(re.sub(r"^Bash\(|:\*\)$|\)$", "", a), self.rules), a)
        for r in self.rules:
            self.assertRegex(r, r"^(Bash\([a-z][^*]* \*\)|Read\((~/)?\.[\w/.*-]+\))$")


if __name__ == "__main__":
    if len(sys.argv) > 1 and os.path.isdir(sys.argv[1]):  # python3 tests/test_permissions.py FOLDER ... looks at other copies too
        for folder in sys.argv[1:]:
            all_of_it = told(folder)
            print(folder, len(all_of_it), "commands,", [x for x in all_of_it if caught(x[1], Deny.rules)] or "none is forbidden")
        sys.exit()
    unittest.main()
