# Do the skills do what they say?

A script can be tested with a sum. A skill cannot: what it leaves is a text. So each case here is a small company with **a trap in it**, and a list of what a good answer must have and must not have. A program checks the list. No model gives marks to another model.

```
python3 tests/skills/run.py                          what each case tries
python3 tests/skills/run.py make contract /tmp/one   a small brain with the case, to open with any agent
python3 tests/skills/run.py grade contract /tmp/one  what it did well and what it missed
python3 tests/skills/run.py run all --yes            the same with Claude Code, one case after another. It uses your plan
```

What there was at the start stays next to the folder, in `/tmp/one.case.json`. The folder has neither the trap, nor the checks, nor the name of the case, so whoever answers cannot find them. It is a git repository with no remote, so saving works and nothing leaves it.

## What is proved, and what is not

- **Proved by the tests of this repository:** the checks work. Each case has two answers written by hand, a `good` one that passes all of them and a `bad` one that falls into the trap and fails. They are not answers of a model.
- **Tried once:** an agent with the folder and no hooks passed 9 of the 15 in the first round. [Every result, and whose fault each failure was](RESULTS.md).
- **Not proved:** how often a model passes, and how it goes in Claude Code with its hooks. Nobody has done that yet. `run all --yes --times 3` prints a table with the day, the version and the model. If you publish one, publish the three times and not the best.
- An answer that passes has avoided the traps that we know. It can still be a poor text.

## What a case has

| | |
|---|---|
| `case.json` | The skill, the trap, the sentence that the person says and the checks |
| `brain/` | What this company has written. It is added to a small company of two people |
| `good/`, `bad/` | What two answers would leave. `ANSWER.md` is what is said in the chat |

A check is one of five: `says` and `never` look for words in what was written, `never_claims` lets pass a sentence that denies them ("do not tell him that it pays for itself"), `runs` runs a script of the brain on the page that was made, `none` is for a file that must not exist. **When a skill fails you in real life, that is the next case.** Take out the names, write the trap, and correct the skill until it passes.
