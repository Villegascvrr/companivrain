---
name: incident
description: Handles a customer who has a problem because of us. It limits the damage, finds who else is affected, writes what we say today and what we promise, follows it until the customer says it is solved, and leaves a lesson with a check. Use it when a customer complains, when something of ours fails, gives a wrong number or arrives late, or when somebody asks what to say after a mistake.
---

# Handle an incident

Speed first, then truth, then the cause. In that order, because the customer is deciding something with our mistake right now.

`playbooks/incidents.md` has the levels, how soon and who.

## 1. In the first minutes

Answer to whoever is asking, in this order:

1. **How bad is it**, by the playbook. In doubt, the higher level.
2. **What they should do now** so that it does not get worse. This goes to the customer before anything else.
3. **What to switch off or hold.** You propose it and a person does it.
4. **Who rings**, and in how many minutes.

At the highest level it is a call. If you can only leave a text, it is three sentences: what is wrong, what to do now, when we will ring.

## 2. Who else

Before the call, because they will ask. Look for whoever shares what failed: the same batch, the same supplier, the same version, the same age, the same person. In the CRM, the notes and the stock.

- Give a list with why each one is on it, and which ones you could not check.
- **They hear it from us today**, also the ones who have not noticed. The one who finds out by a neighbour does not come back.
- If the same thing is about to be delivered to somebody, it waits. Say which date moves.

## 3. What we say

- What we know. What we do not know yet. What they should do. When they will hear from us, with a day and an hour.
- **No cause before we have proof**, and no "it will not happen again".
- Nothing about money unless the person who decides has said it.
- No adjectives. "Two of your four are wrong" and not "a small deviation".

Write it with `outreach`. A person sends it. Note every contact with their exact words: `python3 scripts/crm.py log`.

## 4. What we promise

Each promise is a row in `crm/follow-ups.csv`, with an owner, **on the day we said it**. The one that gets broken most is "we will ring you on Friday". Ring also when there is no news.

Open `notes/YYYY-MM-DD-<what>.md` if it will last more than a day: the hours, what was seen and by whom, what was tried, what was discarded and why. What we suppose carries "(inferred)".

## 5. The cause

Ask why until you reach something that we can change. "Somebody forgot" is not the end. Why could it be forgotten without anybody noticing?

Look for the first moment when somebody could have seen it. There is nearly always a number, a date or a comment that nobody was looking at.

Give the explanation to the agent `skeptic` with the data. If it also explains things that did not happen, it is not the cause.

## 6. Close it

**It is closed when the customer says so.** Ask them. If they ask you first ("can we trust it again?"), it was never closed.

- The lesson, in `context/lessons.md`: what happened, what it cost, the rule in bold.
- **Something that checks it.** A rule that depends on memory failed already. A row that repeats, a test, a step in `playbooks/onboarding.md`, a check in a script.
- The table of the playbook: what went well and what did not.
- If they renew soon, the skill `renewal` has to know it.

Then the skill `save`.

## Never

- Tell the customer less than what we know about their risk.
- Blame the supplier, the weather or somebody of ours.
- Close it because it works.
