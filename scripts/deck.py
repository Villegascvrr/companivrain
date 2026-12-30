#!/usr/bin/env python3
"""Slides from a page of text. The text is the document: it is checked, corrected and kept here. The slides are made from it.

  python3 scripts/deck.py check <page>                       what a reader will trip over. Exit 1 if something blocks
  python3 scripts/deck.py build <page> --out ~/deck.html     one file that opens anywhere: arrows to move, N for the notes, print for a PDF
  python3 scripts/deck.py build <page> --out dist/deck.html  the same, for who can only see this folder. git does not keep it

The header says `kind` (present, read, page or talk), `reader`, `ask` and, in a talk, `minutes`. Each slide starts with "## " and its sentence.
  ### 9 of 11          a big figure, and under it what it is
  Say: ...             what is said and not shown
  Source: ...          small, at the bottom. Any slide with a figure has one
"""
import argparse
import html
import os
import re
import sys

from common import ROOT, config, front_matter, read
from proof import figures, stems, text_of

KINDS = {  # words on each slide, words in all, minutes for each slide
    "present": (40, None), "read": (110, None), "page": (350, 350), "talk": (0, None)}
RATE = 130  # words that somebody says in a minute, without running
VAGUE = re.compile(r"\b(innovative|revolutionary|cutting[- ]edge|world[- ]class|best[- ]in[- ]class|leading|seamless\w*|holistic|synerg\w+|game[- ]chang\w+|disrupt\w*|next[- ]gen\w*|state of the art|robust|leverag\w+|unlock\w*|empower\w*|end[- ]to[- ]end|one[- ]stop)\b", re.I)


def slides_of(body):
    """[{title, lines, say, source}]"""
    out = []
    for line in body.split("\n"):
        if line.startswith("## "):
            out.append({"title": line[3:].strip(), "lines": [], "say": [], "source": []})
        elif out:
            m = re.match(r"(Say|Source): *(.*)$", line)
            if m:
                out[-1][m[1].lower()].append(m[2])
            elif out[-1]["say"] and not out[-1]["source"] and line.strip() and not line.startswith(("#", "|", "-", ">", "!")) and out[-1]["last"] == "say":
                out[-1]["say"][-1] += " " + line.strip()
                continue
            else:
                out[-1]["lines"].append(line)
            out[-1]["last"] = m[1].lower() if m else "" if line.strip() else out[-1].get("last", "")
    return out


def bare(lines):
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)|\]\([^)]*\)|^\|(?=.*-)[-| :]+\|$", " ", "\n".join(lines), flags=re.M)
    return re.sub(r"[#*_`|>\[\]]", " ", text)


def words(text):
    return len(re.findall(r"[^\W_][\w'’.,-]*", text))


