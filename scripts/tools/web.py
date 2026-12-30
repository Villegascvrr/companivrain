"""Read public pages with manners. It says who it is, obeys robots.txt, waits between requests and stops at every wall.

There is no option to skip any of this. A page that needs it is a page we do not read.
"""
import datetime
import gzip
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request

from base import cache

WHO = "companivrain/1.0 (reads public pages for a person, obeys robots.txt)"
# A site that closes the door to an AI agent closes it to us too, whatever name our program has.
NAMES = ("companivrain", "claudebot", "claude-user", "claude-searchbot", "claude-web", "anthropic-ai")
WAIT = 3  # seconds between two requests to one site, if the site does not ask for more
LONGEST = 60  # a site that asks for more than this between requests does not want a program
BIGGEST = 8_000_000
WALL = re.compile(r"just a moment|attention required|verify (that )?you are (a )?human|are you a robot|made by a human|unusual traffic|access denied|captcha", re.I)
# What a page looks like before its scripts have written it: hardly a word, or the empty box where they write.
EMPTY = re.compile(r"enable javascript|<div[^>]+id=[\"']?(root|app|__next|__nuxt)[\"']?[^>]*>\s*</div>", re.I)


class Stop(Exception):
    """Why a page was not read. Only `scripts` and `error` are failures of the tool. The others are the answer of the site."""

    def __init__(self, kind, why):
        super().__init__(why)
        self.kind = kind


# ---- robots.txt ----

def rules(text, name):
    """The (allow, path) rules and the delay for one agent: the ones written for it, or else the ones for everybody."""
    groups, agents, fresh = {}, [], True
    for line in text.splitlines():
        key, _, value = line.split("#")[0].partition(":")
        key, value = key.strip().lower(), value.strip()
        if key == "user-agent":
            agents = [value.lower()] if fresh else [*agents, value.lower()]
            fresh = False
            groups.setdefault(value.lower(), {"rules": [], "delay": 0})
        elif key in ("allow", "disallow", "crawl-delay"):
            fresh = True
            for a in agents:
                if key == "crawl-delay":
                    if re.fullmatch(r"\d+(\.\d+)?", value):
                        groups[a]["delay"] = float(value)
                elif value:
                    groups[a]["rules"].append((key == "allow", value))
    return groups.get(name) or groups.get("*") or {"rules": [], "delay": 0}


def allowed(found, path):
    """The longest rule that fits wins, and allow wins a tie. `*` is anything and `$` is the end, as in RFC 9309."""
    best, answer = -1, True
    for allow, rule in found["rules"]:
        pattern = re.escape(rule).replace(r"\*", ".*")
        if pattern.endswith(r"\$"):
            pattern = pattern[:-2] + "$"
        if re.match(pattern, path) and (len(rule) > best or (len(rule) == best and allow)):
            best, answer = len(rule), allow
    return answer


# ---- reading ----

class Alone(urllib.request.HTTPRedirectHandler):
    """Every jump is a new address, with its own robots.txt, so nobody follows one without looking."""

    def redirect_request(self, *_):
        return None


