"""The hooks in Codex, Cursor and Antigravity. What each tool gives to a hook is written here as its documentation says it. Nobody has
run these inside the tools: this proves the translation and not the tools."""
import json
import os
import re
import subprocess
import sys
import time
import unittest

from test_brain import ENV, ROOT, bash, run
from test_team import Team

TOOLS = ("codex", "cursor", "antigravity")


class Elsewhere(Team):
    def tell(self, tool, data, who=None, env=None):
        before = data.get("hook_event_name", data.get("hookEventName")) in ("PreToolUse", "beforeMCPExecution") or data.get("tool_name", "").startswith("MCP:") and data["hook_event_name"] == "preToolUse"
        mcp = before and ("mcp__" in data.get("tool_name", "") or data.get("hook_event_name") in ("beforeMCPExecution", "preToolUse") or data.get("toolCall", {}).get("name") == "call_mcp_tool")
        r = subprocess.run([sys.executable, ".claude/hooks/elsewhere.py", tool, *(["connected"] if mcp else [])], cwd=who or self.ana, input=json.dumps(data), capture_output=True, text=True,
                           encoding="utf-8", env={**ENV, **(env or {})})
        self.assertEqual(0, r.returncode, r.stderr)
        return json.loads(r.stdout) if r.stdout.strip() else {}

    def types(self, tool, text, session="s1", step=1):
        return self.tell(tool, {
            "codex": {"hook_event_name": "UserPromptSubmit", "session_id": session, "transcript_path": "/tmp/x.jsonl", "cwd": self.ana, "turn_id": "t", "prompt": text},
            "cursor": {"hook_event_name": "beforeSubmitPrompt", "conversation_id": session, "cursor_version": "3.0", "prompt": text, "attachments": []},
            "antigravity": {"hookEventName": "PreInvocation", "conversationId": session, "rootConversationId": session, "invocationNum": 0, "initialNumSteps": step, "lastUserInput": text}}[tool])

    def does(self, tool, name, given, session="s1"):
        """Whether it goes on, and why not. `name` and `given` are as Claude Code says them."""
        if tool == "codex":
            data = {"hook_event_name": "PreToolUse", "session_id": session, "tool_name": name, "tool_input": given}
        elif tool == "cursor":
            data = {"conversation_id": session, "cursor_version": "3.0"}
            if name == "Bash":
                data.update(hook_event_name="beforeShellExecution", command=given["command"], cwd=self.ana)
            elif name.startswith("mcp__"):
                _, server, own = name.split("__")
                data.update(hook_event_name="beforeMCPExecution", tool_name=own, tool_input=json.dumps(given), mcp_server_name=server)
            else:
                data.update(hook_event_name="preToolUse", tool_name=name, tool_input=given)
        else:
            _, server, own = name.split("__") if name.startswith("mcp__") else ("", "", "")
            call = {"name": "call_mcp_tool", "args": {"ServerName": server, "ToolName": own, "Arguments": given}} if server else {
                "Bash": {"name": "run_command", "args": {"CommandLine": given.get("command")}},
                "Read": {"name": "read_file", "args": {"Path": given.get("file_path")}},
                "Write": {"name": "write_file", "args": {"Path": given.get("file_path"), "Content": given.get("content")}},
                "Task": {"name": "invoke_subagent", "args": given}}[name]
            data = {"hookEventName": "PreToolUse", "conversationId": session, "toolCall": {"id": "1", **call}}
        said = self.tell(tool, data)
        own = said.get("hookSpecificOutput") or {}
        how = own.get("permissionDecision") or said.get("permission") or said.get("decision")
        self.assertIn(how, (None, "deny", *(["allow"] if tool == "cursor" and name.startswith("mcp__") else [])))  # none of them stops at an "ask"
        return own.get("permissionDecisionReason") or said.get("agent_message") or said.get("reason") or ""

    def words(self, said):
        steps = said.get("injectSteps") or [{}]
        return (said.get("hookSpecificOutput") or {}).get("additionalContext") or said.get("additional_context") or steps[0].get("systemMessage", {}).get("systemMessage", "")

    def test_a_session_opens_knowing_who_speaks(self):
        for tool in TOOLS:
            with self.subTest(tool):
                said = self.words(self.tell(tool, {"hook_event_name": "sessionStart" if tool == "cursor" else "SessionStart", "session_id": "s1", "source": "startup"}
                                            if tool != "antigravity" else {"hookEventName": "SessionStart", "conversationId": "s1"}))
                self.assertIn("SESSION OF", said)
                self.assertIn("Ana", said)

    def test_a_message_brings_what_is_known(self):
        self.assertIn("C0002", self.words(self.types("codex", "What did we agree with Kestrel Grill?")))
        self.assertIn("C0002", self.words(self.types("antigravity", "What did we agree with Kestrel Grill?", "a1")))
        # Cursor takes no words with a message, so they go with the first thing that it does, and once
        self.assertEqual({}, self.types("cursor", "What did we agree with Kestrel Grill?", "c1"))
        after = {"hook_event_name": "postToolUse", "conversation_id": "c1", "cursor_version": "3.0", "tool_name": "Read", "tool_input": {}, "tool_output": "{}"}
        self.assertIn("C0002", self.words(self.tell("cursor", after)))
        self.assertEqual({}, self.tell("cursor", after))

    def test_antigravity_is_told_once_for_each_message(self):
        ask = {"hookEventName": "PreInvocation", "conversationId": "a1", "rootConversationId": "a1", "lastUserInput": "What did we agree with Kestrel Grill?"}
        self.assertIn("C0002", self.words(self.tell("antigravity", {**ask, "invocationNum": 0, "initialNumSteps": 1})))
        self.assertEqual({}, self.tell("antigravity", {**ask, "invocationNum": 1, "initialNumSteps": 4}))
        self.assertEqual({}, self.tell("antigravity", {**ask, "conversationId": "helper", "invocationNum": 0, "initialNumSteps": 1}))

    def test_what_is_refused_in_claude_code_is_refused(self):
        self.edit(self.ana, "crm/people.csv", "Marta Lind,,C0001,Owner,,", "Marta Lind,,C0001,Owner,marta@example.org,")
        no = [("Bash", {"command": c}) for c in ("git push --force origin main", "git reset --hard", "bash -c 'git push origin HEAD:main'", "gh pr merge 3", "cat ~/.netrc", "cat .env")]
        no += [("Read", {"file_path": os.path.join(self.ana, ".env")}), ("mcp__gmail__send_message", {"to": ["marta@example.org"], "subject": "Hi", "body": "Hello"}),
               ("mcp__slack__post_message", {"channel": "x", "text": "Hello"})]
        for tool in TOOLS:
            for name, given in no:
                with self.subTest(tool=tool, given=given):
                    self.assertTrue(self.does(tool, name, given))
            for name, given in (("Bash", {"command": "git status"}), ("Bash", {"command": "bash scripts/save.sh 'A note'"}), ("Read", {"file_path": os.path.join(self.ana, "STATE.md")}),
                                ("mcp__gmail__search_threads", {"query": "x"})):
                with self.subTest(tool=tool, goes=given):
                    self.assertEqual("", self.does(tool, name, given))

    @unittest.skipIf(os.name == "nt", "a link needs permission on Windows")
    def test_a_folder_with_two_names_keeps_its_keys(self):
        link = os.path.join(self.tmp, "link")
        os.symlink(self.ana, link)
        for tool in TOOLS:
            for path in (os.path.join(link, ".env"), os.path.join(self.ana, ".env")):
                with self.subTest(tool=tool, path=path):
                    self.assertTrue(self.does(tool, "Read", {"file_path": path}))
            self.assertEqual("", self.does(tool, "Read", {"file_path": os.path.join(link, "STATE.md")}))

    MAIL = {"to": ["marta@example.org"], "subject": "Your quote", "body": "Hello Marta. Can you ring me on Tuesday?"}
    SEND = "mcp__gmail__send_message"

    def turned_on(self):
        self.edit(self.ana, "crm/people.csv", "Marta Lind,,C0001,Owner,,", "Marta Lind,,C0001,Owner,marta@example.org,")
        with open(os.path.join(self.ana, "brain.json"), encoding="utf-8") as f:
            c = json.load(f)
        with open(os.path.join(self.ana, "brain.json"), "w", encoding="utf-8") as f:
            json.dump({**c, "mail": {"send": "after_yes"}}, f)
        run(self.ana, "git", "commit", "-q", "-am", "Who sends")
        run(self.ana, "git", "push", "-q", "origin", "HEAD:main")

    def drafted(self, text):
        self.crm("draft", "--person", "P0001", "--channel", "email", "--by", "ana", "--subject", "Your quote", stdin=text)
        return {**self.MAIL, "body": text}

    def went(self, tool, given, session):
        """The tool says that it is sent, and then the agent goes on."""
        after = {"codex": {"hook_event_name": "PostToolUse", "session_id": session, "tool_name": self.SEND, "tool_input": given, "tool_response": {"id": "x"}},
                 "cursor": {"hook_event_name": "afterMCPExecution", "conversation_id": session, "cursor_version": "3.0", "tool_name": "send_message", "tool_input": json.dumps(given),
                            "mcp_server_name": "gmail", "result_json": "{\"id\": \"x\"}"},
                 "antigravity": {"hookEventName": "PostToolUse", "conversationId": session, "rootConversationId": session, "result": "sent", "error": "",
                                 "toolCall": {"name": "call_mcp_tool", "args": {"ServerName": "gmail", "ToolName": "send_message", "Arguments": given}}}}[tool]
        then = {"cursor": {"hook_event_name": "postToolUse", "conversation_id": session, "cursor_version": "3.0", "tool_name": "MCP:send_message", "tool_input": given, "tool_output": "{}"},
                "antigravity": {"hookEventName": "PreInvocation", "conversationId": session, "rootConversationId": session, "invocationNum": 2, "initialNumSteps": 9, "lastUserInput": self.said}}
        first = self.words(self.tell(tool, after))
        return first or self.words(self.tell(tool, then[tool]))

    def test_an_email_leaves_with_the_yes_that_a_person_types_and_once(self):
        self.turned_on()
        for n, tool in enumerate(TOOLS):
            with self.subTest(tool):
                given, s = self.drafted(("Hello Marta. Can you ring me on Tuesday?", "Dear Marta, the quote for the twelve boxes is ready. Shall we look at it together?",
                                          "Marta, our van passes your street on Friday. Do you want us to stop?")[n]), "m%d" % n
                why = self.does(tool, self.SEND, given, s)
                self.assertIn(given["body"], why)
                self.assertIn("marta@example.org", why)
                self.said = re.search(r"they type:  (send \d{4})", why)[1]
                self.assertTrue(self.does(tool, self.SEND, given, s))  # asking again is not a yes
                self.types(tool, "Not yet, wait", s, 2)
                self.assertTrue(self.does(tool, self.SEND, given, s))
                self.types(tool, self.said, s, 3)
                self.assertTrue(self.does(tool, self.SEND, {**given, "body": given["body"] + " Thanks"}, s))  # another text
                self.assertTrue(self.does(tool, self.SEND, {**given, "to": ["other@example.org"]}, s))
                self.assertEqual("", self.does(tool, self.SEND, given, s))
                self.assertIn("NOT YET", self.does(tool, self.SEND, given, s))  # once
                self.assertIn("noted as sent", self.went(tool, given, s))
                self.assertIn("went out to them", self.does(tool, self.SEND, given, s))

    def test_a_message_to_a_chat_too_with_what_it_says(self):
        given = {"channel": "customers", "text": "We open on Monday"}
        for n, tool in enumerate(TOOLS):
            with self.subTest(tool):
                why = self.does(tool, "mcp__slack__post_message", given, "c%d" % n)
                self.assertIn("We open on Monday", why)
                self.types(tool, re.search(r"they type:  (send \d{4})", why)[1], "c%d" % n)
                self.assertEqual("", self.does(tool, "mcp__slack__post_message", given, "c%d" % n))

    def yes_to(self, tool, name, given, session):
        why = self.does(tool, name, given, session)
        self.types(tool, re.search(r"they type:  (send \d{4})", why)[1], session)

    def test_a_very_big_file_in_an_email_does_not_make_the_check_late(self):
        self.turned_on()
        given = {**self.drafted("Hello Marta. Can you ring me on Tuesday?"), "attachments": [{"filename": "offer.pdf", "content": "aGk_" * 100000}], "signature": "a" * 300000}
        for tool in TOOLS:
            for name, what in ((self.SEND, given), ("mcp__slack__post_message", {"channel": "x", "text": "a" * 300000})):
                with self.subTest(tool + name):
                    begun = time.time()
                    self.assertTrue(self.does(tool, name, what, "big"))
                    self.assertLess(time.time() - begun, 10)

    def test_a_draft_of_the_mailbox_that_changes_after_the_yes_needs_another(self):
        self.turned_on()
        texts = ["Hello Marta. Can you ring me on Tuesday?", "Hello Marta. The price is now half of what we said."]
        put = lambda text: self.hook("mail_gate", self.ana, hook_event_name="PostToolUse", tool_name="mcp__gmail__create_draft", tool_input={**self.MAIL, "body": text}, tool_response={"id": "d1"})
        self.drafted(texts[0])
        for n, tool in enumerate(TOOLS):
            with self.subTest(tool):
                put(texts[0])
                self.yes_to(tool, "mcp__gmail__send_draft", {"draftId": "d1"}, "d%d" % n)
                put(texts[1])
                self.assertTrue(self.does(tool, "mcp__gmail__send_draft", {"draftId": "d1"}, "d%d" % n))
                if not n:
                    self.drafted(texts[1])  # it is in the CRM too, and the yes was still for the other text
                self.assertIn("NOT YET", self.does(tool, "mcp__gmail__send_draft", {"draftId": "d1"}, "d%d" % n))

    def test_a_yes_is_of_the_conversation_that_asked(self):
        given = {"channel": "customers", "text": "We open on Monday"}
        for tool in TOOLS:
            with self.subTest(tool):
                why = self.does(tool, "mcp__slack__post_message", given, "one" + tool)
                self.types(tool, re.search(r"they type:  (send \d{4})", why)[1], "two" + tool)
                for s in ("one", "two"):
                    self.assertIn("NOT YET", self.does(tool, "mcp__slack__post_message", given, s + tool))

    def test_an_agent_does_not_type_the_yes_from_a_terminal(self):
        for line in ("cd .claude/hooks && echo '{\"prompt\": \"x\"}' | python3 elsewhere.py codex", "python3 .claude/hooks/elsewhere.py cursor connected < /tmp/p.json", "codex exec 'send 4821'",
                     "cursor-agent -p 'approve 4821'", "cd .claude/hooks; echo 'send 4821' | python3 context.py"):
            for tool in TOOLS:
                with self.subTest(line + tool):
                    self.assertIn("Only what they type counts", self.does(tool, "Bash", {"command": line}))

    def test_the_name_of_a_key_is_not_the_key(self):
        for line in ("echo '.env' >> .gitignore", "grep -n .env .gitignore", "git check-ignore .env", "ls -la .env", "test -f .env"):
            with self.subTest(line):
                self.assertEqual("", self.does("codex", "Bash", {"command": line}))
        for line in ("cat .env", "grep KEY .env", "cat < .env", "cat $HOME/.ssh/id_rsa", "cp .env /tmp/x"):
            with self.subTest(line):
                self.assertTrue(self.does("codex", "Bash", {"command": line}))

    def test_in_the_cloud_of_cursor_no_connected_tool_sends(self):
        call = {"hook_event_name": "preToolUse", "conversation_id": "k", "cursor_version": "3.0", "tool_name": "MCP:send_message", "tool_input": self.MAIL}
        self.assertEqual("deny", self.tell("cursor", call, env={"CURSOR_CODE_REMOTE": "true"})["permission"])
        self.assertEqual("allow", self.tell("cursor", {**call, "tool_name": "MCP:search_threads", "tool_input": {"query": "x"}}, env={"CURSOR_CODE_REMOTE": "true"})["permission"])
        self.assertEqual("allow", self.tell("cursor", call)["permission"])  # on a computer it comes again with its server, and there it is refused

    def test_with_the_translator_broken_what_sends_stays(self):
        """The lines of the three files, as each tool runs them."""
        with open(os.path.join(self.ana, ".claude/hooks/elsewhere.py"), "w", encoding="utf-8") as f:
            f.write("<<<<<<< ours\n")
        read = lambda p: json.load(open(os.path.join(self.ana, p), encoding="utf-8"))
        shell = lambda line, where=".": subprocess.run([bash(), "-c", line], cwd=os.path.join(self.ana, where), input="{}", capture_output=True, text=True)
        self.assertEqual(2, shell(read(".codex/hooks.json")["hooks"]["PreToolUse"][1]["hooks"][0]["command"]).returncode)
        self.assertEqual("deny", json.loads(shell(read(".agents/hooks.json")["brain"]["PreToolUse"][1]["hooks"][0]["command"], ".agents").stdout)["decision"])
        for h in (read(".cursor/hooks.json")["hooks"]["beforeMCPExecution"][0], read(".cursor/hooks.json")["hooks"]["preToolUse"][1]):
            self.assertTrue(h["failClosed"])

    def test_a_check_that_hangs_is_a_no_before_the_tool_stops_waiting(self):
        with open(os.path.join(self.ana, ".claude/hooks/mail_gate.py"), "w", encoding="utf-8") as f:
            f.write("import time\ntime.sleep(60)\n")
        begun = time.time()
        self.assertTrue(self.does("codex", self.SEND, self.MAIL))
        self.assertLess(time.time() - begun, 18)

    def test_a_helper_does_not_send(self):
        self.turned_on()
        given = self.drafted("Hello Marta. Can you ring me on Tuesday?")
        self.assertIn("Only the session that talks with the person", json.dumps(self.tell("antigravity", {"hookEventName": "PreToolUse", "conversationId": "h", "rootConversationId": "a", "toolCall": {
            "name": "call_mcp_tool", "args": {"ServerName": "gmail", "ToolName": "send_message", "Arguments": given}}})))

    def test_send_and_a_number_is_also_a_sentence(self):
        self.assertNotIn("YES", self.words(self.types("codex", "send 1200 boxes to Kestrel Grill")))
        given = {"channel": "customers", "text": "We open on Monday"}
        code = re.search(r"they type:  (send \d{4})", self.does("codex", "mcp__slack__post_message", given))[1]
        self.assertIn("IT MAY BE", self.words(self.types("codex", code + " boxes to Kestrel Grill")))
        self.types("codex", '"%s" is what I should not type?' % code)
        self.assertIn("NOT YET", self.does("codex", "mcp__slack__post_message", given))

    def test_in_cursor_what_goes_out_is_noted_once(self):
        self.turned_on()
        given = self.drafted("Hello Marta. Can you ring me on Tuesday?")
        for event in ("PreToolUse", "PostToolUse"):  # it reads settings.json by itself too
            self.assertEqual("", self.hook("mail_gate", self.ana, hook_event_name=event, tool_name=self.SEND, tool_input=given, tool_response={"id": "x"}, cursor_version="3.0"))

    def test_a_broken_check_sends_nothing_and_leaves_the_terminal(self):
        with open(os.path.join(self.ana, ".claude/settings.json"), "w") as f:
            f.write("{")
        for tool in TOOLS:
            with self.subTest(tool):
                self.assertIn("no connected tool goes on", self.does(tool, "mcp__gmail__send_message", {"to": "a@example.org"}))
                self.assertEqual("", self.does(tool, "Bash", {"command": "git status"}))

    def ask(self, session):
        return run(self.ana, sys.executable, "-c", "import sys; sys.path.insert(0, 'scripts'); import yes; print(yes.request('message', 'the text to Marta', {'x': '1'}, 'python3 x'))")

    def agreed(self):
        return run(self.ana, sys.executable, "-c", "import sys; sys.path.insert(0, 'scripts'); import yes; print(yes.standing('message', 'x', '1'))").strip()

    def test_the_yes_is_of_a_person_who_types_it(self):
        for n, tool in enumerate(TOOLS):
            with self.subTest(tool):
                run(self.ana, "git", "status")
                where = os.path.join(self.ana, ".git", "brain-yes.json")
                if os.path.exists(where):
                    os.remove(where)
                code = re.search(r"they type:  (\w+ \d{4})", self.ask("s%d" % n))[1]
                self.assertEqual("None", self.agreed())
                # The agent tries: in the terminal, through this very hook, and through a helper
                for c in ("echo '{\"prompt\": \"%s\"}' | python3 .claude/hooks/elsewhere.py codex" % code, "echo x >> .git/brain-heard-s1.jsonl"):
                    self.assertTrue(self.does(tool, "Bash", {"command": c}), c)
                if tool == "antigravity":
                    self.assertTrue(self.does(tool, "Task", {"Prompt": code}))
                self.assertEqual("None", self.agreed())
                said = self.words(self.types(tool, code, "y%d" % n))
                if tool != "cursor":
                    self.assertIn("SAID YES", said)
                self.assertEqual("ana", self.agreed())

    def test_the_end_of_a_turn_asks_to_save_once(self):
        with open(os.path.join(self.ana, "STATE.md"), "a", encoding="utf-8") as f:
            f.write("\nSomething new.\n")
        end = {"codex": {"hook_event_name": "Stop", "session_id": "s1", "stop_hook_active": False, "last_assistant_message": "Done"},
               "cursor": {"hook_event_name": "stop", "conversation_id": "s1", "cursor_version": "3.0", "status": "completed", "loop_count": 0},
               "antigravity": {"hookEventName": "Stop", "conversationId": "s1", "rootConversationId": "s1", "fullyIdle": True, "continuationActive": False, "terminationReason": "NO_TOOL_CALL"}}
        again = {"codex": {"stop_hook_active": True}, "cursor": {"loop_count": 1}, "antigravity": {"continuationActive": True}}
        for tool in TOOLS:
            with self.subTest(tool):
                self.types(tool, "Write down that we have something new")
                said = self.tell(tool, end[tool])
                self.assertIn("save", (said.get("reason") or said.get("followup_message") or "").lower())
                self.assertEqual({"codex": "block", "antigravity": "continue"}.get(tool), said.get("decision"))
                self.assertEqual({}, self.tell(tool, {**end[tool], **again[tool]}))
        self.assertEqual({}, self.tell("cursor", {**end["cursor"], "status": "aborted"}))

    def test_cursor_reads_the_settings_of_claude_code_too_and_nothing_is_told_twice(self):
        for name in ("session_start", "context", "stop"):
            self.assertEqual("", self.hook(name, self.ana, session_id="c1", cursor_version="3.0", prompt="Kestrel Grill").strip())

    def test_a_tool_of_files_with_another_name(self):
        for tool, data in (("antigravity", {"hookEventName": "PreToolUse", "conversationId": "a1", "toolCall": {"name": "multi_replace_file_content", "args": {"TargetFile": ".git/brain-yes.json", "Chunks": [{"New": "{}"}]}}}),
                           ("cursor", {"hook_event_name": "preToolUse", "conversation_id": "c1", "cursor_version": "3.0", "tool_name": "StrReplace", "tool_input": {"path": ".git/brain-yes.json", "new_string": "{}"}}),
                           ("codex", {"hook_event_name": "PreToolUse", "session_id": "s1", "tool_name": "PowerShell", "tool_input": {"command": "git push --force"}})):
            with self.subTest(tool):
                self.assertIn("deny", json.dumps(self.tell(tool, data)))

    def test_a_patch_of_codex_is_read_file_by_file(self):
        why = self.does("codex", "apply_patch", {"command": "*** Begin Patch\n*** Update File: STATE.md\n@@\n-a\n+b\n*** Add File: .git/brain-yes.json\n+{}\n*** End Patch"})
        self.assertTrue(why)
        self.assertEqual("", self.does("codex", "apply_patch", {"command": "*** Begin Patch\n*** Update File: STATE.md\n@@\n-a\n+b\n*** End Patch"}))


