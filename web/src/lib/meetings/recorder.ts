import { delMany, get, getMany, keys, set } from "idb-keyval";
import { getLive, setLive, takes } from "./callsHere";
import type { WhoFields } from "../../components/crm/CompanyPicker";
import type { Work } from "./calls";
import type { Levels, Mark } from "./transcript";

// Records the microphone, or the microphone and the sound of the computer, and keeps it in this browser every few seconds, so
// a tab that closes loses nothing. Nothing goes out from here.

// A meeting in a room, a call on this computer, a recording that somebody brings, a text already made, or the sample.
export type Kind = "room" | "call" | "file" | "text" | "sample";
export type About = { who?: WhoFields; company?: string; language?: string; meeting?: string };
export type Take = { id: string; kind: Kind; started: number; updated: number; seconds: number; state: "recording" | "done"; type: string; size: number; parts: number; levels: Levels; marks: Mark[]; about: About; name?: string; going?: boolean };

const STEP = 0.25;
const PART_MS = 5000;
const lockOf = (id: string) => `brain-recording-${id}`;
const aboutKey = (id: string) => `${id}/about`;
const partKey = (id: string, n: number) => `${id}/part-${String(n).padStart(6, "0")}`;

// ---- What this browser can do
export const canRecord = (): string | null => {
  if (!window.isSecureContext) return "A browser only gives the microphone to a page with https, or to localhost.";
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return "This browser cannot record.";
  const policy = (document as Document & { featurePolicy?: { allowsFeature: (f: string) => boolean } }).featurePolicy;
  if (policy && !policy.allowsFeature("microphone")) return "The site where this app is published does not let any page use the microphone. Whoever runs it has to allow it, with the header Permissions-Policy: microphone=(self).";
  return null;
};
// Phones and Safari do not give a page the sound of the computer.
export const canHearCall = () => !!navigator.mediaDevices?.getDisplayMedia && !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) && !(/Safari/.test(navigator.userAgent) && !/Chrom/.test(navigator.userAgent)) && !/Firefox/.test(navigator.userAgent);
const typeHere = () => ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"].find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
export const endingOf = (type: string) => (type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : type.includes("wav") ? "wav" : "webm");

const why = (e: unknown, what: "mic" | "call"): Error => {
  const name = (e as DOMException)?.name;
  if (what === "mic") {
    if (name === "NotAllowedError") return new Error("The browser did not give the microphone. Allow it in the icon next to the address, and press Record again.");
    if (name === "NotFoundError") return new Error("There is no microphone on this computer.");
    if (name === "NotReadableError") return new Error("Another program has the microphone. Close it, and press Record again.");
  } else if (name === "NotAllowedError") return new Error("You did not choose what to share, so there is no sound of the call. Press Record again and choose the tab of the call, or record only the microphone.");
  return e instanceof Error ? e : new Error(String(e));
};

// ---- Recording
type Running = {
  take: Take; recorder: MediaRecorder; streams: MediaStream[]; ctx: AudioContext; mic: AnalyserNode; call: AnalyserNode | null; since: number | null;
  before: number; timer: ReturnType<typeof setInterval>; writes: Promise<unknown>; warning: string | null; quiet: number; done: Promise<void>; lock: WakeLockSentinel | null; free: () => void;
};
let running: Running | null = null;
const buffer = new Float32Array(2048);
const loudness = (node: AnalyserNode) => {
  node.getFloatTimeDomainData(buffer);
  let sum = 0;
  for (const x of buffer) sum += x * x;
  return Math.sqrt(sum / buffer.length);
};
const secondsOf = (r: Running) => r.before + (r.since === null ? 0 : (performance.now() - r.since) / 1000);
const round = (n: number) => Math.round(n * 1e4) / 1e4;

const tell = (mic = 0, call: number | null = null) => {
  const r = running;
  if (r) setLive({ id: r.take.id, about: r.take.about.company ?? "", meeting: r.take.about.meeting ?? "", seconds: secondsOf(r), paused: r.since === null, mic, call, warning: r.warning, stop: async () => void (await stop()) });
};
const keep = (r: Running, key: string, value: unknown) => {
  r.writes = r.writes.then(() => (takes ? set(key, value, takes) : undefined)).catch(() => {
    r.warning = "This browser has no room left to keep the recording safe. Finish it now, and do not close the tab before you save it.";
  });
  return r.writes;
};
const tick = () => {
  const r = running;
  if (!r || r.since === null) return;
  const [mic, call] = [loudness(r.mic), r.call ? loudness(r.call) : null];
  // A tab in the background runs this less often, so the list is filled up to where the recording is.
  const { levels } = r.take;
  for (const at = Math.floor(secondsOf(r) / STEP); levels.mic.length < at; ) {
    levels.mic.push(round(mic));
    levels.call.push(round(call ?? 0));
  }
  r.quiet = mic > 0.0008 ? 0 : r.quiet + 1;
  if (r.quiet === 60) r.warning = "Nothing comes in through your microphone. Check that it is not muted.";
  else if (r.quiet === 0 && r.warning?.startsWith("Nothing comes in")) r.warning = null;
  tell(mic, call);
};
const warnBeforeClosing = (e: BeforeUnloadEvent) => e.preventDefault();

