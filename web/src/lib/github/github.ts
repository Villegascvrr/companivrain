import { clear, createStore, delMany, entries, keys, setMany } from "idb-keyval";
import { applyPatch, canCheck, shaOf } from "./gitText";
import { asData, base64Of, extOf, isBinary, KINDS } from "../docs/files";
import { type Commit, type NewFile, Shut, type Source, SourceError, type TreeItem } from "./source";

// A brain on GitHub, through its API and with the person's own token. The token stays in this browser and only travels to
// api.github.com. What somebody saves is signed with their name.

const API = "https://api.github.com";

// GitHub answers a limited number of times an hour, and says when it starts again. Until then it is not asked.
const closed = new Map<string, number>();
const limited = (token: string, status: number, until: number) => {
  closed.set(token, until);
  const hour = new Date(until).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return new SourceError(status, `GitHub has answered all it can for now. It starts again at ${hour}, and the app goes on by itself.`, until);
};
// When a limit ends, or null if the answer is not about a limit.
export const limitOf = (status: number, headers: Pick<Headers, "get">, said = "", now = Date.now()): number | null => {
  if (status !== 429 && !(status === 403 && (headers.get("x-ratelimit-remaining") === "0" || headers.get("retry-after") || /rate limit/i.test(said)))) return null;
  const after = Number(headers.get("retry-after"));
  if (after > 0) return now + after * 1000;
  const reset = headers.get("x-ratelimit-remaining") === "0" ? Number(headers.get("x-ratelimit-reset")) * 1000 : 0;
  return reset > now ? reset : now + 60_000;
};
// Why GitHub did not do it, in words for the person who is using the app.
const plain = (status: number, said: string) =>
  status === 401 ? "The token is not valid or has expired."
  : status === 409 && /empty/i.test(said) ? "The repository is empty."
  : status === 403 || status === 404 ? "This token does not reach what the app asked for. Check that the repository is still there and that the token includes it."
  : status >= 500 ? "GitHub has a problem at this moment. Try again in a while."
  : `GitHub answered: ${said}`;

export const request = async (token: string, path: string, init: RequestInit = {}, accept = "application/vnd.github+json") => {
  const until = closed.get(token);
  if (until && until > Date.now()) throw limited(token, 429, until);
  const r = await fetch(`${API}${path}`, {
    ...init,
    headers: { Accept: accept, ...(token && { Authorization: `Bearer ${token}` }), "X-GitHub-Api-Version": "2022-11-28", ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers as Record<string, string> | undefined) },
    cache: "no-store",
  }).catch(() => {
    throw new SourceError(0, "GitHub does not answer. Check the connection and try again.");
  });
  // 304 is the answer to "has it changed?" when it has not.
  if (!r.ok && r.status !== 304) {
    const said = (await r.json().then((j: { message?: string }) => j.message, () => undefined)) ?? r.statusText;
    const limit = limitOf(r.status, r.headers, said);
    throw limit ? limited(token, r.status, limit) : new SourceError(r.status, plain(r.status, said));
  }
  return r;
};

// `scopes` is what a classic token can do. A fine-grained one does not say.
export type Account = { login: string; id: number; email: string | null; expires: string | null; scopes: string[] };
export const whoAmI = async (token: string): Promise<Account> => {
  const r = await request(token, "/user");
  const u = (await r.json()) as { login: string; id: number; email: string | null };
  return { login: u.login, id: u.id, email: u.email, expires: r.headers.get("github-authentication-token-expiration"), scopes: (r.headers.get("x-oauth-scopes") ?? "").split(/,\s*/).filter(Boolean) };
};
// Is an account a person or an organization? Anybody can ask, also without a token.
export const lookFor = (owner: string, token = ""): Promise<"User" | "Organization" | "nobody"> =>
  request(token, `/users/${encodeURIComponent(owner)}`).then(
    async (r) => ((await r.json()) as { type: "User" | "Organization" }).type,
    (e) => {
      if (e instanceof SourceError && e.status === 404) return "nobody";
      throw e;
    },
  );
