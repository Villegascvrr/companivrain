#!/usr/bin/env python3
"""What a person is saying, in their language: something that happened, a text they need, a file that came, or a piece of work
that one of the skills does. So nobody has to type a command, and what is told is not lost.

  python3 scripts/phrases.py "Ho appena parlato con Anna"      what the brain notices in that sentence

The phrases are in scripts/data/phrases.json, and the ones of this company, if it has any, in playbooks/phrases.json. It only looks for
words: it is fast, it needs no network, and it can be wrong. So whoever reads what it says decides, and nothing is done by it.
"""
import json
import os
import re
import sys

import common

FILES = ("scripts/data/phrases.json", "playbooks/phrases.json")
NEAR = 8  # how many words can be in the place of ..
PART = re.compile(r"\(|\)\??|\||\.\.|\^|\$|\*?[^\W_]+\*?")
LONG = 1200  # characters. Nobody types that much: it is something that they paste
SPEAKER = re.compile(r"^\W*(\d{1,2}:\d{2}\S*\W+)?[^\W\d][\w .'-]{0,30}?(\W+\d{1,2}:\d{2}\S*)?\W*:\s*\S", re.M)
PICTURE = re.compile(r"\[image|\.(jpe?g|png|heic|webp)\b", re.I)
DOCUMENT = re.compile(r"\[(document|pdf|file)|\.(pdf|docx?|xlsx?|pptx?|odt|ods|csv|zip|dwg|step|eml)\b", re.I)


def raw():
    """The two files as they are written."""
    out = []
    for path in FILES:
        text = common.read(path)
        try:
            out.append(json.loads(text) if text else {})
        except ValueError as e:  # validate.py says it too
            out.append({"wrong": "%s cannot be read, there is a comma, a quote or a bracket out of place. %s" % (path, e)})
    return out


def stop_words():
    """The little words of every language, in plain form."""
    return {w for d in raw() for text in (d.get("stop_words") or {}).values() for w in common.tokens(text)}


def compiled(phrase):
    """A phrase -> [the pattern, [what has to be there for it to be worth trying]]. Each word of the pattern carries the space after it."""
    out, needs, group, depth = [], [], None, 0
    for part in PART.findall(common.plain(phrase)):
        if part == "(":
            out.append("(?:")
            depth += 1
            group = group if depth > 1 else []
        elif part.startswith(")"):
            out.append(")" + part[1:])
            depth -= 1
            if not depth:
                if len(part) == 1:
                    needs.append(group)
                group = None
        elif part in "|^$":
            out.append(part)
        elif part == "..":
            out.append(r"(?:\w+ ){0,%d}?" % NEAR)
        else:
            word = part.strip("*")
            out.append("%s%s%s " % (r"\w*" * part.startswith("*"), word, r"\w*" * part.endswith("*")))
            here = ("" if part.startswith("*") else " ") + word + ("" if part.endswith("*") else " ")
            needs.append([here]) if group is None else group.append(here)
    if depth:
        raise ValueError("a bracket is not closed in %r" % phrase)
    pattern = "".join(out)
    re.compile(pattern)
    return [pattern, needs]


def languages(entry):
    return [p for key, some in entry.items() if key not in ("hides",) and isinstance(some, list) for p in some]


def made(path):
    """What a file says, ready to be used: {"happened": [[pattern, needs]], "skills": {name: {when, told, hides, phrases}}}."""
    try:
        d = json.loads(common.read(path) or "{}")
        out = {key: [compiled(p) for p in languages(d.get(key) or {})] for key in ("happened", "asks", "questions", "a_text", "a_file")}
        out["skills"] = {name: {**{k: s[k] for k in ("when", "told", "hides") if k in s},
                                "phrases": [compiled(p) for p in languages(s)] + (out.get(s.get("same_as")) or [])}
                         for name, s in (d.get("skills") or {}).items()}
        return out
    except (ValueError, AttributeError, TypeError, re.error):
        return {}


KNOWN = {}


def taken_apart():
    """{path: made(path)}. Taking a phrase apart is the slow part, so it is kept in .git until one of them changes."""
    import kept
    return kept.by_file("phrases", [p for p in FILES if os.path.exists(os.path.join(common.ROOT, p))], made, "scripts/phrases.py")


def known():
    """Both files together."""
    if not KNOWN:
        for d in taken_apart().values():
            for key, some in d.items():
                if key != "skills":
                    KNOWN.setdefault(key, []).extend(some)
            for name, s in d.get("skills", {}).items():
                had = KNOWN.setdefault("skills", {}).setdefault(name, {"phrases": []})
                had.update({k: v for k, v in s.items() if k != "phrases"})
                had["phrases"] = had["phrases"] + s["phrases"]
    return KNOWN


def said(phrases, sentence):
    """Whether any of the phrases is in a sentence that is already in plain words."""
    text = " " + sentence
    for pattern, needs in phrases:
        if all(any(w in text for w in some) for some in needs):
            m = re.search("(?<![^ ])(?:%s)" % pattern, sentence)
            if m and m.group(0):
                return True
    return False


def plain_words(text):
    return "".join(w + " " for w in common.tokens(text))


