---
name: discovery
description: Looks at how a first conversation with a possible customer went, from its transcript or its notes. It counts who talked, what was asked and what came first, says which facts we still do not have, and turns them into the one question for the next call. Use it after a first call or a first meeting, when somebody asks "how did I do in that call?", "what did we not ask them?" or "why do we know so little about them?", or to look at several first calls together.
---

# After a first conversation

`meeting` writes down what they said. This looks at what we did, and at what is missing because of it. It takes ten minutes, on the same day if you can, while there is still time to ask.

Before a conversation use `prepare`. It takes its questions from the same page, `playbooks/discovery.md`.

## 1. What you need

- The transcript, in `archive/`. If they did not speak English, also its translation, which `meeting` leaves next to it, `<name>.en.md`: the script reads that one. Without one, the notes in `meetings/`: skip step 2, and say in the page that nothing was counted.
- `playbooks/discovery.md`, for our order. If `product_words` is empty in its header, ask what they call the product when they talk, and write it.
- `python3 scripts/market.py fit "<name>"`, for the conditions of a good customer and which ones are pending.

If the notes do not exist yet, the skill `meeting` goes first.

## 2. Count it

`python3 scripts/talk.py <transcript>`

It gives how much each one talked, every question we asked, the short answers we let go, and at which point of the conversation came four things: a figure of theirs, our product, a price, and who decides. The script counts and does not judge. Four readings that matter:

| You see | It usually means |
|---|---|
| Our product comes before a figure of theirs | From then on they were answering about us. Everything after it is politeness until proved otherwise |
| We talk more than they do | We know what we said. Look at what we do not know |
| A price with no cost next to it | They compared it with nothing, so "it is expensive" is the only thing they can say |
| A short answer, and no second question | The number was there and nobody picked it up |

There is no good percentage. Compare with our other first calls, and never with a figure from an article.

## 3. What we really know

One row for each condition of the profile, and each answer also with `python3 scripts/facts.py add`:

| Condition | Yes, no or pending | Their words, with the minute | What the CRM says |
|---|---|---|---|

- **Only their words close a condition.** What we said and they did not deny is `pending`.
- Look for what they said and nobody used: a brother, a buyer, a day of the week. It is often the best thing in the call.
- If the CRM says more than they did (a `fit`, a value, who decides), that is the finding. Put it first.

Then check that you quoted and did not retell: `python3 scripts/proof.py quotes <your page> <transcript> crm/interactions.csv`. The last one is for what you quote from the CRM. In the column "Their words", only what is in the transcript. What you propose to say goes in a line that starts with `>`, and is not checked.

## 4. One question

Of everything that is missing, which answer would change what we do next? Write **that question** as it will be said, with a second one in case the answer is short, and why it is worth a call. One. A list of nine is a form.

If nothing that is missing would change anything, say so. The call was good enough.

## 5. Where it goes

- `notes/YYYY-MM-DD-discovery-<company>.md`, with the standard header, one page at most: the counts, the table, the question.
- The question goes into the follow-up that is already open for that company, in `crm/follow-ups.csv`. If there is none, a new row with a day.
- What the CRM says and they never said: propose the change with its quote. When a person says yes, change the row.
- One line in "What we have learned about asking", in `playbooks/discovery.md`, if it would be useful to somebody who was not in the call.
- The skill `save`.

## Several at once

Asked for the last month, or before changing the questions: run the script on each one and put them in one table, a call in each row. Look for what repeats. With fewer than five calls it is an impression. Call it that.

## Never

- Give a mark to the person who made the call. The page is about the conversation, and whoever called reads it first.
- Write that they are interested. Write what they said.
- Use this on a recording that somebody did not know about.
