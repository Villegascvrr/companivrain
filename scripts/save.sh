#!/usr/bin/env bash
# Save the brain: validate, commit, bring in main, fix ids, validate again, push.
# Usage: bash scripts/save.sh "What changed"
# With "[review]" in it, or in the folders that Settings says, a pull request waits for a person (scripts/pull_request.py).
set -eu
export PYTHONUTF8=1
here="$(cd "$(dirname "$0")/.." && pwd -P)"
cd "$here"

# First, what would stop it half way. Each problem in one sentence, with the command that solves it.
stop() { echo "NOT SAVED. $1"; [ -z "${2:-}" ] || printf '  %s\n' "$2"; exit 1; }
trap 'echo "NOT SAVED. Something went wrong at line $LINENO of scripts/save.sh, and what git said is above. Nothing is lost: your files are as they were."' ERR

# One at a time: the agent that saves behind an answer and somebody else could be here at once.
if [ -z "${BRAIN_ALONE:-}" ]; then
  if ! python3 -c 'import sys; sys.exit(sys.version_info < (3, 9))' 2>/dev/null; then
    stop "This needs Python 3.9 or newer, with the name python3. Get it from https://www.python.org/downloads/ and open a new terminal."
  fi
  exec python3 scripts/alone.py bash scripts/save.sh "$@"
fi
top="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$top" ] || [ "$(cd "$top" && pwd -P)" != "$here" ]; then
  stop "This folder is not a git repository yet. Run this and save again:" "cd \"$here\" && git init -b main"
fi
if [ -n "$(git diff --name-only --diff-filter=U)" ]; then
  echo "NOT SAVED. Finish this merge first:"; git diff --name-only --diff-filter=U; exit 2
fi
# Who is speaking signs, also in the cloud, and tables and documents are joined our way.
python3 -c 'import sys; sys.path.insert(0, "scripts"); import common; common.settle()' || true
email="${GIT_AUTHOR_EMAIL:-$(git config user.email || true)}"
if [ -z "$email" ] || [ -z "${GIT_AUTHOR_NAME:-$(git config user.name || true)}" ]; then
  lines="$(python3 -c '
import json, shlex
people = json.load(open("brain.json", encoding="utf-8")).get("people") or [{}]
print("\n  ".join("git config user.name %s && git config user.email %s" % (
    shlex.quote(p.get("name") or "Your Name"), shlex.quote(p.get("email") or "you@example.com")) for p in people))')"
  stop "Git does not know who you are. Run the line that is yours and save again:" "$lines"
fi
if ! git symbolic-ref -q HEAD >/dev/null; then
  stop "You are looking at an old version and not at a branch, so this could get lost. Run this and save again:" "git switch -c my-changes"
fi
remote="$(git remote get-url origin 2>/dev/null || true)"
case "$remote" in
  */companivrain | */companivrain.git | *:*/companivrain | *:*/companivrain.git)
    if ! grep -q '"example": *true' brain.json; then
      stop "origin is still the public repository of compani vrain, and your company does not go there. Make a private one, run this and save again:" "git remote set-url origin https://github.com/you/your-brain.git"
    fi ;;
esac

# One file that cannot go does not stop the rest. validate.py says which ones stay (brain-aside), and apart.py which ones wait for a
# yes (brain-hidden). Git is told of each one by name, because an exception in a .gitignore is stronger than .git/info/exclude.
hold="$(git rev-parse --git-dir)"
export BRAIN_SAVING=1
clean() { if [ -e "$hold/brain-aside" ] || [ -e "$hold/brain-aside.txt" ]; then rm -f "$hold/brain-aside" "$hold/brain-aside.txt"; fi; }
clean
stayed() {
  code=$?; trap - EXIT
  if [ -s "$hold/brain-aside.txt" ]; then
    echo "STAYED HERE. This could not go, and it did not stop the rest. Put it right and save again:"
    sed 's/^/- /' "$hold/brain-aside.txt"
    if [ "$code" = 0 ]; then code=1; fi
  fi
  clean
  exit "$code"
}
trap stayed EXIT
record() {  # a file with only another date has nothing to commit, and that is not a fault
  answer="$(git commit -q -m "$1" 2>&1)" || git diff --cached --quiet || { echo "NOT SAVED. Git did not take the commit. ${answer:-It did not say why. Look at the hooks in .git/hooks}"; exit 1; }
}
but() {
  these=(.)
  for list in "$hold/brain-hidden" "$hold/brain-aside"; do
    if [ -s "$list" ]; then while IFS= read -r file; do if [ -n "$file" ]; then these+=(":(exclude,top,literal)$file"); fi; done < "$list"; fi
  done
}
changes() {
  but
  if [ "${#these[@]}" = 1 ]; then git status --porcelain; else git status --porcelain --untracked-files=all -- "${these[@]}"; fi
}

