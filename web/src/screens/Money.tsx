import React, { useEffect, useMemo, useState } from "react";
import { Plus, Receipt, Wallet } from "lucide-react";
import { Bars, Columns, Legend, type Series, WithTable } from "../components/base/Charts";
import { ask } from "../components/base/Dialog";
import { Drawer, DrawerHead } from "../components/base/Drawer";
import { AskOne } from "../components/first/Guide";
import { Skeleton } from "../components/base/Skeleton";
import { KeptNotice, useKeptDraft } from "../components/base/useKeptDraft";
import { useRun } from "../components/base/useRun";
import { Blank, Ico, PageHead, RelDate } from "../components/base/ui";
import { config, memberName, team } from "../lib/brain/config";
import type { Row } from "../lib/tables/csv";
import { readable, shortDate, today } from "../lib/text/dates";
import { money } from "../lib/crm/deals";
import { noAccents } from "../lib/docs/docs";
import {
  amountOf, byMonth, categoriesOf, COMPANY, eurosOf, EVERY, fixedPerMonth, groupBy, type NewExpense, opExpense, opNewExpense, opNewSubscription, opSubscription, paidBy, perMonth,
  REFUNDS, renewals, SUBSCRIPTION_STATUS, sum, withoutReceipt, wrongWithExpense, wrongWithSubscription,
} from "../lib/money/money";
import { converted, rateNote, rateOf, rateSaid, withRate } from "../lib/money/rates";
import { isWaiting, receiptOf } from "../lib/money/receipts";
import { rateWarning, tidyRow } from "../lib/tables/rowRules";
import { EXPENSES, INBOX, oneLine, opBatch, opPutBack, opRemove, opRemoveNew, type RowChange, SUBSCRIPTIONS, undoChanges } from "../lib/tables/tables";
import { setParams, useParam } from "../lib/screen/urlState";
import { useTable } from "../lib/screen/useFile";
import { useRoute, useBrain } from "../store";
import { ReceiptFile, ReceiptForm, Receipts } from "./Receipts";
import "./rhythm.css";
import "./receipts.css";

// What the company spends, from money/expenses.csv and money/subscriptions.csv. The agent writes most rows from the
// receipts it is given. Here they are read, corrected and closed.

const COLOURS = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--n-600)"];
const REST = "var(--n-300)";
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const payer = (id: string) => (id === COMPANY ? "The company" : memberName(id));
const own = () => config().currency;
const exact = (n: number) => money(Number(n.toFixed(2)));
const whole = (n: number) => money(Math.round(n));
const monthName = (m: string) => readable(`${m}-01`, { month: "short", year: "numeric" });
const expenses = (n: number) => `${n} ${n === 1 ? "expense" : "expenses"}`;

// The row as the table keeps it, so what was saved can be found again to undo it.
const tidy = (row: Row, amounts: string[]): Row =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [k, amounts.includes(k) && !Number.isNaN(amountOf(v)) && v.trim() ? amountOf(v).toFixed(2) : oneLine(v)]));
const changed = (was: Row, now: Row): Row => Object.fromEntries(Object.entries(now).filter(([k, v]) => (was[k] ?? "") !== v));
const before = (was: Row, changes: Row): Row => Object.fromEntries(Object.keys(changes).map((k) => [k, was[k] ?? ""]));

// ---------- Forms ----------
const Field: React.FC<{ t: string; help?: string; children: React.ReactNode }> = ({ t, help, children }) => (
  <label className="field"><span>{t}</span>{children}{help && <span className="muted small">{help}</span>}</label>
);
const Pick: React.FC<{ v: string; set: (v: string) => void; options: readonly { id: string; t: string }[] }> = ({ v, set, options }) => (
  <select value={v} onChange={(e) => set(e.target.value)}>
    {(options.some((o) => o.id === v) ? options : [{ id: v, t: v || "Choose one" }, ...options]).map((o) => <option key={o.id} value={o.id}>{o.t}</option>)}
  </select>
);
const people = () => team().map((p) => ({ id: p.id, t: memberName(p.id) }));
const known = (id: string, values: string[]) => <datalist id={id}>{[...new Set(values.filter(Boolean))].map((v) => <option key={v} value={v} />)}</datalist>;

