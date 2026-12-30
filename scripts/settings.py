#!/usr/bin/env python3
"""Change the pipelines, their stages and the people, with the same rules as Settings in the app.

  python3 scripts/settings.py pipeline list                               (and the ready ones that can be added)
  python3 scripts/settings.py pipeline add --from partners                (one that is ready. With a name first, it is called like that)
  python3 scripts/settings.py pipeline add "Tenders" --about "Public contracts"
  python3 scripts/settings.py pipeline rename "Partners" "Resellers"
  python3 scripts/settings.py pipeline move "Partners" --first            (or --after "Expansion")
  python3 scripts/settings.py pipeline set "Partners" --about "Who sells for us" --customers no     (no: a win there is not somebody who pays)
  python3 scripts/settings.py pipeline remove "Tenders" --to "New business" --stage "Discovery"      (its open deals go there)
  python3 scripts/settings.py pipeline upgrade --name "New business"      (a brain.json that only has "stages": they go inside a pipeline)

  python3 scripts/settings.py stage list
  python3 scripts/settings.py stage rename "Pilot" "Free test"
  python3 scripts/settings.py stage add "Legal" --after "Proposal" --needs next_date
  python3 scripts/settings.py stage add "Declined by us" --result lost
  python3 scripts/settings.py stage move "Legal" --after "Pilot"           (or --first)
  python3 scripts/settings.py stage set "Pilot" --about "They use it for a month" --proof "They gave us the day it ends" --needs next_date
  python3 scripts/settings.py stage remove "Legal" --to "Proposal"        (its deals move there)
  python3 scripts/settings.py stage then "Proposal" "Ask if they have read it" --days 3 --kind call      (or --none)
  python3 scripts/settings.py person add "Ana Ruiz" --email ana@example.com --role "Sales"
  python3 scripts/settings.py person left "Ana" --to "Leo"                (what is open goes to Leo)

When two pipelines have a stage with the same name, say which with --pipeline.
A pipeline, a stage or a person can be said by name or by id. A new name never changes an id, so nothing that points to it breaks.
Everything else of brain.json is changed in the app, in Settings, or by hand. scripts/validate.py checks it.
"""
import argparse
import json
import re
import sys
import unicodedata

from common import DEALS, FOLLOW_UPS, LONGEST_ID, SUBSCRIPTIONS, closed, config, edited, need_columns, parse, pipelines_of, read, read_json, records, settled, today, with_words, write
from crm import closing, pick
from validate import CLOSING, FIELDS, PIPELINE, check_config, configuration

CONFIG = "brain.json"

# ---- How a settings file is written ----
# One stage, person or item of a list in each line, so two people who touch different ones do not clash in git. What has not
# changed keeps the text it had, letter by letter. web/src/lib/brain/brainJson.ts writes the same.

SPACE = re.compile(r"\s*")


def node(text, i=0):
    """What is at a place of a JSON text: its text, its value, and the nodes inside it."""
    i = SPACE.match(text, i).end()
    value, end = json.JSONDecoder().raw_decode(text, i)
    out = {"text": text[i:end], "value": value}
    at = SPACE.match(text, i + 1).end()
    if isinstance(value, list):
        out["items"] = []
        while text[at] != "]":
            child, at = node(text, at)
            out["items"].append(child)
            at = SPACE.match(text, at).end()
            at = SPACE.match(text, at + 1).end() if text[at] == "," else at
    elif isinstance(value, dict):
        out["keys"] = {}
        while text[at] != "}":
            key, at = json.JSONDecoder().raw_decode(text, at)
            child, at = node(text, SPACE.match(text, at).end() + 1)
            out["keys"][key] = child
            at = SPACE.match(text, at).end()
            at = SPACE.match(text, at + 1).end() if text[at] == "," else at
    return out, end


def scalar(v):
    return json.dumps(v, ensure_ascii=False)


def inline(v, tight=False):
    if isinstance(v, list):
        return "[%s]" % ", ".join(inline(x, tight) for x in v)
    if not isinstance(v, dict):
        return scalar(v)
    cells = ", ".join("%s: %s" % (scalar(k), inline(x, tight)) for k, x in v.items())
    return "{}" if not cells else ("{%s}" if tight else "{ %s }") % cells


def of_objects(v):
    return isinstance(v, list) and bool(v) and all(isinstance(x, dict) for x in v)


