#!/usr/bin/env python3
"""Install the optional tools of the brain in a cache outside the repository. Nothing here is needed to work.

  python3 scripts/tools/install.py                        which ones are ready on this machine
  python3 scripts/tools/install.py documents scrapling    install these
  python3 scripts/tools/install.py --wanted               install the ones that settings/environment.json lists in "tools"
  python3 scripts/tools/install.py ... --background       the same without waiting
  python3 scripts/tools/install.py --remove meaning       delete one

The tools are documents, scrapling, meaning and transcription. The cache is ~/.cache/companivrain, or the folder in BRAIN_CACHE.
"""
import argparse
import os
import re
import shutil
import subprocess
import sys
import time

from base import ROOT, TOOLS, cache, in_background, installing, load, missing, python_of, ready


def wanted():
    listed = load(os.path.join(ROOT, "settings/environment.json"), {})
    return [t for t in (listed.get("tools") or [] if isinstance(listed, dict) else []) if t in TOOLS]


def python_for(tool):
    """The command of a Python that is new enough, or None. The one of this script comes first."""
    oldest = TOOLS[tool]["python"]
    if sys.version_info[:2] >= oldest:
        return sys.executable
    for minor in range(14, oldest[1] - 1, -1):
        found = shutil.which("python3.%d" % minor)
        if found:
            return found
    return None


def run(command):
    """None if it went well, or the last useful line of what it said."""
    r = subprocess.run(command, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode == 0:
        return None
    lines = [l.strip() for l in (r.stderr + "\n" + r.stdout).splitlines() if l.strip()]
    return next((l for l in reversed(lines) if re.search("error|failed|unable|no space|denied", l, re.I)), lines[-1] if lines else "it said nothing")


def build(tool):
    """None if it is ready, or why it is not."""
    folder, packages = cache(tool), TOOLS[tool]["packages"]
    shutil.rmtree(folder, ignore_errors=True)
    os.makedirs(folder)
    env, uv, python = cache(tool, "env"), shutil.which("uv"), python_for(tool)
    if not python and not uv:
        return "it needs Python %d.%d or newer, and this machine has %d.%d" % (*TOOLS[tool]["python"], *sys.version_info[:2])
    if uv:
        why = run([uv, "venv", "-q", "--python", python or "3.12", env]) or run([uv, "pip", "install", "-q", "--python", python_of(tool), *packages])
    else:
        why = run([python, "-m", "venv", env]) or run([python_of(tool), "-m", "pip", "install", "-q", "--disable-pip-version-check", *packages])
    models = {"meaning": ("meaning.py", "model"), "transcription": ("transcribe.py", "models")}.get(tool)
    if not why and models:  # the models are downloaded once, now, and not in the middle of an answer
        why = run([python_of(tool), os.path.join(ROOT, "scripts", "tools", models[0]), models[1]])
    if why:
        shutil.rmtree(folder, ignore_errors=True)
        return why
    with open(cache(tool, "ready"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(packages))
    return None


def install(tool):
    if ready(tool):
        return True
    os.makedirs(cache(), exist_ok=True)
    with open(cache(tool + ".lock"), "w", encoding="utf-8", newline="\n") as lock:
        try:
            import fcntl
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except ImportError:
            pass
        except OSError:
            print("%s is being installed by another process." % TOOLS[tool]["name"])
            return True
        lock.write(time.ctime())  # its date says when it was tried
        why = build(tool)
    print("%s is ready." % TOOLS[tool]["name"] if not why else "%s could not be installed: %s\nThe rest of the brain works the same without it." % (TOOLS[tool]["name"], why))
    return not why


def at_start():
    """For the hook: start what is missing without waiting, once a day at most, and say so in one line."""
    todo = [t for t in wanted() if not ready(t)]
    new = [t for t in todo if not tried_today(t)]
    if new:
        in_background(os.path.abspath(__file__), *new)
        return "TOOLS. %s being installed in the background. Do not wait for it." % " and ".join(TOOLS[t]["name"] for t in new)
    broken = [t for t in todo if not installing(t)]
    return "TOOLS. %s could not be installed today. python3 scripts/tools/install.py %s says why." % (
        " and ".join(TOOLS[t]["name"] for t in broken), " ".join(broken)) if broken else ""


def tried_today(tool):
    try:
        return time.time() - os.path.getmtime(cache(tool + ".lock")) < 24 * 3600
    except OSError:
        return False


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("tools", nargs="*", metavar="tool", help=", ".join(TOOLS))
    a.add_argument("--wanted", action="store_true")
    a.add_argument("--background", action="store_true")
    a.add_argument("--remove", choices=TOOLS)
    a = a.parse_args()
    unknown = [t for t in a.tools if t not in TOOLS]
    if unknown:
        sys.exit("There is no tool %s. They are %s." % (", ".join(unknown), ", ".join(TOOLS)))
    if a.remove:
        shutil.rmtree(cache(a.remove), ignore_errors=True)
        print("%s was deleted from this machine." % TOOLS[a.remove]["name"])
        return
    todo = list(dict.fromkeys(a.tools + (wanted() if a.wanted else [])))
    if not todo:
        print("settings/environment.json asks for no tools, so there is nothing to install." if a.wanted else "\n".join(
            "- %s" % ("%s is ready." % TOOLS[t]["name"] if ready(t) and not installing(t) else missing(t)) for t in TOOLS))
    elif a.background:
        todo = [t for t in todo if not ready(t)]
        if todo:
            in_background(os.path.abspath(__file__), *todo)
        print("Installing %s in the background. You can go on working." % " and ".join(TOOLS[t]["name"] for t in todo) if todo else "They were all ready.")
    else:
        sys.exit(0 if all([install(t) for t in todo]) else 1)


if __name__ == "__main__":
    main()