export const aboutRepo = async (token: string, repo: string) => {
  const r = (await (await request(token, `/repos/${repo}`)).json()) as { permissions?: { push?: boolean }; default_branch?: string };
  return { write: !!r.permissions?.push, branch: r.default_branch ?? "main" };
};
export const daysToExpire = (expires: string | null | undefined) => {
  const t = Date.parse((expires ?? "").replace(" UTC", "Z").replace(" ", "T"));
  return Number.isNaN(t) ? null : Math.floor((t - Date.now()) / 86_400_000);
};

// "expires in 3 days", or "has expired".
export const expiresIn = (days: number) => (days < 0 ? "has expired" : days === 0 ? "expires today" : days === 1 ? "expires tomorrow" : `expires in ${days} days`);

// In a browser that remembers the brain the files of its last version are kept, and the list of them, so opening the app
// again shows them at once and brings only what changed. In one that does not, the texts are only in the memory of the page.
const store = typeof indexedDB === "undefined" ? null : createStore("companivrain-files", "blobs");
let erased = 0;
export const forgetFiles = async () => {
  erased++;
  if (store) await clear(store).catch(() => undefined);
};

const noMark = (text: string) => (text.startsWith("\ufeff") ? text.slice(1) : text);
const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");
const wait = (ms: number) => new Promise<undefined>((ok) => setTimeout(ok, ms));

// The list of files of a commit.
type Files = { commit: string; items: TreeItem[]; bySha: Map<string, string>; byPath: Map<string, string> };
type Kept = { root: string; commit: string; items: TreeItem[] };
const LAST = "last";
const SEEN = "seen"; // when main was last asked for and was that one
const BIG = 200_000; // characters. From here on a file travels alone, and only its changes if it can be
const PACK = { files: 100, size: 400_000 }; // what is asked for at once
const ADDRESS = "data "; // before the name of a picture, what is kept is its "data:" address and not its text
const FEW = 6; // up to here, one by one
const AT_ONCE = 20; // one by one, how many are asked for without waiting for the others
const MERGE_WAITS = [1000, 2000, 4000];
const PATIENCE = 1000; // milliseconds that the changes of a big file have before the whole file is asked for too
// In ten steps, so the time that a slow phone is busy painting does not count: the answer may be here, waiting to be read.
const patience = async () => {
  for (let n = 0; n < 10; n++) await wait(PATIENCE / 10);
};

export class GitHubSource implements Source {
  readonly kind = "github";
  private memory = new Map<string, Promise<string>>();
  private closed = false;
  private root: string;
  private kept: Promise<unknown>;
  private had = new Map<string, unknown>(); // what this browser had when the page was opened
  private born = erased;
  private latest = "";
  private now: Files | null = null;
  private coming = new Map<string, Promise<TreeItem[]>>();
  private sizes = new Map<string, number>();
  // The version of a big file that is here, when main has a newer one that has not arrived yet.
  private older = new Map<string, { sha: string; commit: string }>();

  constructor(private repo: string, private token: string, private remember = false) {
    this.root = `/repos/${repo}`;
    this.kept = store && remember ? entries<string, unknown>(store).then((all) => (this.had = new Map(all)), () => undefined) : Promise.resolve();
  }
  private json = async <T,>(path: string, body?: { method: string; data: unknown }, signal?: AbortSignal) =>
    (await (await request(this.token, `${this.root}${path}`, { signal, ...(body && { method: body.method, body: JSON.stringify(body.data) }) })).json()) as T;
  // After leaving, a download that ends late must not leave a copy behind.
  close() {
    this.closed = true;
  }
  // What arrives together is kept together: a thousand documents one by one would keep a phone busy for seconds.
  private toKeep = new Map<string, unknown>();
  private keep(key: string, value: unknown) {
    if (!store || !this.remember) return;
    if (!this.toKeep.size)
      setTimeout(() => {
        const all = [...this.toKeep];
        this.toKeep.clear();
        if (!this.closed && this.born === erased) void setMany(all, store).catch(() => undefined);
      }, 100);
    this.toKeep.set(key, value);
  }

