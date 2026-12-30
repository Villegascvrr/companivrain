#!/usr/bin/env python3
"""Where the brain runs: what this machine has, what it lacks and what to do about it.

  python3 scripts/environment.py check           what is there, what is missing and what only a person can look at
  python3 scripts/environment.py check --hosts   also tries to reach each address of settings/environment.json
  python3 scripts/environment.py check --save    also leaves the result in context/environment/, for the page Tools of the app
  python3 scripts/environment.py settings        what each hook and permission of .claude/settings.json does, and why
  python3 scripts/environment.py list            what settings/environment.json says that has to exist outside the repository

It never prints the value of a key, and it never runs a command that is written in settings/tools.json.
"""
import argparse
import json
import os
import re
import shutil
import sys

from common import ROOT, clock, git, read, records, speaker, write

sys.path.append(os.path.join(ROOT, "scripts", "tools"))
TOOLS, MANIFEST, SETTINGS, EXPLAINED = "settings/tools.json", "settings/environment.json", ".claude/settings.json", ".claude/settings-explained.json"
KINDS = ("inside", "optional", "recommended")
COSTS = ("free", "paid")
NAME = r"[A-Z][A-Z0-9_]*"
HOST = r"(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+"


# ---- the two files. web/src/lib/brain/tools.ts has the same rules for settings/tools.json, and web/tests/tools.test.ts compares both ----

def secret(value):
    """Whether a text looks like the value of a key and not like its name. A name is enough here."""
    from validate import SECRET
    return bool(SECRET.search(value) or re.search(r"(?i)(password|secret|token|api[_-]?key)\s*=\s*[^\s$]{6,}", value) or any(
        re.search("[a-z]", w) and re.search("[A-Z]", w) and re.search("[0-9]", w) for w in re.findall(r"(?<![\w/.-])[A-Za-z0-9_+=-]{20,}(?![\w/.])", value)))


def texts(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, (list, dict)):
        for v in value.values() if isinstance(value, dict) else value:
            yield from texts(v)


def strings(value, pattern):
    return isinstance(value, list) and all(isinstance(v, str) and re.fullmatch(pattern, v) for v in value)


def tool_problems(tools):
    if not isinstance(tools, list) or not all(isinstance(t, dict) for t in tools):
        return ["it has to be a list of tools"]
    out, ids = [], [t.get("id") for t in tools]
    for i, t in enumerate(tools):
        key = t.get("id")
        if not isinstance(key, str) or not re.fullmatch(r"[a-z0-9][a-z0-9-]*", key):
            out.append("a tool has the id %s. It is a short name in small letters, with hyphens" % json.dumps(key, ensure_ascii=False))
            continue
        say = lambda what: out.append("%s %s" % (key, what))
        if ids.index(key) != i:
            say("is there twice")
        for f in ("name", "for", "never"):
            if not isinstance(t.get(f), str) or not t[f].strip():
                say("lacks %s" % {"name": "its name", "for": "what it is for", "never": "what it may never do"}[f])
        if t.get("kind") not in KINDS:
            say("has to be inside, optional or recommended")
        if t.get("cost") not in COSTS:
            say("has to be free or paid")
        if not isinstance(t.get("link", ""), str) or not re.fullmatch(r"(https://\S+)?", t.get("link", "")):
            say("has a link that does not start with https://")
        if not isinstance(t.get("key", ""), str) or not re.fullmatch("(%s)?" % NAME, t.get("key", "")):
            say("has a key that is not a name in capitals, like SOME_API_KEY")
        if not strings(t.get("hosts", []), HOST):
            say("has an address that is not a host, like api.example.com")
        if not strings(t.get("programs", []), r"[A-Za-z0-9._-]+"):
            say("has a program that is not one word, like node")
        if not isinstance(t.get("in_use", False), bool):
            say("has to say in_use with true or false")
        gate = t.get("gate")
        if gate is not None and not (isinstance(gate, dict) and isinstance(gate.get("on"), bool) and strings(gate.get("tools", []), r"\S+")):
            say("has a gate that lacks on, with true or false")
        elif gate and gate["on"] and not (gate.get("tools") or gate.get("commands")):
            say("has a gate that is on and does not say which tools it closes")
        if any(map(secret, texts(t))):
            say("contains what looks like the value of a key. Write only its name")
    return out


