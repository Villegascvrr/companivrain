"""What the brain notices by itself: what people say, a day with a backlog, a long session, and what each save changed."""
import json
import os
import re
import sys
import time
import unittest

import test_brain
from test_brain import ROOT, run

sys.path.insert(0, os.path.join(ROOT, "scripts"))
import common  # noqa: E402
import messages  # noqa: E402
import phrases  # noqa: E402

with open(os.path.join(ROOT, "tests", "what_people_say.json"), encoding="utf-8") as f:
    SAID = json.load(f)


class Two(unittest.TestCase):
    """Ana and Ben, as in test_brain, without repeating its tests."""
    setUp = test_brain.Brain.setUp
    for name in ("sign", "text", "add", "edit", "save", "hook", "crm"):
        locals()[name] = getattr(test_brain.Brain, name)
    del name

    def radar(self, *args):
        return run(self.ana, sys.executable, "scripts/radar.py", *args)


class Phrases(unittest.TestCase):
    def test_each_skill_is_recognised(self):
        for part in ("first", "second", "third"):
            wrong = [(m, want, phrases.skills(m)) for _, m, want in SAID[part]["with"] if want not in [n for n, _ in phrases.skills(m)]]
            self.assertLessEqual(len(wrong), 1, wrong)
            self.assertGreaterEqual(len(SAID[part]["with"]), 30)

    def test_no_skill_where_there_is_none(self):
        for part in ("first", "second", "third"):
            wrong = [(m, phrases.skills(m)) for _, m in SAID[part]["without"] if phrases.skills(m)]
            self.assertLessEqual(len(wrong), 1, wrong)

    def test_what_happened_in_every_language(self):
        for language in ("en", "es", "fr", "de", "it", "pt"):
            told, not_told = ([m for l, m in SAID[k] if l == language] for k in ("told", "not_told"))
            self.assertGreaterEqual(min(len(told), len(not_told)), 5, language)
            self.assertEqual([], [m for m in told if not phrases.happened(m)], language)
            self.assertEqual([], [m for m in not_told if phrases.happened(m)], language)

    def test_a_new_way_of_working_in_every_language(self):
        import ways
        for text in ("Désormais on envoie toujours le devis en PDF", "Ab jetzt schicken wir Angebote immer als PDF", "D'ora in poi mandiamo sempre il preventivo in PDF",
                     "A partir de agora mandamos sempre o orçamento em PDF", "A partir de ahora los presupuestos llevan siempre el plazo"):
            self.assertTrue(ways.sounds(text), text)
        for text in ("¿Qué hacemos a partir de ahora?", "Qu'est-ce qu'on fait désormais ?", "Was machen wir ab jetzt?", "Cosa facciamo d'ora in poi?", "O que fazemos a partir de agora?"):
            self.assertFalse(ways.sounds(text), text)

    def test_a_transcript_is_a_meeting(self):
        lines = "\n".join("%s: %s" % (who, what) for who, what in [("Ana", "Good morning, how is the oven?"), ("Marta Lind", "It works, but it is slow.")] * 6)
        self.assertEqual(["meeting"], [n for n, _ in phrases.skills(lines)])
        self.assertEqual([], phrases.skills("Colours: red\nSize: big\nnothing else"))

    def test_a_command_or_a_notice_says_nothing(self):
        self.assertEqual([], phrases.skills("/meeting I just met Marta"))
        self.assertEqual([], phrases.skills("<task-notification>I just met Marta</task-notification>"))

    def test_a_file(self):
        self.assertEqual("document", phrases.brings_file("aquí te paso el contrato firmado de Osuna"))
        self.assertEqual("document", phrases.brings_file("[Document: plan.pdf]"))
        self.assertEqual("picture", phrases.brings_file("[Image #1]"))
        self.assertEqual("", phrases.brings_file("how many contracts do we have?"))

    def test_every_skill_exists_and_every_phrase_can_be_read(self):
        self.assertEqual([], phrases.wrong())
        there = set(os.listdir(os.path.join(ROOT, ".claude", "skills")))
        known = set(phrases.raw()[0]["skills"])
        self.assertEqual(set(), known - there)
        # A new skill needs its phrases, or nobody starts it. take-in is what is left when none of the others fits.
        self.assertEqual({"take-in"}, {s for s in there - known if os.path.isdir(os.path.join(ROOT, ".claude", "skills", s))})


