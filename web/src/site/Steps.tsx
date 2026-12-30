import { useState, type ReactNode } from "react";
import { repoFrom } from "../lib/github/session";
import { Copy, prompts } from "./Bring";
import { folderOf, quoted } from "./brain";
import { DOCS, file } from "./facts";
import type { Form } from "./Yours";

type State = { way: "agent" | "me"; me: number; address: string; done: string[] };
const FIRST = prompts.find((p) => p.id === "guide-me")?.prompt ?? "";
const APP = `${location.origin}${location.pathname}#/app/connect`;

/** What somebody has to copy, and the button that copies it. */
const Block = ({ text, label = "Copy" }: { text: string; label?: string }) => (
  <div className="s-block"><pre className="s-code" tabIndex={0}>{text}</pre><Copy text={text} label={label} /></div>
);

export function Steps({ form, again, change, forget, store }: { form: Form; again: () => void; change: () => void; forget: () => void; store: string }) {
  const [s, setS] = useState<State>(() => {
    const start: State = { way: "agent", me: 0, address: "", done: [] };
    try {
      return { ...start, ...(JSON.parse(localStorage.getItem(store) ?? "{}") as Partial<State>) };
    } catch {
      return start;
    }
  });
  const set = (part: Partial<State>) => {
    const next = { ...s, ...part };
    setS(next);
    try {
      localStorage.setItem(store, JSON.stringify(next));
    } catch { /* the marks last until the page closes */ }
  };
  const folder = folderOf(form.company);
  const me = form.crew[s.me] ?? form.crew[0];
  const others = form.crew.filter((p) => p !== me);
  const path = repoFrom(s.address);
  const url = `https://github.com/${path ?? `your-account/${folder}`}`;
  const wrong = !!s.address.trim() && !path;
  const identity = (p: { name: string; email: string }) => `git config user.name ${quoted(p.name)}\ngit config user.email ${quoted(p.email)}`;

  const terminal = `cd ~/Downloads/${folder}\ngit init -b main\n${identity(me)}\ngit remote add origin ${url}.git\nbash scripts/save.sh "First version"`;
  const agent = `Put this folder in ${path ? `my empty private repository on GitHub, ${url}` : `a new private repository of mine on GitHub, called ${folder}`}. I am ${me.name} and my email is ${me.email}.

First check that git and Python 3.9 or newer are here, and that this folder is ${folder}. If something is missing, tell me how to get it and wait for me.
Then, inside this folder and nowhere else: start git on the branch main, set user.name and user.email to mine for this folder only, ${path ? "check that the repository is empty and private, add it as origin" : "create the repository, private and empty, add it as origin"}, and run bash scripts/save.sh "First version".
If you cannot do a step, or GitHub asks to sign in, tell me exactly what to press or write. Do not ask me for a password or a token in this chat.
It is finished when the script says "Saved to main". Then tell me the address of the repository.`;
  const invite = `${form.company} keeps what it knows in ${path ? url : "a private repository on GitHub"}, and Claude Code reads it and writes in it. To start:

1. Accept the invitation of GitHub in your mail.
2. Get Claude Code: ${DOCS}/desktop-quickstart (Codex, Cursor and Antigravity work too: docs/other-tools.md in the folder)
3. In a terminal (on Windows, Git Bash):
   git clone ${url}.git
   cd ${path?.split("/")[1] ?? folder}
   git config user.name "your name"
   git config user.email "the email you gave me"
4. Open that folder with Claude Code and ask it what is for today.
5. To see it all, ${APP}. It asks for a token, and says how to get one. Choose there whose the repository is.`;

  const steps: [id: string, title: string, body: ReactNode][] = [
    ["unzip", "Open the zip", (
      <>
        <p>It becomes a folder called <b>{folder}</b>. Leave it where you keep your work. The right folder is the one that has <b>README.md</b> in it, where these steps are written too.</p>
        <p className="s-soft">Not in your downloads? <button className="s-text" onClick={again}>Download it again</button></p>
      </>
    )],
    ["save", "Put it in a private repository", (
      <>
        <p>So that it is not only in this computer, and the others can have it. A repository is a folder on GitHub that keeps every version.</p>
        {form.crew.length > 1 && <label className="s-field">You are<select value={s.me} onChange={(e) => set({ me: +e.target.value })}>{form.crew.map((p, i) => <option key={i} value={i}>{p.name}</option>)}</select></label>}
        <div className="chips" role="group" aria-label="Who does it">
          <button aria-pressed={s.way === "agent"} onClick={() => set({ way: "agent" })}>Claude Code does it</button>
          <button aria-pressed={s.way === "me"} onClick={() => set({ way: "me" })}>I do it in a terminal</button>
        </div>
        <ol className="s-sub">
          {form.crew.length > 1 && <li>You are {form.crew.length}, so <a href="https://github.com/account/organizations/new?plan=free" target="_blank" rel="noreferrer">make a free GitHub organization</a> first, and choose it as the owner of the repository. Then each person has a key that opens only that. In your personal account, theirs would open all their private repositories.</li>}
          <li><a href={`https://github.com/new?name=${encodeURIComponent(folder)}&visibility=private`} target="_blank" rel="noreferrer">Create the repository on GitHub</a>. Check that it says <b>Private</b>, and do not add a README, a .gitignore or a licence. It has to be empty.{s.way === "agent" && " If you skip this, Claude Code tries to create it."}</li>
          <li><label className="s-field">Paste its address here, and it goes into the text below<input value={s.address} onChange={(e) => set({ address: e.target.value })} placeholder={`https://github.com/your-account/${folder}`} spellCheck={false} autoComplete="off" aria-invalid={wrong || undefined} /></label>{wrong && <p role="status">It looks like https://github.com/your-account/{folder}</p>}</li>
          {s.way === "agent" ? (
            <li>Open the folder with Claude Code. In the desktop app, the tab <b>Code</b>, then <b>Local</b> and <b>Open folder</b>. In a terminal, <code>claude</code> inside the folder. Then paste this.<Block text={agent} label="Copy the text" /></li>
          ) : (
            <li>Open a terminal and paste this. On Windows, use Git Bash, which comes with <a href="https://git-scm.com/downloads">git</a>. If the folder is not in your downloads, change the first line.<Block text={terminal} label="Copy the commands" />
              <p>The last line has to say <b>Saved to main.</b> If something is missing it says what, and how to solve it. If git asks for a password, the one of GitHub does not work there. Get <a href="https://cli.github.com">gh</a>, the tool of GitHub, write <code>gh auth login</code>, and repeat the last line.</p></li>
          )}
        </ol>
      </>
    )],
    ["open", "Open the folder with Claude Code", (
      <p>{s.way === "agent" ? "Start a new conversation on the same folder. " : "In the desktop app, the tab Code, then Local and Open folder. In a terminal, write claude inside the folder. "}If it asks whether you trust the folder, say yes. From then on its hooks work in it, small scripts that Claude Code runs by itself to read and save. They are short, and you can <a href="#/inside">read them first</a>.</p>
    )],
    ["tell", "Tell it about the company", (
      <>
        <p>Paste this. It asks one question at a time, and shows you what it is going to write before it writes.</p>
        <Block text={FIRST} label="Copy the text" />
        <p className="s-soft">For what you already have in ChatGPT, Drive, a spreadsheet or your mail, there is <a href="#/bring">one text for each place</a>. They are in the folder too, in <b>prompts</b>.</p>
      </>
    )],
    ["app", "See it in the app", (
      <>
        <p><a href="#/app/connect">Connect the app</a> to your repository. It asks for two things.</p>
        <ul>
          <li>The repository. {path ? <>Yours is <b>{path}</b>.</> : "The address of the second step."}</li>
          <li>A token of GitHub, which is your key to that repository. The page says how to get one in two minutes. It stays in your browser.</li>
        </ul>
        <p className="s-soft">You can also <a href={file("docs/guide.md#use-the-app-with-your-brain")}>run the app on your computer</a>.</p>
      </>
    )],
    ...(others.length ? [["others", others.length > 1 ? "Bring in the others" : `Bring in ${others[0].name.split(" ")[0]}`, (
      <>
        <p>Is the repository in your personal account? <a href={file("docs/guide.md#let-the-others-in")}>Move it to a free organization</a> before you invite anybody, so that the key of each person opens only that.</p>
        <p>{path ? <a href={`${url}/settings/access`} target="_blank" rel="noreferrer">Invite them on GitHub</a> : "Invite them on GitHub"}, in the settings of the repository, with permission to write. In an organization, add them as members first. Then send this to {others.map((p) => p.name.split(" ")[0]).join(", ").replace(/, ([^,]*)$/, " and $1")}. {others.length > 1 ? "Their emails" : "The email"} in the brain: {others.map((p) => p.email).join(", ")}.</p>
        <Block text={invite} label="Copy the message" />
      </>
    )] as [string, string, ReactNode]] : []),
  ];
  const left = steps.filter(([id]) => !s.done.includes(id)).length;

  return (
    <div className="s-in s-page">
      <ol className="s-do">
        {steps.map(([id, title, body], i) => {
          const done = s.done.includes(id);
          return (
            <li key={id} data-done={done || undefined}>
              <label><input type="checkbox" checked={done} onChange={() => set({ done: done ? s.done.filter((x) => x !== id) : [...s.done, id] })} /><span>{i + 1}</span><b>{title}</b></label>
              {!done && <div>{body}</div>}
            </li>
          );
        })}
      </ol>
      <p role="status" className="s-lead">{left ? `${steps.length - left} of ${steps.length} done. You can close this page and come back, it remembers where you were in this browser.` : `That is all. From now on, talk to it.`}</p>
      <p className="s-after"><button className="s-text" onClick={change}>Change an answer and download again</button><button className="s-text" onClick={forget}>Forget these answers and start again</button></p>
    </div>
  );
}
