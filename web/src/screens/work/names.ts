import type { Found } from "../../lib/text/search";
import { HELPER, titled } from "./helpers";
import { alive, parseRoutines } from "./routines";

// The routines, the agents and the skills by their name, for Ctrl K. Only names, so nothing else has to be read.
export const routineNames = (tree: { path: string }[], text: string | null | undefined): Found[] => [
  ...alive(parseRoutines(text ?? "") ?? []).map((r): Found => ({ kind: "Routine", title: r.name, sub: r.purpose, href: `#/app/routines?open=${r.id}` })),
  ...tree.flatMap(({ path }): Found[] => {
    const m = path.match(HELPER);
    if (!m) return [];
    const skill = !m[1];
    const id = m[1] ?? m[2];
    return [{ kind: skill ? "Skill" : "Agent", title: titled(id), sub: skill ? `/${id}` : id, href: `#/app/routines?tab=${skill ? "skills" : "agents"}&open=${id}` }];
  }),
];
