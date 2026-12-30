import type { Person } from "../brain/config";
import type { Account } from "./github";
import { PREFIX } from "../screen/local";

// Who is using the app and on which brain. The token of a GitHub session stays in this browser.
export type Session =
  | { kind: "example"; person: string }
  | { kind: "github"; person: string; repo: string; token: string; login: string; expires: string | null; remember: boolean };
// What happens with what somebody changes. A copy of the example in a repository says "example" too, and there it is saved.
export const whatStays = (s: Session | null) => (s?.kind === "github" ? `What you change is saved in ${s.repo}, and everybody there sees it.` : "Change what you like, it comes back when you reload.");
export const placeOf = (s: Session | null) => (s?.kind === "github" ? s.repo : "");

// Without a session the example opens, if this page was built with it (vite.config.ts).
// The tests run without vite, and there is no such constant.
export const EXAMPLE: Session | null = typeof __BRAIN_INSIDE__ !== "undefined" && __BRAIN_INSIDE__ ? { kind: "example", person: "" } : null;

// Whether other pages live under the same address, as in name.github.io/one/ and name.github.io/two/. For the browser they are
// one site, so any of them can read what this one keeps.
export const sharesAddress = (at: { protocol: string; pathname: string } = location) => at.protocol.startsWith("http") && !/^\/(index\.html)?$/.test(at.pathname);

const KEY = `${PREFIX}session`;
export const loadSession = (): Session | null => {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY) ?? "null") as Session | null;
    return s && (s.kind === "example" ? EXAMPLE : s.repo && s.token) ? s : EXAMPLE;
  } catch {
    return EXAMPLE;
  }
};
export const storeSession = (s: Session | null) => {
  try {
    sessionStorage.removeItem(KEY);
    localStorage.removeItem(KEY);
    if (s) (s.kind === "github" && s.remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(s));
  } catch {
    /* no storage: it lasts as long as the page */
  }
};

// owner/name, from what somebody writes or pastes: the address of any page of it, or the one that git uses.
export const repoFrom = (text: string): string | null => {
  const m = text.trim().match(/^(?:(?:(?:https?|ssh|git):\/\/)?(?:[\w.-]+@)?(?:www\.)?github\.com(?::\d+)?[/:]+)?([\w-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i);
  return m && !/^\.+$/.test(m[2]) ? `${m[1]}/${m[2]}` : null;
};
// The person of brain.json that a GitHub account belongs to: by `github` if it is written, by email, or by the login.
export const personOf = (people: Person[], account: Pick<Account, "login" | "email">): Person | undefined => {
  const login = account.login.toLowerCase();
  const email = account.email?.toLowerCase();
  return people.find((p) => p.github?.toLowerCase() === login) ?? people.find((p) => !!email && p.email?.toLowerCase() === email) ?? people.find((p) => p.id.toLowerCase() === login);
};
