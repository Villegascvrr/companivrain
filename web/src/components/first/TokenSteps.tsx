import React from "react";
import { classicTokenHref, DOCS, fineTokenHref, NEW_ORGANIZATION, ownerOf, type Whose } from "../../lib/github/access";

// How to get the token, which depends on whose account the repository is in.

const Out: React.FC<{ href: string; children: React.ReactNode }> = ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;

const WHOSE: [Whose, string][] = [["mine", "Mine"], ["organization", "An organization"], ["colleague", "A colleague"]];

const Fine: React.FC<{ owner?: string; children?: React.ReactNode }> = ({ owner, children }) => (
  <ol>
    <li>Open <Out href={fineTokenHref(owner)}>a new token on GitHub</Out>. The name, the 90 days and the permission are already filled in{owner ? <>, and <b>Resource owner</b> has to say <b>{owner}</b></> : ""}.</li>
    <li>In <b>Repository access</b>, choose <b>Only select repositories</b> and mark only your brain.</li>
    <li>See that <b>Contents</b> says <b>Read and write</b>. Nothing else is needed, unless main is protected on GitHub. Then <b>Pull requests</b> has to say <b>Read and write</b> too.</li>
    <li>Press <b>Generate token</b>, copy it and paste it here.</li>
    {children}
  </ol>
);

export const HowToGetToken: React.FC<{ repo: string | null; whose: Whose | null; setWhose: (w: Whose) => void; open: boolean; setOpen: (v: boolean) => void }> = ({ repo, whose, setWhose, open, setOpen }) => {
  const owner = repo ? ownerOf(repo) : undefined;
  return (
    <details className="help token-steps" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>How to get the token (two minutes, once)</summary>
      <p id="whose-repo">Whose is the repository? It is the name before the bar{owner ? <>, here <b>{owner}</b></> : ""}.</p>
      <div className="seg nocap" role="group" aria-labelledby="whose-repo">
        {WHOSE.map(([id, t]) => <button key={id} type="button" className={whose === id ? "on" : ""} aria-pressed={whose === id} onClick={() => setWhose(id)}>{t}</button>)}
      </div>
      {whose === "mine" && <Fine />}
      {whose === "organization" && (
        <Fine owner={owner}>
          <li>An owner of the organization <Out href={DOCS.approve}>approves it</Out>, unless they have turned that off. Until then it opens nothing. Tell them, because GitHub only writes to them once a day.</li>
        </Fine>
      )}
      {whose === "organization" && <p className="muted">You have to be a member of the organization. For somebody who is only a collaborator, this kind of token does not work.</p>}
      {whose === "colleague" && (
        <>
          <p><b>The best way is to move it to an organization.</b> It is free, and then each person has a key that opens only the brain. Your colleague <Out href={NEW_ORGANIZATION}>makes one</Out>, <Out href={DOCS.transfer}>moves the repository to it</Out> and adds you as a member. Then come back and choose "An organization".</p>
          <p><b>To go in today</b>, you need the older kind of token, which GitHub calls classic. The new kind <Out href={DOCS.limits}>does not open a repository in the account of somebody else</Out>.</p>
          <ol>
            <li>Accept the invitation that GitHub sent you by email.</li>
            <li>Open <Out href={classicTokenHref}>a new classic token</Out>. It comes with <b>repo</b> marked. Mark nothing else.</li>
            <li>Choose 90 days, press <b>Generate token</b>, copy it and paste it here.</li>
          </ol>
          <p className="notice">This token opens <b>every private repository that you can open</b>, and not only the brain. Do not send it to anybody, and do not tick "Remember it" on a computer that is not yours.</p>
        </>
      )}
    </details>
  );
};
