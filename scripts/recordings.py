#!/usr/bin/env python3
"""Recorded calls: their transcripts in archive/, their translations, and which ones have no notes yet.

  recordings.py            every recorded call, and whether it has notes
  recordings.py pending    only the ones without notes, for the skill sweep
  recordings.py before C0003             what to read before the next meeting with them: every call and its notes, what was
                                         left open, and what we promised and have not done
  recordings.py said "freezer small"     where somebody said it, with its day and its minute. --company C0003 for only one
  recordings.py asked                    every question that a customer asked in a call, and every sentence of theirs that
                                         the notes quote, to see what repeats. --days 90, or --company C0003
  recordings.py spell "Penfool" "Penfoul"    from now on, what is heard as the first is written as the second

A transcript is archive/YYYY-MM-DD-transcript-<company>.md, as the machine wrote it. Its translation has the language before
the ending, <name>.en.md, with the same turns at the same minutes. The recording itself never comes into the repository.
"""
import argparse
import os
import re
import sys

from common import COMPANIES, FOLLOW_UPS, LOG, LONGEST_ID, PEOPLE, ROOT, NotText, config, days_from_now, document_paths, documents, dump, front_matter, git, parse, plain, read, records, today, with_words, write
from outside import quoted, warning

TRANSCRIPT = re.compile(r"archive/(\d{4}-\d{2}-\d{2})-transcript-(.+)\.md$")
TURN = re.compile(r"^\*\*\[((?:\d+:)?\d{2}:\d{2})\] ([^*\n]+?):\*\* *(.*)$", re.M)
SOUND = (".webm", ".ogg", ".opus", ".oga", ".mp3", ".m4a", ".wav", ".aac", ".flac", ".aiff", ".aif", ".amr", ".wma", ".mkv", ".mp4", ".mov", ".avi", ".wmv", ".flv", ".3gp")
SPELLINGS = "context/spellings.csv"  # heard,right,by,date
PAUSE = 4  # seconds of silence that open another turn of the same voice


def twin_of(path, exists):
    """(the document it translates, the language) for x.fr.md when there is x.md. None for any other."""
    m = re.match(r"(.+)\.([a-z]{2})\.md$", path)
    return (m[1] + ".md", m[2]) if m and exists(m[1] + ".md") else None


def there(path):
    return os.path.exists(os.path.join(ROOT, path))


