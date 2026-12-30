import { useState, type ReactNode } from "react";
import { Go } from "./Go";

/** The end of every page. One thing to do next, and only one. */
export const Next = ({ title, children, href, go }: { title: string; children: ReactNode; href: string; go: string }) => (
  <section className="s-band s-next">
    <div className="s-in">
      <div><h2>{title}</h2><p className="s-lead">{children}</p></div>
      <Go href={href}>{go}</Go>
    </div>
  </section>
);

/** The names of the files get in the way of somebody who is reading for the first time. They come out with a button. */
export function useFiles() {
  const [on, setOn] = useState(false);
  const button = <button type="button" className="s-files" aria-pressed={on} onClick={() => setOn(!on)}>{on ? "Hide the files" : "Show the files"}</button>;
  return [button, on ? "" : "no-files"] as const;
}
