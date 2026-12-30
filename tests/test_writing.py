"""The rules for messages. Run with: python3 -m unittest discover -s tests"""
import json
import os
import re
import shutil
import sys
import tempfile
import unittest

from test_brain import ROOT, engine, run

sys.path.insert(0, os.path.join(ROOT, "scripts", "tools"))
import guard
from validate import QUEUE  # noqa: F401  the module has to load on its own

with open(os.path.join(ROOT, "tests", "messages.json"), encoding="utf-8") as f:
    SAMPLES = json.load(f)
# The rules as they come. A company changes its own, and then these samples say nothing about them.
SHIPPED = os.path.join(ROOT, "blank", "playbooks", "guard.json")


@unittest.skipUnless(os.path.exists(SHIPPED), "a company that has started writes its own rules")
class Samples(unittest.TestCase):
    def setUp(self):
        with open(SHIPPED, encoding="utf-8") as f:
            self.rules = json.load(f)

    def test_good_messages_pass_and_bad_ones_are_caught(self):
        good, bad = [[x for x in SAMPLES if x["good"] is g] for g in (True, False)]
        self.assertGreaterEqual(min(len(good), len(bad)), 40)
        for x in good:
            self.assertEqual(guard.check(x["text"], x["channel"], x["about"], self.rules), [], x["id"])
        for x in bad:
            found = {p["id"] for p in guard.check(x["text"], x["channel"], x["about"], self.rules)}
            self.assertLessEqual(set(x["finds"]), found, x["id"])

    def test_every_rule_is_tried_by_an_example_or_by_a_bad_message(self):
        tried = {i for x in SAMPLES if not x["good"] for i in x["finds"]}
        self.assertEqual([r["id"] for r in self.rules if r["id"] not in tried and not r.get("bad")], ["too-long", "too-long-for-a-stranger"])

    def test_the_page_tells_every_rule_and_no_other(self):
        with open(os.path.join(ROOT, "blank", "playbooks", "messages.md"), encoding="utf-8") as f:
            told = set(re.findall(r"`([a-z]+(?:-[a-z]+)*)`", f.read()))
        self.assertEqual(told, {r["id"] for r in self.rules})

    def test_every_rule_says_why_and_what_to_do_instead(self):
        self.assertEqual(guard.wrong(self.rules), [])
        self.assertEqual([r["id"] for r in self.rules if not r.get("do")], [])


class Domain(unittest.TestCase):
    """The records of a domain, without asking anybody."""
    def look(self, records):
        from mail_domain import look
        return {what: good for good, what, _ in look("acme.example", ask=lambda name, kind: records.get((name, kind), []))}

    def test_a_domain_with_everything_and_one_with_nothing(self):
        good = {("acme.example", "MX"): ["10 mail.acme.example."], ("acme.example", "TXT"): ["v=spf1 include:_spf.example ~all"],
                ("google._domainkey.acme.example", "TXT"): ["v=DKIM1; k=rsa; p=MIIB"], ("_dmarc.acme.example", "TXT"): ["v=DMARC1; p=none; rua=mailto:a@acme.example"]}
        self.assertEqual(set(self.look(good).values()), {True})
        self.assertEqual(self.look({}), {"Receives email": False, "SPF": False, "DKIM": None, "DMARC": False})
        self.assertIs(self.look({**good, ("acme.example", "TXT"): ["v=spf1 +all"]})["SPF"], False)
        self.assertIs(self.look({**good, ("acme.example", "TXT"): ["v=spf1 -all", "v=spf1 ~all"]})["SPF"], False)
        self.assertIs(self.look({**good, ("google._domainkey.acme.example", "TXT"): ["v=DKIM1; p="]})["DKIM"], None)


