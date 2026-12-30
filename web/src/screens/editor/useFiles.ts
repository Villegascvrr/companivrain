import { useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import { toast, toastError } from "../../components/base/Toast";
import { relLink, resolveLink } from "../../lib/docs/docs";
import { ACCEPT, bytesOf, isPicture, KINDS, extOf, type NewFileOf, prepareFile } from "../../lib/docs/files";
import { type Op, opFile } from "../../lib/github/saver";
import { useBrain } from "../../store";

// The pictures and files that somebody puts in a document. They are in the page at once, and go to the brain in the same save
// as the text that shows them.
export const useFiles = (path: string, saveSoon: () => void) => {
  const { blobOf, read } = useBrain();
  const waiting = useRef(new Map<string, NewFileOf>());
  const [busy, setBusy] = useState(0);
  const input = useRef<HTMLInputElement | null>(null);

  // The address of a picture for the screen, or null if it is of another site or is not there.
  const open = async (src: string) => {
    const to = resolveLink(path, src);
    if (!to) return null;
    const here = waiting.current.get(to.path);
    if (here) return here.data;
    return blobOf(to.path) && isPicture(to.path) ? read(to.path) : null;
  };
  const beside = (): Op[] => [...waiting.current.values()].map((f) => opFile(f, `${isPicture(f.path) ? "picture" : "file"} "${f.name || f.path.split("/").pop()}"`));
  // Once they are saved they are read like any other. Only the ones that the brain already has are let go.
  const settled = () => { for (const p of [...waiting.current.keys()]) if (blobOf(p)) waiting.current.delete(p); };

  const add = async (ed: Editor, files: File[], at?: number) => {
    if (!files.length) return;
    settled();
    setBusy((n) => n + files.length);
    let pos = at;
    let done = 0;
    for (const file of files) {
      try {
        const f = await prepareFile(file);
        waiting.current.set(f.path, f);
        const src = relLink(path, f.path);
        const node = isPicture(f.path)
          ? { type: "paragraph", content: [{ type: "picture", attrs: { src, alt: f.name } }] }
          : { type: "paragraph", content: [{ type: "text", text: f.name || f.path.split("/").pop()!, marks: [{ type: "link", attrs: { href: src } }] }, { type: "text", text: ` (${KINDS[extOf(f.path)].name})` }] };
        // Alone in its own line, after what is being written and not in the middle of it. In a table it stays in its cell.
        const $at = pos === undefined ? ed.state.selection.$to : ed.state.doc.resolve(Math.min(pos, ed.state.doc.content.size));
        const inTable = Array.from({ length: $at.depth }, (_, d) => $at.node(d + 1)).some((n) => n.type.name === "table");
        if ($at.parent.isTextblock && $at.parent.content.size && !inTable) pos = $at.after();
        const size = ed.state.doc.content.size;
        if (pos === undefined) ed.chain().focus().insertContent(node).run();
        else ed.chain().focus().insertContentAt(Math.min(pos, size), node).run();
        if (pos !== undefined) pos += ed.state.doc.content.size - size;
        done++;
      } catch (e) {
        toastError(e);
      } finally {
        setBusy((n) => n - 1);
      }
    }
    if (done) saveSoon();
  };
  // Pictures that came inside a text that was pasted, with all their bytes in the address, become files too.
  const adopt = async (ed: Editor) => {
    const found: string[] = [];
    ed.state.doc.descendants((n) => void (n.type.name === "picture" && /^(data|blob|file):/i.test(String(n.attrs.src)) && found.push(String(n.attrs.src))));
    let done = 0;
    for (const src of new Set(found)) {
      let to = "";
      try {
        const type = src.match(/^data:([^;,]+)/)?.[1];
        if (!type) throw new Error("no bytes");
        const f = await prepareFile(new File([bytesOf(src) as BlobPart], `picture.${type.split("/")[1]?.replace("svg+xml", "svg") ?? "png"}`, { type }));
        waiting.current.set(f.path, f);
        to = relLink(path, f.path);
        done++;
      } catch {
        toast("A picture of what you pasted could not come with it. Copy it on its own and paste it.", undefined, true);
      }
      const tr = ed.state.tr;
      const places: [number, number][] = [];
      ed.state.doc.descendants((n, pos) => void (n.type.name === "picture" && n.attrs.src === src && places.push([pos, n.nodeSize])));
      for (const [pos, size] of places.reverse()) if (to) tr.setNodeAttribute(pos, "src", to); else tr.delete(pos, pos + size);
      ed.view.dispatch(tr);
    }
    if (done) saveSoon();
  };
  const pick = (ed: Editor, what: "picture" | "file") => {
    const el = (input.current ??= document.createElement("input"));
    el.type = "file";
    el.multiple = true;
    el.accept = what === "picture" ? "image/*" : ACCEPT;
    el.value = "";
    el.onchange = () => void add(ed, [...(el.files ?? [])]);
    el.click();
  };
  return { open, beside, add, adopt, pick, busy };
};