class Notices(Two):
    def test_what_a_hook_promises_to_each_part_fits(self):
        for hook in ("context", "session_start"):
            with open(os.path.join(ROOT, ".claude", "hooks", hook + ".py"), encoding="utf-8") as f:
                shares = [int(n) for n in re.findall(r", (\d{3,4})\),$", f.read(), re.M)]
            self.assertGreaterEqual(len(shares), 9, hook)
            self.assertLessEqual(sum(shares) + 2 * len(shares) + 200, common.LIMIT, hook)

    def says(self, prompt, **more):
        return self.hook("context", {"prompt": prompt, "session_id": "s", **more})

    def test_the_hook_names_the_skill(self):
        self.assertIn("THIS LOOKS LIKE THE SKILL `meeting`", self.says("ho appena finito la chiamata con Marta"))
        self.assertNotIn("SKILL", self.says("quanti clienti abbiamo?"))

    def test_a_company_adds_its_own(self):
        os.makedirs(os.path.join(self.ana, ".claude/skills/oven-visit"))
        with open(os.path.join(self.ana, ".claude/skills/oven-visit/SKILL.md"), "w") as f:
            f.write("---\nname: oven-visit\ndescription: A visit to see an oven.\n---\n")
        path = os.path.join(self.ana, "playbooks/phrases.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"happened": {"ca": ["(m'ha|ens ha) dit"]}, "skills": {"oven-visit": {"when": "an oven to see", "ca": ["veure el forn"]}}}, f)
        self.assertIn("SKILL `oven-visit` (an oven to see)", self.says("demà anem a veure el forn"))
        self.assertIn("SKILL `take-in`", self.says("la Marta m'ha dit que d'acord"))
        self.assertIn("SKILL `quote`", self.says("nos piden un presupuesto"))  # and the others are still there
        self.save(self.ana)
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"happened": {"ca": ["(m'ha|ens ha dit"]}}, f)
        self.assertIn("a bracket is not closed", self.save(self.ana, code=1))

    def log(self, *rows):
        path = os.path.join(self.tmp, "log.jsonl")
        with open(path, "w", encoding="utf-8") as f:
            f.write("\n".join(json.dumps(r) for r in rows))
        return path

    def ends(self, prompt, *blocks):
        at = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(time.time() + 600))
        out = self.hook("stop", {"transcript_path": self.log(
            {"type": "user", "timestamp": at, "message": {"content": prompt}},
            *({"type": "assistant", "timestamp": at, "message": {"content": [b]}} for b in blocks))})
        return json.loads(out)["reason"] if out else ""

    def test_the_end_of_a_turn_in_any_language(self):
        for told in ("Marta me ha dicho que sí", "Frau Lind hat angerufen, sie will zwei", "a Marta disse-me que sim", "Marta m'a répondu"):
            self.assertIn("nothing was written down", self.ends(told), told)
        for not_told in ("¿qué me dijo Marta del precio?", "was hat Marta gesagt?", "explain it again"):
            self.assertEqual("", self.ends(not_told), not_told)

    def test_something_long(self):
        long = "The oven of the north has three doors and a fan. " * 40
        self.assertIn("something long and nothing of it", self.ends(long))
        self.assertEqual("", self.ends(long[:600]))

    def test_a_text_that_nobody_noted(self):
        text = {"type": "text", "text": "Here it is.\n\n```\nHola Marta, el presupuesto sale mañana por la mañana. Un saludo, Ana\n```"}
        ask = "respóndele a Marta que mañana"
        self.assertIn("the log does not have it", self.ends(ask, text))
        noted = {"type": "tool_use", "id": "t", "name": "Bash", "input": {"command": "python3 scripts/crm.py draft --person P0001 < /tmp/m.txt"}}
        self.assertEqual("", self.ends(ask, noted, text))
        self.assertEqual("", self.ends("how do I start it?", {"type": "text", "text": "```\npython3 scripts/start.py --company Acme --what chairs\n```"}))

    def test_a_long_session_says_so_once_for_each_mark(self):
        used = lambda n: {"type": "assistant", "message": {"content": [], "usage": {"input_tokens": 10, "cache_read_input_tokens": n}}}
        self.assertNotIn("LONG", self.says("hello", transcript_path=self.log(used(200_000))))
        self.assertIn("THIS SESSION IS LONG: the model reads 310,000 tokens", self.says("hello", transcript_path=self.log(used(310_000))))
        self.assertNotIn("LONG", self.says("hello", transcript_path=self.log(used(320_000))))
        self.assertIn("LONG", self.says("hello", transcript_path=self.log(used(610_000))))
        self.assertNotIn("LONG", self.says("hello", transcript_path=self.log(used(620_000))))
        compacted = self.log({"type": "system", "subtype": "compact_boundary"}, used(50_000))
        self.assertIn("it has been compacted", self.says("hello", transcript_path=compacted, session_id="other"))
        self.assertNotIn("LONG", self.says("hello", transcript_path=compacted, session_id="other"))

    def test_the_new_session_finds_the_handover(self):
        page = "---\ntitle: %s\nupdated: 2027-01-20\nsource: a session\nstatus: %s\n---\n\nText.\n"
        for name, title, status in (("2027-01-19-handover-ana-ovens", "The ovens of the north", "live"), ("2027-01-19-handover-ben-doors", "Doors", "live"),
                                    ("2027-01-10-handover-ana-old", "Something old", "live"), ("2027-01-20-handover-ana-done", "Something done", "archived")):
            self.add(self.ana, "notes/%s.md" % name, (page % (title, status)).rstrip("\n"))
        out = self.hook("session_start")
        self.assertIn("The ovens of the north (notes/2027-01-19-handover-ana-ovens.md)", out)
        for other in ("Doors", "Something old", "Something done"):
            self.assertNotIn(other, out)


