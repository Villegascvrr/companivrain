import { useMemo } from "react";
import { member, team } from "../../lib/brain/config";
import { useCrm } from "../../lib/crm/crm";
import { today } from "../../lib/text/dates";
import { CHANGES_PATH, changesIn, notAnswered, proposalsOf } from "../../lib/docs/learnings";
import { draftsOf, unanswered } from "../../lib/gtm/messages";
import { withoutReceipt } from "../../lib/money/money";
import { pendingOf } from "../../lib/crm/pending";
import { DECISIONS, EXPENSES, INBOX } from "../../lib/tables/tables";
import { useFile, useTable } from "../../lib/screen/useFile";
import { askOf } from "../../screens/work/campaigns";
import { useRoutineCount } from "../../screens/work/useRoutines";
import { useCampaigns } from "../../screens/work/useCampaigns";

// The numbers of the sidebar, only where somebody has to do something. Each one is what waits on that page, worked out with the functions of the page,
// and it says in words what it counts.
export type SideCount = { n: number; late: boolean; says: string };

const some = (n: number, one: string, many: string) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
const count = (parts: string[][], n: number, late = false, whose = ""): SideCount => ({ n, late, says: parts.flat().join(", ") + whose });

export const useSideCounts = (me: string): Record<string, SideCount | null> => {
  const crm = useCrm();
  const campaigns = useCampaigns();
  const changes = useFile(CHANGES_PATH);
  const answered = useTable(DECISIONS.path);
  const expenses = useTable(EXPENSES.path);
  const inbox = useTable(INBOX.path);
  const routines = useRoutineCount();
  const day = today();

  const sales = useMemo(() => {
    if (!crm || !me) return null;
    const whose = team().length > 1 ? `, for ${member(me)?.name.split(" ")[0] ?? "you"}` : "";
    const { overdue, today: now } = pendingOf(crm.followUps, me, day).n;
    const drafts = draftsOf(crm, day).length;
    const waiting = unanswered(crm, day).length;
    return {
      todo: count([some(overdue, "late", "late"), some(now, "for today", "for today")], overdue + now, overdue > 0, whose),
      messages: count([some(drafts, "written and not sent", "written and not sent"), some(waiting, "came in without an answer", "came in without an answer")], drafts + waiting),
    };
  }, [crm, me, day]);
  const learnings = useMemo(() => {
    if (!crm || !answered) return null;
    const n = notAnswered(proposalsOf(crm, day, changes), answered, crm).length + changesIn(answered).filter((r) => r.decision === "proposed").length;
    return count([some(n, "thing to decide", "things to decide")], n);
  }, [crm, answered, day, changes]);
  const waiting = useMemo(() => {
    if (!campaigns) return null;
    const n = campaigns.campaigns.filter((c) => c.phase === "running").reduce((s, c) => s + c.rows.filter((r) => askOf(c, r)).length, 0);
    return count([some(n, "text waits for a yes", "texts wait for a yes")], n);
  }, [campaigns]);
  const money = useMemo(() => {
    if (!expenses) return null;
    const asked = (inbox ?? []).filter((r) => r.status === "asked" && r.by === me).length;
    const receipts = withoutReceipt(expenses).length;
    return count([some(asked, "question about a receipt that you sent", "questions about receipts that you sent"), some(receipts, "receipt missing", "receipts missing")], asked + receipts);
  }, [expenses, inbox, me]);
  const runs = routines && count([some(routines.n, "thing to look at, yours or with no owner", "things to look at, yours or with no owner")], routines.n, routines.late);
  return { ...sales, learnings, campaigns: waiting, money, routines: runs };
};
