# What runs by itself

| | |
|---|---|
| `routines.json` | The jobs with an hour: what each one reads, what it writes and when it stops |
| `routine-log.csv` | One line for each time that one ran, with what it left |
| `routine-settled.csv` | What went wrong and somebody has already looked at |

Nothing runs because it is written here. You ask Claude Code to schedule the ones you want, with the skill rebuild. `python3 scripts/routines.py check` finds the ones that did not run, and the ones that said all was well and left nothing.
