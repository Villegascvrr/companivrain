"""What the person told or was given in a turn, and nobody wrote down. The hook of the end of each turn asks once.

What people say is recognised by scripts/phrases.py, in several languages. Here is only what the turn did about it.
"""
import re

import phrases
from messages import newest_first, tail, typed

NOTED = re.compile(r"crm\.py\W+(draft|log|step|sent)\b|mail\.py\W")  # a text for somebody is in the log
BLOCK = re.compile(r"^```[^\n]*\n(.{40,}?)^```", re.S | re.M)
CODE = re.compile(r"^\s*(\$ |git |python3? |bash |import |def |const |SELECT |[{<\[])", re.M)


def turn(newest):
    """(the last words of the agent, the commands it ran, the skills and agents it called) since the person wrote for the last time."""
    text, ran, called = "", [], set()
    for e in newest:
        if typed(e):
            break
        content = (e.get("message") or {}).get("content")
        for b in content if e.get("type") == "assistant" and isinstance(content, list) else ():
            given = b.get("input") or {}
            if b.get("type") == "text":
                text = text or b.get("text", "")
            elif b.get("type") == "tool_use":
                ran.append(str(given.get("command", "")) + str(given.get("file_path", "")))
                called |= {str(given.get("skill", "")), str(given.get("subagent_type", ""))}
    return text, ran, called


def text_not_noted(message, transcript):
    """Whether the agent gave a text to send to somebody, and the log does not have it."""
    if not transcript:
        return False
    text, ran, called = turn(newest_first(tail(transcript)))
    if not (phrases.wants_text(message) or "outreach" in called) or called & {"filer", "campaign"}:
        return False
    blocks = [b for b in BLOCK.findall(text) if not CODE.search(b)]
    return bool(blocks) and not any(NOTED.search(r) or "interactions.csv" in r for r in ran)


def missing(message, transcript, saved):
    """What to ask the agent before it ends, or "". `saved` says whether there is a commit since they wrote."""
    if text_not_noted(message, transcript):
        return ("You gave a text to send to somebody and the log does not have it, so tomorrow nobody knows that it exists. If it is for somebody in the CRM, note it "
                "with python3 scripts/crm.py draft, save, and end with the whole text again. If it is for nobody in the CRM, finish without touching anything.")
    told = phrases.happened(message)
    if saved or not told and len(message) <= phrases.LONG:
        return ""
    if not told:
        return ("The person gave you something long and nothing of it was written down. If there is something in it that the company has to know tomorrow, put it in "
                "its file, save, and then repeat your whole answer. If it was only work for now, finish without touching anything.")
    return ("The person told you about something that happened and nothing was written down. If there is a fact, a date or a decision in it, put it in its file, "
            "save, and then repeat your whole answer. If it was only a question, finish without touching anything.")
