#!/usr/bin/env python3
"""PreToolUse on Bash and PowerShell: stop the few git commands that lose somebody else's work, and those that go around the yes of a person.

It reads the command the way the shell does. A word inside a message, a search or a file that is being written is not a command.
It knows what is written in the command and nothing more: a program that does the same by another way passes. SECURITY.md says which.
"""
import json
import os
import re
import sys

FORCED = "A forced push deletes what the others saved."
DELETED = "This deletes a branch for everybody."
PUSH = "Save with: bash scripts/save.sh \"what changed\". It checks, merges by row and then pushes."
SIDE = "This throws away one side of the merge, whole file."
SIDES = "This throws away one side of the merge."
GONE = ("This deletes what is not saved yet in this folder, also what a person or another session left there, and it cannot be "
        "brought back. Save first with: bash scripts/save.sh \"what changed\". For a single file: git restore FILE")
BRING = ("Bring in what the others saved with: python3 scripts/others.py. It takes what they saved and leaves what runs on this computer for its "
         "person to agree to, and git alone does not make that difference.")
# Where the yes of a person is kept (scripts/yes.py, scripts/apart.py), and the hook that hears it. No work needs to touch them.
YES = re.compile(r"brain-(yes|apart)\.json|brain-yes-used|brain-heard|brain-(hidden|aside)\b|\bbrain/[\w-]+-review\b.*\bmain\b|update-index.*no-skip-worktree")
TYPED = re.compile(r"\b(approve|start|share|accept|agree|send)\W{1,3}\d{4}\b", re.I)
AGENTS = ("claude", "codex", "cursor-agent", "agent", "agy", "antigravity", "grok")
MINE = "This is where the yes of a person is kept. Only what they type counts. Show them what it is about, and wait."
ASK = "This changes the shared repository on GitHub without save.sh, so it is for a person to decide."

STASH = ("This deletes what somebody put aside in this folder, and it cannot be brought back. git stash list shows what there is, and git stash pop "
         "brings it back.")
MAIN = "This moves a branch by hand, and what was only in it is lost. " + PUSH

SHELLS = {"bash", "sh", "zsh", "dash", "ksh", "powershell", "pwsh", "powershell.exe", "pwsh.exe"}
# Words that come before another command.
BEFORE = {"sudo", "env", "command", "exec", "nohup", "time", "timeout", "nice", "xargs", "find", "stdbuf", "setsid", "builtin", "coproc",
          "then", "do", "else", "elif", "if", "while", "until", "!", "{"}
WITH_VALUE = {"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--super-prefix", "--config-env"}  # options of git itself


# What has nothing special in it, outside quotes and inside them. It is taken in one go, so a very long command is not slow.
PLAIN = re.compile(r"""(?:[^\\'"`$#<\n;|&()\s]|\\[^\n])+""")
QUOTED = re.compile(r'[^"\\$`]+')


