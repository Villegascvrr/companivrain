#!/usr/bin/env python3
"""What the others saved, while the session is open.

UserPromptSubmit, in the background: it looks at the shared repository while the agent already works, and says what it finds.
context.py says what was found before the message, so nobody waits for this one. SessionEnd: nobody has to watch any more.
"""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "scripts"))
import others
from common import named


def main():
    data = json.load(sys.stdin)
    if "cursor_version" in data:  # there elsewhere.py does this
        return
    if data.get("hook_event_name") == "SessionEnd":
        others.store("watch", {})
        return
    others.waiting()
    if others.look():
        companies, people, _ = named(data.get("prompt") or "")
        on = [c["company_id"] for c in companies] + [p["company_id"] for p in people if p["company_id"]]
        text = others.news(data.get("session_id") or "", list(dict.fromkeys(on)))
        if text:
            print(json.dumps({"hookSpecificOutput": {"hookEventName": "UserPromptSubmit", "additionalContext": text}}))


if __name__ == "__main__":
    try:
        main()
    except (Exception, SystemExit) as e:  # what the others did can wait for the next save
        print("others hook failed: %s" % e, file=sys.stderr)