  // Main is asked while what is here is read and painted. Only the first question of the page uses that answer.
  private early: Promise<string> | null = null;
  ask() {
    this.early = this.head();
    void this.early.then((commit) => this.tree(commit)).catch(() => undefined);
  }
  head = async (): Promise<string> => {
    const early = this.early;
    if (early) {
      this.early = null;
      return early;
    }
    this.latest = (await this.json<{ object: { sha: string } }>("/git/ref/heads/main")).object.sha;
    if (this.latest === this.now?.commit) this.keep(SEEN, Date.now());
    return this.latest;
  };

  // ---------- The list of files ----------
  private use(commit: string, items: TreeItem[]) {
    const was = this.now;
    this.now = { commit, items, bySha: new Map(items.map((i) => [i.sha, i.path])), byPath: new Map(items.map((i) => [i.path, i.sha])) };
    for (const [path, sha] of was?.byPath ?? []) if (this.now.byPath.get(path) !== sha && this.here(sha)) this.older.set(path, { sha, commit: was!.commit });
  }
  private here = (sha: string) => this.memory.has(sha) || this.had.has(sha);
  // What was on the screen the last time that this browser saw the brain, or null. It goes before any answer of GitHub, however
  // slow this device is: what has changed is known by comparing with it.
  last = () => (this.before ??= this.kept.then(() => {
    const l = this.had.get(LAST) as Kept | undefined;
    const config = l?.items.find((i) => i.path === "brain.json");
    if (!l || l.root !== this.root || !config || !this.had.has(config.sha)) return null;
    this.use(l.commit, l.items);
    return { commit: l.commit, items: l.items, at: new Date((this.had.get(SEEN) as number | undefined) ?? 0) };
  }));
  private before: Promise<{ commit: string; items: TreeItem[]; at: Date } | null> | null = null;
  tree = async (commit: string): Promise<TreeItem[]> => {
    await this.last();
    if (this.now?.commit === commit) return this.now.items;
    let p = this.coming.get(commit);
    if (!p) {
      p = this.askTree(commit).finally(() => this.coming.delete(commit));
      this.coming.set(commit, p);
    }
    return p;
  };
  private askTree = async (commit: string) => {
    const t = await this.json<{ truncated: boolean; tree: { path: string; type: string; sha: string; size?: number }[] }>(`/git/trees/${commit}?recursive=1`);
    if (t.truncated) throw new Error("The repository has too many files for the app to read.");
    const files = t.tree.filter((i) => i.type === "blob");
    for (const f of files) this.sizes.set(f.sha, f.size ?? BIG);
    const items = files.map(({ path, sha }) => ({ path, sha }));
    this.use(commit, items);
    this.keep(LAST, { root: this.root, commit, items } satisfies Kept);
    this.keep(SEEN, Date.now());
    void this.tidy();
    return items;
  };
  // The versions that nobody uses any more go away, after the new ones have had time to arrive.
  private tidy = async () => {
    const at = this.now;
    await wait(20_000);
    if (this.closed || this.now !== at || !at) return;
    for (const path of this.older.keys()) if (this.here(at.byPath.get(path) ?? "") || !at.byPath.has(path)) this.older.delete(path);
    const needed = new Set([...at.bySha.keys(), ...[...this.older.values()].map((o) => o.sha), LAST, SEEN]);
    for (const texts of [this.memory, this.had]) for (const key of texts.keys()) if (!needed.has(key.replace(ADDRESS, ""))) texts.delete(key);
    if (!store || !this.remember || this.born !== erased) return;
    const old = (await keys<string>(store).catch(() => [])).filter((k) => !needed.has(k.replace(ADDRESS, "")));
    if (old.length) await delMany(old, store).catch(() => undefined);
  };

