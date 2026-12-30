#!/usr/bin/env python3
"""The tables that you make for yourselves: machines, samples, candidates, whatever has rows. Each one is a CSV in tables/ and
brain.json says what its columns are. The app shows them as a table, a board or a calendar. It writes the same from "New table".

  tables.py list                                                 the tables there are, with their columns
  tables.py new "Machines" --about "What we have" --column "Name" --column "State:choice:Works, To look at, Stopped" \\
                            --column "Next check:date" --column "Company:company" --by-column "State"
                                       the first column is the name of each row, and is a text.
                                       Types: text, choice, date, number, yesno, who (somebody of the team), company, person
  tables.py show machines [--where State=Works] [--company C0004]
  tables.py add machines Name="Saw 2" State=Works "Next check=2027-04-02"          prints its id
  tables.py set MA0003 State=Stopped                             some cells of one row. An empty value empties it
  tables.py column machines "Price:number"                      one more column, at the end
  tables.py option machines State "On loan"                     one more value for a column with a list
  tables.py fill machines < rows.csv                            many rows at once, from a CSV whose first line has the names

A column is said by its name or its id. Every value is checked first, and nothing is written when one is wrong.
"""
import argparse
import json
import os
import re
import sys

from common import COMPANIES, OWN_COLUMNS, OWN_TYPES, PEOPLE, ROOT, add_row, config, edit_row, line, need_columns, own_tables, parse, plain, read, read_json, records, with_words, write
from settings import slug, write_json
from validate import configuration, wrong_type

KEY = "row_id"


def raw():
    return read_json("brain.json")


def column_id(name, kind, taken):
    if kind in OWN_COLUMNS:
        return OWN_COLUMNS[kind]
    base = slug(name)
    n, i = 1, base
    while i in (KEY, *OWN_COLUMNS.values(), *taken):
        n += 1
        i = "%s_%d" % (base, n)
    return i


