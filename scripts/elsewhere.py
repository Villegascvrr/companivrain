#!/usr/bin/env python3
"""This brain in Codex, Cursor (Grok Build) and Antigravity. Claude Code needs nothing of this.

  python3 scripts/elsewhere.py                    what each tool finds here, and if it is up to date
  python3 scripts/elsewhere.py start              what a session has to know when it opens, for a tool where the hooks did not run
  python3 scripts/elsewhere.py about "words"      what the brain knows about a message, for the same case
  python3 scripts/elsewhere.py write              makes AGENTS.md and .agents/skills again. save.sh does it by itself

AGENTS.md is CLAUDE.md with a page before it that says what each word means in another tool. Each file of .agents/skills is one line that
opens the skill of .claude/skills. Nobody writes in them by hand: there is one text of each thing, and it is the one of Claude Code.
"""
import json
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE, SKILLS, HOOK = "AGENTS.md", ".agents/skills", os.path.join(ROOT, ".claude", "hooks")
LIMIT = 24000  # bytes. Antigravity cuts a page of rules there, and Codex at 32 KiB
MADE = "<!-- Made from CLAUDE.md by scripts/elsewhere.py. Write there, and this follows. -->"
BEFORE = MADE + """
# If you are not Claude Code

You are in Codex, Cursor, Antigravity or another tool. The rules below were written for Claude Code and they are yours too. If you
have read `CLAUDE.md` already, it is the same text, so read only this part.

- **The hooks.** A conversation begins with a text that has `SESSION OF`, and each message brings what the brain knows about it. If that
  did not come, run `python3 scripts/elsewhere.py start` now, and `python3 scripts/elsewhere.py about "the message"` before you answer
  each one. Say once that the hooks are off and how to turn them on: in Codex, `/hooks`, read them and trust them. In Cursor and
  Antigravity, trust the folder. In Cursor, what the brain knows about a message comes with the result of the first thing you do, so
  look at something before you answer.
- **"The skill `x`"** is the page `.claude/skills/x/SKILL.md`. Open it and do what it says.
- **"The agent `x`"** is `.claude/agents/x.md`. If you can start a helper, give it that page and the facts. If not, do its work yourself.
  Without `filer`, give the text first and save right after it, in the same turn.
- **To send something**, call the tool. The answer is no, with the whole text and a word and a number, like `send 4821`. Show the person
  that text word by word. When they have typed it, call the same tool again with exactly the same address and text. It goes once. If one
  letter changes, it needs another yes. If the answer says that a person sends the emails here, give them the text and wait.
- **What changes the repository on GitHub without `save.sh`** is refused, and the person does it.
- **Saving** needs the network and the `.git` folder. If your sandbox stops `scripts/save.sh`, ask the person to let that command run.
- **Routines** belong to Claude Code. Another tool can run the same instructions if somebody sets them up there.

"""


def read(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return f.read()


def made():
    """{path: text} of everything that is made from something else."""
    out = {PAGE: BEFORE + read("CLAUDE.md")}
    folder = os.path.join(ROOT, ".claude", "skills")
    for name in sorted(os.listdir(folder)) if os.path.isdir(folder) else []:
        file = os.path.join(folder, name, "SKILL.md")
        head = re.match(r"---\n(.*?)\n---", read(file), re.S) if os.path.isfile(file) else None
        said = head and re.search(r"^description:.*(?:\n[ \t]+.*)*", head[1], re.M)
        if said:
            out["%s/%s/SKILL.md" % (SKILLS, name)] = "---\nname: %s\n%s\n---\nOpen [.claude/skills/%s/SKILL.md](../../../.claude/skills/%s/SKILL.md) and do what it says. Its paths start in the root of the repository.\n" % (
                name, said[0], name, name)
    return out


def is_made(path):
    """Whether we made this file. One that somebody wrote is theirs, and nobody writes over it."""
    try:
        text = read(path)
    except (OSError, UnicodeDecodeError):
        return False
    return text.startswith(MADE) or "\nOpen [.claude/skills/" in text and path.startswith(SKILLS)


def old():
    """What is not as it should be: {path: the text it should have, or None if it has to go}."""
    want, out = made(), {}
    for path, text in want.items():
        there = os.path.exists(os.path.join(ROOT, path))
        if not there or is_made(path) and read(path) != text:
            out[path] = text
    folder = os.path.join(ROOT, SKILLS)
    for name in os.listdir(folder) if os.path.isdir(folder) else []:
        path = "%s/%s/SKILL.md" % (SKILLS, name)
        if path not in want and is_made(path):
            out[path] = None
    return out


def write():
    changed = old()
    for path, text in changed.items():
        full = os.path.join(ROOT, path)
        if text is None:
            shutil.rmtree(os.path.dirname(full))
            continue
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
    return changed


def hook(name, **data):
    r = subprocess.run([sys.executable, os.path.join(HOOK, name)], input=json.dumps(data), capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=ROOT)
    print(r.stdout.strip() or r.stderr.strip())


def main(args):
    if args[:1] == ["start"]:
        return hook("session_start.py", session_id="by-hand")
    if args[:1] == ["about"] and len(args) > 1:
        sys.path.insert(0, os.path.join(ROOT, "scripts"))
        import yes
        words = " ".join(args[1:])
        if yes.heard(words):
            sys.exit("A yes is typed by the person in the chat, and not here.")
        return hook("context.py", session_id="by-hand", prompt=words)
    if args == ["write"]:
        changed = write()
        return print("Made again: %s" % ", ".join(sorted(changed)) if changed else "AGENTS.md and .agents/skills are up to date.")
    if args:
        sys.exit(__doc__)
    here = lambda p: "yes" if os.path.isfile(os.path.join(ROOT, p)) else "NO"
    size = len(made()[PAGE].encode())
    print("The rules, AGENTS.md: %s, %d bytes of %d%s" % (here(PAGE), size, LIMIT, "" if size <= LIMIT else ". TOO LONG: Antigravity cuts the end. Move something from CLAUDE.md to playbooks/"))
    print("The skills, .agents/skills: %d" % (len(made()) - 1))
    for name, path in (("Codex", ".codex/hooks.json"), ("Cursor", ".cursor/hooks.json"), ("Antigravity", ".agents/hooks.json")):
        print("The hooks of %s, %s: %s" % (name, path, here(path)))
    late = old()
    print("Up to date." if not late else "To make again, with python3 scripts/elsewhere.py write: %s" % ", ".join(sorted(late)))


if __name__ == "__main__":
    main(sys.argv[1:])
