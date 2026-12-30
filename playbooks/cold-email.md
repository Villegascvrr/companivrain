---
title: Writing to strangers, the law and the mailbox
updated: 2027-03-15
source: "the laws and pages linked below, read in December 2026"
status: live
---

# Writing to strangers, the law and the mailbox

**This is not legal advice.** It is what a careful person should know before the first cold email, with the official page of each thing. The rules are of the country of whoever reads it, not only yours. For a campaign of any size, ask somebody who knows.

## By country

| Where they are | To a company, in short | Official source |
|---|---|---|
| European Union | Each country decides how it protects companies. To a person you need their yes before. Always: who writes, and a valid address to say stop | [Directive 2002/58, article 13](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32002L0058) |
| Spain | **Strict.** Advertising by email is forbidden unless they asked for it or accepted it before, and the article makes no exception for companies. You may write to a customer about something similar to what they bought. A free way to say no in every message | [Ley 34/2002, articles 20 to 22](https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758) |
| France | Without a yes before, if it has to do with their job, they know who writes, and they can say no | [CNIL](https://www.cnil.fr/fr/la-prospection-commerciale-par-courrier-electronique) |
| Germany | **Strict.** Their express yes before, also to companies. The exception is a customer, for something similar | [UWG, section 7](https://dejure.org/gesetze/UWG/7.html) |
| United Kingdom | To a company you may. To a sole trader or most partnerships, only with their yes or if they are customers. Never hide who you are | [PECR, regulation 22](https://www.legislation.gov.uk/uksi/2003/2426/regulation/22), [23](https://www.legislation.gov.uk/uksi/2003/2426/regulation/23) and [who is a company](https://www.legislation.gov.uk/uksi/2003/2426/regulation/2) |
| United States | You may write first, also to companies. Say who you are and that it is commercial, give a postal address, no false subject, and stop within 10 working days of a no | [FTC, CAN-SPAM](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business) |

An address with the name of a person is personal data in the European Union. When you write to them for the first time you have to say who you are and where you got it ([article 14](https://gdpr-info.eu/art-14-gdpr/)). They can say no to advertising at any moment, and you have to tell them so in that first message ([article 21](https://gdpr-info.eu/art-21-gdpr/)).

**In a strict country**, do not start with a cold email. Ring, go and see them, ask for an introduction, meet them at a fair, or let them write to you. The email comes after their yes, and the log keeps the day they gave it.

## What this system does about it

- `way-to-say-no` warns when a first email does not say how to stop.
- `fake-reply` and `false-memory` catch what pretends a conversation.
- `crm/do-not-contact.csv` keeps who said no, with the day and the words. Every way out of here looks at it first, and it can hold a whole company with its domain. Whoever is there does not leave because somebody imported a list.
- Each row of a campaign says where the reason and the address come from. So you can say it.
- Nothing goes out without a person who says yes to that text.

It does not know in which countries you may write. You decide that when you choose the segment.

## The mailbox, in five lines

1. **SPF** is a list, published by your domain, of who may send in its name.
2. **DKIM** is a signature in each email, so that the other side can see that nobody changed it.
3. **DMARC** says what to do with an email that fails the other two, and sends you a report.
4. Without them your messages go to spam, or do not arrive. [Google asks](https://support.google.com/a/answer/81126) for SPF or DKIM from everybody, and for the three of them from whoever sends 5,000 a day.
5. Whoever runs your domain adds them once. `python3 scripts/tools/mail_domain.py yourcompany.com` says what is there today and what is missing.

## How many, so that they keep arriving

- **Start with few and grow slowly**, without bursts. That is what Google asks.
- **30 a day from each mailbox** at the beginning, after two weeks of normal use. If nobody bounces or complains, 10 more each week. *Our choice, there is no official number.*
- **Under 3 complaints in 1,000.** That is the line that Google draws.
- **Stop at two bounces in fifty.** The list is old, and each bounce counts against you. `stop_if` in a campaign does it. *Our choice.*
- **Cold email from another domain**, one that is only for that, if your invoices go out from the main one. If something goes wrong, the invoices still arrive.
- Answers and second messages come out of the same number for the day, and go first.
