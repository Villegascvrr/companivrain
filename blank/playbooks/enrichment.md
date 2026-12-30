---
title: What we find out about a company, and how sure we are
updated: {{today}}
source: first version, written on setup
status: live
---

# What we find out about a company, and how sure we are

## Only what changes something

Each fact in `playbooks/market.json` says what it is for and for which tier. If nobody can say what you would do differently, nobody looks for it.

## Which source wins

They told you, or you saw it. Then what they publish. Then what somebody else says. Then a provider that sells data. Last, a guess. **A weaker one never replaces a stronger one.** Two that are as good and do not agree stay side by side, and a person settles it.

## Emails

- The one that they publish.
- By pattern, only from addresses of that company that are known to be real, and marked as a guess. Nobody writes to it until a person says yes.
- We ask the DNS if a domain takes email. We never ask a mail server if an address exists.

## If somebody asks to be forgotten

The same day, with `python3 scripts/forget.py`. Only the bare address stays in the list of who not to write to, because without it the next list would bring them back.

## With no data yet

Fill three facts for ten companies by hand before you think of a tool. You will see which one is always missing, and that one is usually only answered by asking.

## What taught us something

| What happened | What it was | What we do now |
|---|---|---|
