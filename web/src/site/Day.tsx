import { useEffect, useMemo, useState } from "react";
import type { Repo, Routine } from "./repo";
import { inWords, isPlain } from "./words";
import { calm, useSeen } from "./seen";

type Job = { r: Routine; at: number; time: string; daily: boolean };
const START = 6.5, END = 22;
const clock = (t: number) => `${String(Math.floor(t)).padStart(2, "0")}:${String(Math.floor((t % 1) * 60)).padStart(2, "0")}`;

/** The routines of the example on the clock of one day. The hand goes round by itself. */
export function Day({ repo }: { repo: Repo }) {
  const [ref, seen] = useSeen<HTMLDivElement>(0.4);
  const [now, setNow] = useState(START);
  const jobs = useMemo(
    () =>
      repo.routines
        .flatMap((r): Job[] => {
          const [m, h, day, , week] = r.cron.split(" ");
          return h.split(",").map((x) => ({ r, at: +x + +m / 60, time: `${x.padStart(2, "0")}:${m.padStart(2, "0")}`, daily: day === "*" && (week === "*" || week === "1-5") }));
        })
        .sort((a, b) => a.at - b.at),
    [repo],
  );
  useEffect(() => {
    if (!seen) return;
    if (calm()) return setNow(END);
    const start = performance.now();
    const t = setInterval(() => {
      const at = START + ((performance.now() - start) / 11000) * (END - START);
      setNow(Math.min(END, at));
      if (at > END) clearInterval(t);
    }, 60);
    return () => clearInterval(t);
  }, [seen]);
  const place = (t: number) => `${((t - START) / (END - START)) * 100}%`;
  const last = [...jobs].reverse().find((j) => j.at <= now) ?? jobs[0];
  return (
    <section className="s-band s-deep">
      <div className="s-in">
        <div className="s-top">
          <h2>{repo.routines.length} jobs you can turn on, <em>and they run alone</em></h2>
          <p className="s-lead">Each one has to leave something behind. One that says all is well and leaves nothing is shown as a problem.</p>
        </div>
        <div className="day" ref={ref}>
          <div className="day-line">
            {[7, 9, 11, 13, 15, 17, 19, 21].map((h) => <span key={h} className="day-hour" style={{ left: place(h) }}>{h}:00</span>)}
            <i className="day-done" style={{ width: place(now) }} />
            {jobs.map((j, i) => <button key={i} className={j.daily ? "daily" : ""} data-on={j.at <= now || undefined} aria-label={`${j.time}, ${j.r.name}`} style={{ left: place(j.at), top: `${-14 - (i % 3) * 22}px` }} onMouseEnter={() => seen && now >= END && setNow(j.at)} />)}
            <i className="day-hand" style={{ left: place(now) }}><b>{clock(now)}</b></i>
          </div>
          <p className="day-key"><span><i className="d" />Every working day</span><span><i />Once a week or a month</span></p>
          <div className="day-said" key={last.r.id + last.time}>
            <b>{last.r.name}</b>
            <span>{last.r.when}</span>
            <p>It leaves {inWords(last.r.writes)}. {last.r.stops_when.length < 95 && isPlain(last.r.stops_when) ? `It does nothing when ${last.r.stops_when[0].toLowerCase()}${last.r.stops_when.slice(1).replace(/\.$/, "")}.` : ""}</p>
          </div>
        </div>
        <p className="s-more"><a href="#/app/routines">See every run in the example, also the ones that failed</a></p>
      </div>
    </section>
  );
}
