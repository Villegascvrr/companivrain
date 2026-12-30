import React, { useMemo } from "react";
import { Plus } from "lucide-react";
import { today } from "../../lib/text/dates";
import { finishPrompt } from "../../lib/crm/brief";
import { DECISIONS_PATH } from "../../lib/docs/learnings";
import { MEETING, readMeeting } from "../../lib/meetings/meetings";
import { CopyAsk } from "../first/Guide";
import { Ico } from "../base/ui";

// What a document needs from whoever opens it: the preparation of a meeting that is half done, or one more decision.
export const DocNotice: React.FC<{ path: string; text: string }> = ({ path, text }) => {
  const m = useMemo(() => (MEETING.test(path) ? readMeeting(path, text) : null), [path, text]);
  if (path === DECISIONS_PATH) return <div className="doc-notice"><a className="btn" href="#/app/create?t=decision"><Ico i={Plus} /> New decision</a></div>;
  const pending = (text.match(/\bpending\b/g) ?? []).length;
  if (!m || m.noted || m.date < today() || !pending) return null;
  return (
    <div className="notice doc-notice">
      <span><b>This preparation is not finished.</b> {/^## What we know/m.test(text) ? "It has what the brain knows. " : ""}It says "pending" where something is missing. Write it yourself with Edit, or let the agent look into them and finish it with you.</span>
      <CopyAsk primary t="Copy what to ask the agent" p={finishPrompt(path)} />
    </div>
  );
};
