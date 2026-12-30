import assert from "node:assert/strict";
import { test } from "node:test";
import { fineTokenHref, classicTokenHref, kindOfToken, tooMuch, whoseIs, whyClosed } from "../src/lib/github/access";
import { onExample, text } from "./brain";

// GitHub, as its documentation says it answers to GET /users/{owner}.
const github = (kinds: Record<string, string>) => {
  const asked: { url: string; auth: string | null }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    asked.push({ url, auth: new Headers(init.headers).get("authorization") });
    const kind = kinds[url.split("/users/")[1]];
    return new Response(JSON.stringify(kind ? { type: kind } : { message: "Not Found" }), { status: kind ? 200 : 404 });
  }) as typeof fetch;
  return asked;
};
const ana = { login: "Ana" };

test("whose a repository is: mine, of an organization, of a colleague, or of nobody", async () => {
  const asked = github({ acme: "Organization", ben: "User" });
  assert.equal(await whoseIs("ana/brain", ana), "mine");
  assert.equal(asked.length, 0, "GitHub is not asked about what is known");
  assert.equal(await whoseIs("acme/brain", ana), "organization");
  assert.equal(await whoseIs("ben/brain", ana), "colleague");
  assert.equal(await whoseIs("nobody-here/brain", ana), "nobody");
  assert.equal(await whoseIs("ben/brain"), "person", "before the token, a person can be them or a colleague");
  assert.ok(asked.every((a) => a.auth === null), "no empty token is sent");
  globalThis.fetch = () => Promise.reject(new TypeError("no network"));
  assert.equal(await whoseIs("acme/brain"), null);
});

test("a token that opens nothing says why, and what to do", () => {
  const fine = "github_pat_example";
  const classic = "ghp_example";
  assert.match(whyClosed("ben/brain", fine, "colleague"), /personal account of ben.*free organization.*classic token/);
  assert.doesNotMatch(whyClosed("ben/brain", fine, "colleague"), /Check the name/);
  assert.match(whyClosed("acme/brain", fine, "organization"), /resource owner is acme.*approve.*member of acme/);
  assert.match(whyClosed("ben/brain", classic, "colleague"), /accepted the invitation/);
  assert.match(whyClosed("ana/brain", fine, "mine"), /includes that repository/);
  assert.match(whyClosed("nobody-here/brain", fine, "nobody"), /no account called nobody-here/);
});

test("the links to GitHub ask for the least: one permission, or one scope", () => {
  const fine = new URL(fineTokenHref("acme"));
  assert.deepEqual([fine.searchParams.get("target_name"), fine.searchParams.get("contents"), fine.searchParams.get("expires_in")], ["acme", "write", "90"]);
  assert.deepEqual([...fine.searchParams.keys()].sort(), ["contents", "description", "expires_in", "name", "target_name"]);
  assert.equal(new URL(classicTokenHref).searchParams.get("scopes"), "repo");
  assert.equal(kindOfToken("ghp_x"), "classic");
  assert.deepEqual(tooMuch(["repo", "admin:org", "delete_repo"]), ["admin:org", "delete_repo"]);
  assert.deepEqual(tooMuch([]), []);
});

onExample("everything that says how to invite somebody recommends an organization", () => {
  for (const f of ["README.md", "blank/README.md", "web/src/screens/create/Invite.tsx", "web/src/site/Steps.tsx", "web/src/components/first/TokenSteps.tsx"]) assert.match(text(f), /free (GitHub )?organization|move.{0,40}organization/i, f);
  for (const f of ["README.md", "blank/README.md", "web/src/site/Steps.tsx"]) assert.doesNotMatch(text(f), /key that opens only that repository/, f);
});
