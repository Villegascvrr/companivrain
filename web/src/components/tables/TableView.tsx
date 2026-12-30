import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight, Pencil, Plus, SlidersHorizontal } from "lucide-react";
import { columnName, inWords, optionsOf } from "../../lib/tables/columns";
import { useCrm } from "../../lib/crm/crm";
import { parseCsv, type Row } from "../../lib/tables/csv";
import { noAccents } from "../../lib/docs/docs";
import { isHidden } from "../../lib/brain/fields";
import { companyName, once, personById } from "../../lib/tables/lookup";
import { tableAt } from "../../lib/tables/tables";
import { setParams } from "../../lib/screen/urlState";
import { joinValues, splitValues } from "../../lib/text/values";
import { useNarrow } from "../../lib/screen/useNarrow";
import { companyHref, fileHref, useRoute } from "../../store";
import { BatchBar, type BatchField } from "./BatchBar";
import { Peek } from "../frame/Peek";
import { RowForm } from "./RowForm";
import { isBusy, PANELS_OPEN } from "../frame/Shortcuts";
import { Ico } from "../base/ui";
import { canWrite, CellEdit, PickMany, useCellSave } from "./TableControls";
import { SaveView } from "./Views";

// A table of the brain as a database: search, filter, sort, look at a row, edit it, and act on several at once. Companies,
// People and Contacts are this with their own spec, and any .csv opened as a document is this without one.

// A column worked out from the rest of the CRM, which is not in the file. Its key starts with "_" and it is never written.
// If what `get` returns starts with a number ("3 Good"), the number sorts and is not shown.
export type Derived = { key: string; label: string; get: (r: Row) => string; render?: (r: Row) => React.ReactNode; filter?: boolean };
export type TableSpec = {
  noun: [string, string]; // one, many
  called?: string; // the name of the table, when it is not the one of its rows
  cols: string[]; // what the table shows, of the file or derived
  derived?: Derived[];
  filters?: string[]; // columns of the file with a menu to filter
  include?: (r: Row) => boolean;
  rank?: (r: Row) => number; // the order until somebody chooses another
  href?: (r: Row) => string | null;
  peek?: (r: Row) => { company: string; person?: string } | null; // what a click opens on the right
  render?: Record<string, (r: Row) => React.ReactNode>;
  least?: string[]; // columns that go away first when the screen is narrow
  addLabel?: string; // the button of a new row. Without it there is none
  batch?: { fields: BatchField[]; companyOf: (r: Row) => string; emailsOf: (r: Row) => string[] };
  // Something to say before a new row is saved. Saving again goes ahead.
  warn?: (r: Row, all: Row[]) => string | null;
  // In a table that the company made, a click writes in the cell, and the last line is for a new row.
  writes?: boolean;
  add?: (name: string, preset: Row) => Promise<boolean>;
  // Another way to see the rows that are left after the search and the filters, instead of the lines: a board, a calendar.
  body?: (rows: Row[], cols: string[], open: (r: Row) => void) => React.ReactNode;
  openForm?: (row: Row) => void;
};

type Sort = { col: string; dir: 1 | -1 } | null;
// `hide` are the usual columns that are not shown, and `more` the others that are.
type Look = { q: string; filters: Record<string, string[]>; sort: Sort; hide: string[]; more: string[]; group: string };
const PLAIN: Look = { q: "", filters: {}, sort: null, hide: [], more: [], group: "" };
const EMPTY = "(empty)";
const compare = new Intl.Collator("en", { numeric: true }).compare;
const unranked = (v: string) => v.replace(/^\d+ (- )?/, "");
const param = (col: string) => col.replace(/^_/, "");

// The search, the filters and the order. In a screen they live in the address, so a saved view is a link.
const useLook = (inUrl: boolean, filterCols: string[]): [Look, (change: Partial<Look>) => void] => {
  const { params } = useRoute();
  const [own, setOwn] = useState<Look>(PLAIN);
  const sort = params.get("sort");
  const fromUrl: Look = {
    q: params.get("q") ?? "",
    filters: Object.fromEntries(filterCols.flatMap((c) => (params.get(param(c)) ? [[c, splitValues(params.get(param(c)))]] : []))),
    sort: sort ? { col: sort.replace(/^-/, ""), dir: sort.startsWith("-") ? -1 : 1 } : null,
    hide: splitValues(params.get("hide")),
    more: splitValues(params.get("cols")),
    group: params.get("group") ?? "",
  };
  if (!inUrl) return [own, (change) => setOwn((x) => ({ ...x, ...change }))];
  return [fromUrl, (change) => {
    const next = { ...fromUrl, ...change };
    setParams({ q: next.q || null, sort: next.sort ? `${next.sort.dir < 0 ? "-" : ""}${next.sort.col}` : null, ...Object.fromEntries(filterCols.map((c) => [param(c), joinValues(next.filters[c] ?? []) || null])), hide: joinValues(next.hide) || null, cols: joinValues(next.more) || null, group: next.group || null });
  }];
};

