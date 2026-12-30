import React, { useMemo } from "react";
import { clock, useLive } from "../../lib/meetings/callsHere";
import { useLocal } from "../../lib/screen/local";
import { NO_TICKS, type Question, questionsOf, type Ticks, ticksKey } from "../../lib/meetings/questions";
import { useFile } from "../../lib/screen/useFile";
import { useFamily } from "../docs/Translation";

// The questions of the preparation, next to whoever is in the meeting. A tick keeps the minute of the recording, when there
// is one. It stays in this browser until the call or the notes are saved.

export type Prepared = { path: string; text: string | null | undefined; questions: Question[]; ticks: Ticks; set: (t: Ticks) => void };
export const usePrepared = (path: string): Prepared => {
  // The page in another language has the same questions in the same order, so the ticks are of the original.
  const { original } = useFamily(path);
  const text = useFile(original);
  const questions = useMemo(() => questionsOf(text ?? ""), [text]);
  const [ticks, set] = useLocal<Ticks>(ticksKey(original), NO_TICKS);
  return { path: original, text, questions, ticks, set };
};

export const QuestionTicks: React.FC<{ p: Prepared; read?: string }> = ({ p, read }) => {
  const live = useLive();
  const shown = useFile(read ?? p.path);
  const mine = useMemo(() => questionsOf(shown ?? ""), [shown]);
  if (!p.questions.length) return null;
  const text = (i: number) => (mine.length === p.questions.length ? mine[i].text : p.questions[i].text);
  const done = p.questions.filter((q, i) => q.done || i in p.ticks).length;
  const tick = (i: number, on: boolean) => {
    const next = { ...p.ticks };
    if (on) next[i] = live ? clock(live.seconds) : "";
    else delete next[i];
    p.set(next);
  };
  return (
    <section className="q-ticks" aria-label="Questions of the preparation">
      <h3>Questions <span className="count">{done} of {p.questions.length} answered</span></h3>
      {p.questions.map((q, i) => {
        const at = q.at || p.ticks[i];
        return (
          <label key={i} className="check-line">
            <input type="checkbox" checked={q.done || i in p.ticks} disabled={q.done} onChange={(e) => tick(i, e.target.checked)} />
            <span>{text(i)}{at && <span className="muted small"> {at}</span>}</span>
          </label>
        );
      })}
    </section>
  );
};
