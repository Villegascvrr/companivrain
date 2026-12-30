---
title: Rules for messages, with the reason of each one
updated: 2027-03-15
source: "experience of small companies that sell to other companies, and what we read about it until December 2026"
status: live
---

# Rules for messages, with the reason of each one

They hold for any small company that sells to other companies. What is only yours goes in [outreach.md](outreach.md): your
customers, your words and what got answers.

**A script checks the ones that have a name in this letter:** `one-question`. It runs while somebody writes in the app, when the
agent leaves a draft, in every row of a campaign and before an email goes out. The list is `playbooks/guard.json`, and
Settings, "Rules for messages", changes it for everybody. The others need a person who reads.

The examples are of a butcher who ages beef and cuts it for restaurants. Every limit of words, days or messages is our own choice,
and you can change it. What it says here is experience, and not a law of nature.

## Before you write

1. **Read what we have.** The whole thread, the last contacts, the open deal. Nothing sounds worse than asking what they told us in March. *A person.*
2. **One real reason, and it is theirs.** Take the company's name out of the first line. If it still fits another company, it is not a reason. Instead of "restaurants like yours need good beef", write "your winter menu has a rib for two". `nothing-of-theirs`
3. **Is it worth writing at all?** With no reason, no fit or nothing to offer, do not write. A list of twenty with a reason beats two hundred without one. *A person.*
4. **One person of a company at a time.** They sit at the same table and compare. The second one, later, gets a different message. `same-to-a-colleague`
5. **Look if something is written already.** Two of us writing to one person is the easiest way to look like nobody is in charge. `already-written` `do-not-contact`
6. **Every figure has a source.** A price from the price list, a fact with its page and its day. If it is not written anywhere, it is a guess. Instead of "you will save 30%", write "a rib costs 210 euros and gives ten steaks". `figure-without-source`
7. **What we suppose sounds like a supposition.** Say where you have seen it and ask if it happens to them. Instead of "you are losing money with your supplier", write "in other grills the ribs come cut too thin. Does it happen to you?" `sure-about-them`
8. **Nothing that feels like being watched.** Their work is fair. Their family, their photographs and the hour they were online are not. *A person.*

## The first message

9. **Their thing, what we do, why them, one question.** In that order, in four sentences. *A person.*
10. **More about them than about us.** Count the "we" and the "you". `too-much-we` `same-start`
11. **What we do, in one sentence with verbs.** Instead of "a leading provider of premium solutions", write "we age beef and cut it to order". `brochure-words`
12. **Ask for something small.** A stranger does not give half an hour. Instead of "do you have 30 minutes on Tuesday?", write "do you get them cut, or do you cut them in the kitchen?" `asks-for-a-meeting`
13. **No price until they know what it is for.** `price-in-the-first`
14. **No links, no files.** They look like a trap, to the reader and to the filter. Offer the thing and send it when they say yes. `links-in-the-first` `files-in-the-first`
15. **No list.** Points are a form to fill in. `list-to-a-stranger`
16. **Do not say that you are not selling.** It is the first thing they will think of. `denies-selling`
17. **No praise that fits anybody.** Instead of "I love what you do", name the dish. `nameless-praise`
18. **Do not hide behind customers without a name.** "Leading restaurants trust us" says nothing. A name needs their permission first. `nameless-customers` `other-company`
19. **Do not remember what never happened.** No "as we discussed", no Re: on a first message. `false-memory` `fake-reply` *The law too, see [cold-email.md](cold-email.md).*
20. **Say how to stop.** One line. "If this is not for you, tell me and I will not write again." Whoever can say no does not press "spam". `way-to-say-no`
21. **The right name.** `wrong-name` `generic-greeting` If it goes to a mailbox of the company, say who it is for: "for whoever buys the meat".

## The subject

22. **A subject of two to five words, like a note to a colleague.** Instead of "Premium aged beef for restaurants in your area", write "Rib for two". `subject-too-long`
23. **It says what is inside.** A trick opens the email and closes the door. *A person.*
24. **When they know you, answer in the same thread.** No new subject. *A person.*

## The length

25. **No more than 100 words to a stranger.** The script warns after 140, because a careful line about how to say no also counts. `too-long-for-a-stranger` *Our choice.*
26. **160 words in any other email.** One thing in each. `too-long`
27. **One screen of a phone in a chat.** 70 words at most. `too-long-chat`
28. **Not so short that they have to ask what it is about.** Nobody writes back to a riddle. *A person.*

## The question at the end

29. **One question.** With two, they answer the easy one. `one-question` `one-request`
30. **They can answer it on the phone, standing.** Yes, no, or one fact. *A person.*
31. **A day and an hour, not "when it suits you".** That gives them the work of choosing. Only when they already want to meet. `vague-time`
32. **Leave out the lines that everybody skips.** "Do not hesitate to contact me", "I look forward to hearing from you". The question is the end. `empty-closing`
33. **No hurry that is not true.** A price that ends on 30 April is a fact. "Last chance" is a trick. `fake-deadline` `promise-nobody-keeps`

