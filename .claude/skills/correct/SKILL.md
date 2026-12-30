---
name: correct
description: Changes how something is done here, everywhere at once, and makes it reach the others. Use it when somebody says in the middle of anything that from now on something is done in another way ("quotes last 15 days, not 30", "never call the hotels before eleven", "before you promise a date, ask Tom", "with this customer, always by phone"), says never or always, corrects you, repeats an earlier correction, says yes or no to a change that was waiting, or asks who decided something and why.
---

# Change how something is done

Somebody says it once, in a sentence. Tomorrow another person does that same thing in another session, and it has to come out right without anybody telling them. So the sentence goes to **every place where the old way is written**, and to `playbooks/ways.csv`, which brings it out when somebody is about to do that thing.

If they are waiting for a text, correct it and give it first. The rest of this goes afterwards.

## 1. Is it a way of doing things?

| It is | It is not |
|---|---|
| It will be as true next time, with another customer or another document | It changes a fact, a name or an amount. That goes to its row |
| "From now on", "always", "never", "before you do X", "we do it in another order now" | They changed their mind about this text only |
| The same correction for the second time, whatever the words | You think it would be better. The ways come from the people |

If you are not sure, take it as one and say so, so that they can stop it.

**Say back in one line what you understood and what it reaches,** before you change anything: "Quotes last 15 days from today, for everybody. I change the price page, the check and five more. The three that went out stay as they are." It is not a question. You go on, and they can stop you.

## 2. For whom

| They said | `--for` |
|---|---|
| Nothing about it | leave it out. It is for everybody |
| "We in sales", "those who install" | the team, as it is written in `brain.json` |
| "With this one, always by phone" | the id of the company or the person, `C0006` or `P0011`. No `--when`: `""` |
| "When you give *me* amounts..." | their own id |

When two ways do not fit, the narrower one wins: a customer, then a person, then a team, then everybody.

**A correction about how a message sounds** (a word, a length, a greeting) is a line in `playbooks/outreach.md` and a check in `playbooks/guard.json`, step 5. It needs no row, because whoever writes a message reads both. Who writes, when, by which channel, or what is promised, does need one.

## 3. Look before you write

```bash
python3 scripts/ways.py why "quote"                              # how it was, who said it and why
python3 scripts/ways.py places "21 days" --when "quote; offer"   # where the old way is written
```

Look also for what no search of words can find: a setting in `brain.json` (`python3 scripts/settings.py`), a number in a table, a sum that comes out of it, a skill that explains it with other words.

- **Somebody else said the opposite.** Do not choose, and do not write the newer one in silence. Give `--replaces` or, if it is only in a page, `--against <who>`. The script leaves it waiting for whoever has the last word in `context/how-we-work.md`, under "Who decides what". Tell the person that the old way holds until then, and what the other one said, with the date.
- **It is about a price, a condition or anything else in that table, and this person does not decide it.** The same. The script knows.
- **The person decides it.** Then their sentence is the yes, and you do not ask again.

## 4. Write it

```bash
python3 scripts/ways.py add --by manolo --rule "Every quote runs out after 15 days" \
  --words "From now on quotes last 15 days, not 21" --why "Two restaurants used the three weeks to play for time" \
  --when "quote; offer; devis" --page playbooks/pricing.md --old "21 days" --replaces W0005
python3 scripts/ways.py change W0010 --to "15 days"
```

- **`--rule`** says what to do, in one sentence that makes sense alone. As wide as what they said, and no wider.
- **`--words`** are theirs, as they came. **`--why`** is their reason. If they gave none, ask for it in your last line, and do not make one up.
- **`--when`** is what makes it come out: the plain words that somebody uses when they are about to do that, in the languages of this team, separated by `;`. "promise date" needs both words. Too wide and it comes out all day, too narrow and it never does. Try it: `python3 scripts/ways.py for "Yann wants a price for ten"`.
- **`--page`** is where it is explained: `playbooks/` for how we sell, write, price, install and fix, `context/how-we-work.md` for who does what and when. Write it there, over the old sentence and not below it, with its id at the end: `(W0010)`.
- **`--old`** is how the old way was written. "21 days" also finds "twenty-one days", "21 jours" and "three weeks".

