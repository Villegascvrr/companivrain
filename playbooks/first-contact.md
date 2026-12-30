---
title: From a name to an answer
updated: 2027-03-15
source: "experience of small companies that sell to other companies"
status: live
---

# From a name to an answer

What happens to one person from the day somebody brings their name. Say "write to this one" with the PDF of their profile, and the skill `first-contact` goes through it with you.

## 1. The name arrives

A profile of LinkedIn saved as PDF, a card, a text copied from a page, or only a name. `contact.py read` says who they are, if we have them already, and what helps.

- **You bring the PDF.** On a computer, in the profile: More, Save to PDF. LinkedIn does not allow programs that read or copy profiles by themselves ([its rules](https://www.linkedin.com/help/linkedin/answer/a1341387)), so nothing here does.
- **Nobody twice.** The company is looked up without its Ltd or S.L., by its other names and by the domain of its email. A name that is only alike is a question for you.
- **Where it came from is kept**, with who brought it and when. In the European Union you have to be able to say it.
- **What helps:** what they do, since when, where they were before, what they have published. **What stays out:** their studies, their age, their family, what they liked. The PDF is not kept.

## 2. What we want

Before the first word. One of five, because each one makes another message. `contact.py goals`

| We want | When | What it changes |
|---|---|---|
| A call | They have shown interest, or somebody introduced us | Two moments, and what they take from it |
| An answer to one question | The usual one with a stranger | Yes, no or one fact, and nothing else |
| An introduction | They do not decide, and know who does | Three lines apart that can be forwarded |
| A visit or a sample | There is something to see, and we are near | A day, how long, and nothing to prepare |
| Nothing, for now | There is no reason to ask yet | Something useful, and no question |

## 3. Is there a reason?

Something of theirs, with its page and its day. What changed, what they said, what they need according to their own words. **If ten minutes of looking give nothing, do not write to this one.** Note where you looked, so that nobody looks again.

## 4. The first message

Their thing, what we do, why them, one question. The rules are in [messages.md](messages.md), and the script checks the ones that can be measured. The agent says why each sentence is there. If a sentence has no answer to that, it goes.

Two versions only when they are two ideas, like two different reasons. Two ways of saying the same are work for you.

## 5. The sequence

`contact.py steps P0000` says where this person is and what comes now.

| Day | What | Why |
|---|---|---|
| 0 | The first email | The work goes here. A second one does not save a first one that had nothing of theirs |
| 7 | A second one, with something new | A stranger has other things to do this week. *Our choice*, and `second_after` in Settings changes it |
| 10 | Another way: a call if there is a number, or an invitation without a note | *Our choice.* Somebody who does not answer email may pick up the phone |
| 17 | The end | *Our choice.* Some advise to go on. They count who answers, and not who had enough of you |

- **Hours:** the morning of whoever reads, so that yours is not under everything that came in the night. *Our choice.* Not on their holiday.
- **Somebody else in the company:** after the end, by their own reason and with another text. Never two at the same time. Do not say that the first one did not answer.
- **A third message:** only if something has really changed, for them or for us.

## 6. What each answer does

| They say | Then |
|---|---|
| Yes, or a question | Answer the same day, first what they asked. It becomes a deal |
| Not now | A date, a row in follow-ups, and silence until then |
| No | One line of thanks. "Do not write to me" goes to the list for ever |
| I am not the one | Thank them. The new person starts from step 1 |
| I am away until the 14th | It is not an answer. The count waits |
| It bounced | Look for the good address on their page. Never guess it |

**Any answer stops everything**, for everybody in that company.

## 7. The queue, when there are many

With many people, `campaign.py next` decides who goes first today, and **says why next to each one**. In this order:

1. **Who has written to us.** Before any stranger.
2. **Second messages**, the latest first. That conversation has begun.
3. **New ones**, the best fit first, and then the reason that was read last. After 60 days, look if it is still true.

What holds a row back:

- the limit of the day, for first and second messages together. See [cold-email.md](cold-email.md);
- the hour, the weekend and the holidays of whoever reads;
- somebody of that company who is in another queue, in a deal, or has a follow-up open;
- the list of people who said no;
- a text that changed after somebody said yes to it, or that breaks a rule that stops.

What does not fit today keeps its turn for tomorrow. Between two messages go some minutes, because a burst looks like a machine to the filters.

## 8. After a yes

The answer goes first, that same day. Then the skill `prepare` for the call: what we know, what we want from it, the questions, and what not to say. Afterwards tell the agent what was said, and it leaves the record, the deal and the next step.