class Log(Two):
    """The list of messages of a session, for the handover."""

    def test_what_a_person_typed_and_nothing_else(self):
        rows = [
            {"type": "user", "message": {"content": "First"}},
            {"type": "attachment", "attachment": {"type": "queued_command", "commandMode": "prompt", "origin": {"kind": "human"}, "prompt": [{"type": "text", "text": "Written while you worked"}]}},
            {"type": "attachment", "attachment": {"type": "queued_command", "commandMode": "task-notification", "prompt": "An agent has ended"}},
            {"type": "user", "origin": {"kind": "task-notification"}, "message": {"content": "The task has ended"}},
            {"type": "user", "origin": {"kind": "peer"}, "message": {"content": "Another session speaks"}},
            {"type": "user", "isMeta": True, "message": {"content": "Stop hook feedback"}},
            {"type": "user", "isSidechain": True, "message": {"content": "What an agent was asked"}},
            {"type": "user", "message": {"content": [{"type": "tool_result", "content": "x"}]}},
            {"type": "user", "origin": {"kind": "human"}, "message": {"content": [{"type": "text", "text": "Last"}]}}]
        path = os.path.join(self.tmp, "log.jsonl")
        with open(path, "w", encoding="utf-8") as f:
            f.write("\n".join(map(json.dumps, rows)) + '\n{"type": "us')
        self.assertEqual(["First", "Written while you worked", "Last"], [t for _, t in messages.messages(path)])

    def test_the_end_of_a_long_log(self):
        path = os.path.join(self.tmp, "log.jsonl")
        with open(path, "w", encoding="utf-8") as f:
            f.write("\n".join(json.dumps({"n": n, "text": "ñ" * 50}, ensure_ascii=False) for n in range(200)))
        end = [e["n"] for e in messages.last_rows(path, 1000)]
        self.assertTrue(5 < len(end) < 12 and end[-1] == 199 and end == list(range(end[0], 200)), end)
        self.assertEqual(200, len(messages.last_rows(path)))