def check(meta, slides):
    """[(blocks, what is wrong)]"""
    out = []
    bad, look = (lambda n, t: out.append((True, "slide %d. %s" % (n, t)))), (lambda n, t: out.append((False, "slide %d. %s" % (n, t))))
    kind = meta.get("kind", "")
    if kind not in KINDS:
        return [(True, "`kind` in the header has to be present, read, page or talk")]
    for k, why in (("reader", "who reads it, where and for how long"), ("ask", "what we ask for at the end")):
        if not meta.get(k):
            out.append((True, "`%s` is missing in the header: %s" % (k, why)))
    if not slides:
        return out + [(True, "there are no slides. Each one starts with \"## \"")]
    most, whole = KINDS[kind]
    total = 0
    for n, s in enumerate(slides, 1):
        on = words(bare([s["title"], *s["lines"]]))
        total += on
        length = words(s["title"])
        if kind != "talk" and not whole and on > most:
            bad(n, "%d words, and %d is what somebody reads in this kind of document. Take something out, do not make the letter smaller" % (on, most))
        if length < 4 and n > 1:
            bad(n, "\"%s\" is a label. The title says what the slide proves" % s["title"])
        if length > 16:
            bad(n, "the title has %d words. It does not fit in one breath" % length)
        if length > 12 and re.search(r"[.;] ", s["title"]):
            look(n, "the title has two ideas. Are they two slides?")
        lists, tables = sum(l.startswith(("- ", "* ")) for l in s["lines"]), len(re.findall(r"^\|(?=.*-)[-| :]+\|$", "\n".join(s["lines"]), re.M))
        if kind == "present" and lists > 4:
            bad(n, "%d points in a list. Nobody remembers the fifth" % lists)
        if tables > 1:
            bad(n, "%d tables" % tables)
        if any(re.search(r"\d", f[0]) for f in figures(bare([s["title"], *s["lines"]]))) and not s["source"] and kind != "talk":
            bad(n, "it has a figure and no `Source:`")
        if kind == "present" and not s["say"]:
            look(n, "nothing to say in it. Is the slide needed?")
        for m in VAGUE.finditer(bare([s["title"], *s["lines"], *s["say"]])):
            look(n, "\"%s\" says nothing that can be checked" % m[0])
    titles = [s["title"].lower() for s in slides]
    for t in {t for t in titles if titles.count(t) > 1}:
        out.append((True, "two slides have the same title: %s" % t))
    if whole and total > whole:
        out.append((True, "%d words, and one page holds about %d" % (total, whole)))
    if meta.get("ask") and not len(stems(meta["ask"]) & stems(bare([slides[-1]["title"], *slides[-1]["lines"], *slides[-1]["say"]]))) >= min(2, len(stems(meta["ask"]))):
        out.append((True, "the last slide does not ask for what the header says: %s" % meta["ask"]))
    spoken = words(" ".join(x for s in slides for x in s["say"])) + (total if kind == "talk" else 0)
    if meta.get("minutes") and spoken:
        have = float(re.match(r"[\d.]+", meta["minutes"])[0])
        need = spoken / RATE
        if need > have:
            out.append((True, "it takes %.1f minutes to say and there are %g" % (need, have)))
        elif kind == "talk" or kind == "present":
            out.append((False, "it takes %.1f of the %g minutes to say. The rest is for them" % (need, have)))
    return out


# ---- making the slides ----

def inline(text):
    text = html.escape(text)  # with the quotes, or a link could bring its own code
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"(?<!\*)\*([^*]+)\*(?!\*)", r"<em>\1</em>", text)
    text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    return re.sub(r"\[([^\]]+)\]\((https?://[^)\s]+)\)", r'<a href="\2">\1</a>', re.sub(r"\[([^\]]+)\]\((?!https?://)[^)]*\)", r"\1", text))


def picture(path, base):
    import base64
    full = os.path.normpath(os.path.join(ROOT, base, path))
    kind = {".png": "png", ".jpg": "jpeg", ".jpeg": "jpeg", ".webp": "webp", ".svg": "svg+xml"}.get(os.path.splitext(path)[1].lower())
    if not kind or not full.startswith(ROOT + os.sep) or not os.path.exists(full):
        sys.exit("The picture %s is not in the repository, or it is not a png, jpg, webp or svg." % path)
    with open(full, "rb") as f:
        return "data:image/%s;base64,%s" % (kind, base64.b64encode(f.read()).decode())


