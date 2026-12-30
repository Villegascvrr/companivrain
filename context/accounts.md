---
title: Accounts, connections and names of keys
updated: 2027-03-15
source: conversation with Manolo and Bea, 2027-03-15, money/subscriptions.csv
status: live
---

# Accounts, connections and names of keys

What lives outside this repository and has to be connected again if we lose an account or a laptop. The skill `rebuild` starts here. **Names only. A value never goes in this file, in a prompt or in the chat.** The values are in the password manager that the three of us share.

## Connected to the agent

| Name | What it is for | Whose account | Who needs it | How to check that it works |
|---|---|---|---|---|
| This repository | Everything | manolo, tom and bea, each with their own | All the tasks | A new session opens with the state of the company |
| Mailbox `manolo@example.com` | Reading answers. It sends nothing by itself | manolo | `mail-to-crm`, `replies`, `monthly-receipts` | Read the sender of the last sent message. It has to be his |
| Calendar of Manolo | Meetings of the day | manolo | `morning-page` | Today's meetings appear, and personal ones stay out |
| Mailbox `tom@example.com` | The same, for his restaurants and the suppliers | tom | Not connected. He forwards what matters | |

## Keys, by name

| Name | What it opens | Where it is used | Owner | Where the value is |
|---|---|---|---|---|
| `NORDA_SMS_KEY` | Sending the 18:00 text messages (S0001) | The orders server | bea | Password manager, "Norda" |
| `TERMIA_KEY` | Temperature log of the ageing room (S0006). Without it nobody is told if the room gets warm at night | The orders server | bea | Password manager, "Termia" |
| `PUSHPORT_KEY` | Notifications of the old orders app (S0003) | Nothing since 21 December 2026 | tom | Password manager. Delete it when we cancel |

None of these three is needed by a routine, so none is in the environment of the agent. If a routine asks for one, that is a question for Bea.

## People who can get us back in

- **Domain and mailboxes** (S0004): Manolo. The recovery phone is his, and Tom has the paper with the codes.
- **Repository:** Manolo and Tom are both owners. With one owner, one lost phone closes the company.

## Unknown

- Who else has the password of the bank besides Manolo. Ask on Monday.
- If the plan of the agent (S0002) can be recovered with only one of the two seats. Ask Fernhill AI.
