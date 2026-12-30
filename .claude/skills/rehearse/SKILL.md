---
name: rehearse
description: Tests a pitch by checking what listeners can repeat afterwards. Simulated listeners hear it once and tell it back in their own words, the result is compared with what we meant to say, and one change is proposed for the next round. Use it when somebody brings a recording or the text of a pitch, a demo or a talk, or wants to practise before an important meeting.
---

# Rehearse a pitch

"That was interesting" tells you nothing. The test is another one: somebody hears it once, and says it back. What they leave out was not clear. What they change was worse.

Simulated listeners find the big faults cheaply. **They do not replace people.** Their rounds are always recorded as simulated, and the last round before the day is with real people.

## 1. What you need

- The recording, or the text if there is none. With only the text you cannot judge rhythm, so do not.
- Which version it is (one minute, five, a demo), who gives it, to whom and in what language.
- **What it should leave behind.** Write it before the test: what we do, for whom, the problem, the numbers that matter, and what we ask for. Take it from `context/company.md` and confirm it with whoever gives the pitch. If you write it afterwards, you will adapt it to what they understood.

Ask before you send a recording to an outside service, above all if it names customers or prices. The audio does not go into the repository.

## 2. What was really said

Transcribe it if there is audio, and compare the length with the time allowed. **Test what was said, even if a better text exists.** People skip the sentence they are least sure of, and it is often the important one.

## 3. Three listeners

Three agents `listener`. Each one gets only the pitch and a profile. **No other context, and no access to this repository.** An agent that knows the company fills the gaps by itself, and the test stops being a test. If you cannot launch agents without that context, say that the round is weaker.

| Listener | Profile |
|---|---|
| Outsider | A smart person with no relation to the sector or the technology |
| Customer | Somebody who has the job of our customer |
| The room | Whoever will be there that day: an investor, a jury, a buyer, a board |

Give each one this:

> You are <profile>. You have just heard this once, and you cannot hear it again. You know nothing else about this company.
> 1. Tell it to a friend in three or four sentences: what they do, for whom, what problem it solves and how.
> 2. What did you not understand? Say it also if you had to suppose something.
> 3. The sentence you remember best, word for word.
> 4. What did they ask you for? If nothing, say "nothing".
> 5. Only if you heard audio: how did it sound?
>
> Add nothing that was not said. If you are not sure of a number or a name, say "I do not remember".

## 4. Compare

One row for each thing it should leave behind, one column for each listener. Write what they said in their words, and then right, missing or changed.

| It should leave | Outsider | Customer | The room |
|---|---|---|---|
| What we do | | | |
| For whom | | | |
| The problem | | | |
| The numbers | | | |
| What we ask for | | | |
| The name | | | |

- **A number that comes back changed is worse than one forgotten.** It will be repeated.
- If they turned the general case into the example you used, the example was too strong.
- What all three get wrong is the pitch. What one gets wrong may be the profile.
- Look at question 2 for "I supposed". What one person supposes right, the next one supposes wrong.
- The sentence they remember should be one we wanted them to remember.

## 5. One change

**Propose one change for each round**, the one that fixes what the three of them missed. With five changes at once nobody can tell which one worked, and the person has to learn the whole thing again.

Write the new sentence as it will be spoken. If it has more than one comma, it is a written sentence.

It is a proposal. Whoever gives the pitch decides, because they have to believe it when they say it.

## 6. Write it down

In `playbooks/demo.md`, or in the playbook of that pitch, keep a table of rounds: date, version, who spoke, listeners (simulated or real), what came back right, what did not, the change for next time.

If the same fault is still there after three rounds, the wording is no longer the problem. Perhaps we do not agree on what we do. Say that, and take it to the next meeting.

Then the skill `save`.

## 7. Finish

Four lines: what everybody understood, what nobody did, the change you propose, and when it is time to try it with people.

## Never

- Give the listeners a hint, or run it again until the result is good.
- Say how it sounded if you only had the text.
- Present simulated listeners as an audience. "People understood it" needs people.
