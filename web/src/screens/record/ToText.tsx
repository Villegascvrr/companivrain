import React, { useRef, useState } from "react";
import { Cloud, Download, Laptop, Upload } from "lucide-react";
import { CopyAsk } from "../../components/first/Guide";
import { Ico, Section } from "../../components/base/ui";
import { type Work, wordsToKnow } from "../../lib/meetings/calls";
import { SPELLINGS, spellingsOf } from "../../lib/meetings/spellings";
import { useFile } from "../../lib/screen/useFile";
import { readKey, storeKey } from "../../lib/meetings/callsHere";
import { config } from "../../lib/brain/config";
import { copyText } from "../../lib/screen/copy";
import type { Crm } from "../../lib/crm/crm";
import { KEYS_PAGE, MAX_BYTES, MAX_SECONDS, priceOf, transcribe } from "../../lib/meetings/scribe";
import { clock, type Heard, readHeard } from "../../lib/meetings/transcript";
import { languageName } from "../../lib/docs/twins";

// From the recording to text, in one of two ways. Each one says what it costs and where the sound goes before anything happens.

type Props = { crm: Crm; work: Work; audio: File; seconds: number; onHeard: (h: Heard) => void };
const quoted = (name: string) => (/^[\w.-]+$/.test(name) ? name : `'${name.replace(/'/g, "'\\''")}'`);

