---
name: position
description: Decides why somebody would buy from us and not do something else, and the words for each person in a purchase (who decides, uses, pays, defends us or can stop it), with the proof of each sentence. Messages, campaigns, decks and demos take them from there. Use it when somebody asks "why us?", "what do we say to the one who pays?", "how do we explain what we do?", when people compare us with the wrong thing, or when a sentence works better than ours.
---

# Why us

If customers compare us with the wrong thing, no message repairs it. So this comes before the words.

It is one page, `playbooks/positioning.md`. Everything else that we write takes its words from it.

## 1. What they have said

Before asking anybody here. Look for their words, with who and when:

- `playbooks/growth.md`, why each one bought, and `python3 scripts/rivals.py`, what they named instead of us.
- `python3 scripts/recordings.py asked --days 180`, and `context/customers.md`, "in their words".
- The deals we lost: what did they do instead? Often it is nothing.

With fewer than five customers this is a guess, and the page says so.

## 2. The five answers, in this order

1. **What would they use without us?** What they really do, also if it is a notebook or nothing.
2. **What do we have that it does not?** Only what is true today.
3. **What is that worth to them?** Ask "so what?" until it is about their day or their money.
4. **Who cares about it most?** It has to be somebody that we can recognise from outside.
5. **What do we say that we are?** The words with which the other four need the least explaining.

Each answer has how we know it. If a competitor could sign the sentence, it is not an answer. The agent `skeptic` reads the five without your explanation.

## 3. The words for each person

One row for each one that exists in our purchases. What worries them comes first, and it is about them: nobody is worried about our product. Then one sentence that can be said aloud, its proof, and a question.

`python3 scripts/gtm.py say` prints the rows, and says which proofs are not in `playbooks/claims.md`. Those sentences do not go outside as facts. Either the row goes to claims, with a yes, or the sentence changes.

## 4. Try it before you believe it

- Three agents `listener` hear the first sentence, know nothing about us, and say what we sell and what they would compare it with.
- With customers: the same sentence in the next five first talks. Write what each one answered.
- To choose between two, a test, with `python3 scripts/experiments.py` (skill `what-works`).

## 5. Finish

The page changes when whoever decides says yes. Then look for the old words, in `playbooks/messages.md`, `playbooks/demo.md`, the decks in use and the website, and propose each change. The skill `correct` takes them everywhere. Then `save`.

## Never

- Write "the best", "unique" or "a leader". They prove nothing, and everybody says them.
- Give one person the words of another. Whoever uses it does not care what it costs.
- Change the page because of one customer. Note it, and wait for the third.
