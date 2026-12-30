"""Who we sell to, what we know of them and where it comes from. Run with: python3 -m unittest discover -s tests"""
import csv
import io
import json
import os
import sys
import tempfile
import unittest

from test_brain import ROOT, agrees, engine, run

import facts
import market

PY = sys.executable
GATE = {"id": "runs_out", "name": "It runs out", "about": "company", "kind": "must", "read": "nights >= 10", "ask": "How many nights?", "days": 365}
PROFILE = {
    "types": ["restaurant"],
    "criteria": [GATE, {"id": "decides", "name": "We speak to the one who decides", "about": "people", "kind": "must", "ask": "Who else has to like it?"},
                 {"id": "alone", "name": "Nobody behind", "about": "company", "kind": "out", "read": "size <= 1"}],
    "facts": [{"id": "nights", "name": "Nights without it", "of": "company", "for": ["A", "B"], "why": "The reason", "from": ["crm", "ask"], "days": 365},
              {"id": "email", "name": "Email", "of": "person", "for": ["A", "B"], "why": "To write", "column": "people.email", "stop": True, "from": ["website", "pattern", "hunter"], "days": 365}],
    "divisions": [{"id": "what", "name": "What they are", "main": True}],
    "segments": [{"id": "small", "name": "Small", "by": "what", "rule": "size <= 3"}, {"id": "big", "name": "Big", "by": "what", "rule": "size >= 4"}],
}


