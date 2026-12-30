import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CalendarPlus, MessageSquareText } from "lucide-react";
import { CommentForm, CommentLine } from "../../components/docs/CommentOn";
import { FollowUpForm } from "../../components/crm/FollowUps";
import type { Live } from "../../components/docs/Markdown";
import { copyLink } from "../../components/docs/PageMenu";
import { toastError } from "../../components/base/Toast";
import { Ico, relDate } from "../../components/base/ui";
import { useFocusTrap } from "../../components/base/useFocusTrap";
import { useRun } from "../../components/base/useRun";
import { commentsOn } from "../../lib/docs/comments";
import { memberName, team } from "../../lib/brain/config";
import { useCrm } from "../../lib/crm/crm";
import type { Row } from "../../lib/tables/csv";
import { readable, today } from "../../lib/text/dates";
import { isArchive, readOnly } from "../../lib/docs/docs";
import { opFollowUp } from "../../lib/crm/followUps";
import { useLibrary } from "../../lib/docs/library";
import { tokens } from "../../lib/crm/names";
import { naturalDate } from "../../lib/text/naturalDate";
import { opTick, sourceOf, taskAt, tasksOf } from "../../lib/docs/tasks";
import { useBrain } from "../../store";
import { companiesIn } from "../docs";

// What a page lets do while it is read, without opening the editor: tick a box, turn it into a follow-up, correct some words
// and copy the link of a part.

type At = { left: number; right: number; top: number; bottom: number };
// "Call the lab by Friday (Ana)": the day and the person that the words of a box say.
const guess = (text: string): { due?: string; owner?: string } => {
  const words = tokens(text);
  const who = team().filter((p) => words.includes(tokens(p.name)[0]));
  const when = text.match(/\b(?:by|on|before|until)\s+([^.,;()]+)/i)?.[1] ?? text.match(/\b(today|tomorrow|next week|(?:next )?(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i)?.[0];
  const iso = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  const due = iso ?? (when ? naturalDate(when.trim(), today()) ?? naturalDate(when.trim().split(/\s+/).slice(0, 2).join(" "), today()) : null);
  return { ...(due && due >= today() ? { due } : {}), ...(who.length === 1 ? { owner: who[0].id } : {}) };
};

const Beside: React.FC<{ at: At; label: string; onClose: () => void; children: React.ReactNode }> = ({ at, label, onClose, children }) => {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<React.CSSProperties>({ opacity: 0 });
  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = box.current!;
    const page = document.querySelector("main .doc-text")?.getBoundingClientRect();
    const right = page && page.right + 16 + w < window.innerWidth;
    setPos(right ? { left: page!.right + 16, top: Math.max(8, Math.min(at.top - 12, window.innerHeight - h - 8)) } : { left: Math.max(8, Math.min(at.left, window.innerWidth - w - 8)), top: at.bottom + 8 + h < window.innerHeight ? at.bottom + 8 : Math.max(8, at.top - h - 8) });
  }, [at]);
  useFocusTrap(box, onClose);
  useEffect(() => {
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && onClose();
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={box} className="beside" role="dialog" aria-label={label} tabIndex={-1} style={pos}>{children}</div>;
};

// Over the words that somebody selects while reading.
const Selected: React.FC<{ onCorrect: (quote: string, at: At) => void }> = ({ onCorrect }) => {
  const [on, setOn] = useState<{ quote: string; at: DOMRect } | null>(null);
  useEffect(() => {
    let down = false;
    const look = () => {
      const s = window.getSelection();
      const quote = s?.toString().replace(/\s+/g, " ").trim().slice(0, 300) ?? "";
      const inside = s?.rangeCount && s.anchorNode && (s.anchorNode.parentElement?.closest(".doc-text .md") || (s.anchorNode as Element).closest?.(".doc-text .md"));
      setOn(quote.length > 1 && inside && !down ? { quote, at: s!.getRangeAt(0).getBoundingClientRect() } : null);
    };
    const press = () => void (down = true);
    const lift = () => { down = false; setTimeout(look, 0); };
    document.addEventListener("selectionchange", look);
    document.addEventListener("pointerdown", press);
    document.addEventListener("pointerup", lift);
    document.addEventListener("pointercancel", lift);
    window.addEventListener("scroll", look, true);
    return () => {
      document.removeEventListener("selectionchange", look);
      document.removeEventListener("pointerdown", press);
      document.removeEventListener("pointerup", lift);
      document.removeEventListener("pointercancel", lift);
      window.removeEventListener("scroll", look, true);
    };
  }, []);
  if (!on) return null;
  // With a finger the phone puts its own bar over the words, so this one goes under them.
  const under = window.matchMedia("(hover: none)").matches || on.at.top < 60;
  return (
    <button className="read-bar no-print" style={{ left: Math.max(8, Math.min(on.at.left + on.at.width / 2 - 85, window.innerWidth - 178)), top: under ? on.at.bottom + 10 : on.at.top - 42 }} onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); }} onClick={() => { onCorrect(on.quote, on.at); setOn(null); }}>
      <Ico i={MessageSquareText} size={15} /> Correct or clarify
    </button>
  );
};

