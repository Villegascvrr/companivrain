---
title: What we learned about selling, and what we changed
updated: 2027-03-15
source: what is written and said in public about selling, read in December 2026, and what we tried
status: live
---

# What we learned about selling, and what we changed

Many of these ideas are not ours. They come from people who write and speak about selling in public. The words on this page are ours, and so is what we changed.

What we did not adopt, and why, is at the end. It is the part that saves most time.

## What runs here

| The idea | Where it runs | What we changed |
|---|---|---|
| The way a company sells can be written down. Then an agent can work with it, and each customer corrects it | All of this repository | Each thing is a row or a page, and a person says yes |
| Behind each campaign there is a guess, and the answers may say that it is wrong. If it goes badly, the volume is the last thing to touch | `campaign.py start` refuses without the guess. `works.py stalls` finds where people stop | A day in the calendar does not count as a deal here |
| You only know that a sign is worth something if you know what happens without it. So the simple way comes first, and each new one has a day to prove itself | `plan.md` with the day to stop, `works.py`, `experiments.py` | We added when there are too few to compare. In a small company it is most of the time |
| Nearly everybody who fits you has no need this month. They may still like to see something about their own business | Skill `value`, and the way out in `deal.md` | We say no percentage of how many are buying, because we have not counted it |
| Nobody should have to complain to be answered, and a good result is the moment to ask for a name | `inbound.py`, `accounts.py ask` | It works from its own files, with no account of its own that writes to anybody |
| Whoever has shown a need goes before whoever only looks right | Skill `signals` | By hand on LinkedIn. We tried two public signs that seemed clever, and they did not tell apart who answers. So a sign is counted before it is believed |
| An idea is not ready until somebody has tried to break it | Agent `skeptic` | The one who tries does not know our conclusion |
| On the phone, do not offer them a way out in the first sentence, and leave the product for later | `calling.md` | We say first that it is a sales call, because in some countries the law asks for it |
| Nothing is given until everything they want is on the table. Then their half goes first and ours goes last | `negotiation.md`, and `deals.py check` finds what was given for nothing | Some tell you to blame a boss who lets you ask only once. If there is no such boss, we do not say it |
| Another visit costs hours, so it has to lead to something. And what the CRM has wrong is corrected while the team looks at it | `deal.md`, `team.md` | A script reads all the deals, so the half hour is for the weak ones |
| Some deals stop because they fear a mistake. Pushing makes the fear bigger. Fewer options and a clear piece of advice make it smaller | `deal.md`, when they go quiet | Nothing |
| A goal is divided until it says how many messages to send this week | `gtm.py goal`, `outreach.md` | It uses your own rates and shows the range next to each one. And a first message asks for an answer, never for a meeting |
| It is easier to speak of the trouble of the neighbours than of your own | `calling.md`, skill `rehearse` | Only if we have really heard it from the neighbours |
| A first call finds out who can be left in peace. The rival is often that everything stays the same. And nobody describes it better than a customer | `positioning.md`, `competitors.md`, "Their words" in `calling.md` | The words come out of the recorded calls, with the day and the minute |
| Whoever began the company sells until it can be taught. Somebody new listens, practises aloud and passes a test | `team.md`, skills `rehearse` and `discovery` | The test is that they explain a lost deal, and that a script finds nothing weak in theirs |
| What you call yourself is the last thing to decide. Before it comes what they use today, what only you add, and who notices the difference | `positioning.md`, in that order | Each answer has a cell for how you know it. "None yet" is allowed |
| Begin with one kind of customer, so near each other that one can ask another | `beachhead` in `plan.md`, and the script says how much of your work is really there | It is counted with your own deals |
| SPIN, BANT and MEDDIC, which are lists of what to find out about a deal | The table of questions in `deal.md` | We took the questions and not the forms. The skill asks for the two that are missing |
| Jobs to be done. Somebody buys to get something done, and a habit or a fear holds them back | "Why they bought" in `growth.md`, skill `win-loss` | Nothing |
| What somebody asks for has a reason behind it, and there may be a cheaper way to satisfy the reason. And a thing that you give has to be seen | `negotiation.md` | Nothing |
| Whoever writes to you first is looking today, and next week may have chosen | `inbound.py`, in Settings the days you promise | It counts your days and promises no minutes |
| With few cases, a percentage is only [a range](https://en.wikipedia.org/wiki/Binomial_proportion_confidence_interval) | Every rate that a script of this brain says | Nothing |

## Who we sell to and how we find them

| The idea | Where it runs | What we changed |
|---|---|---|
| Know how many companies there are before you buy a list, and look in more than one place, because none has them all | `market.py`, `prospecting.md` | The count carries its source, its day, and if it was counted or guessed. We pay only for the contact of the ones we will write to |
| The list as it came is never touched, and the good one is another. Some names are never written to | `facts.py import`, `crm/do-not-contact.csv`, `forget.py` | A person who asks to be forgotten leaves no name, only a mark that stops a list from adding them again |
| A list is made in order. Who fits, where they are, one row for each, who decides, how to reach them. Who goes first is the last question | Skills `market`, `collect` and `enrich` | `market.py count` compares two lists of yours and says how many nobody has seen |
| Your first list is the people who know you already | Skill `network`, `network.py` | Only the file that each person downloads of their own account. Nothing opens LinkedIn |
| A sign is only useful if somebody has to act on it, by a day. And an old no can change when its reason has gone | `market.py signals` and `next` | A sign that nobody has to answer is shown as such, and no date by itself brings a lost one back |
| A job offer tells you what they are short of | The signal `hiring`, `prospecting.md` | It is a clue and not a proof. It says who comes first, and never opens a gate |
| Your best customers tell you what the next ones look like | `market.py alike` and `learn` | It says in words what two companies share, and it names the customers that your profile would have refused |
| When two lists repeat most of their names, few are missing. It is [how animals are counted](https://en.wikipedia.org/wiki/Mark_and_recapture) | `market.py count` | It says when too few repeat |

## What we read and did not adopt, and why

| Some advise | Why we do not |
|---|---|
| Points from 0 to 10 for each company | We had tiers that came from who really answered. Points of our own would have hidden that. Here a gate is yes, no or not known |
| Many messages to somebody who does not answer | Two, with something new in the second. After that each message costs more of your name than it brings |
| An agent with its own LinkedIn that likes, comments and writes | LinkedIn does not allow programs that act for you, and the account that gets closed is yours |
| A forecast that is lowered a little, to be careful | It hides the error. Here the forecast is written as it is, and later it is counted how right it was |
| A higher price at the start, because they will ask for less | In a small market they tell each other what they pay. One price, and the discount has a reason |
| A crowd of people on their side in every large deal | It may be right between large companies. Here it warns from eight employees up, and that is only our choice |
| One number of words for every first message | Each language has its own length. We say "short", we warn when it is long, and we count which one gets answers |

## How to add to this page

An idea goes in when something here runs because of it, and in your own words. If you try one and it does not work, it goes to the last table. That one saves more time than the first.
