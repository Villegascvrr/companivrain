import React, { useEffect, useRef, useState } from "react";
import { Camera, FileText, Receipt, Upload, X } from "lucide-react";
import { Drawer, DrawerHead } from "../components/base/Drawer";
import { toast, toastError } from "../components/base/Toast";
import { KeptNotice, useKeptDraft } from "../components/base/useKeptDraft";
import { useRun } from "../components/base/useRun";
import { Blank, Ico } from "../components/base/ui";
import { memberName } from "../lib/brain/config";
import type { Row } from "../lib/tables/csv";
import { shortDate } from "../lib/text/dates";
import { bytesOf, downloadData, isPicture, type NewFileOf, prepareFile, sizeOf } from "../lib/docs/files";
import { answerer, attachReceipt, expensesOf, inOrder, isWaiting, opAnswerAsked, opDropReceipt, opUnanswerAsked, opUndrop, sendReceipts, STATES, wrongNote } from "../lib/money/receipts";
import { useBrain } from "../store";

// The receipts that wait for the agent, and what it answered. They come from a photo or a PDF, most times from a phone.

// The file of a receipt: undefined while it is read, null if it is not in the brain.
const useReceiptFile = (path: string): string | null | undefined => {
  const { read, blobOf, sha, stamp } = useBrain();
  const [data, setData] = useState<string | null | undefined>(undefined);
  const at = stamp(path);
  useEffect(() => {
    if (!sha) return;
    let alive = true;
    (blobOf(path) ? read(path) : Promise.resolve(null)).then((d) => alive && setData(d), () => alive && setData(null));
    return () => void (alive = false);
  }, [path, at, !!sha]); // eslint-disable-line react-hooks/exhaustive-deps
  return data;
};
const Thumb: React.FC<{ path: string; data?: string | null }> = ({ path, data }) => (
  <span className="rcp-thumb" aria-hidden>{isPicture(path) && data ? <img src={data} alt="" /> : <Ico i={FileText} size={20} />}</span>
);
export const ReceiptFile: React.FC<{ path: string }> = ({ path }) => {
  const data = useReceiptFile(path);
  if (data === undefined) return <div className="rcp-file muted small">Opening the file…</div>;
  if (data === null) return <div className="rcp-file muted small">The file {path} is not in the brain any more.</div>;
  const name = path.split("/").pop()!;
  return (
    <div className="rcp-file">
      {isPicture(path) && <img src={data} alt="The receipt" />}
      <button type="button" onClick={() => void downloadData(name, data).catch(toastError)}>{isPicture(path) ? "Download the photo" : "Download the PDF"}</button>
    </div>
  );
};

// What was chosen stays in this tab if the form is closed before it is sent.
let chosen: NewFileOf[] = [];
export const ReceiptForm: React.FC<{ expense?: Row; onClose: () => void; onSent: () => void }> = ({ expense, onClose, onSent }) => {
  const { me } = useBrain();
  const run = useRun();
  const [files, setFilesHere] = useState<NewFileOf[]>(expense ? [] : chosen);
  const [f, setF, kept] = useKeptDraft(expense ? null : "receipt", { note: "" });
  const [wrong, setWrong] = useState<string | null>(null);
  const [reading, setReading] = useState(0);
  const [busy, setBusy] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const setFiles = (change: (was: NewFileOf[]) => NewFileOf[]) => setFilesHere((was) => {
    const now = change(was);
    if (!expense) chosen = now;
    return now;
  });
  const add = async (list: FileList | null) => {
    const all = [...(list ?? [])];
    setWrong(null);
    setReading((n) => n + all.length);
    for (const file of all) {
      try {
        const x = await prepareFile(file);
        if (!isPicture(x.path) && !x.path.endsWith(".pdf")) throw new Error(`${file.name} is not a photo or a PDF.`);
        setFiles((was) => (expense ? [x] : was.some((w) => w.path === x.path) ? was : [...was, x]));
      } catch (e) {
        setWrong((e as Error).message);
      } finally {
        setReading((n) => n - 1);
      }
    }
  };
  const input = (ref: React.RefObject<HTMLInputElement>, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <input ref={ref} type="file" hidden {...props} onChange={(e) => { void add(e.target.files).then(() => { if (ref.current) ref.current.value = ""; }); }} />
  );
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const bad = !files.length ? "Take a photo or choose a file first." : wrongNote(f.note);
    setWrong(bad);
    if (bad || busy) return;
    setBusy(true);
    const { ops, undo } = expense ? attachReceipt(files[0], expense, me) : sendReceipts(files, f.note, me);
    const ok = await run(ops, expense ? "The receipt is with its expense" : files.length === 1 ? "Sent. The agent writes it down in its next round" : `${files.length} receipts sent. The agent writes them down in its next round`, undo, true);
    setBusy(false);
    if (!ok) return;
    if (!expense) chosen = [];
    kept.clear();
    onSent();
  };
  const leave = () => {
    if (files.length && !expense) toast("Not sent yet. What you chose stays here until you close this page");
    onClose();
  };
  const title = expense ? `The receipt of "${expense.what}"` : "Send a receipt";
  return (
    <Drawer onClose={leave} label={title}>
      <DrawerHead onClose={leave}>{title}</DrawerHead>
      <KeptNotice kept={kept} />
      <form onSubmit={(e) => void send(e)}>
        <div className="rcp-pick">
          <button type="button" className="rcp-camera" onClick={() => camera.current?.click()}><Ico i={Camera} /> Take a photo</button>
          <button type="button" onClick={() => picker.current?.click()}><Ico i={Upload} /> Choose a photo or a PDF</button>
          {input(camera, { accept: "image/*", capture: "environment" })}
          {input(picker, { accept: "image/*,application/pdf", multiple: !expense })}
        </div>
        <p className="muted small">Cover the number of the card before you take it. The photo is made smaller, and leaves out where it was taken.</p>
        {reading > 0 && <div className="muted small" role="status">Reading the file…</div>}
        {files.length > 0 && (
          <ul className="rcp-chosen">
            {files.map((x) => (
              <li key={x.path}>
                <Thumb path={x.path} data={x.data} />
                <span>{x.name || (isPicture(x.path) ? "Photo" : "PDF")}<span className="muted small">{sizeOf(bytesOf(x.data).length)}</span></span>
                <button type="button" className="link" aria-label={`Take out ${x.name || "the photo"}`} onClick={() => setFiles((was) => was.filter((w) => w !== x))}><Ico i={X} /></button>
              </li>
            ))}
          </ul>
        )}
        {!expense && (
          <label className="field"><span>What it was for, and who paid</span>
            <textarea rows={3} value={f.note} onChange={(e) => setF({ note: e.target.value })} placeholder="Taxi to a client, I paid it" />
            <span className="muted small">You can leave it empty. The agent reads the date, the supplier and the amount, and asks you here if something is not clear.</span>
          </label>
        )}
        {wrong && <div className="error" role="alert">{wrong}</div>}
        <div className="drawer-foot">
          <button type="button" onClick={() => { if (!expense) chosen = []; kept.clear(); onClose(); }}>Cancel</button>
          <button type="submit" className="primary" disabled={busy || reading > 0}>{busy ? "Sending…" : expense ? "Keep it with the expense" : "Send it"}</button>
        </div>
      </form>
    </Drawer>
  );
};

