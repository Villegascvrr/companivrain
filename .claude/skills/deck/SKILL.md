---
name: deck
description: Makes slides, or the one page that goes instead of them. First it decides which of four documents it is (shown by somebody, read alone, one page, or a talk without slides), then the argument in sentences, then the text, which a script checks and turns into slides in one file that opens anywhere. Use it when somebody asks for a deck, a presentation, slides, a one pager, a pitch, or says "I have to present this to them on Thursday".
---

# Make a deck

Slides are where bad arguments hide. So the text comes first, in a page that can be read, corrected and checked. The slides are made from it by a program, in seconds, as many times as needed.

How it looks belongs to `playbooks/brand.md`. This is about what it says.

## 1. Which document is it?

They are four, and one never does the work of another.

| `kind` | Who has it in front | On each slide |
|---|---|---|
| `present` | A room, with somebody talking | 40 words at most. What is said goes in the notes |
| `read` | One person, alone, with nobody to ask | 110 words at most. It has to stand by itself |
| `page` | Somebody who decides in three minutes | One page, 350 words. Often it is what they really needed |
| `talk` | Ears | Nothing on the screen. It is written to be heard |

If they ask for "a deck to send and to present", those are two. Make the one that comes first.

Then one line: **who reads it, where, for how long, and what we ask them for at the end.** If nobody knows what we ask for, stop and ask. A deck with no question at the end is a brochure.

## 2. The argument, in titles

Write only the titles, one sentence each, and nothing else. Read one after the other they have to be the whole argument.

- **The first one says the most important thing.** It is not a cover with a logo.
- The problem is a fact from outside that they can check, and not an adjective about their sector.
- A title says what the slide proves: "9 of 11 extra orders arrived complete and before eleven". "Results" is a label.
- Why us, in the order and the words of `playbooks/positioning.md`, and for whoever is going to read it: `python3 scripts/gtm.py say pays`.
- One idea for each slide. If it needs an "and", it may be two.
- What they are going to think against it has its own slide, with their words. Look in `playbooks/objections.md`. If we do not have the answer, the slide says so.
- What we are and what we want to be, apart. A dream next to a figure makes them doubt the figure.
- The last one is the question, with its day.

**Show the titles to the person and wait.** To change the order costs a minute now. If they need it today, do not wait: make all of it, and begin your answer with the titles.

## 3. The text

`notes/YYYY-MM-DD-deck-<name>.md`, with the standard header and `kind`, `reader`, `ask` and, if somebody speaks, `minutes`:

```
## Two chuletones a week in his kitchen, from 5 April

### 200
for eight weeks, and it comes off the first invoice

Say: What the person says while this is on the screen. It is not read aloud from the slide.

Source: Price page, February 2027
```

`###` makes a big figure. Tables, lists, a quote with `>` and a picture of the repository also work, one of them for each slide.

- **Every `## ` is a slide that they will see**, also one called "Left out". What is pending, and what you took out and why, goes in your answer and not in this page.
- What only a person here knows (what it costs, how they stop) stays as a gap in its slide, `[what it costs, Ana]`, and is asked in your answer. It is not invented, and it does not stop the rest. With a gap it does not go out.
- Every figure has its `Source:`, with words that the reader understands and not a path of ours.
- Words that somebody from outside would have to ask about: take them out or say what they are.
- **If another person presents it, it is written for their mouth.** Look at every "we".

## 4. Check it, make it, look at it

1. `python3 scripts/deck.py check <page>`: words on each slide, titles that are labels, figures with no source, the time it takes to say it, whether the end asks for what we wanted.
2. `python3 scripts/proof.py outside <page> --for <the company>`: the figures and the names.
3. `python3 scripts/deck.py build <page> --out ~/deck.html`. One file, with the colour of the brand. Arrows to move, `N` for the notes, `F` for the full screen, and print to save a PDF. If the person can only open this folder, or it is in the cloud, `--out dist/deck.html`: git does not keep it, so give them the file the same day. Say the whole path in your answer.
4. **Look at every slide as an image**, one by one, at the size of the screen where they will see it. The script does not know if a table is cut. If you cannot see it, say that nobody has looked.
5. The skill `judge`, if it matters. For a talk, the skill `rehearse`.

If they need it in PowerPoint or in their own template, take the page as it is. The words are already right.

## 5. What stays

- The page. It is the original. A correction is made there, and the slides are made again.
- A row in the table of documents in use, in `playbooks/brand.md`, if it will be used twice.
- A row in `crm/follow-ups.csv` for the day after: what did they ask, and on which slide did they stop? The answer goes into the page.
- The skill `save`.

## Never

- Start from the slides of the last time. Start from its page, and check every figure again.
- Put a figure in because the slide looks empty. An empty slide is one to take out.
- Send it. A person does.
