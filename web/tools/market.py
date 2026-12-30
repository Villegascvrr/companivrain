#!/usr/bin/env python3
"""Make web/src/site/market.json, the way from "we do not know who is a good customer" to a list that can be written to,
for the page "Who to sell to".

The two lists and the words of the people are written by hand, below. What the scripts say is what came out of them, on a new
brain that this file makes and throws away.

  python3 web/tools/market.py
"""
import json
import os
import shutil
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from path import ROOT, Brain  # noqa: E402

# The addresses are not real, so nothing here goes out to ask about them.
os.environ.update(HTTPS_PROXY="http://127.0.0.1:9", https_proxy="http://127.0.0.1:9", no_proxy="", NO_PROXY="")
OUT = "web/src/site/market.json"
# Name, town, people who work there and website. The guild and the evening are two free lists of the same county.
GUILD = [("The Slate Room", "Westport", "12", "slateroom.example.com"), ("Hotel Marisma", "Westport", "38", "marisma.example.com"), ("Copper and Reed", "Newport", "9", ""), ("The Low Door", "Galway", "8", "lowdoor.example.com"),
         ("The Quiet Oar", "Clifden", "14", ""), ("Fennel and Ash", "Galway", "6", ""), ("The Long Table", "Westport", "11", ""), ("Nettle House", "Clifden", "22", ""), ("The Iron Pot", "Ballina", "7", ""),
         ("Tansy Grill", "Galway", "10", ""), ("Millrace Inn", "Newport", "16", ""), ("The Blue Gate", "Ballina", "2", "")]
EVENING = [("Slate Room Ltd", "Westport", "", "https://www.slateroom.example.com"), ("Hotel Marisma", "Westport", "", ""), ("The Low Door", "Galway", "", ""), ("The Quiet Oar", "Clifden", "", ""), ("Fennel & Ash", "Galway", "", ""),
           ("Tansy Grill", "Galway", "", ""), ("Millrace Inn", "Newport", "", ""), ("The Long Table", "Westport", "", ""), ("Bramble and Rye", "Galway", "9", ""), ("The Lantern", "Clifden", "13", ""), ("Harrow Kitchen", "Ballina", "5", "")]
CALL = "Seven nights with no rib last winter, in December and in the week of the races."
csv = lambda rows: "name,region,size,website\n" + "".join(",".join(r) + "\n" for r in rows)


