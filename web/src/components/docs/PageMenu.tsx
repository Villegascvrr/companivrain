import React, { useState } from "react";
import { Archive, ArchiveRestore, Copy, CopyPlus, Download, Ellipsis, FolderInput, LayoutTemplate, Link2, Pencil, Printer } from "lucide-react";
import { quoted, splitFront } from "../../lib/docs/docs";
import { download } from "../../lib/docs/files";
import { tableAsText } from "../../lib/tables/csv";
import { placeOf, relocated, whyFixed } from "../../lib/docs/pages";
import { asTemplate, isTemplate } from "../../lib/docs/templates";
import { fileHref, useBrain } from "../../store";
import { type Entry, MenuButton } from "../base/Menu";
import { MovePage } from "./MovePage";
import { toast } from "../base/Toast";
import { usePages } from "./usePages";
import { Ico } from "../base/ui";

export const copyLink = async (path: string, hash?: string) => {
  const url = `${location.href.split("#")[0]}${fileHref(path, hash)}`;
  await navigator.clipboard.writeText(url).then(() => toast(hash ? `The link to "${hash}" is copied` : "The link is copied"), () => toast(url));
};
// The text goes twice, as it is written and with its format, so Word or a mail gets headings and tables, and a chat with an
// agent gets the Markdown.
const copyText = async (text: string) => {
  const md = splitFront(text).body.trim();
  const seen = document.querySelector("main .doc-view .doc-text .md")?.cloneNode(true) as HTMLElement | undefined;
  seen?.querySelectorAll("button, .no-print").forEach((b) => b.remove());
  const done = () => toast("The text is copied");
  try {
    if (!seen || typeof ClipboardItem === "undefined") throw new Error("plain");
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([md], { type: "text/plain" }), "text/html": new Blob([seen.innerHTML], { type: "text/html" }) })]);
    done();
  } catch {
    await navigator.clipboard.writeText(md).then(done, () => toast("This browser does not let the app copy. Select the text and copy it."));
  }
};

// "...": what can be done with a page as a whole. `text` is there when the page is open, and then it can be copied and taken away.
export const PageMenu: React.FC<{ path: string; text?: string; more?: Entry[]; className?: string }> = ({ path, text, more = [], className = "" }) => {
  const { titleFor, me } = useBrain();
  const pages = usePages();
  const [moving, setMoving] = useState<"title" | "folder" | null>(null);
  const title = titleFor(path);
  const page = path.endsWith(".md");
  const fixed = whyFixed(path);
  const old = path.startsWith("archive/");
  const file = path.split("/").pop()!;
  const items = (): Entry[] => [
    { t: "Copy the link", i: Link2, run: () => void copyLink(path) },
    ...(text === undefined ? [] : ([
      ...(page ? [{ t: "Copy the text", i: Copy, run: () => void copyText(text) }] : []),
      { t: `Download as ${page ? "Markdown" : "CSV"}`, i: Download, run: () => download(file, page ? text : tableAsText(text)) },
      ...(page ? [{ t: "Print or save as PDF", i: Printer, run: () => setTimeout(() => window.print(), 50) }] : []),
    ] as Entry[])),
    ...more,
    ...(!page ? [] : fixed ? (["-", { title: "It stays where it is: the skills look for it by its name" }] as Entry[]) : ([
      "-",
      ...(old ? [{ t: "Bring it back", i: ArchiveRestore, run: () => void pages.restore(path) }] : [
        { t: "Rename", i: Pencil, run: () => setMoving("title") },
        { t: "Move to another folder", i: FolderInput, run: () => setMoving("folder") },
      ]),
    ] as Entry[])),
    ...(page && text !== undefined && !old && !isTemplate(path) && !/^(campaigns|meetings)\//.test(path) ? ([
      ...(fixed ? ["-"] : []),
      { t: "Duplicate", i: CopyPlus, run: () => {
        const folder = path.includes("/") ? path.split("/").slice(0, -1).join("/") : "notes";
        const to = placeOf(`${title} copy`, folder);
        void pages.make(to, relocated(pages.stamp(text), path, to).replace(/^title:.*$/m, () => `title: ${quoted(`${title} copy`)}`).replace(/^#[ \t]+(.+)$/m, "# $1 copy"), `duplicate "${title}"`, `This is the copy of "${title}"`, "edit");
      } },
      { t: "Use it as a template", i: LayoutTemplate, run: () => { const t = asTemplate(path, text, me); void pages.make(t.path, t.text, `template from "${title}"`, "It is a template now. Create offers it", "read"); } },
    ] as Entry[]) : []),
    ...(page && !fixed && !old ? (["-", { t: "Archive", i: Archive, bad: true, run: () => void pages.archive(path) }] as Entry[]) : []),
  ];
  return (
    <>
      <MenuButton label={`More for "${title}"`} items={items} className={`page-more ${className}`} side="right"><Ico i={Ellipsis} /></MenuButton>
      {moving && <MovePage path={path} first={moving} onClose={() => setMoving(null)} />}
    </>
  );
};