## The second message, and when to stop

34. **Something new, or nothing.** A question that is easier, a fact, a date. Instead of "just following up", write "we cut on Wednesday, and one rib is free". `announces-followup` `already-said` `already-sent`
35. **No reproach.** "I have not heard from you" is about you. `blames-silence` `sorry-to-bother` `introduces-again`
36. **Leave them time.** Two working days with somebody you know, a week with a stranger. `too-soon` *Our choice.*
37. **Two without an answer, and stop.** A third one only when something has really changed. `enough` *Our choice. Some advise more. They count who answers, and not who had enough of you.*

## When they answer

38. **First what they asked.** In the first line, even when it is "I do not know yet, I will tell you on Thursday". *A person.*
39. **Only that.** They asked for the thickness, not for the catalogue. *A person.*
40. **No apology for the delay.** Two hours or two days, start with the answer. `apology-for-delay`
41. **If they correct something, send the whole thing again.** Nobody puts two emails together. *A person.*

## When they say no

42. **Thank them and stop, the same day.** One line, and no "may I ask why?" *A person.*
43. **"Do not write to me" goes to the list at once.** `campaign.py never add <address> --why "..."`. `do-not-contact`
44. **"Not now" is a date.** Ask for it or propose it, write it in follow-ups, and be quiet until then. *A person.*

## Moments

45. **After a meeting.** The same day. What you agreed, who does what and when, in four lines. Say one thing of theirs that stayed with you. *A person.*
46. **After an event.** Remind them who you are with something you both saw. "I am the one with the rib of 60 days." One proposal. Within two days. *A person.*
47. **Asking for an introduction.** Say why that person and what they win. Put apart the three lines that can be forwarded as they are. Make it easy to say no. *A person.*
48. **Sending a price.** What it includes, one figure, what is apart, until when, and what happens after a yes. In that order. *A person.*
49. **Bad news.** In the first sentence. Then what happens now, then what they can choose. One apology, at the end, and only for something you had promised. Instead of "due to unforeseen circumstances", write "the van broke down, and your order arrives at two". *A person.*
50. **Thanks.** Two lines that ask for nothing. If you ask for something, it was not a thank you. *A person.*

## By channel

| Channel | Good for | Watch |
|---|---|---|
| Email | First messages, prices, whatever has to be kept | It is the only one with a signature |
| LinkedIn | Somebody who does not publish an address | The note of an invitation takes 200 letters, three notes a month without paying ([LinkedIn](https://www.linkedin.com/help/linkedin/answer/a563153)). An invitation without a note is fine. `invitation-note` `thanks-for-accepting` |
| WhatsApp | Customers, and whoever wrote to you first | Never a first message to a stranger. It closes accounts for messages in bulk or that are not personal ([WhatsApp](https://faq.whatsapp.com/5957850900902049)). No signature. `message-to-a-stranger-by-whatsapp` `email-signoff-in-chat` |
| Phone | When it is urgent, when there is a problem, or after two emails | See [calling.md](calling.md) |

Use the one they asked for. `their-channel` In their language. `their-language` Not on their holiday. `day-off`

## By who it is

- **A stranger** owes you nothing. All of the above.
- **Somebody you know** wants the point. Leave out the introduction and the explanation of what you do.
- **A customer** wants to know if it affects them. Say the date and what they have to do, which is often nothing.
- **A partner** protects their own customers. Never offer to talk to them directly, and say what is in it for the partner before what is in it for you.

## So that a person wrote it

51. **No signs that nobody types.** Long dashes, asterisks, titles inside an email. `em-dash` `formatting-marks`
52. **No phrase that would fit in any email.** "In today's fast-paced world", "it is not just beef, it is an experience", "experts agree". `machine-phrases` `not-just-but` `borrowed-authority` `hope-this-finds-you` `filler-opening` `empty-opening`
53. **Nothing left over from the draft.** Blanks, "here is the revised version", our own codes. `placeholder` `left-by-the-agent` `inside-words`
54. **No shouting.** `shouting`
55. **In Spanish, "tú" or "usted", not both.** `mixed-you`
56. **Say what the file is and what it tells them.** Instead of "please find attached", write "the second page has your price". `empty-attachment-line`
57. **Read it aloud, once.** What you would not say across a table, change. *A person.*

## When a rule is wrong

A rule that annoys more than it helps goes. `python3 scripts/guard.py off <name> "why" --by <you>`, or the switch in Settings. When somebody corrects a message, the skill "correct" makes the rule for everybody, with the words of that person and the day.

## Where the limits come from

From us. We read what others advise, we wrote, and we chose numbers that a small company can keep. Nobody has measured that they are the best ones. Yours are better than ours as soon as you have enough answers to count, and the skill what-works says when that is.
