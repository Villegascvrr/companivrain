"""What the pages of docs/ say is what the code does."""
import os
import re
import sys
import unittest

from test_brain import ROOT, run

sys.path.insert(0, os.path.join(ROOT, "scripts"))
import common  # noqa: E402
import mcp  # noqa: E402
import validate  # noqa: E402

PAGES = [p for p in ("docs/architecture.md", "docs/schema.md", "docs/mcp.md", "CONTRIBUTING.md") if os.path.exists(os.path.join(ROOT, p))]


def page(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return f.read()


class Docs(unittest.TestCase):
    def test_the_formats_are_the_ones_of_the_code(self):
        run(ROOT, "python3", "scripts/schema.py", "--check")

    def test_every_link_goes_somewhere(self):
        for path in PAGES:
            for target in re.findall(r"\]\((?!https?:|#)([^)#\s]+)", page(path)):
                self.assertTrue(os.path.exists(os.path.join(ROOT, os.path.dirname(path), target)), "%s -> %s" % (path, target))

    def test_the_page_of_each_folder_names_all_that_is_in_it(self):
        inside = {".claude": r"hooks/\w+\.py|settings[\w-]*\.json", "scripts": r"\w+\.(py|sh)", "tests": r"test_\w+\.py", "docs": r"(?!README)[\w-]+\.md", "release": r"(?!README)\w+\.\w+",
                  "crm": r"[\w-]+\.csv", "routines": r"[\w-]+\.(csv|json)", "settings": r"\w+\.json"}
        for folder, those in inside.items():
            here = os.path.join(ROOT, folder)
            if not os.path.isdir(here):
                continue  # a brain does not have the folder release
            text = page(folder + "/README.md")
            files = {os.path.relpath(os.path.join(d, n), here).replace(os.sep, "/") for d, _, names in os.walk(here) for n in names}
            self.assertEqual([], sorted(f for f in files if re.fullmatch(those, f) and f not in text), folder)
            for target in re.findall(r"\]\((?!https?:|#)([^)#\s]+)", text):
                self.assertTrue(os.path.exists(os.path.join(here, target)), "%s/README.md -> %s" % (folder, target))
            if os.path.exists(os.path.join(ROOT, "blank", folder)):
                self.assertEqual(page("blank/%s/README.md" % folder), text)

    def test_the_figures_of_the_architecture(self):
        text = page("docs/architecture.md")
        patience = re.search(r"BRAIN_PATIENCE:-(\d+)", page("scripts/save.sh"))[1]
        every = re.search(r"^EVERY = (\d+)", page("scripts/others.py"), re.M)[1]
        people = re.search(r"^PEOPLE = (\d+)$", page("tests/test_many.py"), re.M)[1]
        size = {k: format(int(n), ",") for k, n in re.findall(r'"(\w+)": (\d+)', re.search(r"^SIZE = .*$", page("scripts/tools/measure.py"), re.M)[0])}
        for said in ("| %s characters at most | `LIMIT`" % format(common.LIMIT, ","), "| %s characters at most | `STATE_MAX`" % format(validate.STATE_MAX, ","),
                     "| %s seconds | `PATIENCE`" % patience, "| Every %s seconds while" % every, "| %s tried, %s saved, no row lost |" % (people, people),
                     "%(companies)s companies, %(people)s people, %(interactions)s contacts, %(documents)s documents" % size):
            self.assertIn(said, text)

    def test_the_tools_of_the_server_are_the_ones_on_its_page(self):
        rows = re.findall(r"^\| ((?:`\w+` ?)+)\|.*\| (yes)? ?\|$", page("docs/mcp.md"), re.M)
        said = {name: bool(writes) for names, writes in rows for name in re.findall(r"`(\w+)`", names)}
        self.assertEqual({name: tool[1] for name, tool in mcp.TOOLS.items()}, said)


if __name__ == "__main__":
    unittest.main()