def manifest_problems(m):
    if not isinstance(m, dict):
        return ["it has to be an object"]
    out = []
    parts = {"tools": str, "hosts": dict, "variables": dict, "secrets": dict, "connectors": dict, "mcp": dict, "plugins": dict}
    for part, kind in parts.items():
        if not isinstance(m.get(part, []), list) or not all(isinstance(x, kind) for x in m.get(part, [])):
            out.append("%s has to be a list" % part)
    if out:
        return out
    for h in m.get("hosts", []):
        if not strings([h.get("host")], HOST):
            out.append("hosts: %s is not a host, like api.example.com" % json.dumps(h.get("host")))
    for part in ("variables", "secrets"):
        for v in m.get(part, []):
            if not strings([v.get("name")], NAME):
                out.append("%s: %s is not a name in capitals" % (part, json.dumps(v.get("name"))))
            if "value" in v:
                out.append("%s: %s has a value. Names only: the value lives in the password manager" % (part, v.get("name")))
    for part in ("connectors", "mcp", "plugins"):
        out += ["%s: one has no name" % part for x in m.get(part, []) if not str(x.get("name") or "").strip()]
    if any(map(secret, texts(m))):
        out.append("contains what looks like the value of a key. Write only its name")
    return out


def problems():
    """For validate.py. A brain works without these files."""
    out = []
    for path, check in ((TOOLS, tool_problems), (MANIFEST, manifest_problems)):
        text = read(path)
        if text:
            try:
                out += ["%s: %s" % (path, p) for p in check(json.loads(text))]
            except ValueError as e:
                out.append("%s cannot be read (%s)" % (path, e))
    return out


# ---- looking at this machine ----

def loaded(path, empty):
    try:
        return json.loads(read(path) or "null") or empty
    except ValueError:
        return empty