const Cell: React.FC<{ v: string }> = ({ v }) => {
  const inferred = /\(inferred\)/i.test(v);
  const title = inferred ? "Worked out, with no source that confirms it" : v;
  // A long text is cut to two lines. The whole of it is in the tooltip and in the row.
  return v.length > 70 || inferred ? <span className={[v.length > 70 && "cell-long", inferred && "inferred"].filter(Boolean).join(" ")} title={title}>{v}</span> : <>{v}</>;
};

// The last line of a table: a name and Enter, and it is ready for the next one.
export const NewRow: React.FC<{ noun: string; add: (name: string) => Promise<boolean> }> = ({ noun, add }) => {
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!v.trim() || busy) return;
    setBusy(true);
    if (await add(v.trim())) setV("");
    setBusy(false);
  };
  return <input value={v} placeholder={`+ New ${noun}`} aria-label={`Name of a new ${noun}, and Enter`} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void send(); } }} />;
};

export const TableView: React.FC<{ path: string; text: string; spec?: TableSpec; inUrl?: boolean; lead?: React.ReactNode }> = ({ path, text, spec, inUrl = false, lead }) => {
  const { params } = useRoute();
  const crm = useCrm();
  const narrow = useNarrow();
  const table = tableAt(path);
  const parsed = useMemo(() => parseCsv(text), [text]);
  const { fields } = parsed;
  const id = fields[0];
  const data = useMemo(() => (spec?.include ? parsed.data.filter(spec.include) : parsed.data), [parsed, spec]);
  const derived = useMemo(() => new Map((spec?.derived ?? []).map((d) => [d.key, d])), [spec]);
  const usual = (spec?.cols ?? fields.slice(0, 8)).filter((c) => fields.includes(c) || derived.has(c));
  const filterCols = [...(spec?.filters ?? []).filter((c) => fields.includes(c)), ...[...derived.values()].filter((d) => d.filter).map((d) => d.key)];
  const labelOf = (c: string) => derived.get(c)?.label ?? columnName(c, table);
  const raw = (r: Row, c: string) => (derived.has(c) ? derived.get(c)!.get(r) : r[c] ?? "");
  const words = (r: Row, c: string) => {
    if (derived.has(c)) return unranked(raw(r, c));
    if (c === "company_id" && c !== id) return crm && r[c] ? companyName(crm, r[c]) : r[c] ?? "";
    if (c === "person_id" && c !== id) return (crm && personById(crm, r[c])?.name) || (r[c] ?? "");
    return inWords(table, c, r[c] ?? "");
  };
  const show = (r: Row, c: string): React.ReactNode => {
    const own = derived.get(c)?.render ?? spec?.render?.[c];
    if (own) return own(r);
    if (c === "name" && spec?.href?.(r)) return <a href={spec.href(r)!} onClick={(e) => e.stopPropagation()}>{r[c]}</a>;
    if (c === "company_id" && c !== id && r[c]) return <a href={companyHref(r[c])} onClick={(e) => e.stopPropagation()}>{words(r, c)}</a>;
    return <Cell v={words(r, c)} />;
  };

  const [look, setLook] = useLook(inUrl, filterCols);
  const others = fields.filter((c) => c !== id && !usual.includes(c) && !(table && isHidden(table, c)));
  const cols = [...usual.filter((c) => !look.hide.includes(c)), ...others.filter((c) => look.more.includes(c))];
  // What is typed goes on its own, so that the letters never wait for the table.
  const [q, setQ] = useState(look.q);
  const typed = useRef(look.q);
  useEffect(() => {
    if (look.q !== typed.current) setQ((typed.current = look.q));
  }, [look.q]);
  const deferred = useDeferredValue(q);
  const search = (v: string) => {
    setQ(v);
    typed.current = v.trim();
    setLook({ q: v.trim() });
  };
  const { filters, sort } = look;
  const active = Object.values(filters).filter((v) => v.length).length;
  // What the rows can be put together by: whatever has few values.
  const groupCols = useMemo(() => [...new Set([...filterCols, ...usual.filter((c) => table && !derived.has(c) && !!optionsOf(table, c))])], [filterCols.join(), usual.join(), table]); // eslint-disable-line react-hooks/exhaustive-deps
  const group = groupCols.includes(look.group) && !spec?.body ? look.group : "";
  const [shut, setShut] = useState<Set<string>>(new Set());
  const groupOf = (r: Row) => raw(r, group).trim() || EMPTY;
  const filterKey = JSON.stringify([filters, sort, group, [...shut]]);

  const options = useMemo(() => Object.fromEntries(filterCols.map((c) => {
    const n = new Map<string, number>();
    for (const r of data) n.set(raw(r, c).trim() || EMPTY, (n.get(raw(r, c).trim() || EMPTY) ?? 0) + 1);
    // The ones of the file by how many there are, and the derived ones in their own order.
    return [c, [...n].sort((a, b) => (derived.has(c) ? compare(a[0], b[0]) : b[1] - a[1] || compare(a[0], b[0]))).slice(0, 40)];
  })), [data, filterCols.join(), derived]); // eslint-disable-line react-hooks/exhaustive-deps

  const [rows, groups] = useMemo((): [Row[], { v: string; n: number }[]] => {
    let r = data.filter((x) => Object.entries(filters).every(([c, v]) => !v.length || v.includes(raw(x, c).trim() || EMPTY)));
    if (sort) r = r.map((x) => ({ x, v: raw(x, sort.col) })).sort((a, b) => compare(a.v, b.v) * sort.dir).map(({ x }) => x);
    else if (spec?.rank) r = r.map((x, i) => ({ x, i, k: spec.rank!(x) })).sort((a, b) => b.k - a.k || a.i - b.i).map(({ x }) => x);
    const needle = noAccents(deferred.trim());
    const together = (all: Row[]): [Row[], { v: string; n: number }[]] => {
      if (!group) return [all, []];
      const by = new Map<string, Row[]>();
      for (const x of all) by.set(groupOf(x), [...(by.get(groupOf(x)) ?? []), x]);
      // In the order of its list, and what says nothing at the end.
      const order = (table && !derived.has(group) ? optionsOf(table, group) : null)?.map((o) => o.v) ?? [];
      const place = (v: string) => (v === EMPTY ? 1e6 : order.includes(v) ? order.indexOf(v) : 1e5);
      const sorted = [...by].sort((a, b) => place(a[0]) - place(b[0]) || compare(a[0], b[0]));
      return [sorted.flatMap(([v, xs]) => (shut.has(v) ? [] : xs)), sorted.map(([v, xs]) => ({ v, n: xs.length }))];
    };
    if (!needle) return together(r);
    const texts = once(parsed.data, "texts", () => new Map(parsed.data.map((x) => [x, noAccents(Object.values(x).join("\u0001"))])));
    const named = (x: Row) => ["company_id", "person_id"].some((c) => c !== id && !!x[c] && noAccents(words(x, c)).includes(needle));
    return together(r.filter((x) => texts.get(x)!.includes(needle) || named(x)));
  }, [data, filterKey, deferred, spec, crm]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rows are painted in batches: a hundred at first and more on the way down.
  const step = narrow ? 40 : 100;
  const [painted, setPainted] = useState(step);
  useEffect(() => setPainted(step), [rows, step]);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!end.current || painted >= rows.length) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setPainted((n) => n + step * 2), { rootMargin: "600px" });
    io.observe(end.current);
    return () => io.disconnect();
  }, [painted, rows, step]);
  const reveal = (i: number) => {
    if (i < 0 || !rows[i]) return;
    if (i >= painted) setPainted(i + step);
    requestAnimationFrame(() => document.querySelector(`[data-k="${CSS.escape(rows[i][id])}"]`)?.scrollIntoView({ block: "nearest" }));
  };

  // ---------- Looking at a row ----------
  const [opened, setOpened] = useState<string | null>(null);
  const [form, setForm] = useState<{ row?: Row } | null>(null);
  const peekId = inUrl && spec?.peek ? params.get("peek") : null;
  const peekAt = peekId ? rows.findIndex((r) => r[id] === peekId) : -1;
  const peekRow = peekId ? rows[peekAt] ?? parsed.data.find((r) => r[id] === peekId) : undefined;
  const peek = peekRow ? spec?.peek?.(peekRow) : null;
  const openPeek = (r: Row) => setParams({ peek: r[id] });
  // ---------- Writing in a cell ----------
  const [cell, setCell] = useState<{ id: string; col: string } | null>(null);
  const saveCell = useCellSave(table, parsed.data);
  const writable = cols.filter((c) => canWrite(table, c));
  const goOn = (r: Row, c: string, next: 0 | 1 | -1) => {
    const at = writable.indexOf(c) + next;
    const i = rows.indexOf(r) + (at < 0 ? -1 : at >= writable.length ? 1 : 0);
    const to = writable[(at + writable.length) % writable.length];
    setCell(next && rows[i] ? { id: rows[i][id], col: to } : null);
    if (!next) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-k="${CSS.escape(r[id])}"] .cell-pen`)?.focus({ preventScroll: true }));
  };
  const click = (r: Row) => spec?.openForm ? spec.openForm(r) : (inUrl && spec?.peek?.(r) ? openPeek(r) : setOpened(opened === r[id] ? null : r[id]));
  useEffect(() => reveal(peekAt), [peekId, peekAt]); // eslint-disable-line react-hooks/exhaustive-deps
  // ?edit=C0007 opens the form of that row, once.
  const edit = params.get("edit");
  useEffect(() => {
    const r = edit && table ? parsed.data.find((x) => x[id] === edit) : undefined;
    if (!r) return;
    setForm({ row: r });
    setParams({ edit: null });
  }, [edit, parsed]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Selecting ----------
  const batch = table && inUrl && !narrow ? spec?.batch : undefined;
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const anchor = useRef<number | null>(null);
  const choose = (i: number, range: boolean) => {
    const next = new Set(chosen);
    if (range && anchor.current !== null) for (let k = Math.min(anchor.current, i); k <= Math.max(anchor.current, i); k++) next.add(rows[k][id]);
    else if (next.has(rows[i][id])) next.delete(rows[i][id]);
    else next.add(rows[i][id]);
    anchor.current = i;
    setChosen(next);
  };
  // Only what is on the screen: a row that the search has hidden is not changed by surprise.
  const chosenHere = chosen.size ? rows.filter((r) => chosen.has(r[id])) : [];
  const allChosen = rows.length > 0 && rows.every((r) => chosen.has(r[id]));
  // J and K move a mark, space or Enter open the quick look, X selects and Escape clears.
  const [focus, setFocus] = useState(-1);
  useEffect(() => setFocus(-1), [rows]);
  useEffect(() => {
    if (!inUrl || !(spec?.peek || spec?.writes) || spec.body || peekId || form || cell) return;
    const k = (e: KeyboardEvent) => {
      if (isBusy(e) || /^(BUTTON|A)$/.test((e.target as HTMLElement).tagName)) return;
      const key = e.key.toLowerCase();
      const to = key === "j" ? Math.min(rows.length - 1, focus + 1) : key === "k" ? Math.max(0, focus - 1) : null;
      if (to !== null) {
        setFocus(to);
        reveal(to);
      } else if ((key === " " || key === "enter") && rows[focus]) click(rows[focus]);
      else if (key === "e" && rows[focus] && writable.length) setCell({ id: rows[focus][id], col: writable[0] });
      else if (key === "x" && batch && rows[focus]) choose(focus, e.shiftKey);
      else if (key === "escape" && chosen.size && !document.querySelector(`${PANELS_OPEN}, .pop`)) setChosen(new Set());
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  // How much of each column is empty, at the foot: where data is missing.
  const empty = useMemo(() => (inUrl && !narrow ? Object.fromEntries(cols.filter((c) => fields.includes(c)).map((c) => [c, rows.filter((r) => !r[c]?.trim()).length])) : null), [rows, cols.join(), inUrl, narrow]); // eslint-disable-line react-hooks/exhaustive-deps
  // On a narrow screen the least useful columns go first. They are in the row, one click away.
  const colClass = (c: string) => (spec?.least?.includes(c) ? "td-least" : "");
  const optionText = (c: string, v: string) => (v === EMPTY ? "Nothing said" : derived.has(c) ? unranked(v) : c === "company_id" && crm ? companyName(crm, v) : c === "person_id" && crm ? personById(crm, v)?.name ?? v : inWords(table, c, v));
  const suggestion = [spec?.called ?? (spec ? spec.noun[1].replace(/^./, (x) => x.toUpperCase()) : ""), ...Object.entries(filters).filter(([, v]) => v.length).map(([c, v]) => v.map((x) => optionText(c, x)).join(" or ")), q.trim() && `"${q.trim()}"`].filter(Boolean).join(" · ");
  const [showFilters, setShowFilters] = useState(false);
  // A field that the company took off its screens stays in the file and is not shown.
  const gone = new Set(table ? fields.filter((c) => isHidden(table, c)) : []);

  const details = (r: Row) => (
    <>
      <div className="actions">
        {id === "company_id" && <a className="btn primary" href={companyHref(r.company_id)}>Open the company</a>}
        {table && <button onClick={() => setForm({ row: r })}>Edit the data</button>}
      </div>
      <dl>
        {fields.filter((c) => r[c] && !gone.has(c)).map((c) => (
          <React.Fragment key={c}><dt>{columnName(c, table)}</dt><dd>{/^[\w./-]+\.(md|csv|pdf|jpg|png)$/i.test(r[c]) && r[c].includes("/") ? <a href={fileHref(r[c])}>{r[c]}</a> : c === id ? r[c] : words(r, c)}</dd></React.Fragment>
        ))}
      </dl>
    </>
  );
  const more = painted < rows.length && (
    <div ref={end} className="muted pad">{painted} of {rows.length} shown. <button className="link small" onClick={() => setPainted(painted + step * 5)}>Show more</button></div>
  );
  const none = !rows.length && (
    <div className="muted pad">
      {data.length ? "Nothing with that search and those filters. " : "There are no rows yet."}
      {data.length > 0 && <button className="link" onClick={() => { setQ(""); typed.current = ""; setLook({ q: "", filters: {} }); }}>Clear the filters</button>}
    </div>
  );
  // The titles of the groups that go between one row and the next, also of the ones that are folded.
  const titles = (before: Row | undefined, after: Row | undefined) => {
    if (!group) return [];
    const [a, b] = [before ? groups.findIndex((g) => g.v === groupOf(before)) : -1, after ? groups.findIndex((g) => g.v === groupOf(after)) : groups.length - 1];
    return groups.slice(a + 1, b + 1);
  };
  const title = (g: { v: string; n: number }) => (
    <button type="button" aria-expanded={!shut.has(g.v)} onClick={() => { const next = new Set(shut); if (!next.delete(g.v)) next.add(g.v); setShut(next); }}><Ico i={ChevronRight} size={14} /> {optionText(group, g.v)} <span className="count">{g.n}</span></button>
  );
  const mark = (r: Row) => (peekId === r[id] ? "peek-on" : "");
  // One filter for each column that has few values. Without a choice it only says its name.
  const picks = filterCols.length > 0 && (
    <>
      {filterCols.map((c) => {
        const on = filters[c] ?? [];
        const said = on.length === 0 ? "" : on.length <= 2 ? `: ${on.map((v) => optionText(c, v)).join(", ")}` : `: ${on.length} of them`;
        const list = options[c].map(([v, n]) => ({ v, t: optionText(c, v).slice(0, 60), n }));
        return <PickMany key={c} label={`Filter by ${labelOf(c).toLowerCase()}`} text={`${labelOf(c)}${said}`} on={!!on.length} options={[...list, ...on.filter((v) => !list.some((o) => o.v === v)).map((v) => ({ v, t: optionText(c, v), n: 0 }))]} value={on} onChange={(v) => setLook({ filters: { ...filters, [c]: v } })} foot={on.length > 0 && <button type="button" className="link small" onClick={() => setLook({ filters: { ...filters, [c]: [] } })}>All of them</button>} />;
      })}
      {active > 0 && <button className="link small" onClick={() => setLook({ filters: {} })}>Clear</button>}
    </>
  );
  const changed = look.hide.length + look.more.length > 0;
  const first = ["name", spec?.writes ? fields[1] : ""]; // they are always there
  const looks = inUrl && !!spec && (
    <>
      <PickMany label="Which columns" text={changed ? "Columns, changed" : "Columns"} on={changed} options={[...usual, ...others].filter((c) => !first.includes(c)).map((c) => ({ v: c, t: labelOf(c) }))} value={cols}
        onChange={(v) => setLook({ hide: usual.filter((c) => !v.includes(c) && !first.includes(c)), more: others.filter((c) => v.includes(c)) })}
        foot={changed && <button type="button" className="link small" onClick={() => setLook({ hide: [], more: [] })}>The usual ones</button>} />
      {!spec.body && groupCols.length > 0 && (
        <select className={`tool-select ${group ? "on" : ""}`} value={group} aria-label="Put together by" onChange={(e) => { setShut(new Set()); setLook({ group: e.target.value }); }}>
          <option value="">Group by</option>
          {groupCols.map((c) => <option key={c} value={c}>By {labelOf(c).toLowerCase()}</option>)}
        </select>
      )}
      <SaveView suggestion={suggestion} />
    </>
  );
  const tools = !!picks || !!looks;

  return (
    <div className="csv">
      <div className="csv-bar">
        {lead}
        <input value={q} onChange={(e) => search(e.target.value)} placeholder="Search" aria-label="Search in this table" />
        {narrow && tools && <button className={`bar-filter ${active ? "on" : ""}`} aria-label={showFilters ? "Hide the filters" : "Filters and columns"} aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}><Ico i={SlidersHorizontal} />{active > 0 && <span className="num">{active}</span>}</button>}
        {!narrow && picks}
        {(rows.length !== data.length || !inUrl) && <span className="muted">{rows.length} of {data.length}</span>}
        {!narrow && looks && <span className="csv-looks">{looks}</span>}
        {table && spec?.addLabel && <button className="primary" onClick={() => setForm({})}><Ico i={Plus} /> {spec.addLabel}</button>}
      </div>
      {narrow && showFilters && <div className="filters">{picks}{looks}</div>}
      {form && table && <RowForm key={form.row?.[id] ?? "new"} table={table} row={form.row} noun={spec?.noun[0]} title={form.row ? undefined : spec?.addLabel} warn={spec?.warn} all={parsed.data} onClose={() => setForm(null)} />}
      {spec?.body ? <>{spec.body(rows, cols, (r) => setForm({ row: r }))}{!data.length ? null : none}</> : narrow ? (
        <div className="cards">
          {rows.slice(0, painted).map((r, i) => (
            <React.Fragment key={r[id] || i}>
            {titles(rows[i - 1], r).map((g) => <div key={g.v} className="card-group group-row">{title(g)}</div>)}
            <div data-k={r[id]} className={`card-row ${opened === r[id] ? "open" : ""} ${mark(r)}`} onClick={() => click(r)}>
              <div className="card-title">{r.name || r.summary || r.what || (spec?.writes && r[fields[1]]) || r[id]}</div>
              <div className="card-sub">{cols.filter((c) => !["name", "summary", "what", id, spec?.writes ? fields[1] : id].includes(c) && raw(r, c)).slice(0, 5).map((c) => <span key={c} className={`c${c} ${derived.get(c)?.render && c !== "_last" ? "own" : ""}`}><em>{labelOf(c)}</em> {derived.get(c)?.render || spec?.render?.[c] ? show(r, c) : words(r, c).slice(0, 80)}</span>)}</div>
              {opened === r[id] && <div className="card-detail" onClick={(e) => e.stopPropagation()}>{details(r)}</div>}
            </div>
            </React.Fragment>
          ))}
          {painted >= rows.length && titles(rows[rows.length - 1], undefined).map((g) => <div key={g.v} className="card-group group-row">{title(g)}</div>)}
          {none}
          {more}
        </div>
      ) : (
        <div className="table-wrap tall">
          <table className={`grid ${batch ? "with-sel" : ""} ${spec?.writes ? "writes" : ""}`}>
            <thead>
              <tr>
                {batch && <th className="td-sel"><input type="checkbox" aria-label="Select all the filtered rows" checked={allChosen} onChange={() => setChosen(allChosen ? new Set() : new Set(rows.map((r) => r[id])))} /></th>}
                {cols.map((c) => (
                  <th key={c} className={colClass(c)} aria-sort={sort?.col === c ? (sort.dir > 0 ? "ascending" : "descending") : undefined} onClick={() => setLook({ sort: sort?.col !== c ? { col: c, dir: 1 } : sort.dir > 0 ? { col: c, dir: -1 } : null })} title="Sort. The third click goes back to the usual order">
                    {labelOf(c)} {sort?.col === c && <Ico i={sort.dir > 0 ? ArrowUp : ArrowDown} size={12} />}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, painted).map((r, i) => (
                <React.Fragment key={r[id] || i}>
                  {titles(rows[i - 1], r).map((g) => <tr key={g.v} className="group-row"><td colSpan={cols.length + (batch ? 1 : 0)}>{title(g)}</td></tr>)}
                  <tr data-k={r[id]} className={[opened === r[id] && "open", mark(r), focus === i && "focus", chosen.has(r[id]) && "sel"].filter(Boolean).join(" ")} onClick={() => click(r)}>
                    {batch && (
                      <td className="td-sel" onClick={(e) => { e.stopPropagation(); choose(i, e.shiftKey); }}>
                        <input type="checkbox" aria-label={`Select ${r.name ?? r[id]}`} checked={chosen.has(r[id])} readOnly />
                      </td>
                    )}
                    {cols.map((c) => {
                      const can = writable.includes(c);
                      const start = () => setCell({ id: r[id], col: c });
                      return (
                        <td key={c} className={`${c === "name" ? "td-name" : ""} ${colClass(c)} ${can ? "can-write" : ""}`} onClick={can && spec?.writes ? (e) => { e.stopPropagation(); if (!(e.target as Element).closest("a, input, button")) start(); } : undefined}>
                          {cell?.id === r[id] && cell.col === c && table ? <CellEdit key={c} table={table} row={r} col={c} save={(v) => saveCell(r, c, v)} onClose={(next) => goOn(r, c, next)} /> : show(r, c)}
                          {can && inUrl && !(cell?.id === r[id] && cell.col === c) && (spec?.writes && c === fields[1]
                            ? <button type="button" className="cell-pen open" title="Open the row" aria-label={`Open ${r[c] || r[id]}`} onClick={(e) => { e.stopPropagation(); setForm({ row: r }); }}>Open</button>
                            : <button type="button" className="cell-pen" tabIndex={-1} title="Write here (E)" aria-label={`Change ${labelOf(c).toLowerCase()} of ${r.name ?? r[fields[1]] ?? r[id]}`} onClick={(e) => { e.stopPropagation(); start(); }}><Ico i={Pencil} size={13} /></button>)}
                        </td>
                      );
                    })}
                  </tr>
                  {opened === r[id] && <tr className="detail"><td colSpan={cols.length + (batch ? 1 : 0)}>{details(r)}</td></tr>}
                </React.Fragment>
              ))}
              {painted >= rows.length && titles(rows[rows.length - 1], undefined).map((g) => <tr key={g.v} className="group-row"><td colSpan={cols.length + (batch ? 1 : 0)}>{title(g)}</td></tr>)}
              {spec?.add && painted >= rows.length && <tr className="new-row"><td colSpan={cols.length}><NewRow noun={spec.noun[0]} add={(name) => spec.add!(name, Object.fromEntries(Object.entries(filters).filter(([, v]) => v.length === 1 && v[0] !== EMPTY).map(([c, v]) => [c, v[0]])))} /></td></tr>}
            </tbody>
            {empty && rows.length > 0 && (
              <tfoot>
                <tr className="empties">
                  {batch && <td />}
                  {cols.map((c) => <td key={c} className={colClass(c)} title={empty[c] === undefined ? undefined : `${empty[c]} of ${rows.length} rows have no ${labelOf(c).toLowerCase()}`}>{empty[c] === undefined ? "" : empty[c] === 0 ? "complete" : `${Math.round((100 * empty[c]) / rows.length)}% empty`}</td>)}
                </tr>
              </tfoot>
            )}
          </table>
          {none}
          {more}
        </div>
      )}
      {batch && table && spec && chosenHere.length > 0 && <BatchBar table={table} rows={chosenHere} noun={spec.noun} {...batch} onClear={() => setChosen(new Set())} />}
      {peek && (
        <Peek
          key={peek.company}
          id={peek.company}
          person={peek.person}
          pos={peekAt}
          total={rows.length}
          label={suggestion}
          onPrevious={peekAt > 0 ? () => openPeek(rows[peekAt - 1]) : null}
          onNext={peekAt >= 0 && peekAt < rows.length - 1 ? () => openPeek(rows[peekAt + 1]) : null}
          onClose={() => setParams({ peek: null })}
          onEdit={table && peekRow ? () => { setParams({ peek: null }); setForm({ row: peekRow }); } : undefined}
          editLabel={peek.person ? "Edit the person" : undefined}
        />
      )}
    </div>
  );
};
