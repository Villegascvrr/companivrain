"""scripts/import_chats.py with small invented exports. Run with: python3 -m unittest discover -s tests"""
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import import_chats as chats  # noqa: E402

ENV = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1", "GIT_CONFIG_GLOBAL": os.devnull, "BRAIN_TODAY": "2027-01-20", "PYTHONIOENCODING": "utf-8"}
CARD, KEY = "4242 4242 4242 4242", "sk-" + "a1B2" * 8


def said(role, text, when=1767225600, **more):
    return {"author": {"role": role}, "create_time": when, "content": {"content_type": "text", "parts": [text]}, **more}


def node(parent, message=None):
    return {"parent": parent, "message": message}


def chatgpt(key="aaaa1111-0000", title="Price of the chair", **more):
    """A question asked twice. The version on screen is the second one."""
    return {"id": key, "conversation_id": key, "title": title, "create_time": 1767225600.5, "update_time": 1767312000.0,
            "current_node": "a2", "gizmo_id": "g-p-68abcdef1234", "mapping": {
                "root": node(None), "sys": node("root", said("system", "You are helpful")),
                "u1": node("sys", said("user", "How much for one? OLD VERSION")), "a1": node("u1", said("assistant", "OLD ANSWER")),
                "u2": node("sys", said("user", "How much for six?")),
                "t": node("u2", said("tool", "search results")),
                "th": node("t", {"author": {"role": "assistant"}, "content": {"content_type": "thoughts", "thoughts": []}}),
                "a2": node("th", said("assistant", "8,400 \ue200cite\ue202turn0search1\ue201and \ue200entity\ue202[\"place\",\"Vigo\",0]\ue201"))}, **more}


def claude(key="bbbb2222-0000", **more):
    block = lambda t: [{"type": "text", "text": t}]
    return {"uuid": key, "name": "Oak chair", "created_at": "2026-05-02T08:10:00.123456Z", "updated_at": "2026-05-03T09:00:00Z", "chat_messages": [
        {"uuid": "m1", "parent_message_uuid": "00000000-0000-4000-8000-000000000000", "sender": "human", "text": "", "content": block("Which chair?"),
         "created_at": "2026-05-02T08:10:00Z", "attachments": [{"file_name": "tests.txt", "extracted_content": "steel 9 weeks"}],
         "files": [{"file_name": "tests.txt"}, {"file_name": "photo.png"}]},
        {"uuid": "m2", "parent_message_uuid": "m1", "sender": "assistant", "created_at": "2026-05-02T08:11:00Z", "content": block("REPLACED ANSWER")},
        {"uuid": "m3", "parent_message_uuid": "m1", "sender": "assistant", "created_at": "2026-05-02T08:12:00Z", "text": "ignored", "content": [
            {"type": "thinking", "thinking": "hmm"}, *block("The one with a steel guard."),
            {"type": "tool_use", "name": "artifacts", "input": {"command": "create", "title": "Test plan", "content": "```\nweek 1\n```"}},
            {"type": "tool_result", "content": []}]}], **more}


