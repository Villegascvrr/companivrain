import steps from "../../../scripts/data/gtm.json";
import { parseTable } from "../lib/tables/csvRows";
import { EXAMPLE } from "./example";
import { file } from "./facts";
import type { Repo, Row } from "./repo";

/** The way of a sale in one list, and one message of the example with the yes that it needs. */
export function Sale({ repo }: { repo: Repo }) {
  const m = EXAMPLE.message, seller = repo.config.people[0].name.split(" ")[0];
  const row = (parseTable(repo.files[`${m.folder}/queue.csv`] ?? "").data as Row[]).find((r) => r.queue_id === m.row);
  const [, head = "", ...body] = (repo.files[`${m.folder}/messages/${m.text}.md`] ?? "").split("---\n");
  if (!row || !body.length) return null;
  const fill = (t: string) => t.replace(/\{(\w+)\}/g, (_, k: string) => row[k] ?? "");
  const subject = fill(head.match(/^subject: "?(.*?)"?$/m)?.[1] ?? "");
  const text = fill(body.join("---\n").trim()).split("\n\n");
  return (
    <section className="s-band">
      <div className="s-in">
        <div className="s-top">
          <h2>From a list <em>to a renewal</em></h2>
          <p className="s-lead">Agents look, prepare, check and write down. People talk to customers, say yes to each message and decide.</p>
        </div>
        <div className="sale">
          <div>
          <ol className="sale-way">
            {steps.steps.map((s) => <li key={s.id}><b>{s.name}</b><span>{s.by}</span></li>)}
          </ol>
        <ul className="sale-links">
          <li><a href="#/market">Who to sell to</a></li>
          <li><a href="#/work/person">One contact, from the PDF to the answer</a></li>
          <li><a href="#/work/writing">The rules for writing</a></li>
          <li><a href="#/work/calls">Calls, also in another language</a></li>
          <li><a href="#/work">The thirteen steps, one by one</a></li>
          <li><a href={file("playbooks/learned-from.md")}>What we learned about selling</a></li>
        </ul>
          </div>
          <figure className="sale-one">
            <figcaption>The first word, to {row.company}</figcaption>
            <dl>
              <div><dt>Why them</dt><dd>{m.kind[1]}. <del>{m.wrong}</del> <ins>{m.right}</ins> {m.after}</dd></div>
              <div><dt>Where it says so</dt><dd>{m.source}</dd></div>
              <div><dt>Second look</dt><dd>{m.note}</dd></div>
            </dl>
            <div className="sale-mail">
              <p className="sale-to">To {row.name}<br />{subject}</p>
              {text.slice(0, -1).map((p) => <p key={p}>{p.split(m.marked).map((x, i) => (i ? [<mark key={i}>{m.marked}</mark>, x] : x))}</p>)}
              <p className="sale-sign">{text.at(-1)}</p>
            </div>
            <p className="sale-yes"><b>Approved by {seller}</b><span>It is a yes to this text, for this person. If one letter changes, it needs another.</span></p>
          </figure>
        </div>
      </div>
    </section>
  );
}
