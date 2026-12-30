"""What an agent proposes and what a person answers. Run with: python3 -m unittest discover -s tests"""
import os
import sys
import tempfile
import unittest

from test_brain import engine, run


class Proposals(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = os.path.join(self.tmp.name, "brain")
        engine(self.dir)

    def tearDown(self):
        self.tmp.cleanup()

    def say(self, *args, ok=True):
        return run(self.dir, sys.executable, "scripts/proposals.py", *args, code=0 if ok else 1)

    def valid(self):
        run(self.dir, sys.executable, "scripts/validate.py")

    def test_a_change_waits_for_a_yes_and_then_somebody_makes_it(self):
        self.assertIn("No change is waiting", self.say("list"))
        self.assertIn("L0001 waits", self.say("add", "Say the price in the first message", "--why", "Four of nine asked\nfor it first", "--file", "playbooks/outreach.md"))
        self.valid()
        self.assertIn("no yes from a person", self.say("done", "L0001", ok=False))
        self.assertIn("nobody has the id 'agent'", self.say("yes", "L0001", "--by", "agent", ok=False))
        self.assertIn("is waiting for an answer", self.say("add", "The price goes in the first message", "--why", "Again", ok=False))
        self.say("yes", "L0001", "--by", "ana", "--note", "Only in France")
        self.valid()
        listed = self.say("list")
        self.assertIn("NOBODY HAS DONE IT YET", listed)
        self.assertIn("Only in France", listed)
        self.assertIn("already has an answer", self.say("no", "L0001", "--by", "ana", ok=False))
        self.say("done", "L0001")
        self.valid()
        self.assertIn("No change is waiting", self.say("list"))

    def test_what_somebody_said_no_to_is_not_proposed_again_and_the_reason_comes_out(self):
        self.say("add", "Say the price in the first message", "--why", "Four of nine asked for it first")
        self.say("no", "L0001", "--by", "ana", "--why", "We tried it in January, and nobody answered")
        self.assertIn("nobody answered", self.say("list"))
        refused = self.say("add", "Write the price in the first message", "--why", "Two asked", ok=False)
        self.assertIn("Ana said no on", refused)
        self.assertIn("We tried it in January, and nobody answered", refused)
        self.say("add", "Send a summary on Fridays", "--why", "Nobody reads the long one")
        self.assertIn("L0003 waits", self.say("add", "Say the price in the first message", "--why", "Two asked", "--again", "Now it is in a table"))
        self.valid()

    def test_a_file_that_is_not_there(self):
        self.assertIn("There is no file", self.say("add", "Something", "--why", "It is long", "--file", "playbooks/nothing.md", ok=False))


if __name__ == "__main__":
    unittest.main()
