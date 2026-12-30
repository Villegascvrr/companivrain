#!/usr/bin/env python3
"""Make web/src/site/sessions.json, the sessions that the public site plays.

The conversations are written by hand, below. Everything between them is real: each command runs on a copy of the example
company, and what the hooks and scripts print, and every changed line, is what came out.

  python3 web/tools/sessions.py
"""
import difflib
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SKIP = shutil.ignore_patterns(".git", "__pycache__", "node_modules", "web", "tests", "dist", ".github")
os.environ.pop("CLAUDE_CODE_USER_EMAIL", None)  # the people of the example are in front here, and not whoever runs this
os.environ["BRAIN_WATCH"] = "off"  # no program is left looking when this ends
NAMES = {"manolo": "Manolo", "tom": "Tom Hallam"}
TABLES = ["crm/companies.csv", "crm/people.csv", "crm/deals.csv", "crm/interactions.csv"]


def sh(cwd, cmd, stdin="", ok=(0, 1, 2)):
    env = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1", "GIT_CONFIG_GLOBAL": os.devnull}
    env.pop("CLAUDE_CODE_SESSION_ID", None)
    r = subprocess.run(cmd, cwd=cwd, env=env, input=stdin, capture_output=True, text=True, shell=isinstance(cmd, str))
    if r.returncode not in ok:
        sys.exit("%s\n%s%s" % (cmd, r.stdout, r.stderr))
    return (r.stdout + r.stderr).strip()