def commands(text):
    """Every command in a line of shell, as a list of words, and what each shell in it is told to run."""
    out, words, word, heres, i = [], [], None, [], 0

    def end_word():
        nonlocal word
        if word is not None:
            words.append(word)
        word = None

    def end_command():
        nonlocal words
        end_word()
        if words:
            out.append(words)
        words = []

    def inside(start, close):
        """The text up to the bracket that closes it, and where it ends."""
        depth, k, quote = 1, start, ""
        while k < len(text):
            c = text[k]
            if c == "\\" and quote != "'":
                k += 1
            elif quote:
                quote = "" if c == quote else quote
            elif c in "'\"":
                quote = c
            elif c == close:
                depth -= 1
                if not depth:
                    break
            elif c == "(" and close == ")":
                depth += 1
            k += 1
        return text[start:k], k + 1

    while i < len(text):
        c = text[i]
        if text.startswith("\\\n", i):  # the line goes on in the next one
            i += 2
        elif c == "'":
            end = text.find("'", i + 1)
            end = len(text) if end < 0 else end
            word = (word or "") + text[i + 1:end]
            i = end + 1
        elif c == '"':
            word, i = word or "", i + 1
            while i < len(text) and text[i] != '"':
                if text[i] == "\\" and i + 1 < len(text):
                    word += text[i + 1]
                    i += 2
                elif text.startswith("$(", i) or text[i] == "`":
                    body, i = inside(i + 2, ")") if text[i] == "$" else inside(i + 1, "`")
                    out += commands(body)
                else:
                    run = QUOTED.match(text, i)
                    word += run.group(0) if run else text[i]
                    i = run.end() if run else i + 1
            i += 1
        elif text.startswith("$(", i) or c == "`":
            body, i = inside(i + 2, ")") if c == "$" else inside(i + 1, "`")
            out += commands(body)
            word = word or ""
        elif c == "#" and word is None:
            i = len(text) if text.find("\n", i) < 0 else text.find("\n", i)
        elif text.startswith("<<", i) and not text.startswith("<<<", i):
            end_word()
            m = re.compile(r"<<-?[ \t]*(['\"]?)([^\s'\";|&<>()]+)\1").match(text, i)
            if m:
                heres.append((m.group(2), words))
            i = m.end() if m else i + 2
        elif c == "\n":
            i += 1
            for mark, whose in heres:  # the text of a file, up to the line with the mark. It is a command only for a shell
                m = re.compile(r"(.*?)^\t*%s[ \t]*$" % re.escape(mark), re.S | re.M).match(text, i)
                body, i = (m.group(1), m.end()) if m else (text[i:], len(text))
                if whose and os.path.basename(whose[0]) in SHELLS:
                    out += commands(body)
            heres = []
            end_command()
        elif c in ";|&()":
            if c == "&" and (text[i - 1:i] in (">", "<") or text[i + 1:i + 2] == ">"):  # 2>&1 and &>file are not a new command
                word = (word or "") + c
            else:
                end_command()
            i += 1
        elif c.isspace():
            end_word()
            i += 1
        else:
            run = PLAIN.match(text, i)
            word = (word or "") + (re.sub(r"\\(.)", r"\1", run.group(0)) if run else c)
            i = run.end() if run else i + 1
    end_command()
    return out + [more for words in out for more in handed(words)]


def handed(words):
    """The commands that a command gets as text: bash -c "…" and eval "…"."""
    words = bare(words)
    name = os.path.basename(words[0]) if words else ""
    if name in SHELLS:
        at = next((k for k, w in enumerate(words[1:], 1) if re.fullmatch(r"-[a-z]*c[a-z]*|-Command", w)), 0)
        return commands(words[at + 1]) if at and at + 1 < len(words) else []
    if name.lower() in ("cmd", "cmd.exe"):
        return commands(" ".join(w for w in words[1:] if not re.fullmatch(r"/[a-zA-Z]", w)))
    return commands(" ".join(words[1:])) if name == "eval" or name.lower() in ("iex", "invoke-expression") else []


def bare(words):
    """A command without the variables and the words in front of it: FOO=1 sudo git push is git push."""
    while words and (re.match(r"\w+=", words[0]) or words[0] in BEFORE):
        if words[0] in BEFORE:  # each has its own options, so look for the first word that is one of ours
            at = next((k for k, w in enumerate(words) if k and (os.path.basename(w) in SHELLS | {"git", "gh", "eval", "campaign.py"} or
                                                                re.match(r"python", os.path.basename(w)))), 0)
            if not at:
                return words[1:]
            words = words[at:]
        else:
            words = words[1:]
    return words


def git_command(words):
    """("push", [its arguments]) for a git command, or None."""
    words = bare(words)
    if not words or os.path.basename(words[0]) not in ("git", "git.exe"):
        return None
    k, short = 1, {}
    while k < len(words) and words[k].startswith("-"):
        m = re.match(r"alias\.([^=]+)=(.*)", words[k + 1], re.S) if words[k] == "-c" and k + 1 < len(words) else None
        if m:  # git -c alias.p='push --force' p
            short[m[1].lower()] = m[2]
        k += 2 if words[k] in WITH_VALUE else 1
    if k < len(words) and words[k].lower() in short:
        own = short[words[k].lower()]
        inner = commands(own[1:] if own.startswith("!") else "git " + own)
        found = [c for c in map(git_command, inner) if c]
        return next((c for c in found if wrong_with(*c)), (found[-1][0], found[-1][1] + words[k + 1:]) if found else None)
    return (words[k], words[k + 1:]) if k < len(words) else None


