---
name: meeting
description: Turns the notes, transcript or voice memo of a meeting, call or visit into a record, and updates everything it changes in the CRM, the follow-ups and the decisions. Use it whenever somebody brings what was said in a meeting, even if they do not ask for a record.
---

# Process a meeting

A meeting that leaves only a record is half lost. This skill touches six places, in this order.

## 0. Before you analyse

- **Look at what we know.** `python3 scripts/crm.py show "<company or person>"`, and the earlier files in `meetings/`. If the name fits two people, ask which one.
- **If it is a transcript, make the inventory first.** Go turn by turn through *all* of it. For each subject write who raised it, how it ended (agreed, offered, pending, refused) and the sentence that proves it. What our side offered counts as much as what they offered.
- **The headline comes from the inventory.** The most striking sentence is often not the most important. If three things are open, the headline is the three.
- **Doubtful words stay doubtful.** Automatic transcripts confuse names, numbers and dates. Mark them "(transcript, not confirmed)" and ask whoever was there. Never use a strange sentence to say that somebody lied or promised something.
- Keep the transcript as it came, in `archive/YYYY-MM-DD-transcript-<company>.md`, with the standard header and `status: archived`. Do not correct it. It is the source.
- What they gave us or we showed them, a drawing, a contract, a presentation, goes to their folder, as [files.md](../../../playbooks/files.md) says.

**If you get a recording**, make the text on this computer, where nobody else hears it: `python3 scripts/tools/transcribe.py <file> --company C0000`. If the tool is not there, it says how to install it, about 1 GB, and you ask first. It leaves the transcript in `archive/` with voices without a name. Work out who each one is by what they say, and ask whoever was there before you write a name. When somebody corrects a name or a word of the trade, note it once with `python3 scripts/recordings.py spell "<as it came out>" "<as it is written>" --by <who>`, and the next calls come out right. The app does the same, step by step, under "Record a call". A recording is never copied into the repository.

**If they did not speak the language of the team** (`language` in `brain.json`, English if it says nothing):

- First write the translation next to the original, `archive/YYYY-MM-DD-transcript-<company>.en.md`, with the two letters of its language. Turn by turn, with the same names and the same minutes, because the app shows them side by side. Its header says `source: <the original>, translated by the agent`.
- Write the record in the language of the team.
- For each price, date and promise keep the exact words of the customer, in their language, with what they mean next to them. A translation can lose a "maybe".

## 1. The record

`meetings/YYYY-MM-DD-<company>-<topic>.md`, with the day of the meeting and not today's. If `prepare` already made the page of that call, complete it and do not make another one. `python3 scripts/recordings.py before C0000` says which ones there are. If it was in another language, the header has `spoken_in: fr`. Write these sections:

1. **Facts.** Date, how it was held, who was there and their role. If it was recorded, a link to the transcript. Without that link, `sweep` believes that nobody has made the notes.
2. **What this changes.** Three to six lines, before the detail: what it means for our goal, what could happen next, what is at risk. This is our reading, and it says so.
3. **What was said.** In the order of the meeting, with short literal quotes for what matters. No opinions here.
4. **Agreed.** A table with what, who, by when. Their commitments and ours are separate.
5. **Not answered.** Questions that stayed open, one for each line. Do not fill them in by deduction. The next preparation begins with them, so write each one so that it is understood alone.

**If it was prepared**, go back to its page before you finish:

- **Its questions.** `- [x] Did the board say yes? (00:41)` means that somebody ticked it during the call, at that minute. Write the answer in a line under it, with two spaces before. Tick the ones that were answered and nobody ticked, with their minute, and leave the box empty in the others. A tick is not a proof: if the transcript does not say it, take it away and say so.
- **The goal.** In **What this changes**, each point of the goal: reached, in part or not, with the sentence that shows it. What happened that nobody expected matters more than what did.

Keep facts and interpretation apart. Somebody will read this in two months to learn what the customer really said.

## 2. The CRM

- **The contact.** One row: `python3 scripts/crm.py log --company C0000 --person P0000 --channel meeting --direction both --by <who was there> --date YYYY-MM-DD "One sentence, and the path of the record"`. Use `call` or `visit` if that is what it was. Without this row, the meeting does not exist for the CRM. Check that it is not there already.
- **New people** go to `crm/people.csv`. If they mention somebody who decides, that person gets a row too.
- **The deal.** What is a fact, write. What is a judgement, propose.

| Write without asking | Propose and wait for a yes |
|---|---|
| The next step and its date, if somebody said them | Moving to any stage that says they accepted something, that a price was sent, or that closes the deal |
| Who decides, if they said it | Changing the owner |
| The stage whose line "To be here" they did in this meeting, with the quote | Any value that is our reading of the conversation |

The stages of this company are in `python3 scripts/settings.py stage list`. Apply it with `python3 scripts/crm.py move D0000 "<stage>" --next "..." --date YYYY-MM-DD --move us|them`. If it refuses, a fact is missing. Ask for the fact and do not make one up to get through.

Show the proposals as a small table: deal, field, now, proposed, and the quote that supports it. If nobody answers, leave them in the record under "Proposed, not applied".

## 3. The follow-ups

Every commitment with a date is a row in `crm/follow-ups.csv`, theirs as well as ours ("she will send the drawing on Friday"). `open` when we have to act, `waiting` when they do. The `source` is the path of the record. If one of them asked for these notes ("Make the notes of the call with..."), it is `done` now.

## 4. The decisions

What was decided goes to `decisions.md` with the date, who and why. If it contradicts an older decision, the newest wins, and the entry says what the old one was.

## 5. What repeats

If they asked or said against us something that another customer had said before, look in `playbooks/objections.md` and `playbooks/answers.md`. `python3 scripts/recordings.py said "<words>"` finds the others. If it is there, propose adding this time and whether our answer worked. If it is not there and two companies have said it, propose the row, with the words of each one. It goes in with a yes.

## 6. The state

`STATE.md` changes only if a front opened, closed or changed direction.

## Finish

Run the skill `save`. Then tell the person, in this order: what the meeting changes, the proposals that need a yes, and what is still not known.

## Never

- Leave the notes only in the chat.
- Mark something as confirmed without a sentence that confirms it.
- Mix up who asked and who offered. Our request is not their promise.
- Send the summary to anybody. You may write it as a draft with `outreach`.
