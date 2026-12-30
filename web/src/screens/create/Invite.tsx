import React, { useEffect, useState } from "react";
import { DOCS, NEW_ORGANIZATION, ownerOf, whoseIs } from "../../lib/github/access";
import { mailHref } from "../../lib/text/address";
import { copyText } from "../../lib/screen/copy";
import { config, memberName } from "../../lib/brain/config";
import { useBrain } from "../../store";
import { Field } from "./parts";

const Out: React.FC<{ href: string; children: React.ReactNode }> = ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;

// The app sends nothing. It writes the message, and says the two things to do before sending it.
export const Invite: React.FC = () => {
  const { me, session } = useBrain();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const repo = session?.kind === "github" ? session.repo : null;
  // In an organization each person gets a key that opens only the brain. In a personal account they cannot.
  const [organization, setOrganization] = useState<boolean | null>(null);
  useEffect(() => {
    if (session?.kind !== "github") return;
    let alive = true;
    void whoseIs(session.repo, session, session.token).then((w) => alive && setOrganization(w === "organization" ? true : w ? false : null));
    return () => void (alive = false);
  }, [session]);
  const app = `${window.location.origin}${window.location.pathname}`;
  const text = `Hi${name.trim() ? ` ${name.trim().split(" ")[0]}` : ""},

I keep what we know about our customers in one place, and I want you in it: who we talk to, what was said and what comes next. It takes ten minutes to get in, once.

1. Tell me your user name on GitHub. If you have no account, make one at https://github.com/signup.
2. I ${organization ? `add you to ${ownerOf(repo!)} on GitHub` : `give you access to ${repo ?? "our repository"}`}. GitHub sends you an email. Accept it.
3. Open ${app}#/app/connect and write ${repo ?? "the name of the repository"} in the first box.
4. The second box asks for a token, which is your key. Under it, press "How to get the token"${organization === null ? "" : `, choose "${organization ? "An organization" : "A colleague"}"`} and follow the steps.${organization ? " Tell me when you have it, because I have to approve it on GitHub." : ""}
5. When you are in, open Help and take the tour.

After your next call, press "Note a call or message". That is all there is to learn.

${memberName(me)}`;
  const [own, setOwn] = useState<string | null>(null);
  const body = own ?? text;
  return (
    <>
      <ol className="invite-steps">
        <li><b>Add them to the team.</b> Their name, their email and what they do, in <a href="#/app/settings/people">Settings</a>. Then what they note has their name.</li>
        {organization ? (
          <li><b>Give them access to the files.</b> Add them as a member in <Out href={`https://github.com/orgs/${ownerOf(repo!)}/people`}>the people of {ownerOf(repo!)}</Out>, and then in <Out href={`https://github.com/${repo}/settings/access`}>the access of {repo}</Out>, with permission to write. When they have made their token, <Out href={`https://github.com/organizations/${ownerOf(repo!)}/settings/personal-access-token-requests`}>approve it</Out>.</li>
        ) : (
          <li><b>Give them access to the files.</b> {repo ? <>In GitHub, <Out href={`https://github.com/${repo}/settings/access`}>the people of {repo}</Out>, with permission to write.</> : "In GitHub, in the settings of your repository, under Collaborators, with permission to write."}
            <div className="notice"><b>Do this first, if you can.</b> {repo && organization === false ? `${repo} is in a personal account.` : "If the repository is in a personal account,"} {repo && organization === false ? "There" : "there"} a colleague can only come in with a token that opens all the private repositories they can open. <Out href={NEW_ORGANIZATION}>Make a free organization</Out> and <Out href={DOCS.transfer}>move the repository to it</Out>, and each person has a key that opens only the brain.</div>
          </li>
        )}
        <li><b>Send them this.</b></li>
      </ol>
      <div className="field-row">
        <Field t="Their name"><input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field t="Their email" hint="Only to open your mail with it. It is not saved."><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      </div>
      <Field t="The message"><textarea rows={17} value={body} onChange={(e) => setOwn(e.target.value)} /></Field>
      <div className="actions form-end">
        <button className="primary" onClick={() => void copyText(body, "Copied. Send it from wherever you talk to them")}>Copy it</button>
        <a className="btn" href={mailHref(email, { subject: `Your access to the brain of ${config().company}`, body })}>Open it in your mail</a>
        {own !== null && <button className="link small" onClick={() => setOwn(null)}>Write it again</button>}
      </div>
    </>
  );
};
