import type { CSSProperties } from "react";
import { EXAMPLE } from "./example";
import { useSeen } from "./seen";

const { question, without, again, answer, read } = EXAMPLE.ask;
/** When each line comes, in turns of the conversation */
const at = (n: number) => ({ "--n": n }) as CSSProperties;

/** The same question to two agents: one that starts from nothing, and one that opens the folder first. */
export function Ask() {
  const [ref, seen] = useSeen<HTMLDivElement>(0.4);
  return (
    <section className="s-band s-white">
      <div className="s-in">
        <div className="s-top">
          <h2>Close the window <em>and an agent forgets</em></h2>
          <p className="s-lead">Manolo opens a new conversation on Tuesday and asks about a customer. The same question, without the folder and with it.</p>
        </div>
        <div className="ask-two line-by-line" ref={ref} data-on={seen || undefined}>
          <div className="ask-chat">
            <h3>An agent by itself</h3>
            <p className="ask-said" style={at(0)}>{question}</p>
            <p className="ask-answer" style={at(1)}>{without}</p>
            <p className="ask-said" style={at(2)}>{again}</p>
            <p className="ask-end" style={at(3)}>He explains it again, and tomorrow once more.</p>
          </div>
          <div className="ask-chat with">
            <h3>An agent with your compani vrain</h3>
            <p className="ask-said" style={at(0)}>{question}</p>
            <ul className="ask-read" aria-label="What it reads first">{read.map((r, i) => <li key={r.name} style={at(1 + i * 0.4)}>{r.name}</li>)}</ul>
            <p className="ask-answer" style={at(2.6)}>{answer}</p>
            <p className="ask-end" style={at(3.4)}>It opened the files first. Nobody told it anything.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
