import React, { useEffect, useState } from "react";
import { memberName } from "../../lib/brain/config";
import { dayOf, shortDate, today } from "../../lib/text/dates";
import { countChanges, diffLines, hunksOf } from "../../lib/github/diff";
import { splitFront, stampFront } from "../../lib/docs/docs";
import { relocated } from "../../lib/docs/pages";
import { Conflict } from "../../lib/github/saver";
import { authorOf, type Commit, messageOf } from "../../lib/github/source";
import { useBrain } from "../../store";
import { Drawer, DrawerHead } from "../base/Drawer";
import { Markdown } from "./Markdown";
import { Skeleton } from "../base/Skeleton";
import { useRun } from "../base/useRun";

// Who changed a file and when, how it was, and going back to it.

export const commitWhen = (iso: string) => {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const day = dayOf(iso);
  return `${day === today() ? "today" : shortDate(day)} ${time}`;
};

// The lines that change from one text to another, with a little around them. Also used by Changes.
export const Diff: React.FC<{ before: string; after: string; max?: number }> = ({ before, after, max = 200 }) => {
  const hunks = hunksOf(diffLines(before, after));
  return (
    <div className="v-diff">
      {hunks.slice(0, max).map((h, i) => (h.kind === "gap" ? <div key={i} className="muted small">{h.n === 1 ? "one line the same" : `${h.n} lines the same`}</div> : <div key={i} className={h.kind === "same" ? "d-same" : `d-${h.kind}`}>{h.text || " "}</div>))}
      {hunks.length > max && <div className="muted small">and {hunks.length - max} lines more</div>}
    </div>
  );
};

export const Versions: React.FC<{ path: string; current: string; onClose: () => void }> = ({ path, current, onClose }) => {
  const { me, source } = useBrain();
  const run = useRun();
  const [list, setList] = useState<(Commit & { at: string })[] | null>(null);
  const [at, setAt] = useState<{ commit: Commit; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!source) return;
    // A page that was moved goes on with the versions it had in its old place.
    void (async () => {
      const out: (Commit & { at: string })[] = [];
      let at: string | null = path;
      while (at && out.length < 30) {
        const here: string = at;
        const some = (await source.commits(30 - out.length, here)).filter((c) => !out.some((o) => o.sha === c.sha));
        out.push(...some.map((c) => ({ ...c, at: here })));
        const oldest = some[some.length - 1];
        at = oldest && out.length < 30 && source.renamedFrom ? await source.renamedFrom(oldest.sha, here).catch(() => null) : null;
      }
      setList(out);
    })().catch((e: Error) => setError(e.message));
  }, [source, path]);

  const look = async (commit: Commit & { at: string }) => {
    try {
      const old = await source!.textAt(commit.sha, commit.at);
      const text = old && relocated(old, commit.at, path);
      if (text === null) return setError("The file did not exist in that version.");
      setError(null);
      setAt({ commit, text });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const doc = path.endsWith(".md");
  // Of a document, the text is compared without its header, which changes with every save.
  const body = (t: string) => (doc ? splitFront(t).body : t);
  const same = !!at && body(at.text) === body(current);
  const counts = at ? countChanges(diffLines(body(current), body(at.text))) : null;
  const restore = async () => {
    if (!at) return;
    const back = {
      path,
      label: `go back to the version of ${commitWhen(at.commit.date)}`,
      apply: (now: string | null) => {
        if (now === null) throw new Conflict("The file is no longer there.");
        return doc ? stampFront(at.text, me) : at.text;
      },
    };
    if (await run(back, "Version restored", { path, label: "undo going back", apply: () => current }, true)) onClose();
  };

  return (
    <Drawer onClose={onClose} className="wide" label="Versions">
      <DrawerHead onClose={onClose}>Versions</DrawerHead>
      {error && <div className="error">{error}</div>}
      {!list && !error && <Skeleton title={false} lines={5} />}
      <div className="versions">
        {list?.map((c, i) => (
          <button key={c.sha} className={`version ${at?.commit.sha === c.sha ? "on" : ""}`} onClick={() => void look(c)}>
            <span className="v-when">{commitWhen(c.date)}{i === 0 ? " · the current one" : ""}</span>
            <span className="v-who">{memberName(authorOf(c))}</span>
            <span className="v-what">{messageOf(c)}</span>
          </button>
        ))}
      </div>
      {at && (
        <div className="version-view">
          <div className="v-actions">
            <b>How it was, {commitWhen(at.commit.date)}</b>
            {same ? <span className="tag ok">The same as now</span> : <button className="primary" onClick={() => void restore()}>Go back to this version</button>}
          </div>
          {!same && counts && (
            <>
              <div className="muted small">If you go back to it, green is what returns ({counts.added}) and red is what goes ({counts.removed}).</div>
              <Diff before={body(current)} after={body(at.text)} max={60} />
            </>
          )}
          <div className="v-text">{doc ? <Markdown text={body(at.text)} from={path} /> : <pre>{at.text.slice(0, 20000)}</pre>}</div>
        </div>
      )}
    </Drawer>
  );
};
