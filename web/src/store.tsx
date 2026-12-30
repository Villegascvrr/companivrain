import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ask } from "./components/base/Dialog";
import { toast } from "./components/base/Toast";
import { decode } from "./lib/text/address";
import { openConfig } from "./lib/brain/brainFile";
import { forgetCalls, unsavedTakes } from "./lib/meetings/callsHere";
import { CONFIG_PATH, setConfig, team } from "./lib/brain/config";
import { forgetCrm, inCrm } from "./lib/crm/crm";
import { forgetCsv } from "./lib/tables/csv";
import { isText, titleOf, visible } from "./lib/docs/docs";
import { ExampleSource } from "./lib/brain/example";
import { isBinary } from "./lib/docs/files";
import { forgetFiles, GitHubSource } from "./lib/github/github";
import { useHash } from "./lib/text/hash";
import { forgetHistory } from "./lib/github/history";
import { calm, forgetLibrary } from "./lib/docs/library";
import { clearLocal, setPlace, typedCount, useLocal } from "./lib/screen/local";
import { forgetLookups } from "./lib/tables/lookup";
import { Conflict, loadRescued, type Op, type Rescued, type Saved, Saver, type SaveState } from "./lib/github/saver";
import { loadSession, placeOf, type Session, storeSession } from "./lib/github/session";
import { follow } from "./lib/crm/stageHistory";
import { type Source, SourceError, type TreeItem } from "./lib/github/source";
import { forgetTrouble, readWell, troubleWith } from "./lib/github/trouble";
import { dropLeft, type Left, leftIn, openBox, opsOf, takeLeft } from "./lib/github/unsent";

type Brain = {
  session: Session | null;
  // The person of brain.json who is using the app. What is saved is signed with it.
  me: string;
  source: Source | null;
  connect: (s: Session) => void;
  // Only in the example, where anybody can be anybody.
  switchPerson: (id: string) => void;
  // Forgets the token and removes from this browser the copy of the brain. False if the person stays.
  leave: () => Promise<boolean>;
  notice: string | null;
  sha: string | null;
  // What the app shows of the repository. Everything else (.claude, scripts) is reached with `blobOf`.
  files: TreeItem[];
  tree: TreeItem[];
  loading: boolean;
  error: string | null;
  updatedAt: Date | null;
  // What is on the screen was kept in this browser, and main has not been read since then. It can be old.
  oldFrom: Date | null;
  // Files that somebody else changed while the app was open.
  changed: string[];
  // False if main could not be read.
  refresh: () => Promise<boolean>;
  read: (path: string) => Promise<string>;
  blobOf: (path: string) => TreeItem | undefined;
  // Changes when the text of a file changes, here or in main. For the dependencies of an effect.
  stamp: (path: string) => string;
  save: (op: Op | Op[], now?: boolean) => Promise<void>;
  flush: () => Promise<void>;
  saveState: SaveState;
  retrySave: () => void;
  // What has been saved since the page was opened, with each file before and after.
  edits: Saved[];
  // What could not be saved because of a conflict, safe in this browser.
  rescued: Rescued[];
  discardRescued: (id: string) => void;
  // What somebody else wrote in this browser and has not gone out. It goes when they connect again.
  leftByOthers: Left[];
  discardLeft: (key: string) => void;
  titleFor: (path: string) => string;
};

const Ctx = createContext<Brain | null>(null);
export const useBrain = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useBrain needs a BrainProvider");
  return c;
};

const POLL_MS = 45_000;

// One example per page: changing person does not undo what has been edited.
let example: Promise<ExampleSource> | null = null;
let exampleAuthor = "";
const openExample = () => (example ??= (__BRAIN_INSIDE__ ? import("./lib/brain/exampleFiles").then((m) => m.exampleFiles) : Promise.resolve({})).then((files) => new ExampleSource(files, () => exampleAuthor)));

const forgetAll = () => {
  forgetCrm();
  forgetCsv();
  forgetLibrary();
  forgetLookups();
  forgetHistory();
  forgetTrouble();
};