class Day(Two):
    def test_today_is_seen_behind_a_hundred_old_things(self):
        for n in range(100, 230):
            self.add(self.ana, "crm/follow-ups.csv", "F%04d,2026-%02d-%02d,ana,,Old thing %d,admin,open," % (n, 6 + n % 6, 1 + n % 28, n))
        self.add(self.ana, "crm/follow-ups.csv", "F0300,2027-01-20,ana,,Ring the bank,admin,open,")
        out = self.radar("--owner", "ana")
        self.assertLess(len(out), 1500)
        self.assertTrue(out.index("TODAY (1)") < out.index("Ring the bank") < out.index("OVERDUE (1)") < out.index("F0001") < out.index("AND 130 OLDER, overdue since 2026-06-") < out.index("NEXT 3 DAYS"))
        self.assertNotIn("Old thing", out)
        self.assertIn("Ring the bank", self.hook("session_start"))
        self.assertEqual(130, self.radar("--owner", "ana", "--older").count("Old thing"))

    def test_nothing_is_lost_without_saying_so(self):
        for n in range(100, 120):
            self.add(self.ana, "crm/follow-ups.csv", "F%04d,2027-01-20,ana,,Thing %d,admin,open," % (n, n))
        out = self.radar("--owner", "ana")
        self.assertIn("TODAY (20)", out)
        self.assertIn("and 8 more", out)
        self.assertEqual(20, self.radar("--owner", "ana", "--older").count("Thing "))


class Changes(Two):
    def test_each_save_says_which_boxes_changed(self):
        self.edit(self.ana, "crm/deals.csv", "lead,,ana,us", "quote,900,ana,them")
        self.edit(self.ana, "crm/deals.csv", "2027-01-21,,,", "2027-01-21,Marta,,")
        self.add(self.ana, "crm/interactions.csv", "I0003,2027-01-19,C0002,P0002,email,in,Says thanks,ana")
        out = self.save(self.ana)
        self.assertIn("- D0001 Two units. stage: Lead -> Quote; value eur: nothing -> 900; their move: us -> them; decision maker: nothing -> Marta", out)
        self.assertIn("- I0003 Says thanks, new: 2027-01-19, C0002, email, in", out)
        self.assertNotIn("I0002", out)
        self.assertTrue(out.endswith("Saved to main.\n"))

    def test_it_says_what_does_not_add_up_in_what_was_touched(self):
        self.edit(self.ana, "crm/deals.csv", "ana,us,Call Marta,2027-01-21", "ana,them,Call Marta,2027-01-15")
        out = self.save(self.ana)
        self.assertIn("LOOK AT THIS", out)
        self.assertIn("D0001 Northwind: the next step was for 2027-01-15", out)
        self.assertNotIn("I0002", out)  # it does not add up either, and nobody touched it now
        self.assertNotIn("WHAT CHANGED", self.save(self.ana))

    def test_only_ours_and_what_is_gone_first(self):
        self.edit(self.ben, "crm/companies.csv", "Pilot.", "Paying.")
        self.save(self.ben)
        for n in range(20):
            self.add(self.ana, "crm/follow-ups.csv", "F01%02d,2027-01-20,ana,,Thing %d,admin,open," % (n, n))
        self.edit(self.ana, "crm/follow-ups.csv", "F0004,2027-02-20,ana,,Far away,admin,open,\n", "")
        lines = self.save(self.ana).splitlines()
        self.assertEqual("- F0004 Far away, REMOVED", lines[lines.index("WHAT CHANGED") + 1])
        self.assertIn("  and 9 more rows", lines)
        self.assertNotIn("Paying", "".join(lines))

    def test_what_the_scripts_write_by_themselves_is_not_a_change(self):
        self.edit(self.ana, "crm/deals.csv", "lead,,ana,us", "quote,900,ana,us")
        out = self.save(self.ana)
        self.assertIn("- D0001", out)
        self.assertNotIn("M0001", out)


