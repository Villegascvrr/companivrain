"""Two rows of the CRM that are the same company or the same person, made into one. crm.py merge uses it.

web/src/lib/tables/merge.ts does the same in the app, and a test compares both. The row that stays fills its gaps with the other one, keeps
both names and the id of the one that goes, and every table that named the other one names this one.
"""
import os

from common import BUYERS, COMMENTS, COMPANIES, DEALS, FACTS, FOLLOW_UPS, LOG, PEOPLE, ROOT, edited, my_turn, own_tables, queues, read, records, write
from undo import without

KEY = {COMPANIES: "company_id", PEOPLE: "person_id"}


def aliases(row):
    return [a.strip() for a in [row["name"], *row.get("aliases", "").split(";")] if a.strip()]


def joined(keep, drop, key):
    """The row that stays, and [(column, what it says, what the other one says)] where they disagree."""
    out = {c: " ".join((keep[c] or drop.get(c, "")).split()) for c in keep if c != key}
    a, b = keep.get("notes", ""), drop.get("notes", "")
    out["notes"] = a if not b or b in a else "%s %s" % (a, b) if a else b
    names = {}
    for n in [*aliases(keep), *aliases(drop), drop[key]]:
        if n != out["name"]:
            names[n.lower()] = n
    out["aliases"] = "; ".join(names.values())
    apart = [(c, keep[c], drop[c]) for c in keep if c not in (key, "name", "aliases", "notes") and keep[c] and drop.get(c) and keep[c] != drop[c]]
    return out, apart


def places(path):
    """The other tables that can name a row of this one, and the column where they do."""
    key = KEY[path]
    there = [(p, key) for p in ((PEOPLE, DEALS, LOG, FOLLOW_UPS, FACTS) if path == COMPANIES else (LOG, BUYERS, FACTS))
             if os.path.exists(os.path.join(ROOT, p))]
    there += [(p, key) for p in queues()]
    there += [(p, key) for p, t in own_tables().items() if os.path.exists(os.path.join(ROOT, p)) and any(c.get("id") == key for c in t["columns"])]
    return there + ([(COMMENTS, "where")] if os.path.exists(os.path.join(ROOT, COMMENTS)) else [])


def plan(path, keep_id, drop_id):
    """What would change: {path: text}, how many rows of each table, the row that stays, and where the two disagree."""
    key = KEY[path]
    rows = {r[key]: r for r in records(path) if r[key] in (keep_id, drop_id)}
    for i in (keep_id, drop_id):
        if i not in rows:
            raise SystemExit("There is no %s in %s" % (i, path))
    if keep_id == drop_id:
        raise SystemExit("That is the same row twice.")
    keep, drop = rows[keep_id], rows[drop_id]
    row, apart = joined(keep, drop, key)
    texts, counts = {}, {}

    def change(p, how):
        text, n = edited(p, how)
        if n:
            texts[p], counts[p] = text, n
    for p, col in places(path):
        change(p, lambda r, col=col: {col: keep_id} if r.get(col) == drop_id else None)
    if path == PEOPLE and drop["name"] != row["name"]:  # who decides is written by name
        theirs = {keep["company_id"], drop["company_id"]}
        change(DEALS, lambda r: {"decision_maker": row["name"]} if r["decision_maker"] == drop["name"] and r["company_id"] in theirs else None)
    return texts, counts, row, apart


def merge(path, keep_id, drop_id):
    my_turn()
    texts, _, row, _ = plan(path, keep_id, drop_id)
    write(path, without(path, drop_id))
    texts[path] = edited(path, lambda r: row if r[KEY[path]] == keep_id else None)[0]
    for p, text in texts.items():
        if text != read(p):
            write(p, text)
