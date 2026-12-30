import { useCallback, useEffect, useRef, useState } from "react";
import { memberName } from "../lib/brain/config";
import { lineBreakOf } from "../lib/tables/csvRows";
import { splitFront, stampFront } from "../lib/docs/docs";
import { readLocal, writeLocal } from "../lib/screen/local";
import { merge3, mergeDoc } from "../lib/github/merge3";
import { Conflict, type Op } from "../lib/github/saver";
import { authorOf } from "../lib/github/source";
import { fileHref, go, useBrain } from "../store";

// Saving while somebody writes, for the two editors. What is typed is kept in the browser at once and goes to the brain after
// a pause, with "Done" or on leaving. It is applied on the newest text: if somebody else has changed other parts, both
// changes are joined, and if they are the same lines the person is told and nothing is overwritten.

const AUTOSAVE_MS = 15_000;
const DRAFT_MS = 400;
type Draft = { base: string; text: string };
const NONE: Record<string, Draft> = {};
export const lf = (t: string) => t.replace(/\r\n/g, "\n");
const bodyOf = (t: string) => splitFront(lf(t)).body;

// `write` gives the whole text as it is in the editor, or null if it cannot be saved yet.
// `typed` gives what there is even then, for the copy that stays in the browser.
// `beside` gives what goes in the same save, like the pictures that have just been put in.
export const useSaving = (path: string, write: () => string | null, typed = write, beside: () => Op[] = () => []) => {
  const { me, session, source, read, stamp, blobOf, save, flush, titleFor } = useBrain();
  const doc = path.endsWith(".md");
  const base = useRef<string | null>(null); // the text that the editor stands on
  const touchedRef = useRef(false);
  const joined = useRef(false);
  const autosave = useRef<ReturnType<typeof setTimeout>>();
  const keep = useRef<ReturnType<typeof setTimeout>>();
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  const [others, setOthers] = useState<{ joined: boolean; who: string } | null>(null);
  const [opened, setOpened] = useState(0);

  // The example and a brain of your own can have the same file.
  const key = `${session?.kind === "github" ? session.repo : "example"}:${path}`;
  const forgetDraft = () => {
    clearTimeout(keep.current);
    const { [key]: gone, ...rest } = readLocal("drafts", NONE);
    if (gone) writeLocal("drafts", rest);
  };
  const clean = () => {
    touchedRef.current = false;
    setDirty(false);
    setConflict(null);
    forgetDraft();
  };

  const push = async (now = false, force = false) => {
    const from = base.current;
    if (from === null || (!touchedRef.current && !force)) return;
    clearTimeout(autosave.current);
    const text = write();
    if (text === null) return;
    // Something typed and taken back is not a change.
    if (!force && lf(text) === lf(from)) return clean();
    const crlf = lineBreakOf(from) === "\r\n";
    const finish = (t: string) => {
      const out = doc ? stampFront(lf(t), me) : lf(t);
      return crlf ? out.replace(/\n/g, "\r\n") : out;
    };
    const mine = finish(text);
    touchedRef.current = false;
    try {
      await save([...beside(), {
        path,
        label: `edit "${titleFor(path)}"`,
        apply: (is) => {
          if (is === null) throw new Conflict("This document is no longer there.");
          if (force || lf(is) === lf(from) || is === mine) return mine;
          const both = (doc ? mergeDoc : merge3)(lf(from), lf(mine), lf(is));
          if (both === null) throw new Conflict("Somebody else has changed the same lines of this document while you were writing.");
          joined.current = true;
          return finish(both);
        },
      }], now);
      base.current = mine;
      // Something could have been typed while it was being saved.
      if (!touchedRef.current) clean();
    } catch (e) {
      touchedRef.current = true;
      setConflict((e as Error).message);
    }
  };
  // The timers and the way out use the last one, or they would save as whoever opened the document.
  const last = useRef(push);
  last.current = push;
  const draft = useRef(typed);
  draft.current = typed;
  // What is typed goes to this browser at once if the page is closing or the editor goes away, and not after its pause.
  const keepNow = useRef(() => undefined as void);
  keepNow.current = () => {
    clearTimeout(keep.current);
    const text = touchedRef.current ? draft.current() : null;
    if (text !== null && base.current !== null) writeLocal("drafts", { ...readLocal("drafts", NONE), [key]: { base: base.current, text } });
  };
  useEffect(() => {
    const now = () => keepNow.current();
    window.addEventListener("pagehide", now);
    window.addEventListener("beforeunload", now);
    document.addEventListener("visibilitychange", now);
    return () => {
      window.removeEventListener("pagehide", now);
      window.removeEventListener("beforeunload", now);
      document.removeEventListener("visibilitychange", now);
      now();
      clearTimeout(autosave.current);
      void last.current(true);
    };
  }, []);
  const touched = useCallback(() => {
    touchedRef.current = true;
    setDirty(true);
    clearTimeout(keep.current);
    keep.current = setTimeout(() => keepNow.current(), DRAFT_MS);
    clearTimeout(autosave.current);
    autosave.current = setTimeout(() => void last.current(), AUTOSAVE_MS);
  }, [key]);

  // The editor says which text it has opened, and gets what was written the last time and never saved.
  const open = (text: string): Draft | null => {
    base.current = text;
    joined.current = false;
    setOthers(null);
    setConflict(null);
    setOpened((n) => n + 1);
    const left = readLocal("drafts", NONE)[key];
    if (left && lf(left.text) !== lf(text) && lf(left.text) !== lf(left.base)) return left;
    if (left) forgetDraft();
    return null;
  };
  const recover = (d: Draft) => {
    base.current = d.base;
    touched();
  };

  // If what is in the brain is not what the editor stands on, somebody else has written in it.
  const at = blobOf(path) ? stamp(path) : "";
  useEffect(() => {
    if (!at || !opened) return;
    let alive = true;
    void (async () => {
      const text = await read(path).catch(() => null);
      if (!alive || text === null || base.current === null) return;
      if (bodyOf(text) === bodyOf(base.current)) return setOthers(null);
      const list = await source?.commits(5, path).catch(() => []);
      const authors = list?.map(authorOf) ?? [];
      // Once they are joined, the newest change is one's own.
      const by = joined.current ? authors.find((a) => a !== me) : authors[0];
      if (alive) setOthers({ joined: joined.current, who: !by ? "Somebody else" : by === me ? "You" : memberName(by) });
    })();
    return () => {
      alive = false;
    };
  }, [at, opened]); // eslint-disable-line react-hooks/exhaustive-deps

  // Saves and then goes, so the next screen reads what has just been written.
  const leaveTo = async (href: string) => {
    await push(true);
    if (touchedRef.current) return; // It could not be saved, and the reason is on the screen.
    go(href);
  };
  const done = async () => {
    await push(true);
    if (touchedRef.current) return;
    await flush();
    go(fileHref(path));
  };
  return { dirty, conflict, others, open, touched, recover, forgetDraft, push, leaveTo, done };
};
export type Saving = ReturnType<typeof useSaving>;
