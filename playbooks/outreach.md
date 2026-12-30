---
title: How we write to restaurants
updated: 2027-03-08
source: context/lessons.md, what got answers since October 2026
status: live
---

# How we write to restaurants

For a first message, a reply or a follow-up. An agent writes the draft. The owner of the restaurant in the [deals table](../crm/deals.csv) reads it and sends it.

## Before writing

1. Read the company, the last five messages and the open follow-ups.
2. Look at `prefers` in the [people table](../crm/people.csv). Maeve wants a call. Yann wants an email. Siobhan reads WhatsApp and nothing else.
3. If it touches money, read [pricing.md](pricing.md).
4. If the name could be two people, ask.

## The rules

- **Short.** Under 70 words on WhatsApp, under 160 by email. They read it standing up, between two orders.
- **One question.** With two, they answer the easy one.
- **Their language.** French for Brittany, always. Galician if they started in Galician.
- **Something of theirs in the first line.** Their town, the nights they ran out, what they asked last time.
- **No "always" and no "never".** And no guarantee.
- **No discount in a first message.** If they ask, the answer is the rule, in one sentence, the same for everybody.
- **Name who introduced us**, if somebody did, and only with their permission.
- **No attachments in a first message.** One table in the text beats a PDF.
- **Say what happens next and when.** A day, and an hour between lunch and dinner.

A first message to somebody who does not know us goes out in a campaign, six a day at most, and Manolo reads each one (W0008).

The rules that hold for anybody are in [messages.md](messages.md), with the reason of each one, and a script checks them while somebody writes. How one person goes from a name to an answer is in [first-contact.md](first-contact.md). Before a stranger, read [cold-email.md](cold-email.md).

## Three that worked

To Donal Feerick, a month after the first call. It got us the visit:

> Hi Donal, Manolo from Carnicerías Manolo. You told me you had 23 nights without chuletón last winter. Tom can bring a rib with Orla Devane the week of 16 November and cook one on your grill. Would the Wednesday suit you, between lunch and dinner?

He answered the same day.

To Duarte Vilhena, who had written to us. It got us a tasting:

> Duarte, two bad weekends a year and both in your best week is a good reason to try it. The tasting is two chuletones a week for eight weeks, 200, taken off the first invoice if you go on. We have two ribs free from December. Which day suits your kitchen?

After a wrong start, in French, to Yann. In English it says:

> Yann, I sent you this in English last month, sorry. Here is the same table in French. When the Christmas bookings are closed, would you show us both restaurants?

## What did not work

- The English price sheet to a French restaurant. Three weeks of nothing.
- A leaflet at the fair. Of nine we gave out, none came back.
- Ringing at one in the afternoon. They are cooking.

## After sending

Log it in [interactions](../crm/interactions.csv) as `out`, with one line on what it said. If it is written and not sent, log it as `draft`. Add the next date to [follow-ups](../crm/follow-ups.csv).
