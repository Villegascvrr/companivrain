#!/usr/bin/env python3
"""Turn the example into your own empty brain. Deletes the example company and writes blank files.

  python3 scripts/start.py --company "Acme" --what "What you do, in one sentence" \\
      --person "ana:Ana Ruiz:ana@example.com:Sales" --person "leo:Leo Font:leo@example.com:Product"

The same thing can be done in the browser, on the page "Make yours".
"""
import argparse
import datetime
import html
import json
import os
import shutil
import sys

from common import COMMENTS, DEALS, DO_NOT_CONTACT, FOLDERS, LOG, PEOPLE, PROPOSALS, ROOT, config, read, write
from migrate import SCHEMA
from proposals import CHANGE
from settings import fresh, ready, write_json
from validate import CLOSING, COLUMNS, FIELDS, PIPELINE, check_config

# Only for the public repository: the site, its pictures, the logo of the example, the cases that try the skills and how a version is made. scripts/upgrade.py does not
# bring them either.
PUBLIC_FOLDERS = ("web/src/site", "web/public/shots", "brand", "release", "tests/skills")
PUBLIC_FILES = ("web/tools/sessions.py", "web/tools/together.py", "web/tools/path.py", "web/tools/market.py", "web/tools/gtm.py", "web/tests/gtmsite.test.ts", "web/tools/prompts.py", "web/tests/context.test.ts", ".github/workflows/pages.yml", ".github/workflows/engine.yml", "CHANGELOG.md", "CONTRIBUTING.md", "NOTICE")


def is_public(path):
    return path in PUBLIC_FILES or path.startswith(tuple(f + "/" for f in PUBLIC_FOLDERS))


def with_pipelines(sets):
    """The pipelines of these ready sets, one after another. Ids stay different in the whole brain."""
    c = {"pipelines": []}
    for one in sets:
        for pipe in next(s["pipelines"] for s in ready() if s["id"] == one):
            c["pipelines"].append(fresh(pipe, c))
    return c["pipelines"]


LINKEDIN = {"id": "linkedin", "name": "LinkedIn page", "type": "text"}  # a field like the ones of each company, so whoever does not want it takes it off in Settings


def blank(company, what, people, day, pipelines=None, currency="EUR", timezone=None):
    """{path: text} with everything a new brain has besides the engine."""
    values = {"{{company}}": company, "{{what}}": what, "{{today}}": day, "{{owner}}": people[0]["name"],
              "{{people}}": "\n".join("- %s (`%s`): %s" % (p["name"], p["id"], p["role"]) for p in people)}
    out = {}
    for folder, _, files in os.walk(os.path.join(ROOT, "blank")):
        for name in files:
            path = os.path.relpath(os.path.join(folder, name), ROOT).replace(os.sep, "/")
            text = read(path)
            for k, v in values.items():
                # In a template, {{company}} is the one of the page that somebody will make from it.
                text = text if path.startswith("blank/templates/") and k != "{{today}}" else text.replace(k, v)
            out[path[len("blank/"):]] = text
    out.update({path: columns + "\n" for path, columns in COLUMNS.items()})
    out[DEALS] = ",".join([COLUMNS[DEALS], *CLOSING, PIPELINE]) + "\n"  # a new brain keeps when and why each deal ended from the first day, and room for more pipelines
    out[DO_NOT_CONTACT] = COLUMNS[DO_NOT_CONTACT] + ",until\n"  # and until when somebody asked us not to write
    out[COMMENTS] = COLUMNS[COMMENTS] + ",answer,answered_by,answered_on\n"  # and what was done with each correction
    out[LOG] = COLUMNS[LOG] + ",translation\n"  # and what a message in another language says
    out[PROPOSALS] = ",".join([COLUMNS[PROPOSALS], *CHANGE]) + "\n"
    out[PEOPLE] = "%s,%s\n" % (COLUMNS[PEOPLE], LINKEDIN["id"])
    c = {"schema_version": SCHEMA, "company": company, "what": what, "currency": currency, "quiet_days": 14, "people": people, "pipelines": pipelines or with_pipelines(["software"]),
         "fields": {"people": [LINKEDIN]}}
    if timezone:
        c["timezone"] = timezone
    out["brain.json"] = write_json(None, c)
    return out


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--company", required=True)
    a.add_argument("--what", required=True)
    a.add_argument("--person", action="append", required=True, help="id:name:email:what they do")
    a.add_argument("--currency", default="EUR")
    a.add_argument("--timezone", help="where the team is, like Europe/Madrid. Without it, the time of each computer")
    say = lambda sets: ". ".join("%s, %s" % (s["id"], s["about"][0].lower() + s["about"][1:]) for s in sets)
    main_ones, more = [s for s in ready() if not s.get("also")], [s for s in ready() if s.get("also")]
    a.add_argument("--stages", choices=[s["id"] for s in main_ones], default="software", help="how you sell, which gives the stages to start with: " + say(main_ones))
    a.add_argument("--also", action="append", choices=[s["id"] for s in more], default=[], help="one more pipeline, if you need it already. It can be added later in Settings: " + say(more))
    a = a.parse_args()
    if not config().get("example"):
        sys.exit("This is already your own brain. Nothing was touched.\nIf the name or the email of somebody is wrong, correct it in the app, in Settings, People, or in \"people\", in brain.json.")
    people = [dict(zip(("id", "name", "email", "role"), p.split(":", 3))) for p in a.person]
    if any(len(p) != 4 for p in people):
        sys.exit("Each person is id:name:email:what they do")
    files = blank(a.company, a.what, people, datetime.date.today().isoformat(), with_pipelines([a.stages, *dict.fromkeys(a.also)]), a.currency, a.timezone)
    wrong = check_config(json.loads(files["brain.json"]), {t: files[path].split("\n")[0].split(",") for t, path in FIELDS.items()})
    # Later somebody can be in the team without an email. On the first day it is how a session knows who is talking.
    wrong += ["People: %s has no email. It is the one that they have in git, and how a session knows who is talking" % (p["name"].strip() or p["id"]) for p in people if not p["email"].strip()]
    if wrong:
        sys.exit("Nothing was touched.\n" + "\n".join("- " + w for w in wrong))
    for folder in FOLDERS:
        shutil.rmtree(os.path.join(ROOT, folder), ignore_errors=True)
    for folder in PUBLIC_FOLDERS:
        shutil.rmtree(os.path.join(ROOT, folder), ignore_errors=True)
    for path in (*PUBLIC_FILES, "README.md"):
        if os.path.exists(os.path.join(ROOT, path)):
            os.remove(os.path.join(ROOT, path))
    for path, text in files.items():
        write(path, text)
    page = os.path.join(ROOT, "web/index.html")
    if os.path.exists(page):
        write("web/index.html", read("web/index.html").replace("<title>compani vrain</title>", "<title>%s</title>" % html.escape(a.company)))
    print("%s has an empty brain with %d files. Open it with Claude Code and tell it about the company." % (a.company, len(files)))
    for pipe in json.loads(files["brain.json"])["pipelines"]:
        print("%s: %s." % (pipe["name"], ", ".join(s["name"] for s in pipe["stages"])))
    print("You can change the pipelines and their stages in Settings, or with scripts/settings.py.")
    if not a.timezone:
        print("Nothing runs by itself yet. The hours in routines/routines.json are in UTC until you say where you are, in Settings, Company.")


if __name__ == "__main__":
    main()