type FormProps = { row?: Row; all: Row[]; onClose: () => void };
const ExpenseForm: React.FC<FormProps & { receipt?: string }> = ({ row, all, receipt, onClose }) => {
  const { me } = useBrain();
  const run = useRun();
  const [f, setF, kept] = useKeptDraft<NewExpense>(`expense ${row?.expense_id ?? "new"}`, {
    date: row?.date ?? today(), what: row?.what ?? "", supplier: row?.supplier ?? "", category: row?.category ?? "", amount: row?.amount ?? "", currency: row?.currency ?? own(),
    amount_eur: row?.amount_eur ?? "", paid_by: row?.paid_by ?? me, refund: row?.refund ?? "pending", receipt: row?.receipt ?? "missing", notes: row?.notes ?? "",
  });
  const [wrong, setWrong] = useState<string | null>(null);
  const [warned, setWarned] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof NewExpense) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const same = f.currency === own();
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const useRate = async () => {
    const [amount, currency, date] = [f.amount, f.currency, f.date];
    setAsking(true);
    setSaid(null);
    try {
      if (!(Number(converted(amount, { rate: 1, day: "", who: "" })) > 0)) throw new Error("Write the amount first.");
      const rate = await rateOf(currency, own(), date);
      setF((x) => ({ ...x, amount_eur: converted(x.amount, rate) ?? x.amount_eur, notes: withRate(x.notes, rateNote(currency, own(), rate)) }));
      setSaid(rateSaid(currency, own(), rate, date));
    } catch (e) {
      setSaid((e as Error).message);
    }
    setAsking(false);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const read = tidyRow(EXPENSES, { ...f, amount_eur: same ? f.amount : f.amount_eur, refund: f.paid_by === COMPANY ? "" : f.refund }, row ?? {}, [...all, { currency: own() }, ...config().expense_categories.map((category) => ({ category }))]);
    const now = tidy(read.row, ["amount", "amount_eur"]) as NewExpense;
    const bad = Object.values(read.wrong)[0] ?? wrongWithExpense(now);
    const look = [...new Set(read.warn), same ? null : rateWarning(now.amount, now.currency, now.amount_eur, own())].filter(Boolean).join(" ");
    setWrong(bad ?? (look && look !== warned ? `${look} If it is right, save again.` : null));
    if (bad) return;
    if (look && look !== warned) return setWarned(look);
    setBusy(true);
    const changes = row ? changed(row, now) : {};
    const ok = !row
      ? await run(opNewExpense(now), "Expense noted", opRemoveNew(EXPENSES, now, "take back an expense"))
      : !Object.keys(changes).length || (await run(opExpense(row, changes), "Expense corrected", opExpense({ ...row, ...changes }, before(row, changes))));
    setBusy(false);
    if (!ok) return;
    kept.clear();
    onClose();
  };
  // For one noted twice. One that came with its receipt is corrected, because the receipt says which expense it is.
  const remove = async (e: Row) => {
    if (!(await ask(`Remove "${e.what}"? This is for an expense noted by mistake. It can be undone, and it stays in the history.`, "Remove"))) return;
    setBusy(true);
    const ok = await run(opRemove(EXPENSES, e.expense_id, `remove ${e.expense_id}`), "Expense removed", opPutBack(EXPENSES, e, `put back ${e.expense_id}`), true);
    setBusy(false);
    if (!ok) return;
    kept.clear();
    onClose();
  };
  return (
    <Drawer onClose={onClose} label={row ? "Correct an expense" : "New expense"}>
      <DrawerHead onClose={onClose}>{row ? `Correct ${row.expense_id}` : "New expense"}</DrawerHead>
      <KeptNotice kept={kept} />
      <form onSubmit={(e) => void save(e)}>
        <div className="field-row">
          <Field t="Amount"><input inputMode="decimal" autoFocus={!row} value={f.amount} onChange={(e) => set("amount")(e.target.value)} placeholder="0.00" /></Field>
          <Field t="Currency"><input value={f.currency} maxLength={3} list="mon-currencies" onChange={(e) => set("currency")(e.target.value.toUpperCase())} /></Field>
          <Field t="Day of the payment"><input type="date" value={f.date} onChange={(e) => set("date")(e.target.value)} /></Field>
        </div>
        {!same && (
          <div className="mon-rate">
            <Field t={`Amount in ${own()}`} help="What the bank charged. If the receipt does not say it, the official rate of that day."><input inputMode="decimal" value={f.amount_eur} onChange={(e) => set("amount_eur")(e.target.value)} placeholder="0.00" /></Field>
            <button type="button" disabled={asking} onClick={() => void useRate()} title="It asks frankfurter.dev, a free service with the rates of the central banks. It gets the two currencies and the day, and nothing else">{asking ? "Asking…" : "Use the rate of that day"}</button>
            {said && <p className="muted small" role="status">{said}</p>}
          </div>
        )}
        <Field t="What"><input value={f.what} onChange={(e) => set("what")(e.target.value)} placeholder="Train to a client" /></Field>
        <div className="field-row">
          <Field t="Supplier"><input value={f.supplier} list="mon-suppliers" onChange={(e) => set("supplier")(e.target.value)} /></Field>
          <Field t="Category"><input value={f.category} list="mon-categories" onChange={(e) => set("category")(e.target.value)} placeholder="travel" /></Field>
        </div>
        <div className="field-row">
          <Field t="Who paid"><Pick v={f.paid_by} set={set("paid_by")} options={[{ id: COMPANY, t: "The company" }, ...people()]} /></Field>
          {f.paid_by !== COMPANY && <Field t="To give back"><Pick v={f.refund} set={set("refund")} options={REFUNDS} /></Field>}
          <Field t="Receipt"><Pick v={f.receipt} set={set("receipt")} options={[{ id: "yes", t: "We have it" }, { id: "missing", t: "It is missing" }]} /></Field>
        </div>
        <Field t="Notes" help="What it was for. No card or account numbers."><textarea rows={3} value={f.notes} onChange={(e) => set("notes")(e.target.value)} /></Field>
        {receipt && <div className="field"><span>The receipt</span><ReceiptFile path={receipt} /></div>}
        {known("mon-currencies", [own(), ...all.map((x) => x.currency)])}
        {known("mon-suppliers", all.map((x) => x.supplier))}
        {known("mon-categories", [...categoriesOf(all), ...config().expense_categories])}
        {wrong && <div className="error" role="alert">{wrong}</div>}
        <div className="drawer-foot">
          {row && !receipt && <button type="button" className="link small danger drawer-foot-left" disabled={busy} onClick={() => void remove(row)}>Remove</button>}
          <button type="button" onClick={() => { kept.clear(); onClose(); }}>Cancel</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? "Saving…" : row ? "Save the changes" : "Note it"}</button>
        </div>
      </form>
    </Drawer>
  );
};

