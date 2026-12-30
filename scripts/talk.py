#!/usr/bin/env python3
"""How a conversation went, counted from its transcript: who talked, who asked, and what came first.

  python3 scripts/talk.py <transcript> [--ours "Manolo"] [--product "chair,stool"] [--price "euros,price"]

It reads turns like "**[00:02] Manolo:** Good morning" or "Manolo: Good morning". Who is ours comes from brain.json, and what our product is called
from `product_words` in playbooks/discovery.md. It counts words and not seconds, because a transcript always has words. It does not say if it went well.
Who decides and what a figure is, it knows in English. For a call in another language it reads the translation, <name>.en.md, if it is there.
"""
import argparse
import os
import re
import sys

from common import ROOT, config, front_matter, plain, read
from outside import quoted
from proof import FIGURE, MONTHS, NOT_FIGURES, WORDS, text_of

TURN = re.compile(r"^(?:\*\*)?(?:\[((?:\d+:)?\d{1,2}:\d{2})\] ?)?([^:*\[\]|#>\n]{2,40}?):(?:\*\*)? +(\S.*)$")
PLAYBOOK = "playbooks/discovery.md"
THEIRS = re.compile(r"(?:\d[\d.,]*|\b(?:%s|hundred|thousand|half))\s+(?!of\b|or\b|and\b)[a-z]{3,}|\d\s?%%" % "|".join(WORDS), re.I)  # "two tonnes", and not "Two."
PRICE = "euro,euros,eur,dollar,dollars,pound,pounds,price,cost,costs,€,$,£"


def turns_of(text):
    """[{at, who, text}]. Lines without a name belong to the turn above."""
    out = []
    for line in front_matter(text)[1].split("\n"):
        m = TURN.match(line.strip())
        if m:
            out.append({"at": m[1] or "", "who": m[2].strip(), "text": m[3]})
        elif out and line.strip() and not line.startswith(("#", "|", "-")):
            out[-1]["text"] += " " + line.strip()
        elif line.startswith("#"):
            out = [] if len({t["who"] for t in out}) < 2 else out  # "Source: ..." in the introduction is not a voice
    return out


def figures(text):
    """{"200 euros", "two tonnes"}: the number with the word after it, because "two" alone is said by everybody."""
    return {" ".join(plain(hit[0]).split()) for hit in THEIRS.finditer(NOT_FIGURES.sub(" ", text))}


def says(text, words):
    padded = " %s " % re.sub(r"[^\w€$£]+", " ", plain(text))
    return next((w for w in words if w and " %s " % plain(w) in padded or w in "€$£" and w in text), None)


