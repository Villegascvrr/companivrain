import React, { useEffect, useRef, useState } from "react";
import { useFocusTrap } from "./useFocusTrap";

// Questions drawn by the app, used with await. The button says what it does and not "Yes":
//   if (!(await ask("Remove it?", "Remove"))) return;
//   const why = await askText("Why not?", "Reject");                      what was typed, or null
//   const how = await choose("Leave the notes?", [{ id: "add", t: "Add them" }, { id: "leave", t: "Leave them here" }]);
type Choice = { id: string; t: string };
type Request = { id: number; msg: string; text: boolean; verb: string; hint?: string; choices?: Choice[]; end: (v: string | null) => void };
const EVENT = "brain-dialog";
let seq = 0;

const open = (r: Pick<Request, "msg" | "text" | "verb" | "hint" | "choices">) => new Promise<string | null>((end) => void window.dispatchEvent(new CustomEvent<Request>(EVENT, { detail: { ...r, id: ++seq, end } })));
export const ask = async (msg: string, verb = "Yes") => (await open({ msg, verb, text: false })) !== null;
// What was typed, which can be empty, or null if the person cancels.
export const askText = (msg: string, verb = "Save", hint?: string) => open({ msg, verb, text: true, hint });
// The id of what was chosen, the first one being the usual one, or null if the person cancels.
export const choose = (msg: string, choices: Choice[]) => open({ msg, verb: "", text: false, choices });

const Question: React.FC<{ p: Request; close: (v: string | null) => void }> = ({ p, close }) => {
  const [value, setValue] = useState("");
  const box = useRef<HTMLFormElement>(null);
  const first = useRef<HTMLElement | null>(null);
  useEffect(() => first.current?.focus(), []);
  useFocusTrap(box, () => close(null));
  return (
    <div className="dlg-back" onMouseDown={(e) => e.target === e.currentTarget && close(null)}>
      <form
        ref={box}
        className="dlg"
        role="dialog"
        aria-modal="true"
        aria-label={p.msg}
        tabIndex={-1}
        onSubmit={(e) => {
          e.preventDefault();
          close(p.text ? value : p.choices ? p.choices[0].id : "");
        }}
        onKeyDown={(e) => {
          // The keys stay in the question and do not reach the shortcuts of the app. Tab goes on, to go round inside.
          if (e.key !== "Tab") e.stopPropagation();
          if (e.key === "Escape") close(null);
        }}
      >
        <p>{p.msg}</p>
        {p.text && <input ref={(x) => (first.current = x)} value={value} placeholder={p.hint} aria-label={p.msg} onChange={(e) => setValue(e.target.value)} />}
        <div className="dlg-foot">
          <button type="button" onClick={() => close(null)}>Cancel</button>
          {p.choices?.slice(1).map((c) => <button key={c.id} type="button" onClick={() => close(c.id)}>{c.t}</button>)}
          <button ref={(x) => void (p.text || (first.current = x))} type="submit" className="primary">{p.choices?.[0].t ?? p.verb}</button>
        </div>
      </form>
    </div>
  );
};

export const Dialogs: React.FC = () => {
  const [queue, setQueue] = useState<Request[]>([]);
  useEffect(() => {
    const on = (e: Event) => setQueue((q) => [...q, (e as CustomEvent<Request>).detail]);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  const p = queue[0];
  if (!p) return null;
  return (
    <Question
      key={p.id}
      p={p}
      close={(v) => {
        p.end(v);
        setQueue((q) => q.slice(1));
      }}
    />
  );
};
