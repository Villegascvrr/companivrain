import React, { useLayoutEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { ChevronDown, Link2, MessageSquareText } from "lucide-react";
import { CommentForm } from "../../components/docs/CommentOn";
import { MenuButton } from "../../components/base/Menu";
import { Ico } from "../../components/base/ui";
import { kindHere, TURNS, turnInto } from "../../lib/docs/blockActions";
import { Btn, LinkBox, type Target } from "../EditorToolbar";

// The small bar over the words that are selected. With a finger the phone puts its own there, so it is the one at the top of
// the document that has the same actions.
export type BarMode = "marks" | "link" | "comment";
export const SelectionBar: React.FC<{ ed: Editor; path: string; targets: Target[]; mode: BarMode; setMode: (m: BarMode) => void; pressed: boolean }> = ({ ed, path, targets, mode, setMode, pressed }) => {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<React.CSSProperties>({ opacity: 0 });
  const { selection, doc } = ed.state;
  const { from, to } = selection;
  const picture = selection instanceof NodeSelection && selection.node.type.name === "picture" ? selection.node : null;
  const words = selection instanceof TextSelection && !selection.empty ? doc.textBetween(from, to, " ").trim() : "";
  const show = !pressed && (mode !== "marks" || !!picture || (!!words && ed.isFocused && !ed.isActive("codeBlock") && window.matchMedia("(hover: hover)").matches));
  useLayoutEffect(() => {
    const el = box.current;
    if (!show || !el) return;
    const place = () => {
      const [a, b] = [ed.view.coordsAtPos(from), ed.view.coordsAtPos(to, -1)];
      const { offsetWidth: w, offsetHeight: h } = el;
      const same = Math.abs(a.top - b.top) < 4;
      // The bars of the page stay above.
      const roof = (document.querySelector(".toolbar-ed")?.getBoundingClientRect().bottom ?? 0) + 4;
      const over = a.top - h - 8;
      setPos({ left: Math.max(8, Math.min((same ? (a.left + b.right) / 2 : a.left + w / 2) - w / 2, window.innerWidth - w - 8)), top: over >= roof ? over : Math.min(b.bottom + 8, window.innerHeight - h - 8) });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [show, from, to, mode, !!picture]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!show) return null;
  const c = () => ed.chain().focus();
  const close = () => { setMode("marks"); ed.commands.focus(); };
  const kind = kindHere(ed);
  return (
    <div ref={box} className={`sel-bar ${mode}`} role="toolbar" aria-label={picture ? "The picture" : "The words that are selected"} style={pos}>
      {mode === "link" ? <LinkBox ed={ed} path={path} targets={targets} onClose={close} />
      : mode === "comment" ? <CommentForm where={path} quote={words.slice(0, 300)} onClose={close} placeholder="What is wrong with these words, or what is missing" />
      : picture ? <Describe key={String(picture.attrs.src)} ed={ed} at={from} alt={String(picture.attrs.alt)} />
      : (
        <>
          {kind && <MenuButton className="tb" label="Turn into" items={() => TURNS.filter((t) => t.id !== "h1").map((t) => ({ t: t.t, on: t.id === kind, run: () => turnInto(ed, t.id) }))}>{TURNS.find((t) => t.id === kind)?.t} <Ico i={ChevronDown} size={13} /></MenuButton>}
          <span className="tb-sep" />
          <Btn on={ed.isActive("bold")} title="Bold (Ctrl+B)" onClick={() => c().toggleBold().run()}><b>B</b></Btn>
          <Btn on={ed.isActive("italic")} title="Italic (Ctrl+I)" onClick={() => c().toggleItalic().run()}><i>I</i></Btn>
          <Btn on={ed.isActive("underline")} title="Underline (Ctrl+U)" onClick={() => c().toggleUnderline().run()}><u>U</u></Btn>
          <Btn on={ed.isActive("strike")} title="Strike out" onClick={() => c().toggleStrike().run()}><s>S</s></Btn>
          <Btn on={ed.isActive("code")} title="Code" onClick={() => c().toggleCode().run()}><code>{"<>"}</code></Btn>
          <span className="tb-sep" />
          <Btn on={ed.isActive("link")} title="Link (Ctrl+K)" onClick={() => setMode("link")}><Ico i={Link2} size={15} /> Link</Btn>
          <Btn title="Correct or clarify. The agent applies it in the brain" onClick={() => setMode("comment")}><Ico i={MessageSquareText} size={15} /> Correct</Btn>
        </>
      )}
    </div>
  );
};

// What the picture shows, for who cannot see it and for the agent, who reads the text and not the picture.
const Describe: React.FC<{ ed: Editor; at: number; alt: string }> = ({ ed, at, alt }) => {
  const [text, setText] = useState(alt);
  const put = () => text !== alt && ed.view.dispatch(ed.state.tr.setNodeAttribute(at, "alt", text.trim()));
  return (
    <form className="describe" onSubmit={(e) => { e.preventDefault(); put(); ed.chain().focus(at + 1).run(); }}>
      <input value={text} onChange={(e) => setText(e.target.value)} onBlur={put} aria-label="What the picture shows" placeholder="What it shows, in a few words" />
      <button type="button" className="tb" onMouseDown={(e) => e.preventDefault()} onClick={() => ed.chain().focus().deleteSelection().run()}>Remove</button>
    </form>
  );
};