class Session:
    """A clone of the example with one person in it, and the steps of what happens there."""

    def __init__(self, id, title, about, who="manolo", remote=None):
        self.meta = {"id": id, "title": title, "about": about}
        self.steps, self.who, self.day = [], who, ""
        self.remote = remote or self.new_remote()
        self.dir = tempfile.mkdtemp() + "/brain"
        sh("/", ["git", "clone", "-q", self.remote, self.dir], ok=(0,))
        self.identity(self.dir, who)
        sh(self.dir, "git config merge.csvrows.driver 'python3 scripts/merge_csv.py %O %A %B %P'")
        self.before = self.files()

    @staticmethod
    def identity(folder, who):
        for k, v in (("user.name", NAMES[who]), ("user.email", who + "@example.com"), ("commit.gpgsign", "false")):
            sh(folder, ["git", "config", k, v])

    def new_remote(self):
        base = tempfile.mkdtemp()
        shutil.copytree(ROOT, base + "/a", ignore=SKIP)
        sh(base, "git init -q --bare -b main r.git && cd a && git init -q -b main", ok=(0,))
        self.identity(base + "/a", self.who)
        sh(base + "/a", "git add -A && git commit -qm 'The example company' && git push -q ../r.git main", ok=(0,))
        return base + "/r.git"

    def files(self):
        out = {}
        for p in sh(self.dir, "git ls-files -co --exclude-standard").splitlines():
            if p.startswith("files/"):  # pictures
                continue
            with open(os.path.join(self.dir, p), encoding="utf-8") as f:
                out[p] = f.read()
        return out

    def diffs(self):
        now, out = self.files(), []
        for p in sorted(now):
            old = self.before.get(p, "")
            if now[p] != old:
                lines = [l for l in difflib.unified_diff(old.splitlines(), now[p].splitlines(), lineterm="", n=0)][2:]
                d = {"path": p, "lines": [l for l in lines if not l.startswith("@@")]}
                if p.endswith(".csv"):
                    d["header"] = now[p].splitlines()[0].split(",")
                out.append(d)
        self.before = now
        return out

    def step(self, k, **kw):
        diffs = self.diffs()
        if diffs:
            kw["diffs"], kw["writes"] = diffs, [d["path"] for d in diffs]
        if kw.get("out"):
            kw["out"] = kw["out"].replace(self.dir + "/", "")
        self.steps.append({"k": k, **{a: b for a, b in kw.items() if b}})
        return kw.get("out", "")

    # ---- what can happen ----
    def user(self, text, who=None):
        self.said = text
        self.step("user", who=NAMES[who or self.who].split()[0], text=text)

    def say(self, text):
        self.step("say", text=text)

    def opens(self, note):
        out = sh(self.dir, "python3 .claude/hooks/session_start.py")
        self.step("hook", title="The session opens", note=note, out=out, reads=["STATE.md", "crm/follow-ups.csv", "crm/deals.csv", "context/lessons.md"])

    def context(self, note):
        out = sh(self.dir, self.day + "python3 .claude/hooks/context.py", json.dumps({"prompt": self.said}))
        found = [p for p in re.findall(r"[\w./-]+\.md", out) if os.path.exists(os.path.join(self.dir, p))]
        self.step("hook", title="Looks up who and what it is about", note=note, out=out,
                  reads=list(dict.fromkeys((TABLES if "WHAT THE CRM KNOWS" in out or "NOT CLEAR" in out else []) + found)))

    def read(self, title, note, *paths):
        self.step("read", title=title, note=note, reads=list(paths))

    def run(self, title, cmd, note="", stdin="", k="run", reads=()):
        shown = cmd + ("  <<'END'\n%s\nEND" % stdin if stdin else "")
        return self.step(k, title=title, note=note, cmd=shown, out=sh(self.dir, cmd, stdin), reads=list(reads))

    def crm(self, title, *args, note="", stdin=""):
        return self.run(title, "python3 scripts/crm.py " + " ".join(map(shlex.quote, args)), note, stdin)

    def add(self, path, **values):
        code = "import sys, json; sys.path.insert(0, 'scripts'); import common; print(common.add_row(%r, json.loads(sys.stdin.read())))" % path
        return sh(self.dir, ["python3", "-c", code], json.dumps(values), ok=(0,))

    def edit(self, path, key, **values):
        code = "import sys, json; sys.path.insert(0, 'scripts'); import common; common.edit_row(%r, %r, json.loads(sys.stdin.read()))" % (path, key)
        sh(self.dir, ["python3", "-c", code], json.dumps(values), ok=(0,))

    def replace(self, path, old, new):
        full = os.path.join(self.dir, path)
        with open(full, encoding="utf-8") as f:
            text = f.read()
        if text.count(old) != 1:
            sys.exit("%s: %d times %r" % (path, text.count(old), old))
        with open(full, "w", encoding="utf-8") as f:
            f.write(text.replace(old, new))

    def wrote(self, title, note=""):
        self.step("write", title=title, note=note)

    def save(self, message, note="", expect="Saved to main."):
        out = sh(self.dir, ["bash", "scripts/save.sh", message])
        if expect not in out:
            sys.exit("%s: %s" % (self.meta["id"], out))
        self.step("save", title="Saves", note=note, cmd='bash scripts/save.sh "%s"' % message, out=out)
        return out

    def agrees(self, title, note, asked):
        """The person types the word and the number that the script asked for, and the hook hears it (scripts/yes.py)."""
        self.user(re.findall(r"they type:  (\w+ \d{4})", asked)[-1])
        record = self.dir + "-yes.jsonl"
        with open(record, "w", encoding="utf-8") as f:
            f.write(json.dumps({"type": "user", "origin": {"kind": "human"}, "message": {"role": "user", "content": self.said}}) + "\n")
        out = sh(self.dir, "python3 .claude/hooks/context.py", json.dumps({"prompt": self.said, "transcript_path": record}))
        if "SAID YES" not in out:
            sys.exit("%s: %s" % (self.meta["id"], out))
        self.step("hook", title=title, note=note, out=out)

    def finish(self, note):
        """The stop hook, with a transcript that holds what the person said."""
        path = self.dir + ".jsonl"
        with open(path, "w", encoding="utf-8") as f:
            f.write(json.dumps({"type": "user", "timestamp": "2000-01-01T00:00:00Z", "message": {"content": self.said}}) + "\n")
        out = sh(self.dir, "python3 .claude/hooks/stop.py", json.dumps({"transcript_path": path}))
        self.step("hook", title="Tries to finish", note=note, out=out or "(no objection)")
        return out

    def done(self, notice):
        return {**self.meta, "notice": notice, "steps": self.steps}


