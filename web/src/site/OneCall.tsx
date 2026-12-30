import { apart, dayOf as day } from "./changes";
import { EXAMPLE } from "./example";
import { cells, type Repo } from "./repo";
import { sessions, type Diff } from "./sessions";

// What one call leaves written. Every line comes from the first conversation of sessions.json, that really ran: here they are
// only cut to what changed.
const { files, warnings } = EXAMPLE.call;
const { steps } = sessions[0];
type Line = { what: string; was?: string; now: string; mark?: "new" | "done" | "gone" };

const row = (d: Diff, line: string) => Object.fromEntries(cells(line.slice(1)).map((x, i) => [d.header![i], x]));

function linesOf(d: Diff, repo: Repo): Line[] {
  const euro = (v: string) => Number(v).toLocaleString("en-GB", { style: "currency", currency: repo.config.currency, maximumFractionDigits: 0 });
  const who = (id: string) => repo.config.people.find((p) => p.id === id)?.name.split(" ")[0] ?? id;
  const was = d.lines.filter((l) => l[0] === "-"), now = d.lines.filter((l) => l[0] === "+");
  if (d.path === "crm/interactions.csv") return now.map((l) => ({ what: "Noted", now: row(d, l).summary, mark: "new" }));
  if (d.path === "crm/people.csv") return now.map((l) => { const p = row(d, l); return { what: "New", now: `${p.name}. ${p.role}. Has to agree, and we have not spoken to him`, mark: "new" }; });
  if (d.path === "crm/deals.csv") {
    const [a, b] = [row(d, was[0]), row(d, now[0])];
    return [
      { what: "What they want", was: a.name, now: b.name },
      { what: "First year", was: euro(a.value_eur), now: euro(b.value_eur) },
      { what: "Who decides", was: a.decision_maker.replace(" (inferred)", ", we supposed"), now: b.decision_maker },
    ];
  }
  if (d.path === "crm/follow-ups.csv")
    return now.map((l) => {
      const f = row(d, l);
      const old = was.map((x) => row(d, x)).find((x) => x.followup_id === f.followup_id);
      if (f.status === "open" && old?.status === "open") return { what: `${who(f.owner)}, ${day(f.due)}`, was: old.what, now: f.what };
      return f.status === "open" ? { what: `${who(f.owner)}, ${day(f.due)}`, now: f.what, mark: "new" } : { what: f.status === "done" ? "Done" : "No longer needed", now: f.what, mark: f.status === "done" ? "done" : "gone" };
    });
  // a page: the sentences that say something else, without the date of the page and the marks of its text
  const plain = (l: string) => l.slice(1).replace(/\*\*|^- /g, "").trim();
  const said = (list: string[]) => list.map(plain).filter((l) => !l.startsWith("updated:") && !l.startsWith("|")).map((l) => l.split(/(?<=\.) /)[0]);
  return said(now).map((l, i) => ({ what: d.path === "STATE.md" ? "Quotes out" : "What is missing", was: said(was)[i], now: l }));
}

const Change = ({ l }: { l: Line }) => {
  if (l.mark) return <p>{l.mark === "new" ? <ins>{l.now}</ins> : <s>{l.now}</s>}</p>;
  const [a, was, now, z] = apart(l.was!, l.now);
  return <p>{a && `${a} `}<del>{was}</del> <ins>{now}</ins> {z}</p>;
};

/** The six files that one call changed, and the two things that nobody would have remembered to say. */
export function OneCall({ repo }: { repo: Repo }) {
  const diffs = Object.entries(files).map(([path, name]) => {
    const all = steps.flatMap((s) => s.diffs ?? []).filter((d) => d.path === path); // the same file can change in two steps
    return { path, name, d: { ...all[0], lines: all.flatMap((d) => d.lines) } };
  });
  return (
    <>
      <section className="s-band s-white">
        <div className="s-in">
          <div className="s-top">
            <h2>One call. <em>Six files, up to date</em></h2>
            <p className="s-lead">This is what those sentences of Manolo left written, and nobody opened the CRM. The files are his. What is crossed out is what they said a minute before.</p>
          </div>
          <dl className="call-sheet">
            {diffs.map(({ path, name, d }) => (
              <div key={path}>
                <dt>{name}<code>{path.split("/").pop()}</code></dt>
                <dd>{linesOf(d, repo).map((l) => <div key={l.what + l.now} data-mark={l.mark}><span>{l.what}</span><Change l={l} /></div>)}</dd>
              </div>
            ))}
          </dl>
          <p className="s-more"><a href="#/watch/call">See the whole conversation, with every file it read</a></p>
        </div>
      </section>
      <section className="s-band s-deep warned">
        <div className="s-in">
          <h2>And two things before he writes the quote</h2>
          <div>
            {warnings.map((w) => (
              <article key={w.name}>
                <h3>{w.name}</h3>
                <p>{w.text}</p>
                <blockquote>{w.quote}<cite>{w.when}. <a href={`#/app/doc/${w.file}`}>Read it where it is written</a></cite></blockquote>
              </article>
            ))}
          </div>
          <p className="warned-end">Nobody had to tell Manolo. Tom had written both down, and that was enough.</p>
        </div>
      </section>
    </>
  );
}