python3 scripts/yes.py do
python3 scripts/stage_history.py || true  # it only counts. validate.py says it if it left something wrong
if [ -n "$(changes)" ]; then
  python3 scripts/ways.py keep || true  # who has met which way of working
  python3 scripts/elsewhere.py write >/dev/null || true  # AGENTS.md and the skills for the other tools follow the ones of Claude Code
fi
python3 scripts/validate.py --since origin/main || { echo "NOT SAVED. Fix the list above."; exit 1; }
if [ -s "$hold/brain-aside" ] && [ -z "$(changes)" ] && [ -z "$(git rev-list origin/main..HEAD 2>/dev/null)" ]; then
  sed 's/^/- /' "$hold/brain-aside.txt"; rm -f "$hold/brain-aside.txt"
  echo "NOT SAVED. Fix the list above."; exit 1
fi
how="$(python3 -c 'import sys; sys.path.insert(0, "scripts"); from common import config; s = config()["saving"]; print(s["how"], "review" if s["review"] else "")')"
case "$how ${1:-}" in *review*)
  if [ -n "$remote" ] && [ -n "$(changes)" ]; then
    python3 scripts/pull_request.py review "${1:?Usage: save.sh \"What changed\"}" || exit 3
    python3 scripts/validate.py --since origin/main || { echo "NOT SAVED. What is left needs what waits for a person. Fix the list above."; exit 1; }
    if [ -z "$(changes)" ] && [ -z "$(git rev-list origin/main..HEAD 2>/dev/null)" ]; then exit 0; fi
  fi ;;
esac
# What runs or instructs needs the yes of a person before it reaches the others, and the rest does not wait for it.
said="$(python3 scripts/apart.py out "${1:-What waits here}")" || { echo "$said"; exit 1; }
if [ -n "$said" ]; then
  echo "$said"
  case "$said" in *"NOT SHARED YET"*)
    if [ -z "$(changes)" ] && [ -z "$(git rev-list origin/main..HEAD 2>/dev/null)" ]; then echo "There was nothing else to save."; exit 0; fi ;;
  esac
fi
if [ -n "$(changes)" ]; then
  but; git add -A -- "${these[@]}"
  python3 scripts/keys.py added || { echo "NOT SAVED. Take that out and save again."; exit 1; }
  record "${1:?Usage: save.sh \"What changed\"}"
fi
if [ -z "$remote" ]; then
  echo "Committed. There is no remote called origin, so nothing was pushed. To share it, make a private repository and run:"
  echo "  git remote add origin https://github.com/you/your-brain.git"
  exit 0
fi

