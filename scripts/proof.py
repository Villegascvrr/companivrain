#!/usr/bin/env python3
"""Checks what a text claims against what is written here. A model reads for meaning. This looks up the words and the numbers.

  python3 scripts/proof.py outside <file> [--for C0001]      before it leaves: where each figure comes from, who it names, what it promises
  python3 scripts/proof.py outside <file> --names            only who it names. For the data of a demo account, or a screen turned into text
  python3 scripts/proof.py quotes <review> <source> [...]     every sentence in quotation marks is really in the sources
  python3 scripts/proof.py clauses <review> <contract>        every numbered clause of the contract is in the review
  python3 scripts/proof.py marks <page> [--piece <file>]      adds up the marks of the judges, and strikes the ones with no words behind
  python3 scripts/proof.py history                            the marks of past pieces next to what happened in the end

Exit 1 when something has to be fixed. A figure that is found is not proved: it says where to look.
"""
import argparse
import datetime
import os
import re
import sys

from common import COMPANIES, PEOPLE, ROOT, all_tables, documents, front_matter, plain, read, records, today, tokens
from outside import NOTE, flat, quoted as marked, warning

CLAIMS, ANSWERS = "playbooks/claims.md", "playbooks/answers.md"  # what a person has cleared to be said outside
OLD = 90  # days after which somebody has to look at a cleared figure again
PASS, FLOOR, APART = 8, 5, 3  # the mean each judge has to give, the mark that stops a piece alone, and how far apart is a disagreement
MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec"
NOT_FIGURES = re.compile(
    r"\]\([^)]*\)|https?://\S+|`[^`]*`|\b[A-Z]{1,3}-?\d{3,}\b|\b\d{4}-\d{2}(-\d{2})?\b|\b\d{1,2}:\d{2}\b|\b(19|20)\d\d\b"
    r"|\b\d{1,2}(st|nd|rd|th)?( of)? (%s)[a-z]*\b|\b(%s)[a-z]* \d{1,2}(st|nd|rd|th)?\b|^\s*(#+ *)?\d+[.)]\s|^\|\s*\d+\s*(?=\|)" % (MONTHS, MONTHS), re.I | re.M)
FIGURE = re.compile(r"(?<![\w.,])\d+(?:[.,]\d+)*(?![\d])(?:\s?(?:%|per cent\b|percent\b|k\b|m\b|million\b))?", re.I)
WORDS = dict(zip("two three four five six seven eight nine ten eleven twelve".split(), range(2, 13)))
SPELLED = re.compile(r"\b(%s)\b" % "|".join(WORDS), re.I)
EMPTY = set("about after also and are been before but can could each every first for from has have here how into its last less like many more most much near next "
            "not now off one only other our out over per since some such than that the their them then there these they this those until very was were what when where "
            "which while who will with would year years month months week weeks day days you your euros eur dollars".split())


# ---- reading ----

def text_of(path):
    """A file of the brain, or of anywhere else on this computer."""
    for full in (os.path.join(ROOT, path), path):
        if os.path.isfile(full):
            with open(full, encoding="utf-8") as f:
                return f.read()
    sys.exit("%s is not there" % path)


def table(text, heading):
    """The rows of the first table under a heading, as lists of cells. `heading` is the start of it, in any case. A title that begins the same and has no table is passed over."""
    for part in re.finditer(r"^#+ +%s[^\n]*\n(.*?)(?=^#+ |\Z)" % heading, text, re.S | re.M | re.I):
        rows = [cells(l) for l in part[1].split("\n") if l.lstrip().startswith("|")]
        if len(rows) > 2:
            return [r for r in rows[2:] if any(r)]
    return []


def cells(line):
    return [c.strip().replace("\\|", "|") for c in re.split(r"(?<!\\)\|", line.strip().strip("|"))]


def value(figure):
    """'7,280' and '7280' are the same number, and so are '10%' and '10 per cent'. Returns (number, is it a share)."""
    f = figure.lower().strip()
    share, big = bool(re.search(r"%|per ?cent", f)), {"k": 1e3, "m": 1e6, "million": 1e6}
    unit = next((big[u] for u in ("million", "k", "m") if f.endswith(u)), 1) if not share else 1
    n = re.match(r"[\d.,]+", f)[0].rstrip(".,")
    n = re.sub(r"[.,]", "", n) if re.fullmatch(r"\d{1,3}([.,]\d{3})+", n) else n.replace(",", ".")
    return (float(n) * unit if n.count(".") < 2 else -1.0), share


def stems(text):
    return {w[:5] for w in tokens(text) if len(w) > 2 and w not in EMPTY and not w.isdigit()}