def body_of(lines, base):
    out, i, big = [], 0, []
    lines = [l.rstrip() for l in lines]
    while i < len(lines):
        l = lines[i]
        if l.startswith("### "):
            under = []
            i += 1
            while i < len(lines) and not lines[i].startswith("### ") and not lines[i].startswith(("|", "- ", "> ", "!")):
                if lines[i].strip():
                    under.append(lines[i].strip())
                elif under:
                    break
                i += 1
            big.append("<div><b>%s</b><p>%s</p></div>" % (inline(l[4:]), inline(" ".join(under))))
            nxt = next((x for x in lines[i:] if x.strip()), "")
            if not nxt.startswith("### "):
                out.append('<div class="big">%s</div>' % "".join(big))
                big = []
            continue
        if l.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                rows.append([c.strip() for c in lines[i].strip("|").split("|")])
                i += 1
            head, rest = rows[0], rows[2:]
            right = [bool(rest) and all(re.fullmatch(r"[\W\d]*\d[\W\d]*", r[k]) for r in rest if k < len(r)) for k in range(len(head))]
            cell = lambda tag, k, c: "<%s%s>%s</%s>" % (tag, ' class="n"' if k < len(right) and right[k] else "", inline(c), tag)
            out.append("<table>%s<tbody>%s</tbody></table>" % (
                "<thead><tr>%s</tr></thead>" % "".join(cell("th", k, c) for k, c in enumerate(head)) if any(head) else "", "".join("<tr>%s</tr>" % "".join(cell("td", k, c) for k, c in enumerate(r)) for r in rest)))
            continue
        if l.startswith(("- ", "* ")):
            items = []
            while i < len(lines) and lines[i].startswith(("- ", "* ")):
                items.append("<li>%s</li>" % inline(lines[i][2:]))
                i += 1
            out.append("<ul>%s</ul>" % "".join(items))
            continue
        if l.startswith("> "):
            out.append("<blockquote>%s</blockquote>" % inline(l[2:]))
        elif re.match(r"!\[([^\]]*)\]\(([^)]+)\)$", l):
            alt, src = re.match(r"!\[([^\]]*)\]\(([^)]+)\)$", l).groups()
            out.append('<img src="%s" alt="%s">' % (picture(src, base), html.escape(alt)))
        elif l.strip():
            out.append("<p>%s</p>" % inline(l))
        i += 1
    return "".join(out)


STYLE = """*{box-sizing:border-box;margin:0}html{background:#1b1b1b}body{font:400 34px/1.38 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#141414}
.s{width:1600px;height:900px;position:fixed;left:50%;top:50%;transform:translate(-50%,-50%) scale(var(--k,1));background:#fff;padding:96px 110px 84px;display:none;flex-direction:column}
.s.on{display:flex}.s h2{font-size:58px;line-height:1.12;letter-spacing:-.02em;font-weight:680;color:var(--c);max-width:24ch;text-wrap:balance}.s main{flex:1;display:flex;flex-direction:column;padding-top:72px;gap:34px;max-width:1300px;min-height:0;font-size:42px}
.s.first{background:var(--c);color:#fff}.s.first h2{color:#fff;font-size:86px;max-width:17ch}.s.first main{justify-content:flex-end;font-size:38px}.s.first footer{color:#fff}
.big{display:flex;gap:84px}.big>div{flex:1 1 0}.big b{display:block;font-size:136px;line-height:1;letter-spacing:-.04em;font-weight:700;color:var(--c);font-variant-numeric:tabular-nums}.big>div:nth-child(n+3):last-child b,.big>div:first-child:nth-last-child(n+3) b,.big>div:first-child:nth-last-child(n+3)~div b{font-size:104px}.big p{margin-top:18px;max-width:24ch}
ul{padding-left:1.1em;display:grid;gap:18px}li::marker{color:var(--c)}blockquote{font-size:56px;line-height:1.22;padding-left:40px;border-left:6px solid var(--c)}table{border-collapse:collapse;width:100%}th{text-align:left;font-weight:600;border-bottom:3px solid var(--c)}th,td{padding:16px 24px 16px 0;vertical-align:top}td{border-bottom:1px solid #d5d5d5}.n{text-align:right;font-variant-numeric:tabular-nums}
img{max-width:100%;max-height:560px;object-fit:contain;align-self:flex-start}footer{display:flex;justify-content:space-between;gap:40px;font-size:20px;color:#4b4b4b}a{color:inherit}
aside{display:none}body.notes .s{top:38%;transform:translate(-50%,-50%) scale(calc(var(--k,1)*.72))}body.notes .s.on+aside{display:block;position:fixed;left:0;right:0;bottom:0;height:26%;overflow:auto;background:#111;color:#fff;padding:22px 5vw;font-size:20px;line-height:1.5}
@media print{@page{size:1600px 900px;margin:0}html{background:#fff}.s{display:flex;position:relative;left:0;top:0;transform:none;break-after:page;-webkit-print-color-adjust:exact;print-color-adjust:exact}aside{display:none!important}}"""
SCRIPT = """const s=[...document.querySelectorAll('.s')];let i=Math.max(0,Math.min(s.length-1,(parseInt(location.hash.slice(1))||1)-1));
const go=n=>{i=Math.max(0,Math.min(s.length-1,n));s.forEach((e,k)=>{e.classList.toggle('on',k===i);e.setAttribute('aria-hidden',k!==i)});history.replaceState(null,'','#'+(i+1));document.title=s[i].querySelector('h2').textContent};
const fit=()=>document.documentElement.style.setProperty('--k',Math.min(innerWidth/1600,innerHeight/900));
addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey)return;const k=e.key;if(['ArrowRight','ArrowDown','PageDown',' ','Enter'].includes(k)){e.preventDefault();go(i+1)}else if(['ArrowLeft','ArrowUp','PageUp','Backspace'].includes(k)){e.preventDefault();go(i-1)}else if(k==='Home')go(0);else if(k==='End')go(s.length-1);else if(k==='n'||k==='N')document.body.classList.toggle('notes');else if(k==='f'||k==='F')document.documentElement.requestFullscreen?.()});
addEventListener('click',e=>{if(!e.target.closest('a'))go(i+(e.clientX<innerWidth*.3?-1:1))});let x=0;addEventListener('touchstart',e=>x=e.touches[0].clientX,{passive:true});
addEventListener('resize',fit);addEventListener('hashchange',()=>go((parseInt(location.hash.slice(1))||1)-1));fit();go(i);"""


