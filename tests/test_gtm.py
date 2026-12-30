"""Go to market: the goal, the bets, the numbers, who is who in a deal, tests, forecasts, strangers and customers. Run with: python3 -m unittest discover -s tests"""
import hashlib
import json
import os
import re
import sys
import tempfile
import unicodedata
import unittest

from test_brain import ROOT, engine, run

import experiments
import gtm
import phrases
from common import config, front_matter
from proof import table
from validate import COLUMNS, ROLES

SELF = sys.executable
COMPANIES = "\n".join([COLUMNS["crm/companies.csv"],
                       "C0001,Alder,,restaurant,Spain,,12 people,A,Fair,", "C0002,Birch,,restaurant,France,,3 people,A,,", "C0003,Cedar,,coop,France,,,B,,", "C0004,Dogwood,,restaurant,Spain,,,A,Named by Birch C0002,"]) + "\n"
PEOPLE = "\n".join([COLUMNS["crm/people.csv"], "P0001,Lee Alder,,C0001,Owner,,,,", "P0002,Kim Birch,,C0002,Owner,,,,", "P0003,Jo Cedar,,C0003,Clerk,,,,", "P0004,Sam Dogwood,,C0004,Owner,,,,"]) + "\n"
DEALS = """deal_id,company_id,name,stage,value_eur,owner,their_move,next_step,next_date,decision_maker,lost_reason,opened,closed
D0001,C0001,Alder,quote,1000,ana,us,Call,2027-01-25,Lee (inferred),,2026-12-01,
D0002,C0002,Birch,won,2000,ana,,,,Kim,,2026-11-01,2026-12-01
D0003,C0003,Cedar,lost,500,ben,,,,,Price,2026-11-01,2027-01-05
D0004,C0004,Dogwood,won,4000,ana,,,,Sam,,2026-12-01,2027-01-10
"""
LOG = """interaction_id,date,company_id,person_id,channel,direction,summary,by
I0001,2026-12-01,C0001,P0001,email,in,Asks the price,ana
I0002,2026-12-03,C0001,P0001,email,out,The price,ana
I0003,2027-01-15,C0001,P0001,call,both,Good,ana
I0004,2026-11-01,C0002,P0002,call,out,First call,ana
I0005,2027-01-12,C0002,P0002,call,in,All well,ana
I0006,2027-01-11,C0004,P0004,call,both,Began,ana
I0007,2027-01-15,C0003,P0003,email,in,Asks again,ben
"""
GOALS = "---\ntitle: Goals\nupdated: 2027-01-20\nsource: test\nstatus: live\n---\n\n## The goal\n\n**5 customers by 30 June 2027. Today: 2.**\n"
PLAN = """---
title: Plan
updated: 2027-01-20
source: test
status: live
beachhead: type=restaurant; fit=A
---

## The bets

| Bet | Starts | Right if | Stop if | By | Owner |
|---|---|---|---|---|---|
| Won one | 2026-11-01 | `reached won country=France >= 1` | `lost >= 9` | 2027-03-01 | ana |
| Too late | 2026-11-01 | `opened country=Italy >= 1` | `lost >= 9` | 2027-01-10 | ana |
| Stopped | 2026-11-01 | `reached won >= 9` | `lost >= 1` | 2027-03-01 | ben |
| Nobody can count it | 2026-11-01 | they like us | `lost >= 9` | 2027-03-01 | ben |
| Under a limit | 2026-11-01 | `lost <= 3` | `lost >= 9` | 2027-03-01 | ben |
"""


