// Where a link can go. The texts of the brain are written by several people and by agents, and the token is in this browser,
// so nothing that comes from a file becomes an address without passing here. scripts/validate.py refuses the same ones
// (bad_address in scripts/common.py), and tests/address.test.ts compares both.

export const SCHEMES = ["http", "https", "mailto", "tel"];

// What an address starts with and cannot, like "javascript", or null. A browser ignores spaces and control characters in it.
export const badScheme = (address: string): string | null => {
  const scheme = address.replace(/[\u0000-\u0020\u007f-\u009f]/g, "").match(/^([a-z][a-z0-9+.-]*):/i)?.[1].toLowerCase();
  return scheme && !SCHEMES.includes(scheme) ? scheme : null;
};
// The address, or undefined if it cannot be one. A link without an address is a text.
export const safeHref = (address: string | null | undefined): string | undefined => (address && badScheme(address) === null ? address : undefined);

// The page that a value is, as people write it: "https://…" or "linkedin.com/in/…". Any other text is not one.
export const pageHref = (v: string): string | undefined =>
  /^https?:\/\/[^\s/]+\.\S+$/i.test(v) ? v : /^[\w-]+(\.[\w-]+)+\/\S*$/.test(v) ? `https://${v}` : undefined;

// A screen of the app, which is all that a saved view can open.
export const isScreen = (link: string | undefined): link is string => /^#\/app(\/|\?|$)/.test(link ?? "");

// To write to somebody or to call them. An address in a table can have a "?" that would add a copy to somebody else.
export const mailHref = (email: string, more: { subject?: string; body?: string } = {}) => {
  const rest = Object.entries(more).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v.replace(/\r?\n/g, "\r\n"))}`).join("&");
  return `mailto:${encodeURIComponent(email.trim()).replace(/%40/g, "@").replace(/%2B/gi, "+")}${rest && `?${rest}`}`;
};
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+*#,;x]/gi, "")}`;

// A piece of an address as text. A "%" that is only a "%" is left as it is.
export const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