class History(Two):
    def rows(self):
        return self.text(self.ana, "crm/stage-history.csv").splitlines()[1:]

    def test_a_deal_that_changes_stage_is_written_down_once(self):
        self.edit(self.ana, "crm/deals.csv", "lead,,ana,us", "quote,900,ana,us")
        self.save(self.ana)
        self.assertEqual(["M0001,2027-01-20,D0001,lead,quote,ana"], self.rows())
        self.add(self.ana, "crm/deals.csv", "D0002,C0002,New one,quote,5,ana,us,Call,2027-01-21,,,2027-01-20")
        self.save(self.ana)
        self.assertEqual(1, len(self.rows()))  # a new deal did not come from another stage
        self.edit(self.ana, "crm/deals.csv", "quote,900,ana,us", "lead,900,ana,us")
        self.save(self.ana)
        self.assertEqual("M0002,2027-01-20,D0001,quote,lead,ana", self.rows()[-1])

    def test_a_save_that_stops_and_goes_on_does_not_repeat_it(self):
        self.edit(self.ana, "crm/deals.csv", "lead,,ana,us", "quote,900,ana,us")
        self.add(self.ana, "crm/interactions.csv", "I0009,no day,C0002,P0002,email,in,Hi,ana")
        self.assertIn("NOT SAVED", self.save(self.ana, code=1))
        self.edit(self.ana, "crm/interactions.csv", "no day", "2027-01-20")
        self.assertIn("Saved to main", self.save(self.ana))
        self.assertEqual(1, len(self.rows()))

    def test_two_people_who_move_two_deals_keep_both(self):
        self.add(self.ana, "crm/deals.csv", "D0002,C0002,Second,lead,,ana,us,Call,2027-01-21,,,2027-01-10")
        self.save(self.ana)
        self.save(self.ben)  # it brings what Ana saved
        self.edit(self.ben, "crm/deals.csv", "Second,lead", "Second,quote")
        self.save(self.ben)
        self.edit(self.ana, "crm/deals.csv", "Two units,lead", "Two units,quote")
        self.assertIn("Saved to main", self.save(self.ana))
        self.assertEqual({"D0001", "D0002"}, {r.split(",")[2] for r in self.rows()})
        self.assertEqual({"M0001", "M0002"}, {r.split(",")[0] for r in self.rows()})


