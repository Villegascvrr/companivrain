import { EXAMPLE } from "./example";
import type { Repo } from "./repo";
import data from "./together.json";

const { asks, says, saved, next, tells, seconds } = data.two;
const { was, now, places } = EXAMPLE.way;
const Bold = ({ t }: { t: string }) => <>{t.split("**").map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x))}</>;

const MORE = (seller: string): [string, string, string, string][] => [
  ["Say it once, and it is done that way", `${seller} says that quotes last ${now} and not ${was}. ${Object.keys(places).length} places change. The next day Tom asks for a quote, and it comes out with ${now}.`, "together/team", "How a change reaches everybody"],
  ["Give it whatever you have in your hand", "Two lines, a screenshot of a chat, a voice note, an email, a photo of a receipt, a business card, a LinkedIn profile saved as PDF. It goes where it belongs.", "together", "Try it with six things"],
  ["Also from the phone, between two visits", "In the Claude app you say what happened, and it is written in the same folder. Your computer can be off.", "together/mail", "Email and phone"],
];

/** Two computers, side by side, and what goes from one to the other. The words and the times come from together.json. */
export function Team({ repo }: { repo: Repo }) {
  const [a, b] = repo.config.people.map((p) => p.name.split(" ")[0]);
  return (
    <section className="team">
      <div className="s-band team-top">
        <div className="s-in s-top">
          <h2>Several people, <em>one memory</em></h2>
          <p className="s-lead">An agent forgets when you close the window, and the one of your colleague never knew. Here everybody's agent reads and writes the same folder. What one of you saves reaches the conversation that the other has open.</p>
        </div>
      </div>
      <div className="desks">
        <div className="desk one">
          <h3>{a}'s computer</h3>
          <p className="desk-said">{says}</p>
          <p className="desk-answer">{saved}</p>
        </div>
        <ol className="desk-way" aria-label="What happens in between">
          <li><b>{seconds.save.toFixed(1)} s</b> to check it, join it with the rest and save it</li>
          <li><b>{seconds.every} s</b> at most while {b} is working, until his computer looks. He does nothing</li>
        </ol>
        <div className="desk two">
          <h3>{b}'s computer</h3>
          <p className="desk-said old">{asks}</p>
          <p className="desk-said">{next}</p>
          <p className="desk-answer"><Bold t={tells} /></p>
        </div>
      </div>
      <div className="s-band team-more">
        <div className="s-in">
          <ul>{MORE(a).map(([t, d, to, go]) => <li key={t}><h3>{t}</h3><p>{d}</p><a href={`#/${to}`}>{go}</a></li>)}</ul>
          <p className="s-soft">The times are of a real run, with two copies of the example on one computer. The way to GitHub adds a little.</p>
        </div>
      </div>
    </section>
  );
}
