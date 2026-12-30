#!/usr/bin/env python3
"""Make web/src/site/path.json, the way of one person from a LinkedIn profile to an answer, for the page "Go to market".

The words of the people are written by hand, below. What the scripts say is what came out of them, on a new brain that this
file makes and throws away.

  python3 web/tools/path.py
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path[:0] = [os.path.join(ROOT, "tests"), os.path.join(ROOT, "scripts")]
from test_contact import LEFT, RIGHT, pdf  # noqa: E402

OUT = "web/src/site/path.json"
FILE = "Profile.pdf"
PAGE = """# Spring menus\n\n## Who, and why now\n\nRestaurants with a new menu and a grill.\n\n## The one thing we ask\n\nHow their ribs come cut.\n\n## What we expect\n\nOne answer in five.\n\n## When we stop\n\nAt three addresses that bounce.\n"""
BAD = """Subject: Premium aged beef solutions for The Low Door

Hi Sean,

I hope this email finds you well. We are a leading provider of premium aged beef, and we work with top restaurants. I saw that you studied in Galway.

Do you have 30 minutes on Tuesday, and could you tell me who your supplier is?"""
GOOD = """Subject: Rib for two

Hi Sean,

Your winter menu has a rib for two over charcoal. We age beef on the bone and cut it to order for restaurants, delivered before eleven.

Do the ribs come to you cut to your thickness, or do you cut them in the kitchen?

If this is not for you, tell me and I will not write again.

Manolo"""
SECOND = """Subject: Rib for two

Hi Sean, on Thursday a rib of 48 days comes out of the ageing room, and you can have two cuts of it, one of three fingers and one of four, to try over your own charcoal.

Shall I put them on the Friday van?

Manolo"""
# The others of the queue: company, place, first and last name, why them, where it says so and when, and how well they fit.
OTHERS = [
    ("The Slate Room", "Ireland", "Nora Whelan", "Your new menu has a tasting of three beef cuts", "Their menu, https://example.com/menu, read on 2027-03-19", "A"),
    ("Hotel Marisma", "Ireland", "Declan Foy", "Your hotel is looking for a grill chef", "Their jobs, https://example.com/jobs, read on 2027-01-08", "A"),
    ("Copper and Reed", "Ireland", "Aoife Brady", "Your Sunday roast is now served all week", "Their page, https://example.com/news, read on 2027-03-15", "B"),
    ("The Quiet Oar", "Ireland", "Ruth Moran", "You have opened a second dining room", "Their page, https://example.com/news, read on 2027-03-12", "A"),
]
ANSWER = "They come cut, and always too thin. Bring the two on Friday, before the lunch service."


class Brain:
    def __init__(self):
        self.dir = os.path.join(tempfile.mkdtemp(), "brain")
        shutil.copytree(ROOT, self.dir, ignore=shutil.ignore_patterns(".git", "__pycache__", "node_modules", "web", "dist", "worktrees"))
        self.day = "2027-03-16"
        subprocess.run(["git", "init", "-q", "-b", "main"], cwd=self.dir, check=True)
        self.run("start.py", "--company", "Carnicerías Manolo", "--what", "We age beef on the bone and cut it to order for restaurants, delivered before eleven", "--timezone", "Europe/Dublin",
                 "--person", "manolo:Manolo:manolo@example.com:Sales", "--person", "tom:Tom Hallam:tom@example.com:The ageing room")

    def run(self, script, *args, stdin="", ok=(0,)):
        env = {**os.environ, "BRAIN_TODAY": self.day, "PYTHONDONTWRITEBYTECODE": "1", "GIT_CONFIG_GLOBAL": os.devnull, "CLAUDE_CODE_USER_EMAIL": "manolo@example.com", "CLAUDE_CODE_SESSION_ID": ""}
        r = subprocess.run([sys.executable, "scripts/" + script, *args], cwd=self.dir, env=env, input=stdin, capture_output=True, text=True)
        if r.returncode not in ok:
            sys.exit("%s %s -> %d\n%s%s" % (script, args, r.returncode, r.stdout, r.stderr))
        return (r.stdout + r.stderr).replace(self.dir + "/", "").strip()

    def agreed(self, *args):
        """A command that needs a yes: the person types the word and the number that it asks for (scripts/yes.py), and it is run again."""
        said = re.findall(r"they type:  (\w+ \d{4})", self.run(*args))[-1]
        record = os.path.join(os.path.dirname(self.dir), "yes.jsonl")
        with open(record, "a", encoding="utf-8") as f:
            f.write(json.dumps({"type": "user", "origin": {"kind": "human"}, "message": {"role": "user", "content": said}}) + "\n")
        heard = self.run("../.claude/hooks/context.py", stdin=json.dumps({"prompt": said, "transcript_path": record}))
        if "SAID YES" not in heard:
            sys.exit(heard)
        return self.run(*args)

    def edit(self, path, change):
        p = os.path.join(self.dir, path)
        with open(p, encoding="utf-8") as f:
            text = change(f.read())
        with open(p, "w", encoding="utf-8") as f:
            f.write(text)


