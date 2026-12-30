#!/usr/bin/env python3
"""Makes scripts/data/zones.json from the list of time zones of this computer (Linux or macOS): the rule that each place follows now."""
import json
import os
import re
import sys
import zoneinfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import zones  # noqa: E402

rules = {}
for name in sorted(zoneinfo.available_timezones()):
    for folder in zoneinfo.TZPATH:
        path = os.path.join(folder, name)
        if os.path.isfile(path):
            with open(path, "rb") as f:
                rule = f.read().rsplit(b"\n", 2)[1].decode("ascii")  # the last line of the file is the rule from now on
            if re.fullmatch(r"UTC|[A-Za-z_]+(/[A-Za-z0-9_+-]+)+", name):
                zones.Place(name, rule)  # it stops here if it is not understood
                rules[name] = rule
            break
with open(os.path.join(ROOT, "scripts/data/zones.json"), "w", encoding="utf-8", newline="\n") as f:
    f.write("{\n" + ",\n".join("  %s: %s" % (json.dumps(n), json.dumps(r)) for n, r in rules.items()) + "\n}\n")
print("scripts/data/zones.json has %d places" % len(rules))