class Rows(Two):
    def test_a_draft_is_corrected_in_its_place(self):
        out = self.crm("draft", "--id", "I0002", stdin="Hello Tomás.\n\nThe quote is on its way.")
        self.assertIn("I0002 has the new text", out)
        rows = [l for l in self.text(self.ana, "crm/interactions.csv").splitlines() if ",draft," in l]
        self.assertEqual(["I0002,2027-01-12,C0002,P0002,email,draft,Hello Tomás. / The quote is on its way.,ben"], rows)
        self.assertIn("NOT NOTED", self.crm("draft", "--id", "I0002", stdin="Hello [name]", code=1))
        self.assertIn("wrong-name", self.crm("draft", "--id", "I0002", stdin="Hello Marta.\n\nThe quote is on its way.", code=1))  # it is for Tomás
        self.assertIn("NOT CHANGED", self.crm("draft", "--id", "I0001", stdin="Hello", code=1))  # it was received, not written
        self.assertIn("needs --channel", self.crm("draft", "--person", "P0002", stdin="Hello", code=1))
        self.assertEqual(rows, [l for l in self.text(self.ana, "crm/interactions.csv").splitlines() if ",draft," in l])

    def test_the_subject_of_a_draft_stays(self):
        self.crm("draft", "--id", "I0002", "--subject", "Your quote", stdin="Hello Tomás.")
        self.crm("draft", "--id", "I0002", stdin="Good morning, Tomás.")
        self.assertIn('"Subject: Your quote / Good morning, Tomás."', self.text(self.ana, "crm/interactions.csv"))

    def test_merge_says_first_does_later_and_can_be_undone(self):
        files = ["crm/companies.csv", "crm/people.csv", "crm/deals.csv", "crm/interactions.csv", "crm/follow-ups.csv", "crm/comments.csv"]
        self.write("crm/comments.csv", "comment_id,date,by,where,quote,comment,status\nN0001,2027-01-15,ben,C0002,,Is it the same?,open\n")
        before = [self.text(self.ana, f) for f in files]
        self.assertIn("Nothing is written yet", self.crm("merge", "C0001", "C0002"))
        self.assertEqual(before, [self.text(self.ana, f) for f in files])
        self.assertIn("C0002 is now part of C0001", self.crm("merge", "C0001", "C0002", "--write"))
        after = [self.text(self.ana, f) for f in files]
        self.assertFalse(any(l.startswith("C0002,") or ",C0002," in l for t in after for l in t.splitlines()))
        self.assertIn("; C0002,", after[0])
        self.assertEqual("OK\n", run(self.ana, sys.executable, "scripts/validate.py"))
        self.crm("undo")
        self.assertEqual(before, [self.text(self.ana, f) for f in files])
        self.assertIn("same row", self.crm("merge", "C0001", "C0001", code=1))
        self.assertIn("There is no C0009", self.crm("merge", "C0001", "C0009", code=1))

    def test_a_correction_is_answered_and_closed(self):
        self.write("crm/comments.csv", "comment_id,date,by,where,quote,comment,status\nN0001,2027-01-15,ben,C0002,,It is Tomas with an accent,open\nN0002,2027-01-15,ben,C0002,,Hm,open\nN0003,2027-01-15,ben,C0002,,Wrong,open\n")
        self.assertIn("N0001, of Ben", self.crm("answer", "N0001", "Corrected in people.csv", "--by", "agent"))
        self.crm("answer", "N0002", "What do you mean?", "--by", "ana", "--ask")
        self.crm("answer", "N0003", "It was right", "--by", "agent", "--dropped")
        self.assertEqual(["comment_id,date,by,where,quote,comment,status,answer,answered_by,answered_on",
                          "N0001,2027-01-15,ben,C0002,,It is Tomas with an accent,done,Corrected in people.csv,agent,2027-01-20",
                          "N0002,2027-01-15,ben,C0002,,Hm,open,What do you mean?,ana,2027-01-20",
                          "N0003,2027-01-15,ben,C0002,,Wrong,dropped,It was right,agent,2027-01-20"], self.text(self.ana, "crm/comments.csv").splitlines())
        self.assertEqual("OK\n", run(self.ana, sys.executable, "scripts/validate.py"))
        self.crm("answer", "N0009", "x", "--by", "agent", code=1)

    def write(self, path, text):
        with open(os.path.join(self.ana, path), "w", encoding="utf-8") as f:
            f.write(text)


