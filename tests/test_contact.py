"""The path of one contact, from the PDF of a profile to the end of the sequence. Run with: python3 -m unittest discover -s tests"""
import os
import shutil
import sys
import tempfile
import unittest

from test_brain import engine, run

from contact import profile

# A profile as LinkedIn writes it in a PDF: a narrow column on the left and the rest on the right.
LEFT = """Contact
+353 89 011 0142 (Mobile)
www.linkedin.com/in/sean-
garrity-4b21 (LinkedIn)

Top Skills
Menu planning
Grill and open fire

Languages
English (Native or Bilingual)
Spanish (Limited Working)

Publications
Why we changed our winter menu"""
RIGHT = """Sean Garrity
Head chef at The Low Door
Galway, County Galway, Ireland

Summary
I cook over charcoal. We are sixty covers and a short menu that changes with the season.

Experience

The Low Door
Head Chef
November 2026 - Present (3 months)
Galway, Ireland
I buy the meat and the fish, and I write the menu.

Kestrel Grill Ltd
2 years 5 months
Sous Chef
January 2025 - October 2026 (1 year 10 months)
Lugo
Cook
June 2024 - January 2025 (8 months)

Education
Atlantic Technological University
Culinary Arts (2009 - 2012)"""


def pdf(path, left=LEFT, right=RIGHT):
    """The smallest PDF with two columns that a program can read."""
    draw = []
    for x, text in ((40, left), (230, right)):
        y = 800
        for t in text.split("\n"):
            draw.append("BT /F1 9 Tf %d %d Td (%s) Tj ET" % (x, y, t.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")))
            y -= 14 if t else 22
    body = "\n".join(draw).encode("latin-1")
    parts = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
             b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
             b"<< /Length %d >>\nstream\n%s\nendstream" % (len(body), body), b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"]
    out, at = b"%PDF-1.4\n", []
    for n, part in enumerate(parts, 1):
        at.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (n, part)
    start = len(out)
    out += b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % a for a in at) + b"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % start
    with open(path, "wb") as f:
        f.write(out)


class Profile(unittest.TestCase):
    def test_a_profile_is_read_whole(self):
        p = profile(LEFT + "\n\n" + RIGHT)
        self.assertEqual((p["name"], p["headline"], p["place"]), ("Sean Garrity", "Head chef at The Low Door", "Galway, County Galway, Ireland"))
        self.assertEqual(p["link"], "https://www.linkedin.com/in/sean-garrity-4b21")
        self.assertEqual([(j["company"], j["title"], j["since"], j["until"]) for j in p["jobs"]], [
            ("The Low Door", "Head Chef", "2026-11", ""), ("Kestrel Grill Ltd", "Sous Chef", "2025-01", "2026-10"), ("Kestrel Grill Ltd", "Cook", "2024-06", "2025-01")])
        self.assertEqual(p["publications"], ["Why we changed our winter menu"])
        self.assertEqual(p["phone"], "+353 89 011 0142")

    def test_a_profile_in_spanish_and_one_with_nothing_on_the_left(self):
        p = profile("Contactar\nwww.linkedin.com/in/laura-pena (LinkedIn)\n\nLaura Peña\nCompras en Asador Tres Encinas\nSegovia, España\n\nExtracto\nCompro la carne.\n\nExperiencia\nAsador Tres Encinas\nJefa de compras\nmayo de 2021 - Actualidad (5 años 9 meses)\nSegovia\n\nEducación\nUniversidad de Valladolid")
        self.assertEqual((p["name"], p["place"], p["jobs"][0]["company"], p["jobs"][0]["since"]), ("Laura Peña", "Segovia, España", "Asador Tres Encinas", "2021-05"))
        p = profile("Joe Bell\nButcher\nLeeds, England\n\nExperience\nBell & Sons\nOwner\n2019 - Present\n")
        self.assertEqual((p["name"], p["jobs"][0]["title"], p["jobs"][0]["since"]), ("Joe Bell", "Owner", "2019"))

    def test_what_is_not_a_profile_has_no_name_that_was_made_up(self):
        self.assertEqual(profile("")["name"], "")


class Contact(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = os.path.join(self.tmp.name, "brain")
        engine(self.dir)
        self.file = os.path.join(self.tmp.name, "profile.pdf")
        pdf(self.file)

    def tearDown(self):
        self.tmp.cleanup()

    def c(self, *args, stdin="", code=0):
        return run(self.dir, sys.executable, "scripts/contact.py", *args, stdin=stdin, code=code)

    def read(self, path):
        with open(os.path.join(self.dir, path), encoding="utf-8") as f:
            return f.read()

    def source(self):
        """The PDF where it can be read, and its text where there is no program for it."""
        return ([self.file], "") if shutil.which("pdftotext") else ([], LEFT + "\n\n" + RIGHT)

    def test_it_says_what_helps_and_what_stays_out(self):
        args, text = self.source()
        out = self.c("read", *args, stdin=text)
        for said in ("Head Chef at The Low Door, since 2026-11, 2 months", "New in the job", "WE KNOW THEM, C0002", "The Low Door is not in the CRM", "Sean Garrity is not in the CRM", "Published: Why we changed"):
            self.assertIn(said, out)
        self.assertIn("linkedin.com/in/sean-garrity-4b21", out)
        self.assertNotIn("Atlantic Technological", out)
        self.assertNotIn("011 0142", out)

    def test_adding_twice_adds_once(self):
        args, text = self.source()
        out = self.c("add", *args, "--by", "ana", stdin=text)
        self.assertIn("C0003 The Low Door added", out)
        self.assertIn("P0004 Sean Garrity added", out)
        self.assertIn("LinkedIn profile saved as PDF by ana, 2027-01-20", self.read("crm/people.csv"))
        self.assertNotIn("011 0142", self.read("crm/people.csv"))
        before = self.read("crm/people.csv") + self.read("crm/companies.csv")
        self.assertIn("P0004 Sean Garrity was there. Nothing new", self.c("add", *args, "--by", "ben", stdin=text))
        self.assertEqual(before, self.read("crm/people.csv") + self.read("crm/companies.csv"))
        self.assertEqual(run(self.dir, sys.executable, "scripts/validate.py").strip(), "OK")

    def test_somebody_who_may_be_the_same_is_asked(self):
        text = "Tomeu Peña\nBuyer\nLugo, Spain\n\nExperience\nKestrel Grill\nBuyer\nMay 2020 - Present\n"
        self.assertIn("It may be Tomás Peña (P0002)", self.c("add", "--by", "ana", stdin=text, code=1))
        self.assertIn("P0002 Tomás Peña was there", self.c("add", "--by", "ana", "--same", "P0002", stdin=text))
        self.assertIn("P0004 Tomeu Peña added", self.c("add", "--by", "ana", "--new", stdin=text))

    def test_the_steps_follow_what_happened(self):
        out = self.c("steps", "P0003")
        self.assertRegex(out, r"NOW +The first email +Wednesday 2027-01-20")
        self.assertIn("Not at the same time", out)
        log = lambda *a: run(self.dir, sys.executable, "scripts/crm.py", "log", "--company", "C0002", "--person", "P0003", "--by", "ana", *a)
        log("--channel", "email", "--direction", "out", "--date", "2027-01-11", "Your new site")
        self.assertRegex(self.c("steps", "P0003"), r"done +The first email[^\n]*2027-01-11[\s\S]*NOW +The second one, with something new +Monday 2027-01-18, 2 days ago")
        log("--channel", "email", "--direction", "out", "--date", "2027-01-19", "One set is free")
        self.assertRegex(self.c("steps", "P0003"), r"next +Another way, LinkedIn without a note +Friday 2027-01-22")
        log("--channel", "email", "--direction", "in", "--date", "2027-01-20", "Not before summer")
        self.assertIn("STOP THE SEQUENCE. They answered on 2027-01-20: Not before summer", self.c("steps", "P0003"))

    def test_the_goals_are_few(self):
        self.assertEqual(self.c("goals").count("When:"), 5)


if __name__ == "__main__":
    unittest.main()