def figures(text):
    """[(figure as written, (number, share), the words around it, the line it is in)]. Dates, hours, ids and list numbers are not figures."""
    out, lines = [], text.split("\n")
    for n, raw in enumerate(lines, 1):
        below = lines[n] if raw.startswith("### ") and n < len(lines) else ""  # a big figure of a slide says what it is in the line under it
        line = NOT_FIGURES.sub(lambda m: " " * len(m[0]), raw)
        found = [(m, value(m[0])) for m in FIGURE.finditer(line)] + [(m, (float(WORDS[m[0].lower()]), False)) for m in SPELLED.finditer(line)]
        for m, v in sorted(found, key=lambda x: x[0].start()):
            around = raw[max(0, m.start() - 60):m.start()].split(". ")[-1] + " " + raw[m.end():m.end() + 60].split(". ")[0] + " " + below
            out.append((m[0].strip(), v, stems(around), n))
    return out


# ---- before it leaves ----

def everything(skip):
    """[(path, line number, line)] of what is true today: live documents and tables. Not the archive, and not the text itself."""
    live = [p for p, meta, _ in documents() if meta.get("status") != "archived"]
    for path in [*live, *all_tables()]:
        if path not in skip and not path.startswith("archive/"):
            for n, line in enumerate(read(path).split("\n"), 1):
                yield path, n, line


def where_from(found, skip=()):
    """For each figure, the line that shares the number and most of the words around it, or None."""
    wanted, together = {}, {}
    for i, (_, v, around, n) in enumerate(found):
        wanted.setdefault(v, []).append((i, around, n))
        together.setdefault(n, set()).add(v)
    best = {}
    for path, n, line in everything(skip):
        if not re.search(r"\d", line) and not SPELLED.search(line):
            continue
        here = {v for _, v, _, _ in figures(line)}
        for v in here & set(wanted):
            words = stems(line)
            for i, around, at in wanted[v]:
                shared = len(around & words) + len(here & together[at]) - 1  # 9, 11 and 4 in one line are not there by chance
                need = 0 if v[0] >= 1000 else 2 if v[0] <= 31 and not v[1] else 1  # a 3 is everywhere. A 7,280 is not
                score = (path in (CLAIMS, ANSWERS), shared)
                if shared >= min(need, max(1, len(around))) and score > best.get(i, ((False, 0),))[0]:
                    best[i] = (score, path, n)
    return [best.get(i) for i in range(len(found))]


def named_in(text, reader):
    """Companies and people of the CRM that a text names, except the ones who are going to read it."""
    padded = " %s " % " ".join(tokens(text))
    inside = lambda name: len(plain(name)) > 3 and " %s " % " ".join(tokens(name)) in padded
    out = [(c["company_id"], c["name"]) for c in records(COMPANIES)
           if c["company_id"] not in reader and any(map(inside, [c["name"], *filter(None, c["aliases"].split(";"))]))]
    return out + [(p["person_id"], p["name"]) for p in records(PEOPLE) if p["company_id"] not in reader and inside(p["name"])]


def closest(around):
    """The cleared sentence that talks about the same thing, for a figure that is not cleared."""
    rows = [(len(around & stems(r[0])), r[0]) for r in table(read(CLAIMS), "what we may say")]
    best = max(rows, default=(0, ""))
    return ' What we may say about it: "%s"' % best[1] if best[0] > 1 else ""


def cleared(hit):
    line = read(hit[1]).split("\n")[hit[2] - 1]
    days = re.findall(r"\b\d{4}-\d{2}-\d{2}\b", line) if hit[1] == CLAIMS else []
    old = days and (today() - datetime.date.fromisoformat(max(days))).days > OLD
    return "MAY BE OLD, checked on %s" % max(days) if old else "may be said"


