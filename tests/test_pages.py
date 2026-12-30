"""Pages, their boxes and the tables of your own, with two people at once. Run with: python3 -m unittest discover -s tests"""
import json
import sys
import unittest

from test_brain import Brain, run

from merge_json import Both, join


class Own(unittest.TestCase):
    setUp, sign, save, text, edit, add = (getattr(Brain, n) for n in ("setUp", "sign", "save", "text", "edit", "add"))

    def script(self, who, name, *args, code=0, stdin=""):
        return run(who, sys.executable, "scripts/%s.py" % name, *args, code=code, stdin=stdin).strip()

    def pull(self, who):
        run(who, "git", "pull", "-q", "origin", "main")

    def table(self):
        out = self.script(self.ana, "tables", "new", "Suppliers", "--about", "Who sells to us", "--column", "Name", "--column", "State:choice:Trying, Regular",
                          "--column", "Customer:company", "--column", "Next order:date", "--by-column", "State")
        self.assertIn("tables/suppliers.csv", out)
        self.save(self.ana)
        self.pull(self.ben)


class Json(unittest.TestCase):
    def test_what_is_joined_and_what_is_not(self):
        ids = lambda *x: [{"id": i} for i in x]
        for b, o, t, out in (
                ({"a": 1}, {"a": 2}, {"a": 1, "b": 1}, {"a": 2, "b": 1}),
                (ids("a", "b"), ids("a", "x", "b"), ids("a", "y", "b"), ids("a", "y", "x", "b")),
                (ids("a", "b"), ids("b", "a"), ids("a", "b", "c"), ids("b", "c", "a")),
                (ids("a", "b", "c"), ids("a", "c"), ids("a", "b", "c", "d"), ids("a", "c", "d")),
                (["a", "b"], ["a", "b", "c"], ["b"], ["b", "c"]),
                ({}, {"t": ids("a")}, {"t": ids("b")}, {"t": ids("b", "a")})):
            self.assertEqual(out, join(b, o, t))
        # one adds a stage to a pipeline while another adds a pipeline and renames the first
        two = lambda name, stages, *more: {"pipelines": [{"id": "sales", "name": name, "stages": stages}, *more]}
        self.assertEqual(two("New business", ids("a", "x", "b"), {"id": "partners", "stages": []}),
                         join(two("Sales", ids("a", "b")), two("Sales", ids("a", "x", "b")), two("New business", ids("a", "b"), {"id": "partners", "stages": []})))
        for b, o, t in ((1, 2, 3), ({"a": 1}, {}, {"a": 2}), ({}, {"a": 1}, {"a": 2}), ([{"id": "a", "n": 1}], [], [{"id": "a", "n": 2}])):
            with self.assertRaises(Both):
                join(b, o, t)


class Pages(Own):
    PAGE = "---\ntitle: %s\nupdated: 2027-01-20\nsource: test\nstatus: live\n---\n\n# %s\n\n%s\n"

    def test_a_page_moved_by_one_while_the_other_writes_in_it(self):
        self.add(self.ana, "notes/2027-01-20-one.md", self.PAGE % ("One", "One", "- [ ] Call Marta"))
        self.add(self.ana, "notes/2027-01-20-two.md", self.PAGE % ("Two", "Two", "See [One](2027-01-20-one.md)."))
        self.save(self.ana)
        self.pull(self.ben)
        self.script(self.ana, "pages", "rename", "notes/2027-01-20-one.md", "The plan")
        self.save(self.ana)
        self.edit(self.ben, "notes/2027-01-20-one.md", "Call Marta", "Call Marta before noon")
        self.save(self.ben)
        self.assertIn("Call Marta before noon", self.text(self.ben, "notes/2027-01-20-the-plan.md"))
        self.assertIn("[The plan](2027-01-20-the-plan.md)", self.text(self.ben, "notes/2027-01-20-two.md"))

    def test_a_box_a_follow_up_and_the_tick(self):
        self.add(self.ana, "notes/2027-01-20-one.md", self.PAGE % ("One", "One", "- [ ] Call Marta\n- [ ] Call Tomás"))
        fid = self.script(self.ana, "pages", "follow", "notes/2027-01-20-one.md", "marta", "--who", "ben", "--due", "2027-01-25", "--company", "C0001", "--kind", "call")
        self.assertIn("%s,2027-01-25,ben,C0001,Call Marta,call,open,notes/2027-01-20-one.md: Call Marta" % fid, self.text(self.ana, "crm/follow-ups.csv"))
        self.assertIn("(%s, 2027-01-25 by ben)" % fid, self.script(self.ana, "pages", "boxes"))
        self.assertIn("done", self.script(self.ana, "pages", "tick", "notes/2027-01-20-one.md", "Call Marta"))
        self.assertIn("- [x] Call Marta\n- [ ] Call Tomás", self.text(self.ana, "notes/2027-01-20-one.md"))
        self.assertIn("Call Marta,call,done,", self.text(self.ana, "crm/follow-ups.csv"))
        self.assertIn("Several boxes", self.script(self.ana, "pages", "tick", "notes/2027-01-20-one.md", "call", code=1))
        self.save(self.ana)


