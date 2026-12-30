#!/usr/bin/env python3
"""Saving with a pull request, for a repository where main is protected or for changes that a person has to look at.

  python3 scripts/pull_request.py merge "What changed"     what is committed here, in a pull request that goes in by itself
  python3 scripts/pull_request.py review "What changed"    what a person has to look at, in a pull request that waits for them

save.sh calls both, so nobody has to. In brain.json, "saving": {"how": "pull_request"} makes every save go through one, and
"review" is the list of folders and files that always wait for a person. "[review]" in the message does it once.

It talks to GitHub with the program gh if it is there, or with GH_TOKEN or GITHUB_TOKEN. Exit 0 done, 4 it is on GitHub and did not go in.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

import apart
from common import ROOT, SEEN, config, git, unsaved

MARK = "[review]"
WAITS = (0, 2, 4, 8)  # GitHub needs a moment to know if it can go in


def run(*args, env=None):
    r = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", env={**os.environ, **(env or {})})
    if r.returncode:
        raise SystemExit("NOT PUSHED. git %s: %s" % (args[0], (r.stderr or r.stdout).strip()[:300]))
    return r.stdout.strip()


def repository():
    m = re.search(r"[/:]([^/:]+)/([^/]+?)(?:\.git)?/*$", git("remote", "get-url", "origin").strip())
    return "%s/%s" % m.groups() if m else ""


def api(method, path, data=None):
    """(status, answer). gh knows who you are, so it goes first."""
    path = "repos/%s/%s" % (repository(), path)
    if shutil.which("gh"):
        r = subprocess.run(["gh", "api", "-X", method, path, *(["--input", "-"] if data is not None else [])], cwd=ROOT, capture_output=True, text=True, encoding="utf-8",
                           input=json.dumps(data) if data is not None else None, timeout=60)
        code = re.search(r"HTTP (\d+)", r.stderr)
        try:
            answer = json.loads(r.stdout) if r.stdout.strip() else {}
        except ValueError:
            answer = {}
        if r.returncode == 0:
            return 200, answer
        return int(code[1]) if code else 0, answer or {"message": r.stderr.strip()[:200]}
    head = {"Accept": "application/vnd.github+json", "Content-Type": "application/json", "User-Agent": "company-brain"}
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    if token:
        head["Authorization"] = "Bearer " + token
    ask = urllib.request.Request("https://api.github.com/" + path, method=method, headers=head, data=json.dumps(data).encode() if data is not None else None)
    try:
        with urllib.request.urlopen(ask, timeout=30) as r:
            return 200, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"{}")
        except ValueError:
            return e.code, {}
    except (urllib.error.URLError, OSError) as e:
        return 0, {"message": str(e)[:200]}


def branch_name(sha):
    who = re.sub(r"[^a-z0-9]+", "-", (git("config", "user.email").split("@")[0] or "somebody").lower()).strip("-")
    return "brain/%s-%s" % (who, sha[:8])


def open_one(branch, title, body):
    owner = repository().split("/")[0]
    code, found = api("GET", "pulls?state=open&base=main&head=%s:%s" % (owner, branch))
    if code == 200 and found:
        return found[0], ""
    code, pr = api("POST", "pulls", {"title": title[:250], "head": branch, "base": "main", "body": body})
    return (pr, "") if code == 200 and pr.get("number") else (None, pr.get("message") or "GitHub answered %d" % code)


def merge(title):
    sha = run("rev-parse", "HEAD")
    branch = branch_name(sha)
    run("push", "-q", "origin", "HEAD:refs/heads/" + branch)
    pr, why = open_one(branch, title, "Saved from a session. It goes in by itself.")
    if not pr:
        print("NOT IN MAIN. It is on GitHub in the branch %s, and the pull request could not be opened: %s" % (branch, why))
        return 4
    for wait in WAITS:
        time.sleep(wait)
        code, r = api("PUT", "pulls/%d/merge" % pr["number"], {"merge_method": "merge", "sha": sha})
        if code == 200 and r.get("merged"):
            api("DELETE", "git/refs/heads/" + branch)
            run("fetch", "-q", "--prune", "origin")
            apart.bring(run("rev-parse", "origin/main"))
            print("Saved to main. Pull request #%d" % pr["number"])
            return 0
        if code == 409:
            return 9  # main moved. save.sh brings it in and tries again
        code, now = api("GET", "pulls/%d" % pr["number"])
        if now.get("mergeable") is False:
            return 9
    print("NOT IN MAIN. The pull request #%d is open and GitHub does not let it in yet: %s. %s" % (
        pr["number"], r.get("message") or "no reason given", pr.get("html_url", "")))
    return 4


def to_review(files, marked):
    """Which of the changed files wait for a person. Who has met each way of working never does: every session writes it."""
    if marked:
        return files
    places = config()["saving"]["review"]
    return [f for f in files if f != SEEN and any(f == p or (p.endswith("/") and f.startswith(p)) or f.startswith(p + "/") for p in places)]


def changed():
    return sorted(unsaved(whole=True))


def review(title):
    """What needs a person goes to its own pull request, and leaves this copy until they say yes. The rest is saved as always.

    Nothing is lost on the way: the files leave this copy only when GitHub has them, and a reference here keeps them too.
    """
    files = to_review(changed(), MARK in title)
    if not files:
        return 0
    title = title.replace(MARK, "").strip()
    with tempfile.TemporaryDirectory() as folder:
        env = {"GIT_INDEX_FILE": os.path.join(folder, "index")}
        run("read-tree", "HEAD", env=env)
        run("add", "-A", "--", *files, env=env)
        sha = run("commit-tree", run("write-tree", env=env), "-p", "HEAD", "-m", title)
    branch = branch_name(sha) + "-review"
    run("update-ref", "refs/brain/review/" + sha[:8], sha)
    run("push", "-q", "origin", "%s:refs/heads/%s" % (sha, branch))
    there = set(git("ls-tree", "-r", "-z", "--name-only", "HEAD", "--", *files).split("\0"))
    for f in files:
        if f not in there:
            os.remove(os.path.join(ROOT, f))
    if [f for f in files if f in there]:
        run("checkout", "HEAD", "--", *[f for f in files if f in there])
    pr, why = open_one(branch, title, "This waits for a person, and nobody works with it until it goes in.\n\n" + "\n".join("- " + f for f in files))
    where = pr.get("html_url", "#%s" % pr["number"]) if pr else "in the branch %s, because the pull request could not be opened: %s" % (branch, why)
    print("WAITS FOR A PERSON: %s. %s. Until somebody merges it, the files here are as they were." % (", ".join(files[:6]), where))
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("merge", "review"):
        sys.exit(__doc__)
    sys.exit({"merge": merge, "review": review}[sys.argv[1]](sys.argv[2]))
