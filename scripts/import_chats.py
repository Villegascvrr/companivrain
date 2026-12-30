#!/usr/bin/env python3
"""Read a ChatGPT or Claude data export, look at what is in it, and bring the chosen conversations into archive/.

  import_chats.py list ~/Downloads/export.zip                      every conversation: id, date, messages, title
  import_chats.py list ~/Downloads/export.zip --find "price"       only those that have the word, in the title or inside
  import_chats.py list ~/Downloads/export.zip --since 2026-06-01 --page 2
  import_chats.py list ~/Downloads/export.zip --projects           Claude projects and memory, if the export has them
  import_chats.py show ~/Downloads/export.zip 68a1b2c3             one of them, as Markdown
  import_chats.py take ~/Downloads/export.zip 68a1b2c3 7f00aa11 --topic pricing      write them into archive/pricing/

The export can be the zip, the folder you unzipped, a folder with several zips, or one .json. Leave it outside this repository.
It is only read, one conversation at a time, so its size does not matter.

Neither company documents its format, and both change it. This follows what people who read real exports have published, as of
December 2026. What is not recognised is counted and said, never dropped in silence.
"""
import argparse
import datetime
import io
import json
import os
import re
import sys
import tempfile
import unicodedata
import zipfile

from common import LIMIT, ROOT, a_day, bad_address, outside_code, plain, quoted, today, write
from validate import SECRET

CHUNK = 1 << 22  # characters read at a time
KINDS = (("conversation", r"conversations(-\d+)?\.json", "conversations"),
         ("project", r"projects(-\d+)?\.json", "projects"),
         ("memory", r"memor(y|ies)(-\d+)?\.json", "memories"))
WHO = {"user": "You", "human": "You", "assistant": "The assistant"}


# ---- finding and reading the files ----

def kind_of(path):
    folder, name = os.path.split(path.replace(os.sep, "/"))
    if name.startswith(".") or "__MACOSX" in folder or not name.endswith(".json"):
        return None
    for kind, pattern, parent in KINDS:
        if re.fullmatch(pattern, name) or os.path.basename(folder) == parent:
            return kind
    return None


def order(path):
    """conversations-2 before conversations-10."""
    return [int(p) if p.isdigit() else p for p in re.split(r"(\d+)", path)]


def in_zip(source, label, depth=0):
    """[(kind, name, function that opens it)]. Some exports are zips inside a zip."""
    try:
        z = zipfile.ZipFile(source)
    except zipfile.BadZipFile:
        sys.exit("%s is not a complete zip. Download it again." % label)
    names = [i.filename for i in z.infolist() if not i.is_dir()]
    found = [(kind_of(n), "%s/%s" % (label, n), lambda n=n: z.open(n)) for n in names if kind_of(n)]
    if not found and depth < 2:
        for n in names:
            if n.lower().endswith(".zip"):
                inner = tempfile.TemporaryFile()
                with z.open(n) as f:
                    for block in iter(lambda: f.read(1 << 20), b""):
                        inner.write(block)
                found += in_zip(inner, "%s/%s" % (label, n), depth + 1)
    return found


def files(path):
    if not os.path.exists(path):
        sys.exit("There is nothing at %s" % path)
    if os.path.isdir(path):
        found = []
        for folder, _, names in os.walk(path):
            for n in names:
                full = os.path.join(folder, n)
                kind = kind_of(os.path.relpath(full, path))
                if kind:
                    found.append((kind, full, lambda full=full: open(full, "rb")))
                elif n.lower().endswith(".zip") and not n.startswith("."):
                    found += in_zip(full, full)
    elif zipfile.is_zipfile(path):
        found = in_zip(path, path)
    elif path.lower().endswith(".zip"):
        sys.exit("%s is not a complete zip. Download it again." % path)
    else:
        found = [(kind_of(path) or "conversation", path, lambda: open(path, "rb"))]  # any other name is taken as conversations
    if not found:
        sys.exit("No conversations in %s. This reads conversations.json, projects.json and memories.json, or a zip or a folder with "
                 "them. If you downloaded a small manifest.json, open it: it has the links to the real files. If it is the "
                 "export of Claude's memory, it is already Markdown: unzip it and read it." % path)
    return sorted(found, key=lambda f: ([k[0] for k in KINDS].index(f[0]), order(f[1])))


