"""All the tests, one file in each process, as many at once as the computer has cores.

  python3 tests/all.py                      all of them
  python3 tests/all.py test_brain test_safe only these files

It says one line for each file, and at the end the whole output of the ones that failed."""
import glob, os, re, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
ALONE = ("test_many", "test_speed")  # they measure how long something takes, so nothing else runs beside them


def one(path):
    began = time.time()
    folder, name = os.path.split(path)
    r = subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", folder, "-p", name, "-v"], cwd=os.path.dirname(HERE),
                       stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf-8", errors="replace")
    ran = re.search(r"^Ran (\d+) test", r.stdout, re.M)
    good = r.returncode == 0 and ran is not None
    print("%-6s %-22s %3s tests, %d seconds" % ("ok" if good else "FAILED", name[:-3], ran.group(1) if ran else "no", time.time() - began), flush=True)
    return name, good, r.stdout


def main(only):
    files = sorted(glob.glob(os.path.join(HERE, "test_*.py")) + glob.glob(os.path.join(HERE, "attacks", "test_*.py")), key=os.path.getsize, reverse=True)
    if only:
        names = {os.path.basename(p)[:-3] for p in files}
        missing = [o for o in only if o not in names]
        if missing:
            sys.exit("There is no file of tests called " + ", ".join(missing))
        files = [p for p in files if os.path.basename(p)[:-3] in only]
    alone = [p for p in files if os.path.basename(p)[:-3] in ALONE]
    with ThreadPoolExecutor(max_workers=max(2, os.cpu_count() or 2)) as pool:
        done = list(pool.map(one, [p for p in files if p not in alone]))
    done += [one(p) for p in alone]
    bad = [d for d in done if not d[1]]
    for name, _, out in bad:
        print("\n==== %s\n%s" % (name, out))
    print("\n%d files, %s" % (len(done), "all right" if not bad else "FAILED: " + ", ".join(b[0] for b in bad)))
    return 1 if bad else 0


if __name__ == "__main__":
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main(sys.argv[1:]))
