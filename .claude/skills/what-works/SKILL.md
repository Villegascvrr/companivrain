---
name: what-works
description: Counts what works and what does not in how we sell (which first contact goes on, which place gives customers, where deals stop), says how much each count can be trusted, and proposes one or two changes that a person approves or rejects. It also tests one thing against another, with the size and the day decided before. Use it once a month, before deciding where to look for customers, or when somebody asks "what is working?", "which channel is best?", "why do deals get stuck?", "let us try another first message", "which of the two is better?" or "should we stop doing this?". For one deal that has just closed use win-loss, and for the plan of the week use week.
---

# What works, and how sure we are

A company with thirty deals wants to learn from them, and nearly everything it sees is chance. Two rules come from there. **A script counts, and it says when it is too few. And a person decides**, because what we do next month depends on it.

## 1. Count

| | |
|---|---|
| `python3 scripts/works.py` | Which first contacts went past the first stage: by channel, country, type, place where we found them, tier, segment and what had just happened to them |
| `python3 scripts/works.py --count won` | The same, who bought |
| `python3 scripts/works.py stalls` | Where deals are stopped now, for how long, and from which stage we lost the others |
| `python3 scripts/market.py learn` | Who bought, who left and who said no, by each condition of the profile, and the customers that it would refuse |
| `python3 scripts/sources.py results` | What each place gave, also the ones that gave nothing |
| `python3 scripts/campaign.py results <id>` | The people who did not know us. They are counted apart |
| `python3 scripts/events.py result <id>` | Each fair, with its cost |

The range next to each rate is where the real one can be, 95 times out of 100. "Too few to tell" is an answer, and in a small company it is the usual one. **Do not order a list by a percentage of five.**

The tier is the one of today. If a company went to C because it said no, the tier explains nothing: look at when it changed before you say that it works.

Look for what the count leaves out before you believe it. A CRM where everybody answered is a CRM where nobody wrote down the ones who did not. If three of those are missing, the finding is that one.

## 2. From a count to a change

At most two each time. For each one, answer these before writing it:

1. **What would we do differently on Monday?** If nothing, it is a curiosity.
2. Could it be something else? The month, the person who went, that we only wrote to good ones. If two things changed at the same time, say that they cannot be told apart.
3. What does it cost if we are wrong? With few cases, propose only what is cheap to try and easy to undo.
4. How will we know? What we will count, and on which day.

The agent `skeptic` reads it, with the counts and without your conclusion, if it would cost money or stop something that somebody does.

## 3. Write it

In `playbooks/changes.md`:

- **Proposed**: an id of two or three words, the change in one sentence, what we saw with its numbers, the evidence as the script reads it (`won source=...`, or `none` and why), and the page where the rule would go.
- **Watching**: it seems true and it is one or two cases. With when we look again.

Then `python3 scripts/works.py changes`. It repeats the count of each proposal with today's data. If one no longer holds, take it to "No" yourself, with "it stopped being true" and the day.

**A change that somebody rejected is not proposed again** with other words. If there are new facts, say in the first line that it was rejected and what is different now.

## 4. A person decides

They appear in the app, in Learnings, under "The agent proposes a change", with Approve and Reject. The answer is kept in `crm/proposals.csv`. If they answer in the chat, write that row, with their words in `note`. The `action` is `change-` and the id.

- **Yes**: the skill `correct` takes it to its page, or a decision in `decisions.md` if it is about price, people or conditions. The row goes to "Done", with a follow-up on the day when we look if it worked.
- **No**: the row goes to "No", with why. The why is worth more than the proposal.

Until there is a yes, nothing changes: not the sequence, not the list, not the order of anything.

## 5. When a count cannot tell: a test

One thing changes, and the rest stays the same. `python3 scripts/experiments.py` keeps them, for a channel, a message, an offer or a price.

1. What we believe, in a sentence that can be false, and what we will count.
2. `experiments.py size --from 10 --to 20`: how many people each group needs to see that difference. If there are not that many, **say so before starting**. Then look for a bigger difference, or decide without a test and write that it was decided so.
3. `experiments.py new ...`, with an owner and the day on which it is decided. It refuses a second test on the same people.
4. Nobody looks for a winner before that day. On it, `experiments.py close Y0000 --learned "..."`: the script says who won, or that nobody did.

Nobody won is a result. It means that the difference, if there is one, is small, and we can choose by what is easier. **A price is not tested on two customers who know each other**: one of them would find out. It is tested on the new ones, all of them, for some weeks.

## 6. Tell it

Five lines: what was counted, what holds, what is too few to tell, what is waiting for a yes, and what would have to be written down from now on to be able to answer the question that nobody could. Then the skill `save`.

## Never

- Say "works better" with "too few to tell" next to it.
- Look for groups until one is different. With twenty groups, one will be, by chance.
- Compare people of the team. That is a conversation and not a count.
- Change a rule because a count says so.
