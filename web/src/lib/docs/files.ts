import rules from "../../../../scripts/data/files.json";
import { today } from "../text/dates";
import { slugify } from "./docs";

// Pictures and other files of the brain. They live in files/<year and month>/ and a document shows them with a normal link of
// Markdown. In the app a file that is not text is always its "data:" address, so saving it, its versions and taking it back
// work like with any text. Only the kinds of scripts/data/files.json go in, and scripts/validate.py reads the same list.

type Kind = { type: string; name: string; starts: string };
export const KINDS: Record<string, Kind> = rules.kinds;
export const FILE_MAX = rules.max;
// A photo is made smaller before it is saved, so the one that is chosen can be bigger.
export const PHOTO_MAX = 40_000_000;
export const SIDE_MAX = 2000;
export const LIMITS = "Photos up to 40 MB, made smaller here. PDF, Word, Excel or PowerPoint up to 10 MB";
export const ACCEPT = "image/*,.pdf,.docx,.xlsx,.pptx,.odt,.ods";

export const extOf = (path: string) => path.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() ?? "";
// Is it a file that is not text? Then its text in the app is its "data:" address.
export const isBinary = (path: string) => extOf(path) in KINDS;
export const isPicture = (path: string) => /^image\//.test(KINDS[extOf(path)]?.type ?? "");
export const sizeOf = (bytes: number) => (bytes < 1000 ? `${bytes} bytes` : bytes < 1_000_000 ? `${Math.round(bytes / 1000)} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

const toBase64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
export const asData = (path: string, bytes: Uint8Array) => `data:${KINDS[extOf(path)]?.type ?? "application/octet-stream"};base64,${toBase64(bytes)}`;
// What GitHub wants to save it.
export const base64Of = (data: string) => data.slice(data.indexOf(",") + 1);
export const bytesOf = (data: string) => Uint8Array.from(atob(base64Of(data)), (c) => c.charCodeAt(0));

// What a file really is, by how it starts, or null if it is not one of the kinds that go in. The name can say anything.
export const kindOf = (b: Uint8Array): string | null => {
  const starts = (...x: number[]) => x.every((n, i) => b[i] === n);
  const word = (from: number, w: string) => [...w].every((c, i) => b[from + i] === c.charCodeAt(0));
  if (starts(0x89, 0x50, 0x4e, 0x47)) return "png";
  if (starts(0xff, 0xd8, 0xff)) return "jpg";
  if (word(0, "GIF8")) return "gif";
  if (word(0, "RIFF") && word(8, "WEBP")) return "webp";
  if (word(0, "%PDF-")) return "pdf";
  if (starts(0x50, 0x4b, 3, 4)) {
    // An office file is a zip, and the names of what it has inside are written in it as they are.
    let names = "";
    for (let i = 0; i < b.length; i += 0x8000) names += String.fromCharCode(...b.subarray(i, i + 0x8000));
    if (/vbaProject\.bin/i.test(names)) return "macros";
    for (const [ext, mark] of [["docx", "word/document.xml"], ["xlsx", "xl/workbook."], ["pptx", "ppt/presentation.xml"], ["odt", KINDS.odt.type], ["ods", KINDS.ods.type]]) if (names.includes(mark)) return ext;
  }
  return null;
};

const DULL = /^(image|imagen|img|dsc|dcim|pxl|photo|foto|picture|screenshot|screen[ -]shot|captura|untitled|whatsapp image)\b[\s\S]*$|^[\d\W_]+$/i;
export type NewFileOf = { path: string; data: string; name: string; bytes: number };
// Where a file goes. The end of its name comes from what it has inside, so two of them never meet and the same one twice is
// kept once.
export const placeFile = (name: string, ext: string, bytes: Uint8Array, day = today()): NewFileOf => {
  const plain = name.replace(/\.[^.]*$/, "").replace(/[_-]+/g, " ").replace(/[[\]]/g, "").trim();
  const said = !plain || (isPicture(`x.${ext}`) && DULL.test(plain)) ? "" : plain;
  let h = 5381;
  for (const x of bytes) h = ((h * 33) ^ x) >>> 0;
  const path = `files/${day.slice(0, 7)}/${slugify(said || (isPicture(`x.${ext}`) ? "picture" : "file")).slice(0, 50)}-${h.toString(16).padStart(8, "0").slice(-6)}.${ext}`;
  return { path, data: asData(path, bytes), name: said, bytes: bytes.length };
};

// A picture is drawn again before it is saved. That makes it smaller, and leaves out where a photo was taken and any code
// that an SVG has inside: only what is seen goes in.
const redraw = async (file: Blob, svg: boolean): Promise<{ ext: string; bytes: Uint8Array }> => {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const [w, h] = [img.naturalWidth || 1200, img.naturalHeight || 800];
    const k = svg ? Math.min(SIDE_MAX / Math.max(w, h), Math.max(1, 1200 / Math.max(w, h))) : Math.min(1, SIDE_MAX / Math.max(w, h));
    const draw = (type: string, under?: string) => {
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      const x = c.getContext("2d")!;
      if (under) {
        x.fillStyle = under;
        x.fillRect(0, 0, c.width, c.height);
      }
      x.drawImage(img, 0, 0, c.width, c.height);
      return new Promise<Blob | null>((ok) => c.toBlob(ok, type, 0.86));
    };
    let out = await draw("image/webp");
    // A browser that does not write WebP gives a PNG, which for a photo is huge.
    if (out?.type !== "image/webp") out = await draw("image/jpeg", "#fff");
    if (!out) throw new Error("no picture");
    return { ext: out.type === "image/webp" ? "webp" : "jpg", bytes: new Uint8Array(await out.arrayBuffer()) };
  } finally {
    URL.revokeObjectURL(url);
  }
};

// A file that somebody chose, pasted or dropped, ready to be saved, or an error that says what to do.
export const prepareFile = async (file: File): Promise<NewFileOf> => {
  const ext = extOf(file.name);
  const svg = file.type === "image/svg+xml" || ext === "svg";
  const photo = svg || file.type.startsWith("image/");
  const name = file.name || "file";
  if (!file.size) throw new Error(`${name} is empty.`);
  const max = photo ? PHOTO_MAX : FILE_MAX;
  if (file.size > max) throw new Error(`${name} has ${sizeOf(file.size)}, and ${photo ? "a photo" : "a file"} can have ${sizeOf(max).replace(".0", "")} at most.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = kindOf(bytes);
  if (kind === "macros") throw new Error(`${name} has macros, which are programs, so it does not go in. Save it without them.`);
  if (kind === "gif") {
    if (bytes.length > FILE_MAX) throw new Error(`${name} has ${sizeOf(bytes.length)}, and a moving picture can have ${sizeOf(FILE_MAX).replace(".0", "")} at most.`);
    return placeFile(name, "gif", bytes);
  }
  if (photo || (kind && isPicture(`x.${kind}`))) {
    const drawn = await redraw(svg ? new Blob([bytes], { type: "image/svg+xml" }) : file, svg).catch(() => {
      throw new Error(/hei[cf]/i.test(file.type + ext) ? `This browser cannot read ${name}. Export it as JPG, or choose it from the phone, which converts it.` : `${name} cannot be read as a picture.`);
    });
    return placeFile(name, drawn.ext, drawn.bytes);
  }
  if (!kind) throw new Error(`${name} is not one of the files that go in: pictures, PDF, Word, Excel or PowerPoint.`);
  return placeFile(name, kind, bytes);
};

// Saves a file of the brain on this computer. The policy of the page does not let it ask for a "data:" address, so its bytes
// are put in a file here.
export const download = (name: string, what: string | Uint8Array, type = "text/plain;charset=utf-8") => {
  const url = URL.createObjectURL(new Blob([what as BlobPart], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};
export const downloadData = async (name: string, data: string) => {
  const bytes = data.startsWith("data:") ? bytesOf(data) : new Uint8Array(await (await fetch(data)).arrayBuffer());
  download(name, bytes, KINDS[extOf(name)]?.type);
};