const OnComputer: React.FC<Props & { people: string }> = ({ crm, work, audio, people, onHeard }) => {
  const [wrong, setWrong] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const spellings = spellingsOf(useFile(SPELLINGS));
  const terms = wordsToKnow(crm, work.who, spellings).join(", ").replace(/"/g, "");
  const extra = `${work.language ? ` --language ${work.language}` : ""}${people ? ` --speakers ${people}` : ""}${terms ? ` --terms "${terms}"` : ""}`;
  const command = `python3 scripts/tools/transcribe.py ~/Downloads/${quoted(audio.name)}${extra}`;
  const prompt = `Turn the recording ${audio.name}, in my Downloads folder, into text on this computer: ${command}. If the tool is not installed, tell me what it needs and how much it takes, and install it when I say yes: python3 scripts/tools/install.py transcription. When it ends, tell me where the .transcript.json is. Do not copy the recording into the repository.`;
  const save = () => {
    const url = URL.createObjectURL(audio);
    Object.assign(document.createElement("a"), { href: url, download: audio.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setSaved(true);
  };
  const bring = async (f: File | undefined) => {
    if (!f) return;
    const heard = readHeard(f.name, await f.text());
    if (typeof heard === "string") return setWrong(heard);
    onHeard(heard);
  };
  return (
    <section className="rec-way" aria-label="On your computer">
      <h3><Ico i={Laptop} /> On your computer</h3>
      <p><b>Free.</b> The recording never leaves your computer. The first time it downloads about 1 GB. An hour of sound takes from twenty minutes to an hour, depending on the computer.</p>
      <ol>
        <li><button onClick={save}><Ico i={Download} size={14} /> Save the recording</button> {saved && <span className="muted small">It is in your downloads</span>}</li>
        <li>
          <span className="rec-way-acts"><CopyAsk t="Copy what to ask the agent" p={prompt} /> <button className="link small" onClick={() => void copyText(command, "Copied. Run it in the folder of your brain")}>or the command</button></span>
          <span className="muted small">The agent has to be on the same computer as the recording.</span>
        </li>
        <li>
          <button onClick={() => pick.current?.click()}><Ico i={Upload} size={14} /> Bring the text back</button>
          <span className="muted small">It is next to the recording, and its name ends in .transcript.json</span>
          <input ref={pick} hidden type="file" accept=".json,.vtt,.srt" aria-label="The text it made" onChange={(e) => { void bring(e.target.files?.[0]); e.target.value = ""; }} />
        </li>
      </ol>
      {wrong && <div className="notice bad" role="alert">{wrong}</div>}
    </section>
  );
};

const money = (n: number) => (n < 0.01 ? "less than one cent" : `about $${n.toFixed(2)}`);
const WithElevenLabs: React.FC<Props & { people: string }> = ({ crm, work, audio, seconds, people, onHeard }) => {
  const [had] = useState(readKey);
  const [key, setKey] = useState(had?.key ?? "");
  const [remember, setRemember] = useState(had?.remember ?? false);
  const [terms, setTerms] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const tooBig = audio.size > MAX_BYTES ? "They take files of 5 GB at most." : seconds > MAX_SECONDS ? "They take 15 hours of sound at most." : null;
  const spellings = spellingsOf(useFile(SPELLINGS));
  const send = async () => {
    setWrong(null);
    const k = key.trim();
    storeKey({ key: k, remember });
    abort.current = new AbortController();
    setAt(0);
    try {
      const heard = await transcribe(audio, k, { language: work.language || undefined, speakers: Number(people) || undefined, terms: terms ? wordsToKnow(crm, work.who, spellings) : undefined }, setAt, abort.current.signal);
      if (!heard.words.length) setWrong("They heard nobody in it. Listen to the recording before you try again.");
      else onHeard(heard);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setWrong((e as Error).message);
    }
    setAt(null);
  };
  return (
    <section className="rec-way" aria-label="With ElevenLabs">
      <h3><Ico i={Cloud} /> With ElevenLabs</h3>
      <p><b>{seconds ? `This one costs ${money(priceOf(seconds, terms))}.` : "About $0.20 for an hour of sound."}</b> Their free plan has some hours. The recording goes from this browser to api.elevenlabs.io, with your own key, and to nobody else. It takes a minute or two.</p>
      <label className="field"><span>Your key</span><input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste it here" /></label>
      <p className="muted small"><a href={KEYS_PAGE} target="_blank" rel="noreferrer">Make one</a> only for this: allow Speech to Text and nothing else, and give it a limit of credits. It stays in this tab. It never goes into your brain.</p>
      <label className="check-line"><input type="checkbox" checked={remember} onChange={(e) => { setRemember(e.target.checked); if (had) storeKey({ key: key.trim(), remember: e.target.checked }); }} /> <span>Remember it in this browser. Leaving the brain erases it</span></label>
      <label className="check-line"><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} /> <span>Tell them the names that come up, so they are written well. A quarter more</span></label>
      {at === null ? (
        <button className="primary" disabled={!key.trim() || !!tooBig} onClick={() => void send()}>Send it and turn it into text</button>
      ) : (
        <div className="rec-sending" role="status">
          <span>{at < 1 ? `Sending, ${Math.round(at * 100)}%` : "They have it. Turning it into text…"}</span>
          <button onClick={() => abort.current?.abort()}>Stop</button>
        </div>
      )}
      {(wrong || tooBig) && <div className="notice bad" role="alert">{wrong ?? tooBig}</div>}
    </section>
  );
};

export const ToText: React.FC<Props> = (props) => {
  const [people, setPeople] = useState("");
  const first = config().transcribe;
  const ways = [<OnComputer key="computer" {...props} people={people} />, <WithElevenLabs key="elevenlabs" {...props} people={people} />];
  return (
    <Section title="Turn it into text" extra={first ? <a className="small" href="#/app/settings/company">Your company uses {first === "computer" ? "its own computers" : "ElevenLabs"}</a> : undefined}>
      <div className="field-row rec-hints">
        <label className="field"><span>How many people speak</span><input type="number" min={1} max={32} value={people} onChange={(e) => setPeople(e.target.value)} placeholder="Leave it empty if you are not sure" /></label>
        <div className="field"><span>What it is</span><div className="small rec-what">{[props.seconds > 0 && clock(props.seconds), work(props.work.language), props.audio.size < 1e6 ? "less than 1 MB" : `${Math.round(props.audio.size / 1e6)} MB`].filter(Boolean).join(" · ")}</div></div>
      </div>
      <div className="rec-ways">{first === "elevenlabs" ? ways.reverse() : ways}</div>
    </Section>
  );
};
const work = (language: string) => (language ? languageName(language) : "Language to be worked out");
