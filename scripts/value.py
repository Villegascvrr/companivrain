#!/usr/bin/env python3
"""What our product is worth to one customer, in money, from a page with its assumptions in sight.

  python3 scripts/value.py <page>            works it out and says what it rests on
  python3 scripts/value.py <page> --write    and writes it in the page, under "## Result"
  python3 scripts/value.py <page> --set orders_lost_day=900      what if, without changing the page

The page has two tables. Assumptions: key, what it is, careful, likely, best, unit, where it comes from. The last cell starts with one word:
`theirs` (they said it), `measured` (we counted it) or `assumed` (nobody has said it). Levers: what changes, the sum, and what kind of money.
In the header, `price_first_year` and `price_next_years` are what they pay us.
"""
import argparse
import ast
import re
import sys

import engine
from common import config, front_matter, today, write
from proof import table, text_of, value as number

CASES = ("careful", "likely", "best")
KINDS = ("cash", "time", "risk")
ORIGINS = ("theirs", "measured", "assumed")


def work_out(text, names):
    """A sum with names, like `days * orders * 0.8`. Only numbers, names, + - * / and brackets."""
    def go(n):
        if isinstance(n, ast.Expression):
            return go(n.body)
        if isinstance(n, ast.Constant) and isinstance(n.value, (int, float)) and not isinstance(n.value, bool):
            return float(n.value)
        if isinstance(n, ast.Name):
            if n.id not in names:
                raise ValueError("%s is not in the table of assumptions" % n.id)
            return names[n.id]
        if isinstance(n, ast.UnaryOp) and isinstance(n.op, ast.USub):
            return -go(n.operand)
        if isinstance(n, ast.BinOp) and isinstance(n.op, (ast.Add, ast.Sub, ast.Mult, ast.Div)):
            a, b = go(n.left), go(n.right)
            return a + b if isinstance(n.op, ast.Add) else a - b if isinstance(n.op, ast.Sub) else a * b if isinstance(n.op, ast.Mult) else a / b
        raise ValueError("only numbers, names, + - * / and brackets")
    try:
        return go(ast.parse(text.strip().strip("`"), mode="eval"))
    except (SyntaxError, ZeroDivisionError) as e:
        raise ValueError("it cannot be worked out (%s)" % e.__class__.__name__)


def load(text):
    """(meta, assumptions, levers). Stops with every fault at once."""
    meta, body = front_matter(text)
    known, levers, wrong = {}, [], []
    for r in table(body, "assumptions"):
        r += [""] * (7 - len(r))
        key, cells = r[0].strip("`"), r[2:5]
        try:
            low, likely, best = (number(c.lstrip("-")) for c in cells)
            values = [v / 100 if share else v for v, share in (low, likely, best)]
        except (TypeError, ValueError, IndexError):
            wrong.append("%s: careful, likely and best have to be numbers" % key)
            continue
        origin = r[6].split(",")[0].split(" ")[0].lower().strip(".:")
        if not re.fullmatch(r"[a-z][a-z0-9_]*", key):
            wrong.append("%s: a key has small letters, numbers and _" % key)
        if key in known:
            wrong.append("%s is twice" % key)
        if origin not in ORIGINS:
            wrong.append("%s: where it comes from starts with theirs, measured or assumed" % key)
        elif origin != "assumed" and len(r[6]) < len(origin) + 6:
            wrong.append("%s: %s, and where is it? A file, an id or a link" % (key, origin))
        if not (values[0] <= values[1] <= values[2] or values[0] >= values[1] >= values[2]):
            wrong.append("%s: likely has to be between careful and best" % key)
        known[key] = {"what": r[1], "values": values, "unit": r[5], "origin": origin, "share": all(v[1] for v in (low, likely, best))}
    for r in table(body, "levers"):
        if len(r) < 3 or r[2].lower() not in KINDS:
            wrong.append("%s: the third cell of a lever is cash, time or risk" % r[0])
            continue
        try:
            for c in range(3):
                work_out(r[1], {k: a["values"][c] for k, a in known.items()})
        except ValueError as e:
            wrong.append("%s: %s" % (r[0], e))
        levers.append({"name": r[0], "sum": r[1].strip("`"), "kind": r[2].lower()})
    if not known or not levers:
        wrong.append("There is no table under \"## Assumptions\" or under \"## Levers\"")
    unused = [k for k in known if not any(re.search(r"\b%s\b" % k, l["sum"]) for l in levers)]
    wrong += ["%s is in no lever. Take it out" % k for k in unused]
    price = {}
    for k in ("price_first_year", "price_next_years"):
        try:
            price[k] = number(meta[k])[0]
        except (KeyError, TypeError):
            wrong.append("%s is missing in the header" % k)
    if wrong:
        sys.exit("\n".join("- %s" % w for w in wrong))
    return price, known, levers


def total(levers, names, kinds=KINDS):
    return sum(work_out(l["sum"], names) for l in levers if l["kind"] in kinds)


def at(known, case, **changed):
    return {**{k: a["values"][case] for k, a in known.items()}, **changed}


def breaks_even(known, levers, key, price):
    """The value of one assumption that pays the first year, with the others at likely. None if none does."""
    f = lambda x: total(levers, at(known, 1, **{key: x})) - price
    low, high = 0.0, 1.0 if known[key]["share"] else max(known[key]["values"]) * 10 or 1.0  # a share stops at 100%
    if f(low) >= 0 or f(high) <= 0:
        return None
    for _ in range(60):
        mid = (low + high) / 2
        low, high = (mid, high) if f(mid) < 0 else (low, mid)
    return high