def letters_for(name, taken):
    """The two letters of the ids of its rows: the first ones of its name that nobody uses."""
    words = [w for w in re.sub(r"[^A-Z_]", "", column_id(name, "text", ()).upper()).split("_") if w]
    whole = "".join(words)
    first = [words[0][0] + words[1][0]] if len(words) > 1 else []
    every = [chr(65 + i // 26) + chr(65 + i % 26) for i in range(676)]
    return next(x for x in first + [whole[0] + c for c in whole[1:]] + every if x not in taken)


def column_of(said, taken):
    """"State:choice:To do, Doing" -> what brain.json says of that column."""
    parts = [p.strip() for p in said.split(":", 2)]
    kind = parts[1] if len(parts) > 1 and parts[1] else "text"
    if not parts[0]:
        sys.exit("A column needs a name")
    if kind not in OWN_TYPES:
        sys.exit("%s cannot be %r. It can be %s" % (parts[0], kind, ", ".join(OWN_TYPES)))
    options = list(dict.fromkeys(o.strip() for o in parts[2].split(",") if o.strip())) if len(parts) > 2 else []
    if kind == "choice" and not options:
        sys.exit("%s is one of a list, so say the list: \"%s:choice:One, Another\"" % (parts[0], parts[0]))
    i = column_id(parts[0], kind, taken)
    if i in taken:
        sys.exit("There can be only one column for a %s" % kind)
    return {"id": i, "name": parts[0], "type": kind, **({"options": options} if kind == "choice" else {})}


def table(said):
    """The file and the description of a table, by its id, its name, its file or the id of one of its rows."""
    for path, t in own_tables().items():
        if said in (t["id"], path) or plain(said) == plain(t["name"]) or re.fullmatch(re.escape(t["letters"]) + r"\d{4,}", said):
            return path, t
    sys.exit("There is no table %r. There are: %s" % (said, ", ".join(t["id"] for t in own_tables().values()) or "none yet"))


def column(t, said):
    found = [c for c in t["columns"] if not c.get("off") and (c["id"] == said or plain(c["name"]) == plain(said))]
    return found[0] if found else sys.exit("%s has no column %r. It has %s" % (t["name"], said, ", ".join(c["name"] for c in t["columns"] if not c.get("off"))))


def value(c, v):
    """What goes in the cell, or it stops. Somebody or some company can be said by the name."""
    v = " ".join(v.split())
    if not v:
        return ""
    kind = c["type"]
    if kind in ("company", "person"):
        path, key = (COMPANIES, "company_id") if kind == "company" else (PEOPLE, "person_id")
        found = [r[key] for r in records(path) if v == r[key]] or [r[key] for r in records(path) if plain(v) in [plain(n) for n in [r["name"], *r["aliases"].split(";")]]]
        return found[0] if len(found) == 1 else sys.exit("%s is not clear for %s. %s" % (v, c["name"], "It could be " + ", ".join(found) if found else "Nobody is called that in the CRM. Try: crm.py find"))
    if kind == "who":
        found = [p["id"] for p in config()["people"] if v == p["id"] or plain(v) in (plain(p["name"]), plain(p["name"]).split(" ")[0])]
        return found[0] if len(found) == 1 else sys.exit("%s is not one person of the team" % v)
    if kind == "choice":
        same = [o for o in c["options"] if plain(o) == plain(v)]
        return same[0] if same else sys.exit("%s can be %s, and not %r. To add it: tables.py option" % (c["name"], ", ".join(c["options"]), v))
    v = v.lower() if kind == "yesno" else v
    wrong = wrong_type(kind, v)
    return sys.exit("%s has to be %s, and this is %r" % (c["name"], wrong, v)) if wrong else v


def cells(t, said):
    out = {}
    for pair in said:
        name, eq, v = pair.partition("=")
        if not eq:
            sys.exit("%r has no value. It is like State=Regular" % pair)
        c = column(t, name.strip())
        out[c["id"]] = value(c, v)
    return out


def describe(tables, *files):
    """Writes brain.json and the files, and puts everything back if the result is not right."""
    was = {p: read(p) if os.path.exists(os.path.join(ROOT, p)) else None for p in ("brain.json", *(p for p, _ in files))}
    c = raw()
    c["tables"] = tables
    try:
        write("brain.json", write_json(was["brain.json"], c))
        for path, change in files:
            change(path)
        wrong = configuration()
    except (OSError, SystemExit) as e:
        wrong = ["%s: %s" % (e.filename, e.strerror) if isinstance(e, OSError) else str(e)]
    if wrong:
        for path, text in was.items():
            if text is not None:
                write(path, text)
            elif os.path.exists(os.path.join(ROOT, path)):
                os.remove(os.path.join(ROOT, path))
        sys.exit("NOT DONE. " + " ".join(wrong))


def new(a):
    there = raw().get("tables") or []
    if any(plain(t["name"]) == plain(a.name) for t in there):
        sys.exit("There is already a table called %s" % a.name)
    columns = []
    for said in a.column or ["Name"]:
        columns.append(column_of(said, [c["id"] for c in columns]))
    base = i = column_id(a.name, "text", ())
    n = 1
    while any(t["id"] == i for t in there) or os.path.exists(os.path.join(ROOT, "tables/%s.csv" % i)):
        n += 1
        i = "%s_%d" % (base, n)
    t = {"id": i, "name": a.name.strip(), **({"about": a.about} if a.about else {}), "letters": letters_for(a.name, [x.get("letters") for x in there]), "columns": columns}
    by = column(t, a.by_column)["id"] if a.by_column else next((c["id"] for c in columns if c["type"] == "choice"), None)
    if by:
        t["view"] = {"as": "calendar" if next(c for c in columns if c["id"] == by)["type"] == "date" else "board", "by": by}
    describe([*there, t], ("tables/%s.csv" % i, lambda p: write(p, line([KEY, *(c["id"] for c in columns)]))))
    print("tables/%s.csv. Its rows are %s0001 and so on" % (i, t["letters"]))


def more(a, path, t):
    c = column_of(a.column, [c["id"] for c in t["columns"]])
    if any(plain(x["name"]) == plain(c["name"]) for x in t["columns"]):
        sys.exit("%s already has a column %s" % (t["name"], c["name"]))
    describe([{**x, "columns": [*x["columns"], c]} if x["id"] == t["id"] else x for x in raw()["tables"]], (path, lambda p: need_columns(p, [c["id"]])))
    print("%s has the column %s (%s)" % (t["name"], c["name"], c["id"]))


def option(a, t):
    c = column(t, a.column)
    if c["type"] != "choice":
        sys.exit("%s is not one of a list" % c["name"])
    with_words(a.value, "the word that goes in the list")
    if plain(a.value) in [plain(o) for o in c["options"]]:
        sys.exit("%s already has %s" % (c["name"], a.value))
    change = lambda x: {**x, "options": [*x["options"], a.value.strip()]} if x["id"] == c["id"] else x
    describe([{**x, "columns": [change(y) for y in x["columns"]]} if x["id"] == t["id"] else x for x in raw()["tables"]])
    print("%s can be %s" % (c["name"], ", ".join([*c["options"], a.value.strip()])))


def show(a, path, t):
    names = {r["company_id"]: r["name"] for r in records(COMPANIES)}
    people = {r["person_id"]: r["name"] for r in records(PEOPLE)}
    wanted = cells(t, a.where or [])
    if a.company:
        wanted["company_id"] = a.company
    rows = [r for r in records(path) if all(r.get(k, "") == v for k, v in wanted.items())]
    for r in rows:
        said = ["%s: %s" % (c["name"], names.get(r[c["id"]]) or people.get(r[c["id"]]) or r[c["id"]]) for c in t["columns"][1:] if r.get(c["id"]) and not c.get("off")]
        print("%s %s. %s" % (r[KEY], r[t["columns"][0]["id"]], ", ".join(said)))
    print("%d of %d in %s" % (len(rows), len(records(path)), t["name"]))


def add(path, t, rows):
    first = t["columns"][0]
    for r in rows:
        if not r.get(first["id"]):
            sys.exit("NOT ADDED. A row needs its %s, which is what it is called" % first["name"].lower())
    return [add_row(path, r) for r in rows]


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(dest="do", required=True)
    s.add_parser("list")
    n = s.add_parser("new")
    n.add_argument("name")
    n.add_argument("--about", default="", help="what it is for, in one sentence")
    n.add_argument("--column", action="append", help="name, type and list: \"State:choice:To do, Doing\"")
    n.add_argument("--by-column", help="the column that the board or the calendar is made of")
    h = s.add_parser("show")
    h.add_argument("table")
    h.add_argument("--where", action="append", help="State=Regular")
    h.add_argument("--company", help="the rows of one company, by its id")
    for name in ("add", "set"):
        x = s.add_parser(name)
        x.add_argument("table" if name == "add" else "row")
        x.add_argument("cells", nargs="+", help="Name=value")
    s.add_parser("fill").add_argument("table")
    for name in ("column", "option"):
        x = s.add_parser(name)
        x.add_argument("table")
        x.add_argument("column")
        if name == "option":
            x.add_argument("value")
    a = p.parse_args()
    if a.do == "list":
        for path, t in own_tables().items():
            print("%s  %s, %d rows%s" % (path, t["name"], len(records(path)), ". " + t["about"] if t.get("about") else ""))
            for c in t["columns"]:
                print("    %s (%s): %s%s" % (c["name"], c["id"], c["type"], ", " + " | ".join(c["options"]) if c.get("options") else ""))
        return print("No table yet. Make one with: tables.py new") if not own_tables() else None
    if a.do == "new":
        return new(a)
    path, t = table(a.row if a.do == "set" else a.table)
    if a.do == "show":
        show(a, path, t)
    elif a.do == "add":
        print(add(path, t, [cells(t, a.cells)])[0])
    elif a.do == "set":
        values = cells(t, a.cells)
        if values.get(t["columns"][0]["id"]) == "":
            sys.exit("NOT DONE. %s cannot be empty" % t["columns"][0]["name"])
        edit_row(path, a.row, values)
        print("%s is changed" % a.row)
    elif a.do == "fill":
        header, rows = parse(sys.stdin.read())
        cols = [column(t, h) for h in header]
        long = [n for n, r in enumerate(rows, 2) if len(r) > len(header) and "".join(r[len(header):]).strip()]
        if long:
            sys.exit("NOT ADDED. Row %s has more cells than the first line has names. A comma without quotes?" % ", ".join(map(str, long[:5])))
        made = add(path, t, [{c["id"]: value(c, v) for c, v in zip(cols, r)} for r in rows])
        print("%d rows, from %s to %s" % (len(made), made[0], made[-1]) if made else "No rows")
    elif a.do == "column":
        more(a, path, t)
    else:
        option(a, t)


if __name__ == "__main__":
    main()