class Tables(Own):
    def test_two_new_rows_at_once(self):
        self.table()
        for who, name in ((self.ana, "Oak"), (self.ben, "Pine")):
            self.assertEqual("SU0001", self.script(who, "tables", "add", "suppliers", "Name=" + name, "State=Trying"))
        self.save(self.ana)
        self.assertIn("SU0001 -> SU0002", self.save(self.ben))
        t = self.text(self.ben, "tables/suppliers.csv")
        self.assertIn("SU0001,Oak,", t)
        self.assertIn("SU0002,Pine,", t)

    def test_the_company_of_a_row_follows_its_new_id(self):
        self.table()
        for who, name in ((self.ana, "Ana Farm"), (self.ben, "Ben Farm")):
            self.add(who, "crm/companies.csv", "C0003,%s,,farm,Spain,,,,," % name)
        self.script(self.ben, "tables", "add", "suppliers", "Name=Pine", "Customer=C0003")
        self.save(self.ana)
        self.save(self.ben)
        self.assertIn("SU0001,Pine,,C0004,", self.text(self.ben, "tables/suppliers.csv"))
        self.assertIn("Pine", run(self.ben, sys.executable, "scripts/crm.py", "show", "C0004"))

    def test_two_people_make_a_table_at_once(self):
        self.script(self.ana, "tables", "new", "Suppliers", "--column", "Name")
        self.script(self.ben, "tables", "new", "Machines", "--column", "Name")
        self.save(self.ana)
        self.save(self.ben)
        self.assertEqual({"suppliers", "machines"}, {t["id"] for t in json.loads(self.text(self.ben, "brain.json"))["tables"]})
        self.assertIn("OK", run(self.ben, sys.executable, "scripts/validate.py"))

    def test_one_changes_the_table_and_the_other_the_company(self):
        self.table()
        self.script(self.ana, "tables", "column", "suppliers", "Price:number")
        self.script(self.ana, "tables", "option", "suppliers", "State", "Left")
        self.script(self.ben, "tables", "column", "suppliers", "Who:who")
        self.script(self.ben, "tables", "add", "suppliers", "Name=Pine", "Who=ben")
        self.save(self.ana)
        self.save(self.ben)
        t = json.loads(self.text(self.ben, "brain.json"))["tables"][0]
        self.assertEqual({"price", "owner"}, {c["id"] for c in t["columns"]} - {"name", "state", "company_id", "next_order"})
        self.assertIn("Left", t["columns"][1]["options"])
        self.assertIn("OK", run(self.ben, sys.executable, "scripts/validate.py"))

    def test_the_same_thing_in_two_ways_is_for_a_person(self):
        self.table()
        for who, name in ((self.ana, "Farms"), (self.ben, "Sellers")):
            self.edit(who, "brain.json", '"Suppliers"', '"%s"' % name)
        self.save(self.ana)
        self.assertIn("NOT SAVED", self.save(self.ben, code=2))
        self.assertIn("<<<<<<<", self.text(self.ben, "brain.json"))

    def test_nothing_goes_in_when_one_row_is_wrong(self):
        self.table()
        was = self.text(self.ana, "tables/suppliers.csv")
        self.script(self.ana, "tables", "fill", "suppliers", stdin="Name,State\nOak,Trying\nPine,Gone\n", code=1)
        self.assertEqual(was, self.text(self.ana, "tables/suppliers.csv"))
        self.script(self.ana, "tables", "fill", "suppliers", stdin="Name,State,Customer\nOak,Trying,Northwind\nPine,regular,\n")
        self.assertIn("SU0002,Pine,Regular,", self.text(self.ana, "tables/suppliers.csv"))
        self.assertIn("SU0001,Oak,Trying,C0001,", self.text(self.ana, "tables/suppliers.csv"))

    def test_a_table_and_its_description_go_together(self):
        self.table()
        self.edit(self.ana, "tables/suppliers.csv", "row_id,name", "row_id,title")
        self.assertIn("suppliers", run(self.ana, sys.executable, "scripts/validate.py", code=1))


del Brain  # or its tests would run here again
