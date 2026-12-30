---
name: deal
description: Works on one deal that is open. It finds who decides, uses, pays, defends us and can stop it, what is weak, the two questions that are missing, a plan to close it with the days of both sides, what to do when they go quiet, and what to ask in exchange when they want a discount. Use it when somebody says "how do I move this deal?", "they have gone quiet", "they want a discount", "who else do I need to talk to?", "what is stopping this?" or "they want to start in May". For all the deals at once use pipeline, and for the meeting itself use prepare.
---

# Move one deal

Most deals are not lost to somebody else. They stop, because nobody there had a reason to do the next thing.

`playbooks/deal.md` says how we do it here. Read it, and nothing else until you know what is needed.

## 1. What there is

`python3 scripts/deals.py "<company>"`: who is who, the plan, and what is weak. `python3 scripts/crm.py show "<company>"` for what was said. The last meeting, whole.

Then one sentence: **what have they done, not said, since the last time we spoke?** If the answer is nothing, that is what we work on.

## 2. Who is who

Each one with a quote or a fact. `python3 scripts/deals.py who D0000 P0000 --role decides --stance for --why "I0000, he said that he signs"`. Somebody we have not met goes in with what they do: `who D0000 "whoever keeps the books" --role pays`.

- Whoever answers us is not always whoever decides. "How did you buy the last thing like this?" finds it out without offending.
- One person in a company of ten is a risk, and it is nobody's fault. Do not go over their head: ask **them** who should be in the next talk, and why.
- For the words of each one, `python3 scripts/gtm.py say pays`.

## 3. The two questions

From the table in the page, the two whose answer would change most what we do. Not the ten. If they are for a meeting, the skill `prepare` puts them in their place.

## 4. The plan, with their days

When there is a day on which they want it. Go backwards from it, theirs and ours, and write it in five lines that they can correct. When they say yes to it:

`python3 scripts/deals.py plan D0000 --theirs "Elodie reads the terms" --on 2027-03-22`, and `--ours "..." --by <who> --on ...`

They are rows of the follow-ups, so nobody has to remember them. If a day of theirs passes, ask what changed. Do not move it in silence.

## 5. When they are quiet

Which of the two is it, that they do not see why, or that they are afraid of choosing wrong? The page has what helps with each one, and pushing makes the second worse. Say which one you think it is and **with what proof**. After two tries with something new in each, propose the question that can be answered with no.

## 6. When they ask for something

`playbooks/negotiation.md`. In this order: do they want it, what else will they ask for, what do they do and when, and only then what we give. Prepare the sentence with its two halves: "I can do that if you can do this".

What we can give and who can give it is in `playbooks/pricing.md`. More than that is not yours to offer. What was given goes to the table of the page the same day, **with what we got for it**.

## 7. Finish

The deal has a next step that they also know about, with a day. The skill `outreach` if there is a message, `quote` if there is a price, `save` always. In the answer: what is weak, the one thing to do today, and what we still do not know.

## Never

- Say that somebody "is on our side" because they are nice. What have they done for it?
- Write to the boss of whoever we talk to without them knowing it.
- Invent a day by which they have to decide. If there is a real one, say why it is real.
