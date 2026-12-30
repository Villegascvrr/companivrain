import React, { Suspense } from "react";
import type { Quote } from "../../lib/docs/reading";
import "./reading.css";

// What a document lets do while it is read. Without it, the text is only shown.
export type Live = {
  // Ticks the box of a line of the text, counted from 1.
  onTick?: (line: number, done: boolean) => void;
  // What goes beside a box: its follow-up, or the button to make one.
  beside?: (line: number) => React.ReactNode;
  // The words that somebody has corrected, and what to do with a click on them.
  quotes?: Quote[];
  onQuote?: (id: string, at: DOMRect) => void;
  // The address of a heading, to copy it.
  onHeading?: (text: string) => void;
};

// The Markdown engine is heavy, so it loads apart the first time it is needed. Meanwhile the text is shown as it is.
const Impl = React.lazy(() => import("./MarkdownImpl"));

export const Markdown: React.FC<{ text: string; from: string; live?: Live }> = (props) => (
  <Suspense fallback={<div className="md md-flat">{props.text}</div>}>
    <Impl {...props} />
  </Suspense>
);