def outside(path, reader=(), only_names=False):
    """(lines to print, does something have to be fixed)."""
    whole, claims = text_of(path), read(CLAIMS)
    text = "\n" * whole[:len(whole) - len(front_matter(whole)[1])].count("\n") + front_matter(whole)[1]  # the lines keep their number
    allowed = {i for r in table(claims, "who we may name") for i in re.findall(r"\b[CP]\d{4,}\b", r[0])}
    allowed |= {p["person_id"] for p in records(PEOPLE) if p["company_id"] in allowed}
    out, wrong = [] if only_names else ["FIGURES"], False
    found = [] if only_names else figures(text)
    seen, loose = set(), []
    hits = where_from(found, {os.path.relpath(os.path.abspath(path), ROOT).replace(os.sep, "/"), path})
    elsewhere = {f[1]: h for f, h in zip(found, hits) if h}
    for (written, v, around, n), hit in zip(found, hits):
        hit = hit or (elsewhere.get(v) if v[0] > 12 else None)  # said twice in the text: one of the two has the words around it
        if (written, hit and hit[1:]) in seen:
            continue
        seen.add((written, hit and hit[1:]))
        if hit is None:
            if v[0] <= 12 and not v[1]:  # "the last three" is a way of speaking. "Three customers" is a claim, and a person looks
                loose.append("%s (line %d)" % (written, n))
                continue
            wrong = True
            out.append("- line %d, %s: NOWHERE. Nothing here says it.%s" % (n, written, closest(around)))
        else:
            out.append("- line %d, %s: %s, %s:%d" % (n, written, cleared(hit) if hit[1] in (CLAIMS, ANSWERS) else "it is here, and it is not in what we may say", hit[1], hit[2]) + ("" if hit[1] in (CLAIMS, ANSWERS) else "." + closest(around) if closest(around) else ""))
    if loose:
        out.append("- Small numbers with nothing behind: %s. If one of them counts customers, money or results, it needs a source" % ", ".join(loose))
    out += [] if found or only_names else ["None."]
    out.append("%sNAMES OF CUSTOMERS AND OTHERS" % ("" if only_names else "\n"))
    for i, name in named_in(text, reader):
        wrong |= i not in allowed
        out.append("- %s (%s): %s" % (flat(name, 120), i, "they have said yes" if i in allowed else "NOT CLEARED. Take the name out, or ask them and note it in %s" % CLAIMS))
    out += [] if out[-1].startswith("- ") else ["None."]
    if only_names:
        return out, wrong
    out.append("\nWHAT WE NEVER SAY")
    section = re.search(r"^## What we never say\n(.*?)(?=^## |\Z)", claims, re.S | re.M)
    for never in re.findall(r"`([^`]+)`", section[1] if section else ""):
        hit = re.search(r"(?<!\w)%s(?!\w)" % re.escape(never), text, re.I)
        if hit:
            wrong = True
            out.append("- line %d: %r" % (text[:hit.start()].count("\n") + 1, hit[0]))
    return out + ([] if out[-1].startswith("- ") else ["None."]), wrong


# ---- quotes ----

def smooth(text):
    text = re.sub(r"[*_`]|\]\([^)]*\)|\[", "", text)
    text = text.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    return re.sub(r"\s+", " ", text).lower()


def quoted(text, least=3):
    """Every piece between quotation marks with enough words to be one, cut at the dots that say that something was left out.

    A line that starts with ">" is a text that we propose, and not something that somebody said.
    """
    out = []
    for line in re.sub(r"```.*?```|^>.*?$", "", text, flags=re.S | re.M).split("\n"):
        for m in re.finditer(r"“([^”]+)”|\"([^\"]+)\"|«([^»]+)»", line):
            for part in re.split(r"\s*(?:\[?\.\.\.\]?|\[?…\]?)\s*", next(g for g in m.groups() if g)):
                part = part.strip().strip(".,;:")
                if len(part.split()) >= least:
                    out.append(part)
    return out


def missing_quotes(review, sources):
    there = [smooth(s) for s in sources]
    return [q for q in dict.fromkeys(quoted(review)) if not any(smooth(q) in s for s in there)]


# ---- contracts ----

def clause_ids(contract):
    """The numbers of the clauses, in order. "3" is left out when it is only the title of 3.1 and 3.2."""
    ids = [m[1].rstrip(".") for m in re.finditer(r"^\s*(?:#+ *)?(?:(?:clause|article|section) +)?(\d+(?:\.\d+)*)[.):]?\s+\S", contract, re.M | re.I)]
    ids = list(dict.fromkeys(ids))
    return [i for i in ids if not any(o.startswith(i + ".") for o in ids)]


def uncovered(review, contract):
    named = set()
    for line in review.split("\n"):
        if line.lstrip().startswith("|"):
            first = cells(line)[0]
            named |= set(re.findall(r"\d+(?:\.\d+)*", first))
            for a, b in re.findall(r"(\d+(?:\.\d+)*) ?(?:-|to) ?(\d+(?:\.\d+)*)", first):  # 4.1 to 4.4
                head, x, y = a.rpartition(".")[0], a.rpartition(".")[2], b.rpartition(".")[2]
                named |= {"%s%d" % (head + "." if head else "", n) for n in range(int(x), int(y) + 1)}
    return [i for i in clause_ids(contract) if i not in named]


# ---- judges ----

def rounds(page):
    """{judge: [(criterion, mark, the words that gave it)]}, from the tables under "### <judge>"."""
    out = {}
    for name, body in re.findall(r"^### +([^\n]+)\n(.*?)(?=^#{1,3} |\Z)", page, re.S | re.M):
        rows = [cells(l) for l in body.split("\n") if l.lstrip().startswith("|")][2:]
        marks = [(r[0], float(m[0]), r[2] if len(r) > 2 else "") for r in rows if len(r) > 1 for m in [re.match(r"\d+(?:\.\d+)?", r[1])] if m]
        if marks:
            out[name.strip()] = marks
    return out