def same(a, b):
    return json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)


def render(v, was, depth):
    if was and same(v, was["value"]):
        return was["text"]
    pad, end = "  " * (depth + 1), "  " * depth
    if of_objects(v):
        items = (was or {}).get("items") or []
        long = bool(items) and all("\n" in x["text"] for x in items)
        tight = bool(items) and items[0]["text"].startswith('{"')

        def entry(x):
            old = next((o["text"] for o in items if same(o["value"], x)), None)
            if old is not None:
                return old
            if any(of_objects(y) for y in x.values()):  # a pipeline: each of its stages keeps its own line
                return render(x, next((o for o in items if o["value"].get("id") == x.get("id")), None), depth + 1)
            return json.dumps(x, indent=2, ensure_ascii=False).replace("\n", "\n" + pad) if long else inline(x, tight)
        return "[\n%s\n%s]" % (",\n".join(pad + entry(x) for x in v), end)
    if isinstance(v, dict) and v and (depth == 0 or (was and "\n" in was["text"]) or any(of_objects(x) for x in v.values())):
        keys = (was or {}).get("keys") or {}
        return "{\n%s\n%s}" % (",\n".join("%s%s: %s" % (pad, scalar(k), render(x, keys.get(k), depth + 1)) for k, x in v.items()), end)
    return inline(v)


def write_json(old, value):
    return render(value, node(old)[0] if old and old.strip() else None, 0) + "\n"


# ---- Rules that the app has too (web/src/lib/brain/settings.ts) ----



EMAIL_OF_SOMEBODY = re.compile(r"[^@\s]+@[^@\s]+")  # no more than this: git takes an address like ana@laptop


def slug(name):
    """The id of something new, from the name it starts with: small letters without accents, and _ for the rest."""
    plain = "".join(c for c in unicodedata.normalize("NFD", name) if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9]+", "_", plain).strip("_")[:LONGEST_ID].rstrip("_") or "item"


def new_id(name, taken):
    first, i, n = slug(name), slug(name), 2
    while i in taken:
        i, n = "%s_%d" % (first, n), n + 1
    return i


def person_id(name, taken):
    """The first name, or the whole name if somebody has it already."""
    first = slug(name.split()[0]) if name.split() else "item"
    return first if first not in taken else new_id(name, taken)


def save(c, changed=()):
    """Writes brain.json and the tables that go with it, only if everything is right."""
    wrong = check_config(c, {t: parse(read(path))[0] for t, path in FIELDS.items()})
    if wrong:
        sys.exit("Nothing was changed.\n" + "\n".join("- " + w for w in wrong))
    write(CONFIG, write_json(read(CONFIG), c))
    for path, text in changed:
        write(path, text)


def one_of(items, said, what, where):
    """One of a list, said by name or by id."""
    found = pick([{**x, "name": x.get("name") or x["id"]} for x in items], said, what, where)
    return next(x for x in items if x["id"] == found)


def count(n, one, many=None):
    return "%d %s" % (n, one if n == 1 else many or one + "s")


def ready():
    """The pipelines that somebody can start from. The app and the page "Make yours" show the same."""
    return json.loads(read("scripts/data/stages.json"))


def in_order(x, first):
    """The keys of a stage or a pipeline as they are always written, and no empty text."""
    old = dict(x)
    x.clear()
    x.update({k: old[k] for k in [*[k for k in first if k in old], *[k for k in old if k not in first]] if old[k] != ""})


def fresh(pipe, c):
    """A ready pipeline to put in this brain. An id that is taken gets the one of its pipeline in front: expansion_proposal."""
    taken = [s["id"] for p in pipelines_of(c) for s in p["stages"]] + [s["id"] for s in (c.get("retired") or {}).get("stages", [])]
    out = {**pipe, "id": new_id(pipe["id"], [p["id"] for p in pipelines_of(c)]), "stages": []}
    for s in pipe["stages"]:
        i = s["id"] if s["id"] not in taken else new_id("%s_%s" % (out["id"], s["id"]), taken)
        taken.append(i)
        out["stages"].append({**s, "id": i})
    return out


def upgrade(c, name="Sales"):
    """The same brain.json with its stages inside a pipeline. Nothing else changes: not an id, not a deal."""
    if c.get("pipelines") or not c.get("stages"):
        return c
    pipe = {"id": slug(name), "name": name, "stages": c["stages"]}
    return {("pipelines" if k == "stages" else k): ([pipe] if k == "stages" else v) for k, v in c.items() if k != "pipelines"}


