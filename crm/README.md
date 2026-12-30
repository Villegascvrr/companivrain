# The CRM

One file for each table, and one line for each thing. You can read them here, in the app or in a spreadsheet. To change them, say what happened to Claude Code, or use the app: both check what they write.

| | |
|---|---|
| `companies.csv` | Customers, and who could be one |
| `people.csv` | Who works in them, and how to reach each one |
| `deals.csv` | Each sale, with its stage, its next step and its day |
| `interactions.csv` | Every call, message, meeting and visit |
| `follow-ups.csv` | Everything with a date and an owner |
| `do-not-contact.csv` | Who must not be written to |
| `facts.csv` | Where each thing we know comes from, and how sure we are |
| `buyers.csv` | Who decides, who uses it and who is against, in each deal |
| `sources.csv` `events.csv` | Where we have looked for customers, and the fairs |
| `experiments.csv` `forecasts.csv` | What we are testing, and what we said would close |
| `proposals.csv` `comments.csv` | What an agent proposes, and what somebody corrects from the app |
| `views.csv` | The screens that somebody saved with their filters |
| `stage-history.csv` | Each change of stage. It is written by itself |

Almost every row has an id: `C0001` is a company, `P0001` a person, `D0001` a deal. An id is not used twice, and if two people take the same one at once, the save gives a new one to the second. Every column is explained in [the format of the tables](../docs/schema.md).