class Market(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = os.path.join(self.tmp.name, "brain")
        engine(self.dir)
        run(self.dir, "git", "init", "-q")
        with open(os.path.join(self.dir, "playbooks/market.json"), encoding="utf-8") as f:
            self.d = {**json.load(f), **PROFILE}
        self.d["history"] = [{"version": 1, "date": "2027-01-10", "by": "ana", "changed": "First", "why": "Test", "moved": "", "criteria": market.rules_of(self.d)}]
        self.profile()

    def tearDown(self):
        self.tmp.cleanup()

    def put(self, path, text):
        with open(os.path.join(self.dir, path), "w", encoding="utf-8") as f:
            f.write(text)

    def text(self, path):
        try:
            with open(os.path.join(self.dir, path), encoding="utf-8") as f:
                return f.read()
        except FileNotFoundError:
            return ""

    def rows(self, path):
        return list(csv.DictReader(io.StringIO(self.text(path))))

    def profile(self, **changes):
        self.put("playbooks/market.json", json.dumps({**self.d, **changes}))

    def do(self, script, *a, code=0, **k):
        return run(self.dir, PY, "scripts/%s.py" % script, *a, code=code, **k)

    def fact(self, who, field, value, sure="told", source="I0001", *more, **k):
        return self.do("facts", "add", who, field, value, "--sure", sure, "--source", source, "--by", "ana", *more, **k)

    def test_unknown_is_not_a_no(self):
        said = self.do("market", "fit", "C0001")
        self.assertIn("The evidence says B", said)
        self.assertIn("PENDING It runs out. Nobody has asked", said)
        self.fact("C0001", "nights", "12")
        self.fact("C0001", "decides", "yes")
        self.assertIn("The evidence says A and the table says A", self.do("market", "fit", "C0001"))
        self.fact("C0002", "nights", "2")
        self.assertIn("The evidence says C", self.do("market", "fit", "C0002"))

    def test_speaking_to_the_wrong_person_does_not_rule_a_company_out(self):
        self.fact("C0001", "nights", "12")
        self.fact("C0001", "decides", "no")
        self.assertIn("The evidence says B", self.do("market", "fit", "C0001"))

    def test_what_is_deduced_does_not_open_a_gate(self):
        self.fact("C0001", "nights", "12")
        self.fact("C0001", "decides", "yes", "inferred", "They sound like the owner")
        self.assertIn("Only deduced", self.do("market", "fit", "C0001"))

    def test_two_sources_disagree_until_a_person_says(self):
        self.fact("C0001", "nights", "12")
        said = self.fact("C0001", "nights", "3", "reported", "A neighbour")
        self.assertIn("IT DOES NOT AGREE", said)
        self.assertIn("I0001 says 12 and A neighbour says 3 (K0001)", self.do("crm", "check"))
        self.assertIn("Two sources disagree", self.do("market", "fit", "C0001"))
        self.do("facts", "settle", "K0001", "--by", "agent", "--why", "x", code=1)
        self.do("facts", "settle", "K0001", "--by", "ana", "--why", "She counted again")
        self.assertNotIn("K0001", self.do("facts", "conflicts"))
        self.assertEqual(3, len(self.rows("crm/facts.csv")))  # nothing is deleted

    def test_a_weaker_source_does_not_take_the_place(self):
        self.put("crm/people.csv", self.text("crm/people.csv").replace("P0001,Marta Lind,,C0001,Owner,,", "P0001,Marta Lind,,C0001,Owner,marta@nw.example,"))
        self.assertIn("A guess does not replace it", self.fact("P0001", "email", "m.lind@nw.example", "pattern", "like others"))
        self.assertIn("marta@nw.example", self.text("crm/people.csv"))
        self.assertIn("- Email: marta@nw.example", self.do("facts", "show", "P0001"))

    def test_old_facts_stop_counting(self):
        self.fact("C0001", "nights", "12", "told", "I0001", "--date", "2025-01-02")
        self.assertIn("Too old", self.do("market", "fit", "C0001"))
        self.assertIn("C0001 Northwind", self.do("facts", "stale"))

    def test_an_email_by_pattern_waits_for_a_person(self):
        self.put("crm/people.csv", self.text("crm/people.csv").replace("P0001,Marta Lind,,C0001,Owner,,", "P0001,Marta Lind,,C0001,Owner,m.lind@nw.invalid,") + "P0004,Ivo Noor,,C0001,Cook,,,,\n")
        ask = "import sys; sys.path.insert(0, 'scripts'); import facts; facts.receives = lambda d, ask=None: None; sys.argv = ['facts.py', *sys.argv[1:]]; facts.main()"
        said = run(self.dir, PY, "-c", ask, "email", "P0004", "--write")  # nobody asks the DNS from here
        self.assertIn("i.noor@nw.invalid, like m.lind@nw.invalid", said)
        self.assertNotIn("i.noor", self.text("crm/people.csv"))
        world = lambda: json.loads(run(self.dir, PY, "-c", "import sys, json; sys.path.insert(0, 'scripts'); import market; print(json.dumps(market.World().before_writing('C0001', 'P0004', 'i.noor@nw.invalid')))"))
        self.assertEqual("block", world()[0][0])
        self.do("facts", "accept", "K0001", "--by", "agent", code=1)
        self.do("facts", "accept", "K0001", "--by", "ana")
        self.assertEqual("warn", world()[0][0])
        self.put("crm/people.csv", self.text("crm/people.csv") + "P0005,Eva Sol,,C0002,Cook,,,,\n")
        self.assertIn("no evidence for a guess", run(self.dir, PY, "-c", ask, "email", "P0005", code=1))

    def test_a_list_twice_and_a_company_with_three_names(self):
        self.put("crm/companies.csv", self.text("crm/companies.csv").replace("C0002,Kestrel Grill,Kestrel,", "C0002,Kestrel Grill,Kestrel;The Kestrel,"))
        self.put("crm/do-not-contact.csv", "address,date,reason,source,until\nno@never.example,2027-01-02,Asked,mail,\n")
        self.put("l.csv", "name,country,nights,person,email\nKESTREL S.L.,Spain,14,,\nThe Kestrel,Spain,,,\nAlder,Spain,11,Lee Alder,lee@alder.example\nNever,Spain,,No Body,no@never.example\nKestrel,France,,,\n,Spain,,,\n")
        args = ("facts", "import", "l.csv", "--source", "A fair, 2027-01-19", "--sure", "published", "--by", "ana")
        self.assertIn("Nothing was written", self.do(*args))
        self.assertEqual(2, len(self.rows("crm/companies.csv")))
        said = self.do(*args, "--write")
        for text in ("KESTREL S.L.: C0002, by the same name. nights 14", "Alder: new", "Never: never", "Kestrel: LOOK", "1 with no name"):
            self.assertIn(text, said)
        self.assertEqual(3, len(self.rows("crm/companies.csv")))
        before = self.text("crm/facts.csv")
        self.assertIn("3 already here", self.do(*args, "--write"))
        self.assertEqual(before, self.text("crm/facts.csv"))

    def test_a_long_list_goes_on_where_it_stopped(self):
        self.put("l.csv", "name\n" + "".join("House %s\n" % c for c in ("North", "South", "East", "West", "Oak")))
        args = ("facts", "import", "l.csv", "--source", "A list", "--sure", "published", "--by", "ana", "--n", "2", "--write")
        self.assertIn("3 left for the next time", self.do(*args))
        self.do(*args)
        self.do(*args)
        self.assertEqual(7, len(self.rows("crm/companies.csv")))

    def test_who_asks_to_be_forgotten_does_not_come_back(self):
        self.put("crm/people.csv", self.text("crm/people.csv").replace("P0002,Tomás Peña,Tom Pena,C0002,Buyer,,", "P0002,Tomás Peña,Tom Pena,C0002,Buyer,tom@kestrel.example,"))
        self.put("crm/interactions.csv", self.text("crm/interactions.csv") + "I0003,2027-01-13,C0002,P0002,call,in,Tomás Peña says that Tomás is away,ben\n")
        self.assertIn("Nothing was touched", self.do("forget", "P0002"))
        self.assertIn("Tomás", self.text("crm/people.csv"))
        self.do("forget", "P0002", "--write", code=1)
        said = self.do("forget", "P0002", "--by", "ana", "--write")
        self.assertIn("history of git", said)
        for path in ("crm/people.csv", "crm/interactions.csv", "crm/facts.csv"):
            self.assertNotIn("Tom", self.text(path), path)
        self.assertIn("tom@kestrel.example", self.text("crm/do-not-contact.csv"))
        self.assertEqual("P0002", self.rows("crm/interactions.csv")[1]["person_id"])
        self.put("l.csv", "name,person,email\nKestrel Grill,TOMAS PEÑA,\n")
        self.assertIn("never", self.do("facts", "import", "l.csv", "--source", "x", "--sure", "published", "--by", "ana", "--write"))
        self.assertNotIn("TOMAS", self.text("crm/people.csv"))
        self.put("crm/people.csv", self.text("crm/people.csv") + "P0009,Tomás Peña,,C0002,Buyer,,,,\n")
        self.assertIn("P0009 asked to be forgotten", self.do("validate", code=1))

    def test_a_change_of_the_profile_leaves_a_version(self):
        self.fact("C0001", "nights", "12")
        self.fact("C0001", "decides", "yes")
        said = self.do("market", "criterion", "runs_out", "read=nights >= 20", "--by", "ana", "--why", "Ten was not enough")
        self.assertIn("C0001 Northwind: A to C", said)
        self.assertIn("Nothing was written", said)
        self.do("market", "criterion", "runs_out", "read=nights >= 20", "--by", "ana", "--why", "Ten was not enough", "--write")
        last = json.loads(self.text("playbooks/market.json"))["history"][-1]
        self.assertEqual((2, "C0001 to C", "Ten was not enough"), (last["version"], last["moved"], last["why"]))
        self.assertIn("1 changed in the table", self.do("market", "fit", "--write"))
        self.do("market", "criterion", "runs_out", "read=nights >> 20", "--by", "ana", "--why", "x", "--write", code=1)
        self.d = json.loads(self.text("playbooks/market.json"))
        self.d["criteria"][0]["kind"] = "adds"
        self.profile()
        self.assertIn("no version says why", self.do("validate", code=1))
        self.do("market", "version", "--by", "ana", "--why", "By hand")
        self.do("validate")

    def test_segments_by_hand(self):
        self.assertIn("In no segment", self.do("market", "segment", "remove", "big"))
        self.do("market", "segment", "add", "Bars", "--rule", "size >= 5")
        self.do("market", "segment", "tag", "C0002", "small")
        self.assertIn("by hand", self.do("market", "segments", "small"))
        self.assertIn("Nobody yet", self.do("market", "segments", "bars"))
        self.do("market", "segment", "merge", "bars", "small", "All")
        self.assertEqual("bars", self.rows("crm/companies.csv")[1]["segments"])
        self.assertIn('"size known"', self.text("playbooks/market.json"))
        self.do("market", "segment", "split", "bars", "Tiny", "--rule", "size <= 2")
        rules = {s["id"]: s["rule"] for s in json.loads(self.text("playbooks/market.json"))["segments"]}
        self.assertEqual({"bars": "size known; size >= 3", "tiny": "size known; size <= 2"}, rules)
        self.do("market", "segment", "add", "Bad", "--rule", "colour = red", code=1)

    def test_an_empty_brain_says_what_to_do(self):
        self.put("playbooks/market.json", self.text(os.path.join(ROOT, "blank/playbooks/market.json")))
        for path in ("companies", "people", "deals", "interactions"):
            self.put("crm/%s.csv" % path, self.text("crm/%s.csv" % path).split("\n")[0] + "\n")
        self.put("crm/follow-ups.csv", self.text("crm/follow-ups.csv").split("\n")[0] + "\n")
        self.do("validate")
        for a in ([], ["learn"], ["next"], ["people"], ["signals"], ["where"], ["segments"]):
            self.assertNotIn("Traceback", self.do("market", *a))
        self.assertIn("Nobody has bought yet", self.do("market", "alike", code=1))
        self.assertIn("no profile yet", self.do("market", "fit", code=1))
        self.assertIn("Nothing that matters is missing", self.do("facts", "plan"))
        self.assertIn("Everything adds up", self.do("crm", "check"))
        os.remove(os.path.join(self.dir, "playbooks/market.json"))  # a brain of before
        self.do("validate")
        self.do("crm", "check")

    def test_paid_ones_need_a_key_a_budget_and_a_person(self):
        self.assertIn("has not switched it on", self.do("tools/providers", "hunter", "P0001", code=1))
        self.profile(providers=[{"id": "hunter", "month": 1}])  # where it was before, and it does not count
        self.assertIn("has not switched it on", self.do("tools/providers", "hunter", "P0001", code=1))
        self.assertIn("every paid provider is off", self.do("tools/providers", "budget").lower())
        self.put("playbooks/limits.json", json.dumps({"providers": [{"id": "hunter", "month": 1}, {"id": "apollo", "month": 0}]}))
        self.do("validate")
        run(self.dir, "git", "config", "user.email", "ana@example.com")
        said = self.do("tools/providers", "hunter", "P0001", code=1)
        self.assertIn("NOTHING WAS SPENT", said)
        self.assertIn("NOBODY HAS SAID YES", self.do("tools/providers", "budget"))
        agrees(self.dir, said)
        self.assertIn("needs its key in HUNTER_API_KEY", self.do("tools/providers", "hunter", "P0001", code=1))
        code = ("import sys, os, json; os.environ['HUNTER_API_KEY'] = 'k'; sys.path[:0] = ['scripts', 'scripts/tools']; import facts, providers\n"
                "facts.definitions\nseen = []\ndef get(url, headers=None, body=None):\n    seen.append(url); return {'data': {'email': 'marta@nw.example', 'score': 91, 'verification': {'status': 'valid'}}}\n"
                "print(providers.find('hunter', sys.argv[1], get)); print(seen)")
        self.assertIn("needs the website", run(self.dir, PY, "-c", code, "P0001", code=1))
        self.assertNotIn("NOBODY", self.do("tools/providers", "budget"))
        self.d["facts"].append({"id": "website", "name": "Website", "of": "company", "for": ["A"], "why": "The menu", "from": ["search"]})
        self.profile()
        self.fact("C0001", "website", "https://nw.example", "published", "search")
        said = run(self.dir, PY, "-c", code, "P0001")
        self.assertIn("domain=nw.example&first_name=marta&last_name=lind", said)
        self.assertIn("1 credit, valid", self.text("crm/facts.csv"))
        self.fact("C0002", "website", "https://k.example", "published", "search")
        self.assertIn("used its 1 credits", run(self.dir, PY, "-c", code, "P0003", code=1))
        self.assertIn("1 of 1 credits", self.do("tools/providers", "budget"))

    def test_limits_that_nobody_can_read_switch_nothing_on(self):
        for bad in ("{", "[]", "{}", '{"providers": {}}', '{"providers": [{"id": "hunter", "month": "9"}]}', '{"providers": [{"id": "hunter", "month": true}]}', '{"providers": [{"id": "hunter", "month": -1}]}',
                    '{"providers": [{"month": 3}]}', '{"providers": ["hunter"]}'):
            self.put("playbooks/limits.json", bad)
            self.assertIn("playbooks/limits.json", self.do("validate", code=1), bad)
            self.assertIn("has not switched it on", self.do("tools/providers", "hunter", "P0001", code=1), bad)
        self.put("playbooks/limits.json", '{"providers": [{"id": "hunter", "month": 1}, {"id": "hunter", "month": 9}]}')
        self.assertIn("hunter is there twice", self.do("validate", code=1))
        os.remove(os.path.join(self.dir, "playbooks/limits.json"))  # a brain of before
        self.do("validate")
        self.assertIn("has not switched it on", self.do("tools/providers", "hunter", "P0001", code=1))

    def test_no_internet(self):
        r = run(self.dir, "env", "https_proxy=http://127.0.0.1:9", "HTTPS_PROXY=http://127.0.0.1:9", PY, "scripts/tools/providers.py", "register", "lei", "Northwind", code=1)
        self.assertIn("did not answer", r)
        self.assertNotIn("Traceback", r)

    def test_how_many_there_are_from_two_lists(self):
        names = ["Alpha", "Bravo", "Cedar", "Delta", "Ember", "Flint", "Grove", "Haven", "Indigo", "Jasper", "Kelp", "Lumen"]
        self.put("a.csv", "name\n" + "\n".join(names[:10]) + "\n")
        self.put("b.csv", "company\n" + "\n".join(names[2:]) + "\n")
        said = self.do("market", "count", "a.csv", "b.csv")
        self.assertIn("8 in both. Seen so far: 12 different.", said)
        self.assertIn("There are about 12", said)
        self.put("b.csv", "company\nAlpha\nZeta\n")
        self.assertIn("TOO LITTLE IN COMMON", self.do("market", "count", "a.csv", "b.csv"))
        self.assertEqual((100 * 80) // 41, market.estimate(99, 79, 40)[0] + 1)

    def test_what_is_wrong_with_the_file(self):
        for change, text in (({"types": "restaurant"}, "types has to be a list"), ({"criteria": [{**GATE, "read": "nights > 3"}]}, "is not a condition"),
                             ({"criteria": [{**GATE, "read": "colour = red"}]}, "which is not a column, a fact or a condition"), ({"criteria": [{**GATE, "kind": "maybe"}]}, "has the kind"),
                             ({"facts": [{"id": "x", "name": "X", "of": "company"}]}, "does not say what it is for"),
                             ({"segments": [{"id": "s", "name": "S", "by": "what", "rule": "", "market": {"n": 40}}]}, "without saying how they were counted")):
            self.profile(**change)
            self.assertIn(text, self.do("validate", code=1))
        self.put("playbooks/market.json", "{")
        self.assertIn("cannot be read", self.do("validate", code=1))

    def test_ten_thousand_companies(self):
        n = 10000
        self.put("crm/companies.csv", self.text("crm/companies.csv").split("\n")[0] + "\n" + "".join("C%04d,House %d,,restaurant,Spain,Vigo,%d,B,A list,\n" % (i, i, i % 9) for i in range(1, n + 1)))
        self.put("crm/people.csv", self.text("crm/people.csv").split("\n")[0] + "\n" + "".join("P%04d,Ann Bell%d,,C%04d,Owner,a%d@h%d.example,,,\n" % (i, i, i, i, i) for i in range(1, n + 1)))
        self.put("crm/facts.csv", facts.COLUMNS + "\n" + "".join("K%04d,2027-01-1%d,C%04d,,nights,%d,told,I0001,,ana,\n" % (i, i % 9, i, i % 20) for i in range(1, n + 1)))
        for a in (("market",), ("market", "next"), ("market", "alike"), ("facts", "plan"), ("crm", "check")):
            start = os.times().children_user  # its own work, so that a busy machine does not fail it
            self.do(*a, code=None)
            self.assertLess(os.times().children_user - start, 12, a)

    def test_who_was_forgotten_is_nobody_we_know(self):
        before = self.do("market", "fit", "C0001")
        self.do("forget", "P0001", "--by", "ana", "--write")
        after = self.do("market", "fit", "C0001")
        self.assertNotEqual(before.split("People: ")[1][:7], after.split("People: ")[1][:7])

    def test_a_place_says_which_segment_it_is_for(self):
        add = lambda segment, code=0: self.do("sources", "add", "--by", "ana", "--name", "Guild", "--looked-for", "bars", "--verdict", "not-tried", "--segment", segment, code=code)
        self.assertIn("nobody is not a segment. They are: big, small", add("nobody", 1))
        add("small")
        self.assertEqual("small", self.rows("crm/sources.csv")[-1]["segment"])
        self.assertIn("Guild", self.do("market", "where", "small"))
        self.assertNotIn("Guild", self.do("market", "where", "big"))


class Small(unittest.TestCase):
    def test_same(self):
        for a, b, near, yes in (("14 people, one long grill", "14", 0, True), ("23", "17", 0, False), ("9", "10", 10, True), ("6 to 9", "8 people", 0, True), ("yes", "YES", 0, True), ("4,200", "4200", 0, True)):
            self.assertEqual(yes, facts.same(a, b, near), (a, b))

    def test_rules(self):
        self.assertEqual([("size", ">=", ["4"]), ("region", "has", ["Arousa", "Vigo"]), ("signal", "known", [])], market.conditions("size >= 4; region has Arousa | Vigo; signal known"))
        self.assertIsNone(market.holds(">=", ["4"], ["a few"]))
        self.assertTrue(market.holds("has", ["Vigo"], ["Galicia (Vigo)"]))
        self.assertFalse(market.holds("has", ["Vig"], ["Galicia (Vigo)"]))
        self.assertEqual("size <= 3", market.opposite("size >= 4"))
        self.assertEqual("type = bar|inn", market.joined("type = bar", "type = inn"))
        self.assertEqual("type = bar", market.joined("type = bar; country != Spain", "type = bar; country = Spain"))


if __name__ == "__main__":
    unittest.main()