def shape(x):
    return "{:,.0f}".format(x) if abs(x) >= 100 else ("%.1f" % x).rstrip("0").rstrip(".") if abs(x) >= 1 or x == 0 else "%.2g" % x


def result(price, known, levers):
    money = config()["currency"]
    first, after = price["price_first_year"], price["price_next_years"]
    sums = [total(levers, at(known, c)) for c in range(3)]
    out = ["| What changes for them, each year | Careful | Likely | Best | Kind | Rests on |", "|---|---|---|---|---|---|"]
    for l in levers:
        weak = [k for k in known if re.search(r"\b%s\b" % k, l["sum"]) and known[k]["origin"] == "assumed"]
        out.append("| %s | %s | %s | %s | %s | %s |" % (l["name"], *(shape(work_out(l["sum"], at(known, c))) for c in range(3)), l["kind"],
                                                       "assumed: " + ", ".join(weak) if weak else "their figures and what we counted"))
    out.append("| **Total, %s** | **%s** | **%s** | **%s** | | |" % (money, *map(shape, sums)))
    cash = [total(levers, at(known, c), ("cash",)) for c in range(3)]
    if len({l["kind"] for l in levers}) > 1:
        out.append("| Of it, money that enters or does not leave | %s | %s | %s | cash | |" % tuple(map(shape, cash)))
    out += ["", "They pay %s the first year and %s each year after." % (shape(first), shape(after)), ""]
    if cash[0] >= first:
        out.append("**It pays for itself the first year even with the careful figures.** Only counting cash.")
    elif cash[1] >= first:
        out.append("**It pays for itself the first year with the likely figures, and not with the careful ones.** Only counting cash. Do not say \"it pays for itself\" without the condition.")
    elif cash[1] > after:
        years = 1 + (first - cash[1]) / (cash[1] - after)
        out.append("**It does not pay for itself the first year.** With the likely figures it does in %.1f years. Only counting cash. Say it before they work it out." % years)
    else:
        out.append("**With these figures it does not pay for itself.** Do not send a quote with this next to it. Is there something they told us that is not here?")
    out.append("")
    swing = sorted(((abs(total(levers, at(known, 1, **{k: known[k]["values"][2]})) - total(levers, at(known, 1, **{k: known[k]["values"][0]}))), k) for k in known), reverse=True)
    key = swing[0][1]
    point = breaks_even(known, levers, key, first)
    out.append("- **What it depends on most:** %s (`%s`). From careful to best it moves the total by %s." % (known[key]["what"], key, shape(swing[0][0])))
    if point is not None:
        out.append("- **It pays the first year from** %s %s, with everything else at likely." % ("%.0f%%" % (100 * point) if known[key]["share"] else shape(point), known[key]["unit"]))
    elif sums[1] < first:
        out.append("- **That alone is not enough.** No value of it that makes sense pays the first year, with everything else at likely.")
    weak = sum(work_out(l["sum"], at(known, 1)) for l in levers if any(re.search(r"\b%s\b" % k, l["sum"]) and known[k]["origin"] == "assumed" for k in known))
    out.append("- **Rests on something nobody has said:** %s of %s." % (shape(weak), shape(sums[1])))
    ask = [k for _, k in swing if known[k]["origin"] == "assumed"]
    if ask:
        out.append("- **Ask them first:** %s (`%s`). It is the assumption of ours that weighs most." % (known[ask[0]]["what"], ask[0]))
    return "\n".join(out), all(a["origin"] != "theirs" for a in known.values())


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("page")
    a.add_argument("--write", action="store_true")
    a.add_argument("--set", action="append", default=[], metavar="key=value")
    a = a.parse_args()
    text = text_of(a.page)
    price, known, levers = load(text)
    for pair in a.set:
        key, _, v = pair.partition("=")
        if key not in known or not re.fullmatch(r"\d+(\.\d+)?%?", v):
            sys.exit("%s is not an assumption of this page with a number" % pair)
        x = float(v.rstrip("%")) / (100 if v.endswith("%") else 1)
        known[key].update(values=[x, x, x], origin="theirs" if known[key]["origin"] == "theirs" else known[key]["origin"])
    if a.write and a.set:
        sys.exit("--set is to try. To keep it, change the page.")
    out, alone = result(price, known, levers)
    if alone:
        print("None of these figures is theirs. This is our opinion of their business: it does not go to them. Ask one, and come back.\n", file=sys.stderr)
    if a.write:
        block = "## Result\n\nWorked out by `scripts/value.py` on %s. Do not write here: change the tables above and run it again.\n\n%s\n" % (today().isoformat(), out)
        parts = re.split(r"^## Result\n.*?(?=^## |\Z)", text, maxsplit=1, flags=re.S | re.M)
        write(engine.for_text(a.page), parts[0] + block + ("\n" + parts[1] if parts[1:] and parts[1] else "") if len(parts) > 1 else text.rstrip("\n") + "\n\n" + block)
        print("Written in %s." % a.page)
    print(out)
    sys.exit(1 if alone else 0)


if __name__ == "__main__":
    main()
