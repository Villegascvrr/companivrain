import { useMemo } from "react";
import { type Row, useCrm } from "../../lib/crm/crm";
import { useGuardFile } from "../../lib/gtm/guardRules";
import { useBrain } from "../../store";
import { type Campaign, campaignFile, campaignIds, readCampaign, type World, worldOf } from "./campaigns";
import { useTexts } from "./useTexts";

// Every campaign and what the brain knows about the people in them, or null while it is read.
export const useCampaigns = (): { campaigns: Campaign[]; world: World; never: Row[] } | null => {
  const { files } = useBrain();
  const paths = useMemo(() => files.map((f) => f.path).filter(campaignFile), [files]);
  const texts = useTexts(paths);
  const crm = useCrm();
  const file = useGuardFile();
  const never = crm?.never;
  return useMemo(() => {
    if (!texts || !crm || !file || !never) return null;
    // The newest first: its folder starts with the day.
    const campaigns = campaignIds(paths).reverse().map((id) => readCampaign(id, texts));
    return { campaigns, world: worldOf(crm, campaigns, never, file.rules, undefined, file.pages), never };
  }, [texts, crm, file, never]); // eslint-disable-line react-hooks/exhaustive-deps
};
