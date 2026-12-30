import { useEffect, useMemo, useState } from "react";
import { useBrain } from "../../store";
import { parseRows, type Row } from "../tables/csv";
import { nextTry, onTryNow } from "../github/trouble";

// Runs again what could not be read, after a while or when somebody asks. `attempt` goes in the dependencies of the effect.
export const useRetry = () => {
  const [attempt, setAttempt] = useState(0);
  return {
    attempt,
    // Gives back how to forget it.
    again: () => {
      const go = () => setAttempt((n) => n + 1);
      const timer = setTimeout(go, nextTry(attempt));
      const off = onTryNow(go);
      return () => (clearTimeout(timer), off());
    },
  };
};

// The text of one file, kept up to date. `undefined` while it is read, null if it is not there. One that is there and cannot be
// read stays undefined, and it is asked for again: whoever took it for an empty one would say what is not true.
export const useFile = (path: string): string | null | undefined => {
  const { read, blobOf, stamp, sha } = useBrain();
  const at = stamp(path);
  const [text, setText] = useState<string | null | undefined>(undefined);
  const { attempt, again } = useRetry();
  useEffect(() => {
    if (!sha) return;
    let alive = true;
    let stop = () => {};
    (blobOf(path) ? read(path) : Promise.resolve(null)).then((t) => alive && setText(t), () => alive && (stop = again()));
    return () => {
      alive = false;
      stop();
    };
  }, [path, at, !!sha, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  return text;
};
// The rows of a table, or null while it is read. A table that does not exist yet is empty.
export const useTable = (path: string): Row[] | null => {
  const text = useFile(path);
  return useMemo(() => (text === undefined ? null : parseRows(text ?? "")), [text]);
};