# Somebody else may push while we merge. Then we bring theirs in and try again, after a wait that is different for each one, so that
# ten people who save at once do not go on bumping into each other. PATIENCE is under the two minutes that Claude Code gives a command.
PATIENCE="${BRAIN_PATIENCE:-100}"; try=0; SECONDS=0
again() {
  if [ "$SECONDS" -ge "$PATIENCE" ]; then return 1; fi
  try=$((try + 1))
  top=$((try < 7 ? 1 << try : 128))  # tenths of a second: up to 0.2 the first time, twice as much each time, and never over 12.8
  wait=$((RANDOM % top + 1)); sleep "$((wait / 10)).$((wait % 10))"
}
while true; do
  if ! git fetch -q --prune origin; then
    echo "NOT PUSHED. Git cannot open $remote. The commit is safe in this clone."
    echo "  If the address is wrong: git remote set-url origin https://github.com/you/your-brain.git"
    echo "  If GitHub did not let you in: gh auth login (gh is at https://cli.github.com)"
    exit 3
  fi
  if git rev-parse -q --verify origin/main >/dev/null; then
    if ! git merge-base HEAD origin/main >/dev/null; then
      echo "NOT PUSHED. The repository of origin already has something in it that is not this brain, perhaps a README. The commit is safe in this clone."
      echo "  Make an empty repository, run this and save again: git remote set-url origin https://github.com/you/your-brain.git"
      exit 3
    fi
    rm -f "$(git rev-parse --git-dir)/brain-renumbered.json"
    if ! python3 scripts/apart.py merge origin/main; then
      if [ -z "$(git diff --name-only --diff-filter=U)" ]; then
        echo "NOT PUSHED. What the others saved could not come in, for what git says above. The commit is safe in this clone."; exit 3
      fi
      echo "NOT SAVED. Two people changed the same line and only one of them can stay:"
      git diff --name-only --diff-filter=U | sed 's/^/  /'
      echo "Look at both, ask if it is not clear, commit and run save.sh again."; exit 2
    fi
    python3 scripts/renumber.py
    if [ -n "$(changes)" ]; then
      but; git add -A -- "${these[@]}"
      record "Renumber ids that were already taken"
    fi
    python3 scripts/validate.py --since origin/main --again || { echo "NOT PUSHED. The merge left the list above."; exit 1; }
  fi
  if [ "$try" = 0 ] && git rev-parse -q --verify origin/main >/dev/null; then python3 scripts/changes.py origin/main HEAD; fi
  if [ "${how%% *}" = pull_request ] && git rev-parse -q --verify origin/main >/dev/null; then
    if [ -z "$(git rev-list origin/main..HEAD)" ]; then echo "Saved to main."; exit 0; fi
    code=0; python3 scripts/pull_request.py merge "${1:-$(git log -1 --no-merges --format=%s)}" || code=$?
    if [ "$code" = 9 ] && again; then continue; fi  # main moved in the meantime
    if [ "$code" = 9 ]; then break; fi
    exit "$code"
  fi
  if said="$(LC_ALL=C git push -q origin HEAD:main 2>&1)"; then
    if ! python3 -c 'import sys; sys.path.insert(0, "scripts"); import common; sys.exit(common.person_with(sys.argv[1]) is None)' "$email"; then
      echo "Nobody in brain.json has the email $email, so a session here cannot know who is talking. Put it in \"emails\" of the person there, or run: git config user.email \"the one in brain.json\""
    fi
    echo "Saved to main."; exit 0
  fi
  # Main moved between our fetch and our push, which is what happens when several people save. Anything else does not get better by waiting.
  case "$said" in
    *"fetch first"* | *"non-fast-forward"* | *"cannot lock ref"* | *"failed to update ref"* | *"incorrect old value"* | *"stale info"* | *"reference already exists"*)
      if ! again; then break; fi ;;
    *"protected branch"* | *GH006* | *GH013* | *"hook declined"*)
      echo "NOT PUSHED. Main is protected on $remote, so nobody can write in it directly. The commit is safe in this clone."
      echo '  Save with pull requests: in Settings, Claude Code, or "saving": {"how": "pull_request"} in brain.json. Then save again.'
      exit 3 ;;
    *)
      printf '%s\n' "$said" | sed 's/^/  /' | head -5
      echo "NOT PUSHED. The commit is safe in this clone. If it says that you have no permission, the owner of $remote has to invite you."
      exit 3 ;;
  esac
done
echo "NOT PUSHED. Others were saving all the time for $SECONDS seconds. The commit is safe in this clone. Run this again in a moment."
exit 3
