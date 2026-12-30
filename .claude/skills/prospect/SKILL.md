---
name: prospect
description: Adds a company to the CRM, or completes one, with its people, how well it fits and the evidence for it. Use it when somebody names a company that is not in the CRM, brings a business card, a screenshot or a list, or asks if a company is worth the time.
---

# Add a company

## 1. Look before you create

`python3 scripts/crm.py find "<name>"`. Try a shorter form, the trading name, the person's name and the domain of their email. Then search the repository for the name.

- If it exists, complete it. Do not create another one.
- If it looks like an existing one but the country or the address is different, it may be a branch. Ask.
- **Match without guessing.** A screenshot belongs to one conversation. If it does not say which company it is from, ask in one line. A contact on the wrong company is harder to find later than a missing one.

## 2. Judge the fit

`python3 scripts/market.py` says who our customers are and what rules a company out. `context/customers.md` has who we said no to.

Answer the same questions for every company, so that they can be compared: what it does, how big it is, whether it has the problem we solve, what it uses today, who decides, and how to reach them.

Each answer has one of these states:

| State | When |
|---|---|
| Confirmed | There is something to quote: their own page, a public record, a sentence of theirs |
| Pending | Nobody has checked, or it "must be so" |
| Ruled out | There is proof of the opposite |

**What seems obvious is still pending.** This is the rule that gets broken most. A company marked as a good fit on a guess costs a visit.

Write each answer with its source, `python3 scripts/facts.py add`, and `python3 scripts/market.py fit "<name>"` gives the tier. That is what goes in `fit`. For a doubtful one, use the skill `qualify`.

Do not rule a company out because the usual way in does not work. That changes how to approach it, not what it is. The only reasons to rule out are the ones of the profile.

## 3. Write it

Take each id from `python3 scripts/crm.py next-id companies|people|deals`. Add rows at the end and leave the others alone.

- **`crm/companies.csv`.** In `aliases`, separated by `;`, every way somebody will call it: short name, old name, brand, initials. The search before each answer depends on this. In `source`, where it came from, with the date. In `notes`, what it is, and why it has that `fit`.
- **`crm/people.csv`.** One row for each person with their role and, in `prefers`, the channel they answer on. If a first name is already taken by somebody else, put both the first name and the company in the notes, so that nobody mixes them up.
- **`crm/deals.csv`.** Only if there is a reason to talk to them now. In the first stage of its pipeline (`python3 scripts/settings.py stage list`): somebody who may buy, somebody who may bring customers, or a customer who may buy more. Its `pipeline` goes in the last column if there is more than one. With an owner, `their_move` and a `next_step`.
- **`crm/follow-ups.csv`.** If the next step has a date.

If the research is longer than two or three lines, write `notes/<company>.md` with the standard header: identity, the questions with their state and link, the way in that you propose, and what is pending.

What you looked for and did not find is written too, with where you looked. It stops the next person from doing it again.

## 4. Lists

For a list from an event or a directory:

1. Keep the original in `notes/`, with its link and date.
2. Remove repeats inside the list, then compare it with the CRM by name and by domain.
3. Look by hand at each match. Two companies of one group share a domain.
4. Show the person the result, and how many rows it would add, before you add more than twenty.

## 5. Check and save

`python3 scripts/crm.py check`, then `python3 scripts/validate.py`, then the skill `save`.

Finish by saying the fit and why, what is pending, and the one question that would settle it.

## Never

- Invent an email address from a pattern, a size or a role.
- Collect personal data the company does not need. Business contact details are enough.
- Reuse an id, or delete a row. A company that is out stays, with its reason in `notes`.
- Contact anybody. That is `outreach`, and a person sends it.
