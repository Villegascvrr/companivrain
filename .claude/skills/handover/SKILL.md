---
name: handover
description: Moves the work of a long session to a new one without losing what the person said, decided or corrected. Use it when a session gets long or slow, when the context has been compacted, or when somebody asks to continue in another session or for a prompt to do so.
---

# Hand over to a new session

A very long session answers slower and costs more. Continuing in a new one works only if the new one knows the same: what we are after, how we were working, what was decided, what was ruled out, and each thing the person asked for. What does not reach the handover has to be said again.

**You no longer remember the beginning.** Long sessions are compacted. Do not write the handover from memory.

Answer what the person has just asked before you start this. When the hook says that the session is long, start it yourself. Nobody has to ask
for it, and the person decides afterwards whether they move.

## 1. List every message

```bash
python3 scripts/messages.py
```

It prints each message the person typed, numbered (#1, #2, #3), from the session log. The log also holds what was compacted. If there is no log, number them yourself from the conversation and any summary of it, and say in the handover from which message you have the exact words.

Leave out short ones with no content ("yes", "ok", "go on"). Everything else needs a place.

## 2. Save what is missing

Go through the list with the table of the skill `save`. A long session nearly always has something from hours ago that was never written: a date, a decision, a draft that did go out.

A preference that is valid for ever goes to its own file (`playbooks/`, `context/how-we-work.md`), not only to the handover. The handover gets archived.

## 3. Write the handover

`notes/YYYY-MM-DD-handover-<person>-<topic>.md`, with the standard header and `status: live`. **Each thing the person said carries its number, (#12).**

```markdown
## Goal
What we were after and why it matters. If it changed on the way, when (#n).

## How we were working
Who did what, how the person wanted the answers, which files and tools we used.

## Approach
The angle we chose and why. What we tried and the person corrected, in order (#n).

## Instructions from <person>
One line each, with its number, in their words when the word matters.

## Where each thing stands
| Thing | State | File or id | Next step |

## Decided and ruled out
What, who, why (#n). What was tried and did not work, so that nobody tries it again.

## Open
Drafts not confirmed, with their id. Questions without an answer. Work not finished.

## Next step
One action, the first of the new session.

## No consequences
The numbers of the messages that led to nothing: #7, #15.
```

The small instructions matter most ("leave the price out of this one"). They are the ones that get lost, and the ones people hate to repeat.

What is not clear goes as "to be confirmed with <person>". If the session had two unrelated subjects, write two handovers.

## 4. Check that nothing is missing

```bash
python3 scripts/messages.py --check notes/<file>.md
```

It lists the messages that the handover does not mention. Every message with content must appear, or go under "No consequences". It is finished when nothing is missing.

## 5. Save it

Skill `save`. Wait for `Saved to main.` The new session starts from `main`, so a handover that has not arrived there does not exist.

## 6. Give the prompt

In a code block, to be copied:

```
We continue with <topic>. Before you answer, read notes/<file>.md whole.
First tell me in a few lines what this is, what is done, where we are and what comes next.
Then start with <next step>. Work the way we worked, and do not ask me what I already said there.
```

- **Keep it short.** If it needs to be long, something is missing from the file.
- **The whole first, then the task.** A prompt that goes straight to the task gives a session that knows only the task.

## 7. In the new session

For three days, each session of the same person opens with the handovers that are still `live`, so it works also if the prompt got lost.

Read the handover and what it links to. Check in the CRM whether the open drafts have been sent since. When everything open is done or has moved to its own file, set `status: archived` and move the handover to `archive/`.

## Never

- Paste the whole conversation into the brain if it holds personal matters or keys.
- Say that the handover is complete without the count.
