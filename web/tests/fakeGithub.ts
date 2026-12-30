import { createHash } from "node:crypto";

// The part of GitHub that the app uses, in memory. It answers what the documentation says: a file is written with the sha it
// had or it is a 409, a branch that exists cannot be made again, and "has it changed?" is a 304 when it has not.

type Tree = Map<string, string>; // path, sha of the blob
type Commit = { tree: string; parents: string[]; message: string; date: string };
export type Asked = { method: string; path: string; status: number; who: string; at: number };
type Answer = { status: number; body?: unknown; raw?: string; headers?: Record<string, string> };

const shaOf = (s: string) => createHash("sha1").update(s).digest("hex");
const blobSha = (s: Buffer) => createHash("sha1").update(`blob ${s.length}\0`).update(s).digest("hex"); // the one that git gives, and the app checks it

export const fakeGitHub = (files: Record<string, string> = {}, now: () => number = Date.now) => {
  const blobs = new Map<string, string>();
  const bytes = new Set<string>(); // the ones that are not text, with a letter for each byte
  const trees = new Map<string, Tree>();
  const commits = new Map<string, Commit>();
  const refs = new Map<string, string>();
  const asked: Asked[] = [];
  // A rule on main: it only takes a pull request, that goes in by itself or waits for somebody to approve it.
  const main = { rule: "" as "" | "pull request" | "approval", pulls: true, ways: ["merge", "squash", "rebase"], waits: 0 };
  const pulls: { head: string; title: string; open: boolean }[] = [];
  let count = 0;
  const blob = (s: string, letters: BufferEncoding = "utf8") => {
    const sha = blobSha(Buffer.from(s, letters));
    blobs.set(sha, s);
    return sha;
  };
  const tree = (t: Tree) => {
    const sha = shaOf(`tree ${JSON.stringify([...t].sort())}`);
    trees.set(sha, t);
    return sha;
  };
  const commit = (t: string, parents: string[], message: string) => {
    const sha = shaOf(`commit ${t} ${parents} ${message} ${count++}`);
    commits.set(sha, { tree: t, parents, message, date: new Date(now()).toISOString() });
    return sha;
  };
  const treeAt = (ref: string) => {
    const c = commits.get(refs.get(ref) ?? ref);
    return c && trees.get(c.tree);
  };
  if (Object.keys(files).length) refs.set("main", commit(tree(new Map(Object.entries(files).map(([p, s]) => [p, blob(s)]))), [], "Start"));

  const answer = (method: string, url: URL, headers: Headers, data: any): Answer => {
    const raw = headers.get("accept")?.includes("raw");
    if (url.pathname === "/user") return { status: 200, body: { login: headers.get("authorization")!.replace(/^Bearer /, ""), id: 1, email: null } };
    const owner = url.pathname.match(/^\/users\/([^/]+)$/);
    if (owner) return { status: 200, body: { type: "Organization" } };
    const path = decodeURIComponent(url.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, ""));
    const not = { status: 404, body: { message: "Not Found" } };
    if (!path) return { status: 200, body: { permissions: { push: true }, default_branch: "main" } };
    let m: RegExpMatchArray | null;
    if ((m = path.match(/^\/git\/refs?\/heads\/(.+)$/))) {
      const at = refs.get(m[1]);
      if (!at) return method === "DELETE" ? { status: 422, body: { message: "Reference does not exist" } } : not;
      if (method === "DELETE") return refs.delete(m[1]), { status: 204 };
      if (method === "PATCH" && m[1] === "main" && main.rule) return { status: 422, body: { message: "Repository rule violations found\n\nChanges must be made through a pull request.\n\n" } };
      if (method === "PATCH") refs.set(m[1], data.sha);
      return { status: 200, body: { object: { sha: refs.get(m[1]) } } };
    }
    if ((m = path.match(/^\/git\/matching-refs\/heads\/(.*)$/))) return { status: 200, body: [...refs].filter(([n]) => n.startsWith(m![1])).map(([n, sha]) => ({ ref: `refs/heads/${n}`, object: { sha } })) };
    if (path === "/git/refs") {
      const name = data.ref.replace("refs/heads/", "");
      if (refs.has(name)) return { status: 422, body: { message: "Reference already exists" } };
      refs.set(name, data.sha);
      return { status: 201, body: {} };
    }
    if (path === "/git/blobs") {
      const binary = data.encoding === "base64";
      const sha = binary ? blob(Buffer.from(data.content, "base64").toString("latin1"), "latin1") : blob(data.content);
      if (binary) bytes.add(sha);
      return { status: 201, body: { sha } };
    }
    if ((m = path.match(/^\/git\/blobs\/(.+)$/))) return blobs.has(m[1]) ? (raw ? { status: 200, raw: blobs.get(m[1]) } : { status: 200, body: { content: Buffer.from(blobs.get(m[1])!, bytes.has(m[1]) ? "latin1" : "utf8").toString("base64") } }) : not;
    if (path === "/git/trees") {
      const t: Tree = new Map(data.base_tree ? trees.get(data.base_tree) : []);
      for (const f of data.tree) f.sha === null ? t.delete(f.path) : t.set(f.path, f.sha ?? blob(f.content));
      return { status: 201, body: { sha: tree(t) } };
    }
    if ((m = path.match(/^\/git\/trees\/(.+)$/))) {
      const t = trees.get(m[1]) ?? treeAt(m[1]);
      return t ? { status: 200, body: { truncated: false, tree: [...t].map(([p, sha]) => ({ path: p, type: "blob", sha })) } } : not;
    }
    if (path === "/pulls") {
      if (!main.pulls) return { status: 403, body: { message: "Resource not accessible by personal access token" } };
      return { status: 201, body: { number: pulls.push({ head: refs.get(data.head)!, title: data.title, open: true }) } };
    }
    if ((m = path.match(/^\/pulls\/(\d+)\/merge$/))) {
      const p = pulls[Number(m[1]) - 1];
      if (main.waits-- > 0) return { status: 405, body: { message: "Base branch was modified. Review and try the merge again." } };
      if (main.rule === "approval") return { status: 405, body: { message: "Repository rule violations found\n\nAt least 1 approving review is required by reviewers with write access.\n\n" } };
      if (!main.ways.includes(data.merge_method)) return { status: 405, body: { message: `${data.merge_method === "merge" ? "Merge commits" : "Squash merges"} are not allowed on this repository.` } };
      refs.set("main", commit(commits.get(p.head)!.tree, data.merge_method === "merge" ? [refs.get("main")!, p.head] : [refs.get("main")!], p.title));
      p.open = false;
      return { status: 200, body: { sha: refs.get("main"), merged: true } };
    }
    if (path === "/git/commits") return { status: 201, body: { sha: commit(data.tree, data.parents, data.message) } };
    if ((m = path.match(/^\/git\/commits\/(.+)$/))) {
      const c = commits.get(m[1]);
      return c ? { status: 200, body: { tree: { sha: c.tree }, committer: { date: c.date } } } : not;
    }
    if (path === "/commits") {
      const out = [];
      for (let at = refs.get("main"); at; at = commits.get(at)!.parents[0]) out.push({ sha: at, commit: { message: commits.get(at)!.message, author: { name: "Example", date: commits.get(at)!.date } } });
      return { status: 200, body: out };
    }
    if ((m = path.match(/^\/commits\/(.+)$/))) return { status: 200, body: { sha: m[1], files: [] } };
    if (path.startsWith("/compare/")) return { status: 200, body: { status: "identical" } };
    if ((m = path.match(/^\/contents\/(.+)$/))) {
      const ref = method === "PUT" ? data.branch : url.searchParams.get("ref") ?? "main";
      const t = treeAt(ref);
      if (!t) return not;
      if (method === "PUT") {
        if ((t.get(m[1]) ?? undefined) !== data.sha) return { status: data.sha ? 409 : 422, body: { message: `${m[1]} does not match` } };
        const sha = blob(Buffer.from(data.content, "base64").toString());
        refs.set(ref, commit(tree(new Map(t).set(m[1], sha)), [refs.get(ref)!], data.message));
        return { status: data.sha ? 200 : 201, body: { content: { sha } } };
      }
      if (t.has(m[1])) return { status: 200, raw: blobs.get(t.get(m[1])!) };
      const inside = [...t].filter(([p]) => p.startsWith(`${m![1]}/`)).map(([p, sha]) => ({ name: p.slice(m![1].length + 1), path: p, sha }));
      if (!inside.length) return not;
      const etag = `"${shaOf(JSON.stringify(inside))}"`;
      return headers.get("if-none-match") === etag ? { status: 304, headers: { etag } } : { status: 200, body: inside, headers: { etag } };
    }
    throw new Error(`The GitHub of the tests does not know ${method} ${path}`);
  };
  const ask = (method: string, address: string, headers: Headers, body?: string | null) => {
    const url = new URL(address);
    const a = answer(method, url, headers, body ? JSON.parse(body) : undefined);
    asked.push({ method, path: url.pathname, status: a.status, who: headers.get("authorization")?.replace(/^Bearer /, "") ?? "", at: now() });
    return { status: a.status, headers: a.headers ?? {}, body: a.raw ?? (a.body === undefined ? "" : JSON.stringify(a.body)) };
  };
  const fetcher = (async (url: string, init: RequestInit = {}) => {
    const a = ask(init.method ?? "GET", url, new Headers(init.headers), init.body as string | undefined);
    return new Response([204, 304].includes(a.status) ? null : a.body, { status: a.status, headers: a.headers });
  }) as typeof fetch;
  return { ask, fetcher, asked, main, pulls, refs, commits, treeAt, blobs, branches: () => [...refs.keys()].filter((b) => b.startsWith("live/")), commit, tree, blob };
};
