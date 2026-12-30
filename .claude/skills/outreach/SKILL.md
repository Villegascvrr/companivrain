---
name: outreach
description: Writes a message to a customer, prospect or partner by email, WhatsApp or LinkedIn with the house rules, checks it, and logs it as a draft. For many companies at once there is `campaign`, and to start from a profile or a name there is `first-contact`. Use it when somebody asks to write or answer to someone, or pastes a message that needs an answer.
---

# Write a message

You write it. A person sends it, or you do with their yes in front of the whole text, if `mail` in `brain.json` says `after_yes`.

## 1. Read, in proportion

**Somebody is waiting for an answer.** One lookup is enough: `python3 scripts/crm.py show "<name>"`. Open another file only if the message depends on it, such as a price or a promise. Then write, and go on as "When somebody is waiting for a text" in `CLAUDE.md` says: step 5 here checks and logs it in one command, and the agent `filer` saves the rest.

**It is a first contact, or there is no hurry.** Read also:

- `playbooks/messages.md`, the part of this moment and this channel, and `playbooks/outreach.md`, what works with our customers.
- `python3 scripts/gtm.py say <role>`: what worries whoever decides, uses, pays, defends or can stop it, and the sentence for them. Do not invent another reason to buy from us.
- The records in `meetings/`, and everything they wrote to us.
- Something concrete about them, found today: what they do, what changed, their case. A message that could be sent to anybody else is not ready.

Stop and say so if:

- the name fits two people;
- the notes say not to write to them again;
- they already have one reminder without an answer. Do not send another;
- there is an earlier draft in the log that nobody confirmed. Ask if it went out before you write as if it had.

## 2. Write

- **Start with why you are writing to them.** Then what they need to know, then what you ask.
- **Ask one thing.** With two questions, people answer the easy one.
- **Fit the channel.** WhatsApp and LinkedIn fit on a phone screen. A chat message has no email signature.
- **Use their language**: `written_in` in `crm/people.csv` if it is there, or what `prefers` says, or the one they write in. When you learn it, put its two letters in `written_in`. Use the channel in `prefers`. If it is not the language of the team, put a translation below, outside the message.
- **In a thread, do not introduce yourself again.** They can see who is writing.
- **Answer what they asked first**, even when the answer is "I do not know yet, I will tell you on Thursday".
- **Every number and promise has to exist** in `playbooks/pricing.md`, in the deal or in `decisions.md`. If the message needs a price, a discount or a date that nobody has decided, ask the person first.
- **Do not name other customers**, and do not explain how you know something about them.

If you are asked for a correction, look for the same problem in the rest of the message, and give the whole message again.

## 3. Check

Write the message to a temporary file outside the repository, and run:

```bash
python3 scripts/guard.py --person P0000 --channel email --subject "Rib for two" < /tmp/message.txt
```

With `--person` it also knows their name, their language, what we told them before, if a colleague got the same, and who asked us not to write. Without the person, `--company C0000`. The channels are `email`, `whatsapp` and `linkedin`. Files that go with it, `--file offer.pdf`. `BLOCK` means rewrite it. `WARN` means correct it, or say in one line why it stays. The output gives the reason and what to do instead, so solve the reason. Do not look for a synonym that gets past the pattern.

## 4. Deliver

If the message is worth a second look, a first contact with somebody important or a difficult answer, give it to the agent `message-critic` with who the reader is and nothing else. Change what is false or unclear. "I would say it differently" is not a reason.

Put each message alone in its own code block, so that it can be copied with one tap. Who it is for goes above it. Any explanation and the translation go outside. This is the last thing in your answer.

## 5. Log it as a draft

```bash
python3 scripts/crm.py draft --person P0000 --channel email --by <who sends it> < /tmp/message.txt
```

If the message is not in the language of the team, add `--translation "the same in the language of the team"`. Whoever sends it reads it in the app, below the message, and it is never copied with it.

For an email with a new subject, add `--subject "..."`. It runs the guard too and gives an id. **A draft is not a sent message.** The CRM must not say that somebody was told something they never received.

- If they ask for changes, `python3 scripts/crm.py draft --id I0000 < /tmp/message.txt` checks the new text and puts it in the same row, with `--translation` again if it had one. Do not log a second draft: nobody would know which one went out.
- After three versions, ask what is wrong with the idea. More wording will not fix it.

If the person is not in the CRM, add them first with `prospect`, or with `first-contact` if there is a profile.

**If they correct your text**, it may be a rule for everybody: "never say that", "shorter", "we do not talk like this". Skill `correct`, in the same turn.

## 6. When they say it went out

- `python3 scripts/crm.py sent I0000 --remind`. It takes today's date, closes what asked for it, and the deal waits for them for three
  days. Another day: `--remind YYYY-MM-DD`. A file that went with it is kept in their folder, as it went out (`playbooks/files.md`). If it needs no answer, without `--remind`. If it went out on another day, correct the date of the row.

**If the company lets you send emails** (`after_yes`), and only for email: when the draft is noted, call the mail tool with exactly that
text and subject, in plain text, to that one person. Give the address in `to` also when it is an answer. The hook shows it to the person, and
their yes there sends it. If they say in the chat "yes, send it", that is when you call the tool. If they change a word, correct the draft first.
What went out is noted by itself: say so in one line. If the hook refuses, read its reason, and never look for another way.

When the answer comes: `python3 scripts/crm.py log ... --direction in`, with their words, and `--translation` if they are in another language. Close the reminder, and set the move to `us`. An automatic reply is not an answer.

Then run the skill `save`.

## Never

- Schedule a message, or create the draft in a mailbox, without a clear yes for it. A yes for one message is not a yes for the next.
- Send by WhatsApp or LinkedIn. A person copies the text.
- Change a message that was already delivered because of a nuance. It may have been sent. Speak up only if a fact in it is false.