def pipeline_command(a, c):
    find = lambda said: one_of(c.get("pipelines") or pipelines_of(c), said, "pipeline", "Settings, Pipeline")
    if a.what == "list":
        for p in pipelines_of(c):
            ids = {s["id"] for s in p["stages"]}
            print("%-18s %-9s %s%s" % (p.get("name") or p["id"], count(sum(d["stage"] in ids for d in records(DEALS)), "deal"), ", ".join(s.get("name") or s["id"] for s in p["stages"]),
                                       "" if p.get("customers", True) else ". A win here is not a customer"))
        return print("\nReady to add, with pipeline add --from:\n" + "\n".join("  %-14s %s" % (x["id"], x["about"]) for x in ready()))
    if a.what == "upgrade":
        if c.get("pipelines"):
            sys.exit("It has pipelines already: %s" % ", ".join(p["name"] for p in c["pipelines"]))
        if not c.get("stages"):
            sys.exit("There are no stages to put in a pipeline. Add one: pipeline add --from software")
        c = upgrade(c, a.name.strip())
        save(c)
        return print("The %d stages are in a pipeline called %s. Every deal stays where it is." % (len(c["pipelines"][0]["stages"]), a.name.strip()))
    if a.what == "add":
        c = upgrade(c)
        c.setdefault("pipelines", [])
        if a.source:
            new = [dict(p) for p in next(x for x in ready() if x["id"] == a.source)["pipelines"]]
            if a.name and len(new) > 1:
                sys.exit("%s brings %d pipelines, each with its name. Add it without one, and rename them later" % (a.source, len(new)))
        elif a.name:
            new = [{"id": slug(a.name), "name": a.name.strip(), "about": "", "stages": [
                {"id": "contacted", "name": "Contacted", "needs": []}, {"id": "won", "name": "Closed won", "needs": [], "closed": True, "result": "won"},
                {"id": "lost", "name": "Closed lost", "needs": ["lost_reason"], "closed": True, "result": "lost"}]}]
        else:
            sys.exit("Say its name, or --from one of: " + ", ".join(x["id"] for x in ready()))
        for p in new:
            p.update({k: v for k, v in (("name", a.name.strip()), ("about", a.about.strip())) if v})
            p.update({"id": slug(a.name)} if a.name.strip() else {})
            c["pipelines"].append(fresh({k: v for k, v in p.items() if v != ""}, c))
        save(c)
        return print("\n".join("%s is a pipeline now: %s." % (p["name"], ", ".join(s["name"] for s in p["stages"])) for p in c["pipelines"][-len(new):]))
    if not c.get("pipelines"):
        c = upgrade(c)
    if a.what == "remove":
        return remove_pipeline(a, c, find)
    p = find(a.name)
    if a.what == "rename":
        old, p["name"] = p["name"], a.to_name.strip()
        said = "%s is called %s now. Its deals stay where they are." % (old, p["name"])
    elif a.what == "move":
        if not a.first and not a.after:
            sys.exit('Say where: --first, or --after "another pipeline"')
        after = find(a.after) if a.after else None
        c["pipelines"].remove(p)
        c["pipelines"].insert(0 if a.first else c["pipelines"].index(after) + 1, p)
        said = "The order is now: " + ", ".join(x["name"] for x in c["pipelines"])
    else:
        if a.about is None and not a.customers:
            sys.exit("Say what changes: --about or --customers")
        p.update({"about": a.about.strip()} if a.about is not None else {})
        if a.customers == "no":
            p["customers"] = False
        elif a.customers:
            p.pop("customers", None)
        stages = p.pop("stages")
        in_order(p, ("id", "name"))
        p["stages"] = stages
        said = "%s: %s%s" % (p["name"], p.get("about") or "nobody says what it is for", ". A win here is %s" % ("somebody who pays" if p.get("customers", True) else "not a customer"))
    save(c)
    print(said)


