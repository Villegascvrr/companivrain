// What the screens of meetings, numbers and learnings work out, apart from what they draw.
import { memberName, team } from "../lib/brain/config";
import type { Crm } from "../lib/crm/crm";
import { isOpenDeal } from "../lib/crm/deals";
import { plainText, splitFront } from "../lib/docs/docs";
import { kindName } from "../lib/crm/followUps";
import { funnelOf } from "../lib/crm/funnel";
import { channelName } from "../lib/crm/interactions";
import { companyById } from "../lib/tables/lookup";
import type { opNote } from "../lib/meetings/meetings";
import { contactedOf, percent, type Rate, splitBy } from "../lib/gtm/metrics";
import { isUnknown, readNumber } from "../lib/tables/parse";
import { pendingOf } from "../lib/crm/pending";
import { Conflict, type Op } from "../lib/github/saver";

// The way back of something written in the notes: the file as it was, unless somebody has changed it since.
export const undoOf = (op: ReturnType<typeof opNote>, was: string): Op => {
  const written = op.apply(was);
  return {
    path: op.path,
    label: "take back the notes",
    apply: (text) => {
      if (text !== written) throw new Conflict("That meeting has changed since. Edit the document to take it back.");
      return was;
    },
  };
};

// The goal is the first bold sentence under "The goal" in goals.md. "Today: 4" in it is how far we are.
// `counted` is the number of deals that were won, when it is the tool who counts.
export const goalOf = (text: string, counted?: number) => {
  const said = splitFront(text).body.match(/^##\s+(?:the\s+)?goal\s*\n+([\s\S]*?)(?=\n#|$(?![\s\S]))/im)?.[1];
  const bold = said?.match(/\*\*([\s\S]+?)\*\*/)?.[1];
  if (!bold) return null;
  const sentence = plainText(bold);
  const number = (m: RegExpMatchArray | null) => {
    const n = m && readNumber(m[1]);
    return n?.ok ? n.value : null;
  };
  const now = counted ?? number(sentence.match(/\btoday:\s*(\d[\d.,]*\d|\d)/i));
  const target = number(sentence.match(/(\d[\d.,]*\d|\d)/));
  return { text: sentence.replace(/\s*\btoday:.*$/i, ""), now, target: now !== null && target ? target : null };
};

// ---------- What the numbers say ----------
export type Finding = { id: string; kind: "works" | "fails" | "bottleneck" | "who" | "data"; title: string; figure: string; detail?: string; rate?: Rate; href: string };
const FEW = 5; // Fewer companies than this are not even a hint.
export const findingsOf = (crm: Crm, day: string): Finding[] => {
  const out: Finding[] = [];
  const old = contactedOf(crm, day).filter((c) => c.mature);
  const ways: [string, string, (id: string, channel: string) => string][] = [
    ["channel", "first contact by", (_, channel) => channelName(channel)],
    ["country", "country", (id) => companyById(crm, id)?.country ?? ""],
    ["source", "source", (id) => companyById(crm, id)?.source ?? ""],
  ];
  for (const [col, name, keyOf] of ways) {
    const rows = splitBy(old, (c) => keyOf(c.company_id, c.channel)).filter((r) => r.n >= FEW && r.key !== "no data").sort((a, b) => b.answered.p! - a.answered.p!);
    if (rows.length < 2 || rows[0].answered.p === rows[rows.length - 1].answered.p) continue;
    const say = (kind: "works" | "fails", r: (typeof rows)[number], how: string) => out.push({ id: `${kind}-${col}`, kind, title: `The ${name} that answers ${how}: ${r.key}`, figure: `${percent(r.answered.p)} (${r.answered.k} of ${r.answered.n})`, rate: r.answered, href: `#/app/numbers?by=${col}` });
    say("works", rows[0], "most");
    say("fails", rows[rows.length - 1], "least");
  }
  const steps = funnelOf(crm.deals, day).rows.filter((r) => r.pass !== null && r.pass < 100 && r.reached >= FEW);
  const worst = [...steps].sort((a, b) => a.pass! - b.pass!)[0];
  if (worst) out.push({ id: "stage", kind: "bottleneck", title: `"${worst.name}" is the stage that fewest deals get past`, figure: `${worst.pass}% of ${worst.reached}`, detail: `${worst.now.length} there now.`, href: "#/app/pipeline?v=funnel" });
  for (const p of team()) {
    const g = [...pendingOf(crm.followUps, p.id, day).byKind].sort((a, b) => b.bySlot.overdue.length - a.bySlot.overdue.length)[0];
    if (g?.bySlot.overdue.length) out.push({ id: `pending-${p.id}`, kind: "bottleneck", title: `What piles up for ${memberName(p.id)} is "${kindName(g.kind)}"`, figure: `${g.bySlot.overdue.length} overdue of ${g.items.length}`, href: `#/app/todo?of=${p.id}&kind=${g.kind}` });
  }
  const open = crm.deals.filter(isOpenDeal);
  const countries = new Map<string, number>();
  for (const d of open) {
    const c = companyById(crm, d.company_id)?.country || "no country";
    countries.set(c, (countries.get(c) ?? 0) + 1);
  }
  if (open.length) out.push({ id: "countries", kind: "who", title: "Open deals by country", figure: [...countries].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([c, n]) => `${c} ${n}`).join(" · "), href: "#/app/pipeline" });
  const gaps: [string, number, number][] = [
    ["Companies without a fit", crm.companies.filter((c) => !c.fit).length, crm.companies.length],
    ["People with neither an email nor a phone", crm.people.filter((p) => !p.email && !p.phone).length, crm.people.length],
    ["Open deals without who decides", open.filter((d) => isUnknown(d.decision_maker)).length, open.length],
  ];
  for (const [title, n, of] of gaps) if (n) out.push({ id: title, kind: "data", title, figure: `${percent(n / of)} (${n} of ${of})`, href: "#/app/numbers" });
  return out;
};