const One: React.FC<{ r: Row; expenses: Row[]; openExpense: (e: Row) => void }> = ({ r, expenses, openExpense }) => {
  const { me } = useBrain();
  const run = useRun();
  const data = useReceiptFile(r.file);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const state = STATES[r.status] ?? { t: r.status, cls: "grey" };
  const written = expensesOf(r).map((id) => expenses.find((e) => e.expense_id === id)).filter((e): e is Row => !!e);
  const answer = async (e: React.FormEvent) => {
    e.preventDefault();
    const bad = !text.trim() ? "Write the answer first." : wrongNote(text);
    setWrong(bad);
    if (bad) return;
    setBusy(true);
    await run(opAnswerAsked(r, text), "Answered. The agent goes on with it in its next round", opUnanswerAsked(r, text), true);
    setBusy(false);
  };
  return (
    <li className="rcp">
      <button className="rcp-open" aria-expanded={open} aria-label={`${open ? "Close" : "See"} the file of ${r.receipt_id}`} onClick={() => setOpen(!open)}><Thumb path={r.file} data={data} /></button>
      <div className="rcp-body">
        <div><b>{r.note || "Without a note"}</b> <span className={`tag ${state.cls}`}>{state.t}</span></div>
        <div className="muted small">{memberName(r.by)}, {shortDate(r.date)}</div>
        {r.answer && <div className="rcp-answer"><span className="muted small">{answerer(r)}{r.answered_on && `, ${shortDate(r.answered_on)}`}</span> {r.answer}</div>}
        {written.length > 0 && <div className="small">{written.map((e) => <button key={e.expense_id} className="link" onClick={() => openExpense(e)}>See the expense{written.length > 1 ? ` ${e.expense_id}` : ""}</button>)}</div>}
        {r.status === "asked" && (
          <form className="rcp-reply" onSubmit={(e) => void answer(e)}>
            <input value={text} onChange={(e) => setText(e.target.value)} aria-label={`Answer about ${r.receipt_id}`} placeholder="Answer here" />
            <button disabled={busy}>Answer</button>
            {wrong && <div className="error" role="alert">{wrong}</div>}
          </form>
        )}
        {isWaiting(r) && <button className="link small" onClick={() => void run(opDropReceipt(r, me), "It does not wait any more", opUndrop(r, me), true)}>It is not needed</button>}
        {open && <ReceiptFile path={r.file} />}
      </div>
    </li>
  );
};

export const Receipts: React.FC<{ rows: Row[]; expenses: Row[]; send: () => void; openExpense: (e: Row) => void }> = ({ rows, expenses, send, openExpense }) => {
  const { me } = useBrain();
  if (!rows.length)
    return <Blank i={Receipt} title="No receipts sent yet" action={<button className="primary" onClick={send}>Send the first one</button>}>Take a photo with your phone when you pay. The agent reads it in its next round, writes the expense and answers here.</Blank>;
  return (
    <>
      <p className="muted small">The agent reads what waits in its next round, the skill sweep. If you do not want to wait, tell it in Claude Code: "Write down the receipts that wait".</p>
      <ul className="rcp-list">{inOrder(rows, me).map((r) => <One key={r.receipt_id} r={r} expenses={expenses} openExpense={openExpense} />)}</ul>
    </>
  );
};
