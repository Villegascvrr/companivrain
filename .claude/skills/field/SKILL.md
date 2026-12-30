---
name: field
description: Turns what comes from a fair, an event or a visit (business cards, screenshots of a chat, voice notes, photos of a stand) into contacts in the CRM, with a reply ready to copy for each one. Use it when somebody sends any of these from outside the office, or comes back from an event with a pile of cards.
---

# From the field to the CRM

Somebody is standing up, with a phone in one hand and another person waiting. They need the reply now and the record later. After a fair it is the opposite. Nothing seems urgent, and three weeks go by.

## 1. What is it?

| You get | Do |
|---|---|
| A screenshot where somebody waits for an answer | Steps 2, 3 and 5 first. Deliver. Then step 4 |
| A pile of cards, nobody waiting | All the steps, in order, card by card |
| A voice note about several people | Split it into people first, and show the list |
| A photo of a receipt | It is not a contact. Skill `expense` |

If you do not know which event it was, ask once for the whole pile. Everything in it carries the same `source`.

## 2. Read it well

- **Voice notes come with errors, and always the same ones.** Your product, your trade words and the names of people come out wrong. Correct what `context/glossary.md` and the CRM make certain. Leave the rest as "(voice note, not confirmed)".
- **Copy names and addresses letter by letter.** A card is often the only source. If a letter is not clear, say which.
- **Keep the back of the card.** What somebody wrote there by hand is worth more than what is printed.
- What they said goes between quotation marks, in their words. What our person thinks of them goes apart.

## 3. Whose is it? Match without guessing

`python3 scripts/crm.py find "<name>"`, with the person, the company and the domain of the email.

- **One screenshot is one conversation.** If the screen does not say who it is, or only shows a nickname, ask in one line. A contact on the wrong company is hard to find later.
- If it could be two companies, ask. With a pile, this is the error that repeats most.
- A company name that cannot be read is looked up in the list of exhibitors, by stand number. It is never completed by ear.
- If they exist already, this is news about somebody we know. Read what we said last time before you write.

## 4. Write it down

With the skill `prospect`:

- Company and person, with `source` "event, place, date" and the stand if there was one.
- In `written_in`, the two letters of the language they write in, if it is not the one of the team. In `prefers`, the channel they used. Somebody who gave you their WhatsApp does not want an email.
- `fit` stays at `B` or `C` until somebody checks. A good chat at a stand proves nothing about size or need.
- The conversation: `python3 scripts/crm.py log --company C0000 --person P0000 --channel event --direction both --by <who was there> --date YYYY-MM-DD "What was said, in one sentence"`. The date is the day it happened. If they wrote it in another language, log their words and add `--translation "what it says"`.
- A deal, only if they said something we can act on. Otherwise the contact is enough.
- **Anything promised at the stand is a row in `crm/follow-ups.csv`**, with the day.

A card with no conversation behind it goes in with "no conversation" in `notes`, and without a deal.

## 5. The reply

With the skill `outreach` and its check, and these differences:

- **Short.** They met thirty people that day. Two sentences and one question.
- Start with something only the two of you know: what they asked, what they touched, what they laughed at. "Nice to meet you at the fair" could come from anybody.
- **Send what was promised, and nothing more.** No brochure because it was at hand.
- In their language, with a translation outside the block. The same translation goes in `--translation` when you log it.
- If they wrote first with a greeting, a greeting is the right answer.

Deliver one code block for each message, with who it is for above it. Keep the rest to a line. It is being read on a phone.

Log each one: `python3 scripts/crm.py draft --person P0000 --channel whatsapp --by <who sends it> < /tmp/message.txt`

## 6. Did they go out?

This is where it breaks. Dozens of messages get written after a fair, and nobody knows which ones left.

- When somebody says "all sent" or "all except two", mark them together, each one with `python3 scripts/crm.py sent I0000`. If they went out on another day, correct the date.
- If nobody has said it after a day, ask once for the whole pile, with the names.
- **Two days after the event, every contact with a conversation has its message**, or a reason in `notes`.

## 7. Close the event

When the pile is done, write `notes/YYYY-MM-DD-<event>.md` with the standard header: how many people, how many real conversations, how many replies sent, what it cost (`money/expenses.csv`), what we would repeat. A month later add how many answered. That number decides if we go next year, so give it a row in `crm/follow-ups.csv`.

`python3 scripts/events.py result <id>` adds these up if the event has its row in `crm/events.csv` (skill `event`) and each expense has that id in `notes`.

Then the skill `save`.

## Never

- Guess who a screenshot is from.
- Send anything by WhatsApp or LinkedIn. A person copies the reply. An email goes as `outreach` says.
- Write down what somebody said about a third person in confidence.
- Add people from a list of visitors who never spoke to us. Having their name is not a conversation.
