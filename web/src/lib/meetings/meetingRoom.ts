import { useCallback, useEffect, useRef, useState } from "react";
import { request } from "../github/github";
import { branchOf, LiveRoom, type View } from "./liveRoom";
import { nameOf, readLocal, writeLocal } from "../screen/local";
import { applyMark, type Mark, type MarkOp } from "./meetingMarks";
import type { Session } from "../github/session";

// The marks of a document in meeting mode. This browser keeps them for some hours after the last change and shares them
// between its tabs at once. With a brain on GitHub they also go to the other computers, in a few seconds (liveRoom.ts).

const LIFE_MS = 12 * 60 * 60 * 1000;
type Kept = { marks: Mark[]; at: number; removed?: string[] };
type Said = { t: "op"; op: MarkOp } | { t: "here"; tab: string } | { t: "bye"; tab: string };
export type Away = Pick<View, "here" | "state" | "why">;

const keyOf = (doc: string) => `marks-${doc}`;
const load = (doc: string): Required<Kept> => {
  const kept = readLocal<Kept | null>(keyOf(doc), null);
  return { marks: [], removed: [], at: 0, ...(kept && Date.now() - kept.at < LIFE_MS ? kept : {}) };
};

export const useMeetingRoom = (doc: string, me: string, session: Session | null) => {
  const [marks, setMarks] = useState<Mark[]>([]);
  const [tabs, setTabs] = useState(1);
  // What is already in the document, so that it is not written twice.
  const [noted, setNoted] = useState<string[]>(() => readLocal(`meeting-noted-${doc}`, []));
  const [away, setAway] = useState<Away | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const room = useRef<LiveRoom | null>(null);
  const token = session?.kind === "github" ? session.token : "";
  const repo = session?.kind === "github" ? session.repo : "";

  useEffect(() => {
    if (!repo) return;
    const open = () => {
      const { marks, removed, at } = load(doc);
      let last = JSON.stringify([marks, removed]);
      setAway({ here: [], state: "joining", why: "" });
      const r = new LiveRoom((path, init, accept) => request(token, `/repos/${repo}${path}`, init, accept), branchOf(doc), me, Math.random().toString(36).slice(2), { marks, removed, noted: readLocal(`meeting-noted-${doc}`, []) }, (v) => {
        setAway({ here: v.here, state: v.state, why: v.why });
        const now = JSON.stringify([v.marks, v.removed]);
        if (now !== last) {
          last = now;
          writeLocal(keyOf(doc), { marks: v.marks, removed: v.removed, at: Math.max(at, Date.now()) } satisfies Kept);
          setMarks(v.marks);
        }
        setNoted((was) => {
          if (v.noted.length === was.length && v.noted.every((id) => was.includes(id))) return was;
          writeLocal(`meeting-noted-${doc}`, v.noted);
          return v.noted;
        });
      });
      r.hidden = document.hidden;
      room.current = r;
      r.start();
    };
    open();
    const seen = () => {
      if (!room.current) return;
      room.current.hidden = document.hidden;
      if (!document.hidden) room.current.start();
    };
    const hide = () => room.current?.drop();
    // The browser can bring back a page that was closed, as it was.
    const show = (e: PageTransitionEvent) => e.persisted && open();
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    return () => {
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", show);
      void room.current?.leave();
      room.current = null;
    };
  }, [doc, me, repo, token]);

  useEffect(() => {
    setMarks(load(doc).marks);
    const c = new BroadcastChannel(nameOf(`meeting-${doc}`));
    channel.current = c;
    const tab = Math.random().toString(36).slice(2);
    const others = new Set<string>();
    const here: Said = { t: "here", tab };
    c.onmessage = ({ data }: MessageEvent<Said>) => {
      if (data.t === "op") return room.current ? room.current.do(data.op, true) : setMarks((m) => applyMark(m, data.op));
      if (data.t === "bye") others.delete(data.tab);
      else if (!others.has(data.tab)) {
        others.add(data.tab);
        c.postMessage(here);
      }
      setTabs(others.size + 1);
    };
    c.postMessage(here);
    const bye = () => c.postMessage({ t: "bye", tab } satisfies Said);
    window.addEventListener("pagehide", bye);
    return () => {
      window.removeEventListener("pagehide", bye);
      bye();
      c.close();
      channel.current = null;
    };
  }, [doc]);

  const send = useCallback((op: MarkOp) => {
    if (room.current) room.current.do(op);
    else {
      const next = applyMark(load(doc).marks, op);
      writeLocal(keyOf(doc), { marks: next, at: Date.now() } satisfies Kept);
      setMarks(next);
    }
    channel.current?.postMessage({ t: "op", op } satisfies Said);
  }, [doc]);
  const note = useCallback((ids: string[]) => {
    setNoted(ids);
    writeLocal(`meeting-noted-${doc}`, ids);
    room.current?.note(ids);
  }, [doc]);
  return { marks, tabs, noted, away, send, note };
};