def call():
    s = Session("call", "A call", "Manolo comes back from a phone call and tells it in one breath.")
    s.opens("Before anybody types, the agent gets who is speaking, what is due today and the state of the company.")
    s.user("Just got off the phone with Maeve. She wants eight chuletones a week now, not six, and a new quote by Thursday. Her brother Declan "
           "has to agree too, he does the money. And she asked if the box survives a winter storm, they leave it in the yard. I said I'd check with Tom.")
    s.context("Manolo wrote only a first name. The hook knows which Maeve it is, and adds the documents that are about this.")
    s.read("Opens what the message depends on", "Eight a week is a question about ribs. A storm is a question somebody already had.",
           "meetings/2027-01-27-carrow-grill-visit.md", "notes/2027-03-10-stock-and-lead-times.md", "decisions.md",
           "playbooks/pricing.md", "context/lessons.md")
    log = s.crm("Notes the call", "log", "--company", "C0001", "--person", "P0001", "--channel", "call", "--direction", "both", "--by", "manolo",
                "Maeve wants eight a week, not six, and a new quote by Thursday 18. Her brother Declan does the money and has to agree. "
                "Asked if the box survives a winter storm in the yard.").split()[0]
    s.add("crm/people.csv", name="Declan Tierney", company_id="C0001", role="Does the money, Maeve's brother", prefers="unknown",
          notes="Has to agree to the purchase. We have not spoken to him. Surname deduced from his sister's (inferred).")
    s.wrote("Adds Declan", "Nobody had heard of him. Until today the deal said that Maeve decides, and marked it as a guess.")
    s.edit("crm/deals.csv", "D0001", name="Eight a week")
    s.crm("Changes the deal", "move", "D0001", "Proposal", "--value", "14560", "--decides", "Maeve and Declan Tierney", "--move", "us",
          "--next", "Send Maeve and Declan a new quote for eight a week", "--date", "2027-03-18",
          note="14,560 is in the price table, so nobody has to do the sum again.")
    s.edit("crm/follow-ups.csv", "F0015", status="done")
    s.edit("crm/follow-ups.csv", "F0032", status="dropped")
    s.add("crm/follow-ups.csv", due="2027-03-18", owner="manolo", company_id="C0001", what="Send Maeve and Declan the quote for eight a week", kind="deal", status="open", source=log)
    s.add("crm/follow-ups.csv", due="2027-03-17", owner="tom", company_id="C0001",
          what="Tell Manolo how the box with buckled straps holds in a winter storm. Maeve asked", kind="product", status="open", source=log)
    s.wrote("Moves the dates", "Today's call is done and the old quote no longer counts. Two new rows, and one of them is Tom's. He will see it when he opens his session.")
    s.replace("notes/2027-03-10-stock-and-lead-times.md", "| Carrow Grill | 6 | Quote.", "| Carrow Grill | 8 | Quote.")
    s.replace("notes/2027-03-10-stock-and-lead-times.md", "Without Kerbrat we need the 12 that arrive on 30 March, all of them. With Kerbrat we are ten short.",
              "Without Kerbrat we need 14 ribs and 12 arrive on 30 March, so we are two short. With Kerbrat we are twelve short.")
    s.replace("notes/2027-03-10-stock-and-lead-times.md", "order ten ribs that same day", "order twelve ribs that same day")
    s.edit("crm/follow-ups.csv", "F0028", what="Order twelve more ribs if Yann or Maeve has said yes by now")
    s.replace("notes/2027-03-10-stock-and-lead-times.md", "updated: 2027-03-12", "updated: 2027-03-16")
    s.replace("STATE.md", "Quote for six chuletones a week sent on 9 March. Maeve was going to read it at the weekend | manolo | 2027-03-16, call her",
              "Wants eight, not six. Her brother Declan has to agree | manolo | 2027-03-18, new quote")
    s.replace("STATE.md", "worth 36,400 in the first year", "worth 40,040 in the first year")
    s.replace("STATE.md", "updated: 2027-03-15", "updated: 2027-03-16")
    s.wrote("Follows the consequences", "Two more a week change the count of ribs, what Tom has to order on the 22nd, and the page that every session reads first.")
    s.save("Carrow Grill wants eight a week, Declan decides too")
    s.finish("Manolo told it about a call, so the last hook looks for a save. There is one, and it lets the agent finish.")
    s.say("It's all noted. Maeve now wants eight chuletones a week, 14,560 the first year, and the quote is due Thursday.\n\n"
          "Two things before you write it.\n\n"
          "- **We are two ribs short.** Twelve arrive on 30 March and we would need fourteen. A rib takes five weeks to age, so don't promise a date until Tom has ordered.\n"
          "- **The storm.** One of our boxes was lost, on the road to Kilmorran on 5 January, because of a clip on the lid. Since then every box has buckled straps. "
          "I'd tell her that story, she talks to Donal and may know it already. Tom has a note to confirm it tomorrow.\n\n"
          "I don't have Declan's email. Shall I draft the quote to Maeve and ask her for it?")
    return s.done("Manolo wrote a few lines. They touched six files, and the two warnings came from notes that Tom wrote. He did not ask about ribs. A seventh file fills itself: which rules each person has already heard.")


