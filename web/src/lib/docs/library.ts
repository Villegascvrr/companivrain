import { useEffect, useState } from "react";
import { useBrain } from "../../store";
import { isArchive, resolveLink, splitFront, titleOf } from "./docs";
import { MEETING } from "../meetings/meetings";
import { spaced, tokens } from "../crm/names";
import { useRetry } from "../screen/useFile";

// Every document of the brain, read once per version of the repository and shared by the search, the links between
// documents, the files that mention a company and the palette.

export type Doc = { path: string; title: string; updated: string; status: string; source: string; archived: boolean; body: string; words: string };
export type Library = { docs: Doc[]; byPath: Map<string, Doc> };

let shared: { key: string; promise: Promise<Library>; data: Library | null; short?: boolean } | null = null;
export const forgetLibrary = () => void (shared = null);

// When the browser has painted what it had to paint. The documents can wait until then.
export const calm = () => new Promise<void>((ok) => (typeof requestIdleCallback === "undefined" ? setTimeout(ok, 300) : requestIdleCallback(() => ok(), { timeout: 2000 })));

const readDoc = (path: string, text: string): Doc => {
  const { fields, body } = splitFront(text);
  const title = titleOf(path, text);
  return { path, title, updated: fields.updated ?? path.match(MEETING)?.[1] ?? "", status: fields.status ?? "", source: fields.source ?? "", archived: isArchive(path) || fields.status === "archived", body, words: spaced(`${title} ${body}`) };
};

export const useLibrary = (): Library | null => {
  const { files, read, sha, stamp, updatedAt, oldFrom } = useBrain();
  const paths = files.filter((f) => f.path.endsWith(".md")).map((f) => f.path);
  const key = sha && (updatedAt || oldFrom) ? paths.map((p) => `${p}=${stamp(p)}`).join("|") : "";
  const [data, setData] = useState<Library | null>(() => shared?.data ?? null);
  const { attempt, again } = useRetry();
  useEffect(() => {
    if (!key) return;
    let alive = true;
    let stop = () => {};
    if (shared?.key !== key || shared.short) {
      const old = shared?.data;
      const entry: NonNullable<typeof shared> = {
        key,
        data: null,
        promise: (async () => {
          const docs: Doc[] = [];
          await calm();
          await Promise.all(paths.map(async (p) => {
            const text = await read(p).catch(() => null);
            if (text === null) return void (entry.short = true); // components/base/Unread.tsx names it, and it is asked for again
            const was = old?.byPath.get(p);
            docs.push(was && was.body === splitFront(text).body && was.title === titleOf(p, text) ? was : readDoc(p, text));
          }));
          docs.sort((a, b) => a.path.localeCompare(b.path));
          return { docs, byPath: new Map(docs.map((d) => [d.path, d])) };
        })(),
      };
      entry.promise.then((d) => (entry.data = d), () => shared === entry && (shared = null));
      shared = entry;
    }
    const entry = shared!;
    entry.promise.then((d) => alive && (setData(d), entry.short && (stop = again())), () => alive && (stop = again()));
    return () => {
      alive = false;
      stop();
    };
  }, [key, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  return data;
};

const LINK = /\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
export const linksOf = (d: Doc) => [...new Set([...d.body.matchAll(LINK)].flatMap((m) => resolveLink(d.path, m[1])?.path ?? []))].filter((p) => p !== d.path);
export const backlinksOf = (lib: Library, path: string) => lib.docs.filter((d) => d.path !== path && linksOf(d).includes(path));
// Documents that name a company or its people, by any of their names or by their id.
export const mentions = (lib: Library, names: string[]) => {
  const wanted = names.filter((n) => tokens(n).length).map(spaced);
  return lib.docs.filter((d) => wanted.some((w) => d.words.includes(w)));
};