  // ---------- The texts ----------
  // The mark that some programs put before the first letter is not part of what a file says. Inside it stays, since the name of a
  // file in git counts it.
  blob = (sha: string) => this.exact(sha).then(noMark);
  private exact = (sha: string) => {
    let p = this.memory.get(sha);
    if (!p) {
      p = this.download(sha);
      this.memory.set(sha, p);
      p.catch(() => this.memory.delete(sha));
    }
    return p;
  };
  private download = async (sha: string) => {
    await this.kept;
    const kept = this.had.get(sha);
    if (typeof kept === "string") return kept;
    const text = await ((this.sizes.get(sha) ?? 0) > BIG ? this.big(sha) : this.small(sha));
    this.keep(sha, text);
    return text;
  };
  // What arrives is checked with its name in git, so half an answer never passes for a file.
  private whole = async (sha: string, signal?: AbortSignal) => {
    for (let time = 1; ; time++) {
      const r = await request(this.token, `${this.root}/git/blobs/${sha}`, { signal }, "application/vnd.github.raw+json");
      const bytes = await r.arrayBuffer().catch(() => null);
      if (bytes && (!canCheck() || (await shaOf(new Uint8Array(bytes))) === sha)) return new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
      if (time > 1) throw new SourceError(0, "A file of the brain arrived incomplete. Try again in a moment.");
    }
  };

  // Of a big table that has a few rows changed, only those rows are asked for, and they are put in the version that is here.
  // If that takes long, or the result is not exactly the file of main, the whole file comes as always.
  private changes = async (sha: string, signal: AbortSignal) => {
    const path = this.now?.bySha.get(sha);
    const old = path && this.older.get(path);
    if (!old || !canCheck()) return null;
    const { files } = await this.json<{ files?: { filename: string; status: string; patch?: string }[] }>(`/compare/${old.commit}...${this.now!.commit}?per_page=1`, undefined, signal);
    const patch = files?.find((f) => f.filename === path && f.status === "modified")?.patch;
    const text = patch ? applyPatch(await this.exact(old.sha), patch) : null;
    return text !== null && (await shaOf(text)) === sha ? text : null;
  };
  private big = async (sha: string): Promise<string> => {
    const [part, all] = [new AbortController(), new AbortController()];
    const changes = this.changes(sha, part.signal).catch(() => null);
    const soon = await Promise.race([changes, patience()]);
    if (typeof soon === "string") return soon;
    const whole = this.whole(sha, all.signal);
    if (soon === null) return whole;
    return new Promise((ok, no) => {
      void changes.then((t) => t !== null && (ok(t), all.abort()));
      whole.then((t) => (ok(t), part.abort()), (e) => changes.then((t) => t === null && no(e)));
    });
  };

