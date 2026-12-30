import React from "react";
import { safeHref } from "../../lib/text/address";
import { resolveLink } from "../../lib/docs/docs";
import { fileHref, useBrain } from "../../store";

// A link of a document. The relative ones move inside the app, and one whose text is a path reads as the title it leads to.
const looksLikePath = (t: string) => t.includes("/") && /\.md(#.*)?$/.test(t.trim());
const onlyText = (c: React.ReactNode): string | null => (typeof c === "string" ? c : Array.isArray(c) && c.length === 1 && typeof c[0] === "string" ? c[0] : null);

export const DocLink: React.FC<{ href?: string; from: string; children?: React.ReactNode }> = ({ href, from, children }) => {
  const { titleFor } = useBrain();
  // "#prices" is a heading of this same document.
  const to = href?.startsWith("#") ? { path: from, hash: href.slice(1) } : href ? resolveLink(from, href) : null;
  if (!to && !safeHref(href)) return <span title="This link cannot be opened from here">{children}</span>;
  if (!to) return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
  const text = onlyText(children);
  return text && looksLikePath(text) ? <a href={fileHref(to.path, to.hash)} title={text}>{titleFor(to.path)}</a> : <a href={fileHref(to.path, to.hash)}>{children}</a>;
};