def verdict(page, piece=None):
    """(lines to print, the lowest mean, does it pass)."""
    judges, out, means, stop = rounds(page), [], [], []
    if len(judges) < 2:
        return ["There are %d judges with marks under a heading ###. It takes two or more." % len(judges)], 0, False
    by = {}
    for judge, marks in judges.items():
        kept = []
        for criterion, mark, words in marks:
            if not 1 <= mark <= 10:
                return ["%s gives %g to %s. A mark goes from 1 to 10." % (judge, mark, criterion)], 0, False
            lost = missing_quotes('"%s"' % words.strip('"“”'), [piece]) if piece and len(words.split()) >= 3 else []
            if mark >= PASS and (not words.strip(' "-') or lost):
                out.append("STRUCK: %s gives %g to %s with words that are not in the piece" % (judge, mark, criterion) if lost else
                           "STRUCK: %s gives %g to %s and does not say which words earned it" % (judge, mark, criterion))
                continue
            kept.append(mark)
            by.setdefault(criterion, []).append((mark, judge))
            if mark <= FLOOR:
                stop.append("%s gives %g to %s" % (judge, mark, criterion))
        means.append((sum(kept) / len(kept) if kept else 0, judge))
    for criterion, marks in by.items():
        low, high = min(marks), max(marks)
        out.append("- %s: %s%s" % (criterion, ", ".join("%g" % m for m, _ in marks),
                                   ". THEY DISAGREE, %s and %s. Read both before you change anything" % (low[1], high[1]) if high[0] - low[0] >= APART else ""))
    out.append("")
    out += ["%s: %.1f" % (judge, mean) for mean, judge in means]
    lowest = min(means)[0]
    good = lowest >= PASS and not stop and not any(l.startswith("STRUCK") for l in out)
    out.append("\n%s" % ("PASSES. Every judge gives %d or more, with words behind." % PASS if good else "NOT YET. " + ". ".join(
        ["The lowest is %s, with %.1f" % (min(means)[1], lowest)] * (lowest < PASS) + stop + ["A mark was struck"] * any(l.startswith("STRUCK") for l in out)) + "."))
    return out, lowest, good


def history():
    out = []
    for path, meta, _ in documents():
        if meta.get("mark") and meta.get("piece"):
            out.append((meta["updated"], meta["mark"], meta.get("outcome") or "nobody has written what happened", meta["piece"], path))
    return sorted(out)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = a.add_subparsers(dest="what", required=True)
    o = s.add_parser("outside")
    o.add_argument("file")
    o.add_argument("--for", dest="reader", action="append", default=[], help="the company that will read it. Its own name is not a leak")
    o.add_argument("--names", action="store_true")
    q = s.add_parser("quotes")
    q.add_argument("review")
    q.add_argument("sources", nargs="+")
    c = s.add_parser("clauses")
    c.add_argument("review")
    c.add_argument("contract")
    m = s.add_parser("marks")
    m.add_argument("page")
    m.add_argument("--piece")
    s.add_parser("history")
    a = a.parse_args()
    if a.what == "outside":
        out, wrong = outside(a.file, a.reader, a.names)
    elif a.what == "quotes":
        review = text_of(a.review)
        review = front_matter(review)[1]  # a title between quotation marks is not something that somebody said
        lost = missing_quotes(review, [text_of(p) for p in a.sources])
        out, wrong = ["- not in the sources: %s%s" % (marked(q), warning(q)) for q in lost] + [NOTE] * bool(lost) or ["All %d quotes are in the sources." % len(set(quoted(review)))], bool(lost)
    elif a.what == "clauses":
        contract = text_of(a.contract)
        ids, left = clause_ids(contract), uncovered(text_of(a.review), contract)
        if not ids:
            sys.exit("The contract has no numbered clauses that I can read. Number its paragraphs in the copy, and review it by those numbers.")
        out, wrong = ["Not in the review: %s." % ", ".join(left)] if left else ["All %d clauses are in the review." % len(ids)], bool(left)
    elif a.what == "marks":
        page = text_of(a.page)
        out, lowest, good = verdict(page, a.piece and text_of(a.piece))
        said = front_matter(page)[0].get("mark", "")
        if lowest and said != "%.1f" % lowest:
            out.append("In the header, mark: %.1f%s" % (lowest, " and not %s" % said if said else ""))
        wrong = not good
    else:
        rows = history()
        out, wrong = ["%s  %4s  %s. %s (%s)" % r for r in rows] or ["Nothing has been judged yet."], False
    print("\n".join(out))
    sys.exit(1 if wrong else 0)


if __name__ == "__main__":
    main()
