#!/usr/bin/env python3
"""The same hooks in Codex, Cursor (Grok Build) and Antigravity. Each one tells the same things with other names, and this translates.

  python3 .claude/hooks/elsewhere.py codex | cursor | antigravity [connected]

.codex/hooks.json, .cursor/hooks.json and .agents/hooks.json call it. It reads .claude/settings.json to know which hooks go with what
happened, so there is one list for every tool, and it keeps their permissions: what is denied there is denied here.

Where Claude Code would ask the person with a window, here the answer is no, because Codex goes on when a hook says "ask" and Cursor does
too in some cases. For what sends, that no comes with a word and a number. The person types them, and then that exact call goes, once.
What changes the repository without save.sh is done by the person.

They keep their conversation each in its own way. This writes down what the person types in .git/brain-heard-<session>.jsonl, and that is
where scripts/yes.py looks for a yes. SECURITY.md says what that is worth.

They let the tool go on when a hook is late or falls. So the connected tools have a call of their own, "connected", and the line that makes
it refuses if this file cannot. The others only repair things, and they go on.
"""
import datetime
import fnmatch
import glob
import hashlib
import importlib.util
import json
import os
import re
import signal
import subprocess
import time
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
WAIT, LAST = 11, 15  # seconds for the checks and for all of it. The three files give 20, and after them the tool goes on
KEEP = 20  # conversations whose words stay in .git
BY_HAND = " In this tool nobody can be asked with a window, so the person does it with their own hand. Give them the text or the command, and wait."
EVENTS = {"beforeSubmitPrompt": "UserPromptSubmit", "sessionStart": "SessionStart", "stop": "Stop", "preToolUse": "PreToolUse", "postToolUse": "PostToolUse",
          "beforeShellExecution": "PreToolUse", "beforeMCPExecution": "PreToolUse", "afterMCPExecution": "PostToolUse", "PreInvocation": "UserPromptSubmit"}


# ---- what each tool says, in the words of Claude Code ----

def parsed(value):
    if isinstance(value, str):
        try:
            return json.loads(value)
        except ValueError:
            return {"text": value}
    return value if isinstance(value, dict) else {}


def patches(text):
    """The files that a patch of Codex writes, each one as an edit."""
    out = []
    for piece in re.split(r"^(?=\*\*\* (?:Add|Update|Delete) File: )", text, flags=re.M)[1:]:
        head, _, body = piece.partition("\n")
        path, moved = head.split(": ", 1)[1].strip(), re.search(r"^\*\*\* Move to: (.+)$", body, re.M)
        lines = lambda sign: "\n".join(l[1:] for l in body.split("\n") if l.startswith(sign) and not l.startswith("*** "))
        for p in {path, moved[1].strip() if moved else path}:
            out.append(("Edit", {"file_path": p, "old_string": lines("-"), "new_string": lines("+")}))
    return out


WRITES = re.compile(r"write|edit|replace|create|delete|patch|move|rename", re.I)


def by_its_path(name, given):
    """A tool of files with a name that is not in the documentation: what it writes is looked at as a change, and the rest as reading."""
    path = next((v for k, v in given.items() if re.search(r"(^|_)(file|path)|(File|Path|[a-z]path|filename)", k) and isinstance(v, str)), "")
    if not path or name in ("Read", "Edit", "Write", "Bash", "PowerShell") or name.startswith("mcp__"):
        return name, given
    return ("Edit", {"file_path": path, "new_string": "\n".join(texts_in(given))}) if WRITES.search(name) else ("Read", {"file_path": path})


def calls(tool, data):
    """[(name, input)] of what is about to be done, as Claude Code would say it."""
    return [by_its_path(name or "", given) for name, given in said_by(tool, data)]


