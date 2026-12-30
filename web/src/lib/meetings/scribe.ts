import { fromScribe, type Heard } from "./transcript";

// Speech to Text of ElevenLabs, straight from this browser with the key of the person. Besides GitHub this app can
// talk to this site and to the one of lib/money/rates.ts (the Content-Security-Policy of web/vite.config.ts), and only when somebody presses the button.
// https://elevenlabs.io/docs/api-reference/speech-to-text/convert, read in December 2026.

export const HOST = "https://api.elevenlabs.io";
export const MODEL = "scribe_v3";
export const KEYS_PAGE = "https://elevenlabs.io/app/developers/api-keys";
export const MAX_SECONDS = 15 * 3600;
export const MAX_BYTES = 5e9;
export const PRICE = 0.2; // US dollars for an hour of sound, and a quarter more with the names that come up
export const priceOf = (seconds: number, terms: boolean) => (seconds / 3600) * PRICE * (terms ? 1.25 : 1);

export type Wanted = { language?: string; speakers?: number; terms?: string[] };
export const formOf = (audio: File, w: Wanted): FormData => {
  const f = new FormData();
  f.append("model_id", MODEL);
  f.append("file", audio);
  f.append("diarize", "true");
  f.append("timestamps_granularity", "word");
  f.append("tag_audio_events", "false");
  f.append("infer_speaker_names", "true");
  if (w.language) f.append("language_code", w.language);
  if (w.speakers) f.append("num_speakers", String(w.speakers));
  for (const t of w.terms ?? []) f.append("keyterms", t);
  return f;
};
// What went wrong, in words, with what to do about it.
export const troubleOf = (status: number, body: string): string => {
  let said = "";
  try {
    const { detail } = JSON.parse(body) as { detail?: string | { message?: string; status?: string } | { msg?: string }[] };
    said = typeof detail === "string" ? detail : Array.isArray(detail) ? detail.map((d) => d.msg).join(". ") : detail?.message ?? "";
  } catch {
    /* not their usual answer */
  }
  const more = said ? ` They say: ${said}` : "";
  if (status === 401 && /permission|scope/i.test(said)) return `Your key cannot turn speech into text. Make another one with Speech to Text allowed.${more}`;
  if (status === 401 && /quota|credit/i.test(said)) return `Your account or your key has no credits left.${more}`;
  if (status === 401) return `ElevenLabs does not accept that key.${more}`;
  if (status === 402 || status === 403) return `Your account does not allow it, or it has no credits left.${more}`;
  if (status === 413) return "The recording is too big for them.";
  if (status === 429) return `They have too many requests now. Wait a minute and try again.${more}`;
  if (status >= 500) return `ElevenLabs had a problem. Try again in a while. Your recording is still here.${more}`;
  return `They could not read it (${status}).${more}`;
};

export const transcribe = (audio: File, key: string, wanted: Wanted, progress: (sent: number) => void, signal: AbortSignal): Promise<Heard> =>
  new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open("POST", `${HOST}/v1/speech-to-text`);
    x.setRequestHeader("xi-api-key", key);
    x.upload.onprogress = (e) => e.lengthComputable && progress(e.loaded / e.total);
    x.upload.onload = () => progress(1);
    x.onerror = () => no(new Error("The recording could not be sent. Check your connection. It is still in this browser."));
    x.onabort = () => no(new DOMException("Stopped", "AbortError"));
    x.onload = () => {
      if (x.status !== 200) return no(new Error(troubleOf(x.status, x.responseText)));
      try {
        ok(fromScribe(JSON.parse(x.responseText) as Parameters<typeof fromScribe>[0], MODEL));
      } catch {
        no(new Error("ElevenLabs answered something that this app does not understand."));
      }
    };
    signal.addEventListener("abort", () => x.abort());
    x.send(formOf(audio, wanted));
  });
