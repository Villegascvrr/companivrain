---
title: How we work a deal
updated: 2027-03-15
source: the deals since October 2026, context/lessons.md, playbooks/learned-from.md
status: live
---

# How we work a deal

From the first "tell me more" to the money in the bank. What each stage needs is in the stages of the pipeline, and what a good customer is, in [qualification.md](qualification.md). This page is about moving one. `python3 scripts/deals.py check` finds the ones that need it.

## Who is who

Five things that somebody does in a purchase. In a small restaurant one person does them all. From about eight people, no longer.

| Role | How we find out | What they need from us |
|---|---|---|
| **Decides** | "How did you buy the last thing like this? Who said yes?" | To be sure of not regretting it |
| **Uses** | "Who will have it in their hands on a Saturday?" | That it is less work and not more |
| **Pays** | "Who signs the invoice, and does it come out of this year?" | The number, the days and no surprise |
| **Defends** | Whoever tells us things that we did not ask | Something short to show when we are not there |
| **Can stop it** | "Who will not like this?" | To be asked before the others decide |

Somebody defends us if they have **done** something for it: brought another person, told us what the owner said, moved a day. Being nice is not enough. Each one is a row in `crm/buyers.csv`, with how we know it.

## What is a next step

It has a day, somebody of theirs does something, and we would notice if it did not happen.

| It is | It is not |
|---|---|
| "On Thursday 18 Yann shows the terms to Elodie" | "He will look at it" |
| "Marie Daniel counts what was left over, and we ring on the 19th" | "Follow up next week" |
| "The board is on the 18th and we ring on the 19th" | "Waiting for the board" |

Before offering another visit or another tasting: "Say that you like it. What do you do the day after?" If the answer is nothing, it is not a visit that is missing.

## The plan to close it, with their days

From the moment they ask for a quote. Go backwards from the day they want the first box:

1. "When do you want it on the board?"
2. "What has to happen at your place before that?" Who reads, who signs, who pays, who is away.
3. We say ours: hooks, label, van, invoice.
4. Write it in five lines and send it to them the same day. "Is anything missing?"

Each line is a row with an owner, theirs and ours: `python3 scripts/deals.py plan`. If they correct the plan, it is good news. If they do not look at it, we know that too.

## When they go quiet

First, which of the two it is.

| | How it sounds | What helps |
|---|---|---|
| **They do not see why** | Short answers, "maybe in the autumn" | Their own number again, from their mouth. If it is small, close it |
| **They are afraid of choosing wrong** | One more question, one more tasting, "let me talk to my brother-in-law" | Less to choose from. Say which one you would take in their place, and make the first step smaller |

Pushing helps with the first and hurts with the second.

1. Something new and useful, once. "Did you see my email" is not.
2. Another person of theirs, or another way. A call in the quiet hour.
3. "Shall I close this until the autumn?" It is a question that can be answered with no, and we mean it.
4. We close it with the reason, and with the day on which it could change.

## Questions, and where they come from

No list wins a deal. These are for finding what we do not know. The skill `deal` chooses the two that are missing and not all of them.

| What we do not know | The question | From |
|---|---|---|
| What happens today | "What does a week look like in November?" | Situation, in SPIN |
| What goes wrong | "Tell me about the last night that you had none" | Problem, in SPIN |
| What it costs them | "What did that table have instead? And when they came back?" | Implication, in SPIN. Metrics, in MEDDIC |
| What they would gain | "If the box is there on Saturday, what do you do differently?" | Need and payoff, in SPIN |
| How they will choose | "What does it have to do for you to be happy with it?" | Decision criteria, in MEDDIC |
| Who and in which order | "How did you buy the last thing like this?" | Decision process, in MEDDIC. Authority, in BANT |
| If there is money | "Where would this come from?" | Budget, in BANT |
| Why now | "What happens if you leave it until the summer?" | Timing, in BANT |

What we took from these lists, and what we left, is in [learned-from.md](learned-from.md).