class Import(unittest.TestCase):
    def setUp(self):
        self.box = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.box, True)
        self.brain = os.path.join(self.box, "brain")
        shutil.copytree(os.path.join(ROOT, "scripts"), os.path.join(self.brain, "scripts"), ignore=shutil.ignore_patterns("__pycache__"))
        self.put("brain/brain.json", json.dumps({"company": "Test", "people": [{"id": "ana", "name": "Ana", "email": "a@example.com"}], "stages": []}))
        sys.path.insert(0, os.path.join(self.brain, "scripts"))
        from validate import COLUMNS
        for t, columns in COLUMNS.items():
            self.put("brain/" + t, columns + "\n")
        self.put("brain/STATE.md", "---\ntitle: State\nupdated: 2027-01-20\nsource: test\nstatus: live\n---\n")
        self.put("brain/playbooks/guard.json", "[]")
        subprocess.run(["git", "init", "-q"], cwd=self.brain, env=ENV, check=True)

    def put(self, path, text):
        full = os.path.join(self.box, path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8") as f:
            f.write(text if isinstance(text, str) else json.dumps(text))
        return full

    def zip(self, name, files):
        full = os.path.join(self.box, name)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with zipfile.ZipFile(full, "w", zipfile.ZIP_DEFLATED) as z:
            for path, data in files.items():
                z.writestr(path, data if isinstance(data, (str, bytes)) else json.dumps(data))
        return full

    def run_it(self, *args, code=0):
        r = subprocess.run([sys.executable, "scripts/import_chats.py", *args], cwd=self.brain, env=ENV, capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(r.returncode, code, r.stdout + r.stderr)
        return r.stdout + r.stderr

    def taken(self, *args):
        self.run_it("take", *args)
        found = []
        for folder, _, names in os.walk(os.path.join(self.brain, "archive")):
            for n in sorted(names):
                with open(os.path.join(folder, n), encoding="utf-8") as f:
                    found.append((os.path.relpath(os.path.join(folder, n), self.brain).replace(os.sep, "/"), f.read()))
        return found

    def valid(self):
        r = subprocess.run([sys.executable, "scripts/validate.py"], cwd=self.brain, env=ENV, capture_output=True, text=True)
        self.assertEqual(r.stdout.strip(), "OK", r.stderr)

    def test_chatgpt_follows_the_version_on_screen(self):
        out = self.run_it("show", self.put("conversations.json", [chatgpt()]), "aaaa1111")
        self.assertIn("How much for six?", out)
        self.assertIn("8,400 and Vigo", out)
        self.assertNotIn("OLD", out.split("Not here")[1].split("\n", 1)[1])
        self.assertIn("2 messages from versions", out)
        self.assertIn("2 steps of tools", out)
        self.assertNotIn("You are helpful", out)

    def test_chatgpt_without_current_node_or_with_children_only(self):
        for change in ({"current_node": None}, {"current_node": "gone"}):
            c = chatgpt(**change)
            c["mapping"]["a2"]["message"]["create_time"] = 1767225999
            self.assertEqual([t[0] for t in chats.conversation(c)["turns"]], ["user", "assistant"])
        c = chatgpt()
        for k, n in c["mapping"].items():
            n["children"] = [j for j, m in c["mapping"].items() if m.get("parent") == k]
        for n in c["mapping"].values():
            del n["parent"]
        self.assertEqual(len(chats.conversation(c)["turns"]), 2)
        c = chatgpt()
        c["mapping"]["root"]["parent"] = "a2"  # a loop
        self.assertEqual(len(chats.conversation(c)["turns"]), 2)

    def test_claude_takes_the_newest_version_and_the_documents(self):
        out = self.run_it("show", self.put("conversations.json", [claude()]), "bbbb2222")
        self.assertIn("steel guard", out)
        self.assertIn("**Document: Test plan**", out)
        self.assertIn("steel 9 weeks", out)
        self.assertIn("photo.png, not in the export", out)
        self.assertNotIn("tests.txt, not in the export", out)
        self.assertNotIn("REPLACED", out)
        self.assertNotIn("hmm", out)

    def test_claude_without_parents_keeps_the_order_of_the_file(self):
        c = claude()
        for m in c["chat_messages"]:
            m.pop("parent_message_uuid")
        self.assertEqual(len(chats.conversation(c)["turns"]), 3)
        c["chat_messages"] = [{"sender": "human", "text": "Only text", "content": []}]
        self.assertEqual(chats.conversation(c)["turns"][0][2], "Only text")

    def test_fields_that_are_missing_or_strange(self):
        odd = [{}, None, 7, {"mapping": {}}, {"mapping": {"a": None, "b": {"message": None}}}, {"chat_messages": [None, {}]}, {"title": "no shape"},
               {"mapping": {"a": {"message": {"content": {"parts": [None, 3, {"text": "I am here"}]}, "author": {"role": "user"}, "create_time": "x"}}}},
               {"chat_messages": [{"sender": "human", "content": "text", "text": None, "files": None}], "name": None, "created_at": "never"}]
        out = self.run_it("list", self.put("conversations.json", odd))
        self.assertIn("2 of 5 conversations", out)
        self.assertIn("3 are empty", out)
        self.assertIn("2 items had a shape", out)
        self.assertIn("no date", out)

    def test_split_files_zips_and_folders(self):
        parts = {"conversations-%03d.json" % i: [chatgpt("%08d-x" % i, "Number %d" % i)] for i in range(12)}
        whole = self.zip("a/export.zip", {**parts, "user.json": {}, "conversation_asset_file_names.json": {"x": "y"},
                                        "shared_conversations.json": [{"id": "no"}], "__MACOSX/._conversations.json": "no"})
        self.assertIn("12 of 12", self.run_it("list", whole))
        with open(whole, "rb") as f:
            nested = self.zip("b/privacy.zip", {"Conversations__1.zip": f.read(), "Files__1.zip": self.empty_zip()})
        self.assertIn("12 of 12", self.run_it("list", nested))
        self.assertIn("12 of 12", self.run_it("list", os.path.join(self.box, "a")))
        with zipfile.ZipFile(whole) as z:
            z.extractall(os.path.join(self.box, "a", "unzipped"))
        self.assertIn("12 of 12", self.run_it("list", os.path.join(self.box, "a")))  # the same ones twice count once

    def empty_zip(self):
        b = io.BytesIO()
        zipfile.ZipFile(b, "w").close()
        return b.getvalue()

    def test_filters(self):
        path = self.put("conversations.json", [chatgpt(), chatgpt("cccc3333-0000", "Lunch", update_time=1700000000), claude()])
        self.assertIn("1 of 3", self.run_it("list", path, "--find", "OAK CHAIR"))
        self.assertIn("(1 times)", self.run_it("list", path, "--find", "steel 9"))
        out = self.run_it("list", path, "--since", "2026-01-01")
        self.assertIn("2 of 3", out)
        self.assertNotIn("Lunch", out)
        self.assertLess(out.index("bbbb2222"), out.index("aaaa1111"))
        self.assertIn("[project 68abcdef]", out)

    def test_a_long_list_says_how_to_see_the_rest(self):
        path = self.put("conversations.json", [chatgpt("%08d-x" % i, "A title that is rather long, number %d" % i) for i in range(400)])
        first = self.run_it("list", path, "--find", "six")
        self.assertLess(len(first), 9500)
        pages = int(re.search(r"Page 1 of (\d+)", first).group(1))
        self.assertIn("same command with --page 2", first)
        seen = set()
        for p in range(1, pages + 1):
            seen |= set(re.findall(r"^\d{8}(?=  )", self.run_it("list", path, "--find", "six", "--page", str(p)), re.M))
        self.assertEqual(len(seen), 400)

    def test_projects_and_memory(self):
        project = {"uuid": "dddd4444-0000", "name": "Carnicerías Manolo", "prompt_template": "Answer in English", "created_at": "2026-04-01T00:00:00Z",
                   "docs": [{"filename": "prices.md", "content": "1,400 per chair"}, {"filename": "scan.pdf"}]}
        for name, data in (("projects.json", [project]), ("projects/dddd4444-0000.json", project)):
            path = self.zip("claude.zip", {"conversations.json": [claude()], name: data, "users.json": [{"uuid": "u"}],
                                          "memories.json": [{"conversations_memory": "They sell chairs", "project_memories": {"dddd4444": "Two restaurants"}, "account_uuid": "HIDE"}]})
            self.assertIn("also has projects and a memory", self.run_it("list", path))
            out = self.run_it("list", path, "--projects")
            self.assertIn("dddd4444", out)
            self.assertIn("memory-memories", out)
            out = self.run_it("show", path, "dddd4444")
            for text in ("Answer in English", "1,400 per chair", "its text is not in the export"):
                self.assertIn(text, out)
            out = self.run_it("show", path, "memory-memories")
            self.assertIn("They sell chairs", out)
            self.assertIn("Two restaurants", out)
            self.assertNotIn("HIDE", out)

    def test_take_writes_files_that_the_check_accepts(self):
        c = chatgpt(title='Yes: "a\ntitle" ' + KEY)
        c["mapping"]["u2"]["message"]["content"]["parts"] = [
            "See [this](notes/nowhere.md) and [that](https://example.com)\n<<<<<<< HEAD\n```js\nlist[i](x)\n```\n" + KEY + "\nhalf an emoji \ud83d"]
        path = self.put("conversations.json", [c, claude()])
        found = self.taken(path, "aaaa1111", "bbbb2222", "--topic", "Prices & Péople")
        self.assertEqual(len(found), 2)
        name, text = next(f for f in found if "chatgpt" in f[0])
        self.assertTrue(name.startswith("archive/prices-people/2026-01-02-chatgpt-yes-a-title"), name)
        self.assertNotIn(KEY, name + text)
        self.assertIn("status: archived", text)
        self.assertIn("updated: 2026-01-02", text)
        self.assertIn("list[i](x)", text)
        self.assertIn("2 things that looked like", text)
        self.valid()
        self.assertIn("already there", self.run_it("take", path, "aaaa1111", "--topic", "Prices & Péople"))

    def test_an_id_that_fits_two_is_refused(self):
        path = self.put("conversations.json", [chatgpt("eeee5555-1"), chatgpt("eeee5555-2")])
        self.assertIn("eeee5555-1", self.run_it("list", path))
        self.assertIn("there are 2", self.run_it("show", path, "eeee5555", code=1))
        self.assertIn("not in this export", self.run_it("take", path, "ffffffff", "--topic", "x", code=1))
        self.assertFalse(os.path.exists(os.path.join(self.brain, "archive")))

    def test_files_that_are_broken(self):
        text = json.dumps([chatgpt("aaaa0001-x"), chatgpt("aaaa0002-x")])
        out = self.run_it("list", self.put("conversations.json", text[:-300]))
        self.assertIn("1 of 1", out)
        self.assertIn("Download it again", out)
        self.assertIn("not a complete zip", self.run_it("list", self.put("half.zip", "PK nothing"), code=1))
        self.assertIn("manifest.json", self.run_it("list", self.zip("other.zip", {"manifest.json": {}}), code=1))
        self.assertIn("nothing at", self.run_it("list", "/not/here.zip", code=1))

    def test_items_bigger_than_what_is_read_at_a_time(self):
        items = [{"id": i, "text": "x" * (10 * i)} for i in range(60)]
        old, chats.CHUNK = chats.CHUNK, 16
        try:
            for data in (json.dumps(items), json.dumps(items, indent=2), "\ufeff" + json.dumps(items)):
                self.assertEqual(list(chats.elements(io.BytesIO(data.encode()), "test")), items)
            self.assertEqual(list(chats.elements(io.BytesIO(b"[]"), "test")), [])
            self.assertEqual(list(chats.elements(io.BytesIO(json.dumps({"conversations": items}).encode()), "test")), items)
        finally:
            chats.CHUNK = old

    def test_secrets_go_and_sentences_stay(self):
        for secret in (KEY, CARD, "password: horsebattery", "The password is hunter22", "Contraseña: Vigo_2026!", "API key: 9f8e7d6c5b4a39281706", "PIN: 4821",
                       "CLIENT_SECRET=abc123def456ghi789", "https://ana:" + "s3cret@example.com/x", "Authorization: Bearer abcdefghij0123456789",
                       "-----BEGIN RSA " + "PRIVATE KEY-----\nMIIabc\n-----END RSA PRIVATE KEY-----", "sk_" + "live_" + "a1b2c3d4e5f6", "3782 822463 10005"):
            text, count = chats.redact("Before " + secret + " after")
            self.assertEqual(count, 1, secret + " -> " + text)
            self.assertTrue(text.startswith("Before ") and text.endswith(" after"), text)
        for fine in ("The password is the weak point", "A token is a unit of text", "password: string", "The key is to call before noon", "+353 89 011 0123 456 7",
                     "Order 4242 4242 4242 4241", "token = get_token()", "the price is 1400", "Our secret is that we call", "The key: talk to chefs"):
            self.assertEqual(chats.redact(fine), (fine, 0))


@unittest.skipUnless(os.path.exists(os.path.join(ROOT, "web/src/site/prompts.json")), "only in the repository of the public page")
class Prompts(unittest.TestCase):
    def test_the_page_shows_the_same_prompts_as_the_files(self):
        r = subprocess.run([sys.executable, os.path.join(ROOT, "web/tools/prompts.py"), "--check"], env=ENV, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


if __name__ == "__main__":
    unittest.main()