def remove_pipeline(a, c, find):
    """Its open deals go to one stage, and the ones that ended go to the same end in the other pipeline. web/src/lib/brain/settings.ts does the same."""
    p = find(a.name)
    others = [x for x in c["pipelines"] if x is not p]
    if not others:
        sys.exit("%s is the only pipeline. Add another one first." % p["name"])
    mine = {s["id"]: settled(s).get("result") for s in p["stages"]}
    held = [d for d in records(DEALS) if d["stage"] in mine]
    if held and not a.to:
        sys.exit('%s in %s. Say where they go: --to "another pipeline"' % (count(len(held), "deal is", "deals are"), p["name"]))
    to = one_of(others, a.to, "pipeline", "Settings, Pipeline") if a.to else others[0]
    if any(mine[d["stage"]] == "won" for d in held) and p.get("customers", True) != to.get("customers", True):
        sys.exit("%s has deals that were won, and a win in %s is another thing. Send them to a pipeline that ends in the same, or keep this one." % (p["name"], to["name"]))
    ends = {}
    for s in reversed(to["stages"]):
        ends[settled(s).get("result")] = s["id"]
    if a.stage:
        ends[None] = one_of([s for s in to["stages"] if not settled(s)["closed"]], a.stage, "open stage", "Settings, Pipeline")["id"]
    c["pipelines"] = others
    c.setdefault("retired", {}).setdefault("stages", []).extend(
        {"id": s["id"], "name": s["name"], "moved_to": ends[mine[s["id"]]], "on": today().isoformat()} for s in p["stages"])
    text = read(DEALS)
    if held:
        need_columns(DEALS, [PIPELINE])
        text, _ = edited(DEALS, lambda d: {"stage": ends[mine[d["stage"]]], PIPELINE: to["id"]} if d["stage"] in mine else None)
    save(c, [(DEALS, text)] if held else [])
    print("%s is not a pipeline any more. %s" % (p["name"], "%s in %s now." % (count(len(held), "deal is", "deals are"), to["name"]) if held else "It had no deals."))