def outside(path):
    """A settings file of the person, outside the repository."""
    try:
        with open(os.path.join(os.path.expanduser("~"), path), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def cloud():
    return os.environ.get("CLAUDE_CODE_REMOTE") == "true"


def hooks_of(settings):
    return [(event, entry.get("matcher", ""), h.get("command", "")) for event, entries in settings.get("hooks", {}).items()
            for entry in entries for h in entry.get("hooks", [])]


def script_of(command):
    m = re.search(r"\.claude/hooks/[\w.-]+", command)
    return m.group(0) if m else command


def reach(host):
    import urllib.error  # it takes a while to load, and validate.py comes here at each save without asking for any address
    import urllib.request
    try:
        urllib.request.urlopen(urllib.request.Request("https://" + host, method="HEAD"), timeout=6)
        return True
    except urllib.error.HTTPError as e:
        return e.code != 403 or not cloud()  # in the cloud, the proxy says 403 to an address that is not on the list
    except (OSError, ValueError):
        return False


def look(hosts=False):
    """[(area, name, state, what we see, what to do)]. The states are ready, missing, off and ask."""
    import base
    out, m, tools = [], loaded(MANIFEST, {}), loaded(TOOLS, [])
    add = lambda area, name, state, says, do="": out.append({"area": area, "name": name, "state": state, "says": says, "do": do})

    area = "This machine"
    new = sys.version_info[:2] >= (3, 9)
    add(area, "Python", "ready" if new else "missing", "Version %d.%d." % sys.version_info[:2], "" if new else "Install Python 3.9 or newer.")
    who = speaker()
    add(area, "Who you are", "ready" if who else "missing", "It is %s, and git signs with that name." % who["name"] if who else "The email of git is of nobody in brain.json, so the agent has to ask who is speaking.",
        "" if who else 'git config user.email "your address in brain.json"')
    remote = bool(git("remote").strip())
    add(area, "A place to save", "ready" if remote else "missing", "The repository has a remote." if remote else "The repository is only on this machine. If it breaks, everything is lost.",
        "" if remote else "Create a private repository and connect it: git remote add origin <address>")
    merge = "merge_csv.py" in git("config", "merge.csvrows.driver")
    add(area, "Tables joined by row", "ready" if merge else "missing", "Two people can write in the same table." if merge else "git would join the tables by line.",
        "" if merge else "bash scripts/setup.sh")
    if not cloud():
        there = bool(shutil.which("claude"))
        add(area, "Claude Code", "ready" if there else "ask", "It is installed." if there else "It is not in the terminal. The desktop app also works.",
            "" if there else "https://code.claude.com/docs/en/setup")

    area = "Settings"
    settings = loaded(SETTINGS, None)
    if settings is None:
        add(area, SETTINGS, "missing", "It is not there, or it is not valid JSON. Then no hook runs.", "git checkout -- " + SETTINGS)
    else:
        hooks = sorted({script_of(c) for _, _, c in hooks_of(settings)})
        lost = [h for h in hooks if h.startswith(".claude/") and not os.path.exists(os.path.join(ROOT, h))]
        add(area, "Hooks", "missing" if lost else "ready", "These are in the settings and their file is not there: %s." % ", ".join(lost) if lost else "The %d scripts are there." % len(hooks),
            "Bring the file back, or take it out of the settings." if lost else "")
        if any(s.get("disableAllHooks") for s in (settings, loaded(".claude/settings.local.json", {}), outside(".claude/settings.json"))):
            add(area, "Hooks are off", "missing", "Some settings file has disableAllHooks, so none of them runs.", "Take disableAllHooks out of it.")
        add(area, "Hooks at work", "ask", "Only the start of a session shows it. It has to open with what is due and the state of the company.",
            "If it does not: " + ("start a cloud session with this repository alone. With several, their hooks are not loaded." if cloud() else "open Claude Code in this folder, say yes when it asks if you trust it, and look at /hooks."))

    area = "Tools"
    wanted = m.get("tools", [])
    for t in tools:
        name, programs = t.get("name", t.get("id", "")), t.get("programs", [])
        if t.get("kind") == "optional" and t["id"] in base.TOOLS:
            if base.ready(t["id"]):
                add(area, name, "ready", "Installed.")
            elif base.installing(t["id"]):
                add(area, name, "off", "It is being installed now.")
            else:
                add(area, name, "missing" if t["id"] in wanted else "off", "settings/environment.json asks for it and it is not here." if t["id"] in wanted else "Not installed. Nothing depends on it.",
                    "python3 scripts/tools/install.py " + t["id"])
        elif t.get("kind") == "recommended" and t.get("in_use") and (programs or t.get("key")):
            lost = [p for p in programs if not shutil.which(p)]
            add(area, name, "missing" if lost else "ready" if programs else "ask", "It needs %s." % " and ".join(lost) if lost else "Its program is here." if programs else "It needs %s, that cannot be seen from here." % t["key"],
                t.get("install", "") if lost else "" if programs else t.get("check", ""))

    area = "Variables and keys"
    for v in m.get("variables", []):
        has = bool(os.environ.get(v["name"]))
        if v.get("needed") or has:
            add(area, v["name"], "ready" if has else "missing", v.get("for", "") + ".", "" if has else "Add it to the environment. It is not a secret.")
    for v in m.get("secrets", []):
        if v.get("needed"):
            has = bool(os.environ.get(v["name"]))
            add(area, v["name"], "ready" if has else "ask" if cloud() else "missing", v.get("for", "") + ".", "" if has else
                "A network secret of the environment does not show here. Try one call to its service." if cloud() else "Its value is in: %s. Put it in the environment, never in the chat or in a file of the repository." % v.get("value_is_in", "unknown"))

    area = "Connections"
    for c in m.get("connectors", []):
        used = ", ".join(c.get("used_by", []))
        add(area, c["name"], "ask" if c.get("connected") else "off", ("A script cannot see it." if c.get("connected") else "settings/environment.json says that it is not connected.") + (" It is used by %s." % used if used else ""),
            c.get("check", "") if c.get("connected") else "")
    servers = (loaded(".mcp.json", {}) or {}).get("mcpServers", {})
    for s in m.get("mcp", []):
        there = s["name"] in servers
        add(area, s["name"], "ready" if there else "missing", "It is in .mcp.json. /mcp says if it answers." if there else "settings/environment.json names this server and .mcp.json does not have it.",
            "" if there else "claude mcp add --scope project " + s["name"])
    for name in sorted(set(servers) - {s["name"] for s in m.get("mcp", [])}):
        add(area, name, "missing", ".mcp.json has this server and settings/environment.json does not say what it is for.", "Write it down in settings/environment.json, or take it out.")
    plugins = {**outside(".claude/settings.json").get("enabledPlugins", {}), **(settings or {}).get("enabledPlugins", {})}
    for p in m.get("plugins", []):
        there = bool(plugins.get(p["name"]))
        add(area, p["name"], "ready" if there else "missing", p.get("for", "") + ".", "" if there else "/plugin install " + p["name"])

    area = "Tasks that run by themselves"
    routines = [r["id"] for r in loaded("routines/routines.json", []) if r.get("id")]
    ran = {r.get("routine") for r in records("routines/routine-log.csv")}
    never = [r for r in routines if r not in ran]
    if never:
        add(area, "Never ran", "ask", "%d of the %d tasks of routines/routines.json have never run: %s." % (len(never), len(routines), ", ".join(never)), "The skill rebuild schedules them in your account, if you want them.")
    elif routines:
        add(area, "Scheduled tasks", "ask", "The %d tasks of routines/routines.json have run some time. They live in the account of a person, so a script cannot see if they are still there." % len(routines), "python3 scripts/routines.py check")

    area = "Addresses it can reach"
    names = [h["host"] for h in m.get("hosts", []) if not h["host"].startswith("*.")]
    if hosts:
        for h in names:
            ok = reach(h)
            add(area, h, "ready" if ok else "missing", "It answers." if ok else "It does not answer from here.", "" if ok else "In a cloud environment, add it to the allowed domains." if cloud() else "Look at the connection, or at the firewall of the office.")
    elif names:
        add(area, "Hosts", "ask", "Not tried: %s." % ", ".join(names), "python3 scripts/environment.py check --hosts")
    return out


WORDS = {"missing": "MISSING", "ask": "ONLY A PERSON OR THE AGENT CAN TELL", "off": "NOT IN USE", "ready": "READY"}


def check(a):
    found, who = look(a.hosts), speaker()
    where = "cloud" if cloud() else "computer"
    print("This is %s%s.\n" % ("a cloud session" if cloud() else "a computer", " of " + who["name"] if who else ""))
    for state, title in WORDS.items():
        these = [f for f in found if f["state"] == state]
        if these:
            print(title)
            print("\n".join("- %s. %s%s" % (f["name"], f["says"], "\n  Do: " + f["do"] if f["do"] and state != "off" else "") for f in these) + "\n")
    missing = sum(f["state"] == "missing" for f in found)
    print("%s missing. The brain itself works with Python, git and Claude Code. The rest is extra." % (missing or "Nothing"))
    if a.save:
        now, name = clock(), who["id"] if who else "unknown"
        path = "context/environment/%s-%s.json" % (name, where)
        write(path, json.dumps({"person": name, "where": where, "date": now.date().isoformat(), "time": now.strftime("%H:%M"), "items": found}, indent=2, ensure_ascii=False) + "\n")
        print("Saved in %s. It has no keys, no addresses of people and no folders of this machine." % path)
    return 1 if missing else 0


def settings(_):
    """The settings with a reason next to each line. JSON has no comments, so they are in another file."""
    now, why = loaded(SETTINGS, {}), loaded(EXPLAINED, {})
    print("HOOKS. Programs that Claude Code runs at a fixed moment, whatever the agent thinks.\n")
    for event, matcher, command in hooks_of(now):
        mine = [x for x in why.get("hooks", []) if x["file"] == script_of(command) and x["event"] == event]
        # The same script can do two things, one with each tool. Then each one has its words, with the tools in "on".
        e = next((x for x in mine if x.get("on") == matcher), None) or next((x for x in mine if not x.get("on")), None)
        print("%s%s: %s" % (event, " on " + matcher if matcher else "", script_of(command)))
        print("  Does: %(does)s\n  Why: %(why)s\n  Without it: %(without)s\n" % e if e else "  Nobody has explained it. Add it to %s\n" % EXPLAINED)
    say = {"allow": "PERMISSIONS. Commands that run without asking you each time, on a computer. In the cloud of Anthropic this list is not read:\nhttps://code.claude.com/docs/en/cloud-environments#what-carries-over-from-your-setup\n", "ask": "\nALWAYS ASKS. A person presses yes each time.\n", "deny": "\nNEVER. What Claude may not run or open. It is told by the text of the command, so it stops a slip and not somebody who writes it in another way.\n"}
    for kind, title in say.items():
        print(title)
        for rule in now.get("permissions", {}).get(kind, []):
            e = explained(rule, why)
            print("%s\n  %s" % (rule, e["does"] + " " + e["why"] if e else "Nobody has explained it. Add it to %s" % EXPLAINED))
    print("\nHow to add one or take it out, what is shared and what is yours: context/tools.md")


def explained(rule, why):
    fits = [p for p in why.get("permissions", []) if rule.startswith(p["starts"])]
    return max(fits, key=lambda p: len(p["starts"]), default=None)


def listed(_):
    m = loaded(MANIFEST, {})
    say = lambda title, rows: print("%s\n%s\n" % (title, "\n".join("- " + r for r in rows) or "- none"))
    say("Prepared with", [m.get("setup", "")] if m.get("setup") else [])
    say("Optional tools", m.get("tools", []))
    say("Addresses to allow in a cloud environment", ["%s. %s" % (h["host"], h.get("for", "")) for h in m.get("hosts", [])])
    say("Variables, that are not secret", ["%s. %s" % (v["name"], v.get("for", "")) for v in m.get("variables", [])])
    say("Secrets, by name", ["%s. %s. Used in: %s. Its value is in: %s" % (v["name"], v.get("for", ""), v.get("used_in", "?"), v.get("value_is_in", "?")) for v in m.get("secrets", [])])
    say("Connections", ["%s, with the account %s. Blocked: %s" % (c["name"], c.get("account", "?"), c.get("blocked", "nothing")) + ("" if c.get("connected") else ". Not connected") for c in m.get("connectors", [])])
    say("MCP servers", [x["name"] for x in m.get("mcp", [])])
    say("Plugins", [x["name"] for x in m.get("plugins", [])])
    say("Tasks that run by themselves, from routines/routines.json", ["%s, %s" % (r["id"], r.get("when", "")) for r in loaded("routines/routines.json", [])])


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = a.add_subparsers(dest="what", required=True)
    c = sub.add_parser("check")
    c.add_argument("--hosts", action="store_true")
    c.add_argument("--save", action="store_true")
    c.set_defaults(does=check)
    sub.add_parser("settings").set_defaults(does=settings)
    sub.add_parser("list").set_defaults(does=listed)
    a = a.parse_args()
    sys.exit(a.does(a) or 0)


if __name__ == "__main__":
    main()
