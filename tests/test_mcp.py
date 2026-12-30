"""scripts/mcp.py as another program sees it: lines of JSON by its standard input and output, and nothing else."""
import json
import subprocess
import sys
import unittest

import test_brain
from test_brain import ENV, run


class Mcp(unittest.TestCase):
    setUp = test_brain.Brain.setUp
    for name in ("sign", "save", "text"):
        locals()[name] = getattr(test_brain.Brain, name)
    del name

    def talk(self, *messages, write=True, code=0):
        """What it answers to these messages, by id. A text goes as it is."""
        lines = "".join((m if isinstance(m, str) else json.dumps({"jsonrpc": "2.0", **m}, ensure_ascii=False)) + "\n" for m in messages)
        r = subprocess.run([sys.executable, "scripts/mcp.py", *(["--write", "ana"] if write else [])], cwd=self.ana, env=ENV, input=lines,
                           capture_output=True, text=True, encoding="utf-8", timeout=100)
        self.assertEqual((code, ""), (r.returncode, r.stderr))
        return {m["id"]: m for m in map(json.loads, r.stdout.splitlines())}

    def calls(self, *calls, **how):
        """[(text, whether it is an error)] of each (tool, arguments)."""
        said = self.talk(*({"id": i, "method": "tools/call", "params": {"name": n, "arguments": a}} for i, (n, a) in enumerate(calls)), **how)
        return [(said[i]["result"]["content"][0]["text"], said[i]["result"]["isError"]) for i in range(len(calls))]

    def test_the_protocol(self):
        said = self.talk({"id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}}},
                         {"method": "notifications/initialized"}, {"id": "two", "method": "ping"}, {"id": 3, "method": "tools/list"},
                         {"id": 4, "method": "resources/list"}, "this is not JSON", {"id": 5, "method": "tools/call", "params": {"name": "rm", "arguments": {}}},
                         {"id": 6, "method": "initialize", "params": {"protocolVersion": "1999-01-01"}})
        self.assertEqual({1, "two", 3, 4, None, 5, 6}, set(said))  # a notification has no answer
        self.assertEqual("2025-06-18", said[1]["result"]["protocolVersion"])
        self.assertEqual("2025-11-25", said[6]["result"]["protocolVersion"])  # it says the one it knows
        self.assertIn("tools", said[1]["result"]["capabilities"])
        self.assertEqual({}, said["two"]["result"])
        self.assertEqual([-32601, -32700, -32602], [said[i]["error"]["code"] for i in (4, None, 5)])
        for tool in said[3]["result"]["tools"]:
            self.assertLessEqual(set(tool["inputSchema"]["required"]), set(tool["inputSchema"]["properties"]))

    def test_it_only_looks_unless_a_person_says_so(self):
        before = run(self.ana, "git", "status", "--porcelain")
        said = self.talk({"id": 1, "method": "tools/list"}, {"id": 2, "method": "tools/call", "params": {"name": "close_follow_up", "arguments": {"id": "F0001"}}}, write=False)
        self.assertEqual({"find", "show", "follow_ups"}, {t["name"] for t in said[1]["result"]["tools"]})
        self.assertIn("--write", said[2]["error"]["message"])
        (found, _), (page, _), (due, _) = self.calls(("find", {"query": "Peña"}), ("show", {"who": "Northwind"}), ("follow_ups", {"owner": "ana", "days": 1}), write=False)
        self.assertIn("P0002 Tomás Peña", found)
        self.assertIn("DEAL D0001", page)
        self.assertIn("Send the quote", due)
        self.assertNotIn("Far away", due)
        self.assertEqual(before, run(self.ana, "git", "status", "--porcelain"))
        self.assertIn("Nobody has the id", run(self.ana, "python3", "scripts/mcp.py", "--write", "nobody", code=1))

    def test_an_argument_that_is_too_long_is_refused_and_it_goes_on(self):
        (long, bad), (note, worse), (found, fine) = self.calls(("find", {"query": "a" * 200000}), ("log", {"who": "Northwind", "channel": "note", "direction": "in", "text": "é" * 200000}), ("find", {"query": "Peña"}))
        self.assertEqual((True, True, False), (bad, worse, fine))
        self.assertIn("query has 200000 letters, and 20000 is the most", long)
        self.assertIn("text has 200000 letters", note)
        self.assertIn("P0002", found)

    def test_it_writes_with_the_same_checks(self):
        said = self.calls(
            ("log", {"who": "Northwind", "channel": "call", "direction": "in", "text": "They want six"}),
            ("move", {"deal": "D0001", "stage": "Quote"}),
            ("move", {"deal": "D0001", "stage": "Quote", "value": "900", "decides": "Marta", "date": "2027-02-01", "next": "--by=ben"}),
            ("add_follow_up", {"owner": "ben", "what": "Order the anchors", "on": "2027-01-22", "company": "Kestrel"}),
            ("close_follow_up", {"id": "F0001"}),
            ("draft", {"who": "P0002", "channel": "email", "text": "Hello Tomás,\n\nShall we talk on Friday about the export?\n\nAna", "subject": "The export"}),
            ("draft", {"who": "P0002", "channel": "email", "text": "Hello {{name}}, shall we talk?"}),
            ("log", {"who": "Marta", "channel": "call", "direction": "in", "text": "Which one?"}))
        self.assertEqual([False, True, False, False, False, False, True, True], [bad for _, bad in said], said)
        self.assertIn("needs", said[1][0])
        self.assertIn("Use the id", said[7][0])
        log = self.text(self.ana, "crm/interactions.csv")
        self.assertIn("call,in,They want six,ana", log)
        self.assertEqual(1, log.count("Subject: The export"))
        self.assertNotIn("{{name}}", log)
        self.assertIn("quote,900,ana,us,--by=ben,2027-02-01,Marta", self.text(self.ana, "crm/deals.csv"))  # a value is never an option
        self.assertIn("Order the anchors", self.text(self.ana, "crm/follow-ups.csv"))
        self.assertIn("F0001,2027-01-15,ana,C0001,Send the quote,email,done", self.text(self.ana, "crm/follow-ups.csv"))
        self.assertIn("OK", run(self.ana, "python3", "scripts/validate.py"))
        run(self.ana, "python3", "scripts/crm.py", "undo")  # what it did can be taken back
        self.assertNotIn("Subject: The export", self.text(self.ana, "crm/interactions.csv"))

    def test_what_is_badly_asked(self):
        said = self.calls(("find", {}), ("find", {"query": 5}), ("find", {"query": "x", "file": "/etc/passwd"}), ("follow_ups", {"days": True}), ("follow_ups", {"owner": "--help"}),
                          ("log", {"who": "Northwind", "channel": "pigeon", "direction": "in", "text": "Coo"}),
                          ("log", {"who": "Northwind", "channel": "call", "direction": "draft", "text": "Hi"}))
        self.assertEqual([True] * 4, [bad for _, bad in said[:4]])
        self.assertEqual([True, True], [bad for _, bad in said[5:]])
        self.assertIn("There is no channel", said[5][0])
        self.assertEqual("", run(self.ana, "git", "status", "--porcelain", "crm"))


if __name__ == "__main__":
    unittest.main()