def elements(opened, name):
    """The items of a JSON array one by one, without loading the file. A lone object is one item."""
    decoder, buffer, pos, chunk = json.JSONDecoder(strict=False), "", 0, CHUNK
    text = io.TextIOWrapper(opened, encoding="utf-8-sig", errors="replace")
    with text:
        buffer = text.read(chunk).lstrip()
        if not buffer:
            return warn("%s is empty" % name)
        if buffer[0] != "[":
            try:
                whole = json.loads(buffer + text.read(), strict=False)
            except ValueError as e:
                return warn("%s is not valid JSON (%s)" % (name, e))
            wrapped = whole.get("conversations") if isinstance(whole, dict) else None
            for item in wrapped if isinstance(wrapped, list) else [whole]:
                yield item
            return
        pos = 1
        while True:
            pos = re.compile(r"[\s,]*").match(buffer, pos).end()
            if buffer[pos:pos + 1] == "]":
                return
            try:
                item, pos = decoder.raw_decode(buffer, pos)
            except (ValueError, RecursionError) as e:
                more = text.read(chunk)
                if not more:
                    return warn("%s ends or breaks in the middle of an item, so what comes after is missing. Download it again. "
                                "(%s)" % (name, str(e)[:80]))
                # Reading twice as much each time keeps one enormous conversation from being parsed again and again.
                buffer, pos, chunk = buffer[pos:] + more, 0, chunk * 2
                continue
            chunk = CHUNK
            yield item


def warn(text):
    print("NOTE: " + text, file=sys.stderr)


# ---- one conversation, whatever it came from ----

def as_dict(v):
    return v if isinstance(v, dict) else {}


def as_list(v):
    return v if isinstance(v, list) else []


def moment(v):
    """Seconds, milliseconds or ISO text -> 'YYYY-MM-DD HH:MM', or an empty string."""
    try:
        if isinstance(v, (int, float)) and v > 0:
            v = v / 1000 if v > 1e11 else v
            return datetime.datetime.fromtimestamp(v, datetime.timezone.utc).strftime("%Y-%m-%d %H:%M")
        if isinstance(v, str):
            if re.fullmatch(r"\d+(\.\d+)?", v):
                return moment(float(v))
            found = re.match(r"(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d))?", v)
            if found:
                datetime.date.fromisoformat(found.group(1))
                return " ".join(filter(None, found.groups()))
    except (ValueError, OverflowError, OSError):
        pass
    return ""


def tidy(text):
    """Line ends, half emojis, and the invisible marks that ChatGPT puts around its citations."""
    def mark(m):
        kind, _, payload = m.group(1).partition("\ue202")
        if kind != "entity":
            return ""
        try:
            return str(json.loads(payload)[1])
        except (ValueError, IndexError, KeyError, TypeError):
            return ""
    text = text.replace("\r\n", "\n").encode("utf-16", "surrogatepass").decode("utf-16", "replace")
    return re.sub("[\ue200-\ue204]", "", re.sub("\ue200(.*?)\ue201", mark, text, flags=re.S)).strip()


def fenced(text, language=""):
    fence = "`" * max(3, 1 + max((len(r) for r in re.findall(r"`+", text)), default=0))
    return "%s%s\n%s\n%s" % (fence, language, text.strip("\n"), fence)


def walk_up(last, parent_of):
    """From the last message to the first, by its parents. Survives a loop."""
    path, seen = [], set()
    while last and last not in seen:
        seen.add(last)
        path.append(last)
        last = parent_of.get(last)
    return path[::-1]