const SubscriptionForm: React.FC<FormProps> = ({ row, all, onClose }) => {
  const { me } = useBrain();
  const run = useRun();
  const [f, setF, kept] = useKeptDraft<Row>(`subscription ${row?.subscription_id ?? "new"}`, {
    name: row?.name ?? "", supplier: row?.supplier ?? "", amount: row?.amount ?? "", currency: row?.currency ?? own(), every: row?.every ?? EVERY[0], next_date: row?.next_date ?? "",
    owner: row?.owner ?? me, status: row?.status ?? SUBSCRIPTION_STATUS[0], notes: row?.notes ?? "",
  });
  const [wrong, setWrong] = useState<string | null>(null);
  const [warned, setWarned] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const read = tidyRow(SUBSCRIPTIONS, f, row ?? {}, [...all, { currency: own() }]);
    const now = tidy(read.row, ["amount"]);
    const bad = Object.values(read.wrong)[0] ?? wrongWithSubscription(now);
    const look = [...new Set(read.warn)].join(" ");
    setWrong(bad ?? (look && look !== warned ? `${look} If it is right, save again.` : null));
    if (bad) return;
    if (look && look !== warned) return setWarned(look);
    setBusy(true);
    const changes = row ? changed(row, now) : {};
    const ok = !row
      ? await run(opNewSubscription(now), "Subscription noted", opRemoveNew(SUBSCRIPTIONS, now, "take back a subscription"))
      : !Object.keys(changes).length || (await run(opSubscription(row, changes), "Subscription corrected", opSubscription({ ...row, ...changes }, before(row, changes))));
    setBusy(false);
    if (!ok) return;
    kept.clear();
    onClose();
  };
  return (
    <Drawer onClose={onClose} label={row ? "Correct a subscription" : "New subscription"}>
      <DrawerHead onClose={onClose}>{row ? `Correct ${row.subscription_id}` : "New subscription"}</DrawerHead>
      <KeptNotice kept={kept} />
      <form onSubmit={(e) => void save(e)}>
        <Field t="What it is"><input autoFocus={!row} value={f.name} onChange={(e) => set("name")(e.target.value)} /></Field>
        <div className="field-row">
          <Field t="Amount"><input inputMode="decimal" value={f.amount} onChange={(e) => set("amount")(e.target.value)} placeholder="0.00" /></Field>
          <Field t="Currency"><input value={f.currency} maxLength={3} onChange={(e) => set("currency")(e.target.value.toUpperCase())} /></Field>
          <Field t="Every"><Pick v={f.every} set={set("every")} options={EVERY.map((id) => ({ id, t: capital(id) }))} /></Field>
        </div>
        <div className="field-row">
          <Field t="Supplier"><input value={f.supplier} onChange={(e) => set("supplier")(e.target.value)} list="mon-suppliers" /></Field>
          <Field t="Owner" help="Who says whether it is still needed."><Pick v={f.owner} set={set("owner")} options={people()} /></Field>
        </div>
        <div className="field-row">
          <Field t="Next charge"><input type="date" value={f.next_date} onChange={(e) => set("next_date")(e.target.value)} /></Field>
          <Field t="Status"><Pick v={f.status} set={set("status")} options={SUBSCRIPTION_STATUS.map((id) => ({ id, t: capital(id) }))} /></Field>
        </div>
        <Field t="Notes"><textarea rows={3} value={f.notes} onChange={(e) => set("notes")(e.target.value)} /></Field>
        {known("mon-suppliers", all.map((x) => x.supplier))}
        {wrong && <div className="error" role="alert">{wrong}</div>}
        <div className="drawer-foot">
          <button type="button" onClick={() => { kept.clear(); onClose(); }}>Cancel</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? "Saving…" : row ? "Save the changes" : "Note it"}</button>
        </div>
      </form>
    </Drawer>
  );
};

