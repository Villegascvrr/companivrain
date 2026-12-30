import type { Crm } from "../crm/crm";
import type { Row } from "../tables/csv";
import { isDate, readable } from "../text/dates";
import { dealAfterSending, isOpenDeal, opDeal } from "../crm/deals";
import { clean, isOpen, opFollowUps, opNewFollowUp, opUndoFollowUps, opUndoNewFollowUp } from "../crm/followUps";
import { channelName, newInteraction, type NewInteraction, opDiscardDraft, opNewInteraction, opRestoreDraft, opSent, opUndoInteraction, opUnsent, toCell } from "../crm/interactions";
import { ofCompany } from "../tables/lookup";
import type { Op } from "../github/saver";

// "It went out", the same from every page: the queue, Messages, Today and the page of a company.

export type Change = { ops: Op[]; undo: Op[]; says: string };

// The follow-ups that a message settles: the ones of that company that ask to send or answer something and whose day has
// come. A call that is due is still a call.
const TO_SEND = /\b(send|write|written|answer|reply|resend|remind|email|message|tell)\b/i;
export const askedFor = (crm: Crm, draft: Row, day: string): Row[] =>
  draft.company_id ? ofCompany(crm.followUps, draft.company_id).filter((f) => f.status === "open" && isOpen(f) && ((!!draft.interaction_id && f.source === draft.interaction_id) || (f.due <= day && (f.kind === "email" || TO_SEND.test(f.what)) && !/^(call|ring|phone)\b/i.test(f.what)))) : [];
// The deal that a message moves: the only open one, or the one whose step asks for it.
const dealOf = (crm: Crm, id: string) => {
  const open = id ? ofCompany(crm.deals, id).filter(isOpenDeal) : [];
  return open.find((d) => d.their_move === "us" && TO_SEND.test(d.next_step)) ?? open[0];
};

// It is marked as sent, the follow-ups that asked for it are done, and the deal waits for them until the day of the reminder.
// Without a deal, the reminder is a follow-up of its own.
export const sendingOf = (crm: Crm, draft: Row, me: string, remind: string | null, closing: Row[] = []): Change => goneOut(crm, draft, me, remind, closing, { op: opSent(draft, crm.interactions), undo: opUnsent(draft, crm.interactions), says: "Marked as sent" });
// The same for a message that was written and sent in one go, so it was never a draft.
export const sentOf = (crm: Crm, m: NewInteraction, me: string, remind: string | null, closing: Row[] = []): Change => {
  const row = newInteraction({ ...m, direction: "out", summary: toCell(m.summary) }, me);
  return goneOut(crm, row, me, remind, closing, { op: opNewInteraction(row), undo: opUndoInteraction(row), says: "Noted as sent" });
};
const goneOut = (crm: Crm, draft: Row, me: string, remind: string | null, closing: Row[], first: { op: Op; undo: Op; says: string }): Change => {
  const ops: Op[] = [first.op];
  const undo: Op[] = [first.undo];
  const done = closing.map((before) => ({ before, changes: { status: "done" } }));
  if (done.length) {
    ops.push(opFollowUps(done, done.length === 1 ? "done, the message went out" : `${done.length} follow-ups done, the message went out`));
    undo.push(opUndoFollowUps(done));
  }
  const deal = dealOf(crm, draft.company_id);
  if (deal) {
    const changes = dealAfterSending(channelName(draft.channel).toLowerCase(), remind);
    ops.push(opDeal(deal, changes));
    undo.push(opDeal({ ...deal, ...changes }, Object.fromEntries(Object.keys(changes).map((k) => [k, deal[k] ?? ""]))));
  } else if (remind) {
    const next = clean({ due: remind, owner: me, company_id: draft.company_id, what: "Write again if there is no answer", kind: "email", status: "waiting", source: draft.interaction_id ?? `${draft.channel} of ${draft.date}` });
    ops.push(opNewFollowUp(next));
    undo.push(opUndoNewFollowUp(next));
  }
  const day = isDate(remind ?? "") ? readable(remind!, { weekday: "short", day: "numeric", month: "short" }) : "";
  return { ops, undo, says: [first.says, done.length > 0 && (done.length === 1 ? "its follow-up is done" : `${done.length} follow-ups are done`), deal && "the deal waits for them", day && `reminder on ${day}`].filter(Boolean).join(" · ") };
};
export const discardOf = (draft: Row): Change => ({ ops: [opDiscardDraft(draft)], undo: [opRestoreDraft(draft)], says: "Discarded. It is not going out" });
