#!/usr/bin/env python3
"""A statement of the bank or the card against money/expenses.csv: what is written, what is not, and what is written twice.

  python3 scripts/statement.py ~/Downloads/march.csv              each charge, with the row that it belongs to
  python3 scripts/statement.py ~/Downloads/march.csv --missing    only the ones with no row

It finds the columns by their names, in several languages, and says which ones it used. It writes nothing: a person says which charges
are of the company. The statement has private charges in it, so it refuses one that is inside the repository.
"""
import argparse
import csv
import datetime
import io
import os
import re
import sys

from common import EXPENSES, SUBSCRIPTIONS, ROOT, config, plain, records

NEAR = 7  # days between the purchase and the day on which the bank writes it
NAMES = {
    "date": "date completed date started date booking date transaction date value date fecha fecha operacion fecha valor f valor datum buchungstag data operacao data movimento date operation",
    "what": "description concept concepto merchant name counterparty payee details narrative reference descripcion movimiento libelle omschrijving verwendungszweck descricao text",
    "amount": "amount importe montant betrag bedrag valor quantity amount eur importe eur paid out",
    "out": "debit money out withdrawal withdrawals cargo cargos soll af",
}


def number(text):
    """1.234,56 and 1,234.56 are the same amount."""
    t = re.sub(r"[^\d,.\-()]", "", text)
    minus = t.startswith(("-", "(")) or t.endswith("-")
    t = t.strip("-()")
    if not re.search(r"\d", t):
        return None
    cut = max(t.rfind(","), t.rfind("."))
    decimals = cut >= 0 and (len(t) - cut - 1 != 3 or t[:cut].strip("0") == "")
    whole = re.sub(r"[,.]", "", t[:cut] if decimals else t) or "0"
    v = float(whole + ("." + t[cut + 1:] if decimals and t[cut + 1:] else ""))
    return -v if minus else v


