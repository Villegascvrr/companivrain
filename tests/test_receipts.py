"""The receipts that somebody sends from the app. Run with: python3 -m unittest discover -s tests"""
import os
import sys
import tempfile
import unittest

from test_brain import engine, run

ROW = "%s,2027-03-15,ana,files/2027-03/%s,%s,%s,,,,\n"


class Receipts(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = os.path.join(self.tmp.name, "brain")
        engine(self.dir)
        os.makedirs(os.path.join(self.dir, "files/2027-03"))
        os.makedirs(os.path.join(self.dir, "money"), exist_ok=True)
        self.put("files/2027-03/a.webp", "RIFF    WEBPVP8 a photo")
        self.put("money/inbox.csv", "receipt_id,date,by,file,note,status,answer,answered_by,answered_on,expenses\n" + ROW % ("B0001", "a.webp", "Taxi to a client", "new"))
        self.put("money/expenses.csv", "expense_id,date,what,supplier,category,amount,currency,amount_eur,paid_by,refund,receipt,notes\n"
                 "E0001,2027-03-15,Taxi,Example Taxis,travel,18.00,EUR,18.00,ana,pending,missing,To a client\n")

    def tearDown(self):
        self.tmp.cleanup()

    def put(self, path, text):
        with open(os.path.join(self.dir, path), "w", encoding="utf-8", newline="") as f:
            f.write(text)

    def text(self, path):
        with open(os.path.join(self.dir, path), encoding="utf-8", newline="") as f:
            return f.read()

    def say(self, *args, ok=True):
        return run(self.dir, sys.executable, "scripts/receipts.py", *args, code=0 if ok else 1)

    def test_a_receipt_waits_until_its_expense_is_written(self):
        run(self.dir, sys.executable, "scripts/validate.py")
        self.assertIn("Taxi to a client", self.say("list"))
        self.assertIn("no expense E0009", self.say("done", "B0001", "--expense", "E0009", "--text", "x", ok=False))
        self.assertIn("its receipt is missing", self.say("done", "B0001", "--expense", "E0001", "--text", "x", ok=False))
        self.put("money/expenses.csv", self.text("money/expenses.csv").replace("missing", "yes"))
        self.assertIn("reads it in Money", self.say("done", "B0001", "--expense", "E0001", "--text", "18 EUR, to give\nback"))
        self.assertIn('B0001,2027-03-15,ana,files/2027-03/a.webp,Taxi to a client,done,"18 EUR, to give back",agent,', self.text("money/inbox.csv"))
        self.assertIn("No receipt is waiting", self.say("list"))
        self.assertIn("already done", self.say("drop", "B0001", "--text", "x", ok=False))
        run(self.dir, sys.executable, "scripts/validate.py")

    def test_what_cannot_be_read_is_a_question_and_the_answer_makes_it_wait_again(self):
        self.say("ask", "B0001", "--text", "Which day was it?")
        self.assertIn("ASKED, AND THEY HAVE NOT ANSWERED YET", self.say("list"))
        self.put("money/inbox.csv", self.text("money/inbox.csv").replace("client,asked", "client | On Monday,new"))
        listed = self.say("list")
        self.assertIn("On Monday", listed)
        self.assertIn("You had asked: Which day was it?", listed)

    def test_a_receipt_that_waits_without_its_file_does_not_pass(self):
        os.remove(os.path.join(self.dir, "files/2027-03/a.webp"))
        self.assertIn("a.webp is not there", run(self.dir, sys.executable, "scripts/validate.py", code=1))
        self.put("money/inbox.csv", self.text("money/inbox.csv").replace("new,,,,", "done,x,agent,2027-03-15,E0044"))
        self.assertIn("E0044, which does not exist", run(self.dir, sys.executable, "scripts/validate.py", code=1))


if __name__ == "__main__":
    unittest.main()