export const start = async (kind: "room" | "call", about: About): Promise<void> => {
  if (running) throw new Error("There is a recording going on.");
  const cannot = canRecord();
  if (cannot) throw new Error(cannot);
  const streams: MediaStream[] = [];
  const release = () => streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
  try {
    // The call is asked for first: the browser only shows its window right after a click.
    if (kind === "call") {
      const shared = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, systemAudio: "include" } as DisplayMediaStreamOptions).catch((e) => { throw why(e, "call"); });
      streams.push(shared);
      if (!shared.getAudioTracks().length) throw new Error("What you shared has no sound. Press Record again, choose the tab of the call, and turn on \"Also share tab audio\".");
    }
    streams.push(await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).catch((e) => { throw why(e, "mic"); }));
    const ctx = new AudioContext();
    await ctx.resume();
    const micStream = streams[streams.length - 1];
    const callStream = kind === "call" ? streams[0] : null;
    const out = ctx.createMediaStreamDestination();
    const mic = ctx.createAnalyser();
    ctx.createMediaStreamSource(micStream).connect(mic);
    let call: AnalyserNode | null = null;
    if (callStream) {
      // Us more to the left and them more to the right. Both are heard well, and it can be told later who was at our microphone.
      call = ctx.createAnalyser();
      ctx.createMediaStreamSource(new MediaStream(callStream.getAudioTracks())).connect(call);
      const both = ctx.createChannelMerger(2);
      const send = (from: AudioNode, side: number, gain: number) => {
        const g = ctx.createGain();
        g.gain.value = gain;
        g.channelCount = 1;
        g.channelCountMode = "explicit";
        from.connect(g).connect(both, 0, side);
      };
      send(mic, 0, 0.9);
      send(mic, 1, 0.45);
      send(call, 0, 0.45);
      send(call, 1, 0.9);
      both.connect(out);
    } else {
      out.channelCount = 1;
      mic.connect(out);
    }
    const type = typeHere();
    const recorder = new MediaRecorder(out.stream, { ...(type && { mimeType: type }), audioBitsPerSecond: kind === "call" ? 64_000 : 40_000 });
    const now = Date.now();
    const take: Take = { id: `${now}-${Math.random().toString(36).slice(2, 8)}`, kind, started: now, updated: now, seconds: 0, state: "recording", type: recorder.mimeType || type, size: 0, parts: 0, levels: { step: STEP, mic: [], call: [] }, marks: [], about };
    let ended = () => {};
    const r: Running = { take, recorder, streams, ctx, mic, call, since: performance.now(), before: 0, timer: setInterval(tick, 250), writes: Promise.resolve(), warning: null, quiet: 0, done: new Promise<void>((ok) => (ended = ok)), lock: null, free: () => undefined };
    recorder.ondataavailable = (e) => {
      if (!e.data.size) return;
      Object.assign(take, { updated: Date.now(), seconds: secondsOf(r), size: take.size + e.data.size });
      void keep(r, partKey(take.id, take.parts++), e.data);
      void keep(r, aboutKey(take.id), structuredClone(take));
    };
    recorder.onstop = () => ended();
    recorder.onerror = () => {
      r.warning = "The browser stopped recording. What was recorded until now is kept.";
      void stop();
    };
    micStream.getAudioTracks()[0].onended = () => (r.warning = "The microphone was unplugged. Finish, and start another recording.");
    if (callStream) callStream.getAudioTracks()[0].onended = () => (r.warning = "You stopped sharing the call, so only your microphone is being recorded now.");
    // The browser frees it when the tab closes, so any other tab knows at once whether this one is still recording.
    void navigator.locks?.request(lockOf(take.id), () => new Promise<void>((ok) => (r.free = ok))).catch(() => undefined);
    running = r;
    recorder.start(PART_MS);
    await keep(r, aboutKey(take.id), structuredClone(take));
    window.addEventListener("beforeunload", warnBeforeClosing);
    void navigator.storage?.persist?.().catch(() => false);
    void navigator.wakeLock?.request("screen").then((l) => (r.lock = l), () => undefined);
    tell();
  } catch (e) {
    release();
    throw e;
  }
};
export const pause = () => {
  const r = running;
  if (!r || r.since === null) return;
  r.before = secondsOf(r);
  r.since = null;
  r.recorder.pause();
  tell(0, r.call ? 0 : null);
};
export const resume = () => {
  const r = running;
  if (!r || r.since !== null) return;
  r.since = performance.now();
  r.recorder.resume();
  tell();
};
export const mark = (note: string) => {
  const r = running;
  if (!r) return;
  r.take.marks.push({ at: secondsOf(r), note: note.replace(/\s+/g, " ").trim() });
  void keep(r, aboutKey(r.take.id), structuredClone(r.take));
};
export const stop = async (): Promise<Take | null> => {
  const r = running;
  if (!r) return null;
  r.before = secondsOf(r);
  r.since = null;
  running = null;
  clearInterval(r.timer);
  window.removeEventListener("beforeunload", warnBeforeClosing);
  if (r.recorder.state !== "inactive") r.recorder.stop();
  await r.done;
  r.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
  await Promise.all([r.ctx.close(), r.lock?.release()]).catch(() => undefined);
  Object.assign(r.take, { state: "done", seconds: r.before, updated: Date.now() });
  await keep(r, aboutKey(r.take.id), structuredClone(r.take));
  r.free();
  setLive(null);
  return r.take;
};