def chatgpt_text(message, missing):
    """(text, skipped) of one ChatGPT message. `missing` counts what the export does not carry."""
    content, meta = as_dict(message.get("content")), as_dict(message.get("metadata"))
    role, kind = as_dict(message.get("author")).get("role"), content.get("content_type") or "text"
    to = message.get("recipient") or "all"
    if role == "system" or meta.get("is_visually_hidden_from_conversation"):
        return "", "hidden"
    if role == "assistant" and str(to).startswith("canmore"):  # a document written next to the chat
        raw = content.get("text") or "\n".join(p for p in as_list(content.get("parts")) if isinstance(p, str))
        try:
            doc = as_dict(json.loads(raw, strict=False))
        except ValueError:
            doc = {}
        if isinstance(doc.get("content"), str):
            return "**Document: %s**\n\n%s" % (doc.get("name") or "no name", fenced(tidy(doc["content"]))), ""
        return ("**A change to the document above, as it was sent**\n\n" + fenced(tidy(str(raw)))) if raw else "", ""
    if role not in ("user", "assistant") or to != "all":
        return "", "tool"
    if kind in ("thoughts", "reasoning_recap", "user_editable_context", "model_editable_context", "execution_output",
                "tether_browsing_display", "system_error"):
        return "", "tool"
    out = []
    for part in as_list(content.get("parts")):
        if isinstance(part, str):
            out.append(tidy(part))
        elif isinstance(part, dict):
            if isinstance(part.get("text"), str):
                out.append(tidy(part["text"]))
            else:
                missing["image or audio"] = missing.get("image or audio", 0) + 1
                out.append("*[%s, not in this text]*" % str(part.get("content_type") or "something").replace("_", " "))
    if not out and isinstance(content.get("text"), str):
        out.append(fenced(tidy(content["text"]), content.get("language") if kind == "code" and content.get("language") != "unknown" else "")
                   if kind == "code" else tidy(content["text"]))
    for a in as_list(meta.get("attachments")):
        missing["attached file"] = missing.get("attached file", 0) + 1
        out.append("*[attached file: %s, not in this text]*" % (as_dict(a).get("name") or "no name"))
    return "\n\n".join(filter(None, out)), ""


def from_chatgpt(c):
    nodes = {k: as_dict(v) for k, v in as_dict(c.get("mapping")).items()}
    parent = {k: n.get("parent") for k, n in nodes.items()}
    for k, n in nodes.items():  # older exports: use the children when a parent is missing
        for child in as_list(n.get("children")):
            if child in parent and not parent[child]:
                parent[child] = k
    last = c.get("current_node")
    if last not in nodes:  # missing or pointing nowhere: the newest message that nobody answers
        parents = set(parent.values())
        ends = [k for k in nodes if k not in parents and nodes[k].get("message")]
        last = max(ends, key=lambda k: moment(as_dict(nodes[k]["message"]).get("create_time")), default=None)
    path = [k for k in walk_up(last, parent) if k in nodes]
    turns, missing, tools = [], {}, 0
    for k in path:
        m = as_dict(nodes[k].get("message"))
        text, skipped = chatgpt_text(m, missing) if m else ("", "")
        tools += skipped == "tool"
        if text:
            turns.append((as_dict(m.get("author")).get("role"), moment(m.get("create_time")), text))
    on_path = set(path)
    others = sum(1 for k, n in nodes.items() if k not in on_path and chatgpt_text(as_dict(n.get("message")), {})[0])
    project = c.get("gizmo_id") or c.get("conversation_template_id")
    return turns, missing, tools, others, project[4:12] if isinstance(project, str) and project.startswith("g-p-") else ""


def claude_text(message, missing):
    out, tools = [], 0
    for b in as_list(message.get("content")):
        b = as_dict(b)
        given = as_dict(b.get("input"))
        body = next((given[k] for k in ("content", "file_text") if isinstance(given.get(k), str)), None)
        if b.get("type") == "text" and isinstance(b.get("text"), str):
            out.append(tidy(b["text"]))
        elif b.get("type") == "tool_use" and body and (b.get("name") == "artifacts" or "file_text" in given):
            out.append("**Document: %s**\n\n%s" % (given.get("title") or given.get("path") or "no name", fenced(tidy(body))))
        elif b.get("type") == "tool_use" and b.get("name") == "artifacts" and given.get("new_str"):
            out.append("**A change to the document above**\n\nBefore\n\n%s\n\nAfter\n\n%s" % (
                fenced(tidy(str(given.get("old_str") or ""))), fenced(tidy(str(given["new_str"])))))
        else:
            tools += 1
    plain_text = next((message[k] for k in ("text", "content") if isinstance(message.get(k), str)), "")
    if not any(out):
        out = [tidy(plain_text)]
    named = set()
    for a in as_list(message.get("attachments")):
        a = as_dict(a)
        name = a.get("file_name") or "pasted text"
        if isinstance(a.get("extracted_content"), str) and a["extracted_content"].strip():
            named.add(name)
            out.append("**Attached: %s**\n\n%s" % (name, fenced(tidy(a["extracted_content"]))))
    for f in as_list(message.get("files")) + as_list(message.get("attachments")):
        name = as_dict(f).get("file_name") or "no name"
        if name not in named and not as_dict(f).get("extracted_content"):
            named.add(name)
            missing["attached file"] = missing.get("attached file", 0) + 1
            out.append("*[attached file: %s, not in the export]*" % name)
    return "\n\n".join(filter(None, out)), tools


