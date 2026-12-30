---
name: signals
description: Finds why now is a good moment to talk to a company, by looking at what changed there in the last days, and turns it into one move with an owner. Use it once a week, before choosing who to call, when a deal has gone quiet, or when somebody asks if there is any news about a customer.
---

# Look for signals

A company does not buy because we remembered it. Something changes there first. This skill looks for the change.

## 1. Who to look at

First `python3 scripts/market.py signals`: the ones that somebody has written already, who has to act and which are late. A late one is worth more than a new one.

Then, in this order, and twelve at most:

1. Open deals that have been quiet for longer than `quiet_days`, in `brain.json`.
2. Companies with fit A and no deal.
3. Customers in the last three months of their year.
4. Whoever said "later", when that later is near.

Leave out the ones in `crm/do-not-contact.csv`. Read the last signals note, so that you do not bring the same news again.

## 2. What counts

| Kind | Example | How long it is worth |
|---|---|---|
| **The problem has just happened** to them | A stop, a recall, a lost contract | Days |
| Somebody new decides | A new manager, a sale, a son who takes over | Two months |
| They are growing or shrinking | They hire, they open a site, they sell a machine | A few months |
| A rule or a date that forces them | A new law, the end of a contract | Until the date |
| They looked for us | They wrote, they asked a customer of ours, they came to our page | **Today** |

The ones that this company uses are in `signals`, in `playbooks/market.json`, with who acts, in how many days and the first sentence. Two or three that somebody acts on are better than ten.

A post on a social network, an award or an anniversary are not signals. They only serve to write "congratulations", which is what everybody writes.

## 3. Look

One agent `researcher` for each company, with the question "what changed here since <date>". Each signal needs a link and the date of the page. With no date, write "seen today" and count it as weak.

Look inside too. The best signal is often in our own log: they asked something and nobody answered, or a customer mentioned them.

## 4. From the signal to a move

For each one:

- **why it matters to them**, in one sentence. If you cannot write it, it is news and not a signal;
- **one move**, who makes it and by which day. A call, a question, the right page. "Keep an eye on it" is not a move;
- how to say it without making them feel watched. "I read that your town was without power on Monday" is public. "I saw that you are hiring" is strange from somebody they have not met.

Five at most. Sort by how soon they stop being worth anything.

## 5. Leave it written

Each one, `python3 scripts/facts.py add C0000 signal <which> --sure published --source <link> --by <who>`. It puts that company first in `market.py next`, and it wakes up a customer that we lost. Then `notes/YYYY-MM-DD-signals.md`, with the standard header: the table, and under it **who you looked for and found nothing**, with where. The moves that somebody accepts go to `crm/follow-ups.csv`. A week later, go back to the note and write what happened with each one. Then the skill `save`.

`python3 scripts/works.py compare "answered signal=<which>"` says if a kind brings more answers than the rest. If two weeks in a row no signal led to a conversation, say it, and propose to look at other sources or to stop. A report that nobody uses is work too.

## Never

- Write to the company. That is `outreach`, and a person sends it.
- Use private information, or something that an employee posted about their life.
- Turn an inference into a fact: "they are hiring" is on the page, "they are doing well" is yours, "(inferred)".