`change` rewrites the pages, the skills, the prompts of the tasks, the drafts that nobody has sent, the follow-ups and the next steps. Read the list it prints. It leaves out what may be about something else: put it in with `--also`, and take out what should stay with `--not`. **What somebody outside wrote is never changed**, also with `--also`: a transcript, or a page whose header says that it came from outside. It is listed as FROM OUTSIDE. **It does not touch checks or settings**, step 5.

**What already went out stays as it was**, and so do the deals that were promised the old way. Say which ones they are.

A scheduled task goes on with its old text until its owner schedules it again. Say it.

If it cost something, add it to `context/lessons.md`: what happened, what it cost, and the rule **in bold, in one sentence**, which every session reads.

## 5. Can a program see it?

**For a message, one command does it**, with the words of the person and who said them. It takes effect at once in the app, in the drafts, in the campaigns and before an email goes out. Claude Code asks the person before it runs, because the rule is for everybody:

```bash
python3 scripts/guard.py learn "never say circle back" --by ana --words "circle back; touch base" --do "Say what you want to know." --bad "I will circle back on Monday." --good "I will ring you on Monday."
python3 scripts/guard.py learn "shorter, ninety words at most" --by ana --at-most 90 --channel email
python3 scripts/guard.py learn "we do say world class, it is our prize" --by ana --allow "world class"
python3 scripts/guard.py off em-dash "we like them" --by ana
```

- The first text is **what they said, word by word**, and not your version of it.
- `--of questions`, `requests` or `letters` goes with `--at-most`. `--when first` limits it to a moment, and `--channel` to a channel. `--pattern` is for what words cannot say.
- **It warns.** With `--stops` it does not let the message out, so keep that for what is always wrong.
- Always give `--bad`, the sentence that caused the correction, and `--good`, the corrected one. If the rule does not catch the first or catches the second, it is not learned, and it says so.
- **If it contradicts an older rule, the new one wins**, and the script says which one it replaced. Say it to the person too.
- It also says which drafts break the new rule, and if it catches messages that were fine. If it does, make it narrower. A check that is wrong too often teaches people to ignore it.

For anything else that a program can see, a script or the skill that does the job. Tone and judgement stay as text.

Then say where else it went: `python3 scripts/ways.py note W0010 playbooks/guard.json`.

## 6. Finish

1. `python3 scripts/ways.py check`. It has to say nothing about this one.
2. Skill `save`. It reaches the others when it is saved, and not before. If a skill, a task of `routines/routines.json` or a script changed too, that part waits until the person types the word and the number that `save.sh` shows. Say which places those are.
3. One or two lines: what is done from now on, how many places changed, what stays with the old way, who still has to say yes.

## When a change waits for this person

It comes out first when they open: "Tom Hallam wants this from now on: ... Yes or no?". Give them both sides in two lines, `python3 scripts/ways.py why W0009`, and wait for their word. Then run one of these. It leaves a word and a number, like `agree 4821`, that they type, and then you run it again. In the app it is one press.

```bash
python3 scripts/ways.py settle W0009 --by manolo --yes          # and when it holds, change, as in step 4
python3 scripts/ways.py settle W0009 --by manolo --no --why "Eight weeks were enough at three restaurants"
```

The other one hears the answer when they open.

## When something comes out while you work

`HOW THIS IS DONE HERE` is for what you are about to do. Do it that way. **What says NEW FOR THEM is said once, by name, in one line:** "Manolo changed this yesterday, quotes last 15 days now, so I used that". If the person wants to do it in another way this time, it is theirs to say, and you tell them who asked for it and why.

## Never

- Leave both ways written. Two rules are worse than none.
- Say yes in the place of whoever decides.
- Weaken a check so that a message passes. If the check is wrong, say so and propose the change.
- Apologise at length and change nothing.
