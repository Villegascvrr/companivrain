#!/usr/bin/env python3
"""PreToolUse: how the thing that the agent is about to do is done here. A skill, a row of the CRM, a message or an event.

The person does not always say it: "answer Yann" ends in a quote. The words live in playbooks/ways.csv, and scripts/ways.py finds them.
"""
import json
import os
import sys


def main():
    call = json.load(sys.stdin)
    if call.get("tool_name") in ("Bash", "PowerShell") and "scripts/" not in (call.get("tool_input") or {}).get("command", ""):
        return  # most commands have nothing to do with this, and nobody waits for them
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "scripts"))
    import ways
    text = ways.for_tool(call)
    if text:
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "additionalContext": text}}))


if __name__ == "__main__":
    try:
        main()
    except (Exception, SystemExit) as e:
        print("ways hook failed: %s" % e, file=sys.stderr)
