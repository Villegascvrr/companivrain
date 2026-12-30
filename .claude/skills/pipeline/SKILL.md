---
name: pipeline
description: Reviews every open deal with its evidence, separates what customers said from what we assume, proposes one move for each, and says what will close by a day and how right we were the other times. It moves nothing. Use it on Mondays before the weekly meeting, when somebody asks how sales are going, "what will close this quarter?" or "how much is coming in?", or when the numbers look too good. For one deal use deal.
---

# Review the pipeline

A list of open deals gets longer by itself, because nobody likes to close one. This review asks each of them to prove why it is there.

**You propose. The owner of each deal decides.** Nothing changes in the CRM during the review.

## 1. The facts first

```bash
python3 scripts/crm.py funnel
python3 scripts/crm.py check
python3 scripts/deals.py check
python3 scripts/forecast.py
python3 scripts/radar.py --days 7
```

`crm.py check` ends with what a person has already said no to, and the reason. That reason counts as evidence in this review, and the same thing is not proposed twice.

Read `goals.md` and the review of last week. Compare what it proposed with what was done.

## 2. One deal at a time

Give each open deal to the agent `deal-reviewer`, one agent for each. If you cannot launch agents, go one by one and answer the same questions:

- **What proves this stage?** Each stage has a line that says what they did to be there (`python3 scripts/settings.py stage list`). Look for it in their contacts. A quote that we sent proves that we sent a quote.
- **What are we assuming?** The size, who decides, that they are still interested, the date.
- **Is it in the right pipeline?** A renewal or a second order is a deal in Expansion, and whoever brings customers is a partner ([playbooks/pipelines.md](../../../playbooks/pipelines.md)).
- **How long since they did something?** Our messages do not count.
- **One move**, with its owner and its day.

Start with the ones that somebody is waiting for. A customer who wrote and has no answer comes before any quote.

## 3. When it does not move

After `quiet_days` with nothing, there are three ways out, and "wait" is not one:

| | When |
|---|---|
| **A question they can answer with no** | We do not know if they are interested. "Shall I close this until the autumn?" gets more answers than "any news?" |
| **Another person or another channel** | They do not answer there, and we have not tried anything else |
| **Close it**, with the reason | Two tries without an answer, or the reason they had is no longer true |

A deal that is closed with a good reason and a date to come back is worth more than one that has been dying since the autumn.

## 4. Look at the whole

- **How much of the total rests on a number they gave us?** Add up the rest and say it.
- How many deals do not name who decides?
- One pipeline at a time. A partner who signs and a customer who pays are never added up.
- Too many in one stage? The step after it is the one that does not work.
- If everything goes well, do we reach the goal? If everything goes as it did last quarter, do we?
- Do not multiply by percentages. With a few dozen deals, a probability is an opinion with decimals.

**What will close** is what `forecast.py` puts in "in" and "likely", and each deal is there because of something that the customer did. If the owner sees it in another way, they say what the customer did that the CRM does not have. That is written down, and it moves by itself. Once a month `forecast.py --keep --by <who>` writes it down, and `forecast.py score` says later how right it was. Say that count next to every forecast.

## 5. The meeting

If this is for the weekly meeting, `playbooks/team.md` has its half hour. Give them the five deals of `deals.py check` with the most money, one line for each, and nobody reads the rest aloud.

## 6. Write it

`notes/YYYY-MM-DD-pipeline-review.md`, with the standard header:

1. **The three that matter today**, each one with why.
2. For each pipeline, a table for each stage: deal, what proves the stage, what we assume, proposal.
3. What the whole says.
4. What was proposed last week and nobody did. If something has been proposed three times, either it gets done today or it stops being proposed.

Read it aloud: two minutes for the first part. Then the skill `save`.

When the owners say yes, apply each move with `python3 scripts/crm.py move`. If it refuses, the data is missing, and that was the finding.

## Never

- Move, close or change a value because it is obvious.
- Put a deal in a better light because the total goes down.
- Finish without a proposal for a deal. "Nothing until 21 April, because she said so" is one.
