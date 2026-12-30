---
name: state
description: Rebuilds STATE.md, the one page every session reads first, from the CRM, the follow-ups, the meetings and the decisions. Use it when STATE.md is out of date, after a change that affects the whole company, or when somebody asks where things stand.
---

# Rebuild STATE.md

`STATE.md` is the first thing every session reads. If it is wrong, every answer starts wrong. If it is long, nobody reads it, and the start of the session cuts it.

## 1. Read, in this order

1. `STATE.md` as it is now. You need to know what was there to be able to say what changed.
2. `goals.md`: the goal, its number and its date.
3. `python3 scripts/radar.py`: what is overdue and what comes next.
4. `python3 scripts/crm.py funnel` and `python3 scripts/crm.py check`.
5. The files in `meetings/` since the last update. Look for commitments of both sides.
6. `decisions.md` since the last update.
7. What is being built. If the product lives in another repository, that repository says what is finished. If the brain says otherwise, correct the brain.

## 2. Write one page

Under 6,000 characters. `python3 scripts/validate.py` refuses more. Use these sections:

1. **Goal.** What it is, where we are, how many days are left. Three lines.
2. **Where we are.** One paragraph that somebody new would understand.
3. **Open fronts.** A table: front, owner, where it stands, next date. One line each.
4. **Waiting for others.** Who owes us something, and since when.
5. **Product.** What works today and what comes next, in a few lines.
6. **Coming up.** Dates in order.

Link each line to the file with the detail. The detail itself does not go here.

## 3. Rules

- **It holds fronts, not tasks.** Who to call and when is in `crm/follow-ups.csv`, and the radar shows it. If you copy it here, one of the two copies will be wrong tomorrow.
- **Every front has an owner.** If you do not know whose it is, write "no owner". That is the useful fact.
- **Nothing without a source.** If you cannot find where a line comes from, mark it "to be confirmed". A visible hole is better than a date you made up.
- **A date that passed is not deleted in silence.** Say that it passed and what is known about why.
- **What you cannot confirm or rule out stays, marked.** Do not remove it to make the page tidy.
- **What is closed leaves the page.** If it explains a decision, check first that `decisions.md` has it.
- **Numbers come from the commands**, not from the previous version. Count again each time.
- When two sources disagree, the newest one wins. If you cannot tell which is newer, write both and ask.

## 4. Finish

1. Change `updated` in the header, and list the sources you used.
2. `python3 scripts/validate.py`.
3. Skill `save`.
4. Tell the person three things: what came in, what went out, and what has no source or no owner.

## Never

- Add to the page without taking something out. That is how it stops being one page.
- Write that something is going well or badly without the number behind it.
- Turn a proposal of yours into a front. Proposals go in your answer until somebody accepts them.
