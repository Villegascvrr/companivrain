---
name: prepare
description: Prepares a meeting, call or visit in two steps. First it gathers what we know and what we could gain, and stops for approval. Then it writes the goal, the questions and what not to say. Use it when somebody says they have a meeting, a call or a coffee coming, or asks how to approach one.
---

# Prepare a meeting

There is a stop in the middle. It is there because the usual failure is to write a full script at once, for a meeting whose purpose nobody has agreed.

## 1. Read what we already have

Before you look outside:

- `python3 scripts/crm.py show "<person or company>"` gives the people, the deal, the last contacts and the files that mention them.
- `python3 scripts/market.py fit "<company>"` says which conditions are pending and who we do not know there. **Those are the first questions of the meeting.**
- `python3 scripts/recordings.py before C0000` lists every call and meeting with them, what was left open the last time, and what was promised and is not done. Read those files **whole**, the newest first, and not only their notes. Their last message too.
- From them take, with the day and the minute: what they said they want, in their words. What they were worried about. The numbers they gave. What we promised.
- `python3 scripts/recordings.py said "<words>" --company C0000` finds where somebody said something.
- Search the whole repository for the name, with `archive/` included.
- Read `decisions.md` and the `playbooks/` file that applies. A customer who asks for a price needs `playbooks/pricing.md`.

If a name fits two people, ask before you go on.

## 2. Research

Finding out who they are is only the beginning. The research has to answer: **what can we get out of this meeting?** That is also true of a coffee with nothing to sell. There, what you get is doors, so say which ones.

Look at four things. Open the pages, because search summaries miss what matters:

1. **The person.** What they really do today, where they worked before, what they have written or organised.
2. **The company.** What it does in plain words, its customers, its size, what is happening to it now.
3. **Where they were before.** An earlier job often opens more doors than the current one.
4. **The people around them.** Who introduced us, and who else they work with.

Each fact from outside carries its link. What you worked out is marked "(inferred)".

## 3. Stop

Deliver this in the chat, in one page:

| Block | What it holds |
|---|---|
| Who it is | Person and company, in plain words |
| **What we can get** | One line for each thing: what it is, the fact behind it, how to ask for it |
| What we can give | Concrete, with their own case |
| Risks | What could go wrong, or reach somebody it should not |
| What was left open | From the last time, and what we promised and have not done |
| What we do not know | This is where the questions come from |

Explain every organisation, programme or acronym the first time it appears.

Check before you send it: does it say what we gain, with facts? If it says only who the person is, it is not finished.

**Then wait.** No script until whoever is going says yes or corrects the direction.

## 4. After the yes

Write `meetings/YYYY-MM-DD-<company>-<topic>.md`, dated on the day of the meeting, with the standard header and these sections:

- **When.** Day, time with its time zone, place or link, and who goes.
- **Goal.** Up to four points, and the one thing without which the meeting was not worth it. With a possible customer that is one of these: their problem in their own number, who decides, or a next step with a date.
- **What we offer them.** A table: how they do it today, what we would do, what they gain. If a row has no example of theirs, remove it.
- **What they said, in their words.** Two to four sentences that matter now, with the day, the minute and a link to the call. If we promised something and it is not done, it goes here too, to say it before they do.
- **Questions.** From the ones in `playbooks/discovery.md` that this person can answer and we do not know yet. Written as they will be said, in order, one for each line, as `- [ ] Did the board say yes?`. What was left open the last time goes first, asked in another way if they avoided it. The app shows them during the call, and whoever is there ticks the ones that were answered. If one may get a short answer, put a second one in a line under it.
- **Listen for.** What would tell us that it goes well or badly, even if nobody asks: a name, a date, a word they repeat, a yes that is not a yes.
- **Not to be said.** Promises we cannot keep, other customers' data, anything not decided yet. Look in `decisions.md`.
- **Words.** Terms that may come up, only if somebody needs them.

Every number in the file must exist in the brain, with its source. A number without a source does not go in.

**If the meeting will be in another language**, the header has `spoken_in: fr`, and there are two files: this one in the language of the team, and `meetings/YYYY-MM-DD-<company>-<topic>.fr.md` with the same headings in the same order. In that one write the questions as somebody of there would say them, not word by word. Do not translate names, ids or paths. If one changes, change the other. The app shows a switch between both.

Leave a last heading, **What was said**, empty. `meeting` fills it afterwards. `sweep` finds the past meetings where it is still empty.

## 5. Leave the trail

- If it is new, add a row to `crm/follow-ups.csv` with `kind` `meeting`, due on the day, for whoever goes: "Tell the agent what was said with <person>".
- Save with the skill `save`.

## Never

- Create calendar events or write to the other person without a clear yes for that one.
- Write the script before the stop, even if the request looks complete.
- Present as known something we only suppose.
