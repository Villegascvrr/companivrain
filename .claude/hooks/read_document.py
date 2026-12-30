#!/usr/bin/env python3
"""PreToolUse on Read: a PDF, Word, PowerPoint or Excel file is read as text, which costs a fraction of reading it as pictures.

It only speaks when this machine can convert the file. If it cannot, the reading goes on as always.
"""
import json
import os
import shlex
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "scripts", "tools"))


def reason(given):
    from documents import KINDS, can_convert
    path = given.get("file_path") or ""
    # With `pages` somebody wants to see how those pages look, or it is a scan.
    if not path.lower().endswith(KINDS) or given.get("pages") or not os.path.isfile(path) or not can_convert(path):
        return ""
    return ("Read this file as text. Run: python3 scripts/tools/documents.py %s\nThen read the file that it names. "
            "To see how some pages look, or if it is a scan, read the original with `pages`." % shlex.quote(path))


if __name__ == "__main__":
    try:
        why = reason(json.load(sys.stdin).get("tool_input", {}))
        if why:
            print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": why}}))
    except Exception as e:
        print("read_document hook failed: %s" % e, file=sys.stderr)