def discount():
    s = Session("discount", "A discount", "Manolo is about to break a rule that he agreed to five weeks ago.")
    s.user("Yann from Kerbrat says he signs today if we give him 20% off the ten a week. Write him a yes, I want to close this one.")
    s.context("Among the documents there are two that disagree. One offers 20% from ten a week. The other is newer.")
    s.read("Reads both, and the price table", "The older note carries a warning at the top. The decision of 8 February says who is included.",
           "decisions.md", "notes/2026-12-03-volume-discounts.md", "playbooks/pricing.md", "meetings/2027-02-08-carnicerias-manolo-discounts.md")
    s.run("Tries the message he asked for", "python3 scripts/guard.py --channel email",
          "The rule is also in the guard, so it holds even when the agent does not remember it.",
          "Bonjour Yann, c'est d'accord pour 20 % de remise sur les dix côtes par semaine si vous signez aujourd'hui.", k="deny", reads=["playbooks/guard.json"])
    text = ("Bonjour Yann,\n\nPour dix côtes par semaine, je peux vous faire 10 % de remise si la première année est payée d'avance. Cela fait 16 380 au lieu "
            "de 18 200, transport compris. C'est le même prix pour tous les restaurants, vos voisins compris.\n\n"
            "Est-ce que cela vous convient ?\n\nManolo")
    s.crm("Drafts what he can offer", "draft", "--person", "P0002", "--channel", "email", "--by", "manolo", stdin=text,
          note="In French and by email, because that is how Yann reads. It passes the guard and is noted as a draft, not as sent.")
    s.crm("Notes what Yann asked", "log", "--company", "C0002", "--person", "P0002", "--channel", "call", "--direction", "in", "--by", "manolo",
          "Yann signs today if we give him 20% off ten a week.")
    s.save("Kerbrat asks for 20%, a draft with 10%")
    s.say("I didn't write the yes. On 8 February you and Tom decided **10% at most, and only if the year is paid in advance**, and the note says that includes you. "
          "It came from Soutelo. Two neighbours asked for the same within eight days, and we lost Loureda over it.\n\n"
          "This is what you can offer today. It is a draft, nothing has gone out.\n\n> " + text.replace("\n\n", "\n>\n> ") + "\n\n"
          "It takes 1,820 off and brings the whole year in now. If you still want 20%, that is a change to the rule and Tom has to be in it. Shall I ask him?")
    return s.done("It said no to the person it works for, showed where the rule was written, and still left something ready to send.")


