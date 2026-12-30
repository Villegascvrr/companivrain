#!/usr/bin/env python3
"""Bring the data of this brain to the formats that this version of the engine writes. upgrade.py runs it, and it can be run again.

  python3 scripts/migrate.py            says what it would do
  python3 scripts/migrate.py --apply    does it

"schema_version" in brain.json says which formats a brain has. A brain that does not say it is from before, so it is 1.
Two rules for a new step. It only adds: the engine from before has to be able to read what it leaves, because the engine and the
data do not always arrive on the same day, and because upgrade.py --back brings the old engine and leaves the data. And running it
twice is the same as running it once. tests/test_upgrade.py checks both.
"""
import json
import sys

import market
from common import COMMENTS, DEALS, DO_NOT_CONTACT, LOG, PROPOSALS, need_columns, parse, read, read_json, write
from proposals import CHANGE
from settings import write_json
from validate import CLOSING


ABOUT = "What each paid service may spend in a month, in credits. One that is not here is off. An agent cannot give itself money: a change counts and reaches the others when a person says yes."


def lacks(path, columns):
    header, _ = parse(read(path))
    return [c for c in columns if header and c not in header]


def later_columns(apply):
    """The columns that came later: why and when each deal ended, until when somebody asked us not to write, what a message in another language says, what was done with a correction, and what a proposal is about."""
    out = []
    for path, columns in ((DEALS, CLOSING), (DO_NOT_CONTACT, ("until",)), (LOG, ("translation",)),
                          (COMMENTS, ("answer", "answered_by", "answered_on")), (PROPOSALS, CHANGE)):
        new = lacks(path, columns)
        if new:
            out.append("%s gets the column%s %s, empty" % (path, "s" if len(new) > 1 else "", ", ".join(new)))
            if apply:
                need_columns(path, new)
    return out


def limits_apart(apply):
    """What each paid service may spend, in a file of its own, because a change in it waits for the yes of a person. market.json keeps what it had, for the engine from before."""
    try:
        had = market.limits(json.dumps({"providers": json.loads(read(market.MARKET) or "{}").get("providers")}))
    except (ValueError, AttributeError):
        had = {}
    if market.limits() or read(market.LIMITS).strip() and not had:
        return []
    if apply:
        write(market.LIMITS, json.dumps({"about": ABOUT, "providers": [{"id": k, "month": v} for k, v in had.items()]}, indent=2, ensure_ascii=False) + "\n")
    return ["%s says what each paid service may spend in a month%s" % (market.LIMITS, ", as market.json did: %s. It counts when a person says yes to it, in the next save" % ", ".join("%s %d" % x for x in had.items()) if had else ". All of them are off")]


STEPS = {2: later_columns, 3: limits_apart}  # {the version it leaves: what it does}
SCHEMA = max(STEPS)


def version():
    v = read_json("brain.json").get("schema_version", 1)
    return v if isinstance(v, int) and not isinstance(v, bool) and v > 0 else 1


def migrate(apply=False):
    """What changes, in sentences."""
    have, out = version(), []
    for v in sorted(STEPS):
        if v > have:
            out += STEPS[v](apply)
    if have < SCHEMA:
        out.append("brain.json says that the formats are the ones of version %d" % SCHEMA)
        if apply:
            text = read("brain.json")
            write("brain.json", write_json(text, {**json.loads(text), "schema_version": SCHEMA}))
    return out


def wrong():
    """A brain that a newer engine has already changed. This one could write in it what the other does not understand."""
    have = version()
    return ["brain.json: the formats of this brain are version %d, and this engine knows up to %d. Somebody upgraded it. Bring in the new "
            "engine: python3 scripts/upgrade.py" % (have, SCHEMA)] if have > SCHEMA else []


if __name__ == "__main__":
    if sys.argv[1:] not in ([], ["--apply"]):
        sys.exit(__doc__)
    found = migrate("--apply" in sys.argv)
    print("\n".join("- " + t for t in found) or "Nothing to do. The formats are the ones of version %d." % SCHEMA)
