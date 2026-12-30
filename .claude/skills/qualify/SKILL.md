---
name: qualify
description: Judges whether a company is worth our time, with evidence for each criterion, gives it a tier and does what that tier triggers. Use it when a new company appears, when somebody answers a campaign, before a trip, or when somebody asks if a customer fits.
---

# Qualify a company

The question is not if we like them. It is if they have the problem, if they can do something with what we sell, and if we are talking to whoever decides.

The conditions are in `playbooks/market.json`, and what a script cannot decide in `playbooks/qualification.md`. If there are none, make them first with the skill `market`.

## 1. Look at what they have told us

`python3 scripts/market.py fit "<name>"` says each condition, what proves it and what is pending. Then `python3 scripts/crm.py show "<name>"`, and their meetings: what the script calls pending may be there, said and never written down. What they told one of us wins over their website. Then `context/customers.md`, because it may be a kind of company we already said no to.

## 2. Go through the gates

Give the company to the agent `qualifier`, or do it yourself in the same way:

- every criterion, in its order, with `yes`, `no` or `pending`;
- a quote and a source for each `yes` and each `no`, written at once: `python3 scripts/facts.py add C0000 <condition> yes --sure told --source I0000 --by <who> --quote "..."`. **What seems obvious is `pending`.** This is the rule that gets broken most;
- no sums. A gate that is closed is not made up for by the others.

If several are doubtful and the company matters, ask a second `qualifier` without showing it the first result. Where they differ is what we do not know.

## 3. The tier, and what it triggers

The script works it out from the facts, so nobody argues about the letter: `market.py fit "<name>"` again. A tier that triggers nothing is decoration. What each one triggers is in `tiers`, in `market.json`. In general:

| Tier | What happens today |
|---|---|
| A | An owner, a deal with a next step, and a date. `python3 scripts/crm.py next-id deals` |
| B | **One question**, the one that would move it most, and who asks it. No visit yet |
| C | It stays in the CRM with what would have to change, and a follow-up on the day it could change, if there is one |
| Out | The quote that closes it, in `notes`. No deal, no campaign |

Write `fit` in `crm/companies.csv` and the reason in `notes`, in one line: "A. Loses two orders a month to this (I0000), eleven people, she decides (her words)".

If somebody wants to jump a gate ("they are big", "he is a friend"), write that it was jumped, who decided it and why. In three months that line will teach us something.

## 4. When it changes

- A new fact can move the tier in both directions. Say what moved it.
- **Another way in does not change what they are.** If they do not answer emails, change the channel and not the tier.
- Three companies that break the same criterion and pay, or meet it and do not: the criterion is wrong. Propose the change with the skill `market`, with the three names.

## 5. Finish

`python3 scripts/crm.py check`, then the skill `save`. Say the tier, the evidence that decides it, and the question that is left.

## Never

- Write `yes` without a source to be able to move on.
- Rule somebody out by one bad call or an ugly website.
- Give a number out of a hundred. Nobody can say what a 72 means.