def main():
    b, out = Brain(), {}
    pdf(os.path.join(b.dir, FILE), LEFT, RIGHT)
    csv = lambda *cells: ",".join('"%s"' % c for c in cells)

    out["read"] = b.run("contact.py", "read", FILE)
    out["add"] = b.run("contact.py", "add", FILE, "--by", "tom")
    pid = re.search(r"P\d{4}", out["add"])[0]
    cid = re.search(r"C\d{4}", out["add"])[0]
    out["goals"] = b.run("contact.py", "goals")
    out["bad"] = b.run("guard.py", "--person", pid, "--channel", "email", stdin=BAD, ok=(1,))
    out["good"] = b.run("guard.py", "--person", pid, "--channel", "email", stdin=GOOD)

    # A small campaign with him in it, approved and started by Manolo.
    b.run("campaign.py", "new", "Spring menus", "--sender", "manolo", "--segment", "ireland", "--country", "Ireland", "--zone", "Europe/Dublin")
    folder = "campaigns/2027-03-16-spring-menus"
    b.edit(folder + "/README.md", lambda t: re.sub(r"(?m)^daily_limit:.*$", "daily_limit: 3", re.sub(r"(?m)^hours:.*$", "hours: 09:00-17:00", t)).split("\n---\n", 1)[0] + "\n---\n\n" + PAGE)
    for n, text in ((1, GOOD), (2, SECOND)):
        body = text.split("\n\n", 1)[1].replace("Sean", "{greeting}").replace("Your winter menu has a rib for two over charcoal", "{reason}")
        b.edit(folder + "/messages/ireland-%d.md" % n, lambda t: re.sub(r"(?m)^subject:.*$", 'subject: "Rib for two"', t.split("\n---\n", 1)[0]) + "\n---\n\n" + body + "\n")
    first = int(cid[1:]) + 1
    b.edit("crm/companies.csv", lambda t: t.rstrip("\n") + "\n" + "".join(csv("C%04d" % (first + n), c, "", "", place, "", "", fit, where, "") + "\n" for n, (c, place, _, _, where, fit) in enumerate(OTHERS)))
    rows = [("The Low Door", "Ireland", "Sean Garrity", "Your winter menu has a rib for two over charcoal", "Their menu, https://example.com/menu, read on 2027-03-15", "kitchen@lowdoor.example.com", cid, pid)]
    rows += [(c, place, name, why, where, name.split()[0].lower() + "@example.com", "C%04d" % (first + n), "") for n, (c, place, name, why, where, _) in enumerate(OTHERS)]
    b.run("campaign.py", "add", "spring", stdin="\n".join(["company,country,name,reason,evidence,email,company_id,person_id", *(csv(*r) for r in rows)]))
    b.agreed("campaign.py", "approve", "spring", "--by", "manolo", "--all")
    b.agreed("campaign.py", "start", "spring")
    b.run("campaign.py", "sent", "spring", "Q0001", "Q0005")
    out["steps"] = b.run("contact.py", "steps", pid)

    b.day = "2027-03-23"
    b.run("campaign.py", "reply", "spring", "Q0005", "--outcome", "interested", "They want to know the price of a whole rib.")
    b.day = "2027-03-24"
    out["due"] = b.run("contact.py", "steps", pid)
    out["second"] = b.run("guard.py", "--person", pid, "--channel", "email", stdin=SECOND)
    b.run("campaign.py", "due", "spring")
    b.agreed("campaign.py", "approve", "spring", "--by", "manolo", "Q0001")
    out["queue"] = b.run("campaign.py", "next", "spring", "--at", "10:00")
    b.run("campaign.py", "sent", "spring", "Q0001")
    b.day = "2027-03-25"
    out["reply"] = b.run("campaign.py", "reply", "spring", "Q0001", "--outcome", "interested", ANSWER)
    out["stop"] = b.run("contact.py", "steps", pid)
    shutil.rmtree(os.path.dirname(b.dir))

    said = {"bad": BAD, "good": GOOD, "second": SECOND, "answer": ANSWER}
    with open(os.path.join(ROOT, OUT), "w", encoding="utf-8") as f:
        json.dump({"said": said, "out": out}, f, indent=1, ensure_ascii=False)
        f.write("\n")
    print("%s: %d answers of the scripts" % (OUT, len(out)))


if __name__ == "__main__":
    main()
