import { config } from "../brain/config";
import type { Row } from "./csv";
import type { Option } from "./columns";
import { isDate } from "../text/dates";
import { COMMENT_STATUS } from "../docs/comments";
import { EVERY, REFUNDS, SUBSCRIPTION_STATUS, wrongWithExpense, wrongWithSubscription } from "../money/money";
import { isScreen } from "../text/address";
import { type Check, COMMENTS, COMPANIES, DEALS, EXPENSES, FOLLOW_UPS, human, INTERACTIONS, SUBSCRIPTIONS, type Table, VIEWS } from "./tables";

// What scripts/validate.py refuses in the cells of a table, refused before it is written. tests/listed.test.ts compares both.

const capital = (v: string) => v.replace(/^./, (x) => x.toUpperCase());
const plain = (vs: readonly string[]): Option[] => vs.map((v) => ({ v, t: capital(v) }));
// The closed lists of the tables that columns.ts does not know.
export const listOf = (table: Table, col: string): Option[] | null => {
  if (table === EXPENSES && col === "refund") return REFUNDS.filter((r) => r.id).map((r) => ({ v: r.id, t: r.t }));
  if (table === EXPENSES && col === "receipt") return [{ v: "yes", t: "We have it" }, { v: "missing", t: "It is missing" }];
  if (table === EXPENSES && col === "paid_by") return [{ v: "company", t: "The company" }, ...config().people.map((p) => ({ v: p.id, t: p.name }))];
  if (table === SUBSCRIPTIONS && col === "every") return plain(EVERY);
  if (table === SUBSCRIPTIONS && col === "status") return plain(SUBSCRIPTION_STATUS);
  if (table === COMMENTS && col === "status") return Object.entries(COMMENT_STATUS).map(([v, t]) => ({ v, t }));
  return null;
};

// The words of Settings for a company are offered, and any other one is as good.
const FREE = (table: Table, col: string) => table === COMPANIES && col === "type";

const NEEDED = new Map<Table, string[]>([
  [INTERACTIONS, ["date", "channel", "direction", "by"]],
  [FOLLOW_UPS, ["due", "owner", "status"]],
  [DEALS, ["stage", "owner", "opened"]],
  [EXPENSES, ["date", "paid_by", "receipt"]],
  [SUBSCRIPTIONS, ["status", "owner"]],
  [COMMENTS, ["date", "status"]],
  [VIEWS, ["name", "link"]],
]);
const DAYS = /^(date|due|opened|next_date|closed)$/;
const OWN = new Map<Table, (r: Row) => string | null>([[EXPENSES, wrongWithExpense], [SUBSCRIPTIONS, wrongWithSubscription], [VIEWS, (r) => (isScreen(r.link) ? null : "The link of a view starts with #/app.")]]);

// The check of a table with its lists and its days. Something that was already wrong does not stop another change of the row.
export const withLists = (table: Table, check: Check | undefined, optionsOf: (table: Table, col: string) => Option[] | null): Check => (row, was) => {
  const old = !!was?.[table.cols[0]];
  for (const c of table.cols) {
    const v = row[c]?.trim() ?? "";
    if (old && v === (was[c]?.trim() ?? "")) continue;
    const name = capital(human(c));
    if (!v && NEEDED.get(table)?.includes(c)) return `${c === "by" ? "Say who it was" : `${name} cannot be empty`}.`;
    if (!v) continue;
    if (DAYS.test(c) && !isDate(v)) return `${name} is not a day ("${v}").`;
    const options = optionsOf(table, c);
    if (options && !FREE(table, c) && !options.some((o) => o.v === v) && !(c === "by" && v === "agent")) return `${name} cannot be "${v}". It can be ${options.map((o) => o.t).join(", ")}.`;
  }
  const own = OWN.get(table);
  const wrong = own?.(row) ?? null;
  return wrong && !(old && own!(was) === wrong) ? wrong : check?.(row, was) ?? null;
};