class Old(Two):
    def expire(self, *args):
        return run(self.ana, sys.executable, "scripts/expire.py", *args)

    def test_what_is_old_leaves_and_what_was_promised_is_asked(self):
        for row in ("F0101,2027-01-02,ana,,Tidy the shelf,admin,open,", "F0102,2027-01-02,ana,C0001,Send the price,email,open,",
                    "F0103,2027-01-03,ana,,Look at the van,admin,open,from ben", "F0104,2027-01-07,ana,,Not old yet,admin,open,",
                    "F0105,2027-01-02,ana,C0001,They send the plan,email,waiting,"):
            self.add(self.ana, "crm/follow-ups.csv", row)
        before = [self.text(self.ana, f) for f in ("crm/follow-ups.csv", "crm/interactions.csv")]
        said = self.expire()
        self.assertIn("F0101 leaves the list of Ana", said)
        self.assertIn("Nothing is written yet", said)
        self.assertEqual(before, [self.text(self.ana, f) for f in ("crm/follow-ups.csv", "crm/interactions.csv")])
        self.expire("--write")
        now = self.text(self.ana, "crm/follow-ups.csv")
        self.assertIn("F0101,2027-01-02,ana,,Tidy the shelf,admin,dropped,expired 2027-01-20", now)
        for kept in ("F0102,2027-01-02,ana,C0001,Send the price,email,open,", "F0103,2027-01-03,ana,,Look at the van,admin,open,from ben", "F0104,2027-01-07,ana,,Not old yet,admin,open,", "F0105,2027-01-02,ana,C0001,They send the plan,email,waiting,"):
            self.assertIn(kept, now)
        self.assertEqual(1, now.count("Say a new day, done or drop for 2 old promises: F0102 Send the price (2027-01-02); F0103"))
        self.assertIn("I0002,2027-01-12,C0002,P0002,email,draft,Asked about the export,ben,2027-01-20", self.text(self.ana, "crm/interactions.csv"))
        self.assertNotIn("I0002", self.crm("check"))
        self.assertEqual("OK\n", run(self.ana, sys.executable, "scripts/validate.py"))
        self.assertEqual("Nothing old.\n", self.expire("--write"))  # it does not ask twice
        self.crm("done", "F0102")
        self.assertIn("1 old promise: F0103", self.expire("--write"))
        self.crm("done", "F0103")
        self.assertIn("is answered", self.expire("--write"))
        self.assertNotRegex(self.text(self.ana, "crm/follow-ups.csv"), "Say a new day.*,open,")

    def test_an_old_draft_can_still_go(self):
        self.expire("--write")
        self.crm("sent", "I0002")
        self.assertIn("I0002,2027-01-20,C0002,P0002,email,out,Asked about the export,ben,\n", self.text(self.ana, "crm/interactions.csv"))


