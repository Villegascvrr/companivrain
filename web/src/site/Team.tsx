import type { Repo } from "./repo";
import { useSeen } from "./seen";
import data from "./together.json";

const { asks, says, saved, next, tells, seconds } = data.two;
const Bold = ({ t }: { t: string }) => <>{t.split("**").map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x))}</>;

const MORE: [string, string, string][] = [
  ["Give it whatever you have in your hand", "Two lines, a screenshot of a chat, a voice note, an email, a photo of a receipt, a business card.", "together"],
  ["Say it once, and it is done that way", "One of you changes how something is done, and everybody's agent does it so from then on.", "together/team"],
  ["Also from the phone", "In the Claude app you say what happened, and it is written in the same folder.", "together/mail"],
];

/** Two computers, side by side, and what goes from one to the other, in the order in which it happens. The words and the times come from together.json. */
export function Team({ repo }: { repo: Repo }) {
  const [a, b] = repo.config.people.map((p) => p.name.split(" ")[0]);
  const [ref, seen] = useSeen<HTMLDivElement>(0.4);
  return (
    <section className="s-band s-white">
      <div className="s-in">
        <div className="s-top">
          <h2>Several people, <em>one memory</em></h2>
          <p className="s-lead">Everybody's agent reads and writes the same folder. What one of you saves reaches the conversation that the other has open.</p>
        </div>
        <div className="desks" ref={ref} data-on={seen || undefined}>
          <div className="desk one">
            <h3>{a}'s computer</h3>
            <p className="desk-said" data-n="2">{says}</p>
            <p className="desk-answer" data-n="3">{saved}</p>
          </div>
          <ol className="desk-way" aria-label="What happens in between">
            <li data-n="4"><b>{seconds.save.toFixed(1)} s</b> to check it and save it</li>
            <li data-n="5"><b>{seconds.every} s</b> at most until {b}'s computer looks. He does nothing</li>
          </ol>
          <div className="desk two">
            <h3>{b}'s computer</h3>
            <p className="desk-said old" data-n="1">{asks}</p>
            <p className="desk-said" data-n="6">{next}</p>
            <p className="desk-answer" data-n="7"><Bold t={tells} /></p>
          </div>
        </div>
        <ul className="team-more">{MORE.map(([t, d, to]) => <li key={t}><a href={`#/${to}`}>{t}</a><p>{d}</p></li>)}</ul>
      </div>
    </section>
  );
}