export const useReading = (path: string): { live: (piece: string, before?: string) => Live; ui: React.ReactNode } => {
  const crm = useCrm();
  const lib = useLibrary();
  const { me, save } = useBrain();
  const run = useRun();
  const [follow, setFollow] = useState<Row | null>(null);
  const [card, setCard] = useState<{ at: At; id?: string; quote?: string } | null>(null);
  const still = readOnly(path) || isArchive(path) || path.startsWith("templates/");
  const open = useMemo(() => commentsOn(crm?.comments ?? [], path).filter((c) => c.status === "open" && c.quote), [crm, path]);
  const quotes = useMemo(() => open.map((c) => ({ id: c.comment_id, quote: c.quote })), [open]);
  const tied = useMemo(() => new Map((crm?.followUps ?? []).filter((f) => f.source?.startsWith(`${path}: `) && f.status !== "dropped").map((f) => [f.source, f])), [crm, path]);

  // `before` is what goes before this piece in the document, so that two boxes that say the same are not mixed up.
  const live = (piece: string, before = ""): Live => {
    const task = (n: number) => {
      const t = taskAt(piece, n);
      return t && { ...t, nth: t.nth + before.split(/\r?\n/).filter((l) => l === t.line).length, same: t.same + tasksOf(before).filter((o) => o.text === t.text).length };
    };
    const tick = async (n: number, done: boolean) => {
      const t = task(n);
      if (!t) return;
      const f = tied.get(sourceOf(path, t));
      const op = opTick(path, t, done, me);
      if (f && done !== (f.status === "done")) await run([op, opFollowUp(f, { status: done ? "done" : "open" })], done ? "Ticked, and its follow-up is done" : "The follow-up is open again", [opTick(path, t, !done, me), opFollowUp({ ...f, status: done ? "done" : "open" }, { status: f.status })]);
      else await save(op).catch(toastError);
    };
    const make = (n: number) => {
      const t = task(n);
      if (!t) return;
      const doc = lib?.byPath.get(path);
      const named = doc && crm ? companiesIn(doc, crm.companies, crm.people) : [];
      const own = crm?.companies.filter((c) => named.includes(c) && t.text.toLowerCase().includes(c.name.toLowerCase())) ?? [];
      setFollow({ what: t.text, source: sourceOf(path, t), company_id: (own.length === 1 ? own : named.length === 1 ? named : [])[0]?.company_id ?? "", kind: /\b(call|ring|phone)\b/i.test(t.text) ? "call" : /\b(write|send|email|mail)\b/i.test(t.text) ? "email" : "admin", ...guess(t.text) });
    };
    return {
      onTick: still ? undefined : (n, done) => void tick(n, done),
      beside: still || !crm ? undefined : (n) => {
        const t = task(n);
        const f = t && tied.get(sourceOf(path, t));
        if (f) return <a className={`task-follow ${f.status !== "done" && f.due < today() ? "late" : ""}`} href={`#/app/todo?f=${f.followup_id}`} title={`A follow-up of ${memberName(f.owner)} for ${readable(f.due, { day: "numeric", month: "long" })}`}>{memberName(f.owner)}, {f.status === "done" ? "done" : f.status === "waiting" ? "waiting" : relDate(f.due)}</a>;
        return t && !t.done ? <button type="button" className="task-follow no-print" title="Give it an owner and a day. It goes to their To do" aria-label="Make it a follow-up" onClick={() => make(n)}><Ico i={CalendarPlus} size={16} /><span>Make it a follow-up</span></button> : null;
      },
      quotes,
      onQuote: (id, at) => setCard({ at, id }),
      onHeading: (t) => void copyLink(path, t),
    };
  };
  const shown = card?.id ? open.find((c) => c.comment_id === card.id) : null;
  const ui = (
    <>
      {!card && !readOnly(path) && <Selected onCorrect={(quote, at) => setCard({ quote, at })} />}
      {card && (shown || card.quote) && (
        <Beside at={card.at} label="Correct or clarify" onClose={() => setCard(null)}>
          {shown ? <><blockquote className="muted small">{shown.quote}</blockquote><CommentLine c={shown} /></> : (
            <>
              <blockquote className="muted small">{card.quote}</blockquote>
              <CommentForm where={path} quote={card.quote} onClose={() => setCard(null)} placeholder={'What is wrong or missing here. "The price changed in March", "she said May".'} />
            </>
          )}
        </Beside>
      )}
      {follow && <FollowUpForm preset={follow} onClose={() => setFollow(null)} />}
    </>
  );
  return { live, ui };
};
