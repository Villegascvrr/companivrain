import React, { useState } from "react";
import { tooMuch, type Whose, whoseIs, whyClosed } from "../../lib/github/access";
import { openConfig } from "../../lib/brain/brainFile";
import { CONFIG_PATH, type Person } from "../../lib/brain/config";
import { aboutRepo, type Account, daysToExpire, expiresIn, GitHubSource, whoAmI } from "../../lib/github/github";
import { hasSite } from "../../lib/brain/site";
import { EXAMPLE, personOf, repoFrom, type Session, sharesAddress } from "../../lib/github/session";
import { SourceError } from "../../lib/github/source";
import { go, useBrain } from "../../store";
import { HowToGetToken } from "./TokenSteps";

// Connect your own brain on GitHub, or go to the example.

type Found = { repo: string; account: Account; people: Person[]; notes: string[] };

const readPeople = async (repo: string, token: string, branch: string) => {
  const source = new GitHubSource(repo, token);
  try {
    const head = await source.head().catch((e: Error) => {
      const status = e instanceof SourceError ? e.status : 0;
      if (status === 409) throw new Error(`${repo} is empty. Make your brain first and send its files to the repository. ${hasSite ? "\"Make one\", above, says how." : "The README says how."}`);
      if (status === 404) throw new Error(`${repo} has no branch called main, and a brain lives there.${branch === "main" ? "" : ` Its branch is ${branch}. On GitHub, open Settings, General, Default branch, and rename it to main.`}`);
      throw e;
    });
    const tree = await source.tree(head);
    const file = tree.find((i) => i.path === CONFIG_PATH);
    if (!file) throw new Error(`${repo} has no brain.json at its root. Start from the template of this project.`);
    return openConfig(await source.blob(file.sha)).people;
  } finally {
    source.close();
  }
};

export const Connect: React.FC = () => {
  const { session, connect, notice } = useBrain();
  const [where, setWhere] = useState("");
  const [token, setToken] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(notice);
  const [found, setFound] = useState<Found | null>(null);
  const [person, setPerson] = useState("");
  const [whose, setWhose] = useState<Whose | null>(null);
  const [steps, setSteps] = useState(false);

  // An organization can be told from its name, so its steps are the ones that show. A person could be them or a colleague.
  const look = async () => {
    const repo = repoFrom(where);
    if (repo && (await whoseIs(repo)) === "organization") setWhose("organization");
  };
  const enter = (f: Found, id: string) => {
    const s: Session = { kind: "github", person: id, repo: f.repo, token: token.trim(), login: f.account.login, expires: f.account.expires, remember };
    connect(s);
    go("#/app");
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (found) return person ? enter(found, person) : setError("Say who you are.");
    const repo = repoFrom(where);
    if (!repo) return setError("Write the repository as owner/name.");
    setBusy(true);
    setError(null);
    let account: Account | undefined;
    try {
      account = await whoAmI(token.trim());
      const { write, branch } = await aboutRepo(token.trim(), repo);
      const people = await readPeople(repo, token.trim(), branch);
      if (!people.length) throw new Error("brain.json has nobody in people. Nobody can connect until there is somebody. Add a person with an id, a name and an email, or ask your agent to do it, and connect again.");
      const notes: string[] = [];
      if (!write) notes.push("This token can read the brain and not write to it. You can look at everything and save nothing.");
      const extra = tooMuch(account.scopes);
      if (extra.length) notes.push(`This token can do more than the app needs (${extra.join(", ")}). If somebody copied it, they could too. Better make another one with only "repo".`);
      const days = daysToExpire(account.expires);
      if (days !== null && days < 14) notes.push(`This token ${expiresIn(days)}. Have another one ready.`);
      const me = personOf(people, account);
      const f = { repo, account, people, notes };
      if (me && !notes.length) return enter(f, me.id);
      if (!me) notes.unshift(`Nobody here has the GitHub account "${account.login}". Say who you are. To skip this next time, write it in Settings, People.`);
      setPerson(me?.id ?? "");
      setFound(f);
    } catch (x) {
      const status = x instanceof SourceError ? x.status : 0;
      if (account && (status === 404 || status === 403) && !(x as SourceError).until) {
        const who = await whoseIs(repo, account, token.trim());
        if (who === "mine" || who === "organization" || who === "colleague") setWhose(who);
        setSteps(true);
        return setError(whyClosed(repo, token.trim(), who));
      }
      setError(status === 401 ? "The token is not valid or has expired. Make another one." : (x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const change = (f: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    f(e.target.value);
    setFound(null);
  };

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <div className="login-brand"><img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={36} height={36} /><span className="brand-sub">Brain</span></div>
        <h1>Connect your brain</h1>
        <p className="muted">The app reads and writes a repository on GitHub with your own token. The token stays in this browser and only goes to GitHub. What you save is signed with your name.</p>
        {hasSite && <p className="no-brain">No brain yet? <a href="#/yours">Make one</a>, it takes five minutes. Or read <a href="#/">what this is</a>.</p>}
        {EXAMPLE && <button type="button" onClick={() => { if (EXAMPLE && session?.kind !== "example") connect(EXAMPLE); go("#/app"); }}>Open the example instead</button>}
        <label htmlFor="connect-repo">Your repository</label>
        <input id="connect-repo" value={where} onChange={change(setWhere)} onBlur={() => void look()} placeholder="owner/name" autoComplete="off" spellCheck={false} />
        <label htmlFor="connect-token">Your GitHub token</label>
        <input id="connect-token" type="password" value={token} onChange={change(setToken)} placeholder="github_pat_… or ghp_…" autoComplete="off" />
        <label className="check-line"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember it in this browser</label>
        <p className="muted small">{remember ? "The token and a copy of the files stay in this browser until you leave. Untick it on a computer that is not yours." : "The token and the files are forgotten when you close the tab. Only what you wrote and did not send stays, until you connect again and send it, or press Leave."}</p>
        {remember && sharesAddress() && <p className="notice">Every page at {location.host} can read what is remembered here, also the pages of other repositories. If somebody else publishes there, leave it unticked, or give this app its own address.</p>}
        <HowToGetToken repo={repoFrom(where)} whose={whose} setWhose={setWhose} open={steps} setOpen={setSteps} />
        {found?.notes.map((n) => <div key={n} className="notice">{n}</div>)}
        {found && (
          <label className="field">You are
            <select value={person} onChange={(e) => setPerson(e.target.value)}>
              <option value="">Choose</option>
              {found.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        {error && <div className="error">{error}</div>}
        <button className="primary" disabled={!where.trim() || !token.trim() || busy}>{busy ? "Checking…" : found ? "Go in" : "Connect"}</button>
      </form>
    </div>
  );
};
