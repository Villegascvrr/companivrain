---
name: market
description: Decides who a good customer is and how the market is divided, with evidence, and keeps it in a file that scores every company. It makes the first profile, changes it when reality says something else, counts how many companies there are, and creates, joins or splits segments. Use it when somebody asks "who do we sell to?", "who is our ideal customer?", "how big is this?", "how do we divide them?", "who is like our best customer?", wants to change what makes a customer good, or has a new company and no customers yet.
---

# Who we sell to

The answer lives in `playbooks/market.json`, and `python3 scripts/market.py` shows it with what it gives today: the conditions, how many companies are in each tier, and each segment with who has been touched, who answered and who pays. A person can change the same in the app, in Companies, Who we sell to.

**Start with `python3 scripts/market.py`.** If it says that there is no profile, go to 1. If there is one, go to 2.

## 1. The first profile

1. **Three real companies.** Ask for the best customer, for one they regret, and for one that said no. With no customers yet, three they would like to have, and why each one. Do not begin with "what is your ideal customer": people answer with adjectives.
2. For each one: what was happening to them before they bought, what they did about it until then, who said yes, who could have stopped it, and how long it took. Look for it in `crm.py show` and the meetings before you ask.
3. **From three to five conditions.** Each one with what it means, what proves it, **what does not prove it**, and the question that a person asks to find out. If nobody can ask it in a call, it is not a condition.

   | Kind | When |
   |---|---|
   | `must` | Without it they do not buy, or they leave |
   | `adds` | It puts one before another. It never makes up for a `must` |
   | `out` | It rules a company out whatever the rest says |

   A condition that is a figure reads a fact: `nights >= 10`. The others are answered `yes` or `no`.
4. **Defend it, and then attack it.** Say the case for this profile as well as you can. Then look for the customer that it would refuse and the lost one that it would accept. `python3 scripts/market.py learn` does it when there are companies whose story has an end.
5. Say how much it can be trusted. With under twenty customers on each side it is what we believe and not what we know, and the page says so. That is normal in the first two years.

Write each condition with `market.py criterion <id> name="..." kind=must read="..." ask="..." --by <who> --why "..."`. It says who would change tier, and nothing is written without `--write`. **The person says yes to the profile. You propose it.**

## 2. When to change it

- A customer pays us and the profile rules it out, or the other way round. `market.py learn` names them. One case is a question, and three are a change.
- The same condition is unknown for nearly everybody. Nobody can find it out, so it does not serve. Change the question, or take it out.
- Every company is in the first tier. Then it does not choose.

`market.py criterion <id> kind=adds --by <who> --why "..."` says which companies would move before anything is written. Show that list. With the yes, `--write`, and then `market.py fit --write` corrects the table. Each change is a version with its reason, so in a year somebody can see why.

## 3. Divide the market

A segment is worth having if **we would say or do something different** with it. If not, it is a filter.

- Five ways to divide: what they are, what they need, what is happening to them, how much they buy, how they buy. One of them is the main one, and there each company is in one segment.
- A segment is a rule that fills itself: `python3 scripts/market.py segment add "Inns" --in what --rule "size >= 4; size has inn|hotel|rooms" --say "..."`. There is also `rename`, `merge`, `split`, `remove`, and `tag` for one company by hand.
- `say` is what we tell them, in one sentence that would be false for the segment next to it.
- `market.py segments` shows who is in none and who is in two that contradict. Do not move them to make it tidy: ask what they are.

## 4. How many there are

From the bottom up: a list, and who counted it.

1. A register or an association that counts them: `python3 scripts/tools/providers.py count fr --activity 56.10A --place 29`. It counts a kind of company, and not who needs what we sell.
2. Two lists made by different people: `python3 scripts/market.py count a.csv b.csv`. From how many names repeat, it says how many there are, and it says when they are too few to tell.
3. Nothing? Leave it empty. The table shows a question mark, and that is better than a figure from a report.

Write it in the segment with `n`, `how`, `source`, `on`, and `sure`: `counted` or `estimate`. In the app, or in the file.

## 5. Finish

`python3 scripts/validate.py`, then the skill `save`. Say what changed, how many companies moved, and the one question that would teach the most: `python3 scripts/market.py next --n 1`.

## Never

- Give points out of a hundred. Four good answers do not open a gate that is closed.
- Count what nobody has asked as a no.
- Write a profile from what a market report says about companies in general.
- Change it so that a company somebody likes comes in. Write that the gate was jumped, and who decided it.