def clock(seconds):
    t = max(0, int(seconds + 0.5))
    return ("%d:" % (t // 3600) if t >= 3600 else "") + "%02d:%02d" % (t % 3600 // 60, t % 60)


def day_of(path):
    """The day that a recording says in its name: 2027-03-16 10-02-11.mkv, GMT20270316-100211.mp4, PTT-20270316-WA0001.opus."""
    m = re.search(r"(20\d\d)[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?!\d)", os.path.basename(path))
    return "%s-%s-%s" % m.groups() if m else ""


def turns_of(words):
    """Words with their time and voice -> [{voice, start, end, text}]. The app has the same in lib/meetings/transcript.ts."""
    out = []
    for w in words:
        if w.get("type") == "audio_event":
            continue
        voice, last, text = w.get("speaker_id") or "speaker_0", out[-1] if out else None, w["text"]
        if w.get("type") == "spacing":
            if last and last["voice"] == voice:
                last["text"] += text
            continue
        start, end = w.get("start"), w.get("end")
        start = start if start is not None else last["end"] if last else 0
        end = end if end is not None else start
        if last and last["voice"] == voice and start - last["end"] <= PAUSE:
            last["text"] += text
            last["end"] = end
        else:
            out.append({"voice": voice, "start": start, "end": end, "text": text})
    for t in out:
        t["text"] = re.sub(r"\s+", " ", t["text"]).strip()
    return [t for t in out if t["text"]]


def voices(turns):
    """The voices in the order they speak, with how long each one talks: [(voice, seconds)]."""
    out = {}
    for t in turns:
        out[t["voice"]] = out.get(t["voice"], 0) + t["end"] - t["start"]
    return list(out.items())


def spellings():
    """[(heard, right)], the longest first. The app does the same in lib/meetings/spellings.ts."""
    rows = [(r["heard"], r["right"]) for r in records(SPELLINGS) if r.get("heard") and r.get("right")] if there(SPELLINGS) else []
    return sorted(rows, key=lambda r: -len(r[0]))


def finder(heard):
    return re.compile(r"(?<!\w)" + r"\s+".join(re.escape(w) for w in heard.split()) + r"(?!\w)", re.I)


def spelled(turns, rows=None):
    """(the turns as they should read, the corrections that were needed)."""
    used = [(h, r) for h, r in (spellings() if rows is None else rows) if any(w != r for t in turns for w in finder(h).findall(t["text"]))]
    out = []
    for t in turns:
        text = t["text"]
        for heard, right in used:
            text = finder(heard).sub(lambda _: right, text)
        out.append({**t, "text": text})
    return out, used


def terms(company=""):
    """Names and words that whoever listens should know: ours, theirs, and the ones that somebody has corrected."""
    row = next((c for c in records(COMPANIES) if c["company_id"] == company), None)
    all_ = [config().get("company", ""), *([row["name"], *row["aliases"].split(";")] if row else []),
            *(p["name"] for p in records(PEOPLE) if company and p["company_id"] == company), *(p["name"] for p in config().get("people", [])), *(r for _, r in spellings())]
    return list(dict.fromkeys(t.strip() for t in all_ if len(t.strip()) > 1 and not re.match(r"[A-Z]\d{4,}$", t.strip())))


def document(turns, title, day, made_by, names=None, company="", people=(), language="", seconds=0, marks=(), by="", spelt=()):
    """The text of a transcript. The app writes the same one, and a test compares them."""
    names = names or {}
    who = voices(turns)
    name = {v: names.get(v) or "Voice %d" % (i + 1) for i, (v, _) in enumerate(who)}
    head = [("title", "Transcript, %s" % title), ("updated", today().isoformat()),
            ("source", '"recording of %s, %s.%s"' % (day, made_by, " Voices named by %s" % by if by else " Nobody has said who each voice is")), ("status", "archived"),
            ("company", company), ("people", ", ".join(people)), ("language", language), ("recorded", day), ("seconds", str(int(seconds + 0.5)) if seconds else "")]
    out = ["---", *("%s: %s" % (k, v) for k, v in head if v), "---", "", "# Transcript, %s" % title, "",
           "This is the text as it was made from the recording, and nobody has corrected it. Names and numbers can be wrong. The notes are made from here with the skill `meeting`.", "",
           " ".join("%s, %d min." % (name[v], max(1, int(s / 60 + 0.5))) for v, s in who), ""]
    if spelt:
        out += ["Written right from %s: %s." % (SPELLINGS, ", ".join('"%s" is %s' % s for s in spelt)), ""]
    if marks:
        out += ["## Marked during the call", "", *("- %s%s" % (clock(m["at"]), " " + m["note"] if m["note"] else "") for m in marks), ""]
    out += ["## Turn by turn", ""]
    for t in turns:
        out += ["**[%s] %s:** %s" % (clock(t["start"]), name[t["voice"]], t["text"]), ""]
    return "\n".join(out[:-1]) + "\n"


def write_new(turns, said, company, title, day):
    """For scripts/tools/transcribe.py: the transcript of somebody of the CRM, with the voices still without a name."""
    row = next((c for c in records(COMPANIES) if c["company_id"] == company), None) or sys.exit("There is no company %s. Try: crm.py find" % company)
    base = "archive/%s-transcript-%s" % (day, re.sub(r"[^a-z0-9]+", "-", plain(row["name"])).strip("-")[:LONGEST_ID].rstrip("-") or row["company_id"].lower())
    path, n = base + ".md", 2
    while there(path):
        path, n = "%s-%d.md" % (base, n), n + 1
    turns, spelt = spelled(turns)
    write(path, document(turns, title or row["name"], day, "turned into text by " + said["made_by"], company=company, language=said["language"], seconds=said["seconds"], spelt=spelt))
    return path


def recorded():
    """[{path, day, title, company, notes, languages}], the newest first. `notes` are the meetings that name the transcript."""
    texts = {p: (meta, read(p)) for p, meta, _ in documents() if p.startswith(("archive/", "meetings/"))}
    out = []
    for path, (meta, _) in texts.items():
        m = TRANSCRIPT.match(path)
        if not m or twin_of(path, texts.__contains__):
            continue
        name = os.path.basename(path)[:-3]
        out.append({"path": path, "day": m[1], "title": meta.get("title", path), "company": meta.get("company", ""), "language": meta.get("language", ""),
                    "notes": sorted(p for p, (_, text) in texts.items() if p.startswith("meetings/") and not twin_of(p, texts.__contains__) and noted(text) and re.search(re.escape(name) + r"(\.[a-z]{2})?\.md", text)),
                    "twins": sorted(p for p in texts if (twin_of(p, texts.__contains__) or ("",))[0] == path)})
    return sorted(out, key=lambda r: r["day"], reverse=True)


def wrong():
    """For validate.py: a translation that lost a turn, and a recording inside the repository."""
    out = []
    for path in document_paths():
        twin = twin_of(path, there)
        if twin and TRANSCRIPT.match(twin[0]):
            try:
                body = front_matter(read(path))[1]
            except NotText:  # validate.py names it
                continue
            ours, theirs = ([t[0] for t in TURN.findall(text)] for text in (body, read(twin[0])))
            if ours != theirs:
                out.append("%s does not have the same turns as %s. It has %d and the original %d, and each one keeps its minute" % (path, twin[0], len(ours), len(theirs)))
    if there(SPELLINGS) and parse(read(SPELLINGS))[0] != ["heard", "right", "by", "date"]:
        out.append("%s has to begin with heard,right,by,date" % SPELLINGS)
    for path in git("ls-files", "--cached", "--others", "--exclude-standard").splitlines():
        if path.lower().endswith(SOUND) and not path.startswith("web/") and there(path):
            out.append("%s is a recording. Only its text is saved here. Move it out of this folder" % path)
    return out


# ---- What a meeting left open, and everything that was said ----

ITEM = re.compile(r"^(?:[-*]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.+?)(?:\s+\(((?:\d+:)?\d{2}:\d{2})\))?\s*$")


def section(body, name):
    """The lines under a heading, up to the next one of its level."""
    m = re.search(r"^(#{2,3})\s+(?:\d+\.\s*)?%s\s*$" % name, body, re.I | re.M)
    return re.split(r"^#{1,%d}\s" % len(m[1]), body[m.end():], maxsplit=1, flags=re.M)[0].strip().split("\n") if m else []


def items(body, name):
    """[(has a box, is ticked, text, minute)] of a list. The app does the same in lib/meetings/questions.ts."""
    found = (ITEM.match(l) for l in section(body, name))
    return [(m[1] is not None, (m[1] or " ") in "xX", m[2], m[3] or "") for m in found if m and not re.match(r"(?:pending|nothing|none)\b[.\s]*$", m[2], re.I)]


def left_open(body):
    """The questions of its preparation without a tick, and what its notes say under Not answered."""
    asked = [text for box, done, text, _ in items(body, "questions") if box and not done]
    return list(dict.fromkeys(asked + [i[2] for i in items(body, "not answered")]))


def noted(body):
    """The page of a meeting to come has an empty What was said. Until somebody writes it, it is not the notes of anything."""
    return bool("\n".join(section(body, "what was said")).strip()) or not re.search(r"^#{2,3}\s+(?:\d+\.\s*)?what was said\s*$", body, re.I | re.M)


def held(company):
    """[(path, day, body)] of the meetings with a company that have notes, the newest first."""
    out = []
    for path, _, body in documents():
        m = re.match(r"meetings/(\d{4}-\d{2}-\d{2})-(.+)\.md$", path)
        if m and not twin_of(path, there) and re.search(r"\b%s\b" % company, body) and m[1] <= today().isoformat() and noted(body) and not "\n".join(section(body, "what was said")).strip().lower().startswith("it did not take place"):
            out.append((path, m[1], body))
    return sorted(out, key=lambda m: (m[1], m[0]), reverse=True)


def open_with(company):
    """(the last meeting that says what it left open, the points), or None."""
    for path, _, body in held(company):
        if any(i[0] for i in items(body, "questions")) or re.search(r"^#{2,3}\s+(?:\d+\.\s*)?not answered\s*$", body, re.I | re.M):
            return path, left_open(body)
    return None


def everything(company=""):
    """[{day, at, who, side, text, twin, path, company}]: the turns of the calls, the notes, and the contacts."""
    ours = {p["name"] for p in config().get("people", [])}
    out, calls = [], recorded()
    for r in calls:
        twin = {(a, n): t for a, n, t in TURN.findall(read(r["twins"][0]))} if r["twins"] else {}
        for at, who, text in TURN.findall(read(r["path"])):
            out.append({"day": r["day"], "at": at, "who": who, "side": "us" if who in ours else "" if re.match(r"Voice \d+$", who) else "them", "text": text, "twin": twin.get((at, who), ""), "path": r["path"], "company": r["company"]})
    for path, _, body in documents():
        m = re.match(r"meetings/(\d{4}-\d{2}-\d{2})-(.+)\.md$", path)
        if m and not twin_of(path, there):
            who = re.search(r"\bC\d{4}\b", body)
            for l in section(body, "what was said"):
                text = re.sub(r"^\s*(?:[-*]|\d+\.)\s+", "", l).strip()
                if text and not re.match(r"[|#]|pending|it did not take place", text, re.I):
                    out.append({"day": m[1], "at": "", "who": "", "side": "", "text": text, "twin": "", "path": path, "company": who[0] if who else ""})
    people = {p["person_id"]: p["name"] for p in records(PEOPLE)}
    for i in records(LOG):
        if i["direction"] != "draft" and not any(r["path"] in i["summary"] for r in calls):
            out.append({"day": i["date"], "at": "", "who": people.get(i["person_id"], ""), "side": {"in": "them", "out": "us"}.get(i["direction"], ""), "text": i["summary"].replace(" / ", " "), "twin": i.get("translation", ""), "path": i["interaction_id"], "company": i["company_id"]})
    return [s for s in out if not company or s["company"] == company]


def show(rows):
    names = {c["company_id"]: c["name"] for c in records(COMPANIES)}
    for s in rows:
        print("%s%s  %s%s\n  %s%s\n  %s" % (s["day"], " [%s]" % s["at"] if s["at"] else "", names.get(s["company"], s["company"]), ", " + s["who"] if s["who"] else "", quoted(s["text"]) + warning(s["text"]), "\n  = " + quoted(s["twin"]) if s["twin"] else "", s["path"]))


def said(words, company=""):
    """The ones with every word, or with the most of them. Accents and capitals do not matter, and the translation counts."""
    wanted = [w for w in re.findall(r"\w+", plain(words)) if len(w) > 2] or plain(words).split()
    rows = [(sum(w in plain("%(text)s %(twin)s %(who)s" % s) for w in wanted), s) for s in everything(company)]
    best = max((n for n, _ in rows), default=0)
    return sorted((s for n, s in rows if n == best and n), key=lambda s: (s["day"], s["at"]))


def asked(company="", days=0):
    """What they asked in the calls, and their own words in the notes. Whoever reads it says what repeats."""
    since = days_from_now(-days).isoformat() if days else ""
    out = [s for s in everything(company) if s["day"] >= since and ((s["side"] == "them" and "?" in s["text"]) or (s["path"].startswith("meetings/") and '"' in s["text"]))]
    return sorted(out, key=lambda s: (s["company"], s["day"], s["at"]))


def before(company):
    rows = [r for r in recorded() if r["company"] == company]
    print("READ THESE WHOLE, THE NEWEST FIRST")
    for path in [p for r in rows for p in [r["path"], *r["twins"]]] + [m[0] for m in held(company)]:
        print("  " + path)
    left = open_with(company)
    print("\nLEFT OPEN" + (" IN " + left[0] if left else "") + "\n" + ("\n".join("  - " + t for t in left[1]) if left and left[1] else "  Nothing is written as open."))
    ours = [f for f in records(FOLLOW_UPS) if f["company_id"] == company and f["status"] in ("open", "waiting")]
    print("\nPROMISED AND NOT DONE")
    for f in sorted(ours, key=lambda f: f["due"]):
        print("  %s %s  %s%s" % (f["due"], "they" if f["status"] == "waiting" else "we  ", f["what"], "  LATE" if f["due"] < today().isoformat() else ""))
    if not ours:
        print("  Nothing.")


def add_spelling(heard, right, by):
    heard, right = with_words(heard, "the word as it is heard"), with_words(right, "the word as it is written")
    header, rows = parse(read(SPELLINGS)) if there(SPELLINGS) else (["heard", "right", "by", "date"], [])
    old = next((r for r in rows if r[0].lower() == heard.lower()), None)
    if old:
        sys.exit('"%s" is already written as "%s", in %s' % (old[0], old[1], SPELLINGS))
    write(SPELLINGS, dump(header, rows + [[heard, right, by, today().isoformat()]]))
    print('From now on "%s" is written "%s". The calls that are already saved do not change.' % (heard, right))


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("what", nargs="?", default="", choices=["", "pending", "before", "said", "asked", "spell"])
    a.add_argument("words", nargs="*")
    a.add_argument("--company", default="")
    a.add_argument("--days", type=int, default=0)
    a.add_argument("--by", default="agent")
    a = a.parse_args()
    if a.what == "before":
        ids = {c["company_id"] for c in records(COMPANIES)}
        before(a.words[0]) if len(a.words) == 1 and a.words[0] in ids else sys.exit("Say which company, by its id. Try: crm.py find")
    elif a.what in ("said", "asked"):
        rows = said(" ".join(a.words), a.company) if a.what == "said" else asked(a.company, a.days)
        show(rows)
        if not rows:
            print("Nobody said it in what is written.")
    elif a.what == "spell":
        add_spelling(*a.words, a.by) if len(a.words) == 2 else sys.exit('Two texts: spell "as it is heard" "as it is written"')
    else:
        calls(a.what == "pending")


def calls(pending):
    rows = [r for r in recorded() if not pending or not r["notes"]]
    team = config().get("language", "en")
    for r in rows:
        print("%s %s\n  %s. %s" % (r["day"], r["title"], r["path"], "Notes in " + ", ".join(r["notes"]) if r["notes"] else "NO NOTES YET. Make them with the skill meeting"))
        if r["language"] and r["language"] != team and not r["twins"]:
            print("  It is in %r and has no translation. It would be %s" % (r["language"], r["path"].replace(".md", ".%s.md" % team)))
    if not rows:
        print("Every recorded call has its notes." if pending and recorded() else "No call is recorded yet.")


if __name__ == "__main__":
    main()
