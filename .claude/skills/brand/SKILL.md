---
name: brand
description: Keeps everything that carries the company's name looking and reading the same. A correction to one document (slides, a report, a quote, a spreadsheet, a leaflet) reaches the rules, the templates and the other documents in use. Use it before making any document for outside, and when somebody corrects how one looks or reads, such as "smaller", "remove that", "I do not like this" or "always like this".
---

# One correction, every document

Somebody asks for a smaller logo in a quote. The quote gets fixed, the template does not, and next month they ask again. This skill makes them say it once.

Rules about messages belong to `correct`. This one is about documents.

## What there is

| What | Where |
|---|---|
| The rules as they are today, each with its reason | `playbooks/brand.md` |
| The templates | `playbooks/templates/` |
| The documents in use, with the date they were last checked against the rules | a table at the end of `playbooks/brand.md` |
| The corrections, with the person's words | a table in the same file, newest first |

If `playbooks/brand.md` does not exist, create it from the documents the company already uses. Look at three or four, write what they have in common, and list what differs as questions. Do not design a brand nobody asked for.

A rule can be followed or it is of no use. "Clean and modern" is not a rule. "One table for each page, numbers on the right, no grey text under 10 points" is.

## Before making a document

1. Read the part of `playbooks/brand.md` that applies, and the last few corrections. The newest ones are the ones people remember.
2. **Start from a template**, copied with a new name. If there is none, start from the last document that a person approved and say which one. Never from an empty page.
3. Prices, claims and numbers come from `playbooks/pricing.md`, `decisions.md` and the CRM. A document from last month can hold a price that is no longer true.
4. Before you deliver it, **look at it as it will be seen**: every page as an image, on a phone if they will read it on a phone. Check for text that runs out of its box, a table cut in two, a name that belongs to another customer.
5. If it will be used again, add it to the table of documents in use.

## When somebody corrects one

If a person is waiting for the document, step 1 goes first and the others after you deliver it.

1. **Fix it in the whole document**, and not only on the page they pointed at. Deliver it.
2. **Is it a rule, or only for this document?** It is a rule if it is about how it looks or reads, and it would be equally true in another one. A fact, a name or something this customer asked for is not. In doubt, treat it as a rule and say so in one line, so that they can stop it.
3. **Write the rule** in `playbooks/brand.md` as it is from today, in the place of the old one. Two rules that say different things are worse than none.
4. **Note the correction**: date, who, their exact words, which rule it changed. The words matter, because in three months somebody will ask why.
5. **Change the source.** The template, the style file or the script the document came from. If you skip this, the next document is born with the same fault.
6. **Look at the documents in use.** For each one, does it break the new rule?

   | The document | What to do |
   |---|---|
   | Will be sent or shown again | Fix it now, and update its date in the table |
   | Used now and then | Leave it in the list, marked "old rule" |
   | Already sent to somebody | Leave it. That copy is what they received |
   | In `archive/` | Leave it |

7. **Make one page with the new template** and look at it. A changed template can break something else.
8. If the rule can be measured in text (a banned phrase, a name written wrongly), give it to the skill `correct`, so that there is a check.

Then the skill `save`, and one line to the person: which rule changed, where it already applies, and which documents still carry the old one.

## If two corrections clash

The newest wins. Say which older one it replaces and who asked for it. If they are from two people, tell both before you change ten documents.

## Never

- Change the logo, the name or the meaning of a colour without a clear yes for that.
- Improve the design by your own taste while fixing something else. Propose it apart.
- Say that every document is up to date without having opened them.
- Put a customer's name or logo in a document for others without their permission.
