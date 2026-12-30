import { useMemo } from "react";
import { useCrm } from "../../lib/crm/crm";
import { type Row, parseRows } from "../../lib/tables/csv";
import { useBrain } from "../../store";
import { readCampaign, stoppedBy } from "./campaigns";
import type { Queued } from "./campaignLists";
import { useTexts } from "./useTexts";

// What the rest of the app needs to know of the campaigns, without reading all of them.

const NONE: Queued[] = [];
// Every row of every queue, for the searches.
export const useQueued = (): Queued[] => {
  const { files } = useBrain();
  const paths = useMemo(() => files.map((f) => f.path).filter((p) => /^campaigns\/[^/]+\/queue\.csv$/.test(p)), [files]);
  const texts = useTexts(paths);
  return useMemo(() => (texts ? Object.entries(texts).flatMap(([path, text]) => parseRows(text).map((row) => ({ id: path.split("/")[1], row }))) : NONE), [texts]);
};

// Who of these addresses is on the list of people we do not write to, with the reason.
export const useDoNotWrite = () => {
  const rows = useCrm()?.never; // with the rest of the CRM, so a screen that has it has this too
  const never = useMemo(() => new Map((rows ?? []).map((r) => [(r.address ?? "").toLowerCase(), r])), [rows]);
  return (address: string | undefined): Row | undefined => (address ? stoppedBy(never, address).find((s) => s.level === "block")?.row : undefined);
};

// The campaigns that still take people, by their page and nothing else.
export const useOpenCampaigns = (): { id: string; title: string }[] => {
  const { files } = useBrain();
  const paths = useMemo(() => files.map((f) => f.path).filter((p) => /^campaigns\/[^/]+\/README\.md$/.test(p)), [files]);
  const texts = useTexts(paths);
  return useMemo(() => (texts ? paths.map((p) => readCampaign(p.split("/")[1], texts)).filter((c) => c.phase !== "finished").map((c) => ({ id: c.id, title: c.title })) : []), [texts]); // eslint-disable-line react-hooks/exhaustive-deps
};