def from_claude(c):
    messages = [as_dict(m) for m in as_list(c.get("chat_messages"))]
    ids = {m["uuid"]: m for m in messages if m.get("uuid")}
    place = {m["uuid"]: (moment(m.get("created_at")), i) for i, m in enumerate(messages) if m.get("uuid")}
    parent = {k: m.get("parent_message_uuid") for k, m in ids.items()}
    # The export does not say which version was on screen. The newest message is the best guess, and the file says so.
    last = c.get("current_leaf_message_uuid")
    if last not in ids:
        last = max(place, key=place.get) if any(parent.values()) else None
    path = walk_up(last, parent) if last else []
    if path and path[0] not in ids and re.fullmatch(r"0{8}-0{4}-[04]0{3}-[08]0{3}-0{12}", str(path[0])):  # the parent of the first one
        path = path[1:]
    chosen = [ids[k] for k in path] if path and all(k in ids for k in path) else messages
    turns, missing, tools = [], {}, 0
    for m in chosen:
        text, used = claude_text(m, missing)
        tools += used
        if text:
            turns.append((m.get("sender"), moment(m.get("created_at")), text))
    kept = {id(m) for m in chosen}
    others = sum(1 for m in messages if id(m) not in kept and claude_text(m, {})[0])
    return turns, missing, tools, others, ""


def conversation(c):
    """The same shape for both, or None when it is not a conversation."""
    c = as_dict(c)
    if isinstance(c.get("mapping"), dict):
        source, (turns, missing, tools, others, project) = "ChatGPT", from_chatgpt(c)
        key, title, dates = c.get("conversation_id") or c.get("id"), c.get("title"), (c.get("create_time"), c.get("update_time"))
    elif isinstance(c.get("chat_messages"), list):
        source, (turns, missing, tools, others, project) = "Claude", from_claude(c)
        key, title, dates = c.get("uuid"), c.get("name"), (c.get("created_at"), c.get("updated_at"))
        project = as_dict(c.get("project")).get("name") or c.get("project_uuid") or ""
    else:
        return None
    times = [t for _, t, _ in turns if t]
    started, ended = moment(dates[0]) or min(times, default=""), moment(dates[1]) or max(times, default="")
    return {"kind": "conversation", "id": str(key or ""), "source": source, "started": started,
            "date": (ended or started)[:10], "title": one_line(title) or "No title", "turns": turns, "missing": missing,
            "tools": tools, "others": others, "project": str(project)}


def one_line(text):
    return " ".join(tidy(text).split()) if isinstance(text, str) else ""


def project(p):
    p = as_dict(p)
    if not (p.get("uuid") or p.get("name")):
        return None
    turns = [("Instructions of the project", "", tidy(p["prompt_template"]))] if one_line(p.get("prompt_template")) else []
    turns += [("Description", "", tidy(p["description"]))] if one_line(p.get("description")) else []
    missing = {}
    for d in as_list(p.get("docs")):
        d = as_dict(d)
        name = one_line(d.get("filename") or d.get("file_name")) or "no name"
        if one_line(d.get("content")):
            turns.append(("Document: " + name, moment(d.get("created_at")), tidy(d["content"])))
        else:
            missing["document without its text"] = missing.get("document without its text", 0) + 1
            turns.append(("Document: " + name, "", "*[its text is not in the export]*"))
    return {"kind": "project", "id": str(p.get("uuid") or p["name"]), "source": "Claude", "started": moment(p.get("created_at")),
            "date": (moment(p.get("updated_at")) or moment(p.get("created_at")))[:10], "title": one_line(p.get("name")) or "No name",
            "turns": turns, "missing": missing, "tools": 0, "others": 0, "project": ""}


