# The app

Vite, React and TypeScript. It reads the files of the brain and writes them back as commits. There is no server.

```bash
npm install
npm run dev      # the example, while you change the code
npm test
npm run build    # a folder of static files, for any host
npm run preview  # opens what was built. For a brain of your own use this one: it can talk only to GitHub and the few places of SECURITY.md
```

- `src/lib` has no screens in it. Its folders go by subject:

  | | |
  |---|---|
  | `github` | Where the files come from, and saving on top of what others saved |
  | `tables` | Reading a CSV and changing one row without touching the rest |
  | `crm` `gtm` `money` | Deals and people, the way to market with its messages, and expenses |
  | `docs` `meetings` | Pages and their editor, recorded calls and meeting mode |
  | `brain` | `brain.json`, the settings, your own tables and the example |
  | `text` `screen` | Words, dates and addresses, and what a page keeps in the browser |

- `src/lib/github/source.ts` is where the files come from, the example in memory or a repository on GitHub. `saver.ts`, beside it, replays each change on top of what others saved.
- `src/lib/github/github.ts` is what talks to GitHub. It asks for many small files in one question, takes only the changed rows of a big table and checks everything with its SHA. A browser with "Remember it" ticked shows what it had at once, and does not say that it is up to date until GitHub has answered.
- A row or a list that comes from the tables is never changed in place. Make a copy. What is worked out from a table is kept next to it (`lib/tables/lookup.ts`), and a row that changes under it would leave old numbers on the screen.
- `src/screens` has one file for each page, and `src/components` what they share: `base` the pieces of any page, `frame` what is around them, `first` the first steps, and `tables`, `docs`, `crm` and `meetings` by subject.
- `src/graph` draws how everything joins up. The public page and the app use the same one.
- `src/site` is the public page. `scripts/start.py` removes it, and the app works without it.

**A brain of your own never goes inside the built page.** Only a `brain.json` with `"example": true` does. If not, publishing the app would publish your company. For a look on your own computer, `BRAIN_INSIDE=1 npm run build`.