def said_by(tool, data):
    if tool == "antigravity":
        call = data.get("toolCall") or {}
        name, given = call.get("name") or "", parsed(call.get("args"))
        path = given.get("Path") or given.get("AbsolutePath") or given.get("TargetFile") or ""
        if name == "run_command":
            return [("Bash", {"command": given.get("CommandLine") or ""})]
        if name in ("read_file", "view_file"):
            return [("Read", {"file_path": path})]
        if name in ("write_file", "write_to_file"):
            text = given.get("Content") or given.get("CodeContent") or ""
            return [("Edit", {"file_path": path, "new_string": text}) if given.get("Append") else ("Write", {"file_path": path, "content": text})]
        if name in ("edit_file", "replace_file_content"):
            return [("Edit", {"file_path": path, "old_string": given.get("Target") or "", "new_string": given.get("Replacement") or ""})]
        if name == "call_mcp_tool":
            return [("mcp__%s__%s" % (given.get("ServerName") or "", given.get("ToolName") or ""), parsed(given.get("Arguments")))]
        if name.startswith("mcp_") and not name.startswith("mcp__"):
            server, _, own = name[4:].partition("_")
            return [("mcp__%s__%s" % (server, own or server), given)]
        return [(name, given)]
    name, given = data.get("tool_name") or "", parsed(data.get("tool_input"))
    if data.get("hook_event_name") == "beforeShellExecution":
        return [("Bash", {"command": data.get("command") or ""})]
    if data.get("hook_event_name") in ("beforeMCPExecution", "afterMCPExecution"):
        return [("mcp__%s__%s" % (data.get("mcp_server_name") or "", name), given)]
    if name.startswith("MCP:"):
        return [("mcp__%s__%s" % (data.get("mcp_server_name") or "", name[4:]), given)]
    if name == "apply_patch":
        return patches(given.get("command") or given.get("text") or "") or [(name, given)]
    if tool == "cursor" and name in ("Shell", "Write", "Read"):
        path = given.get("file_path") or given.get("path") or ""
        if name == "Write" and not given.get("content"):
            name = "Edit"
        return [("Bash" if name == "Shell" else name, {**given, "file_path": path})]
    return [(name, given)]


def told(tool, data):
    """(what happened, the conversation, what the hooks of Claude Code would get) or None when it is not for them."""
    event = data.get("hook_event_name") or data.get("hookEventName") or ""
    session = re.sub(r"[^\w-]", "", str(data.get("conversationId") or data.get("session_id") or data.get("conversation_id") or "none"))[:80]
    if data.get("rootConversationId", data.get("conversationId")) != data.get("conversationId") and event in ("SessionStart", "PreInvocation", "Stop"):
        return None  # a helper that the agent started. What it was told was not typed by a person
    event = EVENTS.get(event, event)
    again = bool(data.get("stop_hook_active") or data.get("continuationActive") or data.get("loop_count"))
    if event == "Stop" and (data.get("status", "completed") != "completed" or data.get("fullyIdle") is False
                            or data.get("terminationReason", "NO_TOOL_CALL") != "NO_TOOL_CALL"):
        return None  # the person stopped it, or it is not over
    return event, session, {"hook_event_name": event, "session_id": session, "stop_hook_active": again, "prompt": data.get("prompt") or data.get("lastUserInput") or "",
                            # Here a yes is typed, so the way of working of the tool does not change it. A helper has no person in front
                            "permission_mode": "default", **({"agent_id": "helper"} if data.get("agent_id") or data.get("rootConversationId", data.get("conversationId")) != data.get("conversationId") else {})}


# ---- what stays from one hook to the next ----

