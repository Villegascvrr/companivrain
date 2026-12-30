---
name: board
description: Puts a hard decision in front of three advisers with different worries (cash, the customer, whoever does the work, sales, doubt, the long term), each one alone and only with facts from the brain. It gives back where they disagree, the option nobody had seen and a proposal that a person decides, and later it looks at who was right. Use it when somebody says "what would you do?", "should we do A or B?", "give me other points of view", "what am I not seeing?", or before a decision that costs money, people or a month. To mark a finished piece use judge.
---

# Ask the board

Two people who have worked together for a year already know what the other one will say. This brings three who do not. It costs three agents, or six with the second round, so it is for a decision that you would remember in six months.

The advisers are in `playbooks/board.md`.

## 1. The question

Write it so that somebody who arrives today can answer it:

- **Two or three options**, one of them "do nothing until <day>". If there is only one option, what they want is permission. Say it.
- Until when it can be decided, and what is lost by waiting.
- Whether it can be undone, and for how much. **If it can be undone for little, do not call the board.** Do it and look.
- The files where the facts are. Read them first. If a figure that decides it is missing, asking for it is better than any opinion about it.

Look in `decisions.md`. If it is already decided and nothing has changed, say that and stop.

## 2. Who

Three, chosen from the table by its last column. **The three that you expect to disagree**, and not the three that know most. `doubt` is one of them when it cannot be undone. Six only if the person asks for them, with the cost.

One agent `adviser` for each, at the same time. Each gets its row of the table, the question and the files. Not your opinion, not the name of whoever prefers an option, not the other two. If you cannot launch agents, write the three positions one by one, **starting with the one that you agree with least**, and say in the page that it was you.

## 3. Check them

`python3 scripts/proof.py quotes <page> <the files>`

A reason whose quote is not in the files is out. A figure that nobody can place is out. If that leaves somebody without reasons, their position goes in the page with "no facts behind", because sometimes it is right all the same.

## 4. Do they disagree?

- **They disagree**: write in one sentence **about what**. It is nearly always one fact that nobody has, or two things that cannot both be had. The fact can be asked for. The other one is the decision.
- **They agree**: be careful. They read the same pages and they are the same model. Ask one more agent, `skeptic`, to knock down the common answer.
- A second round, only if one of them has a fact that the others did not see. Give it to them, ask "does it change your position?", and stop there.

Look at the options that were not in the list. The best thing that comes out of a board is often a smaller version.

## 5. The page

`notes/YYYY-MM-DD-board-<subject>.md`, with the standard header, one page: the question and the options, each position with its reasons, what they disagree about, **what I would do, called a proposal**, and what each one said would be seen, with its day.

Do not write the average. If two say no and the one who says yes is right, say why.

## 6. Afterwards

- The person decides. When they do, `decisions.md`, with who and why. If it goes against the board, write that too.
- One row in `playbooks/board.md`, in "What they have advised".
- **One row in `crm/follow-ups.csv`** for the day on which it can be seen who was right. That day the last column gets filled in. After ten, look at who is always wrong and change them.
- The skill `save`.

## Never

- Say "the board thinks". There is no board. "Two of the three advisers would wait" is what happened.
- Give them the name, the manner or the words of a real person.
- Call it to share the blame of a decision, or to have a page that says yes.
- Take it to somebody outside as if it were advice.