# The names that were here once as the source of an idea, one, two or three words long, as fingerprints. A name in clear would be here again.
NAMES = set((
    "01b4a1950467 097ce83dd0f6 0f1959805665 11f622e911f1 1d34b87b5b37 2076a4a978d9 237adbb03c53 35ea954a4bfc 393c75ad18df 4bea8d369dac "
    "4f1decb7f3e9 50c635232963 50f657c68319 533cd2f3655c 55ed4e28b09a 5fa507e0df79 609fe584650f 61eba8388a75 626f1a7dc78f 641d015cf831 "
    "64751fd36474 68c2ae157411 6f0d5f496d18 73045d9a0f5a 751f0a278430 7a39b46ec5a1 8197c33a30b1 81cc6dea4659 83ad8e817b0a 849cc612526e "
    "86d9cb39fe0e 878683fc69dd 8c013e78c6ed 98515e299599 a7663865cc61 c185251ef1b4 c6d7bde2daeb cb37790a8586 cb8689619bad ce362dd2cef1 "
    "cf4a55eb7aa7 cff577b503ce d149113c44f5 d182478701d9 da896ede8a19 dfea0b31db85 e081d82de18f e0c51a3ccf71 e35b508d28f1 e5b445793cb2 "
    "e5e8b30513a0 e6a69c7c6af2 e8c29d0cc23f ecb8c40cea69 faba5426f0b3 fef8cec0ffdc").split())


def fingerprint(words):
    return hashlib.sha256(words.encode()).hexdigest()[:12]


def named(text, names=NAMES):
    """The fingerprints of `names` that a text has."""
    plain = "".join(c for c in unicodedata.normalize("NFD", text.lower()) if not unicodedata.combining(c))
    words = re.findall(r"[a-z0-9]+", plain)
    return sorted({fingerprint(" ".join(g)) for n in (1, 2, 3) for g in set(zip(*(words[k:] for k in range(n))))} & names)


