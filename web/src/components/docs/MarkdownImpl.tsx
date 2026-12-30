import React, { useId, useMemo } from "react";
import type { Element } from "hast";
import { Link2 } from "lucide-react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { SCHEMES } from "../../lib/text/address";
import { marks, notices } from "../../lib/docs/reading";
import { DocLink } from "./DocLink";
import type { Live } from "./Markdown";
import { RepoPicture } from "./RepoPicture";
import { Ico } from "../base/ui";

// The HTML of a text goes through a filter that lets only formatting pass. The token is in this browser.
const schema = { ...defaultSchema, tagNames: [...(defaultSchema.tagNames ?? []), "u", "mark"], protocols: { ...defaultSchema.protocols, href: SCHEMES } };

// A picture of another site tells that site who opened the document and when, and its address can carry something out. The page
// cannot load it (vite.config.ts), so there is a link and the person decides.
const Outside: React.FC<{ src: string; alt?: string }> = ({ src, alt }) => (
  <a className="small" href={src} target="_blank" rel="noopener noreferrer">{alt ? `${alt}. ` : ""}Open the picture at {new URL(src).host}</a>
);

const lineOf = (node?: Element) => node?.position?.start.line ?? 0;
const textOf = (n: Element): string => n.children.map((c) => (c.type === "text" ? c.value : c.type === "element" ? textOf(c) : "")).join("");
const isBox = (c: React.ReactNode): c is React.ReactElement => React.isValidElement(c) && c.type === "input";

// The pieces that change with what the document lets do.
const live = (l: Live): Components => {
  const heading = (Tag: "h1" | "h2" | "h3" | "h4") =>
    function Heading({ node, children, ...rest }: { node?: Element; children?: React.ReactNode }) {
      const words = node ? textOf(node).trim() : "";
      return (
        <Tag {...rest}>
          {children}
          {l.onHeading && words && Tag !== "h1" && <button type="button" className="heading-link no-print" title="Copy the link to this part" aria-label={`Copy the link to "${words}"`} onClick={() => l.onHeading!(words)}><Ico i={Link2} size={15} /></button>}
        </Tag>
      );
    };
  return {
    h1: heading("h1"), h2: heading("h2"), h3: heading("h3"), h4: heading("h4"),
    li: function Item({ node, children, className, ...rest }) {
      const id = useId();
      if (!className?.includes("task-list-item")) return <li className={className} {...rest}>{children}</li>;
      const line = lineOf(node);
      // The box is either straight in the item, or in its first paragraph.
      const all = React.Children.toArray(children).filter((c) => c !== "\n");
      const p = !isBox(all[0]) && React.isValidElement<{ children?: React.ReactNode }>(all[0]) ? React.Children.toArray(all[0].props.children) : null;
      const inside = (p ? [...p, ...all.slice(1)] : all).filter((c) => !isBox(c));
      const k = inside.findIndex((c) => React.isValidElement(c) && typeof c.type === "string" && /^(ul|ol|p|div|pre|blockquote)$/.test(c.type));
      const [text, below] = k < 0 ? [inside, []] : [inside.slice(0, k), inside.slice(k)];
      const box = (p ?? all).find(isBox) as React.ReactElement<{ checked?: boolean }> | undefined;
      const done = !!box?.props.checked;
      return (
        <li className={`task ${done ? "done" : ""}`}>
          <div className="task-line">
            <label className="task-box"><input type="checkbox" checked={done} disabled={!l.onTick || !line} onChange={(e) => l.onTick?.(line, e.target.checked)} aria-labelledby={id} /></label>
            <span id={id} className="task-text">{text}</span>
            {line > 0 && l.beside?.(line)}
          </div>
          {below}
        </li>
      );
    },
    mark: ({ node, children }) => {
      const id = node?.properties.dataComment as string | undefined;
      if (!id || !l.onQuote) return <mark>{children}</mark>;
      const open = (e: React.SyntheticEvent<HTMLElement>) => l.onQuote!(id, e.currentTarget.getBoundingClientRect());
      return <mark className="corrected" role="button" tabIndex={0} title="Somebody has corrected this. See what they said" onClick={open} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(e); } }}>{children}</mark>;
    },
  };
};
const STILL: Live = {};

const MarkdownImpl: React.FC<{ text: string; from: string; live?: Live }> = ({ text, from, live: l = STILL }) => {
  const quotes = l.quotes?.map((q) => `${q.id} ${q.quote}`).join("\n") ?? "";
  // The plugins change only when the corrections do, and the pieces are the same functions from one render to the next, or each
  // box would be made again and lose the focus.
  const now = React.useRef(l);
  now.current = l;
  const has = `${!!l.onTick}${!!l.onHeading}${!!l.onQuote}`;
  const rehype = useMemo(() => [rehypeRaw, [rehypeSanitize, schema], notices, marks(now.current.quotes ?? [])] as NonNullable<React.ComponentProps<typeof ReactMarkdown>["rehypePlugins"]>, [quotes]); // eslint-disable-line react-hooks/exhaustive-deps
  const components = useMemo<Components>(() => ({
    a: ({ href, children }) => <DocLink href={href} from={from}>{children}</DocLink>,
    table: ({ children }) => <div className="table-wrap"><table>{children}</table></div>,
    img: ({ src, alt, title, width }) => (/^https?:/.test(src ?? "") && URL.canParse(src!) ? <Outside src={src!} alt={alt} /> : src ? <RepoPicture src={src} alt={alt} title={title} width={width} from={from} /> : <span className="muted">{alt}</span>),
    ...live({
      onTick: now.current.onTick && ((n, done) => now.current.onTick?.(n, done)),
      beside: (n) => now.current.beside?.(n),
      onQuote: now.current.onQuote && ((id, at) => now.current.onQuote?.(id, at)),
      onHeading: now.current.onHeading && ((t) => now.current.onHeading?.(t)),
    }),
  }), [from, has]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={rehype} components={components}>{text}</ReactMarkdown>
    </div>
  );
};
export default MarkdownImpl;