const NOTHING: { tree: TreeItem[]; sha: string | null } = { tree: [], sha: null };

// What a file has inside: its text, or the address of a picture or of any other file that is not text.
const inside = (source: Source, sha: string, path: string) => (isBinary(path) && source.image ? source.image(sha, path) : source.blob(sha));

const settle = (s: Session | null) => {
  setPlace(placeOf(s), s?.kind !== "github" || s.remember);
  return s;
};

export const BrainProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(() => settle(loadSession()));
  const [source, setSource] = useState<Source | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [oldFrom, setOldFrom] = useState<Date | null>(null);
  const [changed, setChanged] = useState<string[]>([]);
  const [titles, setTitles] = useState<Map<string, string>>(new Map());
  const [, setRev] = useState(0);
  const shaRef = useRef<string | null>(null);
  const treeRef = useRef<Map<string, string>>(new Map());
  const saverRef = useRef<Saver | null>(null);
  // Readings of main are numbered. A slow one that arrives after a later one is thrown away, or the screen would go back.
  const asked = useRef(0);
  const applied = useRef(0);
  // The files that are on the screen and the commit they are of, always with the source they came from. React can show a new source
  // one moment before it lets go of the files of the old one, and then the ids of the example were asked of GitHub.
  const [held, setHeld] = useState<{ of: Source; tree: TreeItem[]; sha: string } | null>(null);
  const { tree, sha } = held && held.of === source ? held : NOTHING;
  // The source of the brain that somebody asked for. One that arrives late, or is still reading, would put its files on top of another brain.
  const mine = useRef<Source | null>(null);
  const take = (s: Source | null) => ((mine.current = s), setSource(s));
  // The commit whose tables and meetings have all arrived. Until then nothing says that the screen is up to date.
  const whole = useRef("");

  // ---------- The source ----------
  const place = session && (session.kind === "example" ? "example" : `${session.repo} ${session.token}`);
  useEffect(() => {
    applied.current = asked.current;
    shaRef.current = null;
    treeRef.current = new Map();
    whole.current = "";
    setHeld(null);
    setTitles(new Map());
    setChanged([]);
    setUpdatedAt(null);
    setOldFrom(null);
    setError(null);
    setLoading(false);
    take(null);
    if (!session) return;
    let alive = true;
    if (session.kind === "example") {
      void openExample().then((s) => alive && take(s));
      return () => void (alive = false);
    }
    const s = new GitHubSource(session.repo, session.token, session.remember);
    // What this browser had goes on the screen at once, and main is asked at the same time.
    s.ask();
    void (async () => {
      const had = await s.last().catch(() => null);
      const text = had && (await s.blob(had.items.find((i) => i.path === CONFIG_PATH)!.sha).catch(() => null));
      if (!alive) return;
      try {
        if (had && text) {
          setConfig(openConfig(text));
          treeRef.current = new Map(had.items.map((i) => [i.path, i.sha]));
          shaRef.current = had.commit;
          setHeld({ of: s, tree: had.items, sha: had.commit });
          setOldFrom(had.at);
          setLoading(true);
        }
      } catch {
        /* a brain.json that cannot be read: main says what there is now */
      }
      take(s);
    })();
    return () => {
      alive = false;
      s.close();
    };
  }, [place]); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = useCallback((s: Session) => {
    forgetAll();
    // What a browser that remembered had, one that does not remember does not keep.
    if (s.kind === "github" && !s.remember) void forgetFiles();
    setNotice(null);
    storeSession(s);
    setSession(settle(s));
  }, []);
  const switchPerson = useCallback((id: string) => {
    const s: Session = { kind: "example", person: id };
    storeSession(s);
    setSession(s);
  }, []);
  // What somebody has written stays in this browser: only `leave` removes it.
  const close = useCallback(async (why: string | null) => {
    await forgetFiles();
    await forgetCalls(!!why); // when GitHub closes the door, nobody was asked about the recordings, so they stay
    forgetAll();
    storeSession(null);
    setNotice(why);
    setSession(null);
    setConfig(null);
  }, []);

  const refresh = useCallback(async () => {
    if (!source || source !== mine.current) return false;
    const n = ++asked.current;
    const late = () => n <= applied.current || source !== mine.current;
    let shown = false; // this is the reading on the screen, and no other has come after it
    const arrive = async (head: string, items: Iterable<[string, string]>) => {
      [applied.current, shown] = [n, true];
      if (whole.current !== head) await Promise.all([...items].filter(([p]) => inCrm(p)).map(([, s]) => source.blob(s)));
      if (applied.current !== n || source !== mine.current) return;
      whole.current = head;
      setError(null);
      setUpdatedAt(new Date());
      setOldFrom(null);
      saverRef.current?.nudge();
    };
    try {
      const head = await source.head();
      if (late()) return true;
      if (head === shaRef.current) {
        await arrive(head, treeRef.current);
        return true;
      }
      setLoading(true);
      const items = await source.tree(head);
      const now = new Map(items.map((i) => [i.path, i.sha]));
      const before = treeRef.current;
      const conf = now.get(CONFIG_PATH);
      if (!conf) throw new Error("There is no brain.json in this repository.");
      const text = conf !== before.get(CONFIG_PATH) && !saverRef.current?.overlay.has(CONFIG_PATH) ? await source.blob(conf) : undefined;
      if (late()) return true;
      if (text !== undefined) setConfig(openConfig(text));
      if (before.size) setChanged(items.filter((i) => visible(i.path) && before.get(i.path) !== i.sha).map((i) => i.path));
      treeRef.current = now;
      shaRef.current = head;
      setHeld({ of: source, tree: items, sha: head });
      void saverRef.current?.settle(head);
      await arrive(head, now);
      return true;
    } catch (e) {
      if (shown && source === mine.current ? applied.current !== n : late()) return false;
      if (e instanceof SourceError && e.status === 401) void close("Your GitHub token has expired or has been deleted. Make another one and connect again. What you had written and not sent is still in this browser, and comes back then.");
      else setError((e as Error).message);
      return false;
    } finally {
      if (n === asked.current) setLoading(false);
    }
  }, [source, close]);

  useEffect(() => {
    if (!source) return;
    void refresh();
    if (source.kind === "example") return;
    // A tab that nobody looks at asks nothing. When it comes back it asks at once.
    const id = setInterval(() => document.hidden || void refresh(), POLL_MS);
    const onFocus = () => document.hidden || void refresh();
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
    };
  }, [source, refresh]);

  // Whoever opens the example is the first person of brain.json until they choose another.
  const people = sha ? team() : [];
  const me = people.find((p) => p.id === session?.person)?.id ?? people[0]?.id ?? "";
  if (session?.kind === "example") exampleAuthor = people.find((p) => p.id === me)?.name ?? "";

  // ---------- Saving ----------
  const repo = placeOf(session);
  const { saver, box } = useMemo(() => {
    if (!source || !me) return { saver: null, box: undefined };
    const readHead = async (p: string) => {
      const blob = treeRef.current.get(p);
      return blob === undefined ? null : inside(source, blob, p);
    };
    // The example lives in the page, so what has not been sent goes with it.
    const box = source.kind === "github" ? openBox(repo, me) : undefined;
    return { saver: new Saver(source, me, readHead, refresh, undefined, box, follow(me)), box };
  }, [source, me, refresh]); // eslint-disable-line react-hooks/exhaustive-deps
  saverRef.current = saver;
  const [past, setPast] = useState<Saved[]>([]);
  useEffect(() => {
    if (!saver) return;
    // The configuration is read from what has just been written here too, so a new name is on every screen at once.
    let seen = saver.version(CONFIG_PATH);
    const readConfig = async () => {
      seen = saver.version(CONFIG_PATH);
      const blob = treeRef.current.get(CONFIG_PATH);
      const text = saver.overlay.get(CONFIG_PATH) ?? (blob && source ? await source.blob(blob) : undefined);
      try {
        if (text !== undefined && source === mine.current) setConfig(openConfig(text));
      } catch (e) {
        toast((e as Error).message, undefined, true);
      }
      setRev((r) => r + 1);
    };
    const off = saver.subscribe(() => (saver.version(CONFIG_PATH) === seen ? setRev((r) => r + 1) : void readConfig()));
    // With something still to send, the browser asks before the tab is closed.
    const warn = (e: BeforeUnloadEvent) => {
      if (!saver.busy) return;
      void saver.flush();
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    // A phone closes the tabs that are behind without asking.
    const hidden = () => document.visibilityState === "hidden" && saver.busy && void saver.flush();
    document.addEventListener("visibilitychange", hidden);
    return () => {
      off();
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("beforeunload", warn);
      // Another person takes over: what the previous one had not sent goes out under their name.
      void saver.flush().then(() => {
        setPast((x) => [...x, ...saver.log]);
        saver.dispose();
      });
    };
  }, [saver]);
  useEffect(() => setPast([]), [source]);

  // What was waiting when a page was closed, or when the token expired, goes out now, done again on what main says today.
  const [leftByOthers, setLeftByOthers] = useState<Left[]>([]);
  const looking = useRef(false);
  useEffect(() => {
    if (!saver || !box || !updatedAt || looking.current) return;
    looking.current = true;
    let others: Left[] = [];
    void takeLeft(repo, box.key, async (left) => {
      others = left.filter((l) => l.person !== me);
      let sent = 0;
      const not: string[] = [];
      const ids = new Map<string, string>();
      for (const l of left.filter((x) => x.person === me))
        for (const c of l.changes) {
          const before = [...ids];
          try {
            await saver.enqueue(opsOf(c, ids));
            sent++;
          } catch (e) {
            if (!(e instanceof Conflict)) return; // it cannot be read now, so the rest waits for the next time
            ids.clear();
            before.forEach(([a, b]) => ids.set(a, b));
            saver.rescue(c, e.message);
            not.push(c.labels.join("; "));
          }
          dropLeft(l.key, c.id);
        }
      if (sent) toast(sent === 1 ? "A change that had not been sent is on its way" : `${sent} changes that had not been sent are on their way`);
      if (not.length) toast(`Somebody else has changed the same since, so this waits in Not saved: ${not.join(", ")}`, undefined, true);
      setRev((r) => r + 1);
    }).finally(() => {
      looking.current = false;
      setLeftByOthers((was) => (was.length || others.length ? others : was));
    });
  }, [saver, box, updatedAt, repo, me]);
  const discardLeft = useCallback((key: string) => {
    dropLeft(key);
    setLeftByOthers((l) => l.filter((x) => x.key !== key));
  }, []);

  const overlay = saver?.overlay ?? new Map<string, string>();
  const overlayKey = [...overlay].map(([p, text]) => (text ? p : `${p} gone`)).sort().join("|");
  // What has been written here and is not in main yet is also in the list.
  const all = useMemo(() => {
    const known = new Set(tree.map((i) => i.path));
    return [...tree.filter((i) => overlay.get(i.path) !== ""), ...[...overlay.keys()].filter((p) => !known.has(p) && overlay.get(p)).map((p) => ({ path: p, sha: `local:${p}` }))];
  }, [tree, overlayKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const files = useMemo(() => all.filter((i) => visible(i.path) && isText(i.path)), [all]);
  const byPath = useMemo(() => new Map(all.map((i) => [i.path, i])), [all]);
  const blobOf = useCallback((p: string) => byPath.get(p), [byPath]);
  const read = useCallback(
    async (p: string) => {
      const here = saver?.overlay.get(p);
      if (here) return here;
      const item = byPath.get(p);
      if (!item || !source) throw new Error(`There is no ${p}`);
      try {
        const text = await inside(source, item.sha, p);
        readWell(p);
        return text;
      } catch (e) {
        troubleWith(p, `could not be read. ${(e as Error).message}`);
        throw e;
      }
    },
    [byPath, source, saver],
  );
  const stamp = (p: string) => `${byPath.get(p)?.sha ?? ""}:${saver?.version(p) ?? 0}`;
  const save = useCallback(async (op: Op | Op[], now?: boolean) => {
    if (!saver) throw new Error("There is no brain connected.");
    await saver.enqueue(op, now);
  }, [saver]);
  const flush = useCallback(async () => saver?.flush(), [saver]);

  // ---------- Titles ----------
  // A document is called by its title and never by the name of its file. The CRM comes first.
  const settled = !!(updatedAt || oldFrom);
  useEffect(() => {
    if (!source || !tree.length || !settled) return;
    let alive = true;
    const out = new Map<string, string>();
    // All at once: the source knows how to ask for many files.
    void calm().then(() => (alive ? Promise.all(tree.filter((i) => visible(i.path) && i.path.endsWith(".md")).map(async (i) => {
      const text = await source.blob(i.sha).catch(() => null);
      if (text !== null) out.set(i.path, titleOf(i.path, text));
    })) : null)).then(() => alive && setTitles(out));
    return () => {
      alive = false;
    };
  }, [source, tree, settled]);
  const titleFor = useCallback(
    (p: string) => {
      const here = saver?.overlay.get(p);
      return here !== undefined ? titleOf(p, here) : titles.get(p) ?? titleOf(p);
    },
    [titles, saver, overlayKey], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const leave = useCallback(async () => {
    if (saver?.busy) await saver.flush().catch(() => undefined);
    const left = leftIn(repo).filter((l) => l.key !== box?.key);
    const count = (n: number, one: string, many: string) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
    const lost = [
      ...count((saver?.unsent ?? 0) + left.reduce((n, l) => n + l.changes.length, 0), "change that has not been sent", "changes that have not been sent"),
      ...count(loadRescued().length, "change in Not saved", "changes in Not saved"),
      ...count(await unsavedTakes(), "recording of a call", "recordings of calls"),
      ...count(typedCount(), "form or document half written", "forms or documents half written"),
    ];
    if (lost.length && !(await ask(`Only this browser has this: ${lost.join(", ")}. Leaving removes it, and it cannot be brought back. Leave anyway?`, "Leave"))) return false;
    saver?.forget();
    left.forEach((l) => dropLeft(l.key));
    clearLocal(["favourites"]);
    await close(null);
    return true;
  }, [saver, box, repo, close]);

  const value: Brain = {
    session, me, source, connect, switchPerson, leave, notice, sha, files, tree: all, loading, error, updatedAt, oldFrom, changed, refresh, read, blobOf, stamp, save, flush,
    saveState: saver?.state ?? { kind: "idle" },
    retrySave: () => saver?.retry(),
    edits: [...past, ...(saver?.log ?? [])],
    rescued: loadRescued(),
    discardRescued: (id) => saver?.discardRescued(id),
    leftByOthers,
    discardLeft,
    titleFor,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};

// ---------- Routes ----------
// After the hash, so the app works on any static host. Its screens hang from #/app and the rest is the public site.
export const useRoute = () => {
  const [path, query = ""] = useHash().slice(1).split("?");
  const segs = path.split("/").filter(Boolean).slice(1);
  return { view: segs[0] ?? "", rest: decode(segs.slice(1).join("/")), params: new URLSearchParams(query) };
};
export const go = (h: string) => {
  window.location.hash = h;
};
// A table that the company made opens in its own screen, wherever it is linked from.
export const fileHref = (path: string, hash?: string) => /^tables\/[^/]+\.csv$/.test(path) ? `#/app/table/${encodeURI(path.slice(7, -4))}` : `#/app/doc/${encodeURI(path)}${hash ? `?h=${encodeURIComponent(hash)}` : ""}`;
export const editHref = (path: string) => `#/app/edit/${encodeURI(path)}`;
export const companyHref = (id: string) => `#/app/company/${id}`;

// ---------- Favourites, in this browser ----------
const NONE: string[] = [];
export const useFavourites = () => {
  const [favourites, set] = useLocal<string[]>("favourites", NONE);
  return { favourites, toggle: (p: string) => set(favourites.includes(p) ? favourites.filter((x) => x !== p) : [...favourites, p]) };
};