def main():
    b, out = Brain(), {}
    b.day = "2026-10-05"
    put = lambda path, text: (os.makedirs(os.path.dirname(os.path.join(b.dir, path)), exist_ok=True), open(os.path.join(b.dir, path), "w", encoding="utf-8").write(text))
    market = lambda *a, **k: b.run("market.py", *a, **k)
    facts = lambda *a, **k: b.run("facts.py", *a, **k)

    out["empty"] = market()
    by = ("--by", "manolo")
    first = ("--why", "The three restaurants we sell to by phone", "--write")
    market("criterion", "runs-out", "name=It runs out", "kind=must", "about=now", "means=Five nights or more without a rib to sell last winter", "ask=How many nights did you have none last winter?", *by, *first)
    market("criterion", "grill", "name=A grill, and somebody for it", "kind=must", "about=company", "ask=What do you cook it on?", *by, *first)
    market("criterion", "alone", "name=Nobody behind", "kind=out", "about=company", "read=size <= 3", *by, *first)
    market("segment", "add", "Restaurants", "--in", "what", "--rule", "size <= 20", "--say", "What it costs to turn a table away")
    market("segment", "add", "Hotels", "--in", "what", "--rule", "size >= 21", "--say", "The wedding, the evening before")

    out["profile"] = market()

    put("notes/2026-10-05-guild.csv", csv(GUILD))
    put("notes/2026-10-05-evening.csv", csv(EVENING))
    out["count"] = market("count", "notes/2026-10-05-guild.csv", "notes/2026-10-05-evening.csv")
    out["import"] = facts("import", "notes/2026-10-05-guild.csv", "--source", "Guild of the county", "--sure", "published", "--by", "manolo", "--write")
    out["again"] = facts("import", "notes/2026-10-05-evening.csv", "--source", "Chefs' evening", "--sure", "published", "--by", "manolo", "--write")
    b.run("sources.py", "add", "--by", "manolo", "--name", "Guild of the county", "--match", "Guild of the county", "--looked-for", "restaurants with a grill", "--found", "12", "--kept", "12", "--minutes", "25", "--verdict", "again")
    b.run("sources.py", "add", "--by", "manolo", "--name", "Social networks, by \"rib for two\"", "--looked-for", "restaurants with a grill", "--found", "0", "--minutes", "40", "--verdict", "never", "--notes", "People who cook at home")

    out["next"] = market("next", "--n", "3")

    # A call, a page of their website, and somebody who says the opposite of what a driver said.
    people = [("Nora Whelan", "C0001", "Head chef", "nora@slateroom.example.com", "https://slateroom.example.com/kitchen"), ("Ruth Moran", "C0005", "Owner", "ruth@quietoar.example.com", "https://quietoar.example.com/team"),
              ("Sean Garrity", "C0005", "Grill", "sean@quietoar.example.com", "https://quietoar.example.com/team"), ("Declan Foy", "C0005", "Manager", "", "")]
    b.edit("crm/people.csv", lambda s: s.rstrip("\n") + "\n" + "".join("P%04d,%s,,%s,%s,,,,,\n" % (n, name, company, role) for n, (name, company, role, _, _) in enumerate(people, 1)))
    for n, (_, _, _, address, page) in enumerate(people, 1):
        if address:
            facts("add", "P%04d" % n, "email", address, "--sure", "published", "--source", page, *by)
    b.run("crm.py", "log", "--company", "C0001", "--person", "P0001", "--channel", "call", "--direction", "in", "--by", "manolo", CALL)
    out["before"] = market("fit", "The Slate Room")
    facts("add", "C0001", "runs-out", "yes", "--sure", "told", "--source", "I0001", "--quote", "Seven nights", *by)
    facts("add", "C0001", "grill", "yes", "--sure", "published", "--source", "https://slateroom.example.com/kitchen", *by)
    out["fit"] = market("fit", "The Slate Room")
    facts("add", "C0004", "runs-out", "yes", "--sure", "reported", "--source", "A driver", "--by", "tom")
    b.run("crm.py", "log", "--company", "C0004", "--channel", "visit", "--direction", "in", "--by", "manolo", "They never run out, says the chef. They order on Monday for the week.")
    facts("add", "C0004", "runs-out", "no", "--sure", "told", "--source", "I0002", *by)
    out["conflicts"] = facts("conflicts", ok=(0, 1))
    out["plan"] = facts("plan", "--n", "5")
    out["email"] = facts("email", "P0004", "--write")

    # Sean asks to be forgotten, and the same name comes back in another list.
    out["forget"] = b.run("forget.py", "P0003", "--by", "manolo", "--write")
    put("notes/list.csv", "company,name,email\nThe Quiet Oar,Sean Garrity,sean@quietoar.example.com\n")
    out["back"] = facts("import", "notes/list.csv", "--source", "A list", "--sure", "published", "--by", "manolo", "--write", ok=(0, 1))

    # Who can go in a campaign for that segment.
    b.run("campaign.py", "new", "Grill evenings", "--sender", "manolo", "--segment", "mayo", "--country", "Ireland", "--zone", "Europe/Dublin")
    out["find"] = b.run("campaign.py", "find", "grill", "--in", "restaurants", ok=(0, 1))
    b.run("validate.py")
    shutil.rmtree(os.path.dirname(b.dir))

    # Five months later: the example itself, only read.
    b.dir, b.day = ROOT, "2027-03-16"
    out["learn"] = market("learn")
    out["segments"] = market("segments")
    out["signals"] = market("signals")
    out["people"] = market("people", "--deals")
    out["alike"] = market("alike")
    out["where"] = market("where")
    out["change"] = market("criterion", "van", "kind=adds", *by, "--why", "Two of them take it frozen")

    with open(os.path.join(ROOT, OUT), "w", encoding="utf-8") as f:
        json.dump({"call": CALL, "out": out}, f, indent=1, ensure_ascii=False)
        f.write("\n")
    print("%s: %d answers of the scripts" % (OUT, len(out)))


if __name__ == "__main__":
    main()