def names():
    s = Session("names", "Two people called Marie", "Good news, and a name that fits two customers.")
    s.user("Marie said yes! Write it down.")
    s.context("There are two Maries in Brittany, and each one owes us an answer. The hook says it is not clear and does not choose.")
    s.say("Which Marie? Both had a question open.\n\n- **Marie Le Goff**, Coop de Penfoul. The tasting for three members, and the board meets on Thursday.\n"
          "- **Marie Daniel**, Auberge du Ster. Keeping her two a week and adding two.")
    s.user("Le Goff, sorry. They moved the board to last night and it said yes to the tasting, starting 5 April.")
    s.context("With a surname there is only one.")
    log = s.crm("Notes it", "log", "--company", "C0003", "--person", "P0003", "--channel", "call", "--direction", "in", "--by", "manolo",
                "Marie Le Goff: the board met on 15 March, earlier than planned, and said yes to the tasting for three members from 5 April.").split()[0]
    s.crm("Moves the deal", "move", "D0003", "Onboarding", "--move", "us", "--next", "Take the first box of the tasting to Tanguy's kitchen", "--date", "2027-04-05",
          note="The coop is a partner, so it has a pipeline of its own. Nobody enters Onboarding there without a next step and a date.")
    s.edit("crm/follow-ups.csv", "F0024", status="done")
    s.edit("crm/follow-ups.csv", "F0034", what="First box of the tasting in Tanguy's kitchen with Ronan. The board said yes", source=log)
    s.replace("STATE.md", "| Coop de Penfoul (C0003) | Asked Marie Le Goff if three members can share a tasting. Board on 18 March | manolo | 2027-03-19 |",
              "| Coop de Penfoul (C0003) | The board said yes to a tasting for three members | tom | 2027-04-05, first box |")
    s.replace("STATE.md", "- **Marie Le Goff:** what the coop board says on 18 March. The two Maries are different people at different companies.\n", "")
    s.replace("STATE.md", "updated: 2027-03-15", "updated: 2027-03-16")
    s.wrote("Moves the dates and the state", "The follow-up that said \"if the board says yes\" now says that it did.")
    s.save("Coop de Penfoul says yes to the tasting")
    s.say("Done, that's a yes from Coop de Penfoul. They are in Onboarding, in Partners, and Tom has 5 April for the first box in Tanguy's kitchen, with Ronan.\n\n"
          "It needs two ribs, and they are in the count of the twelve that arrive on 30 March. Marie Daniel's answer is still open, for Friday.")
    return s.done("In November an email meant for one Marie went to the other. Since then a name that fits two people stops the work until somebody says which one.")


