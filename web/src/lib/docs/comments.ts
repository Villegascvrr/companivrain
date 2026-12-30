import type { Row } from "../tables/csv";
import { today } from "../text/dates";
import { Conflict, type Op } from "../github/saver";
import { COMMENTS, oneLine, opAdd, opEdit } from "../tables/tables";

// crm/comments.csv: something that somebody corrects or explains from the app, about a row (C0001, D0004) or a file, with the
// words it is about. The agent applies it in the brain and closes it. Nothing is deleted.

export const COMMENT_STATUS: Record<string, string> = { open: "Open", done: "Done", dropped: "Dropped" };
export const newComment = (where: string, quote: string, comment: string, by: string): Row => ({ date: today(), by, where, quote: oneLine(quote), comment: oneLine(comment), status: "open" });
export const opNewComment = (row: Row): Op => {
  if (!row.comment) throw new Conflict("The comment is empty.");
  return opAdd(COMMENTS, row, `comment about ${row.where}`);
};
export const opCloseComment = (c: Row, status: "done" | "dropped"): Op => opEdit(COMMENTS, c, { status }, `close the comment ${c.comment_id}`);
export const commentsOn = (all: Row[], where: string) => all.filter((c) => c.where === where);
export const opReopenComment = (c: Row): Op => opEdit(COMMENTS, { ...c, status: "dropped" }, { status: "open" }, `open the comment ${c.comment_id} again`);