// ---------- Tables ----------
type Open = (row: Row) => void;
const ExpenseTable: React.FC<{ rows: Row[]; open: Open; action?: (e: Row) => React.ReactNode }> = ({ rows, open, action }) => (
  <div className="mon-scroll">
    <table className="grid mon-table">
      <thead><tr><th>Date</th><th>What</th><th>Category</th><th>Paid by</th><th className="num">Amount</th><th className="num">In {own()}</th><th>State</th>{action && <th aria-label="Actions" />}</tr></thead>
      <tbody>
        {rows.map((e) => (
          <tr key={e.expense_id} onClick={() => open(e)} className={Number(e.amount_eur) ? "" : "mon-void"}>
            <td className="mon-date">{shortDate(e.date)}</td>
            <td className="mon-t"><button className="link mon-what" onClick={(ev) => { ev.stopPropagation(); open(e); }}>{e.what}</button><div className="muted small">{e.supplier}</div></td>
            <td>{capital(e.category)}</td>
            <td>{payer(e.paid_by)}</td>
            <td className="num">{money(e.amount, e.currency)}</td>
            <td className="num"><b>{exact(Number(e.amount_eur) || 0)}</b></td>
            <td className="mon-state">
              {e.receipt === "missing" && <span className="tag amber">no receipt</span>}
              {e.refund === "pending" && <span className="tag amber">to give back</span>}
              {e.refund === "done" && <span className="tag ok">given back</span>}
            </td>
            {action && <td className="num" onClick={(ev) => ev.stopPropagation()}>{action(e)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const Summary: React.FC<{ rows: Row[]; subs: Row[]; day: string }> = ({ rows, subs, day }) => {
  const months = byMonth(rows, day);
  const fixed = fixedPerMonth(subs, rows);
  const missing = withoutReceipt(rows);
  const thisMonth = rows.filter((e) => e.date.startsWith(day.slice(0, 7)));
  const categories = categoriesOf(rows);
  // Four colours are told apart. The rest go together, and the table has them all.
  const main = categories.length > COLOURS.length + 1 ? categories.slice(0, COLOURS.length) : categories;
  const others = categories.filter((c) => !main.includes(c));
  const series: Series[] = [...main.map((c, i) => ({ name: capital(c), color: COLOURS[i] ?? REST })), ...(others.length ? [{ name: "The rest", color: REST }] : [])];
  const bars = (groups: ReturnType<typeof groupBy>, name: (k: string) => string, href?: (k: string) => string, n = 8) => groups.slice(0, n).map((g) => ({ key: g.key, label: name(g.key), value: g.total, text: whole(g.total), detail: expenses(g.n), href: href?.(g.key) }));
  const table = (title: string, groups: ReturnType<typeof groupBy>, name: (k: string) => string) => ({ head: [title, "Expenses", own()], rows: groups.map((g) => [name(g.key), g.n, exact(g.total)]) });
  const byPayer = groupBy(rows, (e) => e.paid_by);
  const byCategory = groupBy(rows, (e) => e.category);
  const bySupplier = groupBy(rows, (e) => e.supplier);
  const same = (t: string) => t;
  return (
    <>
      <div className="fun-kpis">
        <div className="fun-kpi"><b>{whole(sum(rows))}</b><span>spent in total, {expenses(rows.length)}</span></div>
        <div className="fun-kpi"><b>{whole(sum(thisMonth))}</b><span>in {readable(day, { month: "long" })}, so far</span></div>
        <div className="fun-kpi"><b>{whole(fixed.total)}</b><span>fixed per month, {fixed.n} active {fixed.n === 1 ? "subscription" : "subscriptions"}{fixed.unknown.length > 0 && `. ${fixed.unknown.length} without a known rate, not counted`}</span></div>
        <div className="fun-kpi"><b>{whole(sum(missing))}</b><span>without a receipt, {expenses(missing.length)}</span></div>
      </div>
      <div className="numbers-grid mon-grid">
        <WithTable
          title="By month"
          sub={`Everything in ${own()}. Point at a column to see its numbers.`}
          table={{ head: ["Month", ...categories.map(capital), "Total"], rows: months.map((m) => [monthName(m.month), ...categories.map((c) => (m.categories[c] ? exact(m.categories[c]) : "")), exact(m.total)]) }}
        >
          <Legend series={series} />
          <Columns series={series} data={months.map((m) => ({ label: m.month, short: readable(`${m.month}-01`, { month: "short" }), title: `${monthName(m.month)}, ${whole(m.total)}`, values: [...main.map((c) => Math.round(m.categories[c] ?? 0)), ...(others.length ? [Math.round(others.reduce((s, c) => s + (m.categories[c] ?? 0), 0))] : [])] }))} />
        </WithTable>
        <WithTable title="By category" table={table("Category", byCategory, capital)}><Bars rows={bars(byCategory, capital, (k) => `#/app/money?t=ledger&cat=${encodeURIComponent(k)}`)} /></WithTable>
        <WithTable title="Who has paid" table={table("Who", byPayer, payer)}><Bars rows={bars(byPayer, payer, (k) => `#/app/money?t=ledger&by=${encodeURIComponent(k)}`)} /></WithTable>
        <WithTable title="Main suppliers" table={table("Supplier", bySupplier, same)}><Bars rows={bars(bySupplier, same)} /></WithTable>
      </div>
    </>
  );
};

const Paid: React.FC<{ rows: Row[] }> = ({ rows }) => {
  const run = useRun();
  const [busy, setBusy] = useState(false);
  const total = sum(rows);
  const all = paidBy(rows);
  const giveBack = async (person: string, amount: number) => {
    const changes: RowChange[] = rows.filter((e) => e.paid_by === person && e.refund === "pending").map((e) => ({ before: e, changes: { refund: "done" } }));
    if (!(await ask(`Has ${memberName(person)} got the ${exact(amount)} back? This only notes it, it moves no money.`, "Given back"))) return;
    setBusy(true);
    await run(opBatch(EXPENSES, changes, `give back ${exact(amount)} to ${memberName(person)}`, wrongWithExpense), "Noted as given back", opBatch(EXPENSES, undoChanges(changes), "it had not been given back"), true);
    setBusy(false);
  };
  const categories = categoriesOf(rows);
  const spent = (person: string, category: string) => sum(rows.filter((e) => e.paid_by === person && e.category === category));
  return (
    <>
      <div className="mon-people">
        {all.map((p) => {
          const share = total ? Math.round((100 * p.total) / total) : 0;
          const missing = withoutReceipt(rows.filter((e) => e.paid_by === p.person));
          return (
            <section key={p.person} className="mon-person">
              <header><h3>{payer(p.person)}</h3><button className="link small" onClick={() => setParams({ t: "ledger", by: p.person })}>See the expenses</button></header>
              <div className="mon-person-figure"><b>{exact(p.total)}</b><span>{share}% of the total, {expenses(p.n)}</span></div>
              <div className="mon-person-bar" aria-hidden><i style={{ width: `${share}%` }} /></div>
              <dl>
                {p.person !== COMPANY && <div><dt>To give back</dt><dd>{p.pending ? <span className="tag amber">{exact(p.pending)}</span> : "nothing"}</dd></div>}
                {missing.length > 0 && <div><dt>Without a receipt</dt><dd><span className="tag amber">{exact(sum(missing))}</span></dd></div>}
              </dl>
              {p.pending > 0 && <button className="mon-back" disabled={busy} onClick={() => void giveBack(p.person, p.pending)}>It has been given back</button>}
            </section>
          );
        })}
      </div>
      <section className="mon-split mon-wide">
        <h3>What each one has paid</h3>
        <p className="muted small">By category, in {own()}.</p>
        <div className="mon-scroll">
          <table className="grid mon-table">
            <thead><tr><th>Category</th>{all.map((p) => <th key={p.person} className="num">{payer(p.person)}</th>)}<th className="num">Total</th></tr></thead>
            <tbody>
              {categories.map((c) => <tr key={c}><td>{capital(c)}</td>{all.map((p) => { const n = spent(p.person, c); return <td key={p.person} className="num">{n ? exact(n) : ""}</td>; })}<td className="num"><b>{exact(sum(rows.filter((e) => e.category === c)))}</b></td></tr>)}
              <tr className="total"><td>Total</td>{all.map((p) => <td key={p.person} className="num">{exact(p.total)}</td>)}<td className="num">{exact(total)}</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
};

const Ledger: React.FC<{ rows: Row[]; open: Open }> = ({ rows, open }) => {
  const [q, setQ] = useParam("q");
  const [cat, setCat] = useParam("cat");
  const [by, setBy] = useParam("by");
  const [month, setMonth] = useParam("month");
  const words = noAccents(q).split(/\s+/).filter(Boolean);
  const shown = useMemo(
    () => rows
      .filter((e) => (!cat || e.category === cat) && (!by || e.paid_by === by) && (!month || e.date.startsWith(month)) && words.every((w) => noAccents(Object.values(e).join(" ")).includes(w)))
      .sort((a, b) => b.date.localeCompare(a.date) || b.expense_id.localeCompare(a.expense_id)),
    [rows, cat, by, month, words.join(" ")], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const months = [...new Set(rows.map((e) => e.date.slice(0, 7)))].sort().reverse();
  return (
    <>
      <div className="mon-filters">
        <input type="search" placeholder="Search what, supplier, notes or id" aria-label="Search the expenses" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month"><option value="">Every month</option>{months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select>
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="">Every category</option>{categoriesOf(rows).map((c) => <option key={c} value={c}>{capital(c)}</option>)}</select>
        <select value={by} onChange={(e) => setBy(e.target.value)} aria-label="Who paid"><option value="">Paid by anybody</option>{paidBy(rows).map((p) => <option key={p.person} value={p.person}>{payer(p.person)}</option>)}</select>
        <span className="muted small">{expenses(shown.length)} · {exact(sum(shown))}</span>
      </div>
      {shown.length ? <ExpenseTable rows={shown} open={open} /> : <Blank compact title="No expense with those filters" action={<button onClick={() => setParams({ q: null, cat: null, by: null, month: null })}>Clear them</button>} />}
    </>
  );
};

const Subscriptions: React.FC<{ subs: Row[]; rows: Row[]; day: string; open: Open; add: () => void }> = ({ subs, rows, day, open, add }) => {
  const fixed = fixedPerMonth(subs, rows);
  const sorted = [...subs].sort((a, b) => Number(a.status !== "active") - Number(b.status !== "active") || (a.next_date || "9").localeCompare(b.next_date || "9"));
  return (
    <>
      <div className="mon-filters">
        <span className="small">Fixed per month: <b>{exact(fixed.total)}</b> in {fixed.n} active. <span className="muted">The yearly ones are spread over twelve months.{fixed.unknown.length > 0 && ` ${fixed.unknown.map((s) => s.name).join(", ")} not counted: no payment yet to know the rate.`}</span></span>
        <button className="mon-add" onClick={add}><Ico i={Plus} /> Subscription</button>
      </div>
      {sorted.length === 0 ? <Blank compact title="No subscriptions yet">Anything that charges by itself goes here, with an owner and the day of the next charge.</Blank> : (
        <div className="mon-scroll">
          <table className="grid mon-table">
            <thead><tr><th>What</th><th>Owner</th><th className="num">Amount</th><th className="num">Per month, {own()}</th><th>Next charge</th><th>Status</th></tr></thead>
            <tbody>
              {sorted.map((s) => {
                const cost = eurosOf(s, rows);
                const active = s.status === "active";
                return (
                  <tr key={s.subscription_id} onClick={() => open(s)} className={active ? "" : "mon-off"}>
                    <td className="mon-t"><button className="link mon-what" onClick={(ev) => { ev.stopPropagation(); open(s); }}>{s.name}</button><div className="muted small">{s.supplier}{s.notes && `. ${s.notes}`}</div></td>
                    <td>{s.owner ? memberName(s.owner) : <span className="tag amber">nobody</span>}</td>
                    <td className="num">{money(s.amount, s.currency)} <span className="muted small">a {s.every}</span></td>
                    <td className="num">{!active ? "" : cost === null ? <span className="muted">not known</span> : exact(perMonth({ ...s, amount: String(cost) }))}</td>
                    <td className="mon-date">{active ? <>{shortDate(s.next_date)} {s.next_date < day ? <RelDate d={s.next_date} /> : <span className="muted small"><RelDate d={s.next_date} /></span>}</> : ""}</td>
                    <td><span className={`tag ${active ? "ok" : "grey"}`}>{s.status}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
};

const DAYS_AHEAD = 30;
const Review: React.FC<{ rows: Row[]; subs: Row[]; day: string; openExpense: Open; openSubscription: Open; attach: Open }> = ({ rows, subs, day, openExpense, openSubscription, attach }) => {
  const run = useRun();
  const [busy, setBusy] = useState<string | null>(null);
  const missing = withoutReceipt(rows);
  const soon = renewals(subs, DAYS_AHEAD, day);
  const pending = rows.filter((e) => e.refund === "pending");
  const work = async (id: string, f: () => Promise<boolean>) => {
    setBusy(id);
    await f();
    setBusy(null);
  };
  const mark = (e: Row, changes: Row, done: string) => work(e.expense_id, () => run(opExpense(e, changes), done, opExpense({ ...e, ...changes }, before(e, changes)), true));
  const cancel = async (s: Row) => {
    if (!(await ask(`Has "${s.name}" been cancelled with ${s.supplier || "the supplier"}? This only notes it.`, "It is cancelled"))) return;
    const changes = { status: "cancelled", next_date: "", notes: `Cancelled on ${readable(day, { day: "numeric", month: "long", year: "numeric" })}.${s.notes ? ` ${s.notes}` : ""}` };
    await work(s.subscription_id, () => run(opSubscription(s, changes), "Noted as cancelled", opSubscription({ ...s, ...changes }, before(s, changes)), true));
  };
  if (!missing.length && !soon.length && !pending.length) return <Blank compact title="Nothing to review">Every expense has its receipt, nobody is owed anything and nothing renews in the next {DAYS_AHEAD} days.</Blank>;
  return (
    <>
      {soon.length > 0 && (
        <section>
          <h2 className="numbers-sec">Renews in the next {DAYS_AHEAD} days</h2>
          <div className="muted small">Before a charge, ask whether anybody still uses it.</div>
          <div className="mon-list">
            {soon.map((s) => (
              <div key={s.subscription_id} className="mon-item mon-renewal">
                <span><b>{s.name}</b> · {money(s.amount, s.currency)} a {s.every} · {memberName(s.owner)} · {shortDate(s.next_date)}, <RelDate d={s.next_date} /></span>
                {s.notes && <span className="muted small">{s.notes}</span>}
                <span className="actions"><button onClick={() => openSubscription(s)}>Correct it</button><button disabled={busy === s.subscription_id} onClick={() => void cancel(s)}>It is cancelled</button></span>
              </div>
            ))}
          </div>
        </section>
      )}
      {missing.length > 0 && (
        <section>
          <h2 className="numbers-sec">Without a receipt</h2>
          <div className="muted small">{exact(sum(missing))} in {expenses(missing.length)}. Add a photo or a PDF of it, or mark it if you keep it in another place.</div>
          <ExpenseTable rows={missing} open={openExpense} action={(e) => <span className="mon-two"><button onClick={() => attach(e)}>Add it</button><button disabled={busy === e.expense_id} onClick={() => void mark(e, { receipt: "yes" }, "Receipt noted")}>We have it</button></span>} />
        </section>
      )}
      {pending.length > 0 && (
        <section>
          <h2 className="numbers-sec">To give back</h2>
          <div className="muted small">{exact(sum(pending))} that somebody paid from their own pocket. To close all of one person at once, go to <a href="#/app/money?t=paid">Who has paid</a>.</div>
          <ExpenseTable rows={pending} open={openExpense} action={(e) => <button disabled={busy === e.expense_id} onClick={() => void mark(e, { refund: "done" }, "Noted as given back")}>Given back</button>} />
        </section>
      )}
    </>
  );
};

type Form = { kind: "expense" | "subscription" | "receipt"; row?: Row };
export const Money: React.FC = () => {
  const rows = useTable(EXPENSES.path);
  const subs = useTable(SUBSCRIPTIONS.path);
  const inbox = useTable(INBOX.path);
  const [tab, setTab] = useParam("t", "summary");
  const [form, setForm] = useState<Form | null>(null);
  const day = today();
  // ?new opens the form of an expense, and ?new=receipt the one of a receipt.
  const { params } = useRoute();
  const fresh = params.get("new");
  useEffect(() => {
    if (fresh) setForm({ kind: fresh.startsWith("receipt") ? "receipt" : "expense" });
  }, [fresh]);
  if (!rows || !subs || !inbox) return <div className="page wide"><Skeleton /></div>;
  const review = withoutReceipt(rows).length + renewals(subs, DAYS_AHEAD, day).length + rows.filter((e) => e.refund === "pending").length;
  const tabs: [string, string, number?][] = [["summary", "Summary"], ["paid", "Who has paid"], ["ledger", "Ledger"], ["receipts", "Receipts", inbox.filter(isWaiting).length], ["subs", "Subscriptions"], ["review", "To review", review]];
  const at = tabs.some(([id]) => id === tab) ? tab : "summary";
  const add = () => setForm({ kind: "expense" });
  const send = () => setForm({ kind: "receipt" });
  const openExpense = (row: Row) => setForm({ kind: "expense", row });
  const openSubscription = (row: Row) => setForm({ kind: "subscription", row });
  const none = <Blank i={Wallet} title="No expenses yet" action={<><button className="primary" onClick={add}>Note the first one</button><button onClick={send}>Send a receipt</button><AskOne page="money" /></>}>Send a photo of a receipt and the agent writes it down, or write it here yourself. The rows are in {EXPENSES.path}.</Blank>;
  return (
    <div className="page wide money metrics numbers">
      <PageHead title="Money" context={`What the company spends, payment by payment, in ${own()}. The app moves no money, it only keeps the account.`} more={[{ t: "Send a receipt", i: Receipt, run: send }]} actions={<button className="primary" onClick={add}><Ico i={Plus} /> Expense</button>} />
      <div className="mon-bar">
        <div className="tabs" role="tablist">
          {tabs.map(([id, t, n]) => <button key={id} role="tab" aria-selected={at === id} className={at === id ? "on" : ""} onClick={() => setTab(id)}>{t}{n ? <> <span className="count">{n}</span></> : null}</button>)}
        </div>
      </div>
      {at === "summary" && (rows.length ? <Summary rows={rows} subs={subs} day={day} /> : none)}
      {at === "paid" && (rows.length ? <Paid rows={rows} /> : none)}
      {at === "ledger" && (rows.length ? <Ledger rows={rows} open={openExpense} /> : none)}
      {at === "receipts" && <Receipts rows={inbox} expenses={rows} send={send} openExpense={openExpense} />}
      {at === "subs" && <Subscriptions subs={subs} rows={rows} day={day} open={openSubscription} add={() => setForm({ kind: "subscription" })} />}
      {at === "review" && <Review rows={rows} subs={subs} day={day} openExpense={openExpense} openSubscription={openSubscription} attach={(row) => setForm({ kind: "receipt", row })} />}
      {form?.kind === "expense" && <ExpenseForm key={form.row?.expense_id ?? "new"} row={form.row} receipt={form.row && receiptOf(inbox, form.row.expense_id)?.file} all={rows} onClose={() => setForm(null)} />}
      {form?.kind === "receipt" && <ReceiptForm key={form.row?.expense_id ?? "new"} expense={form.row} onClose={() => setForm(null)} onSent={() => { if (!form.row) setTab("receipts"); setForm(null); }} />}
      {form?.kind === "subscription" && <SubscriptionForm key={form.row?.subscription_id ?? "new"} row={form.row} all={subs} onClose={() => setForm(null)} />}
    </div>
  );
};