def wrong_with(name, args):
    """Why this git command is refused, or None."""
    options = [a for a in args[:args.index("--")] if a.startswith("-")] if "--" in args else [a for a in args if a.startswith("-")]
    short = "".join(a[1:] for a in options if re.fullmatch(r"-[A-Za-z]+", a))  # -fu is -f and -u
    has = lambda *names: any(o.split("=")[0] in names for o in options)
    if has("--help"):
        return None
    if name == "push" and not has("--dry-run") and "n" not in short:
        if has("--force", "--force-with-lease", "--force-if-includes", "--mirror") or "f" in short or any(a.startswith("+") for a in args):
            return FORCED
        if has("--delete", "--prune") or "d" in short or any(re.match(r":\S", a) for a in args):
            return DELETED
        return PUSH
    if name in ("checkout", "restore") and has("--ours", "--theirs"):
        return SIDE
    if name in ("merge", "pull", "rebase", "cherry-pick", "revert"):
        whole = r"(-X|-s|--strategy-option=|--strategy=)(ours|theirs)"
        if any(re.fullmatch(whole, a) for a in args) or any(
                a in ("-X", "-s", "--strategy-option", "--strategy") and b in ("ours", "theirs") for a, b in zip(args, args[1:])):
            return SIDES
    if name == "pull" or name in ("merge", "rebase") and any(re.match(r"(refs/remotes/)?origin/|FETCH_HEAD", a) for a in args):
        return BRING
    if name == "reset" and has("--hard"):
        return GONE
    if name == "clean" and ("f" in short or has("--force")) and not ("n" in short or has("--dry-run")):
        return GONE
    if name == "stash" and args[:1] in (["drop"], ["clear"]):
        return STASH
    if name == "update-ref" or name == "branch" and (has("--force") or any(c in short for c in "fMC") or "main" in args and ("D" in short or has("--delete"))):
        return MAIN
    everything = any(a in (".", "./", ":/", "*") for a in args)
    if name == "checkout" and ("f" in short or has("--force") or everything):
        return GONE
    if name == "switch" and ("f" in short or has("--force", "--discard-changes")):
        return GONE
    if name == "restore" and everything and not (has("--staged") or "S" in short):
        return GONE
    return None


def on_github(words):
    """Whether a command of gh changes something that the others have: it accepts a pull request, or writes through the API."""
    words = bare(words)
    if not words or os.path.basename(words[0]) != "gh":
        return False
    plain, k = [], 1  # gh -R a/b pr merge 3 is gh pr merge 3
    while k < len(words):
        if words[k] in ("-R", "--repo"):
            k += 2
            continue
        if not re.match(r"-R.|--repo=", words[k]):
            plain.append(words[k])
        k += 1
    words = ["gh", *plain]
    what = words[1:3]
    if what == ["workflow", "run"] or what == ["pr", "merge"] or what == ["repo", "delete"] or what == ["repo", "edit"] or what[:1] == ["ruleset"] and what[1:] not in (["list"], ["view"], ["check"]):
        return True
    if what[:1] != ["api"]:
        return False
    how = next((words[k + 1] if w in ("-X", "--method") else re.sub(r"^(-X|--method=)", "", w) for k, w in enumerate(words[:-1] if words[-1] in ("-X", "--method") else words)
                if re.match(r"-X|--method", w)), "")
    return how.upper() not in ("", "GET") or not how and any(re.match(r"-[fF]|--field|--raw-field|--input", w) for w in words)


def reason(command):
    """(deny | ask, why), or None."""
    found = commands(command)
    for words in found:
        if len(words) > 1 and re.match(r"\$\{?\w+\}?$", words[0]) and words[1] in ("push", "reset", "clean"):  # G=git; $G push
            words = ["git", *words[1:]]
        what = git_command(words)
        why = what and wrong_with(*what)
        if why:
            return "deny", why
        first, line = os.path.basename((bare(words) or [""])[0]), " ".join(words)
        if re.search(r"\belsewhere\.py\W+(codex|cursor|antigravity)\b", line) or first in AGENTS and TYPED.search(line):
            return "deny", MINE  # only a tool calls that hook, and a yes that is given to another agent was typed by nobody
        if (YES.search(line) or re.search(r"\bcontext\.py", command) and TYPED.search(command)) and not (what and what[0] in ("commit", "log", "add", "diff", "show")) and (first not in ("grep", "rg", "echo") or any(">" in w for w in words)):
            return "deny", MINE
    return ("ask", ASK) if any(map(on_github, found)) else None


if __name__ == "__main__":
    try:
        command = json.load(sys.stdin).get("tool_input", {}).get("command", "")
        answer, why = reason(command) or ("", "")
        if why:
            print(json.dumps({"hookSpecificOutput": {
                "hookEventName": "PreToolUse", "permissionDecision": answer, "permissionDecisionReason": why}}))
    except Exception as e:
        print("pre_tool hook failed: %s" % e, file=sys.stderr)