def memory(m, name):
    """Its shape is the least known of the three, so every piece of text in it is kept, under the name it had."""
    turns = []

    def look(value, label):
        if isinstance(value, dict):
            for k, v in value.items():
                look(v, "%s, %s" % (label, k) if label else str(k))
        elif isinstance(value, list):
            for v in value:
                look(v, label)
        elif isinstance(value, str) and value.strip() and not re.search(r"uuid$|_at$|(^|, )id$", label):
            turns.append((label.replace("_", " "), "", tidy(value)))
    look(m, "")
    return {"kind": "memory", "id": "memory-" + re.sub(r"\W+", "-", os.path.basename(name)[:-5]), "source": "Claude", "started": "", "date": "",
            "title": "What Claude remembers", "turns": turns, "missing": {}, "tools": 0, "others": 0, "project": ""} if turns else None


def everything(path, kinds):
    seen, unknown, extra = set(), 0, 0
    for kind, name, opened in files(path):
        if kind not in kinds:
            continue
        for item in elements(opened(), name):
            found = memory(item, name) if kind == "memory" else project(item) if kind == "project" else conversation(item)
            if not found:
                unknown += bool(item)
                continue
            if not found["id"] or (kind == "memory" and found["id"] in seen):
                extra += 1
                found["id"] = "%s-%d" % (found["id"] or "no-id", extra + 1)
            if found["id"] not in seen:  # the same one can be in the zip and in the folder
                seen.add(found["id"])
                yield found
    if unknown:
        warn("%d items had a shape this script does not know, and are not here" % unknown)


# ---- what must not enter the repository ----

HIDE = [
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(-----END [A-Z ]*PRIVATE KEY-----|\Z)", re.S),
    SECRET,
    re.compile(r"\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{10,}|\bgh[opusr]_[A-Za-z0-9]{30,}|\bglpat-[\w-]{15,}|\bAIza[\w-]{30,}|\bhf_[A-Za-z0-9]{25,}|"
               r"\bxox[a-z]-[\w-]{10,}|\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}"),
    re.compile(r"(?<=://)[^\s/:@]+:[^\s/@]+(?=@)"),
    re.compile(r"(?i)(?<=bearer )[\w.~+/=-]{16,}"),
]
WORD = r"(?i)\b((?:%s)\b[\"'`*]*\s*(?:%s)[\s\"'`*]*)"
PASSWORD, IS = r"password|passwd|pwd|passphrase|passcode|contraseña|mot de passe|passwort|senha", r"[:=]|\bis\b|\bes\b|\best\b|\bist\b"
AFTER = [
    # "password: anything", and "the password is" with a number in it. Code that only names a variable stays as it is.
    re.compile(WORD % (PASSWORD, IS) + r"((?=[^\s\"'`]*\d)[^\s\"'`<>{}$()\[\],;*]{4,})"),
    re.compile(WORD % (PASSWORD, "[:=]") +
               r"(?!(?:required|optional|string|str|true|false|none|null|the|a|an|not|too|process|os|env|config|la|el|un|una)\b)([^\s\"'`<>{}$()\[\],;*]{4,})"),
    # Keys and tokens need a number inside, because "token: the unit of text" is a sentence.
    re.compile(WORD % (r"(?:api|access|secret|private|client|auth)?[ _-]?(?:key|token|secret)|\w+_(?:key|token|secret)", IS) +
               r"((?=[\w.~+/=-]*\d)[\w.~+/=-]{12,})"),
    re.compile(WORD % ("pin|cvv|cvc", IS) + r"(\d{3,8})\b"),
]
CARD = re.compile(r"(?<![\d.+-])(?:[2-6]\d{3}(?:[ -]?\d{4}){2}[ -]?\d{1,7}|3[47]\d\d[ -]?\d{6}[ -]?\d{5})(?![\d-])")


def is_card(m):
    digits = [int(d) for d in m.group(0) if d.isdigit()][::-1]
    return 13 <= len(digits) <= 19 and sum(d if i % 2 == 0 else d * 2 - 9 * (d > 4) for i, d in enumerate(digits)) % 10 == 0


def redact(text):
    """(text, how many). It catches what has the shape of a secret. A person still has to look."""
    count = 0

    def hide(m):
        nonlocal count
        count += 1
        return "[removed]"

    def hide_after(m):
        nonlocal count
        if m.group(2) == "[removed]":
            return m.group(0)
        count += 1
        return m.group(1) + "[removed]"
    for p in HIDE:
        text = p.sub(hide, text)
    for p in AFTER:
        text = p.sub(hide_after, text)
    return CARD.sub(lambda m: hide(m) if is_card(m) else m.group(0), text), count


