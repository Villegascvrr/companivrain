---
name: demo
description: Prepares a demo of our product for one company. It chooses what to show and what not to, writes the sheet of one page for whoever gives it, checks that no other customer appears on the screen and that nothing is shown that does not exist, and leaves ready what to write down afterwards. Use it when somebody has to show the product, says "they want to see it", "I have a demo on Tuesday", or asks what to show to somebody. To prepare the conversation around it, use prepare first.
---

# Prepare a demo

A demo is for them to see their own problem getting solved. Most demos show a menu. The person who gives it knows the product so well that they forget which part was the answer.

It comes from `playbooks/demo.md`. If the meeting itself is not prepared (who they are, what we want from it), `prepare` goes first.

## 1. Which demo is it?

| They | Show | With what data |
|---|---|---|
| Have never seen it | One case, from the problem to the result. Ten minutes | Made up, with the size and the words of their trade |
| Have seen it and want it | Theirs | Something they gave us, and they know that we use it |
| Already pay us | What was wrong the last time, solved. Then what is new | Theirs |

If you cannot say in one line what problem of theirs it solves, from `crm.py show` and their meetings, **there is no demo yet**. Propose the call that finds it out, with the skill `prepare`.

## 2. One thing

Choose the moment that has to stay with them, and write it as they would tell it the day after: "It told them at six, and they went out that night".

Everything on the sheet leads to it or goes out. If there are three things to show, there are three demos, and today is the first.

## 3. What is checked

| | How |
|---|---|
| **Nobody else appears** | Export or copy the text of what will be on the screen (the data of the demo account, a page, the messages) to a file outside the repository, and `python3 scripts/proof.py outside <file> --names --for <their id>`. Look also at the tabs, the notifications and the list of recent files |
| **It exists** | Each thing on the sheet works today, and somebody has done the whole path on the same device, in the last two days. What is being built is not shown, not even "it will look like this" |
| **The figures** | `python3 scripts/proof.py outside <the sheet> --for <their id>` |
| **It works without us** | Without a network, with their language, on a small screen. What we carry in case it fails |
| **They can read it** | In the language they write to us in. If whoever goes does not speak it, who comes with them? |

What you cannot check, say it in the sheet and who has to.

## 4. The sheet

`notes/YYYY-MM-DD-demo-<company>.md`, dated on the day of the demo, one page, to be read standing:

1. **Who is there** and what each one wants to see. `python3 scripts/gtm.py say uses` has what worries each one.
2. **The question before showing anything.** About the last time they had the problem. If the answer is "it has not happened to us", the demo gets shorter and not longer.
3. **The order**, five steps at most, with the minute. In each one, what is on the screen and one sentence.
4. **What it does not do.** Before they ask.
5. **What they will ask**, three, with the answer that is in `playbooks/`. The price, always. Say who can answer it, and the question that goes back.
6. **How it ends.** One step with a day, and another one in case they say no.
7. **What we carry.**

Leave a last heading, **What happened**, empty, with four lines: when they leaned forward, what they did not look at, their exact words, the next step.

## 5. Afterwards

- The skill `meeting`, the same day, with those four lines.
- Something they asked for and we do not have: their words, with who and when, in `playbooks/demo.md` under "What they ask". The third time it appears, a **proposal** in `decisions.md`. Not a promise.
- Something that failed: a row in `crm/follow-ups.csv` for whoever fixes it.
- The skill `save`.

## Never

- Show a real customer to another one, not even with the name covered. In a small trade they recognise the figures.
- Say "it will be able to". If they ask, "today it does not", and it goes into the notes.
- Give a price that is not on the page, because the demo went well.