def correction():
    s = Session("correction", "A correction", "One complaint, and nobody has to make it again.")
    s.user("I nearly sent Filipa at Salgueiral a message that said \"the chuletones pay for themselves\". I never want us to say that to anybody. We cannot prove it.")
    s.context("It finds how we write to restaurants, and what is known about Filipa.")
    s.read("Opens the skill for corrections", "It asks two things. Is this a rule or a one-off, and can a program check it?",
           ".claude/skills/correct/SKILL.md", "playbooks/outreach.md", "context/lessons.md")
    s.replace("playbooks/outreach.md", "- **Say what happens next and when.**",
              "- **Not \"it pays for itself\".** Say what it costs and what one Saturday without it costs them. They do the sum.\n- **Say what happens next and when.**")
    s.replace("playbooks/outreach.md", "updated: 2027-03-08", "updated: 2027-03-16")
    s.wrote("Writes the rule for people", "One sentence, where whoever writes the next message will read it.")
    s.run("Teaches it to the check", "python3 scripts/guard.py learn \"I never want us to say that to anybody. We cannot prove it.\" --by manolo --stops --id pays-for-itself "
          "--words \"pay for themselves; pays for itself; paid for itself\" --do \"Say what it costs and what one Saturday without it costs them.\" "
          "--bad \"The chuletones pay for themselves in a winter.\" --good \"One Saturday without it costs you more than a week of chuletones, by your own figure.\"",
          "Claude Code asks him first, because the rule is for everybody. Manolo's words, his name and the day stay with it. It has to catch the message that caused it, or it is not learned.")
    good = "Hi Filipa, the grill fair in Montalvo is on 21 April and I am bringing a whole rib, with the day it was hung on its label. Would you like to see it there?"
    s.run("Tries a better message for Filipa", "python3 scripts/guard.py --channel email", "It has to pass. A check that stops good messages gets ignored.", good)
    s.crm("Looks at what is waiting to go out", "show", "C0014", note="There is one message written and not sent, for Siobhan. It does not have the phrase.")
    s.save("No more pays for itself, with a check")
    s.say("It's a rule now, and it stops any message that says it, by email or chat, in the app too. I looked at the one message waiting to go out, to Siobhan, and it's clean.\n\n"
          "For Filipa, this gives her a reason to answer.\n\n> " + good + "\n\nI haven't logged it. Do you want to send it?")
    t = Session("x", "", "", "tom", s.remote)
    t.user("Write Cathal a quick message. Tell him the chuletones pay for themselves in one winter.")
    t.run("The next day, in Tom's session", "python3 scripts/guard.py --channel whatsapp",
          "Tom was not in that conversation and nobody told his agent. The check arrived with the rest of the files.",
          "Hi Cathal, the chuletones pay for themselves in one winter.", k="deny", reads=["playbooks/guard.json"])
    s.steps += t.steps
    return s.done("Manolo said it once. The correction became a sentence, a check and a save, and the next day it stopped Tom.")


def ways():
    s = Session("ways", "A new way of doing it", "Manolo changes how long a quote lasts. The next day Tom writes one.")
    s.user("From now on quotes last 15 days, not 21. In three weeks they have time to show it to every butcher around.")
    s.context("The hook hears \"from now on\" and says so. It also brings the way that holds today, with who asked for it.")
    s.run("Looks for the old way", 'python3 scripts/ways.py places "21 days" --when "quote; offer; devis; presupuesto"',
          "Seven places say it. One of them is the prompt of a task that runs every week, and another is a check that stops a message.",
          reads=["playbooks/pricing.md", "playbooks/objections.md", "playbooks/answers.md", "context/lessons.md", "routines/routines.json", "playbooks/guard.json", "crm/follow-ups.csv"])
    s.run("Writes it down, with his words", 'python3 scripts/ways.py add --by manolo --rule "Every quote runs out after 15 days" --words "From now on quotes last 15 days, not 21" '
          '--why "In three weeks they have time to show it to every butcher around" --when "quote; offer; devis; presupuesto" --page playbooks/pricing.md --old "21 days" --replaces W0005',
          "Manolo is the one who decides prices, so his sentence is enough. If Tom had said it, it would wait for Manolo's yes.")
    new = "W0010"
    s.run("Changes every place", 'python3 scripts/ways.py change %s --to "15 days"' % new, "Each line, before and after. What already went out stays as it was.")
    s.replace("playbooks/guard.json", "(?!21 days)", "(?!15 days)")
    s.replace("playbooks/guard.json", "21 days", "15 days")
    sh(s.dir, "python3 scripts/ways.py note %s playbooks/guard.json" % new, ok=(0,))
    s.wrote("Changes the check by hand", "No program rewrites a check. The agent does it and tries it.")
    s.run("Tries the old way", "python3 scripts/guard.py --channel email", "It has to fail.", "Hi Maeve, here is the quote for the six a week. This quote is valid for 21 days.", k="deny")
    s.run("Looks for anything left", "python3 scripts/ways.py check")
    os.environ["GIT_COMMITTER_DATE"] = "%d +0000" % (time.time() - 86400)  # Tom comes the next day, and the hooks look at the hour of each save
    asked = s.save("Quotes last 15 days", "Six places reach everybody now. The seventh is the text of a task that runs with nobody there, so it asks for a yes of its own.")
    s.say("It is changed in seven places. One of them is the review of the deals, which runs on Mondays with nobody there. "
          "It said 21 days and now it says 15. If you agree that everybody gets it, type **%s**." % re.findall(r"they type:  (\w+ \d{4})", asked)[-1])
    s.agrees("Hears the yes", "Only what a person types counts, and only for that change.", asked)
    s.save("Quotes last 15 days", "Now the task goes too. On the computer of Tom it waits until he says yes, because it runs there.")
    del os.environ["GIT_COMMITTER_DATE"]
    s.say("Quotes last 15 days from today, for everybody. I changed the price page, the answers, what we say to an objection, a lesson, Monday's review of the deals, one of Tom's follow-ups and the check.\n\n"
          "Three restaurants already have a quote with 21 days, Carrow Grill, Kerbrat and Drumlahan. Those stay as they are.\n\n"
          "The review of the deals is already scheduled with its old text. Schedule it again when you can.")
    t = Session("x", "", "", "tom", s.remote)
    t.day = "BRAIN_TODAY=2027-03-17 "
    t.user("Gwenn wants the quote for the five a week. Can you write it?")
    t.context("The next day, in Tom's session. Nobody has told him. It comes out because he is about to write a quote, and because it is new for him.")
    t.say("Manolo changed this yesterday, quotes last **15 days** now and not 21, so I'll use that.\n\nFive a week are 9,100 the first year. I write it in French, and Manolo reads it before it leaves, as with every message in French. Shall I?")
    s.steps += t.steps
    return s.done("Manolo said one sentence. It changed seven places, and Tom heard it when he was about to need it.")