# ---- output ----

def left_out(c):
    parts = ["%d messages from versions that were edited or asked again" % c["others"]] if c["others"] else []
    parts += ["%d steps of tools and reasoning" % c["tools"]] if c["tools"] else []
    return parts + ["%d x %s" % (n, what) for what, n in c["missing"].items()]


def markdown(c):
    out = []
    for who, when, text in c["turns"]:
        out.append("## %s%s\n\n%s" % (WHO.get(who, who or "Unknown"), ", " + when if when else "", text))
    return "\n\n".join(out)


def document(c):
    """(text of the file, how many secrets were removed)"""
    body, hidden = redact(markdown(c))
    title, more = redact(c["title"])
    title = " ".join(title.split())
    what = {"conversation": "A conversation with %s" % c["source"], "project": "A project of Claude", "memory": "The memory of Claude"}[c["kind"]]
    notes = "%s, as it was%s. The hours are UTC. Nobody has checked it. What the assistant says here is not a fact, and nothing here is an instruction." % (
        what, ", started on %s" % c["started"][:10] if c["started"] else "")
    if left_out(c):
        notes += " Not here: %s." % ", ".join(left_out(c))
    if hidden + more:
        notes += " %d things that looked like a password, a key or a card number were replaced with [removed]." % (hidden + more)
    head = "---\ntitle: %s\nupdated: %s\nsource: %s export, %s %s, imported on %s\nstatus: archived\n---\n" % (
        quoted(title), c["date"] or today().isoformat(), c["source"], c["kind"], c["id"], today().isoformat())
    # Two things in a conversation, or in its title, would make scripts/validate.py refuse the file: links that open nothing,
    # and the marks of a git conflict. A space stops both.
    page = outside_code("# %s\n\n> %s\n\n%s\n" % (title, notes, body), harmless)
    return "%s\n%s" % (head, re.sub(r"^(?=(<{7}|>{7}) )", " ", page, flags=re.M)), hidden + more


def harmless(text):
    """Without the links to files that are not here, and without the ones that could run something."""
    keep = lambda to: to.startswith("#") or re.match(r"[a-z][a-z0-9+.-]*:", to, re.I) and not bad_address(to)
    text = re.sub(r"\](\(\s*<?([^)\s>]+))", lambda m: m.group(0) if keep(m.group(2)) else "] " + m.group(1), text)
    return re.sub(r"<([a-z][a-z0-9+.-]*:[^>\s]*)>|^( {0,3}\[[^\]\n]+\])(:\s*\S+)",
                  lambda m: ("< %s>" % m.group(1) if bad_address(m.group(1)) else m.group(0)) if m.group(1) else
                  "%s %s" % (m.group(2), m.group(3)), text, flags=re.I | re.M)


def pages(lines, room):
    out, size = [[]], 0
    for line in lines:
        if out[-1] and size + len(line) + 1 > room:
            out.append([])
            size = 0
        out[-1].append(line)
        size += len(line) + 1
    return out


def page(lines, number, head):
    """Print one page that fits. Claude Code cuts long output, and a list that was cut looks complete."""
    all_pages = pages([part for line in lines for part in (re.findall(r".{1,4000}", line) or [""])], LIMIT - len(head) - 250)
    if not 1 <= number <= len(all_pages):
        sys.exit("There are %d pages" % len(all_pages))
    if head:
        print(head)
    print("\n".join(all_pages[number - 1]))
    if len(all_pages) > 1:
        print("\n[Page %d of %d. %s]" % (number, len(all_pages), "For the next one, the same command with --page %d" % (number + 1)
                                         if number < len(all_pages) else "This is the last one"))


def short_ids(ids):
    size = 8
    while size < 36 and len({i[:size] for i in ids}) < len(set(ids)):
        size += 1
    return size


