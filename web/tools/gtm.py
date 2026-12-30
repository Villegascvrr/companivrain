#!/usr/bin/env python3
"""Make web/src/site/gtm.json, what the scripts of go to market say of the example and of a new brain, for the page "Go to market".

  python3 web/tools/gtm.py            writes it
  python3 web/tools/gtm.py --check    says if it is still what they say. web/tests/gtmsite.test.ts runs it
"""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from path import Brain  # noqa: E402

OUT = "web/src/site/gtm.json"
ASKED = {"goal": ("gtm.py", "goal"), "deal": ("deals.py", "D0002"), "ask": ("accounts.py", "ask"), "size": ("experiments.py", "size", "--from", "10", "--people", "40")}


def of_example(*args):
    r = subprocess.run([sys.executable, "scripts/" + args[0], *args[1:]], cwd=ROOT, env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1"}, capture_output=True, text=True)
    if r.returncode:
        sys.exit("%s\n%s%s" % (args, r.stdout, r.stderr))
    return r.stdout.strip()


def main():
    out = {k: of_example(*args) for k, args in ASKED.items()}
    out["first"] = Brain().run("gtm.py")
    text = json.dumps(out, indent=1, ensure_ascii=False) + "\n"
    path = os.path.join(ROOT, OUT)
    if "--check" in sys.argv:
        with open(path, encoding="utf-8") as f:
            sys.exit(None if f.read() == text else "%s is old. Run python3 web/tools/gtm.py" % OUT)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


if __name__ == "__main__":
    main()
