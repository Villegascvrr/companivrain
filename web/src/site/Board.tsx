import { useEffect, useRef, useState } from "react";
import { parseTable } from "../lib/tables/csvRows";
import { EXAMPLE } from "./example";
import type { Repo, Row } from "./repo";
import { calm, useSeen } from "./seen";

const { call: CALL } = EXAMPLE;
const day = (d: string) => new Date(d + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** The pipeline of the example, and the deal of that call changing in it. */
export function Board({ repo }: { repo: Repo }) {
  const [ref, seen] = useSeen<HTMLDivElement>(0.5);
  const [part, setPart] = useState(calm() ? 1 : 0);
  const mine = useRef<HTMLElement>(null);
  const deals = parseTable(repo.files["crm/deals.csv"]).data as Row[], { stages } = repo.config.pipelines[0];
  const money = (n: number) => n.toLocaleString("en-GB", { style: "currency", currency: repo.config.currency, maximumFractionDigits: 0 });
  useEffect(() => {
    if (!seen || part >= 1) return;
    // on a phone the board is wider than the screen, and the card that changes has to be in it
    const box = ref.current!, card = mine.current!;
    if (box.scrollWidth > box.clientWidth) box.scrollTo({ left: card.offsetLeft - 24, behavior: "smooth" });
    let raf = 0;
    const wait = setTimeout(() => {
      const from = performance.now(), run = () => {
        const t = Math.min(1, (performance.now() - from) / 900);
        setPart(t);
        if (t < 1) raf = requestAnimationFrame(run);
      };
      run();
    }, 1300);
    return () => (clearTimeout(wait), cancelAnimationFrame(raf));
  }, [seen]); // eslint-disable-line react-hooks/exhaustive-deps
  const worth = (d: Row) => (d.deal_id === CALL.deal ? Math.round(+d.value_eur + (CALL.value - +d.value_eur) * part) : +d.value_eur);
  return (
    <section className="s-band board-band">
      <div className="s-in">
        <div className="s-top">
          <h2>And the pipeline <em>has already moved</em></h2>
          <p className="s-lead">Nobody opened the CRM. The deal is worth more, and its next step and its date are new. <a href="#/app/pipeline">Open this pipeline</a></p>
        </div>
        <div className="board" ref={ref} tabIndex={0} role="group" aria-label="The pipeline of the example">
          {stages.filter((s) => s.id !== "lost").map((s) => {
            const here = deals.filter((d) => d.stage === s.id && d.pipeline === repo.config.pipelines[0].id);
            return (
              <div key={s.id} className="board-col">
                <h3>{s.name}<span>{money(here.reduce((n, d) => n + worth(d), 0))}</span></h3>
                {here.map((d) => {
                  const changes = d.deal_id === CALL.deal, now = changes && part > 0;
                  return (
                    <article key={d.deal_id} ref={changes ? mine : undefined} data-now={now || undefined}>
                      <b>{repo.companies.find((c) => c.company_id === d.company_id)?.name}</b>
                      <strong>{money(worth(d))}</strong>
                      <p>{now ? CALL.next : d.next_step || "Customer"}</p>
                      {d.next_date && <span>{d.their_move === "us" ? "We move" : "They move"}, {day(now ? CALL.date : d.next_date)}</span>}
                    </article>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