def day(text, american=False):
    text = text.strip()
    m = re.match(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", text)
    if m:
        y, a, b = map(int, m.groups())
    else:
        m = re.match(r"(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})\b", text)
        if not m:
            return None
        b, a, y = map(int, m.groups())
        if american:
            a, b = b, a
        y += 2000 if y < 100 else 0
    try:
        return datetime.date(y, a, b)
    except ValueError:
        return None


def charges(text):
    """([(day, what, amount)], the columns used, how many lines were not read). Only what went out, as a positive number."""
    lines = text.lstrip("\ufeff").splitlines()
    best = None
    for at, line in enumerate(lines[:30]):  # banks write a few lines of their own before the header
        for sep in ";\t,|":
            heads = [" ".join(re.findall(r"[a-z0-9]+", plain(h))) for h in next(csv.reader([line], delimiter=sep), [])]
            found = {k: next((i for i, h in enumerate(heads) if h and re.search(r"\b%s\b" % re.escape(h), v)), None) for k, v in NAMES.items()}
            if found["date"] is not None and (found["amount"] is not None or found["out"] is not None) and (not best or len(heads) > best[0]):
                best = (len(heads), at, sep, found, [h.strip() for h in next(csv.reader([line], delimiter=sep))])
        if best:
            break
    if not best:
        return [], {}, 0
    _, at, sep, found, heads = best
    rows = [r for r in csv.reader(io.StringIO("\n".join(lines[at + 1:])), delimiter=sep) if any(x.strip() for x in r)]
    cell = lambda r, k: r[found[k]] if found[k] is not None and found[k] < len(r) else ""
    american = any((m := re.match(r"\d{1,2}/(\d{1,2})/\d{2,4}", cell(r, "date").strip())) and int(m[1]) > 12 for r in rows)
    amounts = [(r, number(cell(r, "out")) if found["out"] is not None else number(cell(r, "amount"))) for r in rows]
    # A card gives its charges as positive numbers. A bank account gives them as negative.
    signed = found["out"] is None and any(v is not None and v < 0 for _, v in amounts)
    out, lost = [], 0
    for r, v in amounts:
        d = day(cell(r, "date"), american)
        if d is None or v is None:
            lost += not (found["out"] is not None and d and v is None)  # an income, in a statement with two columns
        elif v and (v < 0 or not signed):
            out.append((d, " ".join(cell(r, "what").split()), abs(v)))
    return out, {k: heads[i] for k, i in found.items() if i is not None}, lost


def pair(rows):
    """[(charge, its row of expenses or None, a subscription that looks like it or None)]. Each row is used once, the nearest day first."""
    written = [e for e in records(EXPENSES) if day(e["date"])]
    near, unit = [], config()["currency"]
    for n, (d, what, v) in enumerate(rows):
        for e in written:
            apart = abs((d - day(e["date"])).days)
            same, named = any(x and abs(float(x) - v) < 0.005 for x in (e["amount"], e["amount_eur"])), alike(what, e["supplier"] + " " + e["what"])
            # In another currency the bank uses its own rate, so a tenth apart is the same purchase if the name is the same.
            changed = e["currency"] != unit and named and e["amount_eur"] and abs(float(e["amount_eur"]) - v) <= v / 10
            if apart <= NEAR and (same or changed):
                near.append((apart, not named, n, e["expense_id"]))
    took, used = {}, set()
    for _, _, n, i in sorted(near, key=lambda x: (x[1], x[0], x[2], x[3])):
        if n not in took and i not in used:
            took[n] = i
            used.add(i)
    by = {e["expense_id"]: e for e in written}
    subs = records(SUBSCRIPTIONS)
    return [((d, what, v), by.get(took.get(n)), next((s for s in subs if alike(what, s["supplier"] + " " + s["name"])), None)) for n, (d, what, v) in enumerate(rows)]


def alike(a, b):
    words = lambda t: {w for w in re.findall(r"[a-z]{4,}", plain(t))}
    return bool(words(a) & words(b))


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("file")
    a.add_argument("--missing", action="store_true")
    a = a.parse_args()
    path = os.path.realpath(os.path.expanduser(a.file))
    if path.startswith(os.path.realpath(ROOT) + os.sep):
        sys.exit("That file is inside the repository, where everybody can read the private charges. Move it out and try again.")
    try:
        raw = open(path, "rb").read()
    except OSError as e:
        sys.exit("I cannot open it: %s" % e.strerror)
    if raw[:4] in (b"PK\x03\x04", b"%PDF"):
        sys.exit("It is an Excel file or a PDF. Ask the bank for the same as CSV, or save it as CSV.")
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")
    rows, columns, lost = charges(text)
    if not columns:
        sys.exit("I do not find a column for the date and one for the amount. Name them \"date\", \"description\" and \"amount\" in the first line.")
    print("Read with %s.%s" % (", ".join("%s = \"%s\"" % x for x in columns.items()), " %d lines could not be read, look at them by hand." % lost if lost else ""))
    if not rows:
        sys.exit("Nothing went out in this statement.")
    paired = pair(rows)
    missing = [p for p in paired if not p[1]]
    for (d, what, v), e, s in missing if a.missing else paired:
        print("- %s %10.2f  %s: %s" % (d, v, what, "%s, %s of %s%s" % (e["expense_id"], e["what"], e["date"], "" if v in (float(e["amount"] or 0), float(e["amount_eur"] or 0)) else ". The row says %s, and the bank charged this" % e["amount_eur"]) if e else
                                       "NOT WRITTEN" + (". It looks like %s %s, %s %s%s" % (s["subscription_id"], s["name"], s["amount"], s["currency"], ", which is cancelled" if s["status"] != "active" else "") if s else "")))
    first, last = min(r[0] for r in rows), max(r[0] for r in rows)
    seen = {e["expense_id"] for _, e, _ in paired if e}
    absent = [e for e in records(EXPENSES) if day(e["date"]) and first <= day(e["date"]) <= last and e["paid_by"] == "company" and e["expense_id"] not in seen]
    print("\n%d charges, %d written, %d not." % (len(rows), len(rows) - len(missing), len(missing)))
    if absent:
        print("In the brain as paid by the company in those days, and not in this statement: %s. Another account, another day, or written twice." % ", ".join(
            "%s %s %s" % (e["expense_id"], e["what"], e["amount"]) for e in absent))


if __name__ == "__main__":
    main()