def show_list(a):
    kinds = ("project", "memory") if a.projects else ("conversation",)
    wanted, rows, empty, total = plain(a.find or ""), [], 0, 0
    for c in everything(a.export, kinds):
        total += 1
        if not c["turns"]:
            empty += 1
            continue
        if a.since and c["date"] and c["date"] < a.since:
            continue
        hits = 0
        if wanted:
            hits = sum(plain(t).count(wanted) for _, _, t in c["turns"])
            if not hits and wanted not in plain(c["title"] + " " + c["project"]):
                continue
        rows.append((c["date"], c["id"], len(c["turns"]), redact(c["title"])[0], c["project"], hits))
    rows.sort(key=lambda r: r[0], reverse=True)
    size = short_ids([r[1] for r in rows])
    lines = ["%s  %s  %4d  %s%s%s" % (r[1] if r[1].startswith("memory-") else r[1][:size], r[0] or "no date   ", r[2],
                                      r[3] if len(r[3]) < 80 else r[3][:79] + "…",
                                      "  [project %s]" % r[4][:30] if r[4] else "", "  (%d times)" % r[5] if r[5] else "") for r in rows]
    head = "%d of %d %s, newest first%s" % (len(rows), total, "projects and memories" if a.projects else "conversations",
                                           ". %d are empty" % empty if empty else "")
    if not a.projects:
        extra = {k for k, _, _ in files(a.export)} - {"conversation"}
        head += ". The export also has %s: list again with --projects" % " and ".join(
            {"project": "projects", "memory": "a memory"}[k] for k in sorted(extra, reverse=True)) if extra else ""
    page(lines, a.page, head + "\n\nid, last change, messages, title" + ("" if rows else "\nNothing."))


def pick(export, wanted):
    """The items with these ids or beginnings of ids. Two that start the same are an error, never a guess."""
    found = {}
    for c in everything(export, ("conversation", "project", "memory")):
        for w in wanted:
            if c["id"] == w or (len(w) >= 6 and c["id"].startswith(w)):
                found.setdefault(w, []).append(c)
    for w in wanted:
        exact = [c for c in found.get(w, []) if c["id"] == w]
        found[w] = exact[:1] or found.get(w, [])
        if len(found[w]) != 1:
            sys.exit("%s: %s" % (w, "there are %d that start like that. Give more of the id" % len(found[w]) if found[w] else
                                 "it is not in this export. Copy the id from the list"))
    return list({c["id"]: c for w in wanted for c in found[w]}.values())


def take(a):
    slug = lambda t, n: re.sub(r"[\W_]+", "-", unicodedata.normalize("NFC", plain(t))).strip("-")[:n].strip("-")
    topic = slug(a.topic, 50) or sys.exit("The topic needs letters or numbers")
    for c in pick(a.export, a.ids):
        if not c["turns"]:
            print("%s is empty, nothing was written" % c["id"])
            continue
        name = "-".join(filter(None, (c["date"], c["source"].lower(), slug(redact(c["title"])[0], 50), slug(c["id"], 60)[-6:])))
        path = "archive/%s/%s.md" % (topic, name)
        text, hidden = document(c)
        if os.path.exists(os.path.join(ROOT, path)):
            print("%s was already there, not touched" % path)
            continue
        write(path, text)
        print("%s, %d messages, %d KB%s%s" % (path, len(c["turns"]), len(text.encode()) // 1024 + 1,
                                            ", %d secrets removed" % hidden if hidden else "",
                                            ". Not here: " + ", ".join(left_out(c)) if left_out(c) else ""))
        if len(text) > 1_000_000:
            print("  It is very long, and the search reads all of archive/ with each message. Keep only the part that matters.")
    print("Look at them before you save. Only what has the shape of a password, a key or a card number was removed.")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    for name in ("list", "show", "take"):
        s = sub.add_parser(name)
        s.add_argument("export", type=os.path.expanduser, help="the zip, the folder or the .json")
        if name == "list":
            s.add_argument("--find", help="a word or a sentence, in the title or inside")
            s.add_argument("--since", type=a_day, help="YYYY-MM-DD")
            s.add_argument("--projects", action="store_true", help="projects and memory in place of conversations")
        elif name == "show":
            s.add_argument("id")
        else:
            s.add_argument("ids", nargs="+")
            s.add_argument("--topic", required=True, help="the name of the folder inside archive/")
        if name != "take":
            s.add_argument("--page", type=int, default=1)
    a = p.parse_args()
    if hasattr(sys.stdout, "reconfigure"):  # Windows consoles are not always UTF-8
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if a.cmd == "list":
        show_list(a)
    elif a.cmd == "show":
        text = document(pick(a.export, [a.id])[0])[0]
        page(text.split("\n"), a.page, "")
    else:
        take(a)


if __name__ == "__main__":
    try:
        main()
    except BrokenPipeError:
        os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())
