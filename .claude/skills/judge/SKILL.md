---
name: judge
description: Puts a finished piece in front of readers that did not write it, before the person who asked for it sees it. A deck, a proposal, a page, a case study, an email to somebody who matters. Code checks the figures, the names and the quotes, two to four agents mark it as the person who will receive it, and it is not delivered below 8. Use it when somebody says "is this good enough?", "tear this apart", "get a second opinion on this", or before delivering anything that goes to a customer, an investor or a partner and cannot be taken back. For an application or a form, use apply, which has its own judges.
---

# Judges before delivery

Whoever wrote it reads what they meant. These readers read what is there. It costs from three to nine agents and some minutes, so it is for a piece that goes out once, and not for a daily message: that is the agent `message-critic`.

## 1. Who reads it, and what they have to do

One line, before anything else: "**<who>** reads it **<where and for how long>** and then **<does what>**". If you cannot finish the line, ask. Without it a judge can only say if the text is pretty.

Take four criteria from that line. At least three are about the reader:

| Always | Then, by what it is |
|---|---|
| Do I understand it at the first reading? | A deck: can I tell somebody else tomorrow? |
| Is it about me? | A proposal or a quote: can I say yes with what is here? |
| Do I believe it? | A page or a post: would I stop to read it? |
| Do I know what they want from me, and when? | A message: would I answer today? |

Write them down before you launch anybody, and do not change them after you see the marks.

## 2. What code can check goes first

`python3 scripts/proof.py outside <file> --for <the company that will read it>`

- A figure that is **nowhere**: find its source or take it out.
- A figure that is here and is not in `playbooks/claims.md`: it can be true and private. Ask, or use the one that is cleared.
- A customer's name that is not cleared: out.
- If the piece quotes somebody, `python3 scripts/proof.py quotes <file> <where they said it>`.

No agent reads it before this is clean. An agent that finds a wrong number stops reading the rest.

## 3. The judges

Launch them together. Each one gets the piece, the line of step 1, its profile and the criteria. **Not who wrote it, not the last version, not what you think of it.**

| Judge | Agent | When |
|---|---|---|
| The reader of step 1, with their job and their hurry | `juror` | Always |
| Somebody the reader will show it to: the partner, the boss, the accountant | `juror` | Always |
| Somebody from outside the trade | `listener` | A deck, a page, a talk. It repeats what it understood, and gives no marks |
| Who tries to prove that it is false | `skeptic` | It has numbers or promises. It gives no marks |

Four at most. If you cannot launch agents, do the readings one by one, write in the page that it was you, and take them as a weaker test.

## 4. The marks

The page is `notes/YYYY-MM-DD-judges-<piece>.md`, with the standard header and two more keys, `piece:` with the path of the text and `mark:` with the lowest mean. Under a heading `### <judge>` for each one, the table that `juror` gives back: criterion, mark, the words that gave it, what is missing.

`python3 scripts/proof.py marks <page> --piece <file>`

It adds them up, and it strikes any mark of 8 or more whose words are not in the piece. **It passes when every judge gives a mean of 8, nobody gives a 5 or less, and nothing is struck.** The mean of all of them together does not count: a 10 from somebody who does not decide hides the 6 of the one who does.

## 5. Correct it once

- What two of them say, change it. What one says, change it only if they are the reader.
- Where they disagree by three points or more, do not look for the middle. Find out what each one read.
- What goes against something a person decided is a question for that person.
- **Do not add.** Most low marks are cured by taking something out.

Then a second round with **new** agents and the same criteria. The first ones already know what you meant. Two rounds is the limit. If it does not pass, deliver it with the marks and what is not solved. The person decides.

## 6. Deliver it

The piece first. Then, in three lines: the marks of each round, the one thing that changed most, and **what they did not agree on**. Do not hide a 6.

Afterwards, when it is known what happened (they answered, they said yes, they never opened it), write it in the header of the page as `outcome:`. `python3 scripts/proof.py history` puts the marks next to what happened. If the pieces with a 9 do no better than the ones with a 7, the criteria are wrong. Say it.

## Never

- Tell a judge what the piece is trying to do, beyond the line of step 1.
- Raise a mark because the change was made. The second round gives its own.
- Use the marks as proof for somebody outside. They are simulated readers. They find faults, and they do not know if a real person will buy.
