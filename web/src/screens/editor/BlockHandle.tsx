import React, { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import { ArrowDown, ArrowUp, Copy, GripVertical, Trash2 } from "lucide-react";
import { type Entry, Menu } from "../../components/base/Menu";
import { Ico } from "../../components/base/ui";
import { type Block, blockAt, blockOf, duplicate, kindHere, place, remove, shift, stand, TURNS, turnInto } from "../../lib/docs/blockActions";

// The actions of one block, from its handle or from the bar at the top.
export const blockMenu = (ed: Editor, b: Block): Entry[] => {
  const kind = b.node.type.name;
  const plain = !/^(table|rawBlock|horizontalRule)$/.test(kind);
  const now = plain ? (stand(ed, b), kindHere(ed)) : "";
  return [
    { t: "Move up", i: ArrowUp, keys: "Alt ↑", run: () => void shift(ed, -1, blockAt(ed.state, b.pos)) },
    { t: "Move down", i: ArrowDown, keys: "Alt ↓", run: () => void shift(ed, 1, blockAt(ed.state, b.pos)) },
    { t: "Duplicate", i: Copy, run: () => duplicate(ed, b) },
    { t: b.item ? "Remove this item" : "Remove", i: Trash2, bad: true, run: () => remove(ed, b) },
    ...(plain ? ["-" as const, { title: "Turn into" }, ...TURNS.filter((t) => t.id !== "h1").map((t) => ({ t: t.t, on: t.id === now, run: () => { stand(ed, blockAt(ed.state, b.pos) ?? b); turnInto(ed, t.id); } }))] : []),
  ];
};

type Seen = { b: Block; top: number; height: number };
const boxOf = (ed: Editor, b: Block) => (ed.view.nodeDOM(b.pos) as HTMLElement | null)?.getBoundingClientRect?.() ?? null;

// The handle that appears on the left of the block under the mouse. It is dragged to move the block, and pressed to see what
// else can be done with it. Alt and the arrows do the same with the keyboard.
export const BlockHandle: React.FC<{ ed: Editor; host: React.RefObject<HTMLDivElement> }> = ({ ed, host }) => {
  const [seen, setSeen] = useState<Seen | null>(null);
  const [menu, setMenu] = useState<{ at: DOMRect; items: Entry[] } | null>(null);
  const [line, setLine] = useState<{ top: number; left: number; width: number } | null>(null);
  const drag = useRef<{ b: Block; x: number; y: number; to: number | null; on: boolean } | null>(null);

  useEffect(() => {
    const el = host.current?.parentElement;
    if (!el) return;
    const look = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || drag.current?.on || (e.target as Element).closest?.(".block-handle")) return;
      const r = ed.view.dom.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom) return setSeen(null);
      const hit = ed.view.posAtCoords({ left: Math.max(r.left + 30, Math.min(e.clientX, r.right - 4)), top: e.clientY });
      const b = hit && blockOf(ed.state.doc.resolve(hit.inside >= 0 ? Math.min(hit.inside + 1, ed.state.doc.content.size) : hit.pos));
      const box = b && boxOf(ed, b);
      if (!b || !box || !ed.isEditable) return setSeen(null);
      const line = Number.parseFloat(getComputedStyle(ed.view.nodeDOM(b.pos) as HTMLElement).lineHeight) || 24;
      setSeen({ b, top: box.top - el.getBoundingClientRect().top, height: Math.min(line, box.height) });
    };
    const gone = () => !drag.current && setSeen(null);
    // A block that has changed is not the one of the handle any more.
    const stale = () => !drag.current && setSeen(null);
    el.addEventListener("pointermove", look);
    el.addEventListener("pointerleave", gone);
    ed.on("update", stale);
    return () => {
      el.removeEventListener("pointermove", look);
      el.removeEventListener("pointerleave", gone);
      ed.off("update", stale);
    };
  }, [ed, host]);

  // Between which of its brothers it would go.
  const target = (y: number) => {
    const { b } = drag.current!;
    let pos = b.pos;
    for (let i = 0; i < b.index; i++) pos -= b.parent.child(i).nodeSize;
    let best = { to: 0, top: 0, left: 0, width: 0, far: Infinity };
    for (let i = 0; i < b.parent.childCount; i++) {
      const r = (ed.view.nodeDOM(pos) as HTMLElement | null)?.getBoundingClientRect?.();
      pos += b.parent.child(i).nodeSize;
      if (!r) continue;
      for (const [to, edge] of [[i, r.top], [i + 1, r.bottom]] as const) if (Math.abs(edge - y) < best.far) best = { to, top: edge, left: r.left, width: r.width, far: Math.abs(edge - y) };
    }
    return best;
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
    d.on = true;
    const t = target(e.clientY);
    d.to = t.to;
    setLine({ top: t.top, left: t.left, width: t.width });
    // Near an edge, the page goes on.
    const speed = e.clientY < 110 ? -14 : e.clientY > window.innerHeight - 60 ? 14 : 0;
    if (speed) (host.current?.closest(".main, main") ?? document.scrollingElement)?.scrollBy(0, speed);
  };
  const end = (e: React.PointerEvent<HTMLButtonElement>, drop: boolean) => {
    const d = drag.current;
    drag.current = null;
    setLine(null);
    if (!d) return;
    if (d.on) {
      if (drop && d.to !== null) place(ed, d.b, d.to);
      setSeen(null);
    } else if (drop) setMenu({ at: e.currentTarget.getBoundingClientRect(), items: blockMenu(ed, d.b) });
  };
  return (
    <>
      {seen && (
        <button
          type="button"
          tabIndex={-1}
          className="block-handle"
          style={{ top: seen.top, height: Math.max(24, seen.height) }}
          aria-label="Move this block, or see what can be done with it"
          title="Drag it to move the block, or press it for more"
          onPointerDown={(e) => {
            if (e.button) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { b: seen.b, x: e.clientX, y: e.clientY, to: null, on: false };
          }}
          onPointerMove={move}
          onPointerUp={(e) => end(e, true)}
          onPointerCancel={(e) => end(e, false)}
          onKeyDown={(e) => e.key === "Escape" && (drag.current = null)}
        >
          <Ico i={GripVertical} size={16} />
        </button>
      )}
      {line && <div className="drop-line" style={line} />}
      {menu && <Menu at={menu.at} label="This block" items={menu.items} onClose={() => { setMenu(null); setSeen(null); }} />}
    </>
  );
};