  // Many small files at once go together in one question, a hundred at a time. A brain with a thousand documents would need a
  // thousand questions, and GitHub answers a limited number of them.
  private asked: { sha: string; ok: (t: string) => void; no: (e: unknown) => void }[] = [];
  private together = true;
  private small = (sha: string) =>
    new Promise<string>((ok, no) => {
      if (!this.asked.length) setTimeout(() => this.send(), 5);
      this.asked.push({ sha, ok, no });
    });
  private send() {
    const all = this.asked.splice(0);
    const alone = (list: typeof all) => {
      const next = async (): Promise<void> => {
        const a = list.shift();
        if (!a) return;
        await this.whole(a.sha).then(a.ok, a.no);
        return next();
      };
      for (let i = 0; i < AT_ONCE; i++) void next();
    };
    if (all.length <= FEW || !this.together || !canCheck()) return alone(all);
    let pack: typeof all = [];
    let size = 0;
    const go = () => {
      const list = pack;
      [pack, size] = [[], 0];
      if (list.length)
        void this.pack(list.map((a) => a.sha)).then((texts) => {
          list.forEach((a, i) => texts[i] !== null && a.ok(texts[i]!));
          alone(list.filter((_, i) => texts[i] === null));
        }, (e) => list.forEach((a) => a.no(e)));
    };
    for (const a of all) {
      const its = this.sizes.get(a.sha) ?? 0;
      if (pack.length === PACK.files || (size && size + its > PACK.size)) go();
      pack.push(a);
      size += its;
    }
    go();
  }
  // Their texts, with null where one did not come exactly as it is in git. If it cannot be done at all, it is not tried again.
  private pack = async (shas: string[]): Promise<(string | null)[]> => {
    if (!this.together) return shas.map(() => null);
    try {
      const [owner, name] = this.repo.split("/").map((x) => JSON.stringify(x));
      const query = `{repository(owner:${owner},name:${name}){${shas.map((s, i) => `f${i}:object(oid:"${s}"){...on Blob{text}}`).join("")}}}`;
      const r = await request(this.token, "/graphql", { method: "POST", body: JSON.stringify({ query }) }, "application/json");
      const found = ((await r.json()) as { data: { repository: Record<string, { text?: string | null } | null> } }).data.repository;
      return await Promise.all(shas.map(async (sha, i) => {
        const text = found[`f${i}`]?.text;
        return typeof text === "string" && (await shaOf(text)) === sha ? text : null;
      }));
    } catch (e) {
      if (e instanceof SourceError && e.until) throw e;
      this.together = false;
      return shas.map(() => null);
    }
  };
  // Pictures are kept like the texts, or each one would be downloaded every time that its page is opened. An address is not the
  // text of the file, so it has a name of its own.
  image = (sha: string, path: string) => {
    let p = this.memory.get(ADDRESS + sha);
    if (!p) {
      p = (async () => {
        await this.kept;
        const kept = this.had.get(ADDRESS + sha);
        if (typeof kept === "string") return kept;
        const { content } = await this.json<{ content: string }>(`/git/blobs/${sha}`);
        const data = `data:${extOf(path) === "svg" ? "image/svg+xml" : KINDS[extOf(path)]?.type ?? "application/octet-stream"};base64,${content.replace(/\s/g, "")}`;
        this.keep(ADDRESS + sha, data);
        return data;
      })();
      this.memory.set(ADDRESS + sha, p);
      p.catch(() => this.memory.delete(ADDRESS + sha));
    }
    return p;
  };
  textAt = async (commit: string, path: string) => {
    // Of the version that main has now, what is already here is not asked for again. It is checked, since somebody is going to
    // write on top of it.
    if (commit === this.latest && canCheck()) {
      await this.tree(commit);
      const sha = this.now?.commit === commit ? this.now.byPath.get(path) : undefined;
      if (this.now?.commit === commit && !sha) return null;
      const text = sha && !isBinary(path) && (await this.exact(sha));
      if (typeof text === "string" && (await shaOf(text)) === sha) return noMark(text);
    }
    try {
      const r = await request(this.token, `${this.root}/contents/${enc(path)}?ref=${commit}`, {}, "application/vnd.github.raw+json");
      return isBinary(path) ? asData(path, new Uint8Array(await r.arrayBuffer())) : noMark(await r.text());
    } catch (e) {
      if (e instanceof SourceError && e.status === 404) return null;
      throw e;
    }
  };
  write = async (parent: string, files: NewFile[], message: string) => {
    const base = (await this.json<{ tree: { sha: string } }>(`/git/commits/${parent}`)).tree.sha;
    // The bytes of a file that is not text go up first, on their own.
    const sent = new Map<string, string>();
    for (const f of files) if (f.content && isBinary(f.path)) sent.set(f.path, (await this.json<{ sha: string }>("/git/blobs", { method: "POST", data: { content: base64Of(f.content), encoding: "base64" } })).sha);
    const tree = files.map((f) => ({ path: f.path, mode: "100644", type: "blob", ...(!f.content ? { sha: null } : sent.has(f.path) ? { sha: sent.get(f.path)! } : { content: f.content }) }));
    // What is written here does not have to come back to be known.
    if (canCheck())
      for (const f of files) {
        if (!f.content) continue;
        const sha = sent.has(f.path) ? ADDRESS + sent.get(f.path) : await shaOf(f.content);
        this.memory.set(sha, Promise.resolve(f.content));
        this.keep(sha, f.content);
      }
    const t = await this.json<{ sha: string }>("/git/trees", { method: "POST", data: { base_tree: base, tree } });
    return (await this.json<{ sha: string }>("/git/commits", { method: "POST", data: { message, tree: t.sha, parents: [parent] } })).sha;
  };
  move = async (commit: string) => void (await this.json("/git/refs/heads/main", { method: "PATCH", data: { sha: commit, force: false } }));
  // A protected main only takes a pull request, also one that nobody has to approve. If it cannot go in now, the pull request is
  // closed with its branch, so that nothing is left waiting that is also waiting here.
  private shut = "";
  again = () => void (this.shut = "");
  through = async (commit: string, title: string) => {
    if (this.shut) throw new Shut(422, this.shut);
    const no = (why: string) => new Shut(422, (this.shut = `Main is protected on GitHub, and ${why}`));
    const branch = `brain/web-${commit.slice(0, 8)}`;
    await this.json("/git/refs", { method: "POST", data: { ref: `refs/heads/${branch}`, sha: commit } });
    try {
      const { number } = await this.json<{ number: number }>("/pulls", { method: "POST", data: { title: title.slice(0, 250), head: branch, base: "main", body: "Saved from the app. It goes in by itself." } }).catch((e: SourceError) => {
        if (e.until || e.status === 0 || e.status >= 500) throw e;
        throw no([403, 404].includes(e.status) ? "this token cannot open a pull request, which is the way in. Make another token with Contents and Pull requests in Read and write, and connect again. Or whoever runs the repository puts you in the bypass list of its rule." : `it does not take a pull request either. ${e.message}`);
      });
      const ways = ["merge", "squash", "rebase"];
      for (let time = 0; ; time++) {
        try {
          return (await this.json<{ sha: string }>(`/pulls/${number}/merge`, { method: "PUT", data: { sha: commit, merge_method: ways[0] } })).sha;
        } catch (e) {
          if (!(e instanceof SourceError) || e.until || ![403, 405, 422].includes(e.status)) throw e;
          // Some repositories only take one of the three ways.
          if (e.status === 405 && /merge commits? (?:are|is) not|(?:squash|rebase) merg\w+ (?:are|is) not|linear history|merge method/i.test(e.message) && ways.length > 1) ways.shift();
          // GitHub needs a moment to know if it can go in.
          else if (time < MERGE_WAITS.length && e.status === 405) await wait(MERGE_WAITS[time]);
          else throw no(`does not let this in by itself. ${e.message.replace(/\s+/g, " ").trim().replace(/\.?$/, ".")} Whoever runs the repository can put you in the bypass list of its rule, in Settings, Rules, or let a pull request in with 0 approvals.`);
        }
      }
    } finally {
      await this.json(`/git/refs/heads/${branch}`, { method: "DELETE", data: undefined }).catch(() => undefined);
    }
  };
  contains = async (commit: string, head: string) =>
    commit === head || ["behind", "identical"].includes((await this.json<{ status: string }>(`/compare/${head}...${commit}?per_page=1`)).status);
  commits = async (limit: number, path?: string): Promise<Commit[]> => {
    const list = await this.json<{ sha: string; commit: { message: string; author: { name: string; date: string } } }[]>(`/commits?sha=main&per_page=${limit}${path ? `&path=${encodeURIComponent(path)}` : ""}`);
    return list.map((c) => ({ sha: c.sha, message: c.commit.message.split("\n")[0], author: c.commit.author.name, date: c.commit.author.date }));
  };
  renamedFrom = async (commit: string, path: string) => {
    const { files } = await this.json<{ files?: { filename: string; status: string; previous_filename?: string }[] }>(`/commits/${commit}`);
    return files?.find((f) => f.filename === path && f.status === "renamed")?.previous_filename ?? null;
  };
  filesOf = async (commit: string) => ((await this.json<{ files?: { filename: string }[] }>(`/commits/${commit}`)).files ?? []).map((f) => f.filename);
}
