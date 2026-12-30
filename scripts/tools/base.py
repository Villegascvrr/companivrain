"""What the optional tools share: where they are installed, whether they are ready, and what to say when they are not.

Everything lives in a cache outside the repository, so nothing here can be saved by mistake and deleting the folder undoes it.
Standard library only, like the rest of the engine: the tools bring their own packages, in their own folder.
"""
import json
import os
import re
import shutil
import subprocess
import sys

SCRIPTS = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(SCRIPTS)
sys.path.insert(0, SCRIPTS)

# `python` is the oldest one that works. Its packages say so, and with an older one pip quietly installs an old version of them.
TOOLS = {
    "documents": {"name": "Documents to text", "packages": ["markitdown[pdf,docx,pptx,xlsx,xls,outlook]>=0.1.10,<0.2"], "python": (3, 10), "size": "about 300 MB"},
    # Only the part of Scrapling that reads a page. Its browsers are not installed, so nobody can use them by mistake.
    "scrapling": {"name": "Scrapling", "packages": ["scrapling>=0.5.4,<0.6", "markdownify>=1.2,<2"], "python": (3, 10), "size": "about 20 MB"},
    "meaning": {"name": "Search by meaning", "packages": ["fastembed>=0.10,<0.11"], "python": (3, 11), "size": "about 430 MB with its model"},
    # faster-whisper 1.2.1 cannot open a file with PyAV 18 or newer. sherpa-onnx tells the voices apart, which Whisper does not.
    "transcription": {"name": "Transcription on your computer", "packages": ["faster-whisper>=1.2.1,<2", "av>=11,<18", "sherpa-onnx>=1.13,<2"], "python": (3, 10), "size": "about 1 GB with its models"},
}


def cache(*parts):
    """BRAIN_CACHE, or the usual place for things that can be deleted."""
    home = os.environ.get("BRAIN_CACHE") or os.path.join(
        os.environ.get("XDG_CACHE_HOME") or os.environ.get("LOCALAPPDATA") or os.path.join(os.path.expanduser("~"), ".cache"), "companivrain")
    return os.path.join(home, *parts)


def python_of(tool):
    return cache(tool, "env", *(("Scripts", "python.exe") if os.name == "nt" else ("bin", "python")))


def ready(tool):
    """Installed, whole, and with the packages that this version of the brain asks for."""
    try:
        with open(cache(tool, "ready"), encoding="utf-8") as f:
            return f.read().split("\n") == TOOLS[tool]["packages"] and os.path.exists(python_of(tool))
    except OSError:
        return False


def installing(tool):
    """Whether another process is installing it now. The lock goes away with the process, also if somebody kills it."""
    try:
        import fcntl
        with open(cache(tool + ".lock"), encoding="utf-8") as f:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return False
    except ImportError:  # Windows has no such lock. Two installs at once only waste time
        return False
    except FileNotFoundError:
        return False
    except OSError:
        return True


def missing(tool):
    """One sentence for a person: what is missing and what to do."""
    t = TOOLS[tool]
    if installing(tool):
        return "%s is being installed now. Try again in a minute." % t["name"]
    return "%s is not installed on this machine, and nothing else depends on it. To install it, outside the repository (%s): python3 scripts/tools/install.py %s" % (
        t["name"], t["size"], tool)


def with_tool(tool):
    """Go on inside the environment of the tool. If it is not there, say so and stop."""
    if os.path.abspath(sys.prefix) == os.path.abspath(cache(tool, "env")):
        return
    if not ready(tool):
        sys.exit(missing(tool))
    sys.stdout.flush()
    sys.exit(subprocess.run([python_of(tool), *sys.argv], env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1"}).returncode)


def in_background(*args):
    """Start one of these scripts and do not wait for it. Its output goes to a file: a hook that leaves a child writing keeps the session waiting."""
    os.makedirs(cache(), exist_ok=True)
    command = [sys.executable, *args]
    if shutil.which("nice"):
        command = ["nice", "-n", "15", *command]
    with open(cache("background.log"), "a", encoding="utf-8", newline="\n") as log:
        subprocess.Popen(command, cwd=ROOT, stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)


def load(path, empty):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return empty


def store(path, value):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".new", "w", encoding="utf-8", newline="\n") as f:
        json.dump(value, f, ensure_ascii=False)
    os.replace(path + ".new", path)


def slug(text, size=60):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:size] or "file"