class Writing(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = os.path.join(self.tmp.name, "brain")
        engine(self.dir)
        os.makedirs(os.path.join(self.dir, "tests"))
        shutil.copy(os.path.join(ROOT, "tests", "messages.json"), os.path.join(self.dir, "tests"))

    def tearDown(self):
        self.tmp.cleanup()

    def guard(self, *args, text="", code=0):
        return run(self.dir, sys.executable, "scripts/guard.py", *args, stdin=text, code=code)

    def crm(self, *args, stdin=""):
        return run(self.dir, sys.executable, "scripts/crm.py", *args, stdin=stdin)

    def rules(self):
        with open(os.path.join(self.dir, "playbooks/guard.json"), encoding="utf-8") as f:
            return {r["id"]: r for r in json.load(f)}

    def test_it_knows_who_the_message_is_for(self):
        self.assertIn("BLOCK wrong-name", self.guard("--person", "P0002", text="Hi Marta,\n\nThe export is ready.", code=1))
        self.assertIn("nothing to fix", self.guard("--person", "P0002", "--draft", "I0002", text="Hi Tom,\n\nThe export of Kestrel is ready.\n\nIf it is not for you, tell me and I will not write again."))
        self.assertIn("already-written", self.guard("--person", "P0002", text="Hi Tom,\n\nThe export of Kestrel is ready."))
        self.assertNotIn("already-written", self.guard("--person", "P0002", "--draft", "I0002", text="Hi Tom,\n\nThe export of Kestrel is ready."))
        self.assertIn("other-company", self.guard("--person", "P0002", text="Hi Tom,\n\nNorthwind has two units already."))
        self.assertIn("figure-without-source", self.guard("--person", "P0001", "--channel", "whatsapp", text="Hi Marta, you will save 40%."))
        self.assertIn("No person P0999", self.guard("--person", "P0999", text="Hi", code=1))

    def test_what_went_out_is_not_sent_again(self):
        text = "Hi Tom,\n\nThe export of Kestrel lost a column last week, and it is back in the file since Monday morning."
        self.crm("log", "--company", "C0002", "--person", "P0002", "--channel", "email", "--direction", "out", "--by", "ben", text)
        self.assertIn("BLOCK already-sent", self.guard("--person", "P0002", text=text, code=1))
        self.assertIn("same-to-a-colleague", self.guard("--person", "P0003", text=text.replace("Tom", "Marta")))

    def test_the_list_of_people_we_do_not_write_to_stops_it(self):
        with open(os.path.join(self.dir, "crm/do-not-contact.csv"), "w", encoding="utf-8") as f:
            f.write("address,date,reason,source\nkestrel.example,2027-01-02,Asked us to stop,I0002\n")
        path = os.path.join(self.dir, "crm/people.csv")
        with open(path, encoding="utf-8") as f:
            text = f.read().replace("P0002,Tomás Peña,Tom Pena,C0002,Buyer,,", "P0002,Tomás Peña,Tom Pena,C0002,Buyer,tom@kestrel.example,")
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        self.assertIn("BLOCK do-not-contact", self.guard("--person", "P0002", text="Hi Tom, the export is ready.", code=1))

    def test_a_correction_is_a_rule_for_everybody_with_the_words_of_the_person(self):
        out = self.guard("learn", "never say cheers to a customer", "--by", "ana", "--words", "cheers", "--stops", "--bad", "Cheers, Ana", "--good", "Thank you, Ana")
        self.assertIn("LEARNED cheers. It stops the message from now on, for everybody.", out)
        rule = self.rules()["cheers"]
        self.assertEqual((rule["said"], rule["by"], rule["date"]), ("never say cheers to a customer", "ana", "2027-01-20"))
        self.assertIn("BLOCK cheers", self.guard(text="Cheers, Ben", code=1))
        self.assertEqual(run(self.dir, sys.executable, "scripts/validate.py").strip(), "OK")

    def test_a_correction_that_says_the_opposite_says_what_it_replaces(self):
        out = self.guard("learn", "shorter, ninety words at most", "--by", "ben", "--at-most", "90", "--channel", "email")
        self.assertIn("It replaces too-long", out)
        old = self.rules()["too-long"]
        self.assertTrue(old["off"] and old["replaced_by"] == "words-at-most-90" or old["replaced_by"])
        out = self.guard("learn", "we can say world class, it is our prize", "--by", "ana", "--allow", "world class")
        self.assertIn("brochure-words", out)
        self.assertNotIn("brochure-words", self.guard(text="Hi Tom,\n\nThe world class prize is ours."))

    def test_a_rule_that_does_not_catch_its_own_example_is_not_learned(self):
        self.assertIn("NOT LEARNED", self.guard("learn", "no", "--by", "ana", "--words", "cheers", "--bad", "Bye, Ana", code=1))
        self.assertNotIn("cheers", self.rules())

    def test_a_rule_is_switched_off_and_on_by_somebody(self):
        self.guard("off", "em-dash", "we like them", "--by", "ana")
        self.assertEqual(self.rules()["em-dash"]["switched"], {"said": "we like them", "by": "ana", "date": "2027-01-20"})
        self.assertIn("nothing", self.guard(text="Hi Tom — hello."))
        self.guard("on", "em-dash", "--by", "ben")
        self.assertNotIn("off", self.rules()["em-dash"])

    def test_a_broken_list_of_rules_is_not_saved(self):
        path = os.path.join(self.dir, "playbooks/guard.json")
        for text, said in (("[{", "cannot be read"), ('[{"id": "a", "level": "stop", "why": "x", "pattern": "("}]', "cannot be read"), ('[{"id": "a", "level": "warn", "why": ""}]', "does not say why")):
            with open(path, "w", encoding="utf-8") as f:
                f.write(text)
            self.assertIn(said, run(self.dir, sys.executable, "scripts/validate.py", code=1))

    def test_a_draft_is_checked_with_what_we_know(self):
        draft = ("scripts/crm.py", "draft", "--company", "C0002", "--person", "P0002", "--channel", "email", "--by", "ben")
        self.assertIn("NOT NOTED", run(self.dir, sys.executable, *draft, stdin="Hi Marta, the export is ready.", code=1))
        self.assertIn("I0003 noted as a draft", run(self.dir, sys.executable, *draft, stdin="Hi Tom, the export is ready."))


if __name__ == "__main__":
    unittest.main()