class Kept:
    """What was typed and done in this conversation, in the shape of the record of Claude Code, and what waits to be told."""

    def __init__(self, session):
        import common
        self.folder = common.git_folder() or ""
        self.record = self.folder and os.path.join(self.folder, "brain-heard-%s.jsonl" % session)
        self.state = self.folder and os.path.join(self.folder, "brain-heard-%s.json" % session)

    def note(self, who, content):
        if not self.record:
            return
        row = {"type": who, "message": {"content": content}, "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat()}
        if who == "user":
            row["origin"] = {"kind": "human"}
            for old in sorted(glob.glob(os.path.join(self.folder, "brain-heard-*")), key=os.path.getmtime)[:-2 * KEEP]:
                os.remove(old)
        with open(self.record, "a", encoding="utf-8", newline="\n") as f:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    def load(self):
        try:
            with open(self.state, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return {}

    def store(self, **what):
        if self.state:
            with open("%s.%d" % (self.state, os.getpid()), "w", encoding="utf-8", newline="\n") as f:
                json.dump({**self.load(), **what}, f, ensure_ascii=False)
            os.replace("%s.%d" % (self.state, os.getpid()), self.state)


# ---- the hooks and the permissions of .claude/settings.json ----

def settings():
    with open(os.path.join(ROOT, ".claude", "settings.json"), encoding="utf-8") as f:
        return json.load(f)


def run(event, data, name=""):
    """What the hooks that go with this say: (why not, the texts for the agent). They run at the same time.

    A connected tool that needs a yes, and for which there is no other no, looks for the one that the person typed."""
    env = {**os.environ, "CLAUDE_PROJECT_DIR": ROOT, "PYTHONUTF8": "1"}
    going = []
    for group in settings()["hooks"].get(event, []):
        if group.get("matcher") and not re.fullmatch(group["matcher"], name):
            continue
        for h in group["hooks"]:
            file = re.search(r"\.claude/hooks/[\w.-]+\.py", h.get("command", ""))
            if not file or h.get("async"):  # what runs behind is started by main()
                continue
            p = subprocess.Popen([sys.executable, os.path.join(ROOT, file[0])], cwd=ROOT, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                 stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
            going.append((p, h))
    why, asks, texts, end = "", "", [], time.time() + WAIT
    for p, h in going:
        try:
            out, err = p.communicate(json.dumps(data, ensure_ascii=False), timeout=max(0.1, end - time.time()) if event == "PreToolUse" else h.get("timeout", 30))
            failed = p.returncode != 0
        except subprocess.TimeoutExpired:
            p.kill()
            out, err, failed = "", "", True
        if failed and h.get("onFailure") == "block":
            why = why or "The check of the tools that send is broken, so nothing leaves. " + err.strip()[-600:]
        try:
            said = json.loads(out) if out.lstrip().startswith("{") else {}
        except ValueError:
            said = {}
        own = said.get("hookSpecificOutput") or {}
        if own.get("permissionDecision") == "ask":
            asks = asks or own.get("permissionDecisionReason", "")
        if own.get("permissionDecision") == "deny":
            why = why or own.get("permissionDecisionReason", "")
        if said.get("decision") == "block":
            why = why or said.get("reason", "")
        texts.append(own.get("additionalContext") or ("" if said else out.strip()))
    if asks and not why:
        why = typed_yes(name, data["tool_input"], asks, data["session_id"]) if name.startswith("mcp__") and not data.get("cloud") else asks + BY_HAND
    return why, "\n\n".join(filter(None, texts))


def typed_yes(name, given, question, session):
    """"" if a person has typed a yes here to exactly this call and nobody has used it, or the question with what they have to type.

    The question goes in the mark: a draft of the mailbox is sent by its number, and its text can change after the yes."""
    import mail
    import yes
    if mail.kind(name, given) != "send":  # the question about an email has the whole text already
        question += "\n\n" + json.dumps(brief(given), ensure_ascii=False, indent=1)
    mark = hashlib.sha256(json.dumps([name, given, question], sort_keys=True, ensure_ascii=False).encode())
    for t in texts_in(given):  # a file that goes with it is part of what they said yes to
        if len(t) < 1000 and "\n" not in t and os.path.isfile(os.path.join(ROOT, t)):
            with open(os.path.join(ROOT, t), "rb") as f:
                mark.update(f.read())
    mark = mark.hexdigest()
    if yes.once("send", name, mark, session):
        return ""
    said = mail.message({"tool_name": name, "tool_input": given})
    to = said.get("to") if isinstance(said, dict) else []
    first = "It goes to %s" % ", ".join(to[:3]) if to else "This call of %s" % name.split("__")[-1]
    return "NOT YET. Show the person all of this in your own message, with every word of the text:\n\n%s\n\n%s" % (question, yes.request(
        "send", first, {name: mark}, "the same tool again, with exactly the same address and text. It counts once and for an hour"))


def brief(value):
    """What a call says, to be read by a person. A file inside it is a long line with no spaces, and it is told by its size."""
    if isinstance(value, dict):
        return {k: brief(v) for k, v in value.items()}
    if isinstance(value, list):
        return [brief(v) for v in value]
    return "(a file, or %d letters with no spaces)" % len(value) if isinstance(value, str) and len(value) > 1000 and not re.search(r"\s", value) else value


def shell():
    """pre_tool.py knows how to read a line of shell."""
    spec = importlib.util.spec_from_file_location("pre_tool", os.path.join(HERE, "pre_tool.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def forbidden(name, given):
    """Why the permissions of settings.json do not let this go, or ""."""
    rules = settings()["permissions"]
    home = os.path.expanduser("~")

    def real(p):
        """A rule with the links of its folders followed. What comes after the first * is a pattern and not a name."""
        fixed, star, rest = p.partition("*")
        head, tail = os.path.split(fixed)
        return os.path.join(os.path.realpath(head), tail) + star + rest

    def closed(path):
        full = os.path.normpath(os.path.join(ROOT, os.path.expanduser(re.sub(r"^\$\{?HOME\}?(?=/)", "~", path))))
        for r in rules["deny"]:
            m = re.fullmatch(r"Read\((.+)\)", r)
            if m:
                p = m[1].replace("~", home, 1) if m[1].startswith("~") else os.path.join(ROOT, m[1])
                # the same file has two names when a folder on the way is a link, as /var is on a Mac
                if any(fnmatch.fnmatch(f.replace("\\", "/"), q.replace("\\", "/").replace("/**", "/*")) for f in (full, os.path.realpath(full)) for q in (p, real(p))):
                    return "%s keeps keys, and no work here needs to read it." % path
        return ""

    if name in ("Read", "Edit", "Write"):
        return closed(given.get("file_path") or "")
    if name not in ("Bash", "PowerShell"):
        return ""
    sh = shell()
    for words in sh.commands(given.get("command") or ""):
        own = sh.bare(words) or [""]
        first = os.path.basename(own[0])
        line = " ".join([first, *own[1:]])
        for kind in ("deny", "ask"):
            for r in rules[kind]:
                m = re.fullmatch(r"Bash\((.+)\)", r)
                if m and fnmatch.fnmatchcase(line + " ", re.sub(r"(:| )\*$", "", m[1]).replace("[", "[[]") + " *"):
                    return "%s does not run from here: the permissions of this brain leave it for a person.%s" % (line[:120], BY_HAND)
        # Only what opens the file. The name of a key in .gitignore is what protects it
        named = first in ("echo", "printf", "ls", "test", "[", "[[", "stat", "touch", "rm") or own[:2] in (["git", "check-ignore"], ["git", "status"], ["git", "rm"], ["git", "ls-files"])
        pattern = next((w for w in own[1:] if not w.startswith("-")), None) if first in ("grep", "rg", "sed", "awk") else None
        for before, w in zip(words, words[1:]):
            if not w.startswith("<") and before not in ("<", ">", ">>") and (named or w == pattern):
                continue
            if re.search(r"\.env$|\.ssh|\.aws|\.netrc|\.git-credentials|config/gh", w) and closed(w.lstrip("<>=@")):
                return closed(w.lstrip("<>=@"))
    return ""


def texts_in(value):
    if isinstance(value, dict):
        return [t for v in value.values() for t in texts_in(v)]
    if isinstance(value, list):
        return [t for v in value for t in texts_in(v)]
    return [value] if isinstance(value, str) else []


def before(data, kept, todo):
    """(why this cannot be done, or "", and what is good to know about it)."""
    why, good = "", []
    for name, given in todo:
        if not name.startswith("mcp__") and name not in ("Bash", "PowerShell", "Read", "Edit", "Write"):
            import yes  # an agent that gives its helper the yes that only a person can type
            if any(yes.heard(t) for t in texts_in(given)):
                return shell().MINE, ""
            continue
        no, text = run("PreToolUse", {**data, "tool_name": name, "tool_input": given}, name)
        why = why or forbidden(name, given) or no
        good.append(text)
        if name in ("Bash", "PowerShell", "Edit", "Write") and not why:
            kept.note("assistant", [{"type": "tool_use", "id": "", "name": name, "input": {k: str(v)[:2000] for k, v in given.items() if k in ("command", "file_path")}}])
    return why, "\n\n".join(filter(None, good))


# ---- the answer, in the words of each tool ----

def answer(tool, event, why="", text=""):
    if event == "PreToolUse":
        if why:
            return {"codex": {"hookSpecificOutput": {"hookEventName": event, "permissionDecision": "deny", "permissionDecisionReason": why}},
                    "cursor": {"permission": "deny", "user_message": why, "agent_message": why}, "antigravity": {"decision": "deny", "reason": why}}[tool]
        return {"hookSpecificOutput": {"hookEventName": event, "additionalContext": text}} if text and tool == "codex" else {}
    if event == "Stop":
        return {} if not why else {"codex": {"decision": "block", "reason": why}, "cursor": {"followup_message": why}, "antigravity": {"decision": "continue", "reason": why}}[tool]
    if not text:
        return {}
    return {"codex": {"hookSpecificOutput": {"hookEventName": event, "additionalContext": text}}, "cursor": {"additional_context": text},
            "antigravity": {"injectSteps": [{"systemMessage": {"systemMessage": text}}]}}[tool]


def main(tool, raw, connected=False):
    what = told(tool, raw)
    if not what:
        return {}
    event, session, data = what
    if event == "PreToolUse" and any(n.startswith("mcp__") for n, _ in calls(tool, raw)) != connected:
        return {}  # the other call of this file has it
    if raw.get("hook_event_name") == "preToolUse" and connected:
        if os.environ.get("CURSOR_CODE_REMOTE") != "true":
            return {}  # on a computer it comes again as beforeMCPExecution, with the name of the server
        data["cloud"] = True
    os.environ["CLAUDE_CODE_SESSION_ID"] = session  # a yes is of the conversation that asked for it
    kept = Kept(session)
    data["transcript_path"] = kept.record
    if raw.get("user_email"):
        os.environ["CLAUDE_CODE_USER_EMAIL"] = raw["user_email"]  # who is speaking, as the hooks look for it
    if event == "SessionStart":
        return answer(tool, event, text=run(event, data)[1])
    if event == "UserPromptSubmit":
        state = kept.load()
        said, step = data["prompt"], raw.get("initialNumSteps")
        late = state.get("late", "")
        if tool == "antigravity" and raw.get("invocationNum") != 0 and said == state.get("prompt"):  # it calls before each step, and not only when somebody writes
            if late:
                kept.store(late="")
            return answer(tool, event, text=late)
        if step is not None and step == state.get("step"):
            return {}
        if said and said == state.get("ours"):  # what the end of the last turn asked for comes back as a message
            return {}
        kept.note("user", said)
        text = run(event, data)[1]
        import others
        others.waiting()  # somebody looks at the shared repository from now on, behind
        kept.store(prompt=said, step=step, late=text if tool == "cursor" else "")
        # Cursor takes no words with a message, so they go with the result of the first thing that the agent does.
        return {} if tool == "cursor" else answer(tool, event, text="\n\n".join(filter(None, [late, text])))
    if event == "PreToolUse":
        why, text = before(data, kept, calls(tool, raw))
        if text and not why and tool != "codex":  # it cannot be said now, and it is said with the next thing
            kept.store(late="\n\n".join(filter(None, [kept.load().get("late", ""), text])))
        return answer(tool, event, why, text)
    if event == "PostToolUse":
        late = kept.load().get("late", "")
        name, given = (calls(tool, raw) or [("", {})])[0]
        if name.startswith("mcp__") and (tool != "cursor" or raw.get("hook_event_name") == "afterMCPExecution"):
            back = {"error": raw["error"]} if raw.get("error") else raw.get("tool_response", raw.get("result_json", raw.get("result")))
            text = run(event, {**data, "tool_name": name, "tool_input": given, "tool_response": parsed(back) if isinstance(back, str) else back}, name)[1]
            late = "\n\n".join(filter(None, [late, text]))
        says = tool == "codex" or raw.get("hook_event_name") == "postToolUse"  # the others are told with the next thing
        if late or kept.load().get("late"):
            kept.store(late="" if says else late)
        return answer(tool, event, text=late) if says else {}
    if event == "Stop":
        if raw.get("last_assistant_message"):
            kept.note("assistant", [{"type": "text", "text": raw["last_assistant_message"]}])
        why, _ = run(event, data)
        if why:
            kept.store(ours=why)
        return answer(tool, event, why)
    return {}


def late(*_):
    raise TimeoutError("it took more than %d seconds" % LAST)


if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else ""
    if which not in ("codex", "cursor", "antigravity"):
        sys.exit(__doc__)
    given = {}
    try:
        given = json.load(sys.stdin)
        if hasattr(signal, "alarm") and "PreToolUse" == EVENTS.get(given.get("hook_event_name"), given.get("hook_event_name") or given.get("hookEventName")):
            signal.signal(signal.SIGALRM, late)
            signal.alarm(LAST)
        said = main(which, given, sys.argv[2:] == ["connected"])
    except (Exception, SystemExit) as e:
        print("elsewhere hook failed: %s" % e, file=sys.stderr)
        said = {}
        try:  # what sends does not go on without its check. The terminal does, because it is what repairs this
            if any(n.startswith("mcp__") for n, _ in calls(which, given)):
                said = answer(which, "PreToolUse", "The check of the tools that send is broken, so no connected tool goes on: %s. In the terminal, git stash push -- .claude/hooks scripts "
                              "puts back the last saved version, and git stash keeps what you had." % e)
        except Exception:
            pass
    if which == "cursor" and sys.argv[2:] == ["connected"]:
        said = said or {"permission": "allow"}  # to say nothing is to fall there, and it refuses
    if said or which == "antigravity":
        print(json.dumps(said, ensure_ascii=False))
