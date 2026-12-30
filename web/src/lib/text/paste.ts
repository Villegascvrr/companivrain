import type { Editor, JSONContent } from "@tiptap/core";
import type { MarkdownManager } from "@tiptap/markdown";
import { prepare } from "../docs/blockEditor";
import { splitFront } from "../docs/docs";

// What is pasted. Text that comes from an editor of code, a terminal or an agent has its marks as letters ("## Title",
// "- one"), and here it goes in with its formatting.

const LINES: RegExp[] = [/^#{1,6}\s+\S/, /^\s{0,3}>\s/, /^(```|~~~)/, /^\s*[-*+]\s+\[[ xX]\]\s/, /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/];
const INSIDE = /\*\*[^*\s][^*\n]*\*\*|!?\[[^\]\n]*\]\([^)\s]+\)|(^|\s)`[^`\n]+`/;
export const looksLikeMarkdown = (text: string): boolean => {
  const lines = text.split(/\r?\n/);
  if (lines.some((l) => LINES.some((r) => r.test(l)))) return true;
  // One line with a dash can be anything. Two of them are a list.
  const points = lines.filter((l) => /^\s*([-*+]|\d{1,3}[.)])\s+\S/.test(l)).length;
  return points > 1 || INSIDE.test(text);
};
// Does the formatted version say more than the letters? An editor of code sends its colours, and nothing else.
export const hasFormat = (html: string) => /<(h[1-6]|ul|ol|table|strong|b|em|i|a|blockquote|img|pre|code|u|s)\b/i.test(html);

export const blocksOf = (m: MarkdownManager, text: string): JSONContent[] => prepare(m, splitFront(text.replace(/\r\n?/g, "\n")).body).content;

// True if it was Markdown and it is already in the document.
export const pasteMarkdown = (editor: Editor, text: string): boolean => {
  if (!looksLikeMarkdown(text)) return false;
  let content: JSONContent[];
  try {
    content = blocksOf(editor.storage.markdown.manager, text);
  } catch {
    return false;
  }
  if (!content.length) return false;
  // One line goes where the cursor is, and does not cut its paragraph.
  const only = content.length === 1 && content[0].type === "paragraph" ? content[0].content ?? [] : null;
  editor.chain().focus().insertContent(only ?? content).scrollIntoView().run();
  return true;
};
