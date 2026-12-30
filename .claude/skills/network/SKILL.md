---
name: network
description: Goes through the file that LinkedIn gives each person with their own data, on their computer, and finds the conversations that were left half way, who never got an answer, and who they already know in the companies we want to reach. Only what that person chooses comes into the brain. Use it when somebody says "who do I know at X?", "who can introduce us?", "who have I not answered?", brings their LinkedIn export, or before writing cold to a list of companies.
---

# The people you already know

Before writing to somebody cold, look at who knows them. Everybody has forty conversations that stopped for no reason, and some of them are with exactly the person that the company is trying to reach.

It works with the file that LinkedIn gives to anybody who asks for their own data. **Nothing opens LinkedIn, and nothing is read from it by a program.** That is against its rules and it can cost the person their account.

## 1. Ask for the file

The person does it, in their own account. The page moves sometimes; in the help of LinkedIn it is called "Download your account data".

1. In the settings, data privacy, there is an option to get a copy of the data. Ask for the larger one: the messages are in it.
2. Two emails arrive. **The quick one, in some minutes, has the contacts and may not have the messages. The complete one can take a day.** Each link works for a few days.
3. They save the zip in a folder that is **outside this repository**, and give you the path.

If they work in the cloud and cannot give you a file from their computer, they can run the script themselves: it only needs Python.

## 2. Read it

`python3 scripts/network.py <zip>`

| It says | What it means |
|---|---|
| They wrote last and you did not answer | The first ones, always. The oldest one deserves an apology and not a pitch |
| They talked with you, and it stopped with your message | Something new to say, or nothing. "Following up" is nothing |
| You wrote once and they never answered | One reminder in a month. If there were two already, no more |
| More than a year ago | It is a new first message, with the skill `outreach` |
| Who you know in the companies of the CRM | By the name of the company. When it says NOT SURE, look |

The script sorts by date and by who spoke last. It does not know what was important, and the names can be of two people. **Show the list to the person and do not decide anything yet.**

## 3. They choose

These are private conversations of one person. The company does not have a right to them.

- Ask: "Which of these do you want to bring to the brain?" The others are not mentioned again, not even in a count by name.
- A friend, somebody of their family or a former boss may be the best way in. If they do not want to use it, that is the end of it. Do not ask why.
- With each one they choose, ask what the message cannot say: how they know each other, and what would be uncomfortable.

## 4. What stays

| | Where |
|---|---|
| Somebody who works in one of our companies | `crm/people.csv`, after `crm.py find`. In `notes`, who knows them and since when, in one line |
| A conversation to take up | A row in `crm/follow-ups.csv`, for the person whose contact it is. Nobody else writes to them |
| The message | The skill `outreach`, with what was last said. The person copies it and sends it from their account |
| What we have learned | `notes/YYYY-MM-DD-network-<person>.md`, half a page: how many looked at, how many taken, what each one opens |

**Never the text of a conversation, nor the emails and phones of the contacts.** They gave them to a person.

At the end, the zip and the table are deleted, and you say so in the page.

Then the skill `save`.

## How often

Twice a year is enough, and before a campaign to a new sector. A new person in the team, in their first month, if they want to.

## Never

- Copy the export, or a table made from it, into the repository. The script refuses to.
- Write to somebody's contact in the name of the company, or without that person knowing.
- Ask the person for their password, or log in for them.