class Gtm(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = os.path.join(self.tmp.name, "brain")
        engine(self.dir)
        for path, text in {"crm/companies.csv": COMPANIES, "crm/people.csv": PEOPLE, "crm/deals.csv": DEALS, "crm/interactions.csv": LOG, "goals.md": GOALS,
                           "crm/follow-ups.csv": COLUMNS["crm/follow-ups.csv"] + "\n"}.items():
            self.put(path, text)

    def put(self, path, text):
        os.makedirs(os.path.dirname(os.path.join(self.dir, path)) or self.dir, exist_ok=True)
        with open(os.path.join(self.dir, path), "w", encoding="utf-8") as f:
            f.write(text)

    def text(self, path):
        with open(os.path.join(self.dir, path), encoding="utf-8") as f:
            return f.read()

    def do(self, script, *args, code=0):
        r = run(self.dir, SELF, "scripts/%s.py" % script, *args, code=code)
        return r if isinstance(r, str) else r.stdout + r.stderr

    def data(self, what):
        return json.loads(self.do("gtm", what, "--json"))

    def test_from_the_goal_back_to_the_deals(self):
        x = self.data("goal")
        self.assertEqual((5, 2, 3, 161), (x["target"], x["now"], x["missing"], x["days"]))
        self.assertEqual((2, 3, 5), (x["won"], x["ended"], x["deals"]))  # 3 more at 2 of 3
        self.assertLess(x["low"], x["rate"])
        self.assertGreater(x["most"], x["deals"])
        self.assertEqual(("2027-05-26", 35), (x["last_day"], x["cycle"]))  # 30 and 40 days
        self.assertIn("Too few to trust", self.do("gtm", "goal"))

    def test_a_goal_says_its_day_in_many_ways(self):
        import datetime
        now = datetime.date(2027, 1, 20)
        for text, day in (("10 by 2027-06-30", "2027-06-30"), ("10 by 30 June", "2027-06-30"), ("10 by June 30th, 2028", "2028-06-30"), ("10 by June", "2027-06-30"), ("10 by 5 January", "2028-01-05"), ("ten soon", None)):
            self.assertEqual(day, (lambda d: d and d.isoformat())(gtm.a_day(text, now)), text)

    def test_with_no_goal_and_nothing_won_it_says_so(self):
        self.put("goals.md", GOALS.replace("**5 customers by 30 June 2027. Today: 2.**", "Unknown."))
        self.assertIn("There is no goal with a number", self.do("gtm", "goal"))
        self.put("goals.md", GOALS)
        self.put("crm/deals.csv", DEALS.split("\n")[0] + "\n")
        self.assertIn("No deal has been won yet", self.do("gtm", "goal"))
        self.do("gtm", "numbers")

    def test_the_bets_are_counted(self):
        self.put("playbooks/plan.md", PLAN)
        self.assertEqual(["right", "wrong", "stop", "unclear", "open"], [b["state"] for b in self.data("bets")])
        out = self.do("gtm", "bets")
        self.assertIn("The group that goes first is 1 of 1 open deals", out)
        self.assertIn("WRONG. The day has passed", out)

    def test_each_number_says_what_it_is_and_from_how_many(self):
        x = self.data("numbers")
        self.assertEqual({d["id"] for d in json.loads(self.text("scripts/data/gtm.json"))["numbers"]}, set(x))
        self.assertAlmostEqual(2 / 3, x["win_rate"]["value"])
        self.assertAlmostEqual(4000 / 6000, x["biggest"]["value"])
        self.assertAlmostEqual(0.5, x["referred"]["value"])  # Dogwood came through Birch
        self.assertIsNone(x["cost"]["value"])
        self.assertIn("Too few, it needs 20", self.do("gtm", "numbers"))

    def test_the_cost_of_a_customer_and_the_months_to_get_it_back(self):
        self.put("money/expenses.csv", COLUMNS["money/expenses.csv"] + "\nE0001,2026-11-01,Trip,,travel,300,EUR,300,ana,card,,\nE0002,2026-11-02,Paper,,office,900,EUR,900,ana,card,,\n")
        b = json.loads(self.text("brain.json"))
        b["gtm"] = {"margin": 40, "cost_categories": ["travel"]}
        self.put("brain.json", json.dumps(b))
        x = self.data("numbers")
        self.assertEqual(150, x["cost"]["value"])
        self.assertAlmostEqual(150 / (3000 * .4 / 12), x["payback"]["value"])

    def test_who_is_who_and_what_is_weak(self):
        self.assertIn("nobody knows who decides", self.do("deals", "check"))
        self.do("deals", "who", "Alder", "P0001", "--role", "decides", "--stance", "for", "--why", "I0003, he said so")
        self.do("deals", "who", "D0001", "whoever pays", "--role", "pays")
        self.assertIn("G0001,D0001,P0001", self.text("crm/buyers.csv"))
        out = self.do("deals", "check")
        self.assertNotIn("nobody knows who decides", out)
        self.assertIn("it hangs on one person, in a company of 12", out)
        self.do("validate")

    def test_the_plan_has_the_days_of_both_sides(self):
        self.do("deals", "plan", "D0001", "--theirs", "Lee reads the terms", "--on", "2027-01-28")
        self.do("deals", "plan", "D0001", "--ours", "Send the invoice", "--by", "ana", "--on", "2027-01-30")
        rows = self.text("crm/follow-ups.csv")
        self.assertRegex(rows, r"2027-01-28,ana,C0001,Lee reads the terms,\w+,waiting,close plan D0001")
        self.assertRegex(rows, r"2027-01-30,ana,C0001,Send the invoice,\w+,open,close plan D0001")
        out = self.do("deals", "D0001")
        self.assertLess(out.index("Lee reads the terms"), out.index("Send the invoice"))

    def test_a_discount_for_nothing_comes_out(self):
        self.put("playbooks/negotiation.md", "---\ntitle: N\nupdated: 2027-01-20\nsource: test\nstatus: live\n---\n\n## What we have given\n\n| Deal | What we gave | In exchange for |\n|---|---|---|\n| D0001 | 20% | nothing |\n| D0002 | 10% | A year in advance |\n")
        self.assertIn("20%", self.do("deals", "check"))
        self.assertNotIn("10%", self.do("deals", "check"))

    def test_a_forecast_is_written_and_judged(self):
        self.do("forecast", "--until", "2027-02-28", "--keep", "--by", "ana")
        self.assertIn("D0001", self.text("crm/forecasts.csv"))
        self.put("crm/forecasts.csv", COLUMNS["crm/forecasts.csv"] + "\nJ0001,2026-12-20,2027-01-15,D0004,in,4000,She said yes,ana\nJ0002,2026-12-20,2027-01-15,D0003,in,500,He said yes,ben\n")
        out = self.do("forecast", "score")
        self.assertIn("in: 1 of 2", out)
        self.assertIn("Cedar was \"in\" and is lost", out)

    def test_how_many_people_a_test_needs(self):
        self.assertEqual(197, experiments.size(.1, .2))  # (1.96 + 0.84)^2 * (0.09 + 0.16) / 0.01, up
        self.assertEqual(experiments.size(.1, .2), experiments.size(.2, .1))
        self.assertAlmostEqual(.2, experiments.seen(.1, 197))

    def test_a_test_has_no_winner_with_few_and_none_before_its_day(self):
        new = ("experiments", "new", "--name", "Two ways", "--kind", "message", "--hypothesis", "The first gets more answers", "--a", "8 of 10", "--b", "2 of 10",
               "--count", "answered", "--from", "10", "--to", "30", "--decide", "2027-01-19", "--owner", "ana", "--starts", "2027-01-02")
        self.do(*new)
        out = self.do("experiments", "close", "Y0001", "--learned", "Too few")
        self.assertNotIn(",a,", self.text("crm/experiments.csv").split("\n")[1])
        self.assertIn("obody", out)
        self.do(*[x if x != "2027-01-19" else "2027-02-19" for x in new])
        self.assertIn("2027-02-19", self.do("experiments", "close", "Y0002", "--learned", "It looks good", code=None))
        self.do("validate")

    def test_who_wrote_first_and_waits(self):
        out = self.do("inbound", "--all")
        self.assertIn("Cedar", out.split("wrote or rang first")[0])
        self.assertIn("2026-12-01 Alder (C0001) by email: answered after 2", out)
        self.assertNotIn("Birch", out)  # we rang them
        self.assertIn("NOBODY IS IN CHARGE", out)

    def three_pipelines(self):
        b = json.loads(self.text("brain.json"))
        step = lambda i, **more: {"id": i, "name": i.title(), "needs": [], **more}
        ends = lambda yes, no: [step(yes, closed=True, result="won"), step(no, closed=True, result="lost")]
        b["pipelines"] = [{"id": "sales", "name": "Sales", "stages": [step("lead"), step("talking"), step("quote", needs=["value_eur"]), step("agreed"), *ends("won", "lost")]},
                          {"id": "again", "name": "Expansion", "stages": [step("due"), step("offer", needs=["value_eur"]), *ends("renewed", "churned")]},
                          {"id": "partners", "name": "Partners", "customers": False, "stages": [step("met"), step("terms"), *ends("active", "no_fit")]}]
        b.pop("stages", None)
        self.put("brain.json", json.dumps(b))
        return DEALS.replace("closed\n", "closed,pipeline\n").replace(",\n", ",,sales\n").replace("-01\n", "-01,sales\n").replace("-05\n", "-05,sales\n").replace("-10\n", "-10,sales\n")

    def test_a_partner_who_says_yes_is_never_a_customer(self):
        rows = self.three_pipelines()
        self.put("crm/forecasts.csv", COLUMNS["crm/forecasts.csv"] + "\nJ0001,2026-12-01,2026-12-31,D0005,could,900,x,ana\n")
        waiting = "D0005,C0003,Coop,terms,900,ana,us,Call,2027-01-25,Jo,,2026-12-01,,partners\nD0006,C0002,Second year,offer,2500,ana,us,Call,2027-01-25,Kim,,2027-01-02,,again\n"
        signed = "D0005,C0003,Coop,active,900,ana,,,,Jo,,2026-12-01,2026-12-20,partners\nD0006,C0002,Second year,renewed,2500,ana,,,,Kim,,2026-12-02,2027-01-15,again\n"
        self.put("crm/deals.csv", rows + waiting)
        before = {w: self.data(w) for w in ("goal", "numbers", "map")}
        self.assertEqual((2, 1), (before["goal"]["now"], before["goal"]["open"]))
        self.put("crm/deals.csv", rows + signed)
        after = {w: self.data(w) for w in ("goal", "numbers", "map")}
        self.assertEqual(before["goal"], after["goal"])
        self.assertEqual({k: v for k, v in before["numbers"].items() if k != "biggest"}, {k: v for k, v in after["numbers"].items() if k != "biggest"})
        self.assertAlmostEqual(4500 / 8500, after["numbers"]["biggest"]["value"])  # what Birch has bought in two years, and nothing of the coop
        self.assertEqual("2 customers, and nobody has left", next(s["now"] for s in after["map"] if s["id"] == "grow"))
        self.assertIn("2 customers, and they have bought for 8,500", self.do("accounts"))
        self.assertNotIn("Cedar", self.do("accounts") + self.do("accounts", "ask"))
        self.assertIn("No forecast has come to its day", self.do("forecast", "score"))
        self.assertIn("is not one customer of ours", self.do("accounts", "left", "C0003", "--why", "x", code=1))
        self.assertIn("Of them, 0 bought, 1 are open, 1 said no, 0 have no deal", self.do("inbound"))

    def test_the_forecast_and_what_is_weak_go_by_the_pipeline_of_the_deal(self):
        rows = self.three_pipelines().replace("D0001,C0001,Alder,quote", "D0001,C0001,Alder,agreed")
        self.put("crm/deals.csv", rows + "D0005,C0003,Coop,met,900,ana,us,Call,2027-01-25,,,2026-06-01,,partners\nD0006,C0001,Second year,offer,2500,ana,us,Call,2027-01-25,Lee,,2027-01-02,,again\n")
        said = self.do("forecast", "--until", "2027-02-10")
        self.assertIn("IN: 1 deal, 1,000", said)  # the last open step of its own pipeline, and not of the last one
        self.assertNotIn("D0005", said)
        self.assertNotIn("D0006", said)
        weak = self.do("deals", "check")
        self.assertIn("D0006 Alder, 2500, Expansion, Offer: it hangs on one person", weak)  # there the price is on the table from its second step
        self.assertNotIn("D0005", weak)  # the first step of its pipeline asks for nobody who decides
        self.assertIn("Alder, 1000, Agreed", weak)

    def test_how_customers_are_and_who_can_be_asked(self):
        self.put("playbooks/growth.md", "---\ntitle: G\nupdated: 2027-01-20\nsource: test\nstatus: live\n---\n\n## Our customers\n\n| Id | Why | Well | Open | Asked | Next |\n|---|---|---|---|---|---|\n"
                                        "| C0002 Birch | Tired | The first box, 2027-01-12 | nothing | never | |\n| C0004 Dogwood | Fast | It works, 2027-01-11 | The door is broken | never | |\n")
        out = self.do("accounts", "ask")
        self.assertRegex(out, r"Birch \(C0002\): ASK")
        self.assertRegex(out, r"Dogwood \(C0004\): NOT YET, something is open")
        self.do("accounts", "left", "C0004", "--why", "The door", "--on", "2027-01-19")
        self.assertIn("2027-01-19,The door", self.text("crm/deals.csv"))
        self.assertNotIn("Dogwood", self.do("accounts"))
        self.assertEqual(1, self.data("goal")["now"])
        self.do("validate")

    def test_the_words_come_with_what_is_not_proved(self):
        self.put("playbooks/positioning.md", "---\ntitle: P\nupdated: 2027-01-20\nsource: test\nstatus: live\n---\n\n## Words for each one\n\n| Role | Here | Worries | Say | Proof | Ask |\n|---|---|---|---|---|---|\n"
                                             "| Can stop it | Chef | His friend | Keep him | none yet | Why? |\n| Pays | Owner | Money | It is cheap | Everybody saves 40% | When? |\n")
        self.assertIn("Keep him", self.do("gtm", "say", "can-stop"))
        self.assertIn('Pays: "Everybody saves 40%"', self.do("gtm", "say", "pays"))
        self.assertIn("no words for", self.do("gtm", "say", "uses", code=1))

    def test_a_new_brain_has_the_map_and_each_hole_has_words(self):
        self.put("playbooks/growth.md", self.text("blank/playbooks/growth.md").replace("{{today}}", "2027-01-20"))
        x = {s["id"]: s for s in self.data("map")}
        for i in ("why", "plan", "inbound", "grow"):
            self.assertIn(x[i]["state"], ("half", "missing"), i)
        self.assertIn("Say:", self.do("gtm"))
        self.do("gtm", "bets")
        self.do("gtm", "week")

    def test_settings_of_go_to_market_are_checked(self):
        good = json.loads(self.text("brain.json"))
        for wrong in ({"answer_days": 0}, {"margin": 120}, {"cost_categories": "travel"}, {"answered_by": "nobody"}):
            self.put("brain.json", json.dumps({**good, "gtm": wrong}))
            self.assertIn("Go to market", self.do("validate", code=1), wrong)


class Pages(unittest.TestCase):
    """What the map names has to exist, and each page has to be in the index."""

    def read(self, path):
        with open(os.path.join(ROOT, path), encoding="utf-8") as f:
            return f.read()

    def test_the_map_names_only_what_exists(self):
        d = json.loads(self.read("scripts/data/gtm.json"))
        for s in d["steps"]:
            for skill in s["skills"]:
                self.assertTrue(os.path.isfile(os.path.join(ROOT, ".claude/skills", skill, "SKILL.md")), skill)
            for page in s["pages"]:
                self.assertTrue(page.endswith(".csv") or any(os.path.isfile(os.path.join(ROOT, f, page)) for f in ("blank", ".")), page)
            self.assertTrue(s["say"] and s["checks"])

    def test_the_words_of_each_step_bring_one_of_its_skills(self):
        silent = 0
        for s in json.loads(self.read("scripts/data/gtm.json"))["steps"]:
            for words in [s["fill"], *s["say"]]:
                got = [n for n, _ in phrases.skills(words)]
                silent += not got
                self.assertTrue(not got or set(got) & {*s["skills"], "take-in", "meeting"}, "%r brings %s" % (words, got))
        self.assertLess(silent, 12)  # what brings nothing is understood by whoever reads it

    def test_every_page_has_its_moment(self):
        for folder in ("blank/playbooks", "playbooks"):
            index = self.read(folder + "/index.md")
            for n in sorted(os.listdir(os.path.join(ROOT, folder))):
                if n.endswith(".md") and n != "index.md":
                    self.assertIn(n, index, "%s is not in %s/index.md, so nobody knows when to read it" % (n, folder))

    def test_what_we_learned_says_the_same_in_a_new_brain(self):
        if not config().get("example"):
            self.skipTest("only in the example")
        page = self.read("playbooks/learned-from.md")
        self.assertEqual(front_matter(page)[1].strip(), front_matter(self.read("blank/playbooks/learned-from.md"))[1].strip())
        for title, columns in (("what runs here", 3), ("who we sell to", 3), ("what we read and did not adopt", 2)):
            rows = table(page, title)
            self.assertTrue(rows and all(len(r) == columns and all(r) for r in rows), title)

    @unittest.skipUnless(config().get("example"), "only in the example. In your brain you name who you want")
    def test_no_idea_about_selling_carries_the_name_of_who_said_it(self):
        found = []
        for folder, inside, files in os.walk(ROOT):
            inside[:] = [d for d in inside if d not in (".git", "node_modules", "dist", "__pycache__")]
            for n in files:
                try:
                    with open(os.path.join(folder, n), encoding="utf-8") as f:
                        text = f.read()
                except (UnicodeDecodeError, OSError):
                    continue  # a picture, a font
                for mark in named(text):
                    found.append((os.path.relpath(os.path.join(folder, n), ROOT), mark))
        self.assertEqual([], found, "An idea about selling goes without the name or the page of who said it. Say it in your own words")
        self.assertEqual(1, len(named("As the A.B.C. of a method that nobody wrote says", {fingerprint("nobody wrote says")})))

    @unittest.skipUnless(config().get("example"), "only in the example")
    def test_the_example_is_whole(self):
        self.assertEqual(["there"] * len(gtm.steps()), [s["state"] for s in gtm.steps()])
        self.assertEqual([], gtm.unproved())
        self.assertNotIn("unclear", [b["state"] for b in gtm.bets()])
        roles = {re.sub(r"\W+", "-", r[0].lower()) for r in table(self.read("playbooks/positioning.md"), "words for each")}
        self.assertEqual(set(ROLES), {"can-stop" if r.startswith("can-stop") else r for r in roles})


if __name__ == "__main__":
    unittest.main()