// ---- What is kept in this browser
export const listTakes = async (): Promise<Take[]> => {
  if (!takes) return [];
  const all = (await keys<string>(takes)).filter((k) => k.endsWith("/about"));
  const held = navigator.locks ? new Set((await navigator.locks.query()).held?.map((l) => l.name)) : null;
  // Being recorded in this tab or in another one. Without that sign, one that wrote something a moment ago.
  const going = (t: Take) => t.state === "recording" && (getLive()?.id === t.id || (held ? held.has(lockOf(t.id)) : Date.now() - t.updated < 3 * PART_MS));
  return (await getMany<Take>(all, takes)).filter((t): t is Take => !!t).map((t) => ({ ...t, going: going(t) })).sort((a, b) => b.started - a.started);
};
export const audioOf = async (t: Take): Promise<Blob | null> => {
  const here = loose.get(t.id);
  if (here) return here;
  if (!takes) return null;
  const mine = (await keys<string>(takes)).filter((k) => k.startsWith(`${t.id}/part-`)).sort();
  const parts = (await getMany<Blob>(mine, takes)).filter((b): b is Blob => !!b);
  return parts.length ? new Blob(parts, { type: t.type.split(";")[0] || "audio/webm" }) : null;
};
export const throwAway = async (id: string) => {
  loose.delete(id);
  if (takes) await delMany((await keys<string>(takes)).filter((k) => k.startsWith(`${id}/`)), takes);
};

// A recording or a text that somebody brings, kept in the same place. A file that does not fit stays only in this tab.
const loose = new Map<string, Blob>();
export const bring = async (kind: "file" | "text" | "sample", about: About, name = "", file?: Blob): Promise<Take> => {
  const now = Date.now();
  const take: Take = { id: `${now}-${Math.random().toString(36).slice(2, 8)}`, kind, started: now, updated: now, seconds: 0, state: "done", type: file?.type ?? "", size: file?.size ?? 0, parts: file ? 1 : 0, levels: { step: STEP, mic: [], call: [] }, marks: [], about, name };
  if (file) loose.set(take.id, file);
  if (takes) {
    await set(aboutKey(take.id), take, takes);
    if (file) await set(partKey(take.id, 0), file, takes).then(() => loose.delete(take.id), () => undefined);
  }
  return take;
};
export const onlyInThisTab = (id: string) => loose.has(id);
export const readTake = async (id: string): Promise<Take | null> => (takes ? (await get<Take>(aboutKey(id), takes)) ?? null : null);
export const setSeconds = async (t: Take, seconds: number) => void (takes && (await set(aboutKey(t.id), { ...t, seconds }, takes)));
export const readWork = async (id: string): Promise<Work | null> => (takes ? (await get<Work>(`${id}/work`, takes)) ?? null : null);
export const keepWork = async (id: string, w: Work) => void (takes && (await set(`${id}/work`, w, takes)));
