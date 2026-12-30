#!/usr/bin/env python3
"""One at a time in this copy of the brain: the agent that saves behind an answer, and whoever writes a row meanwhile.

  python3 scripts/alone.py COMMAND...     waits for its turn, runs the command and ends as it does

save.sh goes through here, and add_row and edit_row too. The system frees the turn when the process ends, also if it is killed.
Windows has another lock with the same result.
"""
import os
import subprocess
import sys
import time

import kept

WAIT = 45  # seconds
HELD = []


def hold(wait=WAIT):
    """Take the turn until this process ends. False if somebody else still has it."""
    if HELD or os.environ.get("BRAIN_ALONE"):  # we have it, or whoever started us does
        return True
    try:
        file = open(os.path.join(kept.folder(), "brain-save.lock"), "w", encoding="utf-8", newline="\n")
    except (OSError, TypeError):
        return True
    try:
        import fcntl
        take = lambda: fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except ImportError:
        import msvcrt
        take = lambda: msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
    end = time.monotonic() + wait
    while True:
        try:
            take()
            HELD.append(file)
            return True
        except OSError:
            if time.monotonic() > end:
                return False
            time.sleep(0.2)


if __name__ == "__main__":
    if not hold():
        sys.exit("NOT SAVED. Something else has been saving for %d seconds. Wait for it, and run this again." % WAIT)
    sys.exit(subprocess.call([kept.common.bash() if a == "bash" else a for a in sys.argv[1:2]] + sys.argv[2:], env={**os.environ, "BRAIN_ALONE": "1"}))
