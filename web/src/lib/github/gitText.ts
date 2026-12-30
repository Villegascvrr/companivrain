// A file as git sees it: the name that git gives to a text, and a text with a difference applied to it. With the name, a text
// that comes from anywhere can be checked before it is shown or written on top of.

const enc = new TextEncoder();

// Only a secure page has crypto.subtle: https, or this computer.
export const canCheck = () => typeof crypto !== "undefined" && !!crypto.subtle;
export const shaOf = async (text: string | Uint8Array) => {
  const body = typeof text === "string" ? enc.encode(text) : text;
  const head = enc.encode(`blob ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length);
  all.set(head);
  all.set(body, head.length);
  return [...new Uint8Array(await crypto.subtle.digest("SHA-1", all))].map((x) => x.toString(16).padStart(2, "0")).join("");
};

// The text after a patch of GitHub ("@@ -1,2 +1,2 @@ ..."), or null as soon as something does not fit. Whoever uses it checks
// the result with its sha.
export const applyPatch = (text: string, patch: string): string | null => {
  const old = text.split("\n");
  const out: string[] = [];
  let at = 0;
  let endsOpen: boolean | null = null; // the last line has no line break, when the patch says something about it
  const lines = patch.split("\n");
  for (let i = 0; i < lines.length; ) {
    const m = lines[i++].match(/^@@ -(\d+)(?:,(\d+))? \+\d+(?:,(\d+))? @@/);
    if (!m) return null;
    let [was, now] = [Number(m[2] ?? 1), Number(m[3] ?? 1)];
    const from = Number(m[1]) - (was ? 1 : 0);
    if (from < at || from > old.length) return null;
    for (; at < from; at++) out.push(old[at]);
    let last = "";
    while (was > 0 || now > 0 || lines[i]?.[0] === "\\") {
      const l = lines[i++];
      if (l === undefined) return null;
      const sign = l[0] ?? " ";
      if (sign === "\\") {
        if (last !== "-") endsOpen = true;
        else endsOpen ??= false;
        continue;
      }
      if (sign !== "+") {
        if (at >= old.length || old[at] !== l.slice(1)) return null;
        at++;
        was--;
      }
      if (sign !== "-") {
        out.push(l.slice(1));
        now--;
      }
      last = sign;
    }
  }
  // What comes after the last line break of a text is an empty line here.
  const rest = old.slice(at);
  if (endsOpen === true) return rest.some((l) => l) ? null : out.join("\n");
  out.push(...rest);
  if (endsOpen === false && out[out.length - 1] !== "") out.push("");
  return out.join("\n");
};
