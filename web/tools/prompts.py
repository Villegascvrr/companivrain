#!/usr/bin/env python3
"""Make web/src/site/prompts.json from prompts/*.md, so that the public page shows the same prompts as the files.

  python3 web/tools/prompts.py            checks the files and writes the JSON
  python3 web/tools/prompts.py --check    only says whether the JSON is up to date
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from common import front_matter, read  # noqa: E402
from validate import HEADER, is_date  # noqa: E402

OUT = "web/src/site/prompts.json"
GROUPS = ("Start from nothing", "Connect", "From other AI tools", "From where your files are", "From your customers", "Check it", "The first week")
PARTS = {"before": "What you need before", "where": "Where to paste it", "prompt": "The prompt", "good": "What a good result looks like",
         "wrong": "What usually goes wrong"}


def text(markdown):
    """Markdown without its marks. Lists stay as lines that start with a hyphen or a number."""
    t = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", markdown)
    return re.sub(r"\*\*|`", "", t).strip()


def prompt(name):
    raw = read("prompts/" + name)
    meta, body = front_matter(raw)
    wrong = ["the header lacks " + h for h in (*HEADER, "group") if not meta.get(h)]
    if meta.get("updated") and not is_date(meta["updated"]):
        wrong.append("bad date in updated")
    if meta.get("group") and meta["group"] not in GROUPS:
        wrong.append("the group %r is not one of %s" % (meta["group"], ", ".join(GROUPS)))
    blocks = re.findall(r"^```text\n(.*?)\n```$", body, re.S | re.M)
    if len(blocks) != 1 or raw.count("```") != 2:
        wrong.append("it needs exactly one block, that starts with ```text")
    for link in re.findall(r"\]\((?!https?:)([^)\s#]+)", body):
        if not os.path.exists(os.path.join(ROOT, "prompts", link)):
            wrong.append("links to %s, which does not exist" % link)
    if re.search("[\u2013\u2014]", raw):
        wrong.append("has a long dash")
    sections = dict(re.findall(r"^## (.+?)\n(.*?)(?=^## |\Z)", re.sub(r"^```.*?^```", "BLOCK", body, flags=re.S | re.M), re.S | re.M))
    wrong += ["has no part %r" % p for p in PARTS.values() if not sections.get(p, "").strip()]
    first = re.match(r"\s*# (.+?)\n+(.*?)(?=^## )", body, re.S | re.M)
    if not first or first.group(1) != meta.get("title"):
        wrong.append("the heading is not the title")
    if wrong:
        return None, ["prompts/%s: %s" % (name, w) for w in wrong]
    found = {"id": re.sub(r"^\d+-|\.md$", "", name), "group": meta["group"], "title": meta["title"], "gives": text(first.group(2)),
             "before": text(sections[PARTS["before"]]), "where": text(sections[PARTS["where"]]), "prompt": blocks[0], "file": "prompts/" + name}
    if meta.get("minutes", "").isdigit():
        found["minutes"] = int(meta["minutes"])
    return found, []


def main():
    names = sorted(n for n in os.listdir(os.path.join(ROOT, "prompts")) if n.endswith(".md") and n != "README.md")
    found, problems = [], []
    index = read("prompts/README.md")
    for n in names:
        p, wrong = prompt(n)
        problems += wrong
        if p:
            found.append(p)
            if "[%s](%s)" % (p["title"], n) not in index:
                problems.append("prompts/README.md does not list %s with its title" % n)
    order = [GROUPS.index(p["group"]) for p in found]
    if order != sorted(order):
        problems.append("the numbers of the files do not follow the order of the groups")
    if problems:
        sys.exit("\n".join("- " + p for p in problems))
    new = json.dumps(found, indent=2, ensure_ascii=False) + "\n"
    if "--check" in sys.argv[1:]:
        sys.exit(None if read(OUT) == new else "%s is old. Run python3 web/tools/prompts.py" % OUT)
    if not os.path.isdir(os.path.join(ROOT, os.path.dirname(OUT))):
        sys.exit("The public page is not in this repository, so there is nothing to write. The prompts are fine.")
    with open(os.path.join(ROOT, OUT), "w", encoding="utf-8", newline="\n") as f:
        f.write(new)
    print("%s has %d prompts" % (OUT, len(found)))


if __name__ == "__main__":
    main()
