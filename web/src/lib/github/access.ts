import { type Account, lookFor } from "./github";

// Who can open a brain on GitHub, and with which token. It depends on whose account the repository is in. A fine-grained
// token opens one repository and nothing else, but only in the account of its owner or in an organization they are a member
// of. In the personal account of a colleague it opens nothing, and there only a classic token works, which opens every
// private repository of whoever makes it. That is why the page recommends a free organization. GitHub says so here:

export const DOCS = {
  limits: "https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#fine-grained-personal-access-tokens-limitations",
  transfer: "https://docs.github.com/en/repositories/creating-and-managing-repositories/transferring-a-repository",
  approve: "https://docs.github.com/en/organizations/managing-programmatic-access-to-your-organization/managing-requests-for-personal-access-tokens-in-your-organization",
  policy: "https://docs.github.com/en/organizations/managing-programmatic-access-to-your-organization/setting-a-personal-access-token-policy-for-your-organization",
};
export const NEW_ORGANIZATION = "https://github.com/account/organizations/new?plan=free";

export type Whose = "mine" | "organization" | "colleague";
export const ownerOf = (repo: string) => repo.split("/")[0];
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const DAYS = 90;
// The page of GitHub with everything filled in but the repository, which has to be marked by hand.
export const fineTokenHref = (owner?: string) =>
  `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: "Brain", description: "Reads and writes the files of our brain", ...(owner ? { target_name: owner } : {}), expires_in: String(DAYS), contents: "write" })}`;
export const classicTokenHref = `https://github.com/settings/tokens/new?${new URLSearchParams({ description: "Brain", scopes: "repo" })}`;

export const kindOfToken = (token: string): "fine" | "classic" | null => (token.startsWith("github_pat_") ? "fine" : token.startsWith("ghp_") ? "classic" : null);
// What a classic token can do that the app has no use for.
export const tooMuch = (scopes: string[]) => scopes.filter((s) => s && s !== "repo" && !s.startsWith("repo:") && s !== "public_repo");

// Whose account a repository is in, or null if GitHub does not say. Without a login, a person could be anybody.
export const whoseIs = async (repo: string, account?: Pick<Account, "login">, token?: string): Promise<Whose | "person" | "nobody" | null> => {
  const owner = ownerOf(repo);
  if (account && same(owner, account.login)) return "mine";
  const kind = await lookFor(owner, token).catch(() => null);
  return kind === "Organization" ? "organization" : kind === "User" ? (account ? "colleague" : "person") : kind;
};

// The token is good and the repository does not open. Why, and what to do about it.
export const whyClosed = (repo: string, token: string, whose: Awaited<ReturnType<typeof whoseIs>>): string => {
  const owner = ownerOf(repo);
  const classic = kindOfToken(token) === "classic";
  if (whose === "nobody") return `There is no account called ${owner} on GitHub. Check how it is written.`;
  if (whose === "colleague" && !classic) return `${repo} is in the personal account of ${owner}, and a fine-grained token only opens what is yours or of an organization you are in. Ask ${owner} to move it to a free organization, or make a classic token. Both ways are below.`;
  if (whose === "organization" && !classic) return `This token does not open ${repo} yet. On GitHub, see that its resource owner is ${owner} and that it includes this repository. An owner of ${owner} also has to approve it, unless they have turned that off. And you have to be a member of ${owner}, not only a collaborator.`;
  if (whose === "colleague" || whose === "organization") return `This token does not open ${repo}. Check the name, that you have accepted the invitation of GitHub, and that the token has "repo" marked.${whose === "organization" ? ` ${owner} may also not accept classic tokens. Then make a fine-grained one.` : ""}`;
  return `This token does not reach ${repo}. Check the name, and that the token includes that repository.`;
};
