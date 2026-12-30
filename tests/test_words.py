"""The company of the example is a butcher. Its first draft sold something else, to people at sea, and a text that somebody writes or merges
can bring a word of that trade back. This looks for them in every text and in every file name, and also for the sentences that explain that the
example is an example, which nobody needs. A brain of your own may say whatever it wants, so there this is skipped."""
import json
import os
import re
import subprocess
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OLD_TRADE = re.compile(r"saltmark|\bjohn\b|buoy|oyster|mussel|shellfish|harvest|(?<!\])\brafts?\b|(?<!jason )\bbays?\b|\bprobes?\b|sensor|\bmoor(s|ed|ing|ings)?\b|\btid(e|es|al)\b|"
                       r"closures?\b|hu[iî]tr|\bbateas?\b|\bboias?\b|bouée|mexill|\bostras?\b", re.I)
SAID_TWICE = re.compile(r"fictional|fictitious|\b(invented|imaginary|made[- ]up|pretend) (company|customer|business|butcher|person|people|example)|"
                        r"nobody was recorded|there was no call|written for the example", re.I)
NOT_OURS = {"tests/test_words.py", "web/package-lock.json"}


def example():
    try:
        with open(os.path.join(ROOT, "brain.json"), encoding="utf-8") as f:
            return bool(json.load(f).get("example"))
    except (OSError, ValueError):
        return False


def files():
    r = subprocess.run(["git", "ls-files", "-co", "--exclude-standard"], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    return [p for p in r.stdout.splitlines() if p not in NOT_OURS and os.path.isfile(os.path.join(ROOT, p))]


@unittest.skipUnless(example(), "only in the example")
class Words(unittest.TestCase):
    maxDiff = None

    def found(self, pattern):
        out = []
        for path in files():
            if pattern.search(path):
                out.append("%s: the name of the file" % path)
            with open(os.path.join(ROOT, path), "rb") as f:
                data = f.read()
            if b"\0" in data[:4000]:  # a picture
                continue
            for n, line in enumerate(data.decode("utf-8", "replace").splitlines(), 1):
                out += ["%s:%d: %s" % (path, n, m[0]) for m in pattern.finditer(line)]
        return out

    def test_there_are_files_to_look_at(self):
        self.assertGreater(len(files()), 200)

    def test_no_word_of_the_old_trade(self):
        self.assertEqual([], self.found(OLD_TRADE))

    def test_nobody_says_that_the_example_is_an_example_twice(self):
        self.assertEqual([], self.found(SAID_TWICE))


if __name__ == "__main__":
    unittest.main()