def colour(meta):
    m = re.fullmatch(r"#[0-9a-fA-F]{6}", meta.get("colour", "")) or re.search(r"#[0-9a-fA-F]{6}\b", read("playbooks/brand.md"))
    return m[0] if m else "#1f2937"


def light(hexa):
    """Would white letters be hard to read on it? By the contrast of WCAG, 4.5 to 1."""
    part = lambda v: v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4
    r, g, b = (part(int(hexa[k:k + 2], 16) / 255) for k in (1, 3, 5))
    return 1.05 / (.2126 * r + .7152 * g + .0722 * b + .05) < 4.5


def build(meta, slides, base):
    out, name = [], html.escape(config()["company"])
    for n, s in enumerate(slides, 1):
        out.append('<section class="s%s" aria-label="%d of %d"><h2>%s</h2><main>%s</main><footer><span>%s</span><span>%s</span></footer></section><aside>%s</aside>' % (
            " first" if n == 1 else "", n, len(slides), inline(s["title"]), body_of(s["lines"], base), inline(" ".join(s["source"])), "%s, %d" % (name, n) if n > 1 else name,
            "".join("<p>%s</p>" % inline(p) for p in s["say"]) or "<p>Nothing to say in this one.</p>"))
    return '<!doctype html><html lang="%s"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s</title><style>:root{--c:%s}%s</style></head><body>%s<script>%s</script></body></html>\n' % (
        html.escape(meta.get("language", "en"), quote=True), html.escape(meta.get("title", "")), colour(meta), STYLE, "\n".join(out), SCRIPT)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("what", choices=("check", "build"))
    a.add_argument("page")
    a.add_argument("--out", default="")
    a = a.parse_args()
    meta, body = front_matter(text_of(a.page))
    slides = slides_of(body)
    found = check(meta, slides)
    for blocks, what in found:
        print("%s %s" % ("FIX " if blocks else "LOOK", what))
    if a.what == "check":
        print("%d slides, %d to fix." % (len(slides), sum(b for b, _ in found)))
        sys.exit(1 if any(b for b, _ in found) else 0)
    if any(b for b, _ in found):
        sys.exit("There is something to fix first. The slides are not made.")
    out = os.path.abspath(os.path.expanduser(a.out)) if a.out else sys.exit("Where? --out ~/deck.html")
    here, real = os.path.realpath(ROOT) + os.sep, os.path.realpath(out)
    if real.startswith(here) and not real.startswith(here + "dist" + os.sep) or not out.endswith(".html"):
        sys.exit("--out has to be an .html outside this repository, or in dist/, which git does not keep. What is kept here is the text, and the slides are made again from it.")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    if light(colour(meta)):
        sys.exit("%s is too light for white letters. Write a darker one in the header, colour: #123456" % colour(meta))
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write(build(meta, slides, os.path.dirname(a.page)))
    print("Written in %s. Look at every slide before you give it to anybody." % out)


if __name__ == "__main__":
    main()
