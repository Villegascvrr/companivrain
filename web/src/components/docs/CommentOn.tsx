import React, { useState } from "react";
import { MessageSquareText } from "lucide-react";
import type { Row } from "../../lib/tables/csv";
import { COMMENT_STATUS, commentsOn, newComment, opCloseComment, opNewComment, opReopenComment } from "../../lib/docs/comments";
import { memberName } from "../../lib/brain/config";
import { shortDate } from "../../lib/text/dates";
import { useBrain } from "../../store";
import { toast, toastError } from "../base/Toast";
import { Ico } from "../base/ui";
import { useKeptDraft } from "../base/useKeptDraft";
import { useRun } from "../base/useRun";

// "Correct or clarify": something is wrong ("that already went out") or missing ("she said November"). It is left where it
// is seen, on a row or a file. The agent applies it in the brain and closes it.

export const CommentForm: React.FC<{ where: string; quote?: string; placeholder: string; onClose: () => void }> = ({ where, quote = "", placeholder, onClose }) => {
  const { me, save } = useBrain();
  const [{ text }, set, kept] = useKeptDraft(`comment ${where}${quote ? ` ${quote.slice(0, 60)}` : ""}`, { text: "" });
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await save(opNewComment(newComment(where, quote, text, me)), true);
      kept.clear();
      toast("Noted. It stays open until somebody applies it");
      onClose();
    } catch (e) {
      toastError(e);
      setBusy(false);
    }
  };
  return (
    <div className="comment-form">
      <textarea
        rows={2}
        autoFocus
        value={text}
        onChange={(e) => set({ text: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
          if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
          }
        }}
        placeholder={placeholder}
      />
      <div className="actions">
        <button className="primary" disabled={busy || !text.trim()} onClick={() => void send()}>Send</button>
        <button onClick={() => { kept.clear(); onClose(); }}>Cancel</button>
        {kept.recovered && <span className="muted small">You had started this one.</span>}
      </div>
    </div>
  );
};

// What was done about it, or what it needs to know, by whoever looked at it (scripts/crm.py answer).
export const CommentAnswer: React.FC<{ c: Row }> = ({ c }) =>
  c.answer ? <div className="comment-reply"><span className="muted small">{memberName(c.answered_by)}{c.answered_on && ` · ${shortDate(c.answered_on)}`}</span> {c.answer}</div> : null;

export const CommentLine: React.FC<{ c: Row; about?: React.ReactNode }> = ({ c, about }) => {
  const { me } = useBrain();
  const run = useRun();
  return (
    <div className={`comment ${c.status}`}>
      <span className="muted small">{about ?? memberName(c.by)} · {shortDate(c.date)}</span> {c.comment}
      <CommentAnswer c={c} />
      <div className="muted small">
        {c.status === "open" ? (c.answer ? "Open. It waits for you. " : "Open. The next session of the agent looks at it. ") : COMMENT_STATUS[c.status] ?? c.status}
        {c.status === "open" && c.by === me && <button className="link small" onClick={() => void run(opCloseComment(c, "dropped"), "Taken back", opReopenComment(c), true)}>Take it back</button>}
      </div>
    </div>
  );
};

// `comments` come from whoever shows this, which already has the CRM. It is repeated in every row of a list.
export const CommentOn: React.FC<{ where: string; comments: Row[]; about?: string; compact?: boolean }> = ({ where, comments, about, compact }) => {
  const [open, setOpen] = useState(false);
  const shown = commentsOn(comments, where).filter((c) => c.status === "open");
  return (
    <div className={`comment-on ${compact ? "compact" : ""}`} onClick={(e) => e.stopPropagation()}>
      {shown.map((c) => <CommentLine key={c.comment_id} c={c} />)}
      {open ? (
        <CommentForm where={where} onClose={() => setOpen(false)} placeholder={`What is wrong or missing${about ? ` in ${about}` : ""}. "It went out on Monday", "the call did not happen", "it is another person".`} />
      ) : (
        <button className="link small comment-btn" onClick={() => setOpen(true)} title="A comment for the agent, which corrects it in the brain"><Ico i={MessageSquareText} size={14} /> Correct or clarify</button>
      )}
    </div>
  );
};