def measure(turns, ours, product, price=PRICE):
    """What can be counted. `ours` is a list of names; the other lists are words with commas between them."""
    split = lambda s: [w.strip() for w in s.split(",") if w.strip()]
    is_ours = lambda who: any(plain(o).split()[0] in plain(who).split() for o in ours if o)
    count = lambda t: len(t["text"].split())
    total = sum(map(count, turns)) or 1
    out = {"turns": len(turns), "voices": {}, "ours": 0, "asked": [], "asked_us": 0, "longest": None, "firsts": {}, "short": []}
    done, said = 0, set()
    for i, t in enumerate(turns):
        mine = is_ours(t["who"])
        where = {"share": done / total, "at": t["at"], "who": t["who"], "text": t["text"]}
        out["voices"][t["who"]] = out["voices"].get(t["who"], 0) + count(t)
        questions = [q.strip() for q in re.findall(r"[^.?!]*\?", t["text"])]
        if mine:
            out["ours"] += count(t)
            out["asked"] += [{**where, "text": q} for q in questions]
            if not out["longest"] or count(t) > out["longest"]["words"]:
                out["longest"] = {**where, "words": count(t)}
            reply = turns[i + 1] if i + 1 < len(turns) else None
            if questions and reply and not is_ours(reply["who"]) and count(reply) <= 4 and not (i + 2 < len(turns) and "?" in turns[i + 2]["text"]):
                out["short"].append({**where, "text": questions[-1], "reply": reply["text"]})
        else:
            out["asked_us"] += len(questions)
        for name, hit in (("we name our product", mine and says(t["text"], split(product))), ("somebody says a price", says(t["text"], split(price)) and FIGURE.search(t["text"])),
                          ("they give a figure of theirs", not mine and figures(t["text"]) - said),
                          ("we ask who decides", mine and re.search(r"\b(who (else )?(decides|has to|needs to|signs)|decision|on your own)\b[^.!]*\?", t["text"], re.I))):
            if hit and name not in out["firsts"]:
                out["firsts"][name] = where
        if mine:
            said |= figures(t["text"])  # "200 euros, or each?" repeats our price
        done += count(t)
    out["total"] = total
    out["next_step"] = any(re.search(r"\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|\d{1,2}(st|nd|rd|th)|(\d{1,2} (of )?)(%s)[a-z]*|(%s)[a-z]* \d{1,2})\b" % (MONTHS, MONTHS), t["text"], re.I)
                           for t in turns[-max(4, len(turns) // 5):])
    return out


def report(m):
    pct = lambda x: "%d%%" % round(100 * x)
    out = ["WHO TALKED, in words"]
    out += ["- %s: %s" % (who, pct(n / m["total"])) for who, n in sorted(m["voices"].items(), key=lambda x: -x[1])]
    out.append("- Ours, all together: %s" % pct(m["ours"] / m["total"]))
    if m["longest"]:
        out.append("- Our longest turn: %d words, at %s" % (m["longest"]["words"], m["longest"]["at"] or pct(m["longest"]["share"])))
    out.append("\nWHAT CAME FIRST, by how much of the conversation had gone")
    named = ("they give a figure of theirs", "we name our product", "somebody says a price", "we ask who decides")
    for name, hit in sorted(((n, m["firsts"].get(n)) for n in named), key=lambda x: x[1]["share"] if x[1] else 2):
        out.append("- %s: %s" % (name, "%s, %s%s. %s" % (pct(hit["share"]), hit["who"], " at " + hit["at"] if hit["at"] else "", quoted(" ".join(hit["text"].split()[:14]))) if hit else "never"))
    out.append("\nQUESTIONS")
    out.append("- We asked %d and they asked %d" % (len(m["asked"]), m["asked_us"]))
    out += ["- %s%s" % (q["at"] + " " if q["at"] else "", quoted(q["text"])) for q in m["asked"]]
    out += ["- Got %s and we did not ask again: %s" % (quoted(q["reply"]), quoted(q["text"])) for q in m["short"]]
    out.append("\n%s" % ("The end names a day." if m["next_step"] else "THE END NAMES NO DAY. There is no next step."))
    return "\n".join(out)


def product_words():
    m = re.search(r"^product_words: *(.+)$", read(PLAYBOOK), re.M)
    return m[1].strip().strip('"') if m else ""


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("transcript")
    a.add_argument("--ours", default="", help="names, with commas. By default, the people in brain.json")
    a.add_argument("--product", default="", help="what our product is called, with commas")
    a.add_argument("--price", default=PRICE)
    a = a.parse_args()
    text = text_of(a.transcript)
    language = front_matter(text)[0].get("language", "en")
    english = re.sub(r"\.md$", ".en.md", a.transcript)
    if language != "en" and english != a.transcript and os.path.exists(os.path.join(ROOT, english)):
        print("Counted on the translation, %s, which has the same turns.\n" % english)
        text, language = text_of(english), "en"
    turns = turns_of(text)
    if len({t["who"] for t in turns}) < 2:
        sys.exit("I cannot see two voices. It needs one line for each turn, like \"Name: what was said\".")
    product = a.product or product_words()
    if not product:
        sys.exit("What is our product called? Say it with --product \"chair,stool\", or write product_words in the header of %s." % PLAYBOOK)
    ours = a.ours.split(",") if a.ours else [p["name"] for p in config()["people"]]
    m = measure(turns, [o.strip() for o in ours], product, a.price)
    if not m["ours"]:
        sys.exit("None of the voices is ours: %s. Say which one with --ours \"Name\"." % ", ".join(m["voices"]))
    print(report(m))
    if language != "en":
        print("\nTHE CALL IS IN ANOTHER LANGUAGE (%s) and I only know the words in English. A \"never\" above can be wrong. Translate it first, to %s." % (language, english))


if __name__ == "__main__":
    main()
