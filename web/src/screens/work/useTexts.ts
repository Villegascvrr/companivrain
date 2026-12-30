import { useEffect, useState } from "react";
import { useRetry } from "../../lib/screen/useFile";
import { useBrain } from "../../store";

// Many files at once, by path, and kept up to date. Undefined until all of them have been read, and if one cannot be, it is
// asked for again: without the queue of another campaign, nobody would know that it has written to the same people. A file that changes keeps the
// old text on the screen until the new one is here.
export const useTexts = (paths: string[]): Record<string, string> | undefined => {
  const { read, stamp, sha } = useBrain();
  const key = sha ? paths.map((p) => `${p}=${stamp(p)}`).join("|") : null;
  const [texts, setTexts] = useState<Record<string, string>>();
  const { attempt, again } = useRetry();
  useEffect(() => {
    if (key === null) return;
    let alive = true;
    let stop = () => {};
    const out: Record<string, string> = {};
    const queue = [...paths];
    const worker = async () => {
      for (let p = queue.shift(); p !== undefined && alive; p = queue.shift()) {
        out[p] = await read(p);
      }
    };
    void Promise.all(Array.from({ length: 8 }, worker)).then(() => alive && setTexts(out), () => alive && (stop = again()));
    return () => {
      alive = false;
      stop();
    };
  }, [key, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  return texts;
};