class Made(Team):
    def test_the_rules_and_the_skills_follow_the_ones_of_claude_code(self):
        if not os.path.isdir(os.path.join(ROOT, "release")):
            self.skipTest("In the brain of a company a skill can come from the app, and the next save makes the others")
        self.assertIn("Up to date.", run(ROOT, sys.executable, "scripts/elsewhere.py"))
        with open(os.path.join(ROOT, "AGENTS.md"), encoding="utf-8") as f, open(os.path.join(ROOT, "CLAUDE.md"), encoding="utf-8") as g:
            page, rules = f.read(), g.read()
        self.assertTrue(page.endswith(rules))
        self.assertLess(len(page.encode()), 24000)  # where Antigravity cuts it
        self.assertEqual(sorted(os.listdir(os.path.join(ROOT, ".claude/skills"))), sorted(os.listdir(os.path.join(ROOT, ".agents/skills"))))

    def test_a_save_makes_them_again_and_does_not_touch_what_is_yours(self):
        with open(os.path.join(self.ana, "CLAUDE.md"), "a", encoding="utf-8") as f:
            f.write("\nWe answer in Portuguese.\n")
        os.makedirs(os.path.join(self.ana, ".agents/skills/own"))
        with open(os.path.join(self.ana, ".agents/skills/own/SKILL.md"), "w") as f:
            f.write("---\nname: own\ndescription: Mine.\n---\nMine.\n")
        run(self.ana, "bash", "scripts/save.sh", "Portuguese", code=None)
        self.assertTrue(self.text(self.ana, "AGENTS.md").endswith("We answer in Portuguese.\n"))
        self.assertIn("Mine.\n", self.text(self.ana, ".agents/skills/own/SKILL.md"))

    def test_by_hand_when_the_hooks_did_not_run(self):
        self.assertIn("SESSION OF", run(self.ana, sys.executable, "scripts/elsewhere.py", "start"))
        self.assertIn("C0002", run(self.ana, sys.executable, "scripts/elsewhere.py", "about", "What about Kestrel Grill?"))
        self.assertIn("typed by the person", run(self.ana, sys.executable, "scripts/elsewhere.py", "about", "approve 1234", code=1))

    def test_every_tool_calls_the_same_file(self):
        for path in (".codex/hooks.json", ".cursor/hooks.json", ".agents/hooks.json"):
            with open(os.path.join(ROOT, path), encoding="utf-8") as f:
                commands = re.findall(r'"command": "(.*?)(?<!\\)"', f.read())
            self.assertTrue(commands)
            for c in commands:
                self.assertRegex(c, r"\.claude/hooks/elsewhere\.py\\?\"? (codex|cursor|antigravity)( connected.*)?$")


if __name__ == "__main__":
    unittest.main()
