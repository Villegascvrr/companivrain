import React from "react";
import { mailHref } from "../../lib/text/address";
import { DocLink } from "./DocLink";
import { Markdown } from "./Markdown";

// One line of Markdown (bold, italics, code, strikethrough, links and <br>) without the whole engine, for lists with many
// rows. Whatever is more than a line goes to the engine.
const TOKEN = /\[((?:[^[\]]|\[[^\]]*\])*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\*\*(.+?)\*\*|~~(.+?)~~|`([^`]+)`|(?<![*\w])\*(?!\s)([^*]+?)\*(?!\w)|<br\s*\/?>|https?:\/\/[^\s<>)\]]*[^\s<>)\].,;:!?"*_~]|(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?![\w-])/gi;
const MORE = /\n|<(?!br\s*\/?>)[a-z/!]|^\s*([-*+>#]|\d+\.)\s|\\/i;

const inline = (t: string, from: string, k = "k"): React.ReactNode[] => {
  const out: React.ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of t.matchAll(TOKEN)) {
    if (m.index > last) out.push(t.slice(last, m.index));
    const key = `${k}${n++}`;
    if (m[1] !== undefined) out.push(<DocLink key={key} href={m[2]} from={from}>{inline(m[1], from, key)}</DocLink>);
    else if (m[3] !== undefined) out.push(<strong key={key}>{inline(m[3], from, key)}</strong>);
    else if (m[4] !== undefined) out.push(<del key={key}>{inline(m[4], from, key)}</del>);
    else if (m[5] !== undefined) out.push(<code key={key}>{m[5]}</code>);
    else if (m[6] !== undefined) out.push(<em key={key}>{inline(m[6], from, key)}</em>);
    else if (m[0].startsWith("<")) out.push(<br key={key} />);
    else if (!/^https?:/i.test(m[0])) out.push(<a key={key} href={mailHref(m[0])}>{m[0]}</a>);
    else out.push(<a key={key} href={m[0]} target="_blank" rel="noreferrer">{m[0]}</a>);
    last = m.index + m[0].length;
  }
  if (last < t.length) out.push(t.slice(last));
  return out;
};

export const MdLine: React.FC<{ text: string; from: string }> = ({ text, from }) => (MORE.test(text) ? <Markdown text={text} from={from} /> : <div className="md"><p>{inline(text, from)}</p></div>);
