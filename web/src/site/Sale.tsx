import steps from "../../../scripts/data/gtm.json";
import { parseTable } from "../lib/tables/csvRows";
import { EXAMPLE } from "./example";
import type { Repo, Row } from "./repo";
import { useSeen } from "./seen";

/** The way of a sale in one list, and one message of the example with the correction and the yes that it needs. */
export function Sale({ repo }: { repo: Repo }) {
  const [ref, seen] = useSeen<HTMLDivElement>(0.4);
  const m = EXAMPLE.message, seller = repo.config.people[0].name.split(" ")[0];
  const row = (parseTable(repo.files[`${m.folder}/queue.csv`] ?? "").data as Row[]).find((r) => r.queue_id === m.row);
  const [, , ...body] = (repo.files[`${m.folder}/messages/${m.text}.md`] ?? "").split("---\n");
  if (!row || !body.length) return null;
  const text = body.join("---\n").trim().replace(/\{(\w+)\}/g, (_, k: string) => row[k] ?? "").split("\n\n");
  return (
    <section className="s-band">
      <div className="s-in">
        <div className="s-top">
          <h2>From a list <em>to a renewal</em></h2>
          <p className="s-lead">Agents look, prepare, check and write down. People talk to customers, say yes to each message and decide.</p>
        </div>
        <div className="sale" ref={ref} data-on={seen || undefined}>
          <ol className="sale-way">
            {steps.steps.map((s) => <li key={s.id}><b>{s.name}</b><span>{s.by}</span></li>)}
          </ol>
          <figure className="sale-one">
            <figcaption>The first word, to {row.company}</figcaption>
            <dl>
              <div><dt>Why them</dt><dd>{m.kind[1]}. <del>{m.wrong}</del> <ins>{m.right}</ins> {m.after}</dd></div>
              <div><dt>Second look</dt><dd className="sale-second">{m.note}</dd></div>
            </dl>
            <div className="sale-mail">
              {text.slice(0, 3).map((p) => <p key={p}>{p.split(m.marked).map((x, i) => (i ? [<mark key={i}>{m.marked}</mark>, x] : x))}</p>)}
            </div>
            <p className="sale-yes"><b>Approved by {seller}</b><span>A yes to this text, for this person. If one letter changes, it needs another.</span></p>
          </figure>
        </div>
        <p className="s-more"><a href="#/work">The thirteen steps, one by one</a><a href="#/market">Who to sell to</a><a href="#/work/person">One contact, from the PDF to the answer</a></p>
      </div>
    </section>
  );
}
