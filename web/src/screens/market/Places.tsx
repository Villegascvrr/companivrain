import React, { useState } from "react";
import { MapPin, Plus } from "lucide-react";
import { AskOne } from "../../components/first/Guide";
import { RowForm } from "../../components/tables/RowForm";
import { Skeleton } from "../../components/base/Skeleton";
import { Blank, Ico, Section } from "../../components/base/ui";
import type { Row } from "../../lib/tables/csv";
import { shortDate } from "../../lib/text/dates";
import type { Place, World } from "../../lib/gtm/market";
import { SOURCES } from "../../lib/tables/tables";
import { useParam } from "../../lib/screen/urlState";
import { useTable } from "../../lib/screen/useFile";
import { CompanyLink, TierTag } from "./parts";

// Where to look for each segment: what gave good companies, the dead ends, and companies like the best customers.

export const Places: React.FC<{ world: World }> = ({ world }) => {
  const sources = useTable(SOURCES.path);
  const [segment, setSegment] = useParam("for");
  const [form, setForm] = useState<{ row?: Row } | null>(null);
  if (!sources) return <Skeleton title={false} lines={8} />;
  const { good, dead, untried } = world.places(sources, segment);
  const like = world.alike();
  const head = <><select aria-label="Segment" value={segment} onChange={(e) => setSegment(e.target.value)}><option value="">Any segment</option>{world.market.segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select><button onClick={() => setForm({})}><Ico i={Plus} size={14} /> Place</button></>;
  const line = ({ row, mine, best, won }: Place) => (
    <tr key={row.source_id} onClick={() => setForm({ row })}>
      <td className="mk-wrap"><button className="link" onClick={() => setForm({ row })}><b>{row.name}</b></button><div className="small muted">{row.looked_for}</div></td>
      <td className="num">{row.kept || "?"} of {row.found || "?"}</td><td className="num">{mine.length}</td><td className="num">{best}</td><td className="num">{won}</td><td className="num">{row.minutes ? `${Math.round(Number(row.minutes) / 6) / 10} h` : "?"}</td>
      <td>{row.again_on ? `from ${shortDate(row.again_on)}` : row.verdict === "once" ? "gave what it had" : "yes"}</td>
    </tr>
  );
  return (
    <>
      <Section title="Places that gave somebody" n={good.length} extra={<span className="mk-acts">{head}</span>}>
        {!sources.length && <Blank i={MapPin} title="No place is written down yet" action={<AskOne page="market" n={1} />}>On the first day, and free: the companies you have written to in your mail, a map of your town, the members of an association, and the exhibitors of a fair. Write each place here, also when it gave nothing.</Blank>}
        {good.length > 0 && <div className="table-scroll"><table className="grid fun-table mk-learn">
          <thead><tr><th>Place</th><th className="num">Kept</th><th className="num">Here now</th><th className="num">Tier {world.levels[0]}</th><th className="num">Bought</th><th className="num">Time</th><th>Again</th></tr></thead>
          <tbody>{good.map(line)}</tbody>
        </table></div>}
        {sources.length > 0 && !good.length && <p className="muted small">No place has given one of these yet.</p>}
      </Section>
      {untried.length > 0 && <Section title="Not tried yet" n={untried.length}><ul className="mk-list">{untried.map(({ row }) => <li key={row.source_id}><button className="link" onClick={() => setForm({ row })}><b>{row.name}</b></button> <span className="small muted">{row.notes}</span></li>)}</ul></Section>}
      {dead.length > 0 && <Section title="Dead ends, so that nobody repeats them" n={dead.length}><ul className="mk-list">{dead.map(({ row }) => <li key={row.source_id}><b>{row.name}</b> <span className="tag grey">kept {row.kept || 0} of {row.found || 0}</span> <span className="small muted">{shortDate(row.date)}{row.minutes && `, ${row.minutes} minutes`}. {row.notes}</span></li>)}</ul></Section>}
      <Section title="Like your best customers" n={like.rows.length}>
        {!like.models.length ? <p className="muted small">Nobody has bought yet, so there is nobody to look like.</p> : <>
          <p className="muted small set-lead">The three that pay most: {like.models.map((m) => m.name).join(", ")}. These share two things or more with one of them. It is a reason to look, and not a proof.</p>
          <ul className="mk-list">{like.rows.slice(0, 12).map((x) => <li key={x.company.company_id}><CompanyLink c={x.company} /> <TierTag tier={world.tier(x.company)} world={world} /> <span className="small muted">like {x.model.name}: {x.both.join(", ")}</span></li>)}</ul>
        </>}
      </Section>
      {form && <RowForm table={SOURCES} row={form.row} all={sources} noun="place" onClose={() => setForm(null)} />}
    </>
  );
};
