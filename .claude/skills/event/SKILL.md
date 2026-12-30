---
name: event
description: Decides which fairs, open days and evenings are worth going to, prepares the one we are going to with who to look for and what to bring back, and says afterwards what it cost and what it gave. Use it when somebody asks "should we go to this fair?", "what events are coming?", "who will be there?", "was the fair worth it?", when an invitation arrives, or some weeks before a trip. For the cards and screenshots that come back from it, use field.
---

# Fairs and events

A fair costs the ticket, the trip and the two weeks in which nobody answers. Most of the loss comes afterwards, when nobody writes to the people they met. This skill has a part before, a part for the day, and one that says if it was worth it. In between, `field` turns the cards into contacts.

The list is `crm/events.csv`, one row for each edition of an event. A new year is a new row.

## 1. What is there

`python3 scripts/events.py` and `python3 scripts/events.py check`.

To find new ones, ask before you search: **which ones do our customers go to?** Three calls to good customers find more than a day on the internet. Then the associations of their trade, and who had a stand next to somebody we know.

- **The day comes from the page of whoever organises it**, with its link in `link` and today in `checked`. Pages that list fairs copy the day of last year. If it is not published, `starts` stays empty and `decide_by` says when we look again.
- Look in `python3 scripts/sources.py results` for what the last editions gave.

## 2. Do we go?

Half a page. Then **a person decides**, and the row says `going` or `skipped`, with why in `notes`. The one we skip is asked about again next year.

| | |
|---|---|
| Who goes there | Our customers, or people who sell to the same ones as us? Names of three who will be there |
| What for | One thing that will be true afterwards and can be counted. "To be seen" is not one |
| What it costs | Ticket or stand, trip, nights, and the days of whoever goes. By category, from the last one in `money/expenses.csv` |
| What we do not do | What falls on those days. The script says what each one already has |
| Compared with | The same days and the same money spent on visits |

If the last edition gave nothing, look at why before you say no. `events.py result` says how long we took to write to them. A fair where nobody was written to has not been tried.

## 3. Before going

Two weeks before, `notes/YYYY-MM-DD-event-<name>.md`, one page that fits on a phone:

1. **Who to look for.** Five at most, in order. For each one: who they are, what we last said to each other (`crm.py show`), what we want from this meeting, and the first sentence.
2. **Where they are.** Their stand, or at what time they will be free. If the organisers publish a plan, the order of the walk, by hall.
3. **Who we do not know and would like to.** Three, with the reason. `researcher`, one question for each.
4. **What to bring**, and what must work without a network.
5. **What to ask everybody.** One question, the same for all, so that in the evening there are ten answers to the same thing.
6. **The first evening after.** Who writes, from where, and until what hour. Put it in the calendar like another meeting: a row in `crm/follow-ups.csv`, due the day after the event.

A message to say "I will be there" is written with `outreach`, and a person sends it.

## 4. When it is over

- `field` for the cards, the screenshots and the voice notes.
- Each cost, with the skill `expense`, and the id of the event (`X0000`) in its notes.
- The companies, with the name of the event and the day in `source`. That is how the script counts them.
- The row goes to `done`.

A month later, and again after six:

`python3 scripts/events.py result X0000`

It says what it cost, how many we spoke with, how many were written to within two days, and what became of them. Write the verdict in `crm/sources.csv` (`python3 scripts/sources.py add`), with when to look again. If it gave good people and we wrote late, the verdict is about us and not about the fair. Say that.

Then the skill `save`.

## Never

- Buy a ticket, book a stand or register anybody. You leave it ready and a person pays.
- Take a day from memory or from last year.
- Count business cards. Count conversations that have a next step.