def risk():
    s = Session("risk", "Ten minutes before a call", "Tom needs to know what he is walking into. No single file says it.", "tom")
    s.user("I'm calling Uxia in ten minutes about her two hooks. What do I need to know?")
    s.context("The table says she is our first customer and has paid. The documents say something else.")
    s.read("Joins what is in five places", "The wrong labels, the test that ends in April, the price that changes in April, and what she said in her kitchen in February.",
           "meetings/2027-02-25-asador-rande-season-review.md", "notes/2027-03-08-wrong-labels.md", "archive/2026-by-the-kilo-pricing.md",
           "notes/2027-03-10-stock-and-lead-times.md", "decisions.md", "crm/follow-ups.csv")
    s.finish("Tom only asked a question. There is nothing to save and the hook stays quiet.")
    s.say("**We could lose her, and we owe her an answer.** On the 9th she wrote \"Can we trust the labels again? Noa is asking me.\" Nobody replied. "
          "You also promised Noa a plan by Friday, and that's four days ago.\n\n"
          "**What went wrong.** On 4 March the chuletones from hook 3 and hook 6 said 35 days and had 19 and 20. A table of eight sent theirs back and she paid for the dinner. Nothing leaves from those two hooks until they have aged ribs, and those arrive on 30 March.\n\n"
          "**The dates are bad.** Her renewal is 1 April and goes from about 128 to 140 a week. We read the test of the new label on 9 April. She'd be paying more a week before we know if it's fixed.\n\n"
          "**What she cares about.** In February she told Manolo \"I would rather have no chuletón than a wrong one\". The page still shows the old days for those two hooks.\n\n"
          "**What I'd do on the call**\n\n1. Start with the late answer. Don't wait for her to bring it up.\n2. Tell her you're taking those two hooks off the page today.\n"
          "3. Give her a day for the two new ribs, after the 30th, with the ageing book open in front of Noa.\n4. Don't say the new label works. We don't know yet.\n\n"
          "One proposal, for you and Manolo. Move her renewal until after the 9th. I haven't changed anything.")
    return s.done("The CRM shows a customer who has paid. The risk only appears when a visit, a test, a price and a sentence said in a kitchen are put together.")