class Mailbox(Two):
    def setUp(self):
        Two.setUp(self)
        self.edit(self.ana, "crm/people.csv", "C0001,Owner,,", "C0001,Owner,marta@northwind.test,")
        self.edit(self.ana, "crm/people.csv", "C0002,Buyer,,", "C0002,Buyer,Tomas.Pena@kestrel.test,")
        self.edit(self.ana, "crm/people.csv", "C0002,Owner,,", "C0002,Owner,marta.ruiz@gmail.test,")
        self.edit(self.ana, "crm/interactions.csv", "Asked about the export", "Subject: The export / Hello Tomás")

    def found(self, *more):
        m = lambda i, sender, to, subject, said="", **x: {"id": i, "date": "2027-01-19", "from": sender, "to": to, "subject": subject, "said": said, **x}
        return [m("a", "Marta <Marta@Northwind.test>", ["ana@example.com"], "The price", "She takes both"),
                m("b", "ana@example.com", ["tomas.pena@kestrel.test"], "Re: hello"), m("c", "ana@example.com", ["Tomás <tomas.pena@kestrel.test>"], "The export"),
                m("d", "accounts@kestrel.test", ["ana@example.com"], "Invoice", "They ask where to send it"), m("e", "someone@gmail.test", ["ana@example.com"], "Hi there"),
                m("f", "no-reply@northwind.test", ["ana@example.com"], "Your order"), m("g", "ben@example.com", ["ana@example.com"], "Lunch"),
                m("h", "ana@example.com", ["dentist@clinic.test"], "Friday"), m("i", "marta@northwind.test", ["ana@example.com"], "And one more thing"),
                m("j", "", ["marta@northwind.test", "ana@example.com"], "Visit", kind="event"), {**m("k", "", ["marta@northwind.test"], "Next visit", kind="event"), "date": "2027-02-03"}, *more]

    def capture(self, found, *args, code=0):
        return run(self.ana, sys.executable, "scripts/capture.py", "-", "--by", "ana", *args, stdin=json.dumps(found), code=code)

    def log(self):
        return self.text(self.ana, "crm/interactions.csv").splitlines()

    def test_each_message_finds_its_person_once(self):
        before = self.log()
        said = self.capture(self.found())
        self.assertIn("Nothing is written yet", said)
        self.assertEqual(before, self.log())
        said = self.capture(self.found(), "--write")
        rows = self.log()
        self.assertEqual(before[0] + ",source", rows[0])
        self.assertIn("I0002,2027-01-19,C0002,P0002,email,out,Subject: The export / Hello Tomás,ben,mail:c", rows)  # the draft went out
        self.assertIn("I0003,2027-01-19,C0001,P0001,email,in,The price. She takes both,ana,mail:a", rows)
        self.assertIn("I0005,2027-01-19,C0002,,email,in,Invoice. They ask where to send it,ana,mail:d", rows)
        self.assertIn("I0006,2027-01-19,C0001,P0001,meeting,both,Visit,ana,event:j", rows)
        self.assertIn("I0004,2027-01-19,C0002,P0002,email,out,Re: hello,ana,mail:b", rows)
        self.assertEqual(7, len(rows))
        self.assertIn("accounts@kestrel.test is not in people.csv", said)
        self.assertRegex(said, "NEW wrote.*\n- someone@gmail.test wrote: «Hi there»")
        self.assertRegex(said, "NOT NOTED.*\n- «And one more thing», from P0001")
        self.assertIn("- «Next visit» on 2027-02-03, with P0001", said)
        self.assertIn("F0005 waited for them", said)
        self.assertIn("Left out: 3", said)
        self.assertNotIn("dentist", said)
        self.assertEqual("OK\n", run(self.ana, sys.executable, "scripts/validate.py"))
        again = self.capture(self.found(), "--write")
        self.assertEqual(rows, self.log())
        self.assertIn("«The price» is already I0003", again)

    def test_another_message_to_who_has_a_draft_is_a_question(self):
        said = self.capture(self.found()[1:2], "--write")
        self.assertIn("Is it I0002, which waits as a draft?", said)
        self.assertEqual(3, len(self.log()))

    def test_one_undo_takes_all_of_it_back(self):
        before = [l + "," for l in self.log()]
        self.capture(self.found(), "--write")
        self.crm("undo")
        self.assertEqual(before[1:], self.log()[1:])

    def test_what_a_person_noted_by_hand_is_not_noted_again(self):
        self.crm("log", "--person", "P0001", "--channel", "email", "--direction", "in", "--by", "ana", "--date", "2027-01-19", "She says yes to both")
        self.assertIn("is already I0003, noted by hand", self.capture(self.found()[:1], "--write"))
        self.assertEqual(4, len(self.log()))
        self.assertTrue(self.log()[-1].endswith("She says yes to both,ana,mail:a"))

    def test_the_body_does_not_come_in_and_a_shared_address_is_asked(self):
        self.assertIn("NOTHING NOTED", self.capture([{**self.found()[0], "said": "word " * 80}], "--write", code=1))
        self.edit(self.ana, "crm/people.csv", "marta.ruiz@gmail.test", "m@northwind.test")
        self.assertIn("could be of C0001 or C0002", self.capture([{**self.found()[0], "from": "x@northwind.test"}]))
        self.assertIn("It has to be a list", self.capture({"id": 1}, code=1))


if __name__ == "__main__":
    unittest.main()
