import React from "react";
import type { Node } from "./data";
import { APP, colorOf, formOf, HOLLOW, markOf, PAGE, pale, RINGED, signOf, type Tone } from "./frame";
import { type Kind, MARKS, OUTLINE, PAINT, SHAPES } from "./kinds";
import { type Bond, BONDS } from "./relations";

// The dots as they are in the picture, for the words next to it: the legend, the lists and the thing that is chosen. Here
// there is room for the mark of each kind, that the picture only shows from close.
export const KindMark: React.FC<{ kind: Kind; node?: Node; size?: number; tone?: Tone; currency?: string }> = ({ kind, node, size = 16, tone = APP, currency }) => {
  const n = node ?? ({ kind, state: "" } as Node), form = formOf(n, tone), color = colorOf(node ?? ({ kind, state: kind === "deal" ? "open" : "" } as Node), tone);
  const page = form === PAGE, mark = page ? "doc" : node ? markOf(node) : kind === "todo" ? "tick" : kind === "deal" ? "money" : kind, ink = page || pale(kind) ? "#4a5966" : "#fff";
  return (
    <svg className="g-mark" width={size} height={size} viewBox="-1.12 -1.12 2.24 2.24" aria-hidden="true">
      {page ? <path d={OUTLINE.doc} fill={color} stroke={PAINT.slate} strokeWidth="0.1" /> : <circle r={form === HOLLOW ? 0.86 : form === RINGED ? 0.78 : 1} fill={form === HOLLOW ? `var(--paper, ${PAINT.ground})` : color} stroke={form === HOLLOW ? color : "none"} strokeWidth="0.26" />}
      {form === RINGED && <circle r="1.02" fill="none" stroke={color} strokeWidth="0.13" />}
      {form === HOLLOW ? null : mark === "money" ? <text y="0.42" textAnchor="middle" fontSize="1.2" fontWeight="600" fill={ink}>{signOf(currency)}</text>
        : mark === "open" ? <circle r="0.4" fill={ink} />
        : <path d={MARKS[mark] ?? SHAPES[mark as Kind].mark} fill="none" stroke={ink} strokeWidth={MARKS[mark] ? 0.24 : (SHAPES[mark as Kind].markWidth ?? 0.14) * 1.2} strokeLinecap="round" strokeLinejoin="round" transform={page ? undefined : `scale(${form === RINGED ? 0.56 : 0.68})`} />}
    </svg>
  );
};
/** The line of a family of relations, as it is drawn. */
export const BondMark: React.FC<{ bond: Bond; long?: number }> = ({ bond, long = 30 }) => {
  const b = BONDS[bond];
  return <svg className="g-bond" width={long} height="10" viewBox={`0 0 ${long} 10`} aria-hidden="true"><path d={`M1 5H${long - 1}`} stroke={b.color} strokeWidth={b.width * 1.3} strokeDasharray={b.stroke?.join(" ")} fill="none" /></svg>;
};
