import React from "react";
import { Section } from "../../components/base/ui";
import { CONFIG_PATH } from "../../lib/brain/config";

const FIXED: [string, string][] = [
  ["The ids, the names of the files and of the columns", "Every row, link and message of the history points to them. You change the name that people see, and the id stays."],
  ["In or out, whose move it is, open or done", "They are how the app counts. Every number depends on them."],
  ["A person says yes before anything goes out, WhatsApp and LinkedIn by hand, the list of people not to contact, and the 90 days between two campaigns", "They protect people outside."],
  ["The checks before something is saved", "A check that can be switched off gets switched off on the worst day."],
  ["The 20 cases before a percentage is shown", "With fewer, a percentage says nothing, and it is tempting to lower it until the number looks good."],
  ["More than one pipeline, permissions for each person, formulas", "Each one makes the tool twice as big. A type of company or a field of your own does it for a small team. Who can open the brain is decided in the repository."],
];
export const FixedPart: React.FC = () => (
  <>
    <Section title="What does not change here, and why">
      <dl className="set-fixed">{FIXED.map(([t, why]) => <React.Fragment key={t}><dt>{t}</dt><dd className="muted">{why}</dd></React.Fragment>)}</dl>
    </Section>
    <p className="small">Everything on these pages is kept in <a href={`#/app/raw/${CONFIG_PATH}`}>brain.json</a>, as it is. The agent can change it too: ask for it in your words.</p>
  </>
);