class Web:
    def __init__(self, wait=WAIT):
        self.wait, self.robots, self.last = max(1, wait), {}, {}
        self.open = urllib.request.build_opener(Alone()).open

    def ask(self, url):
        """One request: (status, headers, bytes)."""
        request = urllib.request.Request(url, headers={"User-Agent": WHO, "Accept-Encoding": "gzip", "Accept": "text/html,*/*;q=0.8"})
        try:
            with self.open(request, timeout=20) as r:
                status, headers, body = r.status, r.headers, r.read(BIGGEST)
        except urllib.error.HTTPError as e:
            status, headers, body = e.code, e.headers, e.read(BIGGEST) if e.fp else b""
        except (OSError, ValueError) as e:
            raise Stop("error", "%s did not answer (%s)" % (urllib.parse.urlsplit(url).netloc, getattr(e, "reason", e)))
        if headers.get("Content-Encoding") == "gzip":
            try:
                body = gzip.decompress(body)
            except (OSError, EOFError):
                pass
        return status, headers, body

    def allowed_at(self, url):
        """Stops if robots.txt says no, and waits what the site asks for."""
        parts = urllib.parse.urlsplit(url)
        if parts.scheme not in ("http", "https") or not parts.netloc:
            raise Stop("error", "%s is not the address of a page" % url)
        site = parts.scheme + "://" + parts.netloc
        if site not in self.robots:
            status, headers, body = self.ask(site + "/robots.txt")
            hops = 0
            while status in (301, 302, 303, 307, 308) and hops < 5:
                hops += 1
                status, headers, body = self.ask(urllib.parse.urljoin(site + "/robots.txt", headers.get("Location", "")))
            text = body.decode("utf-8", "replace")
            if status >= 500 or status in (401, 403, 429):
                raise Stop("robots", "%s does not let anybody read its robots.txt (%d), so we do not read the rest" % (parts.netloc, status))
            # No file means no rules. Some sites answer every address with a page, and that is no file either.
            self.robots[site] = [rules("" if status >= 400 or re.match(r"\s*<", text) else text, n) for n in NAMES]
            self.last[site] = time.monotonic()
        found = self.robots[site]
        path = (parts.path or "/") + ("?" + parts.query if parts.query else "")
        if not all(allowed(f, path) for f in found):
            raise Stop("robots", "The robots.txt of %s does not allow this page. We do not read it" % parts.netloc)
        pause = max(self.wait, *(f["delay"] for f in found))
        if pause > LONGEST:
            raise Stop("robots", "%s asks for %d seconds between pages. Read it by hand" % (parts.netloc, pause))
        time.sleep(max(0, self.last[site] + pause - time.monotonic()))
        self.last[site] = time.monotonic()

    def get(self, url):
        """(address where it ended, kind of file, bytes, text), or Stop. Each attempt is written down."""
        try:
            found = self.follow(url)
        except Stop as e:
            note(url, e.kind, str(e))
            raise
        note(url, "ok", "")
        return found

    def follow(self, url):
        for _ in range(6):
            self.allowed_at(url)
            status, headers, body = self.ask(url)
            if status not in (301, 302, 303, 307, 308):
                break
            url = urllib.parse.urljoin(url, headers.get("Location", ""))
        else:
            raise Stop("error", "%s goes from one address to another without end" % url)
        host = urllib.parse.urlsplit(url).netloc
        kind = headers.get_content_type()
        text = decode(headers, body) if kind.startswith("text/") or "html" in kind or "json" in kind or "xml" in kind else ""
        if status in (404, 410):
            raise Stop("gone", "There is no page at %s" % url)
        if status in (401, 402, 403, 407, 429, 451) or (status >= 400 and WALL.search(text[:4000])):
            raise Stop("wall", "%s refuses to show it (%d). We do not go around that" % (host, status))
        if status >= 400:
            raise Stop("error", "%s answered with an error (%d)" % (host, status))
        if "html" in kind:
            words = visible(text)
            if (len(words) < 700 and WALL.search(words)) or "cf-chl-" in text:
                raise Stop("wall", "%s asks for a proof that a person is reading. We do not go around that" % host)
            if len(words) < 400 and re.search(r"<input[^>]+type=[\"']?password", text, re.I):
                raise Stop("wall", "%s asks for a login. We do not go around that" % host)
            if len(words) < 60 or (len(words) < 300 and EMPTY.search(text)):
                raise Stop("scripts", "%s sends a page with almost no text. Its scripts probably write it, and that needs a normal browser" % host)
        return url, kind, body, text


def decode(headers, body):
    meta = re.search(rb"<meta[^>]+charset=[\"']?([\w-]+)", body[:3000], re.I)
    for name in (headers.get_content_charset(), meta and meta.group(1).decode("ascii"), "utf-8"):
        try:
            if name:
                return body.decode(name)
        except (LookupError, UnicodeDecodeError):
            pass
    return body.decode("utf-8", "replace")


def visible(text):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", re.sub(r"(?is)<(script|style|noscript|svg|head)\b.*?</\1>", " ", text))).strip()


# ---- what happened with each site ----

def host_of(url):
    host = urllib.parse.urlsplit(url if "//" in url else "//" + url).hostname or ""
    return host[4:] if host.startswith("www.") else host


def note(url, kind, why):
    """The gate in front of a paid tool reads this file. Only a failure of the tool opens it, never a no of the site."""
    os.makedirs(cache(), exist_ok=True)
    with open(cache("reads.jsonl"), "a", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps({"date": datetime.date.today().isoformat(), "site": host_of(url), "url": url, "result": kind, "why": why}, ensure_ascii=False) + "\n")


def reads():
    try:
        with open(cache("reads.jsonl"), encoding="utf-8") as f:
            return [json.loads(l) for l in f if l.strip()]
    except (OSError, ValueError):
        return []