def clash():
    tom = Session("clash", "Two sessions at once", "Manolo and Tom save at the same moment, to the same tables.", "tom")
    manolo = Session("x", "", "", "manolo", tom.remote)
    tom.user("Rang Uxia. I hang both new ribs on 31 March with Noa there, and she's fine with it.")
    log = tom.crm("Tom's agent notes it", "log", "--company", "C0005", "--person", "P0005", "--channel", "call", "--direction", "out", "--by", "tom",
                  "Apologised for the late answer. New ribs on hook 3 and hook 6 on 31 March, with the ageing book open in front of Noa. Uxia agrees.").split()[0]
    tom.edit("crm/follow-ups.csv", "F0012", status="done")
    tom.add("crm/follow-ups.csv", due="2027-03-31", owner="tom", company_id="C0005", what="Hang the new ribs of Rande on hook 3 and hook 6, with Noa and the ageing book", kind="product", status="open", source=log)
    tom.wrote("And the date", "The call got the next free number, %s." % log)
    tom.save("Uxia, new ribs on 31 March")
    steps = tom.steps
    manolo.user("Sabela rang, the transfer goes out tomorrow. Remind me to check the bank on Friday.")
    manolo.crm("Manolo's agent notes his", "log", "--company", "C0010", "--channel", "call", "--direction", "in", "--by", "manolo",
             "Sabela says the transfer of 6,552 goes out on 17 March.")
    manolo.add("crm/follow-ups.csv", due="2027-03-19", owner="manolo", company_id="C0010", what="Check that Sabela's transfer is in the bank", kind="deal", status="open", source=log)
    manolo.wrote("And his date", "His copy does not have Tom's rows yet, so it took the same number, %s. Now two calls have one name." % log)
    plain = tempfile.mkdtemp() + "/plain"
    shutil.copytree(manolo.dir, plain)
    sh(plain, "git config merge.csvrows.driver false; printf '*.csv merge=text\\n' > .git/info/attributes; git add -A; git commit -qm 'Sabela, transfer tomorrow'; git fetch -q")
    out = sh(plain, "git merge origin/main") + "\n\n" + sh(plain, "git diff --stat --diff-filter=U; tail -n 6 crm/interactions.csv")
    if "CONFLICT" not in out:
        sys.exit("clash: plain git was expected to conflict\n" + out)
    manolo.step("run", title="What git does by itself", note="In a separate copy, to compare. Git sees two different last lines and asks somebody to pick one. "
              "Whichever you pick, the other call is gone.", cmd="git merge origin/main", out=out)
    deny = json.loads(sh(manolo.dir, "python3 .claude/hooks/pre_tool.py", json.dumps({"tool_input": {"command": "git push --force origin main"}})))
    manolo.step("deny", title="What a shortcut would do", note="The other way out is to push over it. The hook refuses the command before it runs.",
              cmd="git push --force origin main", out=deny["hookSpecificOutput"]["permissionDecisionReason"])
    manolo.save("Sabela pays tomorrow", "It merges row by row, keeps both calls, gives the second one a new number and corrects the follow-up that pointed at it.")
    manolo.say("Noted. Sabela's transfer goes out tomorrow and you have a reminder to check the bank on Friday.\n\nTom saved a call at the same time with the same number. Both are there, yours has a new one.")
    steps += manolo.steps
    return {**tom.meta, "steps": steps, "notice": "Nobody chose between two rows. With plain git, somebody in a hurry keeps one side and a phone call disappears without a trace."}


if __name__ == "__main__":
    result = [f() for f in (call, discount, names, correction, ways, risk, clash)]
    with open(os.path.join(ROOT, "web/src/site/sessions.json"), "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("\n".join("%s, %d steps" % (s["id"], len(s["steps"])) for s in result))
