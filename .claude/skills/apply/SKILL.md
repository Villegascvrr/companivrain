---
name: apply
description: Takes an application to a competition, programme, grant or any long form from its rules to the last click, which a person does. It reads the rules, copies the real questions, writes each answer within its limit from the bank of approved answers, and has it read by simulated judges before anybody fills anything in. Use it when somebody wants to apply for something, pastes the questions of a form, or asks if a call is worth it.
---

# Apply for something

The order is fixed: is it worth it, rules, real questions, answers, judges, decisions, filling in, a person sends. **Nothing is typed into the form before the judges have read it.** Correcting a form already filled in takes longer than writing it.

Start a new session for each application. They are long.

## 1. Is it worth it?

One page before anything else, an hour at most. Look in `decisions.md` and `notes/` first, because it may have been looked at before.

- What it gives, in money, people or doors, and what part of it we would really use.
- What it asks: documents, matched money, shares, exclusivity, reports afterwards.
- Who does it, how many days, and what does not get done meanwhile.
- Who won last year. If they look nothing like us, say so.

Deliver it with a recommendation and **stop until somebody says yes**. If it is a no, write why in `notes/`. The call will come back next year.

## 2. The rules

Create `notes/YYYY-MM-DD-<call>.md` with the standard header. From the official page, with its link:

- who can apply, with each condition marked as met, not met or unknown;
- **the judging criteria, word for word, with their weight**;
- the calendar, with the deadline **in our time zone** as a row in `crm/follow-ups.csv`, and another row two days before;
- which answers will be published, and which ones the judges never see;
- what we sign by sending it.

Settle an "unknown" condition now. It costs one email today and a disqualification later.

## 3. The people

Confirm with each person how they will appear: role, dedication, shares, links. Do it before you write. A role that changes halfway changes six answers.

## 4. The real questions

A person registers. You do not create accounts.

Get every question out of the form as it is: literal text, limit, **unit (words or characters)**, required or not, type of field. Forms hide questions behind other answers, so go through every page. Put them in the note, numbered.

Do not start from last year's questions or from a summary somebody wrote.

## 5. The answers

- **Start from `playbooks/answers.md`**, which holds the answers a person already approved. Then the last application that went through judges. Never an old one.
- The first sentence answers the question. A judge reads forty of these.
- One idea in each field. The same sentence in two fields wastes one of them.
- **What exists and what is planned go apart.** "We have", "we are building" and "we plan" are three different sentences.
- Every number has a source in the brain, and `python3 scripts/proof.py outside <the note>` says which ones do not. If there is none, mark the answer "missing", with what would settle it.
- Count with a program, in the unit of the form. Leave a small margin, because forms count differently.
- **A table of repeated facts**: each number, role and date that appears in more than one field or in the slides, with its value in each place. It is better if we find the contradiction than if a judge does.

What needs a decision (a price made public, a promise, a number we do not like to show) is marked, with a proposal. Do not stop for each one.

## 6. The judges

Give the complete file, all the answers with their limits and the text of the slides, to four agents `juror`, each with its profile, that have not seen this conversation. If you cannot launch agents, do four separate readings and say that it was you.

| Judge | Looks for |
|---|---|
| Expert in the criterion that weighs most | Whether it is proved |
| Investor in the field | Size, money, why this team |
| Somebody who does our customer's job | Whether the problem is real |
| Somebody with sixty seconds | Whether it can be understood at all |

Ask all of them the same: a mark from 1 to 10 for each literal criterion, the five worst problems with the number of the field, a rewrite **only with facts that are in the file**, contradictions, and claims that could be challenged.

Apply what two or more agree on. What goes against a decision somebody made is a question for that person.

## 7. The decisions, all at once

One message. Each decision has a letter, its options and what you propose, so they can answer "A1, B2, C yes". Then the final texts go to the note, counted again.

## 8. Filling in

- If an agent with a browser fills it in, it copies the final texts exactly and **never presses the button that sends**.
- Afterwards it reports what each field holds. Forms cut texts without saying so.
- A person uploads the files, reads every page and sends it.

## 9. Close it the same day

- In the note: sent, by whom, at what time, and the exact answers that went.
- In `crm/follow-ups.csv`: the deadline is `done`, and there is a new row for the result, `waiting`.
- In `playbooks/answers.md`: propose the versions that improved. They replace the old ones when a person says yes.
- Skill `save`.

When the result comes, write it next to the marks the judges gave. That is how we learn whether they are any good.

## Never

- Press send, accept terms or sign for somebody.
- Invent a customer, a number, a letter of support or a quote.
- Round up. "Four customers" is a better answer than "several".