def sentences(message):
    """[(the sentence in plain words, what of it is told and not asked)]."""
    out = []
    for text, mark in re.findall(r"([^.!?\n;¿¡？。！]+)([?？]?)", message):
        words = plain_words(text)
        if not words:
            continue
        if said(known().get("asks", []), words):
            facts = ""
        elif mark:  # "Marie said yes, do we send the quote?" tells something before it asks
            parts = text.split(",")[:-1]
            facts = "" if any(said([["^(?:%s)" % p, n]], words) for p, n in known().get("questions", [])) else plain_words(",".join(parts))
        else:
            facts = words
        out.append((words, facts))
    return out


def ends(message):
    """What a person writes around something that they paste is at the beginning or at the end."""
    return message if len(message) <= LONG else message[:400] + "\n" + message[-300:]


def is_transcript(message):
    lines = [l for l in message.splitlines() if l.strip()]
    return len(lines) >= 8 and len(SPEAKER.findall(message)) >= 0.6 * len(lines)


def happened(message):
    """Whether the person tells something that happened."""
    return any(said(known().get("happened", []), facts) for _, facts in sentences(ends(message)))


def wants_text(message):
    return any(said(known().get("a_text", []), words) for words, _ in sentences(ends(message)))


def brings_file(message):
    """"document", "picture" or ""."""
    if DOCUMENT.search(message) or any(said(known().get("a_file", []), facts) for _, facts in sentences(ends(message))):
        return "document"
    return "picture" if PICTURE.search(message) else ""


def there(name):
    return os.path.isfile(os.path.join(common.ROOT, ".claude", "skills", name, "SKILL.md"))


def skills(message, most=2):
    """[(skill, what it is for)] that this message looks like, the most exact first."""
    if message.lstrip().startswith(("/", "<")):  # somebody typed a command, or a notice of the machine
        return []
    found, hidden, all_of_it = [], set(), sentences(ends(message))
    every = known().get("skills", {})
    if is_transcript(message):
        found, hidden = ["meeting"], set(every) - {"meeting"}
    for name, s in every.items():
        if name not in hidden and name not in found and any(said(s["phrases"], facts if s.get("told") else words) for words, facts in all_of_it):
            found.append(name)
            hidden |= set(s.get("hides", ()))
    found = [n for n in found if n not in hidden and there(n)]
    if not found and there("take-in") and happened(message):
        return [("take-in", "something that happened, which moves a customer, a date or a decision")]
    return [(n, every.get(n, {}).get("when", "")) for n in found[:most]]


def heard(name, message):
    """The words of a message that tell, and do not ask, something of that skill, or ""."""
    if message.lstrip().startswith(("/", "<")) or is_transcript(message):
        return ""
    s = known().get("skills", {}).get(name, {"phrases": []})
    return next((facts.strip()[:80] for _, facts in sentences(ends(message)) if said(s["phrases"], facts)), "")


def for_message(message, without=()):
    """What the hook of each message says to the agent, in a line or two. "" most of the time."""
    out = ["THIS LOOKS LIKE THE SKILL `%s` (%s). Start it with the tool Skill before you answer. Nobody types a slash here. If it is not what they "
           "ask, go on without it." % s for s in skills(message) if s[0] not in without]
    kind = brings_file(message)
    if kind == "document":
        out.append("A FILE CAME, or they speak of one. If somebody outside sent it, or it goes to them, keep it in the folder of that company, as playbooks/files.md "
                   "says, and do not wait to be asked. First the answer, if somebody is waiting for one.")
    elif kind == "picture" and not out:
        out.append("A PICTURE CAME. Look at it and say which it is: a chat or a card is `take-in` or `field`, a receipt is `expense`, and a paper that a customer "
                   "sent goes to their folder, as playbooks/files.md says.")
    return "\n".join(out)


def wrong():
    """What cannot be read in the phrases of this company, for validate.py."""
    out = [d["wrong"] for d in raw() if d.get("wrong")]
    if out:
        return out
    good = taken_apart()
    for path, d in zip(FILES, raw()):
        if good.get(path):  # all of it could be taken apart
            continue
        lists = [(key, d.get(key) or {}) for key in ("happened", "asks", "questions", "a_text", "a_file")]
        if not all(isinstance(x, dict) for x in [d.get("skills") or {}, *(x for _, x in lists)]):
            return ["%s has the wrong shape. Copy the one of scripts/data/phrases.json" % path]
        for name, entry in lists + list((d.get("skills") or {}).items()):
            for p in languages(entry) if isinstance(entry, dict) else ():
                try:
                    compiled(p)
                except (ValueError, re.error, TypeError, AttributeError) as e:
                    out.append("%s, %s: the phrase %r cannot be used. %s" % (path, name, p, e))
    return out


if __name__ == "__main__":
    text = " ".join(sys.argv[1:]) or sys.exit(__doc__)
    print("It tells something that happened: %s\nIt asks for a text: %s\nIt brings a file: %s\nSkills: %s" % (
        "yes" if happened(text) else "no", "yes" if wants_text(text) else "no", brings_file(text) or "no", ", ".join(n for n, _ in skills(text)) or "none"))
