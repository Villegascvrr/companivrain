import { useEffect, useMemo, useState } from "react";
import { useBrain } from "../../store";
import { useCrm } from "../crm/crm";
import type { Row } from "../tables/csv";
import { GUARD_PATH, guard, notChecked, parseRules, type Problem, type Rule } from "./guard";
import { aboutPerson, filesOf, type For } from "./guardAbout";
import { useRetry } from "../screen/useFile";

// The rules for messages of this brain, or null while they are read. If they cannot be read, or are not there, there is one that
// stops everything and says so: a message that nobody has checked must not look like one that is right. With the pages whose figures they know, like the prices.
export const useGuardFile = (): { rules: Rule[]; pages: Record<string, string> } | null => {
  const { read, blobOf, stamp, sha } = useBrain();
  const { attempt, again } = useRetry();
  const at = stamp(GUARD_PATH);
  const [found, setFound] = useState<{ rules: Rule[]; pages: Record<string, string> } | null>(null);
  useEffect(() => {
    if (!sha) return;
    let alive = true;
    const load = async () => {
      const rules = parseRules(blobOf(GUARD_PATH) ? await read(GUARD_PATH) : "");
      const pages = await Promise.all(filesOf(rules).filter((p) => blobOf(p)).map(async (p) => [p, await read(p)] as const));
      return { rules, pages: Object.fromEntries(pages) };
    };
    let stop = () => {};
    load().then((r) => alive && setFound(r), () => alive && (setFound({ rules: [notChecked()], pages: {} }), (stop = again())));
    return () => {
      alive = false;
      stop();
    };
  }, [at, !!sha, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  return found;
};

export type Check = (text: string, channel: string, to?: For) => Problem[];
// Until the rules and what we know of people are here.
export const NOT_YET: Check = () => [{ id: "not-checked", level: "block", found: "the rules for messages are still being read", why: "This has not been checked yet." }];
// Only what has been checked passes. Nothing written is nothing to say.
export const passes = (text: string, check: Check | null, problems: Problem[]) => !!check && !!text.trim() && !problems.length;
// The check that every place where a message is written uses, with all we know of whoever gets it. Null while it is read.
export const useGuard = (): Check | null => {
  const file = useGuardFile();
  const crm = useCrm();
  return useMemo(() => {
    if (!file || !crm) return null;
    const list = new Map<string, Row>(crm.never.map((r) => [(r.address ?? "").toLowerCase(), r]));
    let last: { key: string; about: ReturnType<typeof aboutPerson> } | null = null; // the same person, at every letter
    return (text, channel, to = {}) => {
      const key = [to.person, to.company, to.draft].join("|");
      if (last?.key !== key) last = { key, about: aboutPerson(crm, to, file.rules, list, file.pages) };
      return guard(text, channel, file.rules, last.about);
    };
  }, [file, crm]);
};
