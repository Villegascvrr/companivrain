import React, { useState } from "react";
import { Section } from "../../components/base/ui";
import { mailOf, type MailRules, savingOf, type SavingRules } from "../../lib/brain/config";
import { same } from "../../lib/brain/brainJson";
import { put } from "../../lib/brain/settings";
import { type Editing, Field, SaveBar, Tick } from "./parts";

// How Claude Code works for this company: who sends the emails, and how what it saves reaches everybody. The scripts read the
// same two keys of brain.json, and a hook stops an email that these choices do not allow.
const Choice: React.FC<{ name: string; on: boolean; set: () => void; t: string; children: React.ReactNode }> = ({ name, on, set, t, children }) => (
  <label className={`set-choice ${on ? "on" : ""}`}><input type="radio" name={name} checked={on} onChange={set} /><span><b>{t}</b><span className="muted small">{children}</span></span></label>
);

export const ClaudePart: React.FC<{ d: Editing }> = ({ d }) => {
  const { value, set } = d;
  const [mail, saving] = [mailOf(value.config.mail), savingOf(value.config.saving)];
  const was = d.base.config;
  // What goes back to how it was is no change, also when brain.json did not say it.
  const putMail = (next: Partial<MailRules>) => set(put(value, "mail", same({ ...mail, ...next }, mailOf(was.mail)) ? was.mail : { ...mail, ...next }));
  const putSaving = (next: Partial<SavingRules>) => set(put(value, "saving", same({ ...saving, ...next }, savingOf(was.saving)) ? was.saving : { ...saving, ...next }));
  const lines = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean);
  const [typed, setTyped] = useState(saving.review.join("\n"));
  return (
    <>
      <p className="muted set-lead">You work in Claude Code, and it moves what you see here. These are the two things that each company decides about it.</p>
      <Section title="Who sends the emails">
        <div className="set-choices" role="radiogroup" aria-label="Who sends the emails">
          <Choice name="mail-send" on={mail.send === "by_hand"} set={() => putMail({ send: "by_hand" })} t="A person sends">Claude Code writes them and leaves them ready to copy. Its mail tools are stopped.</Choice>
          <Choice name="mail-send" on={mail.send === "after_yes"} set={() => putMail({ send: "after_yes" })} t="Claude Code sends, after your yes to each one">It shows you who gets it and the whole text, and your yes there sends it from your own mailbox. If one word is different from what was written down, it does not go. Then it is noted as sent, with its next step. In Codex, Cursor and Antigravity you type the yes in the chat.</Choice>
        </div>
        <Tick on={mail.morning} set={(morning) => putMail({ morning })}>Every morning, each one of the team gets their day by email</Tick>
        <p className="muted small">What is yours today and what the others did yesterday, only to the addresses of the team, once a day. It needs the mail connected and the routine of the morning.</p>
        <p className="muted small">WhatsApp and LinkedIn always go out by hand. A campaign needs its own yes to each message, and keeps its limit for each day.</p>
      </Section>
      <Section title="How what it saves reaches the others">
        <div className="set-choices" role="radiogroup" aria-label="How it is saved">
          <Choice name="saving-how" on={saving.how === "direct"} set={() => putSaving({ how: "direct" })} t="Straight to everybody">The best for a small team. It is checked and joined with what the others saved, and it takes seconds.</Choice>
          <Choice name="saving-how" on={saving.how === "pull_request"} set={() => putSaving({ how: "pull_request" })} t="With a pull request that goes in by itself">For a repository where nobody can write to main directly. It is opened, checked and joined without anybody pressing anything. This app writes to main directly, so there it can read and not save.</Choice>
        </div>
        <Field t="What waits for a person" help="Folders or files, one on each line. A change there stays apart until somebody accepts it on GitHub, and the rest goes in.">
          <textarea rows={3} value={same(lines(typed), saving.review) ? typed : saving.review.join("\n")} placeholder={"playbooks/pricing.md\ncontext/"} onChange={(e) => { setTyped(e.target.value); putSaving({ review: lines(e.target.value) }); }} />
        </Field>
      </Section>
      <SaveBar d={d} />
    </>
  );
};
