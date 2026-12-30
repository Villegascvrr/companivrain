---
name: accounts
description: Looks after the customers we already have. It says how each one is and why, what is open, who can be asked for a name or for their story today and who cannot yet, and where one could buy more, without points and with the proof. Use it when somebody asks "how are our customers?", "who might leave?", "who can we ask for a name?", "could they buy more?", wants a customer story, when something went well for one of them, or when a customer leaves. For the end of their year use renewal.
---

# The customers we have

The cheapest new customer comes from one who is well. And the one who leaves had been telling us for months.

What a count cannot see is in `playbooks/growth.md`, in "Our customers". You keep that table.

## 1. How they are

`python3 scripts/accounts.py`. The ones that need care come first, with why: something open, something of ours that is late, a month without a word from them, or their year ending.

For each of those, **one thing to do, with an owner and a day**. If something that we promised is late, that goes before anything new. If they are quiet, ring and ask how it is going. Do not sell.

If a customer is not in the table, fill in the row from their meetings and the log: why they bought, in their words, and the last thing that went well, with its day. What you do not find is "unknown", and a question for whoever knows them.

## 2. Asking for a name

`python3 scripts/accounts.py ask` says who, and why not the others. When it says that somebody can be asked:

1. Whoever knows them asks, in the week in which something went well, and it is the only thing they ask for.
2. Say what kind of company, with the size and the place. Better still, a name that we already want to meet: "Do you know anybody at …?"
3. Leave them the two sentences that they would send.
4. The new company goes in with `source` "Name of whoever sent them, C0000", and that day in the table. Whoever gave the name hears what became of it. The skill `partners` keeps the thanks.

## 3. Their story

Only what they said yes to, in the second table of `playbooks/claims.md`. What it was like before, what changed, one number that they can check, and what went wrong. They read it before anybody else. `python3 scripts/proof.py outside <file>` before it leaves.

## 4. Where one could buy more

Proof first: what do they do that says it? It is a new deal, with its own next step, and it starts with a question. Never while something is open.

## 5. If one leaves

`python3 scripts/accounts.py left C0000 --why "<their words>" --on YYYY-MM-DD`. The deal stays won, and it counts as a customer that we lost. Then the skill `win-loss`, and help them to leave well.

Finish with the skill `save`.

## Never

- Give a customer a mark out of a hundred. Say what is wrong.
- Say that they are well because they do not complain.
- Ask for a name, a story or more money while something of ours is late.
