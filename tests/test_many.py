"""Twenty people save at the same moment, each one in their own copy. Every one ends in main, and not a row is lost.

  python3 -m unittest discover -s tests -p test_many.py      it prints how long it took
"""
import csv
import io
import os
import subprocess
import time
import unittest

import test_brain
from test_brain import ENV, bash, run

PEOPLE = 20


class Many(unittest.TestCase):
    setUp = test_brain.Brain.setUp
    for name in ("sign", "save", "text", "add"):
        locals()[name] = getattr(test_brain.Brain, name)
    del name

    def test_twenty_at_once(self):
        remote = os.path.join(self.tmp, "remote.git")
        clones = [os.path.join(self.tmp, "clone%02d" % n) for n in range(PEOPLE)]
        for n, clone in enumerate(clones):
            run(self.tmp, "git", "clone", "-q", remote, clone)
            self.sign(clone, "ana" if n % 2 else "ben")
            # The same new ids in all of them, as when twenty sessions note a call without having heard of each other.
            self.add(clone, "crm/companies.csv", "C0003,Farm %02d,,farm,Spain,,,,," % n)
            self.add(clone, "crm/interactions.csv", "I0003,2027-01-19,C0003,,call,in,First call with farm %02d,ana" % n)
        # Longer patience than for a person: here the twenty computers are one, with whatever else it is doing.
        start = time.monotonic()
        saving = [subprocess.Popen([bash(), "scripts/save.sh", "Farm %02d" % n], cwd=c, env={**ENV, "BRAIN_PATIENCE": "1200"}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8")
                  for n, c in enumerate(clones)]
        said = [p.communicate(timeout=1300)[0] for p in saving]
        took = time.monotonic() - start
        self.assertEqual([], [s for p, s in zip(saving, said) if p.returncode or "Saved to main." not in s])

        last = os.path.join(self.tmp, "last")
        run(self.tmp, "git", "clone", "-q", remote, last)
        self.assertIn("OK", run(last, "python3", "scripts/validate.py"))
        companies = {r["name"]: r["company_id"] for r in csv.DictReader(io.StringIO(self.text(last, "crm/companies.csv")))}
        calls = {r["summary"]: r["company_id"] for r in csv.DictReader(io.StringIO(self.text(last, "crm/interactions.csv")))}
        for n in range(PEOPLE):  # every company is there, with its own id, and each call points to its own company
            self.assertEqual(companies["Farm %02d" % n], calls["First call with farm %02d" % n])
        self.assertEqual(len(companies), len(set(companies.values())))
        print("\n%d copies saved at once, and %d ended in main, in %.0f seconds. The one that tried most, %d times" % (
            PEOPLE, PEOPLE, took, max(s.count("OK") for s in said) - 1))


if __name__ == "__main__":
    unittest.main()
