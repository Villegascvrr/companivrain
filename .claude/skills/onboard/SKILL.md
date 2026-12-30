---
name: onboard
description: Takes a deal that has just been won from the promise to the customer really using it, with a row for each step, an owner and a proof that it is done. Use it when somebody says yes, pays or signs, when a trial begins, or when a new customer has gone quiet.
---

# Start with a new customer

The yes is where our work begins and where our attention usually leaves. Here every step has a day and somebody.

The steps are in `playbooks/onboarding.md`. If the page is empty, write it first, from the last two customers who started: what was done, in what order, and where it got stuck.

## 1. Collect what we promised

Before any date. Read **all** the contacts and the meetings with them, and the quote. Look for "we will", "included", "before", "no problem". Write one table:

| What we promised | Word for word | Where | Can we keep it? |
|---|---|---|---|

Also what they believe and we did not say. If they expect something that we do not do, today it is a conversation. In a month it is a complaint.

A promise that we cannot keep goes to its owner **now**, with a proposal, and the customer hears it from us before the day comes.

## 2. Is it really won?

`python3 scripts/crm.py move D0000 "<the stage that wins it>"` when the condition of `decisions.md` is met. In many companies that is the money in the bank. Until then, the steps that cost money wait. If the person decides to go ahead anyway, write who decided it.

## 3. A row for each step

From the playbook, with their real dates, in `crm/follow-ups.csv`: what, who, when. In `source`, the deal.

- **Check what each date depends on** before you write it: parts, tests, holidays, other people. The skill `buy` says if the parts are there.
- The steps that the customer has to do are `waiting`, with their name.
- The ones nobody remembers go in on the first day: the first maintenance, the second month, the renewal.
- Ten rows at most. If there are more, it is a project and needs its own note.

**If whoever sold is not whoever delivers**, the two sit down for half an hour with the five questions of `playbooks/team.md`. It is done when whoever delivers can answer them alone. Then the customer hears who to ring from now on.

Tell the owner of each step. A row that somebody finds on the radar three weeks later is a surprise, not an agreement.

## 4. Until they use it

Installed, delivered or "with access" is ours. **Working is when they do something different because of it.** Write that sentence for this customer: "She changed the order of the 14th because of the alert".

- The first time something happens, good or bad, somebody rings them the next day.
- If in two weeks nobody there has used it, that is an incident. Do not wait for them to complain, because they will not. They will leave at the end of the year.
- After a month: who else uses it, who does not, what annoys them.

## 5. Finish

When the sentence of section 4 is true and has a date, the onboarding ends:

- in `notes` of the company, what they have, since when, and who uses it, and their row in "Our customers" of `playbooks/growth.md`, with why they bought;
- in the playbook, what got stuck this time, and the step that comes from it;
- the next care and the renewal, as rows;
- a name, if they offered one. **After the first good moment, never before.**

Then the skill `save`.

## Never

- Give the customer a date that depends on something we have not looked at.
- Count as done what somebody says will be done.
- Hide a delay. The delay is forgiven, and finding out by themselves is not.