def stage_command(a, c):
    if not c.get("pipelines"):
        c.setdefault("stages", [])
    pipes = c.get("pipelines") or [{"id": "sales", "name": "Sales", "stages": c["stages"]}]
    if getattr(a, "pipeline", ""):
        pipes = [one_of(pipes, a.pipeline, "pipeline", "Settings, Pipeline")]
    names = lambda s: {s["id"], (s.get("name") or s["id"]).strip().lower()}

    def find(said):
        """(the stage, the stages of its pipeline). One name can be in two pipelines."""
        hits = [(s, p) for p in pipes for s in p["stages"] if s["id"] == said] or [(s, p) for p in pipes for s in p["stages"] if said.strip().lower() in names(s)]
        if len(hits) > 1:
            sys.exit("%s is a stage of %s. Say which: --pipeline" % (said, " and of ".join(p["name"] for _, p in hits)))
        s = hits[0][0] if hits else one_of([x for p in pipes for x in p["stages"]], said, "stage", "Settings, Pipeline")
        return s, next(p["stages"] for p in pipes if any(x is s for x in p["stages"]))
    if a.what == "list":
        here = [d["stage"] for d in records(DEALS)]
        for p in pipes:
            if c.get("pipelines"):
                print("%s%s" % (p["name"], ": " + p["about"] if p.get("about") else ""))
            for raw in p["stages"]:
                s = settled(raw)
                then = '. Then, in %s: "%s"' % (count(s["then"]["days"], "day"), s["then"]["what"]) if s.get("then") else ""
                needs = "needs " + ", ".join(s["needs"]) if s["needs"] else "needs nothing"
                print("%-24s %-6s %-10s %s%s%s" % (s["name"], s.get("result") or "open", count(here.count(s["id"]), "deal"), needs, ". To be here: " + s["proof"] if s.get("proof") else "", then))
        return
    listed = lambda text: [n.strip() for n in text.split(",") if n.strip()]
    if a.what in ("rename", "set"):
        s, _ = find(a.name)
        if a.what == "rename":
            old, s["name"] = s.get("name") or s["id"], a.to_name.strip()
            save(c)
            return print("%s is called %s now. Its deals stay where they are." % (old, s["name"]))
        new = {k: v for k, v in (("about", a.about), ("proof", a.proof), ("needs", a.needs)) if v is not None}
        if not new:
            sys.exit("Say what changes: --about, --proof or --needs")
        s.update({k: listed(v) if k == "needs" else v.strip() for k, v in new.items()})
        said = "%s: %s" % (s["name"], ". ".join("%s: %s" % (k, (", ".join(s[k]) if k == "needs" else s[k]) or "nothing") for k in new))
        in_order(s, ("id", "name", "about", "proof", "needs"))
        save(c)
        return print(said)
    if a.what == "add":
        after, stages = find(a.after) if a.after else (None, pipes[0]["stages"])
        gone = [x["id"] for x in (c.get("retired") or {}).get("stages", [])]
        taken = [x["id"] for p in c.get("pipelines") or pipes for x in p["stages"]] + gone
        s = {"id": new_id(a.name, taken), "name": a.name.strip()}
        s.update({k: v.strip() for k, v in (("about", a.about), ("proof", a.proof)) if v and v.strip()})
        s["needs"] = listed(a.needs or "")
        if a.result:
            s.update(closed=True, result=a.result)
        # an open one goes before the ones that end a deal, and one that ends it goes last
        at = stages.index(after) + 1 if after else len(stages) if a.result else next((i for i, x in enumerate(stages) if settled(x)["closed"]), len(stages))
        stages.insert(at, s)
        save(c)
        return print("%s is a stage now, %s." % (s["name"], "after " + stages[at - 1]["name"] if at else "the first one"))
    if a.what == "move":
        s, stages = find(a.name)
        if not a.first and not a.after:
            sys.exit('Say where: --first, or --after "another stage"')
        after = one_of(stages, a.after, "stage", "Settings, Pipeline") if a.after else None
        stages.remove(s)
        stages.insert(0 if a.first else stages.index(after) + 1, s)
        save(c)
        return print("The order is now: " + ", ".join(x["name"] for x in stages))
    s, stages = find(a.name)
    if a.what == "then":
        s.pop("then", None)
        if a.do:
            s["then"] = {"what": a.do.strip(), "days": a.days, "kind": pick(config()["kinds"], a.what_kind, "kind", "Settings, Lists")}
        elif not a.none:
            sys.exit('Say what to do, in quotes, or --none')
        save(c)
        return print("When a deal comes into %s, %s." % (s["name"], '"%s" is next, in %s' % (a.do.strip(), count(a.days, "day")) if a.do else "nothing opens by itself"))
    others = [x for x in stages if x is not s]
    held = [d for d in records(DEALS) if d["stage"] == s["id"]]
    if held and not a.to:
        sys.exit('%s in %s. Say where they go: --to "another stage"' % (count(len(held), "deal is", "deals are"), s["name"]))
    result = settled(s).get("result")
    alike = [x for x in others if settled(x).get("result") == result]
    if not alike:
        sys.exit("%s is the only stage for the deals that are %s. Add another one first." % (s["name"], result or "open"))
    to = one_of(others, a.to, "stage", "Settings, Pipeline") if a.to else near(stages, s, alike)
    stages.remove(s)
    retired = c.setdefault("retired", {}).setdefault("stages", [])
    retired.append({"id": s["id"], "name": s["name"], "moved_to": to["id"], "on": today().isoformat()})
    if held and settled(to)["closed"]:
        need_columns(DEALS, CLOSING)
    text, n = edited(DEALS, lambda d: {"stage": to["id"], **closing(d, {**d, "stage": to["id"]})} if d["stage"] == s["id"] else None)
    save(c, [(DEALS, text)] if n else [])
    print("%s is not a stage any more. %s" % (s["name"], "%s in %s now." % (count(n, "deal is", "deals are"), to["name"]) if n else "It had no deals."))


def near(stages, s, alike):
    """Where a stage with no deals points to: the one before it, or the one after."""
    before = [x for x in stages[:stages.index(s)] if x in alike]
    return before[-1] if before else alike[0]


