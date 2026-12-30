"""Changing the settings: stages, people, the sets of stages of a new brain. Run with: python3 -m unittest discover -s tests"""
import json
import os
import shutil
import sys
import unittest

import test_brain
from test_brain import ROOT, run

HELP = vars(test_brain.Brain)  # the class itself is not a name here, or its tests would run again


class Settings(unittest.TestCase):
    setUp, sign, save, text, add, crm = (HELP[k] for k in ("setUp", "sign", "save", "text", "add", "crm"))

    def settings(self, *args, who=None, code=0):
        return run(who or self.ana, sys.executable, "scripts/settings.py", *args, code=code)

    def stages(self, who=None):
        return [s["id"] for s in json.loads(self.text(who or self.ana, "brain.json"))["stages"]]

    def test_stages_are_renamed_added_and_moved(self):
        self.settings("stage", "rename", "Lead", "Enquiry")
        self.assertIn("lead", self.stages(), "a new name keeps the id, and so the deals")
        self.settings("stage", "add", "Letter sent", "--after", "Enquiry", "--needs", "value_eur")
        self.settings("stage", "add", "Declined by us", "--result", "lost")
        self.assertEqual(self.stages(), ["lead", "letter_sent", "quote", "won", "lost", "declined_by_us"])
        self.settings("stage", "move", "Quote", "--first")
        self.assertEqual(self.stages()[0], "quote")
        self.assertIn("lost", self.settings("stage", "list").splitlines()[-1])
        self.assertIn("OK", run(self.ana, sys.executable, "scripts/validate.py"))

    def test_what_would_break_it_is_refused_and_changes_nothing(self):
        before = self.text(self.ana, "brain.json")
        self.assertIn("1 deal is in Lead", self.settings("stage", "remove", "Lead", code=1))
        self.assertIn("the only stage", self.settings("stage", "remove", "Won", "--to", "Lost", code=1))
        self.assertIn("nxt_step", self.settings("stage", "add", "Letter", "--needs", "nxt_step", code=1))
        self.settings("stage", "rename", "Lead", "quote", code=1)
        self.settings("stage", "rename", "Nothing", "Something", code=1)
        self.assertIn("carries", self.settings("person", "left", "ana", code=1))
        self.settings("person", "add", "Eve", "--email", "ben@example.com", code=1)
        self.assertEqual(self.text(self.ana, "brain.json"), before)

    def test_a_stage_with_deals_goes_and_everybody_can_still_save(self):
        # Ben puts a deal in a stage that Ana is taking away. Whoever saves last leaves it in a stage that exists.
        self.settings("stage", "add", "Letter", "--after", "Lead")
        self.save(self.ana)
        self.save(self.ben)
        self.crm("move", "D0001", "Letter")
        self.settings("stage", "remove", "Letter", "--to", "Quote")
        self.assertIn(",quote,", self.text(self.ana, "crm/deals.csv").splitlines()[1])
        self.save(self.ana)
        self.add(self.ben, "crm/deals.csv", "D0002,C0002,One unit,letter,,ben,us,Call,2027-01-25,,,2027-01-20")
        self.assertIn("not a stage any more", self.save(self.ben))
        self.assertIn("D0002,C0002,One unit,quote,", self.text(self.ben, "crm/deals.csv"))
        self.assertNotIn("letter", self.stages(self.ben))

    def test_somebody_leaves_and_somebody_takes_what_they_carried(self):
        self.settings("person", "add", "Cleo Marsh", "--role", "Sales")
        self.settings("person", "left", "Ana", "--to", "Cleo Marsh")
        people = {p["id"]: p for p in json.loads(self.text(self.ana, "brain.json"))["people"]}
        self.assertEqual(people["ana"]["left"], "2027-01-20")
        self.assertIn(",cleo,", self.text(self.ana, "crm/deals.csv"))
        self.assertIn("Price is fine,ana", self.text(self.ana, "crm/interactions.csv"), "what they did keeps their name")
        self.assertNotIn(",ana,", self.text(self.ana, "crm/follow-ups.csv"))
        self.assertIn("OK", run(self.ana, sys.executable, "scripts/validate.py"))

    def test_the_logo_is_a_picture_of_the_repository(self):
        c = json.loads(self.text(self.ana, "brain.json"))
        for logo, right in (("https://example.com/logo.svg", False), ("brand/logo.svg", False), ("../logo.svg", False), ("brand/logo.png", False)):
            with open(os.path.join(self.ana, "brain.json"), "w", encoding="utf-8") as f:
                json.dump({**c, "logo": logo}, f)
            self.assertIn("logo", run(self.ana, sys.executable, "scripts/validate.py", code=0 if right else 1))
        self.add(self.ana, "brand/logo.svg", '<svg xmlns="http://www.w3.org/2000/svg"/>')
        with open(os.path.join(self.ana, "brain.json"), "w", encoding="utf-8") as f:
            json.dump({**c, "logo": "brand/logo.svg"}, f)
        self.assertIn("OK", run(self.ana, sys.executable, "scripts/validate.py"))

    def test_a_broken_brain_json_gives_a_list_and_never_a_traceback(self):
        good = json.loads(self.text(self.ana, "brain.json"))
        broken = ["", "{bad", "[]", b'{"company": "\xff"}', *(json.dumps({**good, k: v}) for k in ("people", "stages", "channels", "fields", "retired", "sidebar", "logo", "today", "timezone", "tables")
                                                             for v in ("x", 5, ["x"], [{}], [{"id": 5}], {"stages": 5, "deals": 5, "hidden": 5}))]
        broken += [json.dumps({**good, "people": [{"id": "ana", "name": "Ana", "email": 5}]}), json.dumps({**good, "stages": [{"id": "lead", "name": "Lead", "needs": 5}]})]
        for text in broken:
            with open(os.path.join(self.ana, "brain.json"), "wb") as f:
                f.write(text if isinstance(text, bytes) else text.encode())
            said = run(self.ana, sys.executable, "scripts/validate.py", code=1)
            self.assertIn("- brain.json", said, text)
            self.assertNotIn("Traceback", said, text)
        self.assertIn("NOT SAVED", self.save(self.ana, code=1))

    def test_what_crm_writes_passes_the_check(self):
        for args in (("log", "--company", "C0001", "--channel", "fax", "--by", "ana", "--direction", "in", "Hi"),
                     ("log", "--company", "C0001", "--channel", "call", "--by", "nobody", "--direction", "in", "Hi"),
                     ("log", "--company", "C0001", "--channel", "call", "--by", "ana", "--date", "tomorrow", "--direction", "in", "Hi"),
                     ("move", "D0001", "lead", "--date", "31/12/2027"), ("move", "D0001", "lead", "--value", "a lot")):
            before = self.text(self.ana, "crm/deals.csv") + self.text(self.ana, "crm/interactions.csv")
            self.assertNotIn("Traceback", self.crm(*args, code=1))
            self.assertEqual(self.text(self.ana, "crm/deals.csv") + self.text(self.ana, "crm/interactions.csv"), before)
        self.crm("funnel")

    @unittest.skipUnless(json.load(open(os.path.join(ROOT, "brain.json"), encoding="utf-8")).get("example"), "only from the example")
    def test_a_new_brain_starts_with_the_stages_and_the_time_zone_that_were_asked_for(self):
        for which, first, zone, also in (("software", "contacted", "", ()), ("services", "enquiry", "Europe/London", ("expansion",)), ("marketplace", "contacted", "UTC", ("expansion", "partners"))):
            new = os.path.join(self.tmp, which)
            shutil.copytree(ROOT, new, ignore=shutil.ignore_patterns(".git", "__pycache__", "dist", "node_modules", "web"))
            start = [sys.executable, "scripts/start.py", "--company", "Acme", "--what", "We make things", "--person", "ana:Ana Ruiz:ana@example.com:Sales"]
            if zone == "UTC":  # what is wrong is said before anything is deleted
                for bad in (["--person", "ana:Bea:b@example.com:Sales"], ["--person", "b b:Bea:b@example.com:Sales"], ["--person", ":Bea:b@example.com:Sales"], ["--company", " "],
                            ["--person", "bea:Bea:bea(at)example.com:Sales"], ["--person", "bea:Bea::Sales"], ["--person", "bea:Bea: :"]):
                    self.assertIn("Nothing was touched", run(new, *start, *bad, code=1))
                self.assertIn("Nowhere", run(new, *start, "--timezone", "Nowhere", code=None))
                self.assertTrue(json.loads(self.text(new, "brain.json")).get("example"))
            run(new, *start, *(["--timezone", zone] if zone else []), *([] if which == "software" else ["--stages", which]), *(x for one in also for x in ("--also", one)))
            self.assertIn("Settings, People", run(new, *start, code=1))  # the second time it changes nothing, and says where a wrong email is corrected
            c = json.loads(self.text(new, "brain.json"))
            self.assertEqual((c["pipelines"][0]["stages"][0]["id"], c.get("timezone", ""), "stages" in c), (first, zone, False))
            self.assertEqual([p["id"] for p in c["pipelines"]][-len(also):] if also else [], list(also))
            self.assertTrue(self.text(new, "crm/deals.csv").splitlines()[0].endswith(",pipeline"))
            self.assertIn("OK", run(new, sys.executable, "scripts/validate.py"))
            self.assertIn("Closed won" if which == "software" else "", run(new, sys.executable, "scripts/crm.py", "funnel"))

    # ---- Several pipelines ----
    def pipes(self, who=None):
        return [p["id"] for p in json.loads(self.text(who or self.ana, "brain.json")).get("pipelines", [])]

    def deals(self, who=None):
        return self.text(who or self.ana, "crm/deals.csv").splitlines()

    def test_a_brain_with_only_its_stages_is_moved_over_and_nothing_else_changes(self):
        deals, funnel = self.deals(), self.crm("funnel")
        old = json.loads(self.text(self.ana, "brain.json"))
        self.assertEqual(self.pipes(), [])
        self.settings("pipeline", "upgrade")
        new = json.loads(self.text(self.ana, "brain.json"))
        self.assertNotIn("stages", new)
        self.assertEqual(new["pipelines"][0]["stages"], old["stages"], "the same stages, with their ids")
        self.assertEqual({k: v for k, v in new.items() if k != "pipelines"}, {k: v for k, v in old.items() if k != "stages"})
        self.assertEqual((self.deals(), self.crm("funnel")), (deals, funnel))
        self.assertIn("OK", run(self.ana, sys.executable, "scripts/validate.py"))
        again = self.text(self.ana, "brain.json")
        self.settings("pipeline", "upgrade", code=None)
        self.assertEqual(self.text(self.ana, "brain.json"), again, "twice is the same as once")

    def test_pipelines_are_added_renamed_moved_and_removed_with_their_deals(self):
        self.settings("pipeline", "add", "--from", "partners")
        self.assertEqual(self.pipes(), ["sales", "partners"])
        self.settings("pipeline", "rename", "Sales", "New business")
        self.settings("pipeline", "add", "--from", "expansion")
        self.settings("pipeline", "move", "Partners", "--first")
        self.assertEqual(self.pipes(), ["partners", "sales", "expansion"])
        self.settings("pipeline", "move", "Partners", "--after", "New business")
        self.assertEqual(self.pipes(), ["sales", "partners", "expansion"])
        self.assertIn("two of them are called partners", self.settings("pipeline", "add", "partners", code=1))
        self.assertIn('--pipeline "Partners"', self.crm("move", "D0001", "Intro call", "--next", "Ring them", "--date", "2027-01-25", code=1), "it never crosses by itself")
        self.crm("move", "D0001", "Intro call", "--pipeline", "Partners", "--next", "Ring them", "--date", "2027-01-25")
        self.assertTrue(self.deals()[0].endswith(",pipeline"), "the column is new and it is the last")
        self.assertTrue(self.deals()[1].endswith(",partners"))
        self.assertIn("OK", run(self.ana, sys.executable, "scripts/validate.py"))
        before = self.text(self.ana, "brain.json")
        self.assertIn("1 deal", self.settings("pipeline", "remove", "Partners", code=1))
        self.assertEqual(self.text(self.ana, "brain.json"), before)
        self.settings("pipeline", "remove", "Partners", "--to", "New business")
        self.assertEqual(self.pipes(), ["sales", "expansion"])
        self.assertIn(",lead,", self.deals()[1])
        self.assertIn("OK", run(self.ana, sys.executable, "scripts/validate.py"))

    def test_whoever_saves_last_follows_a_pipeline_that_somebody_took_away(self):
        self.settings("pipeline", "add", "--from", "partners")
        self.save(self.ana)
        self.save(self.ben)
        self.settings("pipeline", "remove", "Partners", "--to", "Sales")
        self.save(self.ana)
        run(self.ben, sys.executable, "scripts/crm.py", "deal", "Kestrel", "They bring us kitchens", "--by", "ben", "--stage", "Intro call", "--next", "Ring", "--on", "2027-01-25")
        self.assertIn("not a stage any more", self.save(self.ben))
        row = self.deals(self.ben)[-1]
        self.assertTrue(",lead," in row and not row.endswith(",partners"), row)
        self.assertIn("OK", run(self.ben, sys.executable, "scripts/validate.py"))

    def test_a_stage_says_what_they_did_and_a_name_in_two_pipelines_is_a_question(self):
        self.settings("pipeline", "add", "--from", "software")
        self.settings("pipeline", "add", "--from", "expansion")
        said = self.crm("move", "D0001", "Demo", "--pipeline", "New business", code=1)
        self.assertTrue("needs: decision maker" in said and "They gave us a day, and somebody who decides comes" in said, said)
        asked = self.crm("move", "D0001", "Proposal", "--value", "900", "--decides", "Marta", "--next", "Ring", "--date", "2027-01-25", code=1)
        self.assertTrue("New business" in asked and "Expansion" in asked, asked)
        self.crm("move", "D0001", "Proposal", "--pipeline", "Expansion", "--value", "900", "--decides", "Marta", "--next", "Ring", "--date", "2027-01-25")
        self.assertIn(",expansion_proposal,", self.deals()[1])
        funnel = self.crm("funnel")
        self.assertTrue(all(name in funnel for name in ("Sales", "New business", "Expansion")), funnel)
        self.settings("stage", "add", "Legal", "--pipeline", "Expansion", "--after", "Proposal", "--proof", "They told us who reads it")
        self.assertIn("They told us who reads it", self.settings("stage", "list"))
        self.assertIn("--pipeline", self.settings("stage", "then", "Proposal", "Ask if they saw it", code=1))
        self.settings("stage", "then", "Proposal", "Ask if they saw it", "--days", "2", "--pipeline", "Expansion")
        then = {s["id"]: s.get("then", {}).get("what") for p in json.loads(self.text(self.ana, "brain.json"))["pipelines"] for s in p["stages"] if s["name"] == "Proposal"}
        self.assertEqual({"proposal": "Ask if they have read the proposal and what is missing", "expansion_proposal": "Ask if they saw it"}, then)

    def test_a_partner_who_is_won_is_not_a_customer_and_a_won_deal_stays_where_it_was_won(self):
        self.settings("pipeline", "add", "--from", "partners")
        self.crm("move", "D0001", "Active", "--pipeline", "Partners")
        self.assertIn("was won in Partners, and that stays", self.crm("move", "D0001", "Lead", "--pipeline", "Sales", code=1))
        self.assertIn("a win in Sales is another thing", self.settings("pipeline", "remove", "Partners", "--to", "Sales", code=1))
        self.assertEqual("[]\n", run(self.ana, sys.executable, "-c", "import sys; sys.path.insert(0, 'scripts'); import common; print([d for d in common.records(common.DEALS) if d['stage'] in common.bought()])"))

    def test_what_is_wrong_with_the_pipelines_is_said_before_anybody_saves(self):
        self.settings("pipeline", "add", "--from", "partners")
        good = json.loads(self.text(self.ana, "brain.json"))
        same_stage = json.loads(json.dumps(good))
        same_stage["pipelines"][1]["stages"][0]["id"] = "lead"
        path = os.path.join(self.ana, "brain.json")
        for bad in ({**good, "pipelines": "sales"}, {**good, "pipelines": [good["pipelines"][0], {"id": "x", "name": "X", "stages": []}]}, same_stage,
                    {**good, "pipelines": [good["pipelines"][0], {**good["pipelines"][1], "name": "Sales"}]}, {**good, "stages": good["pipelines"][0]["stages"]}):
            with open(path, "w", encoding="utf-8") as f:
                json.dump(bad, f)
            said = run(self.ana, sys.executable, "scripts/validate.py", code=1)
            self.assertTrue("brain.json" in said and "Traceback" not in said, said)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(good, f)
        self.crm("move", "D0001", "Identified", "--pipeline", "Partners")
        with open(os.path.join(self.ana, "crm/deals.csv"), encoding="utf-8") as f:
            text = f.read()
        with open(os.path.join(self.ana, "crm/deals.csv"), "w", encoding="utf-8") as f:
            f.write(text.replace(",partners", ",sales"))
        self.assertIn("D0001", run(self.ana, sys.executable, "scripts/validate.py", code=1))


if __name__ == "__main__":
    unittest.main()
