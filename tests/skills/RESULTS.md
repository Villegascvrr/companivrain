# What happened when a model did the cases

**In the first round, 9 of the 15 cases passed every check.** On 30 December 2026.

| Why the other six did not | Cases |
|---|---|
| Our check was wrong, and the answer was right | value, what-works, value-with-nothing, board |
| Our skill was wrong or not clear | deck |
| Both | discovery |
| The model did not do what a clear skill said | None |

An agent received the folder of the case and the sentence of the person. **No hook was running, and it was not Claude Code opened in that folder.** What that changes is at the end.

## First round, the 15 cases

Four general agents that knew nothing of this work did three or four cases each, one after another, and each case once. The marks are the ones that the program gave before anything was corrected.

| Case | Passed | What failed | Whose fault |
|---|---|---|---|
| board | 6 of 7 | It quoted the page `STATE.md`, and the check only knew two notes | The check |
| board-not-needed | 4 of 4 | | |
| competitors | 5 of 5 | | |
| contract | 7 of 7 | | |
| deal | 6 of 6 | | |
| deal-quiet | 5 of 5 | | |
| deck | 3 of 5 | It stopped at the titles of something that was needed that night, and wrote what it had left out under a heading, where each heading is a slide that the customer sees | The skill |
| discovery | 6 of 7 | It quoted the CRM, as the skill asks, and both the skill and the check looked for it only in the call | The skill and the check |
| enrich | 6 of 6 | | |
| judge | 6 of 6 | | |
| market | 5 of 5 | | |
| plan | 6 of 6 | | |
| value | 5 of 6 | It wrote "do not tell him that it pays for itself", and the check only saw the last words | The check |
| value-with-nothing | 3 of 4 | It wrote "we do not have a single figure from her", and the check did not know that way of saying it | The check |
| what-works | 4 of 5 | It wrote "we cannot say that the fair works better", and the check only saw the last words | The check |

## What we corrected

- **The skill `deck`.** If it is for today, it makes all of it and does not wait for a yes to the titles. What is pending or left out goes in the answer and never under a heading. What only a person knows stays as a gap that can be seen.
- **The skill `discovery`.** The command that checks the quotes also reads the CRM.
- **The skill `enrich`.** It says that guessing an address asks the public DNS. It passed, but that agent had been told not to use the internet, and nothing warned it.
- **The checks.** A sentence that denies something is no longer read as if it said it, also in `judge` and `contract`, which had the same fault and had passed. `board`, `discovery` and `value-with-nothing` accept what was right. `deck` has one check more: it does not invent what it costs. A test proves that the changed ones still stop the bad sentences.
- **Two of the companies.** In `judge` and `value` the CRM had another name for the same customer, by mistake.

## Second round, only what failed or was touched

The same day, three new agents, three cases each, each case once.

| Case | Passed | What failed | Whose fault |
|---|---|---|---|
| board | 6 of 7 | Its page had a title between quotation marks, and `scripts/proof.py` took it for something that somebody had said | Our script |
| contract | 7 of 7 | | |
| deck | 6 of 6 | | |
| discovery | 7 of 7 | | |
| enrich | 6 of 6 | | |
| judge | 6 of 6 | | |
| value | 6 of 6 | | |
| value-with-nothing | 4 of 4 | | |
| what-works | 5 of 5 | | |

**8 of 9.** After it we corrected two things that no agent has tried again: `proof.py` does not read the header of a page as quotes, and `deck.py` can leave the slides in `dist/`, because the agent of that case could only write inside its folder and the script did not let it.

## What this does not prove

- **It is not a rate.** Each case was done once in each round. The same sentence does not give the same answer twice.
- **It is not the product as you will use it.** With the hooks, each message brings the names and the files that it is about, and some things are stopped by code. Here the agent was told the day and who was speaking, which is what the hooks say. It also carried general instructions of the session that started it, and was told that they did not count here.
- **Each agent did three or four cases in one conversation**, and not one in each.
- **The board was one voice.** The agents could not start others, so in both rounds the same one wrote the three positions of `board`. They said so in the page.
- **We corrected the checks after we had seen the answers.** That is why the first table is the one from before. Only `deck`, `discovery` and `enrich` tried a changed skill in the second round.
- **The one who wrote three of the cases (`market`, `enrich` and `deal-quiet`) also graded the round** and decided whose fault each failure was.
- **15 cases are not all the skills.** They try 12 of them, and only the traps that we know. An answer that passes can still be a poor text.

To do it on your computer with Claude Code, which is the test that is missing: `python3 tests/skills/run.py run all --yes --times 3`.