def person_command(a, c):
    people = c.setdefault("people", [])
    if a.what == "add":
        with_words(a.name, "the name of the person")
        if a.email.strip() and not EMAIL_OF_SOMEBODY.fullmatch(a.email.strip()):
            sys.exit("Nothing was changed. %s is not an email. It has to be the one that they have in git, like ana@example.com" % a.email.strip())
        p = {"id": person_id(a.name, [x["id"] for x in people]), "name": a.name.strip()}
        p.update({k: v.strip() for k, v in (("email", a.email), ("role", a.role), ("github", a.github)) if v.strip()})
        people.append(p)
        save(c)
        return print("%s works here now, with the id %s." % (p["name"], p["id"]))
    here = [p for p in people if not p.get("left")]
    p = one_of(here, a.name, "person", "Settings, People")
    gone = closed()
    jobs = [(DEALS, lambda d: d["owner"] == p["id"] and d["stage"] not in gone, "deal"),
            (FOLLOW_UPS, lambda d: d["owner"] == p["id"] and d["status"] in ("open", "waiting"), "follow-up"),
            (SUBSCRIPTIONS, lambda d: d["owner"] == p["id"] and d["status"] == "active", "subscription")]
    found = [(path, test, what, sum(1 for d in records(path) if test(d))) for path, test, what in jobs if read(path)]
    carries = [count(n, what) for _, _, what, n in found if n]
    if carries and not a.to:
        sys.exit('%s carries %s. Say who takes them: --to "another person"' % (p["name"], ", ".join(carries)))
    to = one_of([x for x in here if x is not p], a.to, "person", "Settings, People") if a.to else None
    p["left"] = today().isoformat()
    save(c, [(path, edited(path, lambda d: {"owner": to["id"]} if test(d) else None)[0]) for path, test, _, n in found if n])
    print("%s has left.%s What %s did keeps the name." % (p["name"], " %s takes %s." % (to["name"], ", ".join(carries)) if carries else "", p["name"].split()[0]))


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    kinds = a.add_subparsers(dest="kind", required=True)
    pipeline = kinds.add_parser("pipeline").add_subparsers(dest="what", required=True)
    pipeline.add_parser("list")
    p = pipeline.add_parser("add")
    p.add_argument("name", nargs="?", default="")
    p.add_argument("--from", dest="source", choices=[x["id"] for x in ready()], help="one that is ready")
    p.add_argument("--about", default="", help="what it is for, in one line")
    p = pipeline.add_parser("rename")
    p.add_argument("name")
    p.add_argument("to_name", metavar="new name")
    p = pipeline.add_parser("move")
    p.add_argument("name")
    p.add_argument("--after", default="")
    p.add_argument("--first", action="store_true")
    p = pipeline.add_parser("set")
    p.add_argument("name")
    p.add_argument("--about")
    p.add_argument("--customers", choices=("yes", "no"), help="is a win there somebody who pays")
    p = pipeline.add_parser("remove")
    p.add_argument("name")
    p.add_argument("--to", default="", help="the pipeline where its deals go")
    p.add_argument("--stage", default="", help="and the stage for the open ones. Without it, the first")
    pipeline.add_parser("upgrade").add_argument("--name", default="Sales")
    stage = kinds.add_parser("stage").add_subparsers(dest="what", required=True)
    p = stage.add_parser("list")
    p.add_argument("--pipeline", default="")
    for name in ("rename", "set", "add", "move", "then", "remove"):
        p = stage.add_parser(name, help="the task that opens by itself when a deal comes in" if name == "then" else None)
        p.add_argument("name")
        if name == "rename":
            p.add_argument("to_name", metavar="new name")
        if name in ("set", "add"):
            p.add_argument("--about", help="what it means that a deal is here")
            p.add_argument("--proof", help="what the buyer did to get here")
            p.add_argument("--needs", help="columns with commas between them: next_step,value_eur")
        if name in ("add", "move"):
            p.add_argument("--after", default="")
        if name == "add":
            p.add_argument("--result", choices=("won", "lost"))
        if name == "move":
            p.add_argument("--first", action="store_true")
        if name == "then":
            p.add_argument("do", nargs="?", help="what to do, in one sentence")
            p.add_argument("--days", type=int, default=3)
            p.add_argument("--kind", dest="what_kind", default="call")
            p.add_argument("--none", action="store_true")
        if name == "remove":
            p.add_argument("--to", default="")
        p.add_argument("--pipeline", default="", help="when two of them have a stage with that name")
    person = kinds.add_parser("person").add_subparsers(dest="what", required=True)
    p = person.add_parser("add")
    p.add_argument("name")
    for x in ("--email", "--role", "--github"):
        p.add_argument(x, default="")
    p = person.add_parser("left")
    p.add_argument("name")
    p.add_argument("--to", default="")
    a = a.parse_args()
    wrong = configuration()
    if wrong:
        sys.exit("Fix this first:\n" + "\n".join("- " + w for w in wrong))
    {"pipeline": pipeline_command, "stage": stage_command, "person": person_command}[a.kind](a, read_json(CONFIG))


if __name__ == "__main__":
    main()
